package service

import (
	"context"
	"testing"
	"time"

	"github.com/onetrack/backend/internal/chat/domain"
)

type stubChatRepo struct {
	messages []*domain.ChatMessage
	receipts map[string]map[string]domain.MessageReadReceipt
	members  []*domain.ChatMember
}

func newStubChatRepo() *stubChatRepo {
	return &stubChatRepo{
		messages: []*domain.ChatMessage{},
		receipts: make(map[string]map[string]domain.MessageReadReceipt),
		members: []*domain.ChatMember{
			{ID: "user-a", FullName: "Alice Sender", Username: "alice", Role: "BID_EXECUTIVE", IsOwner: true},
			{ID: "user-b", FullName: "Bob Manager", Username: "bob", Role: "REPORTING_MANAGER", IsMember: true},
		},
	}
}

func (r *stubChatRepo) CreateMessage(_ context.Context, msg *domain.ChatMessage) error {
	msg.ID = "msg-1"
	msg.SenderName = "Alice Sender"
	msg.SenderRole = "BID_EXECUTIVE"
	msg.DeliveryStatus = "SENT"
	msg.ReadCount = 0
	msg.ReadBy = []domain.MessageReadReceipt{}
	msg.CreatedAt = time.Now().UTC()
	msg.UpdatedAt = msg.CreatedAt
	r.messages = append(r.messages, msg)
	return nil
}

func (r *stubChatRepo) GetMessagesByBidID(_ context.Context, bidID string, _, _ int) ([]*domain.ChatMessage, error) {
	out := make([]*domain.ChatMessage, 0, len(r.messages))
	for _, m := range r.messages {
		if m.BidID != bidID {
			continue
		}
		clone := *m
		var readBy []domain.MessageReadReceipt
		for _, rec := range r.receipts[m.ID] {
			if rec.UserID != m.SenderID {
				readBy = append(readBy, rec)
			}
		}
		if readBy == nil {
			readBy = []domain.MessageReadReceipt{}
		}
		clone.ReadBy = readBy
		clone.ReadCount = len(readBy)
		if clone.ReadCount > 0 {
			clone.DeliveryStatus = "READ"
		} else {
			clone.DeliveryStatus = "SENT"
		}
		out = append(out, &clone)
	}
	return out, nil
}

func (r *stubChatRepo) MarkMessagesRead(_ context.Context, bidID, readerID string, messageIDs []string) (int, error) {
	idFilter := make(map[string]bool, len(messageIDs))
	for _, id := range messageIDs {
		idFilter[id] = true
	}
	marked := 0
	now := time.Now().UTC()
	for _, m := range r.messages {
		if m.BidID != bidID || m.SenderID == readerID {
			continue
		}
		if len(idFilter) > 0 && !idFilter[m.ID] {
			continue
		}
		if r.receipts[m.ID] == nil {
			r.receipts[m.ID] = make(map[string]domain.MessageReadReceipt)
		}
		if _, exists := r.receipts[m.ID][readerID]; exists {
			continue
		}
		r.receipts[m.ID][readerID] = domain.MessageReadReceipt{
			UserID:   readerID,
			FullName: "Bob Manager",
			Username: "bob",
			Role:     "REPORTING_MANAGER",
			ReadAt:   now,
		}
		marked++
	}
	return marked, nil
}

func (r *stubChatRepo) GetEligibleMembers(_ context.Context, _ string) ([]*domain.ChatMember, error) {
	return r.members, nil
}

func (r *stubChatRepo) GetBidSummary(_ context.Context, _ string) (string, string, string, string, error) {
	return "Test Tender", "GEM/2026/123", "user-a", "PRIMARY_REVIEW", nil
}

func TestReadReceiptsLifecycle(t *testing.T) {
	ctx := context.Background()
	repo := newStubChatRepo()
	svc := NewChatService(repo, nil)

	posted, err := svc.SendMessage(ctx, "bid-1", "user-a", &domain.CreateMessageRequest{
		Content:     "Please review technical specs",
		MessageType: "CHAT",
	})
	if err != nil {
		t.Fatalf("SendMessage failed: %v", err)
	}
	if posted.DeliveryStatus != "SENT" || posted.ReadCount != 0 || len(posted.ReadBy) != 0 {
		t.Fatalf("expected initial status SENT with 0 reads, got status=%s count=%d", posted.DeliveryStatus, posted.ReadCount)
	}

	// Sender reading own chat must not mark the message as read.
	selfMarked, err := svc.MarkMessagesRead(ctx, "bid-1", "user-a", nil)
	if err != nil {
		t.Fatalf("MarkMessagesRead(sender) failed: %v", err)
	}
	if selfMarked != 0 {
		t.Fatalf("expected 0 marked for sender self-view, got %d", selfMarked)
	}

	// Recipient views chat -> flips to READ with recipient metadata persisted.
	marked, err := svc.MarkMessagesRead(ctx, "bid-1", "user-b", nil)
	if err != nil {
		t.Fatalf("MarkMessagesRead(recipient) failed: %v", err)
	}
	if marked != 1 {
		t.Fatalf("expected 1 marked for recipient, got %d", marked)
	}

	// Duplicate mark-read is idempotent.
	repeat, err := svc.MarkMessagesRead(ctx, "bid-1", "user-b", nil)
	if err != nil {
		t.Fatalf("MarkMessagesRead(repeat) failed: %v", err)
	}
	if repeat != 0 {
		t.Fatalf("expected 0 marked on duplicate view, got %d", repeat)
	}

	msgs, err := svc.ListMessages(ctx, "bid-1", 50, 0)
	if err != nil {
		t.Fatalf("ListMessages failed: %v", err)
	}
	if len(msgs) != 1 {
		t.Fatalf("expected 1 message, got %d", len(msgs))
	}
	if msgs[0].DeliveryStatus != "READ" {
		t.Fatalf("expected DeliveryStatus=READ, got %s", msgs[0].DeliveryStatus)
	}
	if msgs[0].ReadCount != 1 || len(msgs[0].ReadBy) != 1 || msgs[0].ReadBy[0].FullName != "Bob Manager" {
		t.Fatalf("expected ReadBy to contain Bob Manager, got count=%d readBy=%+v", msgs[0].ReadCount, msgs[0].ReadBy)
	}
}
