/*
 * Design: Industrial Brutalism - My Info Page
 * PURPOSE: Store personal information locally so linemen can quickly
 * copy/paste when filling out book signing forms and storm roster signups.
 * All data stored in localStorage — never sent to a server.
 */

import { useState, useEffect } from "react";
import {
  User,
  Save,
  Copy,
  Check,
  Shield,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Briefcase,
  FileText,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

interface PersonalInfo {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  ibewCardNumber: string;
  homeLocal: string;
  classification: string;
  journeymanTicketDate: string;
  cdlNumber: string;
  cdlState: string;
  cprFirstAidExpiry: string;
  osha10Cert: string;
  poleTopRescue: string;
  bucketRescue: string;
  medCardExpiry: string;
  notes: string;
}

const DEFAULT_INFO: PersonalInfo = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  state: "",
  zip: "",
  ibewCardNumber: "",
  homeLocal: "",
  classification: "",
  journeymanTicketDate: "",
  cdlNumber: "",
  cdlState: "",
  cprFirstAidExpiry: "",
  osha10Cert: "",
  poleTopRescue: "",
  bucketRescue: "",
  medCardExpiry: "",
  notes: "",
};

const STORAGE_KEY = "tramp-guide-my-info";

function Field({
  label,
  value,
  onChange,
  icon: Icon,
  placeholder,
  type = "text",
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  icon?: React.ComponentType<{ className?: string }>;
  placeholder?: string;
  type?: string;
  wide?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className={`${wide ? "col-span-1 sm:col-span-2" : ""}`}>
      <label className="flex items-center gap-1.5 mb-1.5">
        {Icon && <Icon className="w-3 h-3 text-amber-400/50" />}
        <span
          className="text-[10px] text-amber-400/60 uppercase tracking-widest"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {label}
        </span>
      </label>
      <div className="flex items-stretch gap-0">
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
          style={{ fontFamily: "var(--font-mono)" }}
        />
        <button
          onClick={handleCopy}
          disabled={!value}
          className="px-2.5 border border-l-0 border-amber-400/30 text-amber-400/50 hover:text-amber-400 hover:bg-amber-400/10 transition-colors disabled:opacity-30 disabled:cursor-default"
          title="Copy to clipboard"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-green-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

export default function MyInfo() {
  const [info, setInfo] = useState<PersonalInfo>(DEFAULT_INFO);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        setInfo({ ...DEFAULT_INFO, ...JSON.parse(saved) });
      } catch {
        // ignore
      }
    }
  }, []);

  const updateField = (key: keyof PersonalInfo, value: string) => {
    setInfo((prev) => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSave = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(info));
    setHasChanges(false);
    toast.success("Info saved to your browser");
  };

  const handleCopyAll = () => {
    const text = [
      `Name: ${info.firstName} ${info.lastName}`,
      `Phone: ${info.phone}`,
      `Email: ${info.email}`,
      `Address: ${info.address}, ${info.city}, ${info.state} ${info.zip}`,
      `IBEW Card #: ${info.ibewCardNumber}`,
      `Home Local: ${info.homeLocal}`,
      `Classification: ${info.classification}`,
      `CDL: ${info.cdlNumber} (${info.cdlState})`,
    ]
      .filter((line) => !line.endsWith(": ") && !line.endsWith(":  ()"))
      .join("\n");
    navigator.clipboard.writeText(text);
    toast.success("All info copied to clipboard");
  };

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Header */}
      <div className="border-b border-amber-400/30 bg-neutral-950">
        <div className="px-4 md:px-8 py-6">
          <div className="flex items-center gap-3 mb-1">
            <User className="w-7 h-7 text-amber-400" />
            <h1
              className="text-2xl md:text-3xl text-white tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              MY INFO
            </h1>
          </div>
          <p
            className="text-amber-400/60 text-xs md:text-sm ml-10"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            STORE YOUR DETAILS FOR QUICK FORM FILLING — SAVED LOCALLY IN YOUR BROWSER
          </p>
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="px-4 md:px-8 py-3">
        <div className="flex items-start gap-2 p-3 border border-amber-400/30 bg-neutral-900/50">
          <Shield className="w-4 h-4 text-green-500 mt-0.5 shrink-0" />
          <p
            className="text-[11px] text-amber-400/60"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Your information is stored only in your browser's local storage. It is never sent to any server.
            Use the copy buttons to quickly paste your info into signup forms.
          </p>
        </div>
      </div>

      {/* Form */}
      <div className="px-4 md:px-8 py-4 max-w-4xl">
        {/* Personal Info */}
        <div className="mb-6">
          <h2
            className="text-xs text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-2"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <User className="w-3.5 h-3.5" />
            Personal Information
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="First Name" value={info.firstName} onChange={(v) => updateField("firstName", v)} icon={User} placeholder="John" />
            <Field label="Last Name" value={info.lastName} onChange={(v) => updateField("lastName", v)} icon={User} placeholder="Doe" />
            <Field label="Phone" value={info.phone} onChange={(v) => updateField("phone", v)} icon={Phone} placeholder="(555) 123-4567" type="tel" />
            <Field label="Email" value={info.email} onChange={(v) => updateField("email", v)} icon={Mail} placeholder="john@example.com" type="email" />
            <Field label="Street Address" value={info.address} onChange={(v) => updateField("address", v)} icon={MapPin} placeholder="123 Main St" wide />
            <Field label="City" value={info.city} onChange={(v) => updateField("city", v)} placeholder="Springfield" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="State" value={info.state} onChange={(v) => updateField("state", v)} placeholder="MO" />
              <Field label="ZIP" value={info.zip} onChange={(v) => updateField("zip", v)} placeholder="65801" />
            </div>
          </div>
        </div>

        {/* IBEW Info */}
        <div className="mb-6">
          <h2
            className="text-xs text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-2"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <CreditCard className="w-3.5 h-3.5" />
            IBEW Information
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="IBEW Card Number" value={info.ibewCardNumber} onChange={(v) => updateField("ibewCardNumber", v)} icon={CreditCard} placeholder="Card #" />
            <Field label="Home Local" value={info.homeLocal} onChange={(v) => updateField("homeLocal", v)} icon={Briefcase} placeholder="Local #" />
            <Field label="Classification" value={info.classification} onChange={(v) => updateField("classification", v)} icon={Briefcase} placeholder="Journeyman Lineman" />
            <Field label="Journeyman Ticket Date" value={info.journeymanTicketDate} onChange={(v) => updateField("journeymanTicketDate", v)} icon={FileText} placeholder="MM/DD/YYYY" />
          </div>
        </div>

        {/* Certifications */}
        <div className="mb-6">
          <h2
            className="text-xs text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-2"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <FileText className="w-3.5 h-3.5" />
            Certifications & Licenses
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="CDL Number" value={info.cdlNumber} onChange={(v) => updateField("cdlNumber", v)} placeholder="License #" />
            <Field label="CDL State" value={info.cdlState} onChange={(v) => updateField("cdlState", v)} placeholder="State" />
            <Field label="CPR/First Aid Expiry" value={info.cprFirstAidExpiry} onChange={(v) => updateField("cprFirstAidExpiry", v)} icon={AlertTriangle} placeholder="MM/DD/YYYY" />
            <Field label="OSHA 10 Certification" value={info.osha10Cert} onChange={(v) => updateField("osha10Cert", v)} placeholder="Cert # or date" />
            <Field label="Pole Top Rescue" value={info.poleTopRescue} onChange={(v) => updateField("poleTopRescue", v)} placeholder="Cert # or expiry" />
            <Field label="Bucket Rescue" value={info.bucketRescue} onChange={(v) => updateField("bucketRescue", v)} placeholder="Cert # or expiry" />
            <Field label="Med Card Expiry" value={info.medCardExpiry} onChange={(v) => updateField("medCardExpiry", v)} placeholder="MM/DD/YYYY" />
          </div>
        </div>

        {/* Notes */}
        <div className="mb-6">
          <h2
            className="text-xs text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-2"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <FileText className="w-3.5 h-3.5" />
            Notes
          </h2>
          <textarea
            value={info.notes}
            onChange={(e) => updateField("notes", e.target.value)}
            placeholder="Any additional notes..."
            rows={3}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700 resize-y"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 pt-2 border-t border-amber-400/30">
          <button
            onClick={handleSave}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs uppercase tracking-wider font-bold transition-colors ${
              hasChanges
                ? "bg-amber-400 text-black hover:bg-amber-300"
                : "bg-amber-400/10 text-amber-400/60 cursor-default"
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            Save Info
          </button>
          <button
            onClick={handleCopyAll}
            className="flex items-center gap-2 px-4 py-2.5 text-xs uppercase tracking-wider border border-amber-400/30 text-amber-400/70 hover:text-amber-400 hover:border-amber-400/40 transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy All
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="border-t border-amber-400/30 mt-8 px-4 md:px-8 py-4">
        <p
          className="text-[10px] text-neutral-700 uppercase tracking-widest text-center"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          DATA STORED LOCALLY — NEVER TRANSMITTED
        </p>
      </div>
    </div>
  );
}
