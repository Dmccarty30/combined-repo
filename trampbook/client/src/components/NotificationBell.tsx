/**
 * NotificationBell — Notification bell icon with unread count badge
 * and dropdown panel showing recent notifications.
 */

import { useState, useRef, useEffect } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Briefcase,
  Clock,
  AlertCircle,
  X,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

export default function NotificationBell() {
  const { isAuthenticated } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const { data: unreadData } = trpc.notifications.unreadCount.useQuery(
    undefined,
    {
      enabled: isAuthenticated,
      refetchInterval: 60000, // Poll every 60 seconds
    }
  );

  const { data: notifications, refetch: refetchNotifications } =
    trpc.notifications.list.useQuery(
      { limit: 20, offset: 0 },
      { enabled: isAuthenticated && isOpen }
    );

  const markReadMutation = trpc.notifications.markRead.useMutation({
    onSuccess: () => {
      refetchNotifications();
    },
  });

  const markAllReadMutation = trpc.notifications.markAllRead.useMutation({
    onSuccess: () => {
      refetchNotifications();
    },
  });

  const unreadCount = unreadData?.count || 0;

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

  if (!isAuthenticated) return null;

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "new_job_calls":
        return <Briefcase className="w-4 h-4 text-amber-400" />;
      case "resign_reminder":
        return <Clock className="w-4 h-4 text-orange-400" />;
      default:
        return <AlertCircle className="w-4 h-4 text-blue-400" />;
    }
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-amber-400/70 hover:text-amber-400 transition-colors"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-black bg-amber-400 rounded-full">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div
          className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-neutral-900 border border-amber-400/30 shadow-2xl z-50"
          style={{ maxHeight: "480px" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-amber-400/30">
            <h3
              className="text-sm text-white uppercase tracking-wider"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Notifications
            </h3>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={() => markAllReadMutation.mutate()}
                  className="flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 uppercase tracking-wider"
                  disabled={markAllReadMutation.isPending}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
              <button
                onClick={() => setIsOpen(false)}
                className="text-amber-400/60 hover:text-amber-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Notification List */}
          <div className="overflow-y-auto" style={{ maxHeight: "400px" }}>
            {!notifications || notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="w-8 h-8 text-neutral-700 mx-auto mb-2" />
                <p className="text-amber-400/50 text-sm">
                  No notifications yet
                </p>
                <p className="text-neutral-700 text-xs mt-1">
                  Watch locals to get notified about new job calls
                </p>
              </div>
            ) : (
              notifications.map((notif: any) => (
                <div
                  key={notif.id}
                  className={`flex gap-3 px-4 py-3 border-b border-amber-400/30/50 hover:bg-amber-400/10/30 transition-colors cursor-pointer ${
                    !notif.isRead ? "bg-amber-400/10/20" : ""
                  }`}
                  onClick={() => {
                    if (!notif.isRead) {
                      markReadMutation.mutate({ id: notif.id });
                    }
                  }}
                >
                  {/* Icon */}
                  <div className="flex-shrink-0 mt-0.5">
                    {getNotificationIcon(notif.type)}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs leading-tight ${
                          notif.isRead ? "text-amber-400/60" : "text-white"
                        }`}
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {notif.title}
                      </p>
                      {!notif.isRead && (
                        <span className="flex-shrink-0 w-2 h-2 mt-1 bg-amber-400 rounded-full" />
                      )}
                    </div>
                    <p
                      className="text-[11px] text-amber-400/60 mt-1 line-clamp-2 whitespace-pre-line"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {notif.message}
                    </p>
                    <p className="text-[10px] text-amber-400/50 mt-1">
                      {notif.createdAt ? formatTime(notif.createdAt) : ""}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
