"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { authService } from "@/services/authService";
import { useAuth } from "@/hooks/useAuth";
import { dashboardService } from "@/services/dashboardService";
import { alertService } from "@/services/alertService";
import { clearApiCache } from "@/services/apiClient";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";
import LogoutConfirmModal from "@/components/LogoutConfirmModal";
import { OrbitLoader } from "@/components/Loader";
import { toast } from "sonner";

interface AppShellProps {
  children: React.ReactNode;
}

const AUTH_PATHS = ["/login", "/signup", "/reset-password", "/forgot-password", "/"];
const SEEN_ALERTS_STORAGE_KEY = "garuda_seen_alert_ids";

const VALID_APP_PREFIXES = [
  "/dashboard",
  "/alert-engine",
  "/device-onboarding",
  "/sites-insights",
  "/performance-view",
  "/summary-view",
  "/settings",
  "/users",
  "/audit-logs",
];

function isValidAppRoute(path: string | null): boolean {
  if (!path) return false;
  const cleanPath = path.split("?")[0].split("#")[0];
  return VALID_APP_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
  );
}

export default function AppShell({ children }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();

  const { user, loading, isAdmin } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState("Just now");
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [activeAlertIds, setActiveAlertIds] = useState<string[]>([]);
  const [seenAlertIds, setSeenAlertIds] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = sessionStorage.getItem(SEEN_ALERTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  // Canonical URL cleanup: replace spaces with hyphens cleanly
  useEffect(() => {
    if (pathname && (pathname.includes("%20") || pathname.includes(" "))) {
      const normalized = decodeURIComponent(pathname).replace(/\s+/g, "-");
      router.replace(normalized);
    }
  }, [pathname, router]);

  // For authentication, reset-password and landing pages, render children directly without Shell
  const isAuthPage =
    !pathname ||
    pathname === "/" ||
    AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/") || pathname.startsWith(p + "?")) ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup");

  const isAppRoute = isValidAppRoute(pathname);
  const isOnAlertEngine = Boolean(pathname?.startsWith("/alert-engine"));

  const markAlertIdsAsSeen = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setSeenAlertIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids]));
      if (merged.length === prev.length) return prev;
      try {
        sessionStorage.setItem(SEEN_ALERTS_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage write errors
      }
      return merged;
    });
  }, []);

  const refreshAlertCounts = useCallback(async () => {
    if (!user || !isAppRoute || isAuthPage) return;
    try {
      const list = await alertService.getAlerts();
      const unresolvedIds = list
        .filter((a) => a.lifecycleStatus.toUpperCase() !== "RESOLVED")
        .map((a) => a.id || a.eventId)
        .filter(Boolean);
      setActiveAlertIds(unresolvedIds);
    } catch {
      // Keep zero/existing count cleanly on fetch failure
    }
  }, [user, isAppRoute, isAuthPage]);

  // Fetch unseen alert count when authenticated and mark seen whenever user visits Alert Engine
  useEffect(() => {
    if (!user || !isAppRoute || isAuthPage) return;
    const timer = setTimeout(() => {
      void refreshAlertCounts();
    }, 0);
    return () => clearTimeout(timer);
  }, [user, isAppRoute, isAuthPage, refreshAlertCounts]);

  useEffect(() => {
    if (!isOnAlertEngine || activeAlertIds.length === 0) return;
    const timer = setTimeout(() => {
      markAlertIdsAsSeen(activeAlertIds);
    }, 0);
    return () => clearTimeout(timer);
  }, [isOnAlertEngine, activeAlertIds, markAlertIdsAsSeen]);

  const unseenAlertCount = isOnAlertEngine
    ? 0
    : activeAlertIds.filter((id) => !seenAlertIds.includes(id)).length;

  // Persist last visited protected route per tab for refresh restoration
  useEffect(() => {
    if (pathname && isAppRoute && !isAuthPage && pathname !== "/") {
      try {
        sessionStorage.setItem("garuda_last_route", pathname);
        localStorage.removeItem("garuda_last_route");
      } catch {
        // Ignore storage write errors
      }
    }
  }, [pathname, isAppRoute, isAuthPage]);

  // Redirect unauthenticated users away from valid protected routes only after hydration confirms no session in this tab
  useEffect(() => {
    if (!loading && isAppRoute && !isAuthPage) {
      const activeSession = user || authService.getCurrentUser();
      if (!activeSession) {
        const returnUrl = encodeURIComponent(pathname);
        router.replace(`/login?callbackUrl=${returnUrl}`);
      }
    }
  }, [loading, user, isAppRoute, isAuthPage, pathname, router]);

  // Public auth pages or 404/unknown routes render directly without dashboard frame
  if (isAuthPage || !isAppRoute) {
    return <>{children}</>;
  }

  // If checking authentication state, show clean loader
  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f3f6fb] dark:bg-[#060b13]">
        <OrbitLoader compact={false} text="Authenticating Session..." subtext="Verifying network access permissions" />
      </div>
    );
  }

  // If unauthenticated on protected route, block render and wait for redirect
  if (!user) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f3f6fb] dark:bg-[#060b13]">
        <OrbitLoader compact={false} text="Authentication Required" subtext="Redirecting to secure login portal..." />
      </div>
    );
  }

  // Determine active tab from URL path (normalizing spaces and encoded entities)
  const activeTab = (() => {
    if (!pathname || pathname === "/" || pathname === "/dashboard") return "dashboard";
    const rawSegment = pathname.split("/")[1] || "dashboard";
    const segment = decodeURIComponent(rawSegment)
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase();
    return segment;
  })();

  // Determine Header Title
  const pageTitle = (() => {
    const titles: Record<string, string> = {
      dashboard: isAdmin ? "Administrator Console" : "Operations Dashboard",
      "device-onboarding": "Device Onboarding & Inventory",
      "sites-insights": "Sites Insights & Network Topology",
      "performance-view": "Real-Time Telemetry & Performance",
      "summary-view": "Executive Network Summary",
      "alert-engine": "Alert Engine & Incident Triage",
      settings: "System & Poller Settings",
      users: "User Management & RBAC Directory",
      "audit-logs": "Security Audit & System Event Logs",
    };
    return titles[activeTab] || (isAdmin ? "Administrator Console" : "Operations Dashboard");
  })();

  // Handle Tab Selection in Sidebar (Navigates to the page)
  const handleSelectTab = (tabId: string) => {
    const target = tabId.toLowerCase().trim();
    if (target === "alert-engine") {
      markAlertIdsAsSeen(activeAlertIds);
    }
    if (target === "dashboard") {
      router.push("/dashboard");
    } else if (target === "performance-view") {
      router.push("/performance-view/bandwidth-utilization");
    } else {
      router.push(`/${target}`);
    }
  };

  // Handle Global Telemetry Sync (bypasses & clears API cache for fresh live data)
  const handleSync = async () => {
    setIsSyncing(true);
    clearApiCache();
    window.dispatchEvent(new CustomEvent("garuda-api-sync"));
    try {
      const [res] = await Promise.allSettled([
        dashboardService.syncNow(),
        refreshAlertCounts(),
      ]);
      if (res.status === "fulfilled") {
        setLastSyncTime(res.value.timestamp || "Just now");
      }
      toast.success("Synchronized", { description: "Network telemetry refreshed." });
    } catch {
      setLastSyncTime("Just now");
    } finally {
      setTimeout(() => setIsSyncing(false), 600);
    }
  };

  // Handle Logout Confirmation
  const handleConfirmLogout = async () => {
    setIsLogoutModalOpen(false);
    try {
      await authService.logout();
      toast.info("Logged Out", { description: "You have been logged out successfully." });
      router.push("/login");
    } catch {
      router.push("/login");
    }
  };

  return (
    <div className="h-screen w-screen bg-[#f3f6fb] dark:bg-[#060b13] text-slate-800 dark:text-slate-100 font-sans flex antialiased select-none overflow-hidden transition-colors">
      {/* ─── SINGLE PERSISTENT LEFT SIDEBAR ─── */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        user={user}
        onLogout={() => setIsLogoutModalOpen(true)}
        alertBadgeCount={unseenAlertCount}
      />

      {/* ─── MAIN VIEWPORT WITH SINGLE PERSISTENT HEADER ─── */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto dashboard-viewport">
        <Header
          title={pageTitle}
          searchPlaceholder="Search sites, devices, IPs..."
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSync={handleSync}
          isSyncing={isSyncing}
          lastSyncTime={lastSyncTime}
          notificationCount={unseenAlertCount}
          user={user}
          onLogout={() => setIsLogoutModalOpen(true)}
          onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        />

        {/* ─── DYNAMIC PAGE WORKSPACE (CHILD PAGE LOADS HERE) ─── */}
        <div
          key={pathname}
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-20 animate-tab-switch"
        >
          {children}
        </div>
      </main>

      {/* Persistent Logout Confirmation Modal */}
      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
}

