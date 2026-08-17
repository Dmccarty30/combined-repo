/*
 * Contractor Onboarding — Automation Hub
 * Tracks onboarding packages, forms, deadlines, and auto-fill status.
 * Designed for IBEW linemen taking calls from contractors.
 */
import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  ClipboardList, Plus, Building2, Calendar, Clock, MapPin,
  FileText, Check, AlertTriangle, ChevronDown, ChevronUp,
  Loader2, Edit, Eye, CheckCircle2, Circle, XCircle,
} from "lucide-react";

// ==================== STATUS BADGE ====================
function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { color: string; icon: typeof Check }> = {
    pending: { color: "text-yellow-400 border-yellow-400/30 bg-yellow-400/10", icon: Clock },
    paperwork_sent: { color: "text-blue-400 border-blue-400/30 bg-blue-400/10", icon: FileText },
    paperwork_complete: { color: "text-green-400 border-green-400/30 bg-green-400/10", icon: CheckCircle2 },
    orientation_scheduled: { color: "text-purple-400 border-purple-400/30 bg-purple-400/10", icon: Calendar },
    active: { color: "text-green-400 border-green-400/30 bg-green-400/10", icon: Check },
    completed: { color: "text-neutral-400 border-neutral-400/30 bg-neutral-400/10", icon: CheckCircle2 },
    auto_filled: { color: "text-cyan-400 border-cyan-400/30 bg-cyan-400/10", icon: CheckCircle2 },
    review_needed: { color: "text-amber-400 border-amber-400/30 bg-amber-400/10", icon: AlertTriangle },
    skipped: { color: "text-neutral-500 border-neutral-500/30 bg-neutral-500/10", icon: XCircle },
    optional: { color: "text-neutral-500 border-neutral-500/30 bg-neutral-500/10", icon: Circle },
  };
  const c = config[status] || config.pending;
  const Icon = c.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[9px] uppercase tracking-widest border ${c.color}`}
      style={{ fontFamily: "var(--font-mono)" }}>
      <Icon className="w-3 h-3" />
      {status.replace(/_/g, " ")}
    </span>
  );
}

// ==================== NEW PACKAGE FORM ====================
function NewPackageForm({ contractors, onCreated }: { contractors: any[]; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    contractorId: 0,
    jobTitle: "Journeyman Lineman",
    jobLocation: "",
    dispatchLocal: 222,
    orientationDate: "",
    orientationTime: "",
    orientationLocation: "",
    paperworkDeadline: "",
    notes: "",
  });

  const createMutation = trpc.onboarding.createPackage.useMutation({
    onSuccess: () => {
      toast.success("Onboarding package created");
      setOpen(false);
      setForm({ contractorId: 0, jobTitle: "Journeyman Lineman", jobLocation: "", dispatchLocal: 222, orientationDate: "", orientationTime: "", orientationLocation: "", paperworkDeadline: "", notes: "" });
      onCreated();
    },
    onError: (err) => toast.error(err.message),
  });

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-2 py-3 border border-dashed border-amber-400/30 text-amber-400/70 hover:text-amber-400 hover:border-amber-400/60 hover:bg-amber-400/5 transition-colors"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        <Plus className="w-4 h-4" />
        <span className="text-xs uppercase tracking-widest">New Onboarding Package</span>
      </button>
    );
  }

  return (
    <div className="border border-amber-400/30 bg-neutral-950 p-4 mb-4">
      <h3 className="text-xs text-amber-400 uppercase tracking-widest mb-4 flex items-center gap-2"
        style={{ fontFamily: "var(--font-mono)" }}>
        <Plus className="w-4 h-4" /> New Onboarding Package
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Contractor
          </label>
          <select
            value={form.contractorId}
            onChange={(e) => setForm({ ...form, contractorId: Number(e.target.value) })}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <option value={0}>Select contractor...</option>
            {contractors.map((c: any) => (
              <option key={c.id} value={c.id}>{c.name} {c.shortName ? `(${c.shortName})` : ""}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Job Title
          </label>
          <input
            value={form.jobTitle}
            onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Job Location
          </label>
          <input
            value={form.jobLocation}
            onChange={(e) => setForm({ ...form, jobLocation: e.target.value })}
            placeholder="e.g. Puerto Rico"
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none placeholder:text-neutral-700"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Dispatch Local
          </label>
          <input
            type="number"
            value={form.dispatchLocal}
            onChange={(e) => setForm({ ...form, dispatchLocal: Number(e.target.value) })}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Orientation Date
          </label>
          <input
            type="date"
            value={form.orientationDate}
            onChange={(e) => setForm({ ...form, orientationDate: e.target.value })}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Orientation Time
          </label>
          <input
            value={form.orientationTime}
            onChange={(e) => setForm({ ...form, orientationTime: e.target.value })}
            placeholder="e.g. 8:00 AM"
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none placeholder:text-neutral-700"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Orientation Location
          </label>
          <input
            value={form.orientationLocation}
            onChange={(e) => setForm({ ...form, orientationLocation: e.target.value })}
            placeholder="e.g. 31735 Executive Blvd, Leesburg, FL 34748"
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none placeholder:text-neutral-700"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Paperwork Deadline
          </label>
          <input
            type="date"
            value={form.paperworkDeadline}
            onChange={(e) => setForm({ ...form, paperworkDeadline: e.target.value })}
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
        <div>
          <label className="text-[10px] text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Notes
          </label>
          <input
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Any additional notes..."
            className="w-full bg-neutral-900 border border-amber-400/30 text-white px-3 py-2 text-sm focus:border-amber-400/60 focus:outline-none placeholder:text-neutral-700"
            style={{ fontFamily: "var(--font-mono)" }}
          />
        </div>
      </div>
      <div className="flex gap-2 mt-4">
        <button
          onClick={() => {
            if (!form.contractorId) { toast.error("Select a contractor"); return; }
            createMutation.mutate(form as any);
          }}
          disabled={createMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 transition-colors disabled:opacity-50"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {createMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
          Create
        </button>
        <button
          onClick={() => setOpen(false)}
          className="px-4 py-2 border border-amber-400/30 text-amber-400/70 text-xs uppercase tracking-widest hover:bg-amber-400/10 transition-colors"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ==================== PACKAGE CARD ====================
function PackageCard({ pkg, onExpand }: { pkg: any; onExpand: () => void }) {
  const deadline = pkg.paperworkDeadline ? new Date(pkg.paperworkDeadline) : null;
  const isOverdue = deadline && deadline < new Date();
  
  return (
    <div className="border border-amber-400/30 bg-neutral-950 p-4 mb-3 hover:border-amber-400/50 transition-colors cursor-pointer"
      onClick={onExpand}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <Building2 className="w-4 h-4 text-amber-400" />
            <span className="text-sm text-white font-medium">{pkg.contractorName}</span>
            <StatusBadge status={pkg.status} />
          </div>
          <div className="flex flex-wrap gap-3 mt-2 text-[10px] text-amber-400/60" style={{ fontFamily: "var(--font-mono)" }}>
            {pkg.jobTitle && (
              <span className="flex items-center gap-1">
                <ClipboardList className="w-3 h-3" /> {pkg.jobTitle}
              </span>
            )}
            {pkg.orientationDate && (
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Orientation: {pkg.orientationDate}
              </span>
            )}
            {pkg.paperworkDeadline && (
              <span className={`flex items-center gap-1 ${isOverdue ? "text-red-400" : ""}`}>
                <AlertTriangle className="w-3 h-3" /> Due: {pkg.paperworkDeadline}
                {isOverdue && " (OVERDUE)"}
              </span>
            )}
          </div>
          {pkg.jobLocation && (
            <div className="flex items-center gap-1 mt-1 text-[10px] text-amber-400/40" style={{ fontFamily: "var(--font-mono)" }}>
              <MapPin className="w-3 h-3" /> {pkg.jobLocation}
            </div>
          )}
        </div>
        <ChevronDown className="w-4 h-4 text-amber-400/50" />
      </div>
    </div>
  );
}

// ==================== PACKAGE DETAIL ====================
function PackageDetail({ packageId, onBack }: { packageId: number; onBack: () => void }) {
  const { data: pkg, isLoading } = trpc.onboarding.package.useQuery({ id: packageId });
  const utils = trpc.useUtils();

  const addFormMutation = trpc.onboarding.addForm.useMutation({
    onSuccess: () => {
      toast.success("Form added");
      utils.onboarding.package.invalidate({ id: packageId });
    },
  });

  const updateFormMutation = trpc.onboarding.updateForm.useMutation({
    onSuccess: () => {
      toast.success("Form updated");
      utils.onboarding.package.invalidate({ id: packageId });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
      </div>
    );
  }

  if (!pkg) {
    return <div className="text-amber-400/60 text-center py-8">Package not found</div>;
  }

  const checklist = pkg.whatToBring ? JSON.parse(pkg.whatToBring as string) : [];

  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-[10px] text-amber-400/60 uppercase tracking-widest mb-4 hover:text-amber-400 transition-colors"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        <ChevronUp className="w-3 h-3" /> Back to packages
      </button>

      {/* Header */}
      <div className="border border-amber-400/30 bg-neutral-950 p-4 mb-4">
        <div className="flex items-center gap-2 mb-2">
          <Building2 className="w-5 h-5 text-amber-400" />
          <h2 className="text-sm text-white font-medium">{pkg.contractorName}</h2>
          <StatusBadge status={pkg.status} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3 text-[10px]" style={{ fontFamily: "var(--font-mono)" }}>
          {pkg.jobTitle && (
            <div>
              <span className="text-amber-400/50 block">Job Title</span>
              <span className="text-white">{pkg.jobTitle}</span>
            </div>
          )}
          {pkg.jobLocation && (
            <div>
              <span className="text-amber-400/50 block">Location</span>
              <span className="text-white">{pkg.jobLocation}</span>
            </div>
          )}
          {pkg.dispatchLocal && (
            <div>
              <span className="text-amber-400/50 block">Dispatch Local</span>
              <span className="text-white">Local {pkg.dispatchLocal}</span>
            </div>
          )}
          {pkg.orientationDate && (
            <div>
              <span className="text-amber-400/50 block">Orientation</span>
              <span className="text-white">{pkg.orientationDate} {pkg.orientationTime || ""}</span>
            </div>
          )}
          {pkg.orientationLocation && (
            <div className="col-span-2">
              <span className="text-amber-400/50 block">Orientation Address</span>
              <span className="text-white">{pkg.orientationLocation}</span>
            </div>
          )}
          {pkg.paperworkDeadline && (
            <div>
              <span className="text-amber-400/50 block">Paperwork Due</span>
              <span className={`${new Date(pkg.paperworkDeadline) < new Date() ? "text-red-400" : "text-white"}`}>
                {pkg.paperworkDeadline}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Forms */}
      <div className="border border-amber-400/30 bg-neutral-950 p-4 mb-4">
        <h3 className="text-xs text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-2"
          style={{ fontFamily: "var(--font-mono)" }}>
          <FileText className="w-4 h-4" /> Forms ({pkg.forms?.length || 0})
        </h3>
        {pkg.forms && pkg.forms.length > 0 ? (
          <div className="space-y-2">
            {pkg.forms.map((form: any) => (
              <div key={form.id} className="flex items-center justify-between py-2 px-3 border border-amber-400/20 bg-neutral-900">
                <div className="flex items-center gap-2">
                  <FileText className="w-3 h-3 text-amber-400/50" />
                  <span className="text-xs text-white">{form.formName}</span>
                  {form.partLabel && <span className="text-[9px] text-amber-400/40">({form.partLabel})</span>}
                  {form.isOptional && <span className="text-[9px] text-neutral-500">[Optional]</span>}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={form.status} />
                  <button
                    onClick={() => updateFormMutation.mutate({ id: form.id, status: form.status === "completed" ? "pending" : "completed" })}
                    className="p-1 hover:bg-amber-400/10 transition-colors"
                    title="Toggle complete"
                  >
                    {form.status === "completed" ? (
                      <CheckCircle2 className="w-4 h-4 text-green-400" />
                    ) : (
                      <Circle className="w-4 h-4 text-amber-400/30" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-amber-400/40" style={{ fontFamily: "var(--font-mono)" }}>
            No forms added yet. Add forms as you receive them from the contractor.
          </p>
        )}
        <button
          onClick={() => {
            const name = prompt("Form name (e.g. 'W-4', 'Direct Deposit', 'IBEW PAC'):");
            if (!name) return;
            const part = prompt("Part label (e.g. 'Part I', 'Part II') or leave blank:");
            const optional = confirm("Is this form optional?");
            addFormMutation.mutate({
              packageId: pkg.id,
              formName: name,
              partLabel: part || undefined,
              isOptional: optional,
            });
          }}
          className="mt-3 flex items-center gap-1 text-[10px] text-amber-400/60 uppercase tracking-widest hover:text-amber-400 transition-colors"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <Plus className="w-3 h-3" /> Add Form
        </button>
      </div>

      {/* What to Bring checklist */}
      {checklist.length > 0 && (
        <div className="border border-amber-400/30 bg-neutral-950 p-4 mb-4">
          <h3 className="text-xs text-amber-400 uppercase tracking-widest mb-3 flex items-center gap-2"
            style={{ fontFamily: "var(--font-mono)" }}>
            <ClipboardList className="w-4 h-4" /> What to Bring
          </h3>
          <ul className="space-y-1">
            {checklist.map((item: string, i: number) => (
              <li key={i} className="flex items-center gap-2 text-xs text-white/80">
                <Circle className="w-3 h-3 text-amber-400/30" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Notes */}
      {pkg.notes && (
        <div className="border border-amber-400/30 bg-neutral-950 p-4">
          <h3 className="text-xs text-amber-400 uppercase tracking-widest mb-2"
            style={{ fontFamily: "var(--font-mono)" }}>Notes</h3>
          <p className="text-xs text-white/70 whitespace-pre-wrap">{pkg.notes}</p>
        </div>
      )}
    </div>
  );
}

// ==================== MAIN PAGE ====================
export default function Onboarding() {
  const { user } = useAuth();
  const [selectedPackageId, setSelectedPackageId] = useState<number | null>(null);

  const { data: packages, isLoading: packagesLoading, refetch: refetchPackages } = trpc.onboarding.packages.useQuery(
    undefined,
    { enabled: !!user }
  );
  const { data: contractors } = trpc.onboarding.contractors.useQuery(
    undefined,
    { enabled: !!user }
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="text-center">
          <ClipboardList className="w-8 h-8 text-amber-400 mx-auto mb-3" />
          <p className="text-xs text-amber-400/60 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
            Log in to access Contractor Onboarding
          </p>
        </div>
      </div>
    );
  }

  if (selectedPackageId) {
    return (
      <div className="min-h-screen bg-black p-4 pt-6 max-w-4xl mx-auto">
        <PackageDetail packageId={selectedPackageId} onBack={() => setSelectedPackageId(null)} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black p-4 pt-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <ClipboardList className="w-5 h-5 text-amber-400" />
        <h1 className="text-sm text-amber-400 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
          Contractor Onboarding
        </h1>
      </div>

      {/* Description */}
      <div className="border border-amber-400/20 bg-amber-400/5 p-3 mb-6">
        <p className="text-[10px] text-amber-400/70" style={{ fontFamily: "var(--font-mono)" }}>
          Track your contractor onboarding packages, forms, deadlines, and orientation details.
          When you take a call, create a new package here to keep everything organized.
          Forms will be auto-filled with your Dashboard profile data.
        </p>
      </div>

      {/* New Package Button */}
      <NewPackageForm contractors={contractors || []} onCreated={() => refetchPackages()} />

      {/* Packages List */}
      <div className="mt-6">
        <h2 className="text-[10px] text-amber-400/60 uppercase tracking-widest mb-3" style={{ fontFamily: "var(--font-mono)" }}>
          Your Onboarding Packages ({packages?.length || 0})
        </h2>
        {packagesLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
          </div>
        ) : packages && packages.length > 0 ? (
          packages.map((pkg: any) => (
            <PackageCard key={pkg.id} pkg={pkg} onExpand={() => setSelectedPackageId(pkg.id)} />
          ))
        ) : (
          <div className="text-center py-12 border border-dashed border-amber-400/20">
            <Building2 className="w-8 h-8 text-amber-400/30 mx-auto mb-3" />
            <p className="text-[10px] text-amber-400/40 uppercase tracking-widest" style={{ fontFamily: "var(--font-mono)" }}>
              No onboarding packages yet
            </p>
            <p className="text-[10px] text-amber-400/30 mt-1" style={{ fontFamily: "var(--font-mono)" }}>
              Take a call and create your first package above
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
