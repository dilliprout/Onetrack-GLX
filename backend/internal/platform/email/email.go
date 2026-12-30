package email

import (
	"bytes"
	"crypto/tls"
	"encoding/base64"
	"fmt"
	"log"
	"mime"
	"mime/multipart"
	"net"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"

	alertDomain "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/platform/config"
)

// Without these a stalled SMTP server would hang a goroutine (or, for SendNow, a whole bulk batch) forever.
var (
	dialTimeout = 10 * time.Second
	sendTimeout = 30 * time.Second // whole conversation; a var so the test can shorten it
)

type EmailService struct {
	cfg config.EmailConfig
}

func NewEmailService(cfg config.EmailConfig) *EmailService {
	return &EmailService{cfg: cfg}
}

// Configured says whether SMTP credentials are set. Without them SendEmail silently does nothing, which is
// right for alerts but wrong for a bulk send that must record sent/failed.
func (s *EmailService) Configured() bool {
	return !s.cfg.Disabled && s.cfg.Username != "" && s.cfg.Password != ""
}

func uniqueNonEmpty(emails []string) []string {
	seen := make(map[string]bool)
	var res []string
	for _, e := range emails {
		trimmed := strings.TrimSpace(e)
		if trimmed != "" && !seen[trimmed] {
			seen[trimmed] = true
			res = append(res, trimmed)
		}
	}
	return res
}

// headerSafe stops a value that ends up in a mail header from adding headers of its own.
func headerSafe(v string) string {
	return strings.NewReplacer("\r", " ", "\n", " ").Replace(v)
}

func (s *EmailService) SendEmail(to []string, subject string, htmlBody string) error {
	return s.SendEmailWithCC(to, nil, subject, htmlBody)
}

// SendEmailWithCC hands the mail to a background goroutine and returns at once; delivery problems are only
// logged. Alerts and OTP codes use this. Use SendNow when the caller needs the outcome.
func (s *EmailService) SendEmailWithCC(to []string, cc []string, subject string, htmlBody string) error {
	return s.sendWithAttachments(to, cc, subject, htmlBody, nil)
}

func (s *EmailService) SendEmailWithAttachment(to []string, subject, htmlBody string, attachment *alertDomain.Attachment) error {
	var attachments []*alertDomain.Attachment
	if attachment != nil {
		attachments = append(attachments, attachment)
	}
	return s.sendWithAttachments(to, nil, subject, htmlBody, attachments)
}

func (s *EmailService) SendEmailWithAttachments(to []string, subject, htmlBody string, attachments []*alertDomain.Attachment) error {
	return s.sendWithAttachments(to, nil, subject, htmlBody, attachments)
}

func (s *EmailService) sendWithAttachments(to, cc []string, subject, htmlBody string, attachments []*alertDomain.Attachment) error {
	if s.cfg.Disabled {
		return fmt.Errorf("email sending is disabled")
	}
	cleanTo := uniqueNonEmpty(to)
	cleanCc := uniqueNonEmpty(cc)

	if len(cleanTo) == 0 && len(cleanCc) == 0 {
		return nil
	}
	if !s.Configured() {
		log.Printf("[EmailService] SMTP credentials missing, skipping dispatch for subject: %s", subject)
		return nil
	}

	go func() {
		if err := s.deliver(cleanTo, cleanCc, subject, htmlBody, attachments); err != nil {
			log.Printf("[EmailService] Failed to send email '%s' to TO:%v CC:%v: %v", subject, cleanTo, cleanCc, err)
			return
		}
		log.Printf("[EmailService] Successfully sent email '%s' to TO:%v CC:%v", subject, cleanTo, cleanCc)
	}()

	return nil
}

// SendNow sends one mail and waits for the SMTP server's answer (bounded by the timeouts above).
func (s *EmailService) SendNow(to []string, subject string, htmlBody string) error {
	if s.cfg.Disabled {
		return fmt.Errorf("email sending is disabled")
	}
	cleanTo := uniqueNonEmpty(to)
	if len(cleanTo) == 0 {
		return fmt.Errorf("no recipient")
	}
	if !s.Configured() {
		return fmt.Errorf("email is not configured on this server")
	}
	return s.deliver(cleanTo, nil, subject, htmlBody, nil)
}

func (s *EmailService) deliver(to, cc []string, subject, htmlBody string, attachments []*alertDomain.Attachment) error {
	from := s.cfg.Username
	headers := []string{
		"From: " + headerSafe(fmt.Sprintf("OneTrack Support <%s>", from)),
		"Subject: " + mime.QEncoding.Encode("UTF-8", headerSafe(subject)), // plain ASCII stays as is
		"MIME-Version: 1.0",
	}
	if len(to) > 0 {
		headers = append(headers, "To: "+headerSafe(strings.Join(to, ", ")))
	}
	if len(cc) > 0 {
		headers = append(headers, "Cc: "+headerSafe(strings.Join(cc, ", ")))
	}
	var body bytes.Buffer
	if len(attachments) == 0 {
		headers = append(headers, "Content-Type: text/html; charset=UTF-8")
		body.WriteString(htmlBody)
	} else {
		mw := multipart.NewWriter(&body)
		headers = append(headers, "Content-Type: multipart/mixed; boundary="+mw.Boundary())
		h := textproto.MIMEHeader{}
		h.Set("Content-Type", "text/html; charset=UTF-8")
		part, err := mw.CreatePart(h)
		if err != nil {
			return err
		}
		if _, err = part.Write([]byte(htmlBody)); err != nil {
			return err
		}
		for _, attachment := range attachments {
			h = textproto.MIMEHeader{}
			h.Set("Content-Type", attachment.ContentType)
			h.Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": headerSafe(attachment.Name)}))
			h.Set("Content-Transfer-Encoding", "base64")
			part, err = mw.CreatePart(h)
			if err != nil {
				return err
			}
			encoded := base64.StdEncoding.EncodeToString(attachment.Data)
			for len(encoded) > 76 {
				if _, err = part.Write([]byte(encoded[:76] + "\r\n")); err != nil {
					return err
				}
				encoded = encoded[76:]
			}
			if _, err = part.Write([]byte(encoded + "\r\n")); err != nil {
				return err
			}
		}
		if err = mw.Close(); err != nil {
			return err
		}
	}
	message := strings.Join(headers, "\r\n") + "\r\n\r\n" + body.String()

	addr := net.JoinHostPort(s.cfg.SMTPServer, s.cfg.SMTPPort)
	dialer := &net.Dialer{Timeout: dialTimeout}

	// Port 465 is TLS from the first byte; anything else starts plain and upgrades with STARTTLS.
	var conn net.Conn
	var err error
	if s.cfg.SMTPPort == "465" {
		conn, err = tls.DialWithDialer(dialer, "tcp", addr, &tls.Config{InsecureSkipVerify: true, ServerName: s.cfg.SMTPServer})
	} else {
		conn, err = dialer.Dial("tcp", addr)
	}
	if err != nil {
		return fmt.Errorf("connect %s: %w", addr, err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(sendTimeout))

	client, err := smtp.NewClient(conn, s.cfg.SMTPServer)
	if err != nil {
		return fmt.Errorf("smtp client: %w", err)
	}
	defer client.Close()

	if s.cfg.SMTPPort != "465" {
		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(&tls.Config{ServerName: s.cfg.SMTPServer}); err != nil {
				return fmt.Errorf("starttls: %w", err)
			}
		}
	}
	if err := client.Auth(smtp.PlainAuth("", s.cfg.Username, s.cfg.Password, s.cfg.SMTPServer)); err != nil {
		return fmt.Errorf("auth: %w", err)
	}
	if err := client.Mail(from); err != nil {
		return fmt.Errorf("mail from: %w", err)
	}
	for _, recipient := range uniqueNonEmpty(append(append([]string{}, to...), cc...)) {
		if err := client.Rcpt(recipient); err != nil {
			return fmt.Errorf("recipient %s: %w", recipient, err)
		}
	}
	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("data: %w", err)
	}
	if _, err := w.Write([]byte(message)); err != nil {
		return fmt.Errorf("write: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("finish: %w", err)
	}
	_ = client.Quit()
	return nil
}
