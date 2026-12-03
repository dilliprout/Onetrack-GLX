// Shared tender Section 1 data: preset options, EMD validation. Used by Add
// Tender and Add Lead (a Published lead captures the same tender spec).

export const STANDARD_PORTAL_SOURCES = ["GeM", "Private", "RTC", "CPPP", "eProcure"];
export const BID_TYPES = ["BID", "BID_TO_RA"];
export const SCOPE_TYPES = ["Supply", "Implementation", "Supply + Implementation", "Support", "N/A"];

// Tender Link must be an absolute http(s) URL — it is rendered as a clickable
// href, so anything else (javascript:, bare text) is rejected here and in the API.
export function isHttpUrl(s) {
  try {
    return /^https?:$/.test(new URL(s).protocol);
  } catch {
    return false;
  }
}
export const TENDER_LINK_ERROR = "Enter a valid link starting with http:// or https://";
export const STANDARD_CATEGORY_OPTIONS = [
  "End computing",
  "IT infra",
  "Non-IT infra",
  "Security",
  "Cloud",
  "Surveillance",
  "Software",
  "Manpower-augmentation",
];

// Every EMD field the No-EMD toggle clears.
export const EMD_DETAIL_FIELDS = {
  emd_amount: "",
  emd_exemption_types: [],
  emd_exemption_reason: "",
  emd_bank_name: "",
  emd_account_number: "",
  emd_ifsc_code: "",
  emd_branch: "",
  emd_beneficiary: "",
  emd_payable_at: "",
};

export function inputCls(err) {
  return `h-9 text-sm w-full bg-background ${err ? "border-destructive focus-visible:ring-destructive/30" : ""}`;
}

// EMD is raw data off the tender document: Online, DD, and exemption
// criteria are independent — tick whichever the document actually offers.
// Returns an errors object ({} when valid).
export function validateEmd(form, emdOnlineOn, emdDdOn) {
  const e = {};
  if (form.emd_not_applicable) return e;
  if (emdOnlineOn) {
    if (!form.emd_bank_name.trim()) e.emd_bank_name = "Bank name is required";
    if (!form.emd_account_number.trim())
      e.emd_account_number = "Account number is required";
    if (!form.emd_ifsc_code.trim()) e.emd_ifsc_code = "IFSC code is required";
  }
  if (emdDdOn) {
    if (!form.emd_beneficiary.trim())
      e.emd_beneficiary = "Beneficiary is required";
    if (!form.emd_payable_at.trim())
      e.emd_payable_at = "Payable at location is required";
  }
  if (!emdOnlineOn && !emdDdOn && form.emd_exemption_types.length === 0) {
    e.emd_mode =
      "Tick at least one: Online, DD, or an exemption criterion the tender document allows";
  }
  if (
    form.emd_exemption_types.includes("OTHER") &&
    !form.emd_exemption_reason.trim()
  ) {
    e.emd_exemption_reason = "Please specify the Other exemption criterion";
  }
  return e;
}

/**
 * Normalizes an extracted date value into strict "YYYY-MM-DD" for HTML5 <input type="date">.
 * Accepts YYYY-MM-DD, YYYY-MM-DDTHH:mm(:ss), YYYY-MM-DD HH:mm(:ss), and DD-MM-YYYY / DD/MM/YYYY.
 */
export function normalizeExtractedDate(val) {
  if (!val) return "";
  const s = String(val).trim();
  const datePart = s.split(/[T\s]/)[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
  const dmy = datePart.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return "";
}

/**
 * Normalizes an extracted datetime value into strict "YYYY-MM-DDTHH:mm" for HTML5 <input type="datetime-local">.
 */
export function normalizeExtractedDateTime(val) {
  if (!val) return "";
  const s = String(val).trim();
  const parts = s.split(/[T\s]+/);
  const datePart = normalizeExtractedDate(parts[0]);
  if (!datePart) return "";
  if (parts[1]) {
    const tm = parts[1].match(/^(\d{1,2}):(\d{2})/);
    if (tm) {
      const hh = tm[1].padStart(2, "0");
      const mm = tm[2];
      return `${datePart}T${hh}:${mm}`;
    }
  }
  return `${datePart}T16:00`;
}

/**
 * Resolves total tender quantity from extracted payload: prefers top-level `quantity`,
 * else sums product item quantities.
 */
export function resolveExtractedQuantity(data) {
  if (!data) return "";
  if (data.quantity !== undefined && data.quantity !== null && String(data.quantity).trim() !== "") {
    const q = Number(String(data.quantity).replace(/,/g, ""));
    if (!isNaN(q) && q > 0) return String(q);
  }
  if (Array.isArray(data.products) && data.products.length > 0) {
    const total = data.products.reduce((acc, p) => {
      const q = Number(String(p?.quantity ?? p?.qty ?? 0).replace(/,/g, ""));
      return acc + (!isNaN(q) && q > 0 ? q : 0);
    }, 0);
    if (total > 0) return String(total);
  }
  return "";
}

/** Converts a date/datetime string safely to ISO-8601 UTC or returns undefined. */
export function toIsoOrUndefined(val) {
  if (!val) return undefined;
  const d = new Date(val);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}
