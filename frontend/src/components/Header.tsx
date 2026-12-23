"use client";

import React, { useState, useRef, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Search,
  RotateCw,
  Bell,
  LogOut,
  Shield,
  ChevronDown,
  Building,
  X,
  Sun,
  Moon,
  KeyRound,
} from "lucide-react";

import dbData from "../../data/db.json";
import ChangePasswordModal from "./ChangePasswordModal";
import ForgotPasswordModal from "./ForgotPasswordModal";

export interface HeaderUser {
  id?: string;
  name?: string;
  username?: string;
  role?: string;
  initials?: string;
  avatar?: string;
  organization?: string;
  status?: string;
}

export interface EngineStatusConfig {
  name?: string;
  status?: string;
  isOnline?: boolean;
}

export interface HeaderProps {
  title?: string;
  engineStatus?: EngineStatusConfig;
  searchPlaceholder?: string;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSync?: () => void;
  isSyncing?: boolean;
  lastSyncTime?: string;
  notificationCount?: number;
  onNotificationClick?: () => void;
  user?: HeaderUser | null;
  onLogout?: () => void;
  className?: string;
  onToggleMobileSidebar?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  title = "Dashboard",
  engineStatus = {
    name: dbData.dashboard.engineStatus.name,
    status: dbData.dashboard.engineStatus.status,
    isOnline: true,
  },
  searchPlaceholder = "Search sites, devices...",
  searchQuery = "",
  onSearchChange,
  onSync,
  isSyncing = false,
  lastSyncTime,
  notificationCount = 0,
  onNotificationClick,
  user = null,
  onLogout,
  className = "",
  onToggleMobileSidebar,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const displayRole =
    user?.role && user.role !== "NOC Lead Engineer"
      ? user.role
      : user?.organization || "";
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("garuda-theme") as "light" | "dark" | null;
      if (saved) return saved;
      return document.documentElement.classList.contains("dark") ? "dark" : "light";
    }
    return "light";
  });

  // Synchronize DOM class and localStorage when theme changes
  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("garuda-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    localStorage.setItem("garuda-theme", nextTheme);
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    window.dispatchEvent(
      new CustomEvent("garuda-theme-change", { detail: { theme: nextTheme } })
    );
  };

  // Close dropdown menu when clicking outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(event.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
      }
    };

    if (userMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [userMenuOpen]);

  return (
    <header
      className={`relative h-16 sm:h-17 shrink-0 px-3 sm:px-6 lg:px-8 bg-white dark:bg-[#081220] border-b border-slate-200/80 dark:border-[#14233a] flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-20 shadow-xs transition-colors ${className}`}
    >
      {/* ─── Left Section: Mobile Menu Toggle & Title ─── */}
      <div className="flex items-center gap-2.5 sm:gap-4 flex-1 min-w-0 lg:pl-3">
        {onToggleMobileSidebar && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="lg:hidden relative w-9 h-9 rounded-xl border border-slate-200/90 dark:border-[#1a283c] bg-slate-50/90 dark:bg-[#091322] hover:bg-blue-50/80 dark:hover:bg-[#0e1d33] hover:border-blue-300 dark:hover:border-blue-500/40 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-sky-400 shadow-xs active:scale-95 transition-all duration-200 flex items-center justify-center cursor-pointer shrink-0 group focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            title="Open navigation menu"
            aria-label="Open navigation menu"
          >
            <span className="flex flex-col items-start justify-center gap-1 w-4" aria-hidden="true">
              <span className="h-[1.75px] w-4 rounded-full bg-current transition-all duration-200" />
              <span className="h-[1.75px] w-2.5 group-hover:w-4 rounded-full bg-blue-600 dark:bg-sky-400 transition-all duration-200" />
              <span className="h-[1.75px] w-3.5 group-hover:w-4 rounded-full bg-current transition-all duration-200" />
            </span>
          </button>
        )}

        <h2 className="text-[15px] sm:text-[18px] font-bold text-slate-900 dark:text-white tracking-tight truncate">
          {title}
        </h2>
      </div>

      {/* ─── Right Section: Search, Sync, Notification, User Profile ─── */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Mobile Search Icon Trigger (< sm) */}
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          className="sm:hidden w-9 h-9 rounded-xl border border-slate-200/90 dark:border-[#1a283c] bg-white dark:bg-[#091322] hover:bg-slate-50 dark:hover:bg-[#0e1d33] text-slate-600 dark:text-slate-300 shadow-xs active:scale-95 transition-all flex items-center justify-center cursor-pointer shrink-0"
          title="Search"
          aria-label="Open search"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Desktop & Tablet Search Bar (sm+) */}
        <div className="relative hidden sm:flex items-center">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5 pointer-events-none" />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            className={`pl-9 py-2 rounded-xl bg-slate-50 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 outline-none sm:w-40 md:w-48 lg:w-52 xl:w-60 focus:sm:w-52 focus:md:w-64 focus:bg-white dark:focus:bg-[#070e1a] focus:border-blue-500 transition-all duration-200 ${searchQuery ? "pr-8" : "pr-3.5"
              }`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange?.("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 p-0.5 rounded-full transition-colors cursor-pointer"
              title="Clear search"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Manual Sync Trigger */}
        {onSync && (
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className={`group relative inline-flex items-center justify-center sm:justify-start gap-2 w-9 h-9 sm:w-auto sm:pl-2 sm:pr-3 sm:py-1.5 rounded-xl border text-xs font-semibold transition-all duration-200 active:scale-95 shrink-0 ${
              isSyncing
                ? "border-blue-300 dark:border-blue-500/50 bg-blue-50/90 dark:bg-blue-950/45 text-blue-700 dark:text-sky-300 shadow-[0_0_12px_rgba(59,130,246,0.16)] cursor-wait"
                : "border-slate-200/90 dark:border-[#1a283c] bg-white dark:bg-[#091322] hover:bg-blue-50/70 dark:hover:bg-blue-950/35 hover:border-blue-300/90 dark:hover:border-blue-500/40 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-sky-300 shadow-xs hover:shadow-[0_2px_10px_rgba(37,99,235,0.1)] cursor-pointer"
            }`}
            title={lastSyncTime ? `Last synced: ${lastSyncTime}` : "Sync telemetry"}
            aria-label={isSyncing ? "Syncing telemetry" : "Sync telemetry"}
          >
            <span
              className={`w-5 h-5 rounded-lg flex items-center justify-center transition-colors duration-200 shrink-0 ${
                isSyncing
                  ? "bg-blue-100 dark:bg-blue-500/25 text-blue-600 dark:text-sky-400"
                  : "bg-slate-100 dark:bg-slate-800/90 group-hover:bg-blue-100/90 dark:group-hover:bg-blue-500/20 text-slate-600 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-sky-400"
              }`}
              aria-hidden="true"
            >
              <RotateCw
                className={`w-3.5 h-3.5 transition-transform duration-500 ease-out ${
                  isSyncing ? "animate-spin" : "group-hover:rotate-180"
                }`}
              />
            </span>
            <span className="hidden sm:inline tracking-tight">
              {isSyncing ? "Syncing..." : "Sync"}
            </span>
          </button>
        )}

        {/* Notification Bell */}
        <button
          type="button"
          onClick={() => {
            if (onNotificationClick) {
              onNotificationClick();
            } else if (pathname !== "/alert-engine") {
              router.push("/alert-engine");
            }
          }}
          className="group relative w-9 h-9 rounded-xl border border-slate-200/90 dark:border-[#1a283c] bg-white dark:bg-[#091322] hover:bg-blue-50/70 dark:hover:bg-blue-950/35 hover:border-blue-300/90 dark:hover:border-blue-500/40 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400 shadow-xs hover:shadow-[0_2px_10px_rgba(37,99,235,0.1)] active:scale-95 transition-all duration-200 flex items-center justify-center cursor-pointer shrink-0"
          title="Alert Engine & Incident Triage"
          aria-label="Alert Engine & Incident Triage"
        >
          <Bell className="w-4 h-4 origin-top animate-bell-ring transition-colors duration-200" />
          {notificationCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#081220]" />
          )}
        </button>

        {/* ─── Dark / Light Theme Toggle Button (Right of notification icon) ─── */}
        <button
          type="button"
          onClick={toggleTheme}
          className="group relative w-9 h-9 rounded-xl border border-slate-200/90 dark:border-[#1a283c] bg-white dark:bg-[#091322] hover:bg-amber-50/80 dark:hover:bg-indigo-950/40 hover:border-amber-300/80 dark:hover:border-indigo-500/40 shadow-xs hover:shadow-[0_2px_10px_rgba(245,158,11,0.12)] dark:hover:shadow-[0_2px_10px_rgba(99,102,241,0.16)] active:scale-95 transition-all duration-200 flex items-center justify-center overflow-hidden cursor-pointer shrink-0"
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
        >
          <Sun
            className={`absolute w-4 h-4 text-amber-500 dark:text-amber-400 transition-all duration-300 ease-out ${
              theme === "dark"
                ? "opacity-100 rotate-0 scale-100 group-hover:rotate-45"
                : "opacity-0 rotate-90 scale-50 pointer-events-none"
            }`}
          />
          <Moon
            className={`absolute w-4 h-4 text-slate-600 group-hover:text-indigo-600 dark:text-slate-300 transition-all duration-300 ease-out ${
              theme === "dark"
                ? "opacity-0 -rotate-90 scale-50 pointer-events-none"
                : "opacity-100 rotate-0 scale-100 group-hover:-rotate-12"
            }`}
          />
        </button>

        {/* Vertical Divider */}
        <div className="hidden sm:block h-6 w-px bg-slate-200 dark:bg-slate-700 shrink-0 mx-0.5" />

        {/* ─── User Profile Icon & Dropdown (Right of notification icon) ─── */}
        <div className="relative" ref={userMenuRef}>
          <button
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className="flex items-center gap-2 sm:p-1 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-all duration-150 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            title={user?.name ? `${user.name}${displayRole ? ` (${displayRole})` : ""}` : "User profile"}
            aria-expanded={userMenuOpen}
            aria-haspopup="true"
          >
            {/* Avatar Circle */}
            <div className="relative shrink-0">
              <div className="w-9 h-9 rounded-xl bg-linear-to-br from-slate-800 to-slate-950 dark:from-[#122645] dark:to-[#0a1628] text-white flex items-center justify-center text-xs sm:text-sm font-bold tracking-tight shadow-xs ring-1 ring-slate-300/70 dark:ring-slate-700/80 group-hover:ring-blue-500/60 group-hover:scale-105 transition-all duration-200">
                {user?.initials || (user?.name ? user.name.slice(0, 2).toUpperCase() : "U")}
              </div>
            </div>

            {/* Optional User Details for Desktop */}
            <div className="hidden xl:flex flex-col text-left leading-tight pr-1">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-30">
                {user?.name}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-30">
                {displayRole}
              </span>
            </div>

            <ChevronDown
              size={14}
              className={`text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-transform duration-200 hidden sm:block ${userMenuOpen ? "rotate-180 text-blue-600" : ""
                }`}
            />
          </button>

          {/* Interactive User Dropdown Popover */}
          <div
            aria-hidden={!userMenuOpen}
            className={`absolute right-0 mt-2 w-72 bg-white dark:bg-[#0c1626] rounded-2xl shadow-xl border border-slate-200/80 dark:border-[#18263a] p-2 z-50 text-slate-200 origin-top-right transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              userMenuOpen
                ? "opacity-100 scale-100 translate-y-0 visible pointer-events-auto"
                : "opacity-0 scale-95 -translate-y-2 invisible pointer-events-none"
            }`}
          >
              {/* User Identity Card */}
              <div className="p-3 bg-slate-50 dark:bg-[#08101d] rounded-xl border border-slate-100 dark:border-[#162338] mb-2">
                <div className="flex items-center gap-3">
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-xl bg-linear-to-br from-slate-800 to-slate-950 dark:from-[#122645] dark:to-[#0a1628] text-white flex items-center justify-center text-sm font-bold tracking-tight shadow-xs ring-1 ring-slate-300/70 dark:ring-slate-700/80">
                      {user?.initials || (user?.name ? user.name.slice(0, 2).toUpperCase() : "U")}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-900 dark:text-white text-sm truncate">
                      {user?.name}
                    </p>
                    {displayRole && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1 mt-0.5">
                        <Shield className="w-3 h-3 text-blue-500 shrink-0" />
                        {displayRole}
                      </p>
                    )}
                  </div>
                </div>

                {user?.organization && user.organization !== displayRole && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                    <Building className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{user.organization}</span>
                  </div>
                )}
              </div>

              {/* Action: Profile Info */}
              <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                Account
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-300 bg-slate-50/50 dark:bg-[#08101d]">
                  <span className="text-slate-500 dark:text-slate-400">Status</span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {" "}
                    Online & Active
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setUserMenuOpen(false);
                    setChangePasswordOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#112038] transition-colors cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                  <span>Change Password</span>
                </button>
              </div>

              {/* Action: Logout */}
              {onLogout && (
                <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
        </div>
      </div>

      {/* Mobile Expandable Search Overlay (< sm) */}
      {mobileSearchOpen && (
        <div className="sm:hidden absolute inset-0 z-30 bg-white dark:bg-[#081220] px-3 flex items-center gap-2 animate-fade-in">
          <div className="relative flex-1 flex items-center">
            <Search className="absolute left-3 text-slate-400 w-4 h-4 pointer-events-none" />
            <input
              type="text"
              autoFocus
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onSearchChange?.(e.target.value)}
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-[#060b13] border border-slate-200 dark:border-[#1a283c] text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 outline-none focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange?.("")}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded-full cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileSearchOpen(false)}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-[#1a283c] bg-slate-50 dark:bg-[#091322] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={changePasswordOpen}
        userEmail={user?.username || user?.name}
        onClose={() => setChangePasswordOpen(false)}
        onForgotPassword={() => setForgotPasswordOpen(true)}
      />

      {/* Forgot Password Modal (triggered from Change Password dialog) */}
      <ForgotPasswordModal
        isOpen={forgotPasswordOpen}
        initialEmail={user?.username?.includes("@") ? user.username : ""}
        onClose={() => setForgotPasswordOpen(false)}
      />
    </header>
  );
};

export default Header;
