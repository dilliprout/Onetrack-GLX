package service

import (
	"bufio"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net"
	"net/mail"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/onetrack/backend/internal/alert/domain"
	authDomain "github.com/onetrack/backend/internal/auth/domain"
	"github.com/onetrack/backend/internal/platform/config"
	emailService "github.com/onetrack/backend/internal/platform/email"
	userDomain "github.com/onetrack/backend/internal/user/domain"
)

type stubAlertRepo struct {
	bidNumber   string
	accountName string
	ctxErr      error
	created     int
}

func (r *stubAlertRepo) CreateAlert(context.Context, *domain.Alert) error { r.created++; return nil }
func (r *stubAlertRepo) GetUserAlerts(context.Context, string, []string) ([]domain.Alert, error) {
	return nil, nil
}
func (r *stubAlertRepo) MarkAsRead(context.Context, string, string) error      { return nil }
func (r *stubAlertRepo) MarkAllAsRead(context.Context, string, []string) error { return nil }
func (r *stubAlertRepo) DeleteAlert(context.Context, string, string, []string) error {
	return nil
}
func (r *stubAlertRepo) GetBidContext(context.Context, string) (string, string, error) {
	return r.bidNumber, r.accountName, r.ctxErr
}

func TestDisabledNotificationsDoNotCreateAlerts(t *testing.T) {
	repo := &stubAlertRepo{}
	svc := NewAlertServiceWithNotificationsDisabled(repo, nil, nil, "", true)
	if err := svc.CreateAlert(context.Background(), &domain.Alert{}); err == nil {
		t.Fatal("disabled alert should return an error")
	}
	if repo.created != 0 {
		t.Fatal("disabled alert should not be saved")
	}
	if err := svc.SendNotificationEmail(context.Background(), &domain.Alert{}); err == nil {
		t.Fatal("disabled notification email should return an error")
	}
}

func TestBuildAlertEmail_IncludesBidNumberAndAccountNameForTenderAlerts(t *testing.T) {
	svc := NewAlertService(
		&stubAlertRepo{bidNumber: "GEM/2026/B/8272415", accountName: "South Eastern Coalfields Limited"},
		nil,
		nil,
		"https://onetrack.example.com",
	).(*alertService)

	bidID := "bid-123"
	subj, body := svc.buildAlertEmail(context.Background(), &domain.Alert{
		BidID:   &bidID,
		Title:   "Technical Evaluation opened: Procurement of Microsoft 365",
		Message: "<p>Technical Evaluation was opened by <strong>Subhalaxmi Dalei</strong>.</p>",
		Link:    "/dashboard/tenders/bid-123?tab=stages&stage=TECHNICAL_EVALUATION",
	}, "Rishitesh Padhi")

	wantSubj := "[OneTrack Alert] [GEM/2026/B/8272415 | South Eastern Coalfields Limited] Technical Evaluation opened: Procurement of Microsoft 365"
	if subj != wantSubj {
		t.Fatalf("subject mismatch:\n got: %q\nwant: %q", subj, wantSubj)
	}
	for _, want := range []string{
		"Bid Number:",
		"GEM/2026/B/8272415",
		"Account Name:",
		"South Eastern Coalfields Limited",
		"Technical Evaluation was opened",
		"Open in OneTrack",
		"Rishitesh Padhi",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("email HTML missing %q", want)
		}
	}
}

func TestBuildAlertEmail_LeadAlertUsesInlineFieldsAndNonTenderHasNoBanner(t *testing.T) {
	svc := NewAlertService(&stubAlertRepo{}, nil, nil, "").(*alertService)

	subj, body := svc.buildAlertEmail(context.Background(), &domain.Alert{
		Title:       "Lead is a Go: SECL Cloud Refresh",
		Message:     "<p>Lead moved to Go.</p>",
		BidNumber:   "GEM/2026/B/555001",
		AccountName: "SECL & Bilaspur <Corp>",
	}, "Lead Owner")

	if !strings.Contains(subj, "[GEM/2026/B/555001 | SECL & Bilaspur <Corp>]") {
		t.Errorf("expected Bid Number and Account Name in lead subject, got %q", subj)
	}
	if !strings.Contains(body, "GEM/2026/B/555001") || !strings.Contains(body, "SECL &amp; Bilaspur &lt;Corp&gt;") {
		t.Errorf("expected escaped lead Bid Number and Account Name in body, got %s", body)
	}

	plainSubj, plainBody := svc.buildAlertEmail(context.Background(), &domain.Alert{
		Title:   "New Feedback Ticket Submitted",
		Message: "User reported a UI issue\nLine 2",
	}, "SUPER_ADMIN")

	if plainSubj != "[OneTrack Alert] New Feedback Ticket Submitted" {
		t.Errorf("unexpected non-tender subject: %q", plainSubj)
	}
	if strings.Contains(plainBody, "Bid Number:") || strings.Contains(plainBody, "Account Name:") {
		t.Errorf("did not expect tender banner on non-tender alert")
	}
	if !strings.Contains(plainBody, "User reported a UI issue<br/>Line 2") {
		t.Errorf("expected newline conversion in plain message, got %s", plainBody)
	}
}

func TestBuildAlertEmail_GracefulFallbackWhenBidLookupFailsOrPartial(t *testing.T) {
	svcErr := NewAlertService(&stubAlertRepo{ctxErr: errors.New("db hiccup")}, nil, nil, "").(*alertService)
	bidID := "bid-missing"
	subj, body := svcErr.buildAlertEmail(context.Background(), &domain.Alert{
		BidID:   &bidID,
		Title:   "Stage Advanced: FINANCIAL_EVALUATION",
		Message: "<p>Moved stage.</p>",
	}, "Manager")

	if subj != "[OneTrack Alert] Stage Advanced: FINANCIAL_EVALUATION" {
		t.Errorf("expected fallback subject, got %q", subj)
	}
	if !strings.Contains(body, "Bid Number:") || !strings.Contains(body, "N/A") {
		t.Errorf("expected N/A placeholder when lookup fails on tender alert")
	}

	svcPartial := NewAlertService(&stubAlertRepo{bidNumber: "", accountName: "NIC Delhi"}, nil, nil, "").(*alertService)
	pSubj, pBody := svcPartial.buildAlertEmail(context.Background(), &domain.Alert{
		BidID:   &bidID,
		Title:   "Tender update for NIC Delhi",
		Message: "<p>Update.</p>",
	}, "Owner")
	// Account name already present in title -> avoid repeating in subject brackets.
	if pSubj != "[OneTrack Alert] Tender update for NIC Delhi" {
		t.Errorf("unexpected deduped subject: %q", pSubj)
	}
	if !strings.Contains(pBody, "NIC Delhi") {
		t.Errorf("expected Account Name in banner body")
	}
}

type stubUserRepo struct {
	userDomain.UserRepository
	users map[string]*authDomain.User
}

func (u *stubUserRepo) GetByID(_ context.Context, id string) (*authDomain.User, error) {
	usr, ok := u.users[id]
	if !ok {
		return nil, errors.New("not found")
	}
	return usr, nil
}

func (u *stubUserRepo) List(_ context.Context, _ userDomain.ListUsersParams) ([]authDomain.User, int, error) {
	var out []authDomain.User
	for _, usr := range u.users {
		out = append(out, *usr)
	}
	return out, len(out), nil
}

func TestCreateAlert_DeliversRealEmailOverSMTP(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()

	var mu sync.Mutex
	var rawMessages []string
	doneCh := make(chan struct{}, 2)

	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func(c net.Conn) {
				defer c.Close()
				r := bufio.NewReader(c)
				write := func(s string) { _, _ = fmt.Fprintf(c, "%s\r\n", s) }
				write("220 localhost SMTP ready")
				inData := false
				var body strings.Builder
				for {
					line, err := r.ReadString('\n')
					if err != nil {
						return
					}
					trimmed := strings.TrimRight(line, "\r\n")
					if inData {
						if trimmed == "." {
							inData = false
							mu.Lock()
							rawMessages = append(rawMessages, body.String())
							mu.Unlock()
							write("250 OK queued")
							doneCh <- struct{}{}
							continue
						}
						body.WriteString(line)
						continue
					}
					upper := strings.ToUpper(trimmed)
					switch {
					case strings.HasPrefix(upper, "EHLO"), strings.HasPrefix(upper, "HELO"):
						write("250-localhost")
						write("250 AUTH PLAIN")
					case strings.HasPrefix(upper, "AUTH"):
						write("235 Authentication succeeded")
					case strings.HasPrefix(upper, "MAIL FROM"), strings.HasPrefix(upper, "RCPT TO"):
						write("250 OK")
					case upper == "DATA":
						inData = true
						write("354 End data with <CR><LF>.<CR><LF>")
					case upper == "QUIT":
						write("221 Bye")
						return
					default:
						write("250 OK")
					}
				}
			}(conn)
		}
	}()

	host, port, _ := net.SplitHostPort(ln.Addr().String())
	mailSvc := emailService.NewEmailService(config.EmailConfig{
		SMTPServer: host,
		SMTPPort:   port,
		Username:   "alerts@onetrack.local",
		Password:   "secret",
	})
	recipientEmail := "rishitesh@globx.co.in"
	userRepo := &stubUserRepo{users: map[string]*authDomain.User{
		"usr-1": {ID: "usr-1", Username: "rishitesh", FullName: "Rishitesh Padhi", Email: &recipientEmail},
	}}
	svc := NewAlertService(
		&stubAlertRepo{bidNumber: "GEM/2026/B/8272415", accountName: "South Eastern Coalfields Limited"},
		userRepo,
		mailSvc,
		"https://onetrack.example.com",
	)

	uid := "usr-1"
	bidID := "bid-123"
	if err := svc.CreateAlert(context.Background(), &domain.Alert{
		Attachment:  &domain.Attachment{Name: "RFP.pdf", ContentType: "application/pdf", Data: []byte("test pdf content")},
		Attachments: []*domain.Attachment{{Name: "pricing.txt", ContentType: "text/plain", Data: []byte("pricing data")}},
		UserID:      &uid,
		BidID:       &bidID,
		Type:        "ACTION_REQUIRED",
		Title:       "Technical Evaluation opened: Procurement of Microsoft 365",
		Message:     "<p>Technical Evaluation was opened by <strong>Subhalaxmi Dalei</strong>.</p>",
		Link:        "/dashboard/tenders/bid-123?tab=stages&stage=TECHNICAL_EVALUATION",
	}); err != nil {
		t.Fatalf("CreateAlert failed: %v", err)
	}

	select {
	case <-doneCh:
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for SMTP delivery")
	}

	mu.Lock()
	defer mu.Unlock()
	if len(rawMessages) != 1 {
		t.Fatalf("expected 1 SMTP message, got %d", len(rawMessages))
	}
	raw := rawMessages[0]
	msg, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	_, params, err := mime.ParseMediaType(msg.Header.Get("Content-Type"))
	if err != nil {
		t.Fatal(err)
	}
	mr := multipart.NewReader(msg.Body, params["boundary"])
	if _, err = mr.NextPart(); err != nil {
		t.Fatal(err)
	}
	part, err := mr.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	if part.FileName() != "pricing.txt" || part.Header.Get("Content-Type") != "text/plain" {
		t.Fatalf("unexpected attachment headers: %v", part.Header)
	}
	data, err := io.ReadAll(base64.NewDecoder(base64.StdEncoding, part))
	if err != nil || string(data) != "pricing data" {
		t.Fatalf("unexpected attachment: %q, %v", data, err)
	}
	part, err = mr.NextPart()
	if err != nil || part.FileName() != "RFP.pdf" {
		t.Fatalf("missing second attachment: %v", err)
	}
	data, err = io.ReadAll(base64.NewDecoder(base64.StdEncoding, part))
	if err != nil || string(data) != "test pdf content" {
		t.Fatalf("unexpected second attachment: %q, %v", data, err)
	}
	var decodedSubj string
	for _, line := range strings.Split(raw, "\r\n") {
		if strings.HasPrefix(line, "Subject: ") {
			decodedSubj, _ = new(mime.WordDecoder).DecodeHeader(strings.TrimPrefix(line, "Subject: "))
		}
	}
	wantSubj := "[OneTrack Alert] [GEM/2026/B/8272415 | South Eastern Coalfields Limited] Technical Evaluation opened: Procurement of Microsoft 365"
	if decodedSubj != wantSubj {
		t.Fatalf("SMTP Subject mismatch:\n got: %q\nwant: %q", decodedSubj, wantSubj)
	}
	for _, want := range []string{
		"To: rishitesh@globx.co.in",
		"Bid Number:",
		"GEM/2026/B/8272415",
		"Account Name:",
		"South Eastern Coalfields Limited",
		"Technical Evaluation was opened",
		"Rishitesh Padhi",
	} {
		if !strings.Contains(raw, want) {
			t.Errorf("raw SMTP email missing %q", want)
		}
	}
}
