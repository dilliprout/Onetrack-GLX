package handler

import (
	"context"
	"fmt"
	"html"
	"io"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
	alerts "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/platform/response"
)

func (h *BidHandler) ListChecklistFiles(c *gin.Context) {
	id, ok := h.docsBidOK(c)
	if !ok {
		return
	}
	files, err := h.docs.ChecklistFiles(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "Could not load checklist files")
		return
	}
	response.Success(c, http.StatusOK, "Checklist files retrieved", files)
}
func (h *BidHandler) UploadChecklistFile(c *gin.Context) {
	id, ok := h.docsBidOK(c)
	if !ok {
		return
	}
	cid := c.Param("cid")
	if !bidIDRe.MatchString(cid) {
		response.BadRequest(c, "Invalid checklist id", nil)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxTenderDocBytes+(1<<20))
	fh, err := c.FormFile("file")
	if err != nil {
		response.BadRequest(c, "Select a PDF, Word, Excel, CSV or TXT file up to 25 MB", nil)
		return
	}
	f, err := fh.Open()
	if err != nil {
		response.BadRequest(c, "Could not read file", nil)
		return
	}
	defer f.Close()
	head := make([]byte, 512)
	n, _ := io.ReadFull(f, head)
	ext := strings.ToLower(filepath.Ext(fh.Filename))
	if ext != ".pdf" && ext != ".doc" && ext != ".docx" && ext != ".xls" && ext != ".xlsx" && ext != ".csv" && ext != ".txt" {
		response.BadRequest(c, "Allowed formats: PDF, DOC, DOCX, XLS, XLSX, CSV and TXT", nil)
		return
	}
	ct := ""
	if ext == ".doc" {
		if fh.Size > 0 && fh.Size <= maxTenderDocBytes && len(head[:n]) >= len(ole2Magic) && string(head[:len(ole2Magic)]) == string(ole2Magic) {
			ct = "application/msword"
		}
	} else {
		_, ct, err = validatePricingDoc(fh.Size, fh.Filename, head[:n])
	}
	if err != nil || ct == "" {
		response.BadRequest(c, "Invalid file or file exceeds 25 MB", nil)
		return
	}
	if _, err = f.Seek(0, io.SeekStart); err != nil {
		response.InternalError(c, "Could not read file")
		return
	}
	data, err := io.ReadAll(io.LimitReader(f, maxTenderDocBytes+1))
	if err != nil || len(data) > maxTenderDocBytes {
		response.BadRequest(c, "Could not read file or file exceeds 25 MB", nil)
		return
	}
	name := filepath.Base(fh.Filename)
	err = h.docs.SaveChecklistFile(c.Request.Context(), id, cid, name, ct, data)
	if err != nil {
		response.InternalError(c, "Could not save file; check the requirement still exists")
		return
	}
	h.notifyChecklistFile(c.Request.Context(), id, cid, c.GetString("user_id"), name, ct, data)
	response.Success(c, http.StatusCreated, "Checklist file uploaded", gin.H{"checklist_id": cid, "name": name, "content_type": ct, "size": len(data)})
}
func (h *BidHandler) GetChecklistFile(c *gin.Context) {
	id, ok := h.docsBidOK(c)
	if !ok {
		return
	}
	cid := c.Param("cid")
	if !bidIDRe.MatchString(cid) {
		response.BadRequest(c, "Invalid checklist id", nil)
		return
	}
	file, err := h.docs.ChecklistFile(c.Request.Context(), id, cid)
	if err != nil {
		response.NotFound(c, "Checklist file not found")
		return
	}
	c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": file.Name}))
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(http.StatusOK, file.ContentType, file.Data)
}
func (h *BidHandler) DeleteChecklistFile(c *gin.Context) {
	id, ok := h.docsBidOK(c)
	if !ok {
		return
	}
	cid := c.Param("cid")
	if !bidIDRe.MatchString(cid) {
		response.BadRequest(c, "Invalid checklist id", nil)
		return
	}
	if err := h.docs.DeleteChecklistFile(c.Request.Context(), id, cid); err != nil {
		response.InternalError(c, "Could not remove checklist file")
		return
	}
	response.Success(c, http.StatusOK, "Checklist file removed", nil)
}
func (h *BidHandler) notifyChecklistFile(ctx context.Context, id, cid, actor, name, ct string, data []byte) {
	if h.alerts == nil {
		return
	}
	bid, err := h.svc.GetBid(ctx, id)
	if err != nil {
		log.Printf("[checklist notification] %v", err)
		return
	}
	items, err := h.svc.GetChecklists(ctx, id)
	if err != nil {
		log.Printf("[checklist notification] %v", err)
		return
	}
	title, group := "", "Bidder"
	for _, item := range items {
		if item.ID == cid {
			title = item.Title
			if item.ChecklistGroup == "OEM" || strings.HasPrefix(strings.ToUpper(title), "[OEM]") {
				group = "OEM"
			}
			break
		}
	}
	if title == "" {
		return
	}
	msg := fmt.Sprintf("<p>A %s checklist document was uploaded for <strong>%s</strong>.</p><p>Requirement: %s<br>File: %s</p>", group, html.EscapeString(bid.Title), html.EscapeString(title), html.EscapeString(name))
	var attachment *alerts.Attachment
	if len(data) <= pricingAttachmentBudget {
		attachment = &alerts.Attachment{Name: name, ContentType: ct, Data: data}
		msg += "<p>The document is attached. Open Stage 5 to download it.</p>"
	} else {
		msg += "<p>The document is too large to attach. Open Stage 5 to download it.</p>"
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
		user, bidID, actorID := uid, id, actor
		if err = h.alerts.CreateAlert(ctx, &alerts.Alert{UserID: &user, BidID: &bidID, CreatedBy: &actorID, Type: "CHECKLIST_DOCUMENT_UPLOADED", Title: group + " checklist document uploaded — " + bid.Title, Message: msg, Link: alerts.StageLink(id, "DOCUMENT_CHECKLIST_PREPARATION"), Attachment: attachment}); err != nil {
			log.Printf("[checklist notification] %v", err)
		}
	}
}
