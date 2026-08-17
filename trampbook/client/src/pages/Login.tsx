/**
 * Login Page — Distressed industrial UI matching the IBEW Tramp Guide aesthetic.
 */
import { useState } from "react";
import { Link } from "wouter";
import { Loader2 } from "lucide-react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      // Success — redirect to dashboard
      window.location.href = "/";
    } catch (err: any) {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background noise/grain texture */}
      <div className="absolute inset-0 opacity-[0.03]" style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
      }} />

      {/* Hazard stripes */}
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-amber-400" />
      <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-amber-400" />

      <div className="w-full max-w-sm relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 border border-amber-400/50 bg-neutral-950 mb-4">
            <svg className="w-7 h-7 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <h1
            className="text-xl text-amber-400 uppercase tracking-[0.25em] font-bold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            IBEW Tramp Guide
          </h1>
          <p
            className="text-[10px] text-amber-400/50 uppercase tracking-widest mt-2"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            Powered by SLlM AI
          </p>
        </div>
        {/* Login Card */}
        <div className="border border-amber-400/30 bg-neutral-950 shadow-2xl">
          <div className="px-5 py-3 border-b border-amber-400/20 bg-amber-400/5">
            <span
              className="text-[10px] text-amber-400/60 uppercase tracking-widest"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              // AUTHENTICATE
            </span>
          </div>

          {/* Form Body */}
          <div className="p-5">
            {error && (
              <div className="mb-4 p-3 border border-red-500/40 bg-red-500/5 text-red-400 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
                ⚠ {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  className="block text-[10px] text-amber-400/60 uppercase tracking-widest mb-1.5"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="w-full px-3 py-2.5 bg-neutral-900 border border-amber-400/30 text-white text-sm placeholder:text-neutral-700 focus:border-amber-400/60 focus:outline-none transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                  placeholder="your@email.com"
                />
              </div>

              <div>
                <label
                  className="block text-[10px] text-amber-400/60 uppercase tracking-widest mb-1.5"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full px-3 py-2.5 bg-neutral-900 border border-amber-400/30 text-white text-sm placeholder:text-neutral-700 focus:border-amber-400/60 focus:outline-none transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold hover:bg-amber-300 disabled:bg-amber-400/50 disabled:text-black/50 transition-colors flex items-center justify-center gap-2"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    AUTHENTICATING...
                  </>
                ) : (
                  "SIGN IN"
                )}
              </button>
            </form>

            <div className="mt-4 text-center">
              <Link
                to="/forgot-password"
                className="text-[10px] text-amber-400/50 hover:text-amber-400 uppercase tracking-widest transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Forgot credentials?
              </Link>
            </div>
          </div>

          {/* Card Footer */}
          <div className="px-5 py-3 border-t border-amber-400/20 bg-amber-400/5 text-center">
            <p
              className="text-[10px] text-amber-400/50"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              No account?{" "}
              <Link
                to="/register"
                className="text-amber-400 hover:text-amber-300 uppercase tracking-widest font-bold transition-colors"
              >
                SIGN UP
              </Link>
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-6 text-center">
          <p
            className="text-[9px] text-amber-400/30 uppercase tracking-widest"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            ibewtrampguide.com • Built by linemen, for linemen
          </p>
        </div>
      </div>
    </div>
  );
}
