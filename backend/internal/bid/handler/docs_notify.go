package handler

import (
	"context"
	"fmt"
	"html"
	"log"
	"os"

	alerts "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/bid/domain"
)

// notifyDocumentUploaded runs only after the document and its database record exist.
func (h *BidHandler) notifyDocumentUploaded(ctx context.Context, id, actor string, doc *domain.TenderDocument) {
	if h.alerts == nil {
		return
	}
	bid, err := h.svc.GetBid(ctx, id)
	if err != nil {
		log.Printf("[document notification] could not load tender %s: %v", id, err)
		return
	}
	link := alerts.TenderLink(id) + "?tab=docs"
	message := fmt.Sprintf("<p>A new document was uploaded to <strong>%s</strong>.</p><p>Document: <strong>%s</strong> (%s)</p>", html.EscapeString(bid.Title), html.EscapeString(doc.Name), html.EscapeString(doc.OriginalName))
	var attachment *alerts.Attachment
	if doc.SizeBytes <= pricingAttachmentBudget {
		folder, err := h.docs.Folder(ctx, id)
		if err == nil {
			data, readErr := os.ReadFile(h.docPath(folder, doc.StoredPath))
			if readErr == nil && len(data) <= pricingAttachmentBudget {
				attachment = &alerts.Attachment{Name: doc.OriginalName, ContentType: doc.ContentType, Data: data}
			} else if readErr != nil {
				log.Printf("[document notification] could not read document %s: %v", doc.ID, readErr)
			}
		} else {
			log.Printf("[document notification] could not find document folder for %s: %v", id, err)
		}
	}
	if attachment == nil {
		message += "<p>The file is not attached. Open the tender documents in OneTrack to download it.</p>"
	} else {
		message += "<p>The new document is attached. Open the tender documents in OneTrack to download all files.</p>"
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
		err := h.alerts.CreateAlert(ctx, &alerts.Alert{UserID: &userID, BidID: &bidID, CreatedBy: &actorID, Type: "TENDER_DOCUMENT_UPLOADED", Title: "New tender document: " + bid.Title, Message: message, Link: link, Attachment: attachment})
		if err != nil {
			log.Printf("[document notification] could not notify %s for %s: %v", uid, id, err)
		}
	}
}
