/*
 * Industrial Brutalism - Global Navigation Bar
 * Persistent top nav with links to all sections.
 * Shows user login state with avatar/name.
 */

import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";

import {
  Zap,
  List,
  CloudLightning,
  Menu,
  X,
  MapPin,
  DollarSign,
  PlayCircle,
  ClipboardList,
  LayoutDashboard,
  LogIn,
  User,
  LogOut,
  Briefcase,
  Activity,
  Bot,
  Settings,
} from "lucide-react";
import { useState } from "react";
import NotificationBell from "@/components/NotificationBell";
// VoiceActivation moved to floating SLIM widget

const NAV_ITEMS = [
  { path: "/", label: "Local Unions", icon: List },
  { path: "/road-map", label: "Road Map", icon: MapPin },
  { path: "/storm-roster", label: "Storm Roster", icon: CloudLightning },
  { path: "/pay-scales", label: "Pay Scales", icon: DollarSign },
  { path: "/jobs-available", label: "Jobs Available", icon: Briefcase },
  { path: "/scraper-status", label: "Scraper", icon: Activity },
  { path: "/ai-assistant", label: "AI", icon: Bot },
  { path: "/onboarding", label: "Onboarding", icon: ClipboardList },
  { path: "/automation", label: "Automation", icon: Zap },
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/preferences", label: "Preferences", icon: Settings },
];

export default function NavBar() {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showOnboardVideo, setShowOnboardVideo] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { user, isAuthenticated, loading, logout } = useAuth();

  return (
    <nav className="bg-neutral-950 border-b border-amber-400/30 sticky top-0 z-50">
      <div className="px-4 md:px-8 flex items-center justify-between h-11">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <Zap className="w-4 h-4 text-amber-400" />
          <span
            className="text-sm text-white tracking-tight hidden sm:inline"
            style={{ fontFamily: "var(--font-display)" }}
          >
            TRAMP GUIDE
          </span>
        </Link>

        {/* Watch Onboard Video Button */}
        <button
          onClick={() => setShowOnboardVideo(true)}
          className="flex items-center gap-1.5 px-2 py-1 text-[10px] uppercase tracking-widest text-amber-400/70 hover:text-amber-400 hover:bg-amber-400/10 border border-amber-400/30 hover:border-amber-400/40 transition-colors ml-2"
          title="Watch onboarding video"
        >
          <PlayCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Onboard</span>
        </button>

        {/* Desktop Nav */}
        <div className="hidden lg:flex items-center gap-0">
          {NAV_ITEMS.map(item => {
            const isActive = location === item.path;
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                className={`flex items-center gap-1.5 px-3 h-11 text-[10px] uppercase tracking-widest border-b-2 transition-colors ${
                  isActive
                    ? "border-amber-400 text-black bg-amber-400 font-bold"
                    : "border-transparent text-amber-400/60 hover:text-amber-300 hover:bg-amber-400/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </Link>
            );
          })}
        </div>

        {/* Right side: User state + Mobile toggle */}
        <div className="flex items-center gap-2">
          {/* Notification Bell */}
          <NotificationBell />

          {/* User Login State - Desktop */}
          <div className="hidden lg:flex items-center">
            {loading ? (
              <div className="w-6 h-6 rounded-full bg-amber-400/10 animate-pulse" />
            ) : isAuthenticated && user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 px-2 py-1 hover:bg-amber-400/10 transition-colors rounded"
                >
                  <div className="w-6 h-6 rounded-full bg-amber-400/20 border border-amber-400/40 flex items-center justify-center">
                    <User className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <span
                    className="text-[10px] text-amber-400/70 uppercase tracking-widest max-w-[120px] truncate"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {user.name || user.email || "User"}
                  </span>
                </button>
                {/* Dropdown */}
                {userMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setUserMenuOpen(false)}
                    />
                    <div className="absolute right-0 top-full mt-1 w-48 bg-neutral-900 border border-amber-400/30 shadow-xl z-50">
                      <div className="px-3 py-2 border-b border-amber-400/30">
                        <div
                          className="text-xs text-white truncate"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          {user.name || "User"}
                        </div>
                        <div
                          className="text-[10px] text-amber-400/60 truncate"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          {user.email || ""}
                        </div>
                      </div>
                      <Link
                        href="/dashboard"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 text-xs text-amber-400/70 hover:text-amber-400 hover:bg-amber-400/10 transition-colors"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5" />
                        <span style={{ fontFamily: "var(--font-mono)" }}>
                          My Dashboard
                        </span>
                      </Link>
                      <button
                        onClick={() => {
                          setUserMenuOpen(false);
                          logout();
                        }}
                        className="flex items-center gap-2 w-full px-3 py-2 text-xs text-amber-400/70 hover:text-red-400 hover:bg-amber-400/10 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span style={{ fontFamily: "var(--font-mono)" }}>
                          Sign Out
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <a
                href="/login"
                className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase tracking-widest text-amber-400 border border-amber-400/30 hover:bg-amber-400/10 transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </a>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="lg:hidden text-amber-400/70 hover:text-amber-400 transition-colors p-1"
          >
            {mobileOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-amber-400/30 bg-neutral-950">
          {NAV_ITEMS.map(item => {
            const isActive = location === item.path;
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 px-4 py-3 text-xs uppercase tracking-widest border-l-2 transition-colors ${
                  isActive
                    ? "border-amber-400 text-black bg-amber-400 font-bold"
                    : "border-transparent text-amber-400/60 hover:text-amber-300 hover:bg-amber-400/10"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}

          {/* Mobile User Section */}
          <div className="border-t border-amber-400/30 px-4 py-3">
            {isAuthenticated && user ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-amber-400/20 border border-amber-400/40 flex items-center justify-center">
                    <User className="w-4 h-4 text-amber-400" />
                  </div>
                  <div>
                    <div
                      className="text-xs text-white"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {user.name || "User"}
                    </div>
                    <div
                      className="text-[10px] text-amber-400/60"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {user.email || ""}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    logout();
                  }}
                  className="p-2 text-amber-400/60 hover:text-red-400 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <a
                href="/login"
                className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </a>
            )}
          </div>
        </div>
      )}
      {/* Onboard Video Modal — Coming Soon */}
      {showOnboardVideo && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/95 p-4">
          <div
            className="relative w-full max-w-sm bg-neutral-900 border-2 border-amber-400/60 rounded-2xl shadow-2xl p-8 text-center"
            style={{ boxShadow: "0 0 60px rgba(245, 158, 11, 0.2)" }}
          >
            <div className="absolute top-4 right-4 z-[210]">
              <button
                onClick={() => setShowOnboardVideo(false)}
                className="p-2 bg-black/50 hover:bg-black/80 text-white rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-400/10 border border-amber-400/30 mb-5">
              <svg
                className="w-8 h-8 text-amber-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
                />
              </svg>
            </div>
            <h2 className="text-xl font-black text-amber-400 mb-2">
              Coming Soon
            </h2>
            <p className="text-neutral-300 text-sm mb-1">
              We're still paving the way.
            </p>
            <p className="text-neutral-500 text-xs mb-6">
              The onboarding walkthrough is in production. Check back soon.
            </p>
            <div className="w-full h-1.5 bg-neutral-800 rounded-full mb-6 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-amber-500 rounded-full animate-pulse"
                style={{ width: "65%" }}
              />
            </div>
            <button
              onClick={() => setShowOnboardVideo(false)}
              className="w-full py-3 bg-amber-400 text-black text-xs uppercase tracking-widest font-bold rounded-xl hover:bg-amber-300 transition-colors"
            >
              GOT IT
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
