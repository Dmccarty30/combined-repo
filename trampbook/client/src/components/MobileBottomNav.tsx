/**
 * Mobile Bottom Navigation Bar
 *
 * Fixed bottom nav for easy thumb access on mobile devices.
 * Shows only on screens < 768px (md breakpoint).
 * Provides quick access to the 5 most important sections.
 */

import { useLocation, Link } from "wouter";
import { Zap, Briefcase, MapPin, Bot, User } from "lucide-react";

const NAV_ITEMS = [
  { path: "/", label: "Locals", icon: Zap },
  { path: "/jobs-available", label: "Jobs", icon: Briefcase },
  { path: "/road-map", label: "Map", icon: MapPin },
  { path: "/ai-assistant", label: "AI", icon: Bot },
  { path: "/dashboard", label: "Me", icon: User },
];

export default function MobileBottomNav() {
  const [location] = useLocation();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 md:hidden bg-neutral-950/95 backdrop-blur-sm border-t border-amber-400/30 safe-area-bottom">
      <div className="flex items-center justify-around h-16 px-1">
        {NAV_ITEMS.map(item => {
          const isActive =
            location === item.path ||
            (item.path !== "/" && location.startsWith(item.path));
          const Icon = item.icon;

          return (
            <Link
              key={item.path}
              href={item.path}
              className={`flex flex-col items-center justify-center gap-0.5 px-3 py-2 min-w-[56px] rounded-lg transition-colors duration-150 ${
                isActive
                  ? "text-black bg-amber-400 font-bold"
                  : "text-amber-400/70 active:text-amber-300"
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? "stroke-[2.5]" : ""}`} />
              <span
                className="text-[10px] tracking-wider uppercase"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
