"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, Mail, ArrowRight, Loader2, CheckCircle2 } from "lucide-react";
import { authService } from "@/services/authService";
import { toast } from "sonner";
import { sanitizeApiError } from "@/utils/errorHandler";

export interface ForgotPasswordModalProps {
  isOpen: boolean;
  initialEmail?: string;
  onClose: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  initialEmail = "",
  onClose,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [email, setEmail] = useState(initialEmail);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);

  useEffect(() => {
    let renderTimer: NodeJS.Timeout;
    let visibleTimer: NodeJS.Timeout;

    if (isOpen) {
      renderTimer = setTimeout(() => {
        setEmail(initialEmail);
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
        setIsSent(false);
      }, 280);
    }

    return () => {
      clearTimeout(renderTimer);
      clearTimeout(visibleTimer);
    };
  }, [isOpen, initialEmail]);

  const handleClose = useCallback(() => {
    if (isSubmitting) return;
    setIsVisible(false);
    setTimeout(() => {
      setIsSent(false);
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

  if (typeof document === "undefined" || !isRendered) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      toast.error("Email required", { description: "Please enter your registered email." });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authService.forgotPassword(trimmed);
      setIsSent(true);
      toast.success("Reset Email Sent", {
        description: res.message || `Password reset link sent to ${trimmed}.`,
      });
    } catch (err: unknown) {
      const msg = sanitizeApiError(
        err,
        "Failed to send reset link. Please check your email or try again later."
      );
      toast.error("Request Failed", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="forgot-password-dialog-title"
      className="fixed inset-0 z-99999 flex items-center justify-center p-4 overflow-hidden"
    >
      <button
        type="button"
        aria-label="Close forgot password modal backdrop"
        tabIndex={-1}
        onClick={handleClose}
        className={`fixed inset-0 bg-slate-950/65 dark:bg-black/80 transition-all duration-300 ease-out cursor-pointer border-0 p-0 ${
          isVisible
            ? "opacity-100 backdrop-blur-md"
            : "opacity-0 backdrop-blur-none pointer-events-none"
        }`}
      />
      <div
        className={`w-full max-w-105 rounded-2xl bg-white dark:bg-[#081326] border border-slate-200/90 dark:border-[#1a2b44] shadow-2xl overflow-hidden relative z-10 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-3 pointer-events-none"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 flex items-center justify-between border-b border-slate-100 dark:border-[#15243b] bg-slate-50/70 dark:bg-[#060f1d]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-sky-950/70 border border-blue-100/90 dark:border-sky-800/50 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="forgot-password-dialog-title"
                className="text-base font-bold text-slate-900 dark:text-white tracking-tight"
              >
                Forgot Password
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Receive a secure password reset link
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {!isSent ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Enter your registered corporate or personal email address. We will send you an email with a secure link to reset your password.
              </p>

              <div>
                <label
                  htmlFor="forgot-password-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Registered Email
                </label>
                <div className="flex items-center rounded-xl bg-slate-50/50 dark:bg-[#050d1a] border border-slate-200 dark:border-[#1c2e4a] min-h-11 overflow-hidden focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all">
                  <Mail className="ml-3.5 w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    id="forgot-password-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. name123@gmail.com"
                    className="flex-1 bg-transparent py-2.5 px-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none min-w-0"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !email.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 active:bg-blue-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending link...</span>
                    </>
                  ) : (
                    <>
                      <span>Send Reset Link</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="text-center py-2 space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">Check Your Inbox</h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                A password reset email has been sent to{" "}
                <span className="font-semibold text-blue-600 dark:text-cyan-400">{email}</span>. Please click the button inside the email to set your new password.
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ForgotPasswordModal;
