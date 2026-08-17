/*
 * FormPreFillPanel — Mobile-optimized panel for copying profile data
 * to fill out Book 2 signing forms on any device.
 *
 * Three approaches (tabs):
 * 1. Quick Copy — Large tap-friendly buttons for each field, organized by category
 * 2. Copy All — Formatted text block to reference while filling forms
 * 3. Save Contact — Download profile as vCard for Android/iOS autofill integration
 */

import { useState, useCallback, useMemo } from "react";
import { useAuth } from "@/_core/hooks/useAuth";

import { trpc } from "@/lib/trpc";
import {
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  X,
  Clipboard,
  User,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Shield,
  Loader2,
  LogIn,
  AlertTriangle,
  Download,
  FileText,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";

interface FormPreFillPanelProps {
  localNumber: number;
  onClose: () => void;
  signingUrl?: string;
}

/* ─── Individual Copy Button ─── */
function CopyField({
  label,
  value,
  icon: Icon,
  large = false,
}: {
  label: string;
  value: string;
  icon?: React.ComponentType<{ className?: string }>;
  large?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (!value) return;
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
        toast.success(`${label} copied`);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {
        // Fallback for older browsers
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopied(true);
        toast.success(`${label} copied`);
        setTimeout(() => setCopied(false), 1500);
      });
  }, [value, label]);

  if (!value) return null;

  return (
    <button
      onClick={handleCopy}
      className={`flex items-center gap-2.5 w-full text-left transition-all active:scale-[0.98] ${
        large
          ? "px-3 py-2.5 hover:bg-amber-400/10/60 border border-amber-400/30/50 hover:border-amber-400/30"
          : "px-2 py-1.5 hover:bg-amber-400/10/50"
      } ${copied ? "bg-green-950/30 border-green-500/30" : ""}`}
    >
      {Icon && (
        <Icon
          className={`${large ? "w-4 h-4" : "w-3 h-3"} text-amber-400/50 shrink-0`}
        />
      )}
      <div className="flex-1 min-w-0">
        <div
          className="text-[9px] text-amber-400/50 uppercase tracking-widest"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {label}
        </div>
        <div
          className={`${large ? "text-sm" : "text-xs"} text-white truncate`}
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {value}
        </div>
      </div>
      {copied ? (
        <Check
          className={`${large ? "w-4 h-4" : "w-3 h-3"} text-green-400 shrink-0`}
        />
      ) : (
        <Copy
          className={`${large ? "w-4 h-4" : "w-3 h-3"} text-neutral-700 shrink-0`}
        />
      )}
    </button>
  );
}

/* ─── Category Group ─── */
function FieldGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      <div
        className="text-[9px] text-amber-400/60 uppercase tracking-widest px-3 pt-2 pb-1"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

type PanelTab = "quick" | "all" | "contact";

export default function FormPreFillPanel({
  localNumber,
  onClose,
  signingUrl,
}: FormPreFillPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<PanelTab>("quick");
  const [allCopied, setAllCopied] = useState(false);
  const { isAuthenticated, loading: authLoading } = useAuth();

  // Only fetch pre-fill data if authenticated
  const { data: preFillData, isLoading } = trpc.profile.getPreFillData.useQuery(
    { localNumber },
    { enabled: isAuthenticated, retry: false }
  );

  // Fetch vCard data only when on the contact tab
  const { data: vcardData, isLoading: vcardLoading } =
    trpc.formFill.generateVCard.useQuery(undefined, {
      enabled: isAuthenticated && activeTab === "contact",
      retry: false,
    });

  /* ─── Copy All as formatted text ─── */
  const allText = useMemo(() => {
    if (!preFillData) return "";
    const sections: string[] = [];

    // Personal
    const personal: string[] = [];
    if (preFillData.fullName) personal.push(`Name: ${preFillData.fullName}`);
    if (preFillData.firstName) personal.push(`First: ${preFillData.firstName}`);
    if (preFillData.lastName) personal.push(`Last: ${preFillData.lastName}`);
    if (preFillData.dateOfBirth)
      personal.push(`DOB: ${preFillData.dateOfBirth}`);
    if (personal.length)
      sections.push("── PERSONAL ──\n" + personal.join("\n"));

    // Contact
    const contact: string[] = [];
    if (preFillData.phone) contact.push(`Phone: ${preFillData.phone}`);
    if (preFillData.email) contact.push(`Email: ${preFillData.email}`);
    if (contact.length) sections.push("── CONTACT ──\n" + contact.join("\n"));

    // Address
    const address: string[] = [];
    if (preFillData.streetAddress)
      address.push(`Street: ${preFillData.streetAddress}`);
    if (preFillData.city) address.push(`City: ${preFillData.city}`);
    if (preFillData.state) address.push(`State: ${preFillData.state}`);
    if (preFillData.zipCode) address.push(`ZIP: ${preFillData.zipCode}`);
    if (address.length) sections.push("── ADDRESS ──\n" + address.join("\n"));

    // IBEW
    const ibew: string[] = [];
    if (preFillData.homeLocal)
      ibew.push(`Home Local: ${preFillData.homeLocal}`);
    if (preFillData.cardNumber) ibew.push(`Card #: ${preFillData.cardNumber}`);
    if (preFillData.classification)
      ibew.push(`Classification: ${preFillData.classification}`);
    if (preFillData.journeymanTicketDate)
      ibew.push(`Ticket Date: ${preFillData.journeymanTicketDate}`);
    if (preFillData.duesCurrentThrough)
      ibew.push(`Dues Through: ${preFillData.duesCurrentThrough}`);
    if (preFillData.ssnLast4) ibew.push(`SSN Last 4: ${preFillData.ssnLast4}`);
    if (preFillData.lastEmployer)
      ibew.push(`Last Employer: ${preFillData.lastEmployer}`);
    if (ibew.length) sections.push("── IBEW ──\n" + ibew.join("\n"));

    // CDL & Certs
    const certs: string[] = [];
    if (preFillData.cdlNumber)
      certs.push(`CDL: ${preFillData.cdlNumber} (${preFillData.cdlState})`);
    if (preFillData.cdlExpiration)
      certs.push(`CDL Exp: ${preFillData.cdlExpiration}`);
    if (preFillData.firstAidCprExpiration)
      certs.push(`CPR/FA Exp: ${preFillData.firstAidCprExpiration}`);
    if (preFillData.osha10 === "Yes") certs.push("OSHA 10: Yes");
    if (preFillData.osha30 === "Yes") certs.push("OSHA 30: Yes");
    if (preFillData.drugTestCurrent === "Yes") certs.push("Drug Test: Current");
    if (preFillData.drugTestExpiration)
      certs.push(`Drug Test Exp: ${preFillData.drugTestExpiration}`);
    if (preFillData.dotMedicalCard === "Yes")
      certs.push("DOT Medical: Current");
    if (preFillData.dotMedicalExpiration)
      certs.push(`DOT Med Exp: ${preFillData.dotMedicalExpiration}`);
    if (certs.length) sections.push("── CERTS & CDL ──\n" + certs.join("\n"));

    return sections.join("\n\n");
  }, [preFillData]);

  const handleCopyAll = useCallback(() => {
    if (!allText) return;
    navigator.clipboard
      .writeText(allText)
      .then(() => {
        setAllCopied(true);
        toast.success("All info copied to clipboard!");
        setTimeout(() => setAllCopied(false), 2000);
      })
      .catch(() => {
        // Fallback
        const ta = document.createElement("textarea");
        ta.value = allText;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setAllCopied(true);
        toast.success("All info copied to clipboard!");
        setTimeout(() => setAllCopied(false), 2000);
      });
  }, [allText]);

  /* ─── Download vCard ─── */
  const handleDownloadVCard = useCallback(() => {
    if (!vcardData?.vcard) return;
    const blob = new Blob([vcardData.vcard], {
      type: "text/vcard;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = vcardData.filename || "ibew-profile.vcf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("vCard downloaded! Open it to save as a contact.");
  }, [vcardData]);

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[340px] max-w-[calc(100vw-2rem)] max-h-[80vh] bg-neutral-950 border border-amber-400/30 shadow-2xl shadow-amber-400/10 flex flex-col rounded-sm">
      {/* ─── Header ─── */}
      <div className="flex items-center justify-between px-3 py-2 bg-amber-400/10 border-b border-amber-400/20">
        <div className="flex items-center gap-2">
          <Clipboard className="w-4 h-4 text-amber-400" />
          <span
            className="text-xs text-amber-400 uppercase tracking-widest font-bold"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Pre-Fill — L.U. #{localNumber}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1 text-amber-400/60 hover:text-amber-400 transition-colors"
          >
            {collapsed ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          <button
            onClick={onClose}
            className="p-1 text-amber-400/60 hover:text-red-400 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* ─── Loading ─── */}
          {(authLoading || isLoading) && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
            </div>
          )}

          {/* ─── Not authenticated ─── */}
          {!authLoading && !isAuthenticated && (
            <div className="p-4 text-center">
              <LogIn className="w-8 h-8 text-amber-400 mx-auto mb-3" />
              <p
                className="text-sm text-white mb-2"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Sign In Required
              </p>
              <p
                className="text-[11px] text-amber-400/60 mb-4"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Sign in to use the form pre-fill feature.
              </p>
              <a
                href="/login"
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </a>
            </div>
          )}

          {/* ─── No profile data ─── */}
          {!authLoading && isAuthenticated && !isLoading && !preFillData && (
            <div className="p-4 text-center">
              <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-3" />
              <p
                className="text-sm text-white mb-2"
                style={{ fontFamily: "var(--font-display)" }}
              >
                No Profile Data
              </p>
              <p
                className="text-[11px] text-amber-400/60 mb-4"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Go to your Dashboard to fill in your personal info first.
              </p>
              <a
                href="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
              >
                <User className="w-3.5 h-3.5" />
                Go to Dashboard
              </a>
            </div>
          )}

          {/* ─── Authenticated with data ─── */}
          {!authLoading && isAuthenticated && !isLoading && preFillData && (
            <>
              {/* Tab Bar */}
              <div className="flex border-b border-amber-400/30">
                {[
                  { key: "quick" as PanelTab, label: "Quick Copy", icon: Copy },
                  { key: "all" as PanelTab, label: "Copy All", icon: FileText },
                  {
                    key: "contact" as PanelTab,
                    label: "Save Contact",
                    icon: Download,
                  },
                ].map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex-1 flex items-center justify-center gap-1 px-1 py-2 text-[9px] uppercase tracking-widest transition-colors ${
                      activeTab === tab.key
                        ? "text-amber-400 border-b-2 border-amber-400 bg-amber-400/5"
                        : "text-amber-400/50 hover:text-amber-300"
                    }`}
                  >
                    <tab.icon className="w-3 h-3" />
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* ═══ Tab: Quick Copy ═══ */}
              {activeTab === "quick" && (
                <>
                  <div className="overflow-y-auto max-h-[50vh]">
                    <FieldGroup title="Personal">
                      <CopyField
                        label="Full Name"
                        value={preFillData.fullName}
                        icon={User}
                        large
                      />
                      <CopyField
                        label="First Name"
                        value={preFillData.firstName}
                        icon={User}
                        large
                      />
                      <CopyField
                        label="Last Name"
                        value={preFillData.lastName}
                        icon={User}
                        large
                      />
                      <CopyField
                        label="Date of Birth"
                        value={preFillData.dateOfBirth}
                        large
                      />
                    </FieldGroup>

                    <FieldGroup title="Contact">
                      <CopyField
                        label="Phone"
                        value={preFillData.phone}
                        icon={Phone}
                        large
                      />
                      <CopyField
                        label="Email"
                        value={preFillData.email}
                        icon={Mail}
                        large
                      />
                    </FieldGroup>

                    <FieldGroup title="Address">
                      <CopyField
                        label="Full Address"
                        value={preFillData.fullAddress}
                        icon={MapPin}
                        large
                      />
                      <CopyField
                        label="Street"
                        value={preFillData.streetAddress}
                        icon={MapPin}
                        large
                      />
                      <CopyField label="City" value={preFillData.city} large />
                      <CopyField
                        label="State"
                        value={preFillData.state}
                        large
                      />
                      <CopyField
                        label="ZIP"
                        value={preFillData.zipCode}
                        large
                      />
                    </FieldGroup>

                    <FieldGroup title="IBEW Membership">
                      <CopyField
                        label="Home Local"
                        value={preFillData.homeLocal}
                        icon={CreditCard}
                        large
                      />
                      <CopyField
                        label="Card Number"
                        value={preFillData.cardNumber}
                        icon={CreditCard}
                        large
                      />
                      <CopyField
                        label="Classification"
                        value={preFillData.classification}
                        large
                      />
                      <CopyField
                        label="Ticket Date"
                        value={preFillData.journeymanTicketDate}
                        large
                      />
                      <CopyField
                        label="Dues Through"
                        value={preFillData.duesCurrentThrough}
                        large
                      />
                      <CopyField
                        label="SSN Last 4"
                        value={preFillData.ssnLast4}
                        large
                      />
                      <CopyField
                        label="Last Employer"
                        value={preFillData.lastEmployer}
                        large
                      />
                    </FieldGroup>

                    <FieldGroup title="CDL & Certifications">
                      <CopyField
                        label="CDL Class"
                        value={preFillData.cdlClass}
                        icon={Shield}
                        large
                      />
                      <CopyField
                        label="CDL Number"
                        value={preFillData.cdlNumber}
                        icon={Shield}
                        large
                      />
                      <CopyField
                        label="CDL State"
                        value={preFillData.cdlState}
                        large
                      />
                      <CopyField
                        label="CDL Expiration"
                        value={preFillData.cdlExpiration}
                        large
                      />
                      <CopyField
                        label="CPR/FA Expiration"
                        value={preFillData.firstAidCprExpiration}
                        large
                      />
                      <CopyField
                        label="OSHA 10"
                        value={preFillData.osha10}
                        large
                      />
                      <CopyField
                        label="OSHA 30"
                        value={preFillData.osha30}
                        large
                      />
                      <CopyField
                        label="Drug Test"
                        value={preFillData.drugTestCurrent}
                        large
                      />
                      <CopyField
                        label="Drug Test Exp"
                        value={preFillData.drugTestExpiration}
                        large
                      />
                      <CopyField
                        label="DOT Medical"
                        value={preFillData.dotMedicalCard}
                        large
                      />
                      <CopyField
                        label="DOT Med Exp"
                        value={preFillData.dotMedicalExpiration}
                        large
                      />
                    </FieldGroup>
                  </div>

                  {/* Open Form button */}
                  {signingUrl && (
                    <div className="border-t border-amber-400/30 p-2">
                      <a
                        href={signingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2 w-full px-3 py-2 bg-green-600 text-white text-[10px] uppercase tracking-wider font-bold hover:bg-green-500 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Signing Form
                      </a>
                    </div>
                  )}
                </>
              )}

              {/* ═══ Tab: Copy All ═══ */}
              {activeTab === "all" && (
                <div className="p-3 space-y-3">
                  <p
                    className="text-[10px] text-amber-400/60"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Copy all your info as a text block. Open the signing form in
                    another tab and paste from your clipboard or reference this
                    text while filling fields.
                  </p>

                  {/* Preview */}
                  <div
                    className="bg-neutral-900 border border-amber-400/30 p-3 max-h-[40vh] overflow-y-auto text-[11px] text-neutral-300 whitespace-pre-wrap leading-relaxed"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {allText}
                  </div>

                  {/* Copy button */}
                  <button
                    onClick={handleCopyAll}
                    className={`w-full flex items-center justify-center gap-2 px-4 py-3 text-xs font-bold uppercase tracking-wider transition-all active:scale-[0.98] ${
                      allCopied
                        ? "bg-green-500 text-black"
                        : "bg-amber-400 text-black hover:bg-amber-300"
                    }`}
                  >
                    {allCopied ? (
                      <>
                        <Check className="w-4 h-4" />
                        Copied to Clipboard!
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copy All to Clipboard
                      </>
                    )}
                  </button>

                  {signingUrl && (
                    <a
                      href={signingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 w-full px-3 py-2 bg-green-600 text-white text-[10px] uppercase tracking-wider font-bold hover:bg-green-500 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Signing Form
                    </a>
                  )}
                </div>
              )}

              {/* ═══ Tab: Save Contact ═══ */}
              {activeTab === "contact" && (
                <div className="p-3 space-y-3">
                  <div
                    className="text-[10px] text-amber-400 uppercase tracking-widest font-bold mb-1"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Save as Phone Contact
                  </div>
                  <p
                    className="text-[11px] text-amber-400/70"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Download your profile as a contact file (.vcf). Save it to
                    your phone's contacts, then your browser can use it for
                    autofill on any form.
                  </p>

                  <div className="bg-neutral-900 border border-amber-400/30 p-3 space-y-2">
                    <div
                      className="text-[10px] text-amber-400/60 uppercase tracking-widest"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      How it works
                    </div>
                    <div
                      className="space-y-1.5 text-[11px] text-amber-400/70"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      <div className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold shrink-0 w-4 text-center">
                          1
                        </span>
                        <p>Tap "Download Contact" below</p>
                      </div>
                      <div className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold shrink-0 w-4 text-center">
                          2
                        </span>
                        <p>Save the contact to your phone</p>
                      </div>
                      <div className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold shrink-0 w-4 text-center">
                          3
                        </span>
                        <p>
                          On Chrome:{" "}
                          <span className="text-white">
                            Settings → Addresses
                          </span>{" "}
                          — add your info or let Chrome use your contacts
                        </p>
                      </div>
                      <div className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold shrink-0 w-4 text-center">
                          4
                        </span>
                        <p>
                          When filling a form, Chrome will suggest your
                          name/email/phone/address automatically
                        </p>
                      </div>
                    </div>
                  </div>

                  {vcardLoading ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                    </div>
                  ) : vcardData?.success ? (
                    <button
                      onClick={handleDownloadVCard}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-amber-400 text-black text-xs font-bold uppercase tracking-wider hover:bg-amber-300 transition-all active:scale-[0.98]"
                    >
                      <Download className="w-4 h-4" />
                      Download Contact (.vcf)
                    </button>
                  ) : (
                    <div className="text-center py-2">
                      <p
                        className="text-[11px] text-amber-400/60"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {vcardData?.message ||
                          "Could not generate contact file."}
                      </p>
                    </div>
                  )}

                  <div className="border-t border-amber-400/30 pt-3">
                    <div
                      className="text-[10px] text-amber-400/50 uppercase tracking-widest mb-1.5"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      What gets saved
                    </div>
                    <p
                      className="text-[10px] text-amber-400/60"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      Name, phone, email, and address are saved as standard
                      contact fields. IBEW-specific info (card number,
                      classification, CDL, certifications) is stored in the
                      contact's Notes field for your reference.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
