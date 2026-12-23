"use client";

import React, { useState, useMemo, useEffect, useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Upload,
  Download,
  Plus,
  Search,
  Server,
  Activity,
  Trash2,
  X,
  LayoutGrid,
  List,
  Loader2,
  AlertOctagon,
  AlertTriangle,
  RotateCw,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import OverviewCards from "./OverviewCards";
import AddDeviceModal, { NewDeviceData } from "./AddDeviceModal";
import ImportCsvModal from "./ImportCsvModal";
import DeviceDetailModal from "./DeviceDetailModal";
import {
  deviceService,
  CreateDevicePayload,
  NetworkDevice,
  isValidIpv4,
  parsePollingFrequencySeconds,
} from "@/services/deviceService";
import { invalidateApiCache } from "@/services/apiClient";

export type { NetworkDevice };

interface DeviceOnboardingViewProps {
  onBackToDashboard?: () => void;
  className?: string;
}

interface DeviceActionProps {
  testingPingId: string | null;
  deletingId: string | null;
  onPingTest: (device: NetworkDevice) => void;
  onDeleteDevice: (device: NetworkDevice) => void;
  onSelectDevice: (device: NetworkDevice) => void;
}

interface DeviceListProps extends DeviceActionProps {
  filteredDevices: NetworkDevice[];
  totalDevicesCount: number;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

const getStatusBadge = (status: NetworkDevice["status"]) => {
  switch (status) {
    case "online":
      return {
        badgeClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30",
        dotClass: "bg-emerald-500 animate-pulse",
      };
    case "warning":
      return {
        badgeClass: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/30",
        dotClass: "bg-amber-500",
      };
    case "offline":
      return {
        badgeClass: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400 border border-rose-200/80 dark:border-rose-500/30",
        dotClass: "bg-rose-500",
      };
    default:
      return {
        badgeClass: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700",
        dotClass: "bg-slate-400",
      };
  }
};

const DeviceTableView: React.FC<DeviceListProps> = ({
  filteredDevices,
  totalDevicesCount,
  isLoading,
  error,
  onRetry,
  testingPingId,
  deletingId,
  onPingTest,
  onDeleteDevice,
  onSelectDevice,
}) => {
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 dark:bg-[#050b14] border-b border-slate-200/80 dark:border-[#14233a] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider select-none">
            <tr>
              <th className="px-5 py-3.5">Device / Hostname</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-4 py-3.5">IP &amp; Port</th>
              <th className="px-4 py-3.5">Vendor &amp; Model</th>
              <th className="px-4 py-3.5">Site / Region</th>
              <th className="px-4 py-3.5">Telemetry Protocol</th>
              <th className="px-4 py-3.5">Latency</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#14233a]">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2.5">
                    <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                      Fetching network device inventory...
                    </p>
                  </div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 flex items-center justify-center">
                      <AlertOctagon className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Something went wrong
                    </p>
                    <p className="text-xs text-slate-400 max-w-md">{error}</p>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="mt-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                </td>
              </tr>
            ) : filteredDevices.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                  <Server className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    No devices match your search or filter
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Try resetting filters or click &quot;Add Device&quot; to register a new node.
                  </p>
                </td>
              </tr>
            ) : (
              filteredDevices.map((device) => {
                const isTesting = testingPingId === device.id;
                const isDeleting = deletingId === device.id;
                const { badgeClass, dotClass } = getStatusBadge(device.status);

                return (
                  <tr
                    key={device.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-[#0c182a]/70 transition-colors group"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0e1b2f] border border-slate-200 dark:border-[#162740] flex items-center justify-center shrink-0">
                          <Server className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectDevice(device)}
                            className="font-bold text-slate-900 dark:text-white block truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors text-left cursor-pointer"
                            title="View & edit device profile"
                          >
                            {device.name}
                          </button>
                          <span className="text-[11px] text-slate-400 font-mono block truncate">
                            {device.hostname}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold select-none ${badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                        {device.status.charAt(0).toUpperCase() + device.status.slice(1)}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-300">
                      <span>{device.ip}</span>
                      <span className="text-slate-400 text-[10px] ml-1">
                        :{device.port}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                        {device.vendor}
                      </span>
                      <span className="text-slate-400 text-[11px] block">
                        {device.model} ({device.type})
                      </span>
                    </td>

                    <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                      {device.site}
                    </td>

                    <td className="px-4 py-3.5">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0e1b2f] text-slate-600 dark:text-slate-300 font-mono text-[10px] font-semibold border border-slate-200/60 dark:border-[#162740]">
                        {device.protocol}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          device.status === "offline"
                            ? "text-slate-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {device.latency}
                      </span>
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPingTest(device)}
                          disabled={isTesting}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border border-blue-200/70 dark:border-blue-900/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer flex items-center gap-1"
                          title="Test ICMP ping reachability"
                        >
                          <Activity
                            className={`w-3 h-3 ${isTesting ? "animate-spin" : ""}`}
                          />
                          <span>{isTesting ? "Pinging..." : "Ping"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectDevice(device)}
                          className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:text-blue-400 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
                          title="View / Edit device parameters"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteDevice(device)}
                          disabled={isDeleting}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                          title="Decommission device"
                        >
                          {isDeleting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-slate-50 dark:bg-[#050b14] border-t border-slate-200/80 dark:border-[#14233a] px-5 py-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 select-none">
        <span>
          Showing {filteredDevices.length} of {totalDevicesCount} network devices
        </span>
        <span>Garuda Telemetry Agent: v2.6.4</span>
      </div>
    </div>
  );
};

const DeviceGridView: React.FC<
  DeviceActionProps & {
    filteredDevices: NetworkDevice[];
    isLoading: boolean;
    error: string | null;
    onRetry: () => void;
  }
> = ({
  filteredDevices,
  isLoading,
  error,
  onRetry,
  testingPingId,
  deletingId,
  onPingTest,
  onDeleteDevice,
  onSelectDevice,
}) => {
  if (isLoading) {
    return (
      <div className="p-12 text-center bg-slate-50/50 dark:bg-[#050b14]/50">
        <Loader2 className="w-6 h-6 animate-spin text-blue-500 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Fetching network device inventory...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-12 text-center bg-slate-50/50 dark:bg-[#050b14]/50 flex flex-col items-center gap-2">
        <AlertOctagon className="w-6 h-6 text-rose-500" />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          Something went wrong
        </p>
        <p className="text-xs text-slate-400 max-w-md">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer inline-flex items-center gap-1.5"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (filteredDevices.length === 0) {
    return (
      <div className="p-12 text-center bg-slate-50/50 dark:bg-[#050b14]/50 text-slate-400">
        <Server className="w-8 h-8 mx-auto mb-2 opacity-40" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          No devices match your search or filter
        </p>
      </div>
    );
  }

  return (
    <div className="p-5 sm:p-6 bg-slate-50/50 dark:bg-[#050b14]/50">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredDevices.map((device) => {
          const isTesting = testingPingId === device.id;
          const isDeleting = deletingId === device.id;
          const { badgeClass } = getStatusBadge(device.status);

          return (
            <div
              key={device.id}
              className="bg-white dark:bg-[#081220] rounded-2xl border border-slate-200/80 dark:border-[#14233a] p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#0e1b2f] border border-slate-200 dark:border-[#162740] flex items-center justify-center">
                      <Server className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectDevice(device)}
                        className="font-bold text-slate-900 dark:text-white text-sm hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-left cursor-pointer"
                      >
                        {device.name}
                      </button>
                      <span className="text-xs text-slate-400 font-mono block">
                        {device.ip}:{device.port}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${badgeClass}`}
                  >
                    {device.status.toUpperCase()}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-[#14233a] pt-3">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Vendor / Model:</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {device.vendor} {device.model}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Site / Region:</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {device.site}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Protocol:</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {device.protocol}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Latency:</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {device.latency}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-[#14233a] pt-3 mt-4 flex items-center justify-between">
                <span className="text-[11px] text-slate-400 font-mono">
                  SN: {device.serialNumber}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPingTest(device)}
                    disabled={isTesting}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer"
                  >
                    {isTesting ? "Testing..." : "Test Ping"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectDevice(device)}
                    className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:text-blue-400 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
                    title="View / Edit device parameters"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDevice(device)}
                    disabled={isDeleting}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                    title="Decommission device"
                  >
                    {isDeleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const parseCsvLine = (line: string): string[] => {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
};

const normalizeCsvCollectionMethod = (rawProtocol: string): string => {
  const lower = rawProtocol.toLowerCase();
  if (lower.includes("rest") || lower.includes("api")) return "REST API";
  if (lower.includes("syslog")) return "Syslog";
  if (lower.includes("push")) return "Push";
  if (lower.includes("pull")) return "Pull";
  return "SNMP";
};

const normalizeCsvSnmpVersion = (rawProtocol: string): string => {
  const lower = rawProtocol.toLowerCase();
  if (lower.includes("v3")) return "v3";
  if (lower.includes("v1")) return "v1";
  return "v2c";
};

const emptySubscribe = () => () => {};

interface DeleteDeviceConfirmModalProps {
  device: NetworkDevice | null;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

const DeleteDeviceConfirmModal: React.FC<Readonly<DeleteDeviceConfirmModalProps>> = ({
  device,
  isDeleting,
  onClose,
  onConfirm,
}) => {
  const [isRendered, setIsRendered] = useState(Boolean(device));
  const [isVisible, setIsVisible] = useState(Boolean(device));
  const [activeDevice, setActiveDevice] = useState<NetworkDevice | null>(device);

  useEffect(() => {
    let renderTimer: NodeJS.Timeout;
    let visibleTimer: NodeJS.Timeout;

    if (device) {
      renderTimer = setTimeout(() => {
        setActiveDevice(device);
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
        setActiveDevice(null);
      }, 280);
    }

    return () => {
      clearTimeout(renderTimer);
      clearTimeout(visibleTimer);
    };
  }, [device]);

  useEffect(() => {
    if (!device) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [device, isDeleting, onClose]);

  if (typeof document === "undefined" || !isRendered || !activeDevice) {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-device-dialog-title"
      className="fixed inset-0 z-99999 flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden"
    >
      <button
        type="button"
        aria-label="Close dialog backdrop"
        tabIndex={-1}
        onClick={() => !isDeleting && onClose()}
        className={`fixed inset-0 bg-slate-950/65 dark:bg-black/80 transition-all duration-300 ease-out cursor-pointer border-0 p-0 ${
          isVisible
            ? "opacity-100 backdrop-blur-md"
            : "opacity-0 backdrop-blur-none pointer-events-none"
        }`}
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] rounded-2xl shadow-2xl w-full max-w-lg flex flex-col justify-between overflow-hidden text-slate-900 dark:text-slate-100 z-10 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          isVisible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-4 pointer-events-none"
        }`}
      >
        <div className="px-6 py-4.5 border-b border-slate-100 dark:border-[#14233a] flex items-center justify-between shrink-0 bg-white dark:bg-[#081220]">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-xs bg-rose-50 dark:bg-rose-950/70 border-rose-100/80 dark:border-rose-800/40 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="delete-device-dialog-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight"
              >
                Decommission Device
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Permanent removal from network inventory
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 bg-white dark:bg-[#081220]">
          <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Are you sure you want to decommission{" "}
            <span className="font-semibold text-slate-900 dark:text-white">
              {activeDevice.name}
            </span>
            ? This will permanently delete the device, its credentials, and its telemetry polling configuration from inventory.
          </p>

          <div className="rounded-xl border p-3.5 space-y-2 text-xs bg-rose-50/60 dark:bg-[#1e0b13] border-rose-100 dark:border-[#4c1629]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Device Name
              </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {activeDevice.name}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Management IP
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {activeDevice.ip}:{activeDevice.port}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Vendor &amp; Type
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {activeDevice.vendor} · {activeDevice.type}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-rose-200/60 dark:border-rose-800/40">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Site / Region
              </span>
              <span className="text-slate-700 dark:text-slate-300">
                {activeDevice.site}
              </span>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 dark:border-[#14233a] bg-slate-50/70 dark:bg-[#060e1a]/70 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="px-4.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#1b283d] bg-white dark:bg-[#091220]/70 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="px-4.5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-semibold shadow-md shadow-rose-500/20 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                <span>Decommissioning...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Yes, Decommission</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const DeviceOnboardingView: React.FC<DeviceOnboardingViewProps> = ({
  className = "",
}) => {
  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [summaryDevices, setSummaryDevices] = useState<NetworkDevice[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [vendorFilter, setVendorFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");

  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [isAddModalRendered, setIsAddModalRendered] = useState(false);
  const [isAddModalVisible, setIsAddModalVisible] = useState(false);

  const [isImportModalRendered, setIsImportModalRendered] = useState(false);
  const [isImportModalVisible, setIsImportModalVisible] = useState(false);

  const [testingPingId, setTestingPingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deviceToDelete, setDeviceToDelete] = useState<NetworkDevice | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  const fetchDevices = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      setError(null);
      const hasActiveFilter =
        Boolean(searchQuery.trim()) ||
        statusFilter !== "all" ||
        vendorFilter !== "all" ||
        typeFilter !== "all";

      try {
        const data = await deviceService.getDevices(
          {
            search: searchQuery,
            oem: vendorFilter,
            type: typeFilter,
            status: statusFilter,
          },
          { forceRefresh }
        );
        setDevices(data);
        if (!hasActiveFilter) {
          setSummaryDevices(data);
        } else if (forceRefresh) {
          try {
            const allData = await deviceService.getDevices({}, { forceRefresh: true });
            setSummaryDevices(allData);
          } catch {
            // Preserve previous summary metrics if unfiltered refresh fails
          }
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to retrieve device inventory from the server.";
        setError(msg);
        setDevices([]);
        if (!hasActiveFilter) {
          setSummaryDevices([]);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [searchQuery, vendorFilter, typeFilter, statusFilter]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDevices();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchDevices]);

  const openAddDeviceModal = () => {
    setIsAddModalRendered(true);
    setTimeout(() => {
      setIsAddModalVisible(true);
    }, 25);
  };

  const closeAddModal = useCallback(() => {
    setIsAddModalVisible(false);
    setTimeout(() => {
      setIsAddModalRendered(false);
    }, 280);
  }, []);

  const openImportModal = () => {
    setIsImportModalRendered(true);
    setTimeout(() => {
      setIsImportModalVisible(true);
    }, 25);
  };

  const closeImportModal = useCallback(() => {
    setIsImportModalVisible(false);
    setTimeout(() => {
      setIsImportModalRendered(false);
    }, 280);
  }, []);

  useEffect(() => {
    if (isAddModalRendered || isImportModalRendered || deviceToDelete) {
      const originalBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalBodyOverflow;
      };
    }
  }, [isAddModalRendered, isImportModalRendered, deviceToDelete]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isAddModalVisible) closeAddModal();
        if (isImportModalVisible) closeImportModal();
      }
    };
    if (isAddModalRendered || isImportModalRendered) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAddModalRendered, isImportModalRendered, isAddModalVisible, isImportModalVisible, closeAddModal, closeImportModal]);

  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.hostname.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.vendor.toLowerCase().includes(q) ||
        d.site.toLowerCase().includes(q) ||
        d.serialNumber.toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === "all" || d.status === statusFilter;
      const matchesVendor =
        vendorFilter === "all" || d.vendor.toLowerCase() === vendorFilter.toLowerCase();
      const matchesType =
        typeFilter === "all" || d.type.toLowerCase() === typeFilter.toLowerCase();

      return matchesSearch && matchesStatus && matchesVendor && matchesType;
    });
  }, [devices, searchQuery, statusFilter, vendorFilter, typeFilter]);

  const metrics = useMemo(() => {
    const source = summaryDevices.length > 0 ? summaryDevices : devices;
    const total = source.length;
    const online = source.filter((d) => d.status === "online").length;
    const warning = source.filter((d) => d.status === "warning").length;
    const offline = source.filter((d) => d.status === "offline").length;
    const maintenance = source.filter((d) => d.status === "maintenance").length;
    return { total, online, warning, offline, maintenance };
  }, [summaryDevices, devices]);

  const handleSaveAndProvision = async (newDevice: NewDeviceData) => {
    try {
      const cleanedCommunity =
        newDevice.readCommunity && !/^•+$/.test(newDevice.readCommunity.trim())
          ? newDevice.readCommunity.trim()
          : undefined;
      const cleanedAuthKey =
        newDevice.authKey && !/^•+$/.test(newDevice.authKey.trim())
          ? newDevice.authKey.trim()
          : undefined;

      const created = await deviceService.createDevice({
        name: newDevice.name.trim(),
        hostname: `${newDevice.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "device"}.garuda.io`,
        ip: newDevice.ip.trim(),
        oem: newDevice.vendor,
        type: newDevice.type,
        location: newDevice.site,
        environment: "Production",
        mgmtIp: newDevice.ip.trim(),
        port: Number.parseInt(newDevice.port, 10) || 161,
        protocol: newDevice.protocol || "SSH / SNMP",
        username: newDevice.snmpUser || "admin",
        authMethod: `${newDevice.authProto || "SHA-256"} + ${newDevice.privProto || "AES-128"}`,
        credential: cleanedAuthKey || cleanedCommunity || "encrypted_secret",
        collectionMethod: newDevice.snmpCapable ? "SNMP" : "REST API",
        snmpVersion: newDevice.snmpVersion || "v2c",
        snmpCommunity: cleanedCommunity || "public_garuda_ro",
        pollingFrequency: parsePollingFrequencySeconds(
          newDevice.pollingFrequency || newDevice.pollingInterval
        ),
      });

      setDevices((prev) => [created, ...prev]);
      setSummaryDevices((prev) => [created, ...prev]);
      closeAddModal();
      toast.success("Device Onboarded Successfully", {
        description: `${created.name} (${created.ip}) registered in ${created.site}.`,
      });
      await fetchDevices(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to onboard network device.";
      toast.error("Onboarding Failed", { description: msg });
      throw err;
    }
  };

  const handlePingTest = async (device: NetworkDevice) => {
    setTestingPingId(device.id);
    try {
      const result = await deviceService.testConnection({
        ip: device.ip,
        port: device.port || 161,
        protocol: device.protocol || "SSH / SNMP",
        oem: device.vendor || "Cisco",
      });

      if (result.success) {
        setDevices((prev) =>
          prev.map((d) =>
            d.id === device.id ? { ...d, latency: result.rtt, lastSeen: "Just now" } : d
          )
        );
        toast.success("Ping Response Confirmed", {
          description: `${result.message} Echo reply from ${device.ip} in ${result.rtt}.`,
        });
      } else {
        toast.error("ICMP Ping Timeout", {
          description: result.message || `No response from ${device.ip} (Destination unreachable).`,
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : `Failed to probe ${device.ip}.`;
      toast.error("Connectivity Test Failed", { description: msg });
    } finally {
      setTestingPingId(null);
    }
  };

  const handleExportCSV = () => {
    const headers = [
      "Device Name",
      "Hostname",
      "IP Address",
      "Port",
      "Vendor",
      "Model",
      "Type",
      "Site",
      "Status",
      "Protocol",
      "Uptime",
      "Latency",
      "Serial Number",
    ];

    const rows = filteredDevices.map((d) => [
      `"${d.name}"`,
      `"${d.hostname}"`,
      `"${d.ip}"`,
      d.port,
      `"${d.vendor}"`,
      `"${d.model}"`,
      `"${d.type}"`,
      `"${d.site}"`,
      `"${d.status}"`,
      `"${d.protocol}"`,
      `"${d.uptime}"`,
      `"${d.latency}"`,
      `"${d.serialNumber}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `garuda_network_inventory_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success("CSV Export Generated", {
      description: `Exported ${filteredDevices.length} devices to CSV.`,
    });
  };

  const handleDeleteDevice = async (id: string, name: string) => {
    setDeletingId(id);
    try {
      await deviceService.deleteDevice(id);
      setDevices((prev) => prev.filter((d) => d.id !== id));
      setSummaryDevices((prev) => prev.filter((d) => d.id !== id));
      setDeviceToDelete(null);
      toast.info("Device Decommissioned", {
        description: `${name} has been removed from inventory.`,
      });
      await fetchDevices(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : `Failed to decommission ${name}.`;
      toast.error("Decommission Failed", { description: msg });
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeviceUpdated = async (updated: NetworkDevice) => {
    setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    setSummaryDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    await fetchDevices(true);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length <= 1) {
          toast.error("Empty CSV file", {
            description: "Please provide a valid CSV containing device entries.",
          });
          return;
        }

        const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
        const findCol = (...candidates: string[]) =>
          headers.findIndex((h) => candidates.includes(h));

        const nameIdx = findCol("name", "device name", "device_name");
        const hostnameIdx = findCol("hostname", "fqdn");
        const ipIdx = findCol("ip", "ip address", "ip_address", "mgmtip", "management ip");
        const portIdx = findCol("port", "management port", "snmp port");
        const vendorIdx = findCol("vendor", "oem");
        const typeIdx = findCol("type", "device type", "device_type");
        const modelIdx = findCol("model");
        const siteIdx = findCol("site", "location", "site / region");
        const envIdx = findCol("environment");
        const protocolIdx = findCol(
          "protocol",
          "telemetry protocol",
          "collection method",
          "polling method"
        );
        const usernameIdx = findCol("username");
        const snmpVersionIdx = findCol("snmpversion", "snmp version");
        const snmpCommunityIdx = findCol("snmpcommunity", "snmp community", "read community");
        const pollingFreqIdx = findCol("pollingfrequency", "polling frequency", "polling interval");

        if (nameIdx === -1 || ipIdx === -1) {
          toast.error("Invalid CSV Headers", {
            description: "CSV must include Name (or Device Name) and IP (or IP Address) columns.",
          });
          return;
        }

        const payloads: CreateDevicePayload[] = [];
        const validationErrors: string[] = [];

        for (let rowIndex = 1; rowIndex < lines.length; rowIndex++) {
          const cols = parseCsvLine(lines[rowIndex]);
          const name = cols[nameIdx]?.trim() || "";
          const ip = cols[ipIdx]?.trim() || "";

          if (!name || !ip) {
            validationErrors.push(`Row ${rowIndex + 1}: Missing device name or IP.`);
            continue;
          }
          if (!isValidIpv4(ip)) {
            validationErrors.push(`Row ${rowIndex + 1}: Invalid IPv4 address "${ip}".`);
            continue;
          }

          const rawProtocol = protocolIdx >= 0 ? cols[protocolIdx] || "SSH / SNMP" : "SSH / SNMP";
          const rawPort = portIdx >= 0 ? Number.parseInt(cols[portIdx], 10) : 161;
          const rawType =
            (typeIdx >= 0 ? cols[typeIdx] : "") ||
            (modelIdx >= 0 && /switch|router|firewall|gateway|balancer/i.test(cols[modelIdx] || "")
              ? cols[modelIdx]
              : "Router");

          payloads.push({
            name,
            hostname: hostnameIdx >= 0 && cols[hostnameIdx] ? cols[hostnameIdx] : undefined,
            ip,
            oem: (vendorIdx >= 0 && cols[vendorIdx]) || "Cisco",
            type: rawType || "Router",
            location: (siteIdx >= 0 && cols[siteIdx]) || "Default Site",
            environment: (envIdx >= 0 && cols[envIdx]) || "Production",
            mgmtIp: ip,
            port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 161,
            protocol: rawProtocol,
            collectionMethod: normalizeCsvCollectionMethod(rawProtocol),
            snmpVersion:
              (snmpVersionIdx >= 0 && cols[snmpVersionIdx]) ||
              normalizeCsvSnmpVersion(rawProtocol),
            snmpCommunity:
              (snmpCommunityIdx >= 0 && cols[snmpCommunityIdx]) || "public_garuda_ro",
            username: (usernameIdx >= 0 && cols[usernameIdx]) || "admin",
            pollingFrequency:
              pollingFreqIdx >= 0 && cols[pollingFreqIdx]
                ? parsePollingFrequencySeconds(cols[pollingFreqIdx])
                : 60,
          });
        }

        if (payloads.length === 0) {
          toast.error("CSV Import Failed", {
            description:
              validationErrors[0] || "No valid device rows found in the uploaded CSV file.",
          });
          return;
        }

        const loadingToastId = toast.loading(
          `Onboarding ${payloads.length} device${payloads.length > 1 ? "s" : ""} from ${file.name}...`
        );

        let successCount = 0;
        const apiErrors: string[] = [...validationErrors];

        for (const payload of payloads) {
          try {
            await deviceService.createDevice(payload);
            successCount++;
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to onboard device.";
            apiErrors.push(`${payload.name} (${payload.ip}): ${msg}`);
          }
        }

        toast.dismiss(loadingToastId);
        closeImportModal();

        if (successCount > 0) {
          await fetchDevices(true);
        }

        if (successCount > 0 && apiErrors.length === 0) {
          toast.success("CSV Import Completed", {
            description: `Successfully onboarded ${successCount} device${successCount > 1 ? "s" : ""} from ${file.name}.`,
          });
        } else if (successCount > 0) {
          toast.warning("CSV Import Partially Completed", {
            description: `Onboarded ${successCount} device(s); ${apiErrors.length} row(s) skipped (${apiErrors[0]}).`,
          });
        } else {
          toast.error("CSV Import Failed", {
            description: apiErrors[0] || "Unable to onboard devices from CSV.",
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to parse CSV file.";
        toast.error("CSV Import Failed", { description: msg });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className={`w-full space-y-6 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Network Devices &amp; CPE Inventory
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage, monitor, and configure all multi-OEM network devices
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={openImportModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#081220] hover:bg-slate-50 dark:hover:bg-[#0e1b2f] border border-slate-200/90 dark:border-[#14233a] shadow-2xs transition-all cursor-pointer active:scale-[0.98]"
          >
            <Upload className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Import CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#081220] hover:bg-slate-50 dark:hover:bg-[#0e1b2f] border border-slate-200/90 dark:border-[#14233a] shadow-2xs transition-all cursor-pointer active:scale-[0.98]"
          >
            <Download className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={openAddDeviceModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/20 transition-all cursor-pointer active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 stroke-3" />
            <span>Add Device</span>
          </button>
        </div>
      </div>

      {error && !isLoading && summaryDevices.length === 0 ? (
        <div className="bg-white dark:bg-[#081220] rounded-2xl border border-rose-200/80 dark:border-rose-900/50 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Something went wrong
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {error}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              invalidateApiCache("/api/v1/devices");
              void fetchDevices(true);
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
      <OverviewCards
        showHeader={false}
        enableCountUp={false}
        total={metrics.total}
        online={metrics.online}
        offline={metrics.offline}
        alerts={metrics.warning}
        activeCard={
          statusFilter === "online"
            ? "online"
            : statusFilter === "offline"
            ? "offline"
            : undefined
        }
        onCardClick={(cardId) => {
          if (cardId === "online-devices") {
            setStatusFilter((prev) => (prev === "online" ? "all" : "online"));
          } else if (cardId === "offline-devices") {
            setStatusFilter((prev) => (prev === "offline" ? "all" : "offline"));
          } else if (cardId === "total-devices") {
            setStatusFilter("all");
          }
        }}
      />
      )}

      <div className="bg-white dark:bg-[#081220] rounded-2xl border border-slate-200/80 dark:border-[#14233a] shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#14233a] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-[#081220]">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by device name, IP, serial, site..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#050b14] border border-slate-200 dark:border-[#162740] rounded-xl pl-10 pr-3.5 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-50 dark:bg-[#050b14] border border-slate-200 dark:border-[#162740] rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="online">Online</option>
              <option value="warning">Warning</option>
              <option value="offline">Offline</option>
              <option value="maintenance">Maintenance</option>
            </select>

            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="bg-slate-50 dark:bg-[#050b14] border border-slate-200 dark:border-[#162740] rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="all">All Vendors</option>
              <option value="cisco">Cisco</option>
              <option value="juniper">Juniper</option>
              <option value="arista">Arista</option>
              <option value="fortinet">Fortinet</option>
              <option value="mikrotik">MikroTik</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-slate-50 dark:bg-[#050b14] border border-slate-200 dark:border-[#162740] rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="all">All Types</option>
              <option value="core router">Core Router</option>
              <option value="edge router">Edge Router</option>
              <option value="l3 switch">L3 Switch</option>
              <option value="firewall">Firewall</option>
              <option value="cpe gateway">CPE Gateway</option>
              <option value="access switch">Access Switch</option>
            </select>

            <div className="border border-slate-200 dark:border-[#162740] rounded-xl flex items-center p-0.5 bg-slate-50 dark:bg-[#050b14]">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white dark:bg-[#0e1b2f] text-blue-600 dark:text-blue-400 shadow-2xs font-bold"
                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                }`}
                title="Table view"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-white dark:bg-[#0e1b2f] text-blue-600 dark:text-blue-400 shadow-2xs font-bold"
                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                }`}
                title="Grid cards view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {viewMode === "table" ? (
          <DeviceTableView
            filteredDevices={filteredDevices}
            totalDevicesCount={devices.length}
            isLoading={isLoading}
            error={error}
            onRetry={() => {
              invalidateApiCache("/api/v1/devices");
              void fetchDevices(true);
            }}
            testingPingId={testingPingId}
            deletingId={deletingId}
            onPingTest={handlePingTest}
            onDeleteDevice={(device) => setDeviceToDelete(device)}
            onSelectDevice={(device) => setSelectedDeviceId(device.id)}
          />
        ) : (
          <DeviceGridView
            filteredDevices={filteredDevices}
            isLoading={isLoading}
            error={error}
            onRetry={() => {
              invalidateApiCache("/api/v1/devices");
              void fetchDevices(true);
            }}
            testingPingId={testingPingId}
            deletingId={deletingId}
            onPingTest={handlePingTest}
            onDeleteDevice={(device) => setDeviceToDelete(device)}
            onSelectDevice={(device) => setSelectedDeviceId(device.id)}
          />
        )}
      </div>

      <AddDeviceModal
        mounted={mounted}
        isRendered={isAddModalRendered}
        isVisible={isAddModalVisible}
        onClose={closeAddModal}
        onSave={handleSaveAndProvision}
      />

      <ImportCsvModal
        mounted={mounted}
        isRendered={isImportModalRendered}
        isVisible={isImportModalVisible}
        onClose={closeImportModal}
        onFileUpload={handleFileUpload}
        onDownloadTemplate={handleExportCSV}
      />

      <DeviceDetailModal
        deviceId={selectedDeviceId}
        onClose={() => setSelectedDeviceId(null)}
        onUpdated={handleDeviceUpdated}
      />

      <DeleteDeviceConfirmModal
        device={deviceToDelete}
        isDeleting={Boolean(deviceToDelete && deletingId === deviceToDelete.id)}
        onClose={() => {
          if (!deletingId) setDeviceToDelete(null);
        }}
        onConfirm={() => {
          if (deviceToDelete) {
            return handleDeleteDevice(deviceToDelete.id, deviceToDelete.name);
          }
        }}
      />
    </div>
  );
};

export default DeviceOnboardingView;
