/*
 * User Dashboard — Profile, Credentials, and Book Signings
 * Stores personal info in the database for form pre-fill automation.
 * Supports credential uploads from phone (camera/gallery).
 */

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

import { toast } from "sonner";
import {
  User,
  Save,
  Upload,
  Trash2,
  FileText,
  CreditCard,
  Briefcase,
  Phone,
  Mail,
  MapPin,
  Shield,
  Camera,
  Eye,
  ChevronDown,
  ChevronUp,
  Loader2,
  LogIn,
  BookOpen,
  Calendar,
  AlertTriangle,
  Check,
  X,
  Smartphone,
  ClipboardList,
  Bell,
  MessageSquare,
  Send,
  PlayCircle,
} from "lucide-react";
import WatchedLocalsFeed from "@/components/WatchedLocalsFeed";

// ==================== CREDENTIAL TYPES ====================
const CREDENTIAL_TYPES = [
  { value: "journeyman_card", label: "Journeyman Card", icon: CreditCard },
  { value: "first_aid_cpr", label: "First Aid / CPR", icon: Shield },
  { value: "cdl", label: "CDL", icon: FileText },
  { value: "dues_receipt", label: "Dues Receipt", icon: FileText },
  { value: "osha_card", label: "OSHA Card", icon: Shield },
  { value: "med_card", label: "Medical Card", icon: FileText },
  { value: "other", label: "Other", icon: FileText },
];

const CLASSIFICATIONS = [
  "Journeyman Lineman",
  "Apprentice Lineman",
  "Journeyman Wireman",
  "Cable Splicer",
  "Groundman",
  "Equipment Operator",
  "Other",
];

const US_STATES = [
  "AL",
  "AK",
  "AZ",
  "AR",
  "CA",
  "CO",
  "CT",
  "DE",
  "FL",
  "GA",
  "HI",
  "ID",
  "IL",
  "IN",
  "IA",
  "KS",
  "KY",
  "LA",
  "ME",
  "MD",
  "MA",
  "MI",
  "MN",
  "MS",
  "MO",
  "MT",
  "NE",
  "NV",
  "NH",
  "NJ",
  "NM",
  "NY",
  "NC",
  "ND",
  "OH",
  "OK",
  "OR",
  "PA",
  "RI",
  "SC",
  "SD",
  "TN",
  "TX",
  "UT",
  "VT",
  "VA",
  "WA",
  "WV",
  "WI",
  "WY",
  "DC",
];

// ==================== ONBOARDING MODAL ====================
function OnboardingModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4">
      <div className="relative w-full max-w-lg aspect-[9/16] bg-neutral-900 border border-amber-400/30 shadow-2xl flex flex-col overflow-hidden">
        <div className="absolute top-4 right-4 z-[110]">
          <button
            onClick={onClose}
            className="p-2 bg-black/50 hover:bg-black/80 text-white rounded-full transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center relative bg-black">
          <video
            src="/videos/onboarding.mp4"
            controls
            autoPlay
            className="w-full h-full object-contain"
          />
        </div>
        <div className="p-4 bg-neutral-950 border-t border-amber-400/30">
          <h3
            className="text-amber-400 text-xs uppercase tracking-widest mb-1 font-bold"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Welcome to IBEW Tramp Guide
          </h3>
          <p
            className="text-[10px] text-amber-400/60"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            A quick walk-through of how we help you find work and sign the
            books.
          </p>
          <button
            onClick={onClose}
            className="w-full mt-4 py-3 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 transition-colors"
          >
            GOT IT, LET'S GO
          </button>
        </div>
      </div>
    </div>
  );
}

// ==================== FIELD COMPONENT ====================
function Field({
  label,
  value,
  onChange,
  icon: Icon,
  placeholder,
  type = "text",
  wide = false,
  options,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  icon?: React.ComponentType<{ className?: string }>;
  placeholder?: string;
  type?: string;
  wide?: boolean;
  options?: { value: string; label: string }[];
  disabled?: boolean;
}) {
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
      {options ? (
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none transition-colors disabled:opacity-50"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <option value="">Select...</option>
          {options.map(opt => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700 disabled:opacity-50"
          style={{ fontFamily: "var(--font-mono)" }}
        />
      )}
    </div>
  );
}

// ==================== SECTION WRAPPER ====================
function Section({
  title,
  icon: Icon,
  children,
  defaultOpen = false,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-amber-400/30 bg-neutral-950 mb-4">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-amber-400/10/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-amber-400" />
          <span
            className="text-xs text-amber-400 uppercase tracking-widest"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {title}
          </span>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-amber-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-amber-400" />
        )}
      </button>
      {open && (
        <div className="px-4 pb-4 border-t border-amber-400/30">{children}</div>
      )}
    </div>
  );
}

// ==================== CREDENTIAL UPLOAD COMPONENT ====================
function CredentialUploader({
  onUpload,
  uploading,
}: {
  onUpload: (file: File, type: string, label: string) => void;
  uploading: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedType, setSelectedType] = useState("journeyman_card");
  const [customLabel, setCustomLabel] = useState("");

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File too large. Maximum size is 10MB.");
      return;
    }
    const label =
      customLabel ||
      CREDENTIAL_TYPES.find(t => t.value === selectedType)?.label ||
      file.name;
    onUpload(file, selectedType, label);
    setCustomLabel("");
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="mt-3 p-3 border border-dashed border-amber-400/30 bg-neutral-900/30">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
        <div>
          <label
            className="text-[10px] text-amber-400/60 uppercase tracking-widest mb-1 block"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Document Type
          </label>
          <select
            value={selectedType}
            onChange={e => setSelectedType(e.target.value)}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {CREDENTIAL_TYPES.map(t => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            className="text-[10px] text-amber-400/60 uppercase tracking-widest mb-1 block"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Custom Label (optional)
          </label>
          <input
            type="text"
            value={customLabel}
            onChange={e => setCustomLabel(e.target.value)}
            placeholder="e.g. Front of card"
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none placeholder:text-neutral-700"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div className="flex items-end gap-2">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" /> Upload File
              </>
            )}
          </button>
          <button
            onClick={() => {
              // Use camera capture on mobile
              if (fileRef.current) {
                fileRef.current.setAttribute("capture", "environment");
                fileRef.current.click();
                fileRef.current.removeAttribute("capture");
              }
            }}
            disabled={uploading}
            className="px-3 py-2 border border-amber-400/30 text-amber-400/70 hover:text-amber-400 hover:border-amber-400/40 transition-colors disabled:opacity-50"
            title="Take Photo"
          >
            <Camera className="w-4 h-4" />
          </button>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*,.pdf"
        className="hidden"
        onChange={handleFileSelect}
      />
      <p
        className="text-[10px] text-amber-400/50"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        Accepts images (JPG, PNG, HEIC) and PDF. Max 10MB. Tap camera icon to
        take a photo on mobile.
      </p>
    </div>
  );
}

// ==================== SMS NOTIFICATION SECTION ====================
function SmsNotificationSection() {
  const smsStatusQuery = trpc.notifications.smsStatus.useQuery();
  const testSmsMutation = trpc.notifications.sendTestSms.useMutation({
    onSuccess: data => {
      if (data.success) {
        toast.success("Test SMS sent! Check your phone.");
      } else {
        toast.error(data.error || "Failed to send test SMS");
      }
    },
    onError: err => toast.error(`SMS error: ${err.message}`),
  });

  const status = smsStatusQuery.data;

  return (
    <Section title="SMS Notifications" icon={MessageSquare}>
      <div className="pt-3 space-y-3">
        <p
          className="text-[11px] text-amber-400/60"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          Receive text message alerts for ALL new job calls across all 141
          locals. Mute specific locals you don't want. Make sure your phone
          number is saved in Personal Information above.
        </p>

        {smsStatusQuery.isLoading ? (
          <div className="flex items-center gap-2 text-amber-400/60 py-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span
              className="text-sm"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Checking SMS status...
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Status indicators */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                className={`p-3 border ${
                  status?.twilioConfigured
                    ? "border-green-500/30 bg-green-950/10"
                    : "border-red-500/30 bg-red-950/10"
                }`}
              >
                <div className="flex items-center gap-2">
                  {status?.twilioConfigured ? (
                    <Check className="w-4 h-4 text-green-400" />
                  ) : (
                    <X className="w-4 h-4 text-red-400" />
                  )}
                  <span
                    className="text-xs uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <span
                      className={
                        status?.twilioConfigured
                          ? "text-green-400"
                          : "text-red-400"
                      }
                    >
                      SMS Service:{" "}
                      {status?.twilioConfigured ? "Active" : "Not Configured"}
                    </span>
                  </span>
                </div>
              </div>

              <div
                className={`p-3 border ${
                  status?.hasPhoneNumber
                    ? "border-green-500/30 bg-green-950/10"
                    : "border-amber-500/30 bg-amber-950/10"
                }`}
              >
                <div className="flex items-center gap-2">
                  {status?.hasPhoneNumber ? (
                    <Check className="w-4 h-4 text-green-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                  )}
                  <span
                    className="text-xs uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <span
                      className={
                        status?.hasPhoneNumber
                          ? "text-green-400"
                          : "text-amber-400"
                      }
                    >
                      Phone:{" "}
                      {status?.hasPhoneNumber ? status.phoneNumber : "Not Set"}
                    </span>
                  </span>
                </div>
                {!status?.hasPhoneNumber && (
                  <p
                    className="text-[10px] text-amber-400/70 mt-1 ml-6"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Add your phone number in Personal Information above
                  </p>
                )}
              </div>
            </div>

            {/* How it works */}
            <div className="p-3 border border-amber-400/30 bg-neutral-900/30">
              <p
                className="text-[10px] text-amber-400/60 uppercase tracking-widest mb-2 font-bold"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                How SMS Alerts Work
              </p>
              <div
                className="text-[11px] text-amber-400/60 space-y-1"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <p>
                  1. You automatically get notifications for ALL locals — no
                  setup needed
                </p>
                <p>
                  2. To mute a local, click the bell icon on any local's card
                </p>
                <p>3. The scraper runs daily at 6:00 AM EST</p>
                <p>
                  4. When new job calls are found at any non-muted local, you
                  get a text
                </p>
              </div>
            </div>

            {/* Test SMS button */}
            {status?.twilioConfigured && status?.hasPhoneNumber && (
              <button
                onClick={() => testSmsMutation.mutate()}
                disabled={testSmsMutation.isPending}
                className="flex items-center gap-2 px-4 py-2.5 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors disabled:opacity-50"
              >
                {testSmsMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Send Test SMS
              </button>
            )}

            {status?.twilioConfigured && !status?.hasPhoneNumber && (
              <p
                className="text-[11px] text-amber-400"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Save your phone number above, then come back here to test SMS
                notifications.
              </p>
            )}
          </div>
        )}
      </div>
    </Section>
  );
}

// ==================== MAIN DASHBOARD ====================
export default function Dashboard() {
  const { user, loading: authLoading, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();

  // Onboarding video state
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Check if onboarding has been seen
  useEffect(() => {
    if (isAuthenticated) {
      const hasSeen = localStorage.getItem("hasSeenOnboarding_v2");
      if (false && !hasSeen) {
        // DISABLED: onboarding popup off
        setShowOnboarding(true);
      }
    }
  }, [isAuthenticated]);

  const closeOnboarding = () => {
    setShowOnboarding(false);
    localStorage.setItem("hasSeenOnboarding_v2", "true");
  };

  // Profile data
  const profileQuery = trpc.profile.get.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const profileMutation = trpc.profile.upsert.useMutation({
    onSuccess: () => {
      utils.profile.get.invalidate();
      utils.profile.getPreFillData.invalidate();
      toast.success("Profile saved successfully");
    },
    onError: err => toast.error(`Failed to save: ${err.message}`),
  });

  // Credentials data
  const credentialsQuery = trpc.credentials.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const uploadMutation = trpc.credentials.upload.useMutation({
    onSuccess: () => {
      utils.credentials.list.invalidate();
      toast.success("Credential uploaded");
    },
    onError: err => toast.error(`Upload failed: ${err.message}`),
  });
  const deleteMutation = trpc.credentials.delete.useMutation({
    onSuccess: () => {
      utils.credentials.list.invalidate();
      toast.success("Credential deleted");
    },
  });

  // Book signings data
  const signingsQuery = trpc.bookSignings.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  // Bookmarklet URL (generated dynamically from current origin)
  const bookmarkletHref = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const code = `(function(){var apiUrl='${origin}/api/trpc/profile.getPreFillData?batch=1&input='+encodeURIComponent(JSON.stringify({0:{json:{localNumber:0}}}));fetch(apiUrl,{credentials:'include'}).then(function(r){return r.json()}).then(function(data){var d=data[0].result.data.json;if(!d){alert('TRAMP GUIDE: No profile data found. Please save your info in the Dashboard first.');return;}var map={firstname:d.firstName,first_name:d.firstName,fname:d.firstName,first:d.firstName,lastname:d.lastName,last_name:d.lastName,lname:d.lastName,last:d.lastName,name:d.fullName,fullname:d.fullName,full_name:d.fullName,email:d.email,email_address:d.email,emailaddress:d.email,phone:d.phone,phonenumber:d.phone,phone_number:d.phone,telephone:d.phone,tel:d.phone,cell:d.phone,mobile:d.phone,local:d.homeLocal,homelocal:d.homeLocal,home_local:d.homeLocal,local_number:d.homeLocal,localnumber:d.homeLocal,localunion:d.homeLocal,'card number':d.cardNumber,cardnumber:d.cardNumber,card_number:d.cardNumber,card:d.cardNumber,ticket:d.cardNumber,classification:d.classification,class:d.classification,trade:d.classification,craft:d.classification};var filled=0;document.querySelectorAll('input,select,textarea').forEach(function(el){var n=(el.name||'').toLowerCase().replace(/[\\s_-]+/g,'');if(el.type==='hidden'||el.type==='submit')return;if(el.type==='checkbox'){var cn=el.name.toLowerCase();if(cn.includes('cdl')&&d.cdlNumber){el.checked=true;filled++;}if(cn.includes('osha')&&cn.includes('10')&&d.osha10==='Yes'){el.checked=true;filled++;}if(cn.includes('osha')&&cn.includes('30')&&d.osha30==='Yes'){el.checked=true;filled++;}return;}for(var k in map){var nk=k.replace(/[\\s_-]+/g,'');if(n===nk||n.includes(nk)){if(el.tagName==='SELECT'){var opts=el.options;for(var i=0;i<opts.length;i++){if(opts[i].value.toLowerCase().includes(map[k].toLowerCase())||opts[i].text.toLowerCase().includes(map[k].toLowerCase())){el.selectedIndex=i;filled++;break;}}}else{el.value=map[k];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));filled++;}break;}}});alert('TRAMP GUIDE: Filled '+filled+' fields! Review and submit the form.');}).catch(function(e){alert('TRAMP GUIDE: Error - '+e.message+'\\nMake sure you are logged in at your Tramp Guide app.');});})()`;
    return `javascript:${encodeURIComponent(code)}`;
  }, []);

  // Profile form state
  const [form, setForm] = useState<Record<string, any>>({});
  const [formDirty, setFormDirty] = useState(false);
  const [formInitialized, setFormInitialized] = useState(false);

  // Initialize form from profile data
  const profile = profileQuery.data;

  const buildFormFromProfile = useCallback((p: typeof profile) => {
    if (!p) return {};
    return {
      firstName: p.firstName || "",
      lastName: p.lastName || "",
      dateOfBirth: (p as any).dateOfBirth || "",
      phone: p.phone || "",
      phoneCarrier: (p as any).phoneCarrier || "",
      email: p.email || "",
      streetAddress: p.streetAddress || "",
      city: p.city || "",
      state: p.state || "",
      zipCode: p.zipCode || "",
      homeLocal: p.homeLocal?.toString() || "",
      cardNumber: p.cardNumber || "",
      classification: p.classification || "",
      duesCurrentThrough:
        p.duesCurrentThrough || (p as any).journeymanTicketDate || "",
      ssnLast4: (p as any).ssnLast4 || "",
      lastEmployer: (p as any).lastEmployer || "",
      cdlClass: (p as any).cdlClass || "",
      cdlNumber: p.cdlNumber || "",
      cdlState: p.cdlState || "",
      cdlExpiration: p.cdlExpiration || "",
      osha10: p.osha10 || false,
      osha20: (p as any).osha20 || false,
      osha30: p.osha30 || false,
      craneCert: (p as any).craneCert || false,
      firstAidCprExpiration: p.firstAidCprExpiration || "",
      dotMedicalCard: (p as any).dotMedicalCard || false,
      dotMedicalExpiration: (p as any).dotMedicalExpiration || "",
      notes: p.notes || "",
    };
  }, []);

  const initForm = useCallback(() => {
    if (profile) {
      setForm(buildFormFromProfile(profile));
      setFormDirty(false);
      setFormInitialized(true);
    }
  }, [profile, buildFormFromProfile]);

  // Initialize form when profile data loads or changes
  useEffect(() => {
    if (profile && !formDirty) {
      setForm(buildFormFromProfile(profile));
      setFormDirty(false);
      setFormInitialized(true);
    }
  }, [profile, buildFormFromProfile]); // intentionally omit formDirty to avoid overwriting user edits

  const updateField = (key: string, value: any) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setFormDirty(true);
  };

  const handleSave = () => {
    profileMutation.mutate({
      ...form,
      homeLocal: form.homeLocal ? parseInt(form.homeLocal) : undefined,
    });
    setFormDirty(false);
  };

  const handleUpload = async (file: File, type: string, label: string) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(",")[1];
      uploadMutation.mutate({
        credentialType: type,
        label,
        fileBase64: base64,
        fileName: file.name,
        mimeType: file.type,
        fileSize: file.size,
      });
    };
    reader.readAsDataURL(file);
  };

  // ==================== UNAUTHENTICATED STATE ====================
  if (authLoading) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
        <div className="text-center max-w-md px-4">
          <User className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <h1
            className="text-2xl text-white mb-2"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Sign In Required
          </h1>
          <p
            className="text-amber-400/60 text-sm mb-6"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Sign in to access your dashboard, save your profile, upload
            credentials, and use the form pre-fill automation.
          </p>
          <a
            href="/login"
            className="inline-flex items-center gap-2 px-6 py-3 bg-amber-400 text-black text-sm uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Sign In
          </a>
        </div>
      </div>
    );
  }

  // ==================== AUTHENTICATED DASHBOARD ====================
  return (
    <div className="min-h-screen bg-neutral-950">
      <OnboardingModal isOpen={showOnboarding} onClose={closeOnboarding} />

      {/* Header */}
      <div className="border-b border-amber-400/30 bg-neutral-950">
        <div className="px-4 md:px-8 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <User className="w-7 h-7 text-amber-400" />
                <h1
                  className="text-2xl md:text-3xl text-white tracking-tight"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  MY DASHBOARD
                </h1>
              </div>
              <p
                className="text-amber-400/60 text-xs md:text-sm ml-10"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {user?.name
                  ? `WELCOME, ${user.name.toUpperCase()}`
                  : "PROFILE & CREDENTIALS MANAGEMENT"}
              </p>
            </div>
            <div className="flex items-center gap-2 ml-10 sm:ml-0">
              <button
                onClick={() => setShowOnboarding(true)}
                className="flex items-center gap-2 px-4 py-2.5 border border-amber-400/30 text-amber-400/70 text-xs uppercase tracking-wider font-bold hover:bg-amber-400/10 transition-colors"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                So You Wanna Be A Lineman?
              </button>
              {formDirty && (
                <button
                  onClick={handleSave}
                  disabled={profileMutation.isPending}
                  className="flex items-center gap-2 px-4 py-2.5 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors disabled:opacity-50"
                >
                  {profileMutation.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Save Profile
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 md:px-8 py-4 max-w-5xl">
        {/* ==================== WATCHED LOCALS FEED ==================== */}
        <WatchedLocalsFeed />

        {/* ==================== PROFILE COMPLETION PROMPT ==================== */}
        {profile &&
          !profile.phone &&
          !profile.homeLocal &&
          !profile.cardNumber && (
            <div className="mb-4 p-4 border border-amber-400/40 bg-amber-950/10">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p
                    className="text-sm text-amber-400 font-bold uppercase tracking-wider mb-1"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Complete Your Profile
                  </p>
                  <p
                    className="text-[11px] text-amber-400/70"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    Your basic info was saved from sign-in. Fill in your phone
                    number, home local, card number, and other details below to
                    enable SMS notifications, form pre-fill automation, and Book
                    2 signing tools.
                  </p>
                </div>
              </div>
            </div>
          )}

        {/* ==================== PERSONAL INFO ==================== */}
        <Section title="Personal Information" icon={User}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
            <Field
              label="First Name"
              value={form.firstName || ""}
              onChange={v => updateField("firstName", v)}
              icon={User}
              placeholder="John"
            />
            <Field
              label="Last Name"
              value={form.lastName || ""}
              onChange={v => updateField("lastName", v)}
              icon={User}
              placeholder="Doe"
            />
            <Field
              label="Date of Birth"
              value={form.dateOfBirth || ""}
              onChange={v => updateField("dateOfBirth", v)}
              icon={Calendar}
              placeholder="MM/DD/YYYY"
            />
            <Field
              label="Phone"
              value={form.phone || ""}
              onChange={v => updateField("phone", v)}
              icon={Phone}
              placeholder="(555) 123-4567"
              type="tel"
            />
            <Field
              label="Carrier (optional)"
              value={form.phoneCarrier || ""}
              onChange={v => updateField("phoneCarrier", v)}
              icon={Smartphone}
              options={[
                { value: "att", label: "AT&T / FirstNet" },
                { value: "tmobile", label: "T-Mobile" },
                { value: "verizon", label: "Verizon" },
                { value: "sprint", label: "Sprint" },
                { value: "uscellular", label: "US Cellular" },
                { value: "boost", label: "Boost Mobile" },
                { value: "cricket", label: "Cricket" },
                { value: "metropcs", label: "Metro by T-Mobile" },
                { value: "googlefi", label: "Google Fi" },
                { value: "mint", label: "Mint Mobile" },
                { value: "visible", label: "Visible" },
                { value: "xfinity", label: "Xfinity Mobile" },
                { value: "consumer_cellular", label: "Consumer Cellular" },
                { value: "straight_talk", label: "Straight Talk" },
                { value: "tracfone", label: "TracFone" },
              ]}
            />
            <Field
              label="Email"
              value={form.email || ""}
              onChange={v => updateField("email", v)}
              icon={Mail}
              placeholder="john@example.com"
              type="email"
            />
            <Field
              label="Street Address"
              value={form.streetAddress || ""}
              onChange={v => updateField("streetAddress", v)}
              icon={MapPin}
              placeholder="123 Main St"
              wide
            />
            <Field
              label="City"
              value={form.city || ""}
              onChange={v => updateField("city", v)}
              placeholder="Springfield"
            />
            <Field
              label="State"
              value={form.state || ""}
              onChange={v => updateField("state", v)}
              options={US_STATES.map(s => ({ value: s, label: s }))}
            />
            <Field
              label="ZIP Code"
              value={form.zipCode || ""}
              onChange={v => updateField("zipCode", v)}
              placeholder="65801"
            />
          </div>
        </Section>

        {/* ==================== IBEW MEMBERSHIP ==================== */}
        <Section title="IBEW Membership" icon={CreditCard}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
            <Field
              label="Home Local #"
              value={form.homeLocal || ""}
              onChange={v => updateField("homeLocal", v)}
              icon={Briefcase}
              placeholder="e.g. 222"
            />
            <Field
              label="IBEW Card Number"
              value={form.cardNumber || ""}
              onChange={v => updateField("cardNumber", v)}
              icon={CreditCard}
              placeholder="Card #"
            />
            <Field
              label="Classification"
              value={form.classification || ""}
              onChange={v => updateField("classification", v)}
              options={CLASSIFICATIONS.map(c => ({ value: c, label: c }))}
            />
            <Field
              label="Ticket Expiration Date"
              value={form.duesCurrentThrough || ""}
              onChange={v => updateField("duesCurrentThrough", v)}
              icon={Calendar}
              placeholder="MM/YYYY"
            />
            <Field
              label="SSN Last 4"
              value={form.ssnLast4 || ""}
              onChange={v => updateField("ssnLast4", v)}
              placeholder="1234"
            />
            <Field
              label="Last Employer"
              value={form.lastEmployer || ""}
              onChange={v => updateField("lastEmployer", v)}
              placeholder="Company name"
              wide
            />
          </div>
        </Section>

        {/* ==================== CDL & CERTIFICATIONS ==================== */}
        <Section title="CDL & Certifications" icon={Shield}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
            <Field
              label="CDL Class"
              value={form.cdlClass || ""}
              onChange={v => updateField("cdlClass", v)}
              options={[
                { value: "A", label: "Class A" },
                { value: "B", label: "Class B" },
                { value: "None", label: "No CDL" },
              ]}
            />
            <Field
              label="CDL Number"
              value={form.cdlNumber || ""}
              onChange={v => updateField("cdlNumber", v)}
              placeholder="License #"
            />
            <Field
              label="CDL State"
              value={form.cdlState || ""}
              onChange={v => updateField("cdlState", v)}
              options={US_STATES.map(s => ({ value: s, label: s }))}
            />
            <Field
              label="CDL Expiration"
              value={form.cdlExpiration || ""}
              onChange={v => updateField("cdlExpiration", v)}
              icon={Calendar}
              placeholder="MM/DD/YYYY"
            />
            <Field
              label="First Aid/CPR Expiration"
              value={form.firstAidCprExpiration || ""}
              onChange={v => updateField("firstAidCprExpiration", v)}
              icon={AlertTriangle}
              placeholder="MM/DD/YYYY"
            />
            <Field
              label="DOT Medical Expiration"
              value={form.dotMedicalExpiration || ""}
              onChange={v => updateField("dotMedicalExpiration", v)}
              icon={Calendar}
              placeholder="MM/DD/YYYY"
            />
            <div className="flex items-center gap-6 col-span-1 sm:col-span-2 py-2 flex-wrap">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.osha10 || false}
                  onChange={e => updateField("osha10", e.target.checked)}
                  className="w-4 h-4 accent-amber-400 bg-neutral-900 border-amber-400/30"
                />
                <span
                  className="text-xs text-amber-400/70 uppercase tracking-widest"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  OSHA 10
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.osha20 || false}
                  onChange={e => updateField("osha20", e.target.checked)}
                  className="w-4 h-4 accent-amber-400 bg-neutral-900 border-amber-400/30"
                />
                <span
                  className="text-xs text-amber-400/70 uppercase tracking-widest"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  OSHA 20
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.osha30 || false}
                  onChange={e => updateField("osha30", e.target.checked)}
                  className="w-4 h-4 accent-amber-400 bg-neutral-900 border-amber-400/30"
                />
                <span
                  className="text-xs text-amber-400/70 uppercase tracking-widest"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  OSHA 30
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.craneCert || false}
                  onChange={e => updateField("craneCert", e.target.checked)}
                  className="w-4 h-4 accent-amber-400 bg-neutral-900 border-amber-400/30"
                />
                <span
                  className="text-xs text-amber-400/70 uppercase tracking-widest"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Crane Cert
                </span>
              </label>
            </div>
          </div>
        </Section>

        {/* ==================== CREDENTIALS VAULT ==================== */}
        <Section title="Credentials Vault" icon={Eye}>
          <div className="pt-3">
            <p
              className="text-[11px] text-amber-400/60 mb-4"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Securely store photos of your tickets and certifications. These
              are used to auto-fill signing forms.
            </p>

            {credentialsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-amber-400/60 py-4">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span
                  className="text-sm"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Loading vault...
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {credentialsQuery.data?.map(cred => (
                  <div
                    key={cred.id}
                    className="p-3 border border-amber-400/30 bg-neutral-900/50 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-amber-400/10 flex items-center justify-center">
                        <FileText className="w-4 h-4 text-amber-400/60" />
                      </div>
                      <div>
                        <p
                          className="text-xs text-white font-bold"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          {cred.label}
                        </p>
                        <p
                          className="text-[9px] text-amber-400/50 uppercase tracking-widest"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          {cred.credentialType.replace("_", " ")}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <a
                        href={cred.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 text-amber-400/60 hover:text-amber-400 transition-colors"
                        title="View File"
                      >
                        <Eye className="w-4 h-4" />
                      </a>
                      <button
                        onClick={() => {
                          if (confirm("Delete this credential?"))
                            deleteMutation.mutate({ id: cred.id });
                        }}
                        className="p-2 text-amber-400/60 hover:text-red-400 transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {(!credentialsQuery.data ||
                  credentialsQuery.data.length === 0) && (
                  <div className="col-span-1 sm:col-span-2 py-8 text-center border border-dashed border-amber-400/30">
                    <p
                      className="text-xs text-neutral-700 uppercase tracking-widest"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      Vault is empty
                    </p>
                  </div>
                )}
              </div>
            )}

            <CredentialUploader
              onUpload={handleUpload}
              uploading={uploadMutation.isPending}
            />
          </div>
        </Section>

        {/* ==================== SMS NOTIFICATIONS ==================== */}
        <SmsNotificationSection />

        {/* ==================== BOOKMARKLET ==================== */}
        <Section title="Auto-Fill Tool" icon={Smartphone} defaultOpen={false}>
          <div className="pt-3 space-y-4">
            <div className="p-4 border border-amber-400/20 bg-amber-400/5">
              <h4
                className="text-xs text-amber-400 font-bold uppercase tracking-widest mb-2"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                The "Tramp Guide" Bookmarklet
              </h4>
              <p
                className="text-[11px] text-amber-400/70 mb-4 leading-relaxed"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Drag this button to your browser's bookmarks bar. When you are
                on a union's book-signing page, click the bookmark to instantly
                fill out the form using your dashboard data.
              </p>

              <a
                href={bookmarkletHref}
                onClick={e => {
                  if (window.innerWidth < 768) {
                    e.preventDefault();
                    alert(
                      "On mobile, you must long-press this button and 'Copy Link', then create a new bookmark and paste this as the URL."
                    );
                  }
                }}
                className="inline-block px-6 py-3 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 transition-colors cursor-move shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] border-2 border-black"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                TRAMP GUIDE FILL
              </a>

              <div className="mt-6 space-y-3">
                <p
                  className="text-[10px] text-amber-400/50 uppercase tracking-widest font-bold"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Mobile Setup (iPhone/Android)
                </p>
                <ol
                  className="text-[10px] text-amber-400/60 space-y-2 list-decimal ml-4"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  <li>
                    Long-press the button above and select "Copy Link Address"
                  </li>
                  <li>
                    Bookmark any page in your mobile browser (e.g. this one)
                  </li>
                  <li>
                    Go to your Bookmarks, find that new bookmark, and tap "Edit"
                  </li>
                  <li>
                    Rename it to "TRAMP GUIDE FILL" and paste the link you
                    copied into the URL field
                  </li>
                  <li>
                    Now, when you're on a job board sign-up page, just type
                    "TRAMP" in your address bar and tap the bookmark to fill the
                    form!
                  </li>
                </ol>
              </div>
            </div>
          </div>
        </Section>

        {/* ==================== BOOK SIGNINGS HISTORY ==================== */}
        <Section title="Recent Signings" icon={BookOpen} defaultOpen={false}>
          <div className="pt-3">
            {signingsQuery.isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-amber-400/60" />
            ) : (
              <div className="space-y-2">
                {signingsQuery.data?.map(s => (
                  <div
                    key={s.id}
                    className="p-3 border border-amber-400/30 bg-neutral-900/30 flex items-center justify-between"
                  >
                    <div>
                      <p
                        className="text-xs text-white font-bold"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        LOCAL {s.localNumber}
                      </p>
                      <p
                        className="text-[9px] text-amber-400/50 uppercase tracking-widest"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        SIGNED {new Date(s.signedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className="text-[10px] text-amber-400 font-bold"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        BOOK {s.bookType}
                      </p>
                      <p
                        className="text-[9px] text-amber-400/50 uppercase tracking-widest"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {s.status.toUpperCase()}
                      </p>
                    </div>
                  </div>
                ))}
                {(!signingsQuery.data || signingsQuery.data.length === 0) && (
                  <p
                    className="text-xs text-neutral-700 uppercase tracking-widest text-center py-4"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    No recent signing history
                  </p>
                )}
              </div>
            )}
          </div>
        </Section>

        {/* ==================== ACCOUNT SETTINGS ==================== */}
        <Section title="Account Settings" icon={Shield} defaultOpen={false}>
          <div className="pt-3 space-y-4">
            <div className="flex items-center justify-between p-3 border border-amber-400/30">
              <div>
                <p
                  className="text-xs text-white font-bold"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  EMAIL ADDRESS
                </p>
                <p
                  className="text-[10px] text-amber-400/60"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {user?.email}
                </p>
              </div>
              <Shield className="w-4 h-4 text-neutral-700" />
            </div>

            <button
              onClick={() => (window.location.href = "/logout")}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 border border-red-900/50 text-red-500 text-xs uppercase tracking-widest font-bold hover:bg-red-950/20 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </Section>
      </div>

      {/* Spacer for bottom nav */}
      <div className="h-20" />
    </div>
  );
}
