"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Wifi,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Router,
} from "lucide-react";

export interface DownstreamAccessPoint {
  id: string;
  name: string;
  ipAddress: string;
  rttMs?: number;
  status: "online" | "warning" | "offline";
  hopOrder: number;
  nodeType: string;
  parentUnderlayId: string;
  parentUnderlayName: string;
}

export interface AccessPointsModalRouter {
  id: string;
  name: string;
  type: string;
  ipAddress: string;
  interface: string;
  status: "online" | "warning" | "offline";
  latencyMs?: number;
  jitterMs?: number;
  lossPercent?: number;
  accessPoints: DownstreamAccessPoint[];
}

export interface AccessPointsModalProps {
  isOpen: boolean;
  router: AccessPointsModalRouter | null;
  onClose: () => void;
  portalContainer?: HTMLElement | null;
}

function getStatusBadgeClass(status: "online" | "warning" | "offline"): string {
  if (status === "online") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/50";
  }
  if (status === "warning") {
    return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/50";
  }
  return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/50";
}

function getStatusDotColor(status: "online" | "warning" | "offline"): string {
  if (status === "warning") return "#f59e0b";
  if (status === "offline") return "#ef4444";
  return "#10b981";
}

export const AccessPointsModal: React.FC<Readonly<AccessPointsModalProps>> = ({
  isOpen,
  router,
  onClose,
  portalContainer,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "online" | "warning" | "offline"
  >("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => {
    let renderTimer: NodeJS.Timeout;
    let visibleTimer: NodeJS.Timeout;

    if (isOpen) {
      renderTimer = setTimeout(() => {
        setSearchQuery("");
        setStatusFilter("all");
        setCurrentPage(1);
        setIsRendered(true);
        visibleTimer = setTimeout(() => {
          setIsVisible(true);
        }, 30);
      }, 0);
    } else {
      visibleTimer = setTimeout(() => {
        setIsVisible(false);
      }, 0);
      renderTimer = setTimeout(() => {
        setIsRendered(false);
      }, 280);
    }

    return () => {
      clearTimeout(renderTimer);
      clearTimeout(visibleTimer);
    };
  }, [isOpen, router?.id]);

  const handleClose = useCallback(() => {
    setIsVisible(false);
    setTimeout(() => {
      onClose();
    }, 280);
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        e.stopPropagation();
        handleClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, handleClose]);

  const accessPoints = useMemo(
    () => router?.accessPoints || [],
    [router]
  );

  const statusCounts = useMemo(() => {
    return {
      all: accessPoints.length,
      online: accessPoints.filter((ap) => ap.status === "online").length,
      warning: accessPoints.filter((ap) => ap.status === "warning").length,
      offline: accessPoints.filter((ap) => ap.status === "offline").length,
    };
  }, [accessPoints]);

  const filteredAps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accessPoints.filter((ap) => {
      if (statusFilter !== "all" && ap.status !== statusFilter) return false;
      if (q) {
        const hay = `${ap.name} ${ap.ipAddress} ${ap.nodeType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accessPoints, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAps.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAps = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAps.slice(start, start + pageSize);
  }, [filteredAps, safePage, pageSize]);

  if (typeof document === "undefined" || !isRendered || !router) {
    return null;
  }

  const targetContainer = portalContainer || document.body;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ap-modal-title"
      className="fixed inset-0 z-99999 flex items-center justify-center p-4 sm:p-6 overflow-hidden"
    >
      {/* Full-Viewport Backdrop Blur */}
      <button
        type="button"
        aria-label="Close access points modal backdrop"
        tabIndex={-1}
        onClick={handleClose}
        className={`fixed inset-0 bg-slate-950/65 dark:bg-black/80 transition-all duration-300 ease-out cursor-pointer border-0 p-0 ${
          isVisible
            ? "opacity-100 backdrop-blur-md"
            : "opacity-0 backdrop-blur-none pointer-events-none"
        }`}
      />

      {/* Modal Card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl max-h-[85vh] flex flex-col bg-white dark:bg-[#081326] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-[#1a2b44] overflow-hidden z-10 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-3 pointer-events-none"
        }`}
      >
        {/* Modal Header */}
        <div className="px-6 py-4.5 border-b border-slate-100 dark:border-[#15243b] bg-slate-50/70 dark:bg-[#060f1d] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-sky-950/70 border border-blue-100/90 dark:border-sky-800/50 flex items-center justify-center text-blue-600 dark:text-sky-400 shrink-0">
              <Wifi className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="ap-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white tracking-tight truncate"
                >
                  {router.name} — Access Points
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${getStatusBadgeClass(
                    router.status
                  )}`}
                >
                  {router.status}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                <Router className="w-3 h-3 shrink-0 text-slate-400" />
                <span>
                  {router.type} · {router.interface} · {router.ipAddress}
                  {router.latencyMs !== undefined ? ` · ${router.latencyMs} ms` : ""}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="px-6 py-3.5 border-b border-slate-100 dark:border-[#15243b] bg-white dark:bg-[#081326] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <div className="relative flex-1 flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search access point name, IP, or type..."
              className="w-full pl-8 pr-7 py-2 rounded-xl bg-slate-50/70 dark:bg-[#050d1a] border border-slate-200 dark:border-[#1c2e4a] text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCurrentPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center bg-slate-100/80 dark:bg-[#050d1a] border border-slate-200/90 dark:border-[#1c2e4a] rounded-xl p-0.5 shrink-0">
            {(["all", "online", "warning", "offline"] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setStatusFilter(key);
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                  statusFilter === key
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {key} ({statusCounts[key]})
              </button>
            ))}
          </div>
        </div>

        {/* Access Points List Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2">
          {accessPoints.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#1b2f4b] bg-slate-50/60 dark:bg-[#060f1d]">
              <Wifi className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                No access points or downstream nodes reported for {router.name}.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                API telemetry currently reports 0 child nodes connected under this router.
              </p>
            </div>
          ) : filteredAps.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#1b2f4b] bg-slate-50/60 dark:bg-[#060f1d]">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                No access points match your search or status filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setCurrentPage(1);
                }}
                className="mt-2.5 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            paginatedAps.map((ap) => (
              <div
                key={ap.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-[#060f1d] border border-slate-200/80 dark:border-[#182944] hover:border-blue-300/80 dark:hover:border-blue-500/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: getStatusDotColor(ap.status) }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {ap.name}
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {ap.nodeType}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      IP: {ap.ipAddress} · Hop #{ap.hopOrder}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {ap.rttMs !== undefined && (
                    <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                      {ap.rttMs} ms
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${getStatusBadgeClass(
                      ap.status
                    )}`}
                  >
                    {ap.status}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer with Pagination */}
        <div className="px-6 py-3.5 border-t border-slate-100 dark:border-[#15243b] bg-slate-50/70 dark:bg-[#060f1d] flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs text-slate-500 dark:text-slate-400">
          {filteredAps.length > 0 ? (
            <>
              <div className="flex items-center gap-2">
                <span>
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredAps.length)} of{" "}
                  {filteredAps.length}
                </span>
                <select
                  aria-label="Access points per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-[#0b1729] border border-slate-200 dark:border-[#1c2e4a] text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                >
                  <option value={5}>5 / page</option>
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#1c2e4a] bg-white dark:bg-[#0b1729] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="px-2 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  aria-label="Next page"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#1c2e4a] bg-white dark:bg-[#0b1729] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </>
          ) : (
            <span className="text-[11px]">
              Total reported: {accessPoints.length} AP(s)
            </span>
          )}
        </div>
      </div>
    </div>,
    targetContainer
  );
};

export default AccessPointsModal;
