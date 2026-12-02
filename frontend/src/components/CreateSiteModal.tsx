"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Network, X, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { siteService, CreateSitePayload } from "@/services/siteService";
import { organizationService, Organization } from "@/services/organizationService";
import { deviceService, NetworkDevice } from "@/services/deviceService";
import { sanitizeApiError } from "@/utils/errorHandler";

export interface CreateSiteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: () => Promise<void> | void;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CreateSiteModal: React.FC<Readonly<CreateSiteModalProps>> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [isSaving, setIsSaving] = useState(false);

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);

  const [organizationId, setOrganizationId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [siteName, setSiteName] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [stateName, setStateName] = useState("");
  const [location, setLocation] = useState("");
  const [cpeRouter, setCpeRouter] = useState("");
  const [routerModel, setRouterModel] = useState("");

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

  // Load organizations & devices when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;

    const loadDropdownOptions = async () => {
      setIsLoadingOptions(true);
      const [orgsRes, devsRes] = await Promise.allSettled([
        organizationService.getOrganizations(),
        deviceService.getDevices(),
      ]);

      if (!isMounted) return;

      if (orgsRes.status === "fulfilled") {
        const orgList = orgsRes.value;
        setOrganizations(orgList);
        if (orgList.length > 0) {
          let preferredOrgId = orgList[0].id;
          try {
            const rawUser = sessionStorage.getItem("garuda_auth_user");
            if (rawUser) {
              const parsed = JSON.parse(rawUser) as {
                organization?: string;
                organizationId?: string;
              };
              if (
                parsed?.organizationId &&
                orgList.some((o) => o.id === parsed.organizationId)
              ) {
                preferredOrgId = parsed.organizationId;
              } else if (parsed?.organization) {
                const orgLabel = parsed.organization.toLowerCase().trim();
                const match = orgList.find(
                  (o) =>
                    o.name?.toLowerCase() === orgLabel ||
                    o.label?.toLowerCase() === orgLabel ||
                    o.orgName?.toLowerCase() === orgLabel
                );
                if (match) preferredOrgId = match.id;
              }
            }
          } catch {
            // Fall back to first organization
          }
          setOrganizationId((prev) => prev || preferredOrgId);
        }
      }

      if (devsRes.status === "fulfilled") {
        setDevices(devsRes.value);
      }

      setIsLoadingOptions(false);
    };

    const timer = setTimeout(() => {
      void loadDropdownOptions();
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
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

  if (typeof document === "undefined" || !isRendered) {
    return null;
  }

  const handleDeviceChange = (selectedId: string) => {
    setDeviceId(selectedId);
    const chosen = devices.find((d) => d.id === selectedId);
    if (chosen) {
      if (!cpeRouter.trim()) {
        setCpeRouter(chosen.hostname || chosen.name);
      }
      if (!routerModel.trim()) {
        const modelText = [chosen.vendor, chosen.model]
          .filter((v) => v && v !== "Unknown")
          .join(" ")
          .trim();
        if (modelText) setRouterModel(modelText);
      }
    }
  };

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();

    const finalOrgId = organizationId.trim();
    const finalSiteName = siteName.trim();
    const finalServiceId = serviceId.trim();
    const finalState = stateName.trim();
    const finalLocation = location.trim();
    const finalCpeRouter = cpeRouter.trim();
    const finalRouterModel = routerModel.trim();
    const finalDeviceId = deviceId.trim();

    if (!finalOrgId || !UUID_REGEX.test(finalOrgId)) {
      toast.error("Validation Error", {
        description: "Please select a valid Organization.",
      });
      return;
    }
    if (!finalSiteName || finalSiteName.length > 100) {
      toast.error("Validation Error", {
        description: "Site Name is required (max 100 characters).",
      });
      return;
    }
    if (!finalServiceId || finalServiceId.length > 50) {
      toast.error("Validation Error", {
        description: "Service ID is required (max 50 characters).",
      });
      return;
    }
    if (!finalState || finalState.length > 50) {
      toast.error("Validation Error", {
        description: "State is required (max 50 characters).",
      });
      return;
    }
    if (!finalLocation || finalLocation.length > 200) {
      toast.error("Validation Error", {
        description: "Location is required (max 200 characters).",
      });
      return;
    }
    if (!finalCpeRouter || finalCpeRouter.length > 100) {
      toast.error("Validation Error", {
        description: "CPE Router name is required (max 100 characters).",
      });
      return;
    }

    const payload: CreateSitePayload = {
      organizationId: finalOrgId,
      ...(finalDeviceId && UUID_REGEX.test(finalDeviceId)
        ? { deviceId: finalDeviceId }
        : {}),
      serviceId: finalServiceId,
      siteName: finalSiteName,
      state: finalState,
      location: finalLocation,
      cpeRouter: finalCpeRouter,
      ...(finalRouterModel ? { routerModel: finalRouterModel } : {}),
    };

    setIsSaving(true);
    try {
      const created = await siteService.createSite(payload);
      toast.success("Site Registered", {
        description: `${created.name} (${created.serviceId}) created with default Dual Underlays.`,
      });

      setDeviceId("");
      setSiteName("");
      setServiceId("");
      setStateName("");
      setLocation("");
      setCpeRouter("");
      setRouterModel("");

      await onCreated?.();
      setIsVisible(false);
      setIsRendered(false);
      onClose();
    } catch (err: unknown) {
      const msg = sanitizeApiError(
        err,
        "Failed to create site. Please verify inputs and try again."
      );
      toast.error("Failed to Create Site", { description: msg });
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-site-dialog-title"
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

      {/* Modal Dialog Card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col justify-between overflow-hidden text-slate-900 dark:text-slate-100 z-10 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-4 pointer-events-none"
        }`}
      >
        {/* Header Bar */}
        <div className="px-6 py-4.5 border-b border-slate-100 dark:border-[#14233a] flex items-center justify-between shrink-0 bg-white dark:bg-[#081220]">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 dark:bg-sky-950/70 border border-blue-100/80 dark:border-sky-800/40 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0 shadow-xs">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="create-site-dialog-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight"
              >
                Register New Branch Site
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Register a site and auto-provision default Dual Underlays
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
          id="create-site-form"
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 space-y-4 overflow-y-auto scrollbar-none [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {/* Organization & Optional Device Link */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="create-site-org"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Organization *
              </label>
              <select
                id="create-site-org"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                disabled={isLoadingOptions}
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all cursor-pointer"
              >
                {organizations.length === 0 ? (
                  <option value="">
                    {isLoadingOptions ? "Loading organizations..." : "No organizations available"}
                  </option>
                ) : (
                  organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.label || org.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="create-site-device"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Linked Device (Optional)
              </label>
              <select
                id="create-site-device"
                value={deviceId}
                onChange={(e) => handleDeviceChange(e.target.value)}
                disabled={isLoadingOptions}
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all cursor-pointer"
              >
                <option value="">None (Provision manually)</option>
                {devices
                  .filter((d) => UUID_REGEX.test(d.id))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.ip})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Site Name & Service ID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="create-site-name"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Site Name *
              </label>
              <input
                id="create-site-name"
                type="text"
                maxLength={100}
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="e.g. West-MH03-Mumbai"
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="create-site-service-id"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Service ID *
              </label>
              <input
                id="create-site-service-id"
                type="text"
                maxLength={50}
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                placeholder="e.g. 091MUM34990A209835"
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3.5 py-2.5 text-xs sm:text-[13px] font-mono text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* State & Location */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="create-site-state"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                State *
              </label>
              <input
                id="create-site-state"
                type="text"
                maxLength={50}
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="e.g. Maharashtra"
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="create-site-location"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Full Location *
              </label>
              <input
                id="create-site-location"
                type="text"
                maxLength={200}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Mumbai, Maharashtra, India"
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* CPE Router & Router Model */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="create-site-cpe-router"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                CPE Router Name *
              </label>
              <input
                id="create-site-cpe-router"
                type="text"
                maxLength={100}
                value={cpeRouter}
                onChange={(e) => setCpeRouter(e.target.value)}
                placeholder="e.g. TAH-IND-MUMBAI-003-R-01"
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3.5 py-2.5 text-xs sm:text-[13px] font-mono text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="create-site-router-model"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Router Hardware Model
              </label>
              <input
                id="create-site-router-model"
                type="text"
                value={routerModel}
                onChange={(e) => setRouterModel(e.target.value)}
                placeholder="e.g. Fortinet FortiGate 60F"
                className="w-full rounded-xl bg-slate-50/80 dark:bg-[#060b13] border border-slate-200/90 dark:border-[#1a283c] px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-white font-medium outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-[#081220] transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>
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
            form="create-site-form"
            disabled={isSaving}
            className="px-4.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs sm:text-sm font-semibold shadow-md shadow-blue-500/20 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-75"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                <span>Creating Site...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Create Site</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CreateSiteModal;
