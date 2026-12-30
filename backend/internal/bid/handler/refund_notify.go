package handler

import (
	"context"
	"fmt"
	"html"
	"log"
	"net/http"
	"os"
	"path/filepath"

	alerts "github.com/onetrack/backend/internal/alert/domain"
)

func (h *BidHandler) notifyEMDProof(ctx context.Context, id, actor, filename, original string, refund bool) {
	if h.alerts == nil || !receiptNameRe.MatchString(filename) {
		return
	}
	bid, err := h.svc.GetBid(ctx, id)
	if err != nil {
		log.Printf("[refund notification] unable to load tender %s: %v", id, err)
		return
	}
	path := filepath.Join(h.emdUploadDir, id, filename)
	data, err := os.ReadFile(path)
	if err != nil {
		log.Printf("[refund notification] unable to read refund proof for %s: %v", id, err)
		return
	}
	name := filepath.Base(original)
	if name == "." || name == "" {
		name = "refund-proof" + filepath.Ext(filename)
	}
	attachment := &alerts.Attachment{Name: name, ContentType: http.DetectContentType(data), Data: data}
	proofType, stage, stageName, alertType := "payment", "EMD_PROCESSING", "EMD Processing", "EMD_PAYMENT_PROOF_UPLOADED"
	if refund {
		proofType, stage, stageName, alertType = "refund", "AWARD_HANDOVER", "Award and Delivery Handover", "EMD_REFUND_PROOF_UPLOADED"
	}
	message := fmt.Sprintf("<p>A %s proof was uploaded for <strong>%s</strong>.</p><p>File: %s</p><p>The proof is attached. Open %s in OneTrack to review the details. The uploader must save the %s form for the proof to appear in the tender.</p>", proofType, html.EscapeString(bid.Title), html.EscapeString(name), stageName, proofType)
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
		err := h.alerts.CreateAlert(ctx, &alerts.Alert{UserID: &userID, BidID: &bidID, CreatedBy: &actorID, Type: alertType, Title: fmt.Sprintf("EMD %s proof uploaded — %s", proofType, bid.Title), Message: message, Link: alerts.StageLink(id, stage), Attachment: attachment})
		if err != nil {
			log.Printf("[refund notification] failed for tender %s recipient %s: %v", id, uid, err)
		}
	}
}
