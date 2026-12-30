package handler

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/onetrack/backend/internal/platform/response"
)

const maxPricingDocBytes = 25 << 20 // 25 MB

// pricingDocNameRe pins stored filenames to `<32-hex>.<allowed-ext>` so URL
// parameters can never traverse outside the tender's pricing directory.
var pricingDocNameRe = regexp.MustCompile(`^[0-9a-f]{32}\.(pdf|png|jpg|jpeg|webp|xlsx|xls|csv|docx|txt)$`)

// ole2Magic identifies legacy binary .xls workbooks (http.DetectContentType
// otherwise reports them as generic application/octet-stream).
var ole2Magic = []byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}

func (h *BidHandler) pricingDocsDir(bidID string) string {
	return filepath.Join(h.emdUploadDir, bidID, "pricing")
}

// validatePricingDoc verifies file size, extension, and magic bytes for
// optional Stage 4 custom pricing documents.
func validatePricingDoc(size int64, filename string, head []byte) (string, string, error) {
	if size <= 0 {
		return "", "", errors.New("file is empty")
	}
	if size > maxPricingDocBytes {
		return "", "", fmt.Errorf("file exceeds the %d MB limit", maxPricingDocBytes>>20)
	}
	ext := strings.ToLower(filepath.Ext(filename))
	sniffed := http.DetectContentType(head)
	switch ext {
	case ".pdf":
		if sniffed == "application/pdf" {
			return ext, "application/pdf", nil
		}
	case ".png":
		if sniffed == "image/png" {
			return ext, "image/png", nil
		}
	case ".jpg", ".jpeg":
		if sniffed == "image/jpeg" {
			return ext, "image/jpeg", nil
		}
	case ".webp":
		if sniffed == "image/webp" {
			return ext, "image/webp", nil
		}
	case ".xlsx":
		if sniffed == "application/zip" {
			return ext, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nil
		}
	case ".xls":
		if bytes.HasPrefix(head, ole2Magic) {
			return ext, "application/vnd.ms-excel", nil
		}
	case ".csv":
		if strings.HasPrefix(sniffed, "text/plain") && !bytes.Contains(head, []byte{0}) {
			return ext, "text/csv; charset=utf-8", nil
		}
	case ".docx":
		if sniffed == "application/zip" {
			return ext, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", nil
		}
	case ".txt":
		if strings.HasPrefix(sniffed, "text/plain") && !bytes.Contains(head, []byte{0}) {
			return ext, "text/plain; charset=utf-8", nil
		}
	}
	return "", "", errors.New("unsupported file format — allowed: PDF, XLSX, XLS, CSV, DOCX, PNG, JPG, WEBP, TXT")
}

func savePricingDocFile(fh *multipart.FileHeader, dir string) (storedName, contentType string, err error) {
	f, err := fh.Open()
	if err != nil {
		return "", "", fmt.Errorf("could not read the uploaded file: %w", err)
	}
	defer f.Close()

	head := make([]byte, 512)
	n, _ := io.ReadFull(f, head)
	ext, ct, err := validatePricingDoc(fh.Size, fh.Filename, head[:n])
	if err != nil {
		return "", "", err
	}

	filename := randomHex(16) + ext
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", "", fmt.Errorf("could not prepare pricing upload folder: %w", err)
	}
	full := filepath.Join(dir, filename)
	out, err := os.Create(full)
	if err != nil {
		return "", "", fmt.Errorf("could not save pricing document: %w", err)
	}

	if _, err = f.Seek(0, io.SeekStart); err == nil {
		_, err = io.Copy(out, f)
	}
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = os.Remove(full)
		return "", "", fmt.Errorf("could not save pricing document: %w", err)
	}
	return filename, ct, nil
}

// UploadPricingDoc stores an optional Stage 4 custom pricing file (PDF, Excel, CSV, Word, image, TXT).
func (h *BidHandler) UploadPricingDoc(c *gin.Context) {
	bidID, ok := h.docsBidOK(c)
	if !ok {
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxPricingDocBytes+(1<<20))
	fh, err := c.FormFile("file")
	if err != nil {
		response.BadRequest(c, fmt.Sprintf("File is required (field name: 'file', max %d MB)", maxPricingDocBytes>>20), nil)
		return
	}
	storedName, ct, err := savePricingDocFile(fh, h.pricingDocsDir(bidID))
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	h.notifyPricing(c.Request.Context(), bidID, c.GetString("user_id"), false, storedName, &pricingNotificationDoc{Filename: storedName, OriginalName: filepath.Base(fh.Filename), ContentType: ct})
	response.Success(c, http.StatusCreated, "Pricing document uploaded", gin.H{
		"filename":      storedName,
		"original_name": filepath.Base(fh.Filename),
		"content_type":  ct,
		"size_bytes":    fh.Size,
		"url":           fmt.Sprintf("/api/v1/bids/%s/pricing/file/%s", bidID, storedName),
	})
}

// GetPricingDocFile serves an uploaded Stage 4 pricing file strictly under its owning tender.
func (h *BidHandler) GetPricingDocFile(c *gin.Context) {
	bidID, name := c.Param("id"), c.Param("filename")
	if !bidIDRe.MatchString(bidID) || !pricingDocNameRe.MatchString(name) {
		response.NotFound(c, "Pricing document not found")
		return
	}
	fullPath := filepath.Join(h.pricingDocsDir(bidID), name)
	if _, err := os.Stat(fullPath); err != nil {
		response.NotFound(c, "Pricing document not found")
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.File(fullPath)
}
