"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ShieldCheck, X, Loader2 } from "lucide-react";
import { AlertEvent } from "@/services/alertService";

export type AlertActionType = "acknowledge" | "resolve";

export interface AlertActionConfirmModalProps {
  isOpen: boolean;
  action: AlertActionType | null;
  alert: AlertEvent | null;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

const ACTION_CONFIG: Record<
  AlertActionType,
  {
    title: string;
    subtitle: string;
    descriptionPrefix: string;
    descriptionSuffix: string;
    confirmLabel: string;
    loadingLabel: string;
    headerIconClass: string;
    infoBoxClass: string;
    buttonClass: string;
  }
> = {
  acknowledge: {
    title: "Acknowledge Alert Event",
    subtitle: "Confirm incident assignment & status transition",
    descriptionPrefix: "Are you sure you want to acknowledge",
    descriptionSuffix:
      "This will assign the incident to your engineer account and update its lifecycle status to ACKNOWLEDGED.",
    confirmLabel: "Yes, Acknowledge",
    loadingLabel: "Acknowledging...",
    headerIconClass:
      "bg-blue-50 dark:bg-sky-950/70 border-blue-100/80 dark:border-sky-800/40 text-blue-600 dark:text-sky-400",
    infoBoxClass:
      "bg-blue-50/60 dark:bg-[#0c1a30] border-blue-100 dark:border-[#1c3761]",
    buttonClass:
      "bg-blue-600 hover:bg-blue-700 active:bg-blue-800 shadow-blue-500/20",
  },
  resolve: {
    title: "Resolve Alert Event",
    subtitle: "Confirm incident remediation & closure",
    descriptionPrefix: "Are you sure you want to resolve",
    descriptionSuffix:
      "This will close the incident and mark its lifecycle status as RESOLVED.",
    confirmLabel: "Yes, Resolve",
    loadingLabel: "Resolving...",
    headerIconClass:
      "bg-emerald-50 dark:bg-emerald-950/70 border-emerald-100/80 dark:border-emerald-800/40 text-emerald-600 dark:text-emerald-400",
    infoBoxClass:
      "bg-emerald-50/60 dark:bg-[#092118] border-emerald-100 dark:border-[#134231]",
    buttonClass:
      "bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 shadow-emerald-500/20",
  },
};

export const AlertActionConfirmModal: React.FC<Readonly<AlertActionConfirmModalProps>> = ({
  isOpen,
  action,
  alert,
  onClose,
  onConfirm,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Staged enter & exit animation lifecycle matching AlertRuleBuilderModal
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
    if (isSubmitting) return;
    setIsVisible(false);
    setTimeout(() => {
      onClose();
    }, 280);
  }, [isSubmitting, onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isSubmitting) {
        handleClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, handleClose]);

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      await onConfirm();
      setIsVisible(false);
      setIsRendered(false);
      onClose();
    } catch {
      // Keep modal open on failure so user can retry or cancel
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === "undefined" || !isRendered || !action || !alert) {
    return null;
  }

  const config = ACTION_CONFIG[action];
  const ActionIcon = action === "acknowledge" ? ShieldCheck : CheckCircle2;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-action-dialog-title"
      className="fixed inset-0 z-99999 flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden"
    >
      {/* Full-Viewport Backdrop Blur (covers Sidebar & Header via Portal) */}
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

      {/* Modal Dialog Card matching AlertRuleBuilderModal & ImportCsvModal */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] rounded-2xl shadow-2xl w-full max-w-lg flex flex-col justify-between overflow-hidden text-slate-900 dark:text-slate-100 z-10 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-4 pointer-events-none"
        }`}
      >
        {/* Modal Header Bar */}
        <div className="px-6 py-4.5 border-b border-slate-100 dark:border-[#14233a] flex items-center justify-between shrink-0 bg-white dark:bg-[#081220]">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-xs ${config.headerIconClass}`}
            >
              <ActionIcon className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="alert-action-dialog-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight"
              >
                {config.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {config.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4 bg-white dark:bg-[#081220]">
          <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {config.descriptionPrefix}{" "}
            <span className="font-mono font-bold text-slate-900 dark:text-white">
              {alert.eventId}
            </span>{" "}
            on{" "}
            <span className="font-semibold text-slate-900 dark:text-white">
              {alert.sourceDevice}
            </span>
            ? {config.descriptionSuffix}
          </p>

          {/* Event Summary Box */}
          <div className={`rounded-xl border p-3.5 space-y-2 text-xs ${config.infoBoxClass}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Event ID
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {alert.eventId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Source Device
              </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {alert.sourceDevice}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Severity &amp; Type
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {alert.severity} · {alert.componentType}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4 pt-1 border-t border-slate-200/60 dark:border-slate-700/40">
              <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">
                Trigger Rule
              </span>
              <span className="text-slate-700 dark:text-slate-300 text-right line-clamp-2">
                {alert.ruleTriggerSource}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Footer Action Bar */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-[#14233a] bg-slate-50/70 dark:bg-[#060e1a]/70 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="px-4.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#1b283d] bg-white dark:bg-[#091220]/70 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting}
            className={`px-4.5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-semibold shadow-md flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed ${config.buttonClass}`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                <span>{config.loadingLabel}</span>
              </>
            ) : (
              <>
                <ActionIcon className="w-3.5 h-3.5" />
                <span>{config.confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AlertActionConfirmModal;
