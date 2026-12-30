package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"log"
	"mime"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
	alerts "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/platform/response"
)

// Keep the base64-encoded message comfortably below common 25 MB SMTP limits.
const pricingAttachmentBudget = 17 << 20

type pricingNotificationDoc struct {
	Filename     string `json:"filename"`
	OriginalName string `json:"originalName"`
	Label        string `json:"label"`
	ContentType  string `json:"contentType"`
}

func (h *BidHandler) NotifyPricingUpload(c *gin.Context) {
	id, ok := h.docsBidOK(c)
	if !ok {
		return
	}
	var req struct {
		Filename string `json:"filename"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || !pricingDocNameRe.MatchString(req.Filename) {
		response.BadRequest(c, "Valid uploaded filename is required", nil)
		return
	}
	h.notifyPricing(c.Request.Context(), id, c.GetString("user_id"), false, req.Filename, nil)
	response.Success(c, 200, "Pricing notification queued", nil)
}

func (h *BidHandler) notifyPricing(ctx context.Context, id, actor string, completed bool, uploadedFilename string, uploaded *pricingNotificationDoc) {
	if h.alerts == nil {
		return
	}
	bid, err := h.svc.GetBid(ctx, id)
	if err != nil {
		log.Printf("[pricing notification] unable to load tender %s: %v", id, err)
		return
	}
	raw, err := json.Marshal(bid.PricingWorkspace)
	var workspace struct {
		Documents []pricingNotificationDoc `json:"customPricingDocs"`
	}
	if err == nil {
		err = json.Unmarshal(raw, &workspace)
	}
	if err != nil {
		log.Printf("[pricing notification] invalid documents for %s: %v", id, err)
		return
	}
	if uploaded != nil {
		workspace.Documents = append(workspace.Documents, *uploaded)
	}
	var attachments []*alerts.Attachment
	var names []string
	total := int64(0)
	seenFiles := map[string]bool{}
	for _, doc := range workspace.Documents {
		if !pricingDocNameRe.MatchString(doc.Filename) || seenFiles[doc.Filename] {
			continue
		}
		seenFiles[doc.Filename] = true
		name := filepath.Base(doc.OriginalName)
		if name == "." || name == "" {
			name = doc.Filename
		}
		label := doc.Label
		if label == "" {
			label = name
		}
		fileLink := ""
		if h.appBaseURL != "" {
			url := h.appBaseURL + alerts.StageLink(id, "PRICING_REQUEST")
			fileLink = ` <a href="` + html.EscapeString(url) + `" style="display:inline-block;padding:6px 10px;background:#4f46e5;color:#fff;border-radius:5px;text-decoration:none">Open to download</a>`
		}
		names = append(names, "<li>"+html.EscapeString(label)+fileLink+"</li>")
		if !completed && doc.Filename != uploadedFilename {
			continue
		}
		path := filepath.Join(h.pricingDocsDir(id), doc.Filename)
		info, e := os.Stat(path)
		if e != nil || !info.Mode().IsRegular() || info.Size() <= 0 || total+info.Size() > pricingAttachmentBudget {
			continue
		}
		data, e := os.ReadFile(path)
		if e != nil || total+int64(len(data)) > pricingAttachmentBudget {
			continue
		}
		ct := mime.TypeByExtension(filepath.Ext(doc.Filename))
		if ct == "" {
			ct = "application/octet-stream"
		}
		attachments = append(attachments, &alerts.Attachment{Name: name, ContentType: ct, Data: data})
		total += int64(len(data))
	}
	event := "Stage 4 pricing file uploaded"
	if completed {
		event = "Stage 4 pricing completed"
	}
	message := fmt.Sprintf("<p>%s for <strong>%s</strong>.</p>", event, html.EscapeString(bid.Title))
	if len(names) > 0 {
		message += "<p>Pricing files:</p><ul>" + strings.Join(names, "") + "</ul>"
		if completed {
			message += "<p>Files that fit are attached. Open Stage 4 in OneTrack to download all files.</p>"
		} else if len(attachments) > 0 {
			message += "<p>The newly uploaded file is attached. It may not appear in Stage 4 until the pricing changes are saved or approved.</p>"
		} else {
			message += "<p>The newly uploaded file could not be attached. It may not appear in Stage 4 until the pricing changes are saved or approved.</p>"
		}
	} else {
		message += "<p>No pricing files have been uploaded.</p>"
	}
	ids := []string{bid.BidOwner.ID}
	if bid.ReportingManager != nil {
		ids = append(ids, bid.ReportingManager.ID)
	}
	if bid.AccountManager != nil {
		ids = append(ids, bid.AccountManager.ID)
	}
	if bid.Presales != nil {
		ids = append(ids, bid.Presales.ID)
	}
	seen := map[string]bool{}
	for _, uid := range ids {
		if uid == "" || seen[uid] {
			continue
		}
		seen[uid] = true
		userID, bidID, actorID := uid, id, actor
		err := h.alerts.CreateAlert(ctx, &alerts.Alert{UserID: &userID, BidID: &bidID, CreatedBy: &actorID, Type: "STAGE4_PRICING_DOCUMENTS", Title: event + " — " + bid.Title, Message: message, Link: alerts.StageLink(id, "PRICING_REQUEST"), Attachments: attachments})
		if err != nil {
			log.Printf("[pricing notification] failed to notify user %s for tender %s: %v", uid, id, err)
		}
	}
}
