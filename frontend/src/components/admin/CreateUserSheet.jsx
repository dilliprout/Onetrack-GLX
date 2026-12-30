import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  Loader2,
  Eye,
  EyeOff,
  UserPlus,
  X,
  Star,
  Shield,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";

import { createUser } from "../../services/users";
import { nextUsername } from "../../lib/username";
import { ASSIGNABLE_ROLES, ROLE_LABELS } from "./RoleBadge";

const ROLE_ABILITIES = {
  MANAGING_DIRECTOR: "Can create tenders and perform admin-level review and approval, including EMD decisions, through system administration access.",
  ACCOUNTS_MANAGER: "Tender review and approval; can act as the assigned Account Manager. This role alone does not grant tender creation by default.",
  PRESALES_MANAGER: "Pre-sales, OEM mapping and manager-level tender review. This role alone does not grant tender creation by default.",
  SALES_MANAGER: "Tender review and approval; can act as the assigned Account Manager. This role alone does not grant tender creation by default.",
  REPORTING_MANAGER: "Create and manage tenders; review and approve tender work.",
  BID_MANAGER: "Create and manage tenders; review pricing and tender approvals.",
  BID_EXECUTIVE: "Create tenders and work on tender stages; individual stage restrictions may apply.",
  DELIVERY_MANAGER: "View tender stages and reports. Tender editing is not granted by default.",
  FINANCE_MANAGER: "Work on EMD and financial documents; access to stage workspaces is limited by role.",
  FINANCE_EXECUTIVE: "Support EMD processing and financial documents; access to stage workspaces is limited by role.",
  SOFTWARE_DEVELOPER: "Create and manage tenders and access administrative functions.",
};

const PHASE_GUIDE = [
  ["Tender identification", "Complete the stage with remarks.", "Tender creation requires the create permission."],
  ["Primary Review", "Finalize OEMs, confirm the checklist and set EMD when allowed by the tender assignment and system mode.", "Each product needs an OEM; the EMD decision and checklist confirmation must be saved before completion."],
  ["OEM authorization", "Manage OEM authorization and complete the stage with remarks.", "Primary Review must be complete."],
  ["Pricing request", "Prepare pricing and request approval; editing can depend on role and tender assignment.", "During the approval phase, an eligible approver must approve pricing before completion."],
  ["Document checklist", "Prepare the checklist and complete the stage with required remarks.", "Primary Review must be complete."],
  ["EMD processing", "Advance after EMD is marked ready.", "Finance marks EMD ready; an admin can override. Exempt or not applicable EMD is skipped."],
  ["Internal approval", "Advance after internal sign-off is recorded.", "The assigned Reporting Manager or Account Manager, an eligible manager or admin can sign off; a Bid Owner may approve the fallback when neither is assigned."],
  ["Tender submission", "Confirm submission and its final price, then complete the stage.", "Internal sign-off must be complete first."],
  ["Technical evaluation", "Record evaluation results and work on document shortfalls.", "The selected Reporting Manager or Account Manager, or an admin, approves a shortfall; complete it before recording a passing result."],
  ["Financial evaluation", "Record the financial result and required remarks.", "The preceding stage must be ready."],
  ["Award and handover", "Update handover details and close the stage.", "Complete the applicable PO, guarantee, delivery and EMD return requirements."],
];

function getStagePreview(roles, index) {
  const finance = roles.some((r) => ["FINANCE_MANAGER", "FINANCE_EXECUTIVE"].includes(r));
  const fullWorkspace = roles.some((r) => !["FINANCE_MANAGER", "FINANCE_EXECUTIVE"].includes(r));
  const canEdit = roles.some((r) => r !== "DELIVERY_MANAGER");
  const canCreate = roles.some((r) => ["MANAGING_DIRECTOR", "REPORTING_MANAGER", "BID_MANAGER", "BID_EXECUTIVE", "SOFTWARE_DEVELOPER"].includes(r));
  const workspace = fullWorkspace || (finance && [0, 4, 5, 7, 10].includes(index));
  if (!workspace) return { label: "No workspace access", action: "This role does not open this stage workspace by default." };
  if (!canEdit) return { label: "View only", action: "Can view the workspace when available. Tender editing is not granted by default." };
  if (index === 0) return { label: canCreate ? "Can create" : "Can work", action: canCreate ? "Create a tender and complete this stage with remarks." : "Can work on this stage; tender creation requires an additional permission." };
  if (index === 5 && finance) return { label: "Finance actions", action: "Process EMD and mark it ready; advance when the stage is available." };
  if (index === 5) return { label: "Finance needed", action: "Eligible roles can alert Finance and advance after EMD is ready." };
  return { label: [1, 3, 6, 8].includes(index) ? "Conditions apply" : "Can work", action: PHASE_GUIDE[index][1] };
}

// ── Form initial state ────────────────────────────────────────────────────────
const INITIAL_FORM = {
  employee_code: "",
  full_name: "",
  username: "",
  email: "",
  phone: "",
  department: "",
  password: "",
  roles: [], // index 0 is Primary, index 1 is Secondary
};

// ── Framer Motion variants ────────────────────────────────────────────────────
const backdropVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.22, ease: "easeOut" },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.18, ease: "easeIn" },
  },
};

const panelVariants = {
  hidden: { x: "100%" },
  visible: {
    x: 0,
    transition: {
      type: "spring",
      stiffness: 320,
      damping: 32,
      mass: 0.85,
    },
  },
  exit: {
    x: "100%",
    transition: {
      type: "tween",
      duration: 0.22,
      ease: [0.32, 0.72, 0, 1],
    },
  },
};

// Floating close button: enters from the left as panel opens
const closeButtonVariants = {
  hidden: { opacity: 0, scale: 0.7, x: 16 },
  visible: {
    opacity: 1,
    scale: 1,
    x: 0,
    transition: { delay: 0.12, type: "spring", stiffness: 400, damping: 28 },
  },
  exit: {
    opacity: 0,
    scale: 0.7,
    x: 16,
    transition: { duration: 0.12 },
  },
};

/**
 * CreateUserSheet
 *
 * Right-panel drawer with primary & secondary role selection (max 2 roles).
 */
export function CreateUserSheet({ open, onOpenChange, onCreated }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  // Lock body scroll while sheet is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // Close on Escape key
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape" && open && !loading) requestClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading]);

  function resetForm() {
    setForm(INITIAL_FORM);
    setFieldErrors({});
    setShowPassword(false);
  }

  function requestClose() {
    if (loading) return;
    resetForm();
    onOpenChange(false);
  }

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key])
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  // The username follows the email (the part before the @) until someone types a username of their own.
  function setEmail(value) {
    setForm((prev) => ({
      ...prev,
      email: value,
      username: nextUsername(prev.username, prev.email, value),
    }));
    if (fieldErrors.username || fieldErrors.email)
      setFieldErrors((prev) => ({ ...prev, username: undefined, email: undefined }));
  }

  function toggleRole(role) {
    setForm((prev) => {
      const isAlreadySelected = prev.roles.includes(role);
      if (isAlreadySelected) {
        return {
          ...prev,
          roles: prev.roles.filter((r) => r !== role),
        };
      }

      return {
        ...prev,
        roles: [...prev.roles, role],
      };
    });
    if (fieldErrors.roles)
      setFieldErrors((prev) => ({ ...prev, roles: undefined }));
  }

  function setPrimaryRole(role) {
    if (!form.roles.includes(role)) return;
    if (form.roles[0] === role) return;
    const remaining = form.roles.filter((r) => r !== role);
    setForm((prev) => ({
      ...prev,
      roles: [role, ...remaining],
    }));
  }

  function validate() {
    const errors = {};
    if (!form.employee_code.trim()) errors.employee_code = "Required";
    if (!form.full_name.trim()) errors.full_name = "Required";
    if (!form.username.trim()) errors.username = "Required";
    if (!form.password) errors.password = "Required";
    else if (form.password.length < 8) errors.password = "Minimum 8 characters";
    if (form.roles.length === 0) errors.roles = "Select at least one role";
    return errors;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      const payload = {
        employee_code: form.employee_code.trim(),
        full_name: form.full_name.trim(),
        username: form.username.trim().toLowerCase(),
        password: form.password,
        roles: form.roles, // [primaryRole, ...additionalRoles]
        ...(form.email.trim() && { email: form.email.trim() }),
        ...(form.phone.trim() && { phone: form.phone.trim() }),
        ...(form.department.trim() && { department: form.department.trim() }),
      };

      const result = await createUser(payload);

      if (result.ok && result.success) {
        toast.success(`User "@${form.username}" created successfully`);
        onCreated?.(result.data);
        requestClose();
      } else {
        const msg = result.error?.message || "Failed to create user";
        const code = result.error?.code;
        if (code === "CONFLICT" && msg.toLowerCase().includes("username")) {
          setFieldErrors({ username: "Username already exists" });
        } else if (code === "CONFLICT" && msg.toLowerCase().includes("email")) {
          setFieldErrors({ email: "This email already belongs to another user" });
        } else if (
          code === "CONFLICT" &&
          msg.toLowerCase().includes("employee")
        ) {
          setFieldErrors({ employee_code: "Employee code already exists" });
        } else if (
          code === "VALIDATION_ERROR" &&
          msg.toLowerCase().includes("role")
        ) {
          setFieldErrors({ roles: result.error?.details || msg });
        } else {
          toast.error(msg);
        }
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const primaryRole = form.roles[0] || null;

  // ── Render via portal so nothing clips ───────────────────────────────────
  const content = (
    <AnimatePresence mode="wait">
      {open && (
        <>
          {/* ── Backdrop ──────────────────────────────────────────────────── */}
          <motion.div
            key="cu-backdrop"
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-40 bg-foreground/10 backdrop-blur-[2px]"
            onClick={requestClose}
            aria-hidden="true"
          />

          {/* ── Panel wrapper (relative anchor for floating button) ─────── */}
          <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-1/2 flex">
            {/* ── Floating close button ──────────────────────────────────── */}
            <motion.button
              key="cu-close-btn"
              variants={closeButtonVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={requestClose}
              disabled={loading}
              aria-label="Close panel"
              className="
                absolute -left-15 top-1/2 -translate-y-1/2
                size-12 rounded-full
                bg-primary text-primary-foreground shadow-xl
                flex items-center justify-center
                hover:bg-primary/90 hover:scale-110
                active:scale-95
                transition-all duration-150
                disabled:pointer-events-none disabled:opacity-50
                z-10
              "
            >
              <X className="size-4" />
            </motion.button>

            {/* ── Sliding panel ─────────────────────────────────────────── */}
            <motion.div
              key="cu-panel"
              variants={panelVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="
                flex flex-col w-full
                bg-card border-l border-border shadow-2xl
                overflow-hidden
              "
              role="dialog"
              aria-modal="true"
              aria-label="Create new user"
            >
              {/* ── Panel Header ──────────────────────────────────────────── */}
              <div className="flex items-center justify-between px-6 py-5 border-b border-border shrink-0">
                <div className="space-y-0.5">
                  <h2 className="font-heading text-base font-semibold text-foreground flex items-center gap-2">
                    <UserPlus className="size-4 text-primary" />
                    Create New User
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Assign basic details and one or more system roles. The
                    first role you pick is the Primary role.
                  </p>
                </div>
                {/* Mobile close button */}
                <button
                  onClick={requestClose}
                  disabled={loading}
                  className="
                    sm:hidden size-8 rounded-md flex items-center justify-center
                    text-muted-foreground hover:text-foreground hover:bg-muted
                    transition-colors disabled:pointer-events-none
                  "
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* ── Scrollable Form Body ───────────────────────────────────── */}
              <ScrollArea className="flex-1">
                <div className="px-6 py-6">
                  <form
                    id="create-user-sheet-form"
                    onSubmit={handleSubmit}
                    noValidate
                  >
                    <div className="grid gap-5">
                      {/* Row 1: Employee Code + Full Name */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="cus-employee-code">
                            Employee Code{" "}
                            <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id="cus-employee-code"
                            placeholder="EMP001"
                            value={form.employee_code}
                            onChange={(e) =>
                              setField("employee_code", e.target.value)
                            }
                            aria-invalid={!!fieldErrors.employee_code}
                            disabled={loading}
                          />
                          {fieldErrors.employee_code && (
                            <p className="text-xs text-destructive">
                              {fieldErrors.employee_code}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="cus-full-name">
                            Full Name{" "}
                            <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id="cus-full-name"
                            placeholder="Jane Smith"
                            value={form.full_name}
                            onChange={(e) =>
                              setField("full_name", e.target.value)
                            }
                            aria-invalid={!!fieldErrors.full_name}
                            disabled={loading}
                          />
                          {fieldErrors.full_name && (
                            <p className="text-xs text-destructive">
                              {fieldErrors.full_name}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Username */}
                      <div className="space-y-1.5">
                        <Label htmlFor="cus-username">
                          Username <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="cus-username"
                          placeholder="filled in from the email"
                          value={form.username}
                          onChange={(e) => setField("username", e.target.value)}
                          aria-invalid={!!fieldErrors.username}
                          disabled={loading}
                        />
                        {fieldErrors.username && (
                          <p className="text-xs text-destructive">
                            {fieldErrors.username}
                          </p>
                        )}
                      </div>

                      {/* Row 3: Email + Phone */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="cus-email">Email</Label>
                          <Input
                            id="cus-email"
                            type="email"
                            placeholder="jane@company.com"
                            value={form.email}
                            onChange={(e) => setEmail(e.target.value)}
                            aria-invalid={!!fieldErrors.email}
                            disabled={loading}
                          />
                          {fieldErrors.email && (
                            <p className="text-xs text-destructive">
                              {fieldErrors.email}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="cus-phone">Phone</Label>
                          <Input
                            id="cus-phone"
                            type="tel"
                            placeholder="9876543210"
                            value={form.phone}
                            onChange={(e) => setField("phone", e.target.value)}
                            disabled={loading}
                          />
                        </div>
                      </div>

                      {/* Row 4: Department */}
                      <div className="space-y-1.5">
                        <Label htmlFor="cus-department">Department</Label>
                        <Input
                          id="cus-department"
                          placeholder="e.g. IT, Sales, Finance"
                          value={form.department}
                          onChange={(e) =>
                            setField("department", e.target.value)
                          }
                          disabled={loading}
                        />
                      </div>

                      {/* Row 5: Temporary Password */}
                      <div className="space-y-1.5">
                        <Label htmlFor="cus-password">
                          Temporary Password{" "}
                          <span className="text-destructive">*</span>
                        </Label>
                        <div className="relative">
                          <Input
                            id="cus-password"
                            type={showPassword ? "text" : "password"}
                            placeholder="Min. 8 characters"
                            value={form.password}
                            onChange={(e) =>
                              setField("password", e.target.value)
                            }
                            aria-invalid={!!fieldErrors.password}
                            disabled={loading}
                            className="pr-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                            tabIndex={-1}
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                          >
                            {showPassword ? (
                              <EyeOff className="size-4" />
                            ) : (
                              <Eye className="size-4" />
                            )}
                          </button>
                        </div>
                        {fieldErrors.password && (
                          <p className="text-xs text-destructive">
                            {fieldErrors.password}
                          </p>
                        )}
                      </div>

                      <Separator />

                      {/* Row 6: Role Selection (first = Primary, any number may follow) */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <Label className="flex items-center gap-1.5">
                            Assigned Roles{" "}
                            <span className="text-destructive">*</span>
                          </Label>
                          <span className="text-xs text-muted-foreground">
                            {form.roles.length} selected
                          </span>
                        </div>

                        {/* Primary / Secondary Indicators */}
                        {form.roles.length > 0 && (
                          <div className="p-3 rounded-lg border border-primary/20 bg-primary/5 space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-foreground text-[11px] uppercase tracking-wide">
                                Role Priority
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2 items-center">
                              {primaryRole && (
                                <Badge className="text-[10px] font-bold bg-amber-500 text-white gap-1 py-0.5 px-2 shadow-2xs">
                                  <Star className="size-3 fill-white" />{" "}
                                  Primary:{" "}
                                  {ROLE_LABELS[primaryRole]?.label ||
                                    primaryRole}
                                </Badge>
                              )}
                              {form.roles.slice(1).map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  title="Make Primary"
                                  onClick={() => setPrimaryRole(r)}
                                >
                                  <Badge className="text-[10px] font-bold bg-blue-600 text-white gap-1 py-0.5 px-2 shadow-2xs cursor-pointer">
                                    <Shield className="size-3" /> Additional:{" "}
                                    {ROLE_LABELS[r]?.label || r}
                                  </Badge>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          {ASSIGNABLE_ROLES.map((role) => {
                            const isPrimary = form.roles[0] === role;
                            const isSecondary = form.roles.indexOf(role) > 0;
                            const checked = isPrimary || isSecondary;

                            return (
                              <button
                                key={role}
                                type="button"
                                onClick={() => toggleRole(role)}
                                disabled={loading}
                                className={`
                                flex items-center justify-between gap-2 rounded-md border px-3 py-2.5
                                text-xs font-medium text-left transition-all duration-150
                                ${
                                  isPrimary
                                    ? "border-amber-400 bg-amber-500/10 text-foreground shadow-xs ring-1 ring-amber-400/30"
                                    : isSecondary
                                      ? "border-blue-400 bg-blue-500/10 text-foreground shadow-xs ring-1 ring-blue-400/30"
                                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:border-muted-foreground/30"
                                }
                              `}
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <span
                                    className={`
                                    size-3.5 rounded-sm border flex items-center justify-center shrink-0 transition-colors
                                    ${
                                      isPrimary
                                        ? "border-amber-500 bg-amber-500 text-white"
                                        : isSecondary
                                          ? "border-blue-500 bg-blue-500 text-white"
                                          : "border-muted-foreground/40"
                                    }
                                  `}
                                  >
                                    {checked && (
                                      <svg
                                        viewBox="0 0 10 10"
                                        className="size-2.5 fill-current"
                                      >
                                        <path
                                          d="M1.5 5L4 7.5L8.5 2.5"
                                          stroke="currentColor"
                                          strokeWidth="1.5"
                                          fill="none"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        />
                                      </svg>
                                    )}
                                  </span>
                                  <span className="truncate">
                                    {ROLE_LABELS[role]?.label ?? role}
                                  </span>
                                </div>

                                {isPrimary && (
                                  <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                                    ★ Primary
                                  </span>
                                )}
                                {isSecondary && (
                                  <span className="text-[9px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                                    Additional
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {form.roles.length > 0 && (
                          <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-4" aria-label="Selected role abilities">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Selected role abilities</p>
                              <p className="mt-1 text-xs text-muted-foreground">Default abilities for each selected role. Multiple roles combine access.</p>
                            </div>
                            <div className="space-y-3">
                              {form.roles.map((role) => (
                                <div key={role} className="text-xs">
                                  <p className="font-semibold text-foreground">{ROLE_LABELS[role]?.label ?? role}</p>
                                  <p className="mt-1 text-muted-foreground">{ROLE_ABILITIES[role]}</p>
                                  {(role === "FINANCE_MANAGER" || role === "FINANCE_EXECUTIVE") && (
                                    <p className="mt-1 text-muted-foreground">Stage workspaces: 1, 5, 6, 8 and 11, unless another role grants wider access.</p>
                                  )}
                                </div>
                              ))}
                            </div>
                            <div className="space-y-2">
                              <div><p className="text-[11px] font-bold uppercase tracking-wider text-primary">Tender workflow access</p><p className="text-sm font-semibold text-foreground">What can this user do?</p><p className="text-xs text-muted-foreground">Combined default access for the selected roles · 11 stages</p></div>
                              <div className="overflow-hidden rounded-lg border border-border bg-background">
                                {PHASE_GUIDE.map(([title, , condition], index) => {
                                  const preview = getStagePreview(form.roles, index);
                                  const blocked = preview.label === "No workspace access" || preview.label === "View only";
                                  return (
                                    <details key={title} className="group border-b border-border last:border-b-0" open={index === 1 ? true : undefined}>
                                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-3 text-xs [&::-webkit-details-marker]:hidden">
                                        <span className="w-5 shrink-0 font-bold text-primary">{String(index + 1).padStart(2, "0")}</span>
                                        <span className="flex-1 font-semibold text-foreground">{title}</span>
                                        <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold text-muted-foreground">{preview.label}</span>
                                        <span aria-hidden="true" className="text-muted-foreground">⌄</span>
                                      </summary>
                                      <div className="grid gap-2 px-3 pb-3 pl-10 text-xs sm:grid-cols-2">
                                        <div className="rounded-md bg-muted/50 p-3"><p className="font-semibold text-foreground">{blocked ? "Access" : "Can do"}</p><p className="mt-1 text-muted-foreground">{preview.action}</p></div>
                                        {!blocked && <div className="rounded-md bg-amber-500/10 p-3"><p className="font-semibold text-foreground">{[3, 5, 6, 8].includes(index) ? "Approval or next step" : "Conditions"}</p><p className="mt-1 text-muted-foreground">{condition}</p></div>}
                                      </div>
                                    </details>
                                  );
                                })}
                              </div>
                            </div>
                            <p className="text-xs text-muted-foreground">Actual access can also depend on tender assignment, system settings, stage readiness and individual permission overrides.</p>
                          </section>
                        )}
                        {fieldErrors.roles && (
                          <p className="text-xs text-destructive">
                            {fieldErrors.roles}
                          </p>
                        )}
                      </div>
                    </div>
                  </form>
                </div>
              </ScrollArea>

              {/* ── Sticky Footer ─────────────────────────────────────────── */}
              <div className="shrink-0 flex items-center justify-end gap-2 px-6 py-4 border-t border-border bg-card">
                <Button
                  variant="outline"
                  onClick={requestClose}
                  disabled={loading}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="create-user-sheet-form"
                  disabled={loading}
                  className="min-w-[120px]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Creating…
                    </>
                  ) : (
                    "Create User"
                  )}
                </Button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );

  return createPortal(content, document.body);
}
