"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Activity, X, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { SiteCircuit } from "@/data/sitesData";
import { siteService } from "@/services/siteService";
import { sanitizeApiError } from "@/utils/errorHandler";

export interface UnderlayHealthModalProps {
  isOpen: boolean;
  circuit: SiteCircuit | null;
  siteName: string;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}

type UnderlayStatusOption = "Online" | "Warning" | "Offline";

function toStatusOption(status?: SiteCircuit["status"]): UnderlayStatusOption {
  if (status === "warning") return "Warning";
  if (status === "offline") return "Offline";
  return "Online";
}

export const UnderlayHealthModal: React.FC<Readonly<UnderlayHealthModalProps>> = ({
  isOpen,
  circuit,
  siteName,
  onClose,
  onUpdated,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [isSaving, setIsSaving] = useState(false);

  const [status, setStatus] = useState<UnderlayStatusOption>("Online");
  const [latencyMs, setLatencyMs] = useState<string>("0");
  const [jitterMs, setJitterMs] = useState<string>("0");
  const [lossPercent, setLossPercent] = useState<string>("0");

  // Populate initial form values when a circuit is opened
  useEffect(() => {
    if (!isOpen || !circuit) return;
    const timer = setTimeout(() => {
      setStatus(toStatusOption(circuit.status));
      setLatencyMs(String(circuit.latencyMs ?? 0));
      setJitterMs(String(circuit.jitterMs ?? 0));
      setLossPercent(String(circuit.lossPercent ?? 0));
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen, circuit]);

  // Staged enter & exit animation lifecycle
  useEffect(() => {
    let renderTimer: NodeJS.Timeout;
    let visibleTimer: NodeJS.Timeout;

    if (isOpen) {
      renderTimer = setTimeout(() => {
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
  }, [isOpen]);

  const handleClose = useCallback(() => {
    if (isSaving) return;
    setIsVisible(false);
    setTimeout(() => {
      onClose();
    }, 280);
  }, [isSaving, onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isSaving) {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSaving, handleClose]);

  if (typeof document === "undefined" || !isRendered || !circuit) {
    return null;
  }

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!circuit.id) {
      toast.error("Missing Underlay ID", {
        description: "Unable to update health because this underlay has no UUID.",
      });
      return;
    }

    const parsedLatency = Number(latencyMs);
    const parsedJitter = Number(jitterMs);
    const parsedLoss = Number(lossPercent);

    if (Number.isNaN(parsedLatency) || parsedLatency < 0) {
      toast.error("Validation Error", {
        description: "Latency (ms) cannot be negative.",
      });
      return;
    }
    if (Number.isNaN(parsedJitter) || parsedJitter < 0) {
      toast.error("Validation Error", {
        description: "Jitter (ms) cannot be negative.",
      });
      return;
    }
    if (Number.isNaN(parsedLoss) || parsedLoss < 0 || parsedLoss > 100) {
      toast.error("Validation Error", {
        description: "Loss percent must be between 0 and 100.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await siteService.updateUnderlayHealth({
        underlayId: circuit.id,
        status,
        latencyMs: parsedLatency,
        jitterMs: parsedJitter,
        lossPercent: parsedLoss,
      });

      toast.success("Underlay Health Updated", {
        description:
          res?.message ||
          `${circuit.name} telemetry updated and ${siteName} health recalculated.`,
      });

      await onUpdated();
      setIsVisible(false);
      setIsRendered(false);
      onClose();
    } catch (err: unknown) {
      const msg = sanitizeApiError(err, "Failed to update underlay health.");
      toast.error("Update Failed", { description: msg });
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="underlay-health-dialog-title"
      className="fixed inset-0 z-99999 flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden"
    >
      {/* Full-Viewport Backdrop Blur */}
      <button
        type="button"
        aria-label="Close dialog backdrop"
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
        className={`relative bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] rounded-2xl shadow-2xl w-full max-w-lg flex flex-col justify-between overflow-hidden text-slate-900 dark:text-slate-100 z-10 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-4 pointer-events-none"
        }`}
      >
        {/* Header Bar */}
        <div className="px-6 py-4.5 border-b border-slate-100 dark:border-[#14233a] flex items-center justify-between shrink-0 bg-white dark:bg-[#081220]">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 dark:bg-sky-950/70 border border-blue-100/80 dark:border-sky-800/40 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0 shadow-xs">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="underlay-health-dialog-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight"
              >
                Update Underlay Health
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {circuit.name} · {circuit.ipAddress}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          id="underlay-health-form"
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 space-y-4 bg-white dark:bg-[#081220]"
        >
          {/* Underlay Status Selector */}
          <div>
            <span className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
              Link Operational Status
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(["Online", "Warning", "Offline"] as UnderlayStatusOption[]).map((opt) => {
                const isSelected = status === opt;
                const activeStyle =
                  opt === "Online"
                    ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 text-emerald-700 dark:text-emerald-300"
                    : opt === "Warning"
                    ? "bg-amber-50 dark:bg-amber-950/50 border-amber-400 text-amber-700 dark:text-amber-300"
                    : "bg-rose-50 dark:bg-rose-950/50 border-rose-400 text-rose-700 dark:text-rose-300";

                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setStatus(opt)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? `${activeStyle} shadow-2xs`
                        : "bg-slate-50 dark:bg-[#060b13] border-slate-200/90 dark:border-[#1a283c] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#0c1a2d]"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Numeric Telemetry Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="underlay-latency-input"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Latency (ms)
              </label>
              <input
                id="underlay-latency-input"
                type="number"
                min={0}
                step="0.1"
                required
                value={latencyMs}
                onChange={(e) => setLatencyMs(e.target.value)}
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="underlay-jitter-input"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Jitter (ms)
              </label>
              <input
                id="underlay-jitter-input"
                type="number"
                min={0}
                step="0.1"
                required
                value={jitterMs}
                onChange={(e) => setJitterMs(e.target.value)}
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="underlay-loss-input"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Loss (%)
              </label>
              <input
                id="underlay-loss-input"
                type="number"
                min={0}
                max={100}
                step="0.1"
                required
                value={lossPercent}
                onChange={(e) => setLossPercent(e.target.value)}
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Updating underlay telemetry automatically recalculates overall health for{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {siteName}
            </span>
            .
          </p>
        </form>

        {/* Footer Action Bar */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-[#14233a] bg-slate-50/70 dark:bg-[#060e1a]/70 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className="px-4.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#1b283d] bg-white dark:bg-[#091220]/70 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            form="underlay-health-form"
            disabled={isSaving}
            className="px-4.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs sm:text-sm font-semibold shadow-md shadow-blue-500/20 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-75"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                <span>Updating...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Update Health</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default UnderlayHealthModal;
