package handler

import (
	"testing"
)

func TestValidatePricingDoc(t *testing.T) {
	cases := []struct {
		name     string
		size     int64
		filename string
		head     []byte
		wantOK   bool
		wantCT   string
	}{
		{"pdf valid", 1024, "quote.pdf", []byte("%PDF-1.4\n"), true, "application/pdf"},
		{"xlsx valid", 2048, "sheet.xlsx", []byte{'P', 'K', 0x03, 0x04, 0x14, 0x00}, true, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
		{"xls valid", 4096, "legacy.xls", append([]byte{}, ole2Magic...), true, "application/vnd.ms-excel"},
		{"csv valid", 512, "pricing.csv", []byte("Item,Qty,Price\nServer,2,50000\n"), true, "text/csv; charset=utf-8"},
		{"png valid", 1024, "quote.png", []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, true, "image/png"},
		{"docx valid", 2048, "terms.docx", []byte{'P', 'K', 0x03, 0x04, 0x14, 0x00}, true, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
		{"txt valid", 128, "notes.txt", []byte("Commercial offer notes"), true, "text/plain; charset=utf-8"},
		{"empty rejected", 0, "empty.pdf", []byte("%PDF-1.4"), false, ""},
		{"oversize rejected", maxPricingDocBytes + 1, "big.pdf", []byte("%PDF-1.4"), false, ""},
		{"spoofed pdf rejected", 100, "fake.pdf", []byte("not a pdf"), false, ""},
		{"exe rejected", 100, "bad.exe", []byte("MZ"), false, ""},
		{"null byte csv rejected", 100, "nul.csv", []byte{'a', ',', 'b', 0x00, 'c'}, false, ""},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, ct, err := validatePricingDoc(tc.size, tc.filename, tc.head)
			if tc.wantOK && err != nil {
				t.Fatalf("expected valid, got err: %v", err)
			}
			if !tc.wantOK && err == nil {
				t.Fatalf("expected error, got ct=%q", ct)
			}
			if tc.wantOK && ct != tc.wantCT {
				t.Fatalf("want contentType %q, got %q", tc.wantCT, ct)
			}
		})
	}
}

func TestPricingDocNameRegex(t *testing.T) {
	if !pricingDocNameRe.MatchString("0123456789abcdef0123456789abcdef.xlsx") {
		t.Fatal("expected valid 32-hex filename to match")
	}
	for _, bad := range []string{"../secret.pdf", "012345.pdf", "0123456789abcdef0123456789abcdef.exe"} {
		if pricingDocNameRe.MatchString(bad) {
			t.Fatalf("expected %q to be rejected", bad)
		}
	}
}
