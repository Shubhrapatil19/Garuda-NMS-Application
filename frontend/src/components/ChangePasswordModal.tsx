"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { authService } from "@/services/authService";
import { sanitizeApiError } from "@/utils/errorHandler";

export interface ChangePasswordModalProps {
  isOpen: boolean;
  userEmail?: string;
  onClose: () => void;
  onForgotPassword?: () => void;
}

function getPasswordStrength(pass: string) {
  if (!pass) return { score: 0, label: "", barColor: "bg-slate-200 dark:bg-slate-800", textColor: "" };
  let score = 0;
  if (pass.length >= 8) score++;
  if (/[A-Z]/.test(pass)) score++;
  if (/\d/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;

  if (score <= 1) {
    return { score: 1, label: "Weak", barColor: "bg-rose-500", textColor: "text-rose-600 dark:text-rose-400" };
  }
  if (score === 2) {
    return { score: 2, label: "Fair", barColor: "bg-amber-500", textColor: "text-amber-600 dark:text-amber-400" };
  }
  if (score === 3) {
    return { score: 3, label: "Good", barColor: "bg-blue-500", textColor: "text-blue-600 dark:text-blue-400" };
  }
  return { score: 4, label: "Strong", barColor: "bg-emerald-500", textColor: "text-emerald-600 dark:text-emerald-400" };
}

export const ChangePasswordModal: React.FC<Readonly<ChangePasswordModalProps>> = ({
  isOpen,
  userEmail,
  onClose,
  onForgotPassword,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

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
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setShowCurrent(false);
        setShowNew(false);
        setShowConfirm(false);
        setErrorMsg("");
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

  const strength = getPasswordStrength(newPassword);
  const passwordsMatch = Boolean(confirmPassword) && newPassword === confirmPassword;
  const passwordsMismatch = Boolean(confirmPassword) && newPassword !== confirmPassword;

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!currentPassword) {
      setErrorMsg("Please enter your current password.");
      return;
    }

    if (!newPassword) {
      setErrorMsg("Please enter a new password.");
      return;
    }

    if (newPassword.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }

    if (newPassword === currentPassword) {
      setErrorMsg("New password must be different from your current password.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirm password do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authService.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      toast.success("Password Updated", {
        description: res.message || "Your password has been changed successfully.",
      });

      setIsVisible(false);
      setTimeout(() => {
        onClose();
      }, 220);
    } catch (err: unknown) {
      const msg = sanitizeApiError(
        err,
        "Something went wrong while changing password. Please try again."
      );
      setErrorMsg(msg);
      toast.error("Password Update Failed", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === "undefined" || !isRendered) {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-dialog-title"
      className="fixed inset-0 z-99999 flex items-center justify-center p-4 sm:p-6 overflow-hidden"
    >
      {/* Full-Viewport Backdrop Blur */}
      <button
        type="button"
        aria-label="Close change password modal"
        tabIndex={-1}
        onClick={handleClose}
        className={`fixed inset-0 bg-slate-950/65 dark:bg-black/80 transition-all duration-300 ease-out cursor-pointer border-0 p-0 ${
          isVisible
            ? "opacity-100 backdrop-blur-md"
            : "opacity-0 backdrop-blur-none pointer-events-none"
        }`}
      />

      {/* Modal Container */}
      <div
        className={`relative w-full max-w-md bg-white dark:bg-[#081326] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-[#1a2b44] overflow-hidden transition-all duration-300 ease-out ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-3"
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-slate-100 dark:border-[#15243b] bg-slate-50/70 dark:bg-[#060f1d]">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-sky-950/70 border border-blue-100/90 dark:border-sky-800/50 flex items-center justify-center text-blue-600 dark:text-sky-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="change-password-dialog-title"
                className="text-base font-bold text-slate-900 dark:text-white tracking-tight"
              >
                Change Password
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-65">
                {userEmail ? `Account: ${userEmail}` : "Update your Garuda NMS account password"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Current Password */}
          <div className="space-y-1.5">
            <label
              htmlFor="current-password-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Current Password
            </label>
            <div className="relative flex items-center rounded-xl border border-slate-200 dark:border-[#1c2e4a] bg-slate-50/50 dark:bg-[#050d1a] focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all">
              <Lock className="w-4 h-4 text-slate-400 ml-3.5 shrink-0" />
              <input
                id="current-password-input"
                type={showCurrent ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                placeholder="Enter current password"
                autoComplete="current-password"
                disabled={isSubmitting}
                className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? "Hide current password" : "Show current password"}
                className="p-2 mr-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* New Password */}
          <div className="space-y-1.5">
            <label
              htmlFor="new-password-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              New Password
            </label>
            <div className="relative flex items-center rounded-xl border border-slate-200 dark:border-[#1c2e4a] bg-slate-50/50 dark:bg-[#050d1a] focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all">
              <Lock className="w-4 h-4 text-slate-400 ml-3.5 shrink-0" />
              <input
                id="new-password-input"
                type={showNew ? "text" : "password"}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
                disabled={isSubmitting}
                className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? "Hide new password" : "Show new password"}
                className="p-2 mr-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Password Strength Bar */}
            {newPassword && (
              <div className="pt-1 space-y-1">
                <div className="flex gap-1.5 h-1">
                  {[1, 2, 3, 4].map((level) => (
                    <div
                      key={level}
                      className={`flex-1 rounded-full transition-colors duration-200 ${
                        level <= strength.score
                          ? strength.barColor
                          : "bg-slate-200 dark:bg-slate-800"
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">
                    Use 8+ chars with upper, number &amp; symbol
                  </span>
                  <span className={`font-semibold ${strength.textColor}`}>
                    {strength.label}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Confirm New Password */}
          <div className="space-y-1.5">
            <label
              htmlFor="confirm-password-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Confirm Password
            </label>
            <div
              className={`relative flex items-center rounded-xl border bg-slate-50/50 dark:bg-[#050d1a] transition-all ${
                passwordsMatch
                  ? "border-emerald-500/60 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20"
                  : passwordsMismatch
                  ? "border-rose-500/60 focus-within:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/20"
                  : "border-slate-200 dark:border-[#1c2e4a] focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20"
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-slate-400 ml-3.5 shrink-0" />
              <input
                id="confirm-password-input"
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                disabled={isSubmitting}
                className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                className="p-2 mr-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {passwordsMatch && (
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Passwords match
              </p>
            )}
            {passwordsMismatch && (
              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                Passwords do not match
              </p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-[#15243b]">
            {onForgotPassword ? (
              <button
                type="button"
                onClick={() => {
                  if (isSubmitting) return;
                  setIsVisible(false);
                  setTimeout(() => {
                    onClose();
                    onForgotPassword();
                  }, 220);
                }}
                disabled={isSubmitting}
                className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:text-blue-700 dark:hover:text-sky-300 hover:underline underline-offset-2 transition-colors cursor-pointer disabled:opacity-50 text-left"
              >
                Forgot password?
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 shadow-sm shadow-blue-500/20 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed min-w-32"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Updating...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Update Password</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default ChangePasswordModal;
