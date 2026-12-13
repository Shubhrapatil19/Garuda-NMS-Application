"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Search,
  ChevronDown,
  X,
  Loader2,
  AlertOctagon,
  RotateCw,
  Network,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import SiteInsightCard from "@/components/SiteInsightCard";
import SiteTopologyDetailView from "@/components/SiteTopologyDetailView";
import CreateSiteModal from "@/components/CreateSiteModal";
import { CarrierSite } from "@/data/sitesData";
import { siteService, SiteSummaryCounts } from "@/services/siteService";
import { invalidateApiCache } from "@/services/apiClient";
import { sanitizeApiError } from "@/utils/errorHandler";

function mergeUnderlaysIntoSite(
  site: CarrierSite,
  u: Awaited<ReturnType<typeof siteService.getSiteUnderlays>>
): CarrierSite {
  const count = u.circuits.length;
  const effectiveCount = count || site.underlayCount;
  return {
    ...site,
    circuits: u.circuits,
    underlays: u.underlays,
    latency: u.latency ?? site.latency,
    packetLoss: u.packetLoss ?? site.packetLoss,
    underlayCount: effectiveCount,
    underlaysCount: effectiveCount,
    devicesAndUnderlaysText: `${site.deviceCpeCount} Device(s) • ${effectiveCount} Underlay`,
    correlationLogic:
      count > 0
        ? `Site health is derived automatically from child underlays (${u.onlineUnderlays}/${count} underlays online).`
        : site.correlationLogic,
  };
}

export default function SitesInsightsView() {
  const [sites, setSites] = useState<CarrierSite[]>([]);
  const [availableStates, setAvailableStates] = useState<string[]>([]);
  const [summaryCounts, setSummaryCounts] = useState<SiteSummaryCounts | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedState, setSelectedState] = useState<string>("All States");
  const [selectedStatus, setSelectedStatus] = useState<string>("All Statuses");
  const [selectedSite, setSelectedSite] = useState<CarrierSite | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [isRefreshingUnderlays, setIsRefreshingUnderlays] = useState<boolean>(false);
  const [isCreateSiteOpen, setIsCreateSiteOpen] = useState<boolean>(false);

  const loadFullSiteAndUnderlays = useCallback(
    async (siteId: string, fallbackSite?: CarrierSite | null): Promise<CarrierSite | null> => {
      const [detailRes, underlaysRes] = await Promise.allSettled([
        siteService.getSiteById(siteId),
        siteService.getSiteUnderlays(siteId),
      ]);

      const baseSite =
        detailRes.status === "fulfilled" ? detailRes.value : fallbackSite ?? null;
      if (!baseSite) return null;

      if (underlaysRes.status === "fulfilled") {
        return mergeUnderlaysIntoSite(baseSite, underlaysRes.value);
      }

      return baseSite;
    },
    []
  );

  const fetchSites = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await siteService.getAllSites({
        search: searchQuery,
        state: selectedState,
        status: selectedStatus,
      });
      setSites(data);
    } catch (err: unknown) {
      const msg = sanitizeApiError(
        err,
        "Unable to load carrier sites from the server."
      );
      setError(msg);
      setSites([]); // Zero dummy data on error
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, selectedState, selectedStatus]);

  const fetchStates = useCallback(async () => {
    try {
      const states = await siteService.getDistinctStates();
      setAvailableStates(states);
    } catch {
      // Derive states dynamically from loaded sites if states endpoint fails
    }
  }, []);

  const fetchSummaryCounts = useCallback(async () => {
    setSummaryError(null);
    try {
      const counts = await siteService.getSummaryCounts();
      setSummaryCounts(counts);
    } catch (err: unknown) {
      const msg = sanitizeApiError(err, "Something went wrong");
      setSummaryCounts(null);
      setSummaryError(msg);
    }
  }, []);

  // Debounced fetch when search or filter dropdowns change
  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSites();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchSites]);

  // Initial distinct states & summary counts fetch
  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStates();
      void fetchSummaryCounts();
    }, 0);

    const onGlobalSync = () => {
      void Promise.allSettled([fetchSites(), fetchStates(), fetchSummaryCounts()]);
    };
    window.addEventListener("garuda-api-sync", onGlobalSync);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("garuda-api-sync", onGlobalSync);
    };
  }, [fetchSites, fetchStates, fetchSummaryCounts]);

  // Sync selected site with URL search params (?site=<id>) and load full nested details via GET /api/v1/sites/{id}
  useEffect(() => {
    if (typeof window === "undefined") return;

    const loadSiteDetailByParam = async (siteParam: string) => {
      setIsLoadingDetail(true);
      setDetailError(null);
      try {
        const match = sites.find(
          (s) =>
            s.id === siteParam ||
            s.name.toLowerCase() === siteParam.toLowerCase()
        );
        const full = await loadFullSiteAndUnderlays(siteParam, match || null);
        if (!full) {
          setDetailError("Something went wrong while loading site topology details.");
          setSelectedSite(null);
        } else {
          setSelectedSite(full);
        }
      } finally {
        setIsLoadingDetail(false);
      }
    };

    const handleParamChange = () => {
      const params = new URLSearchParams(window.location.search);
      const siteParam = params.get("site");
      if (!siteParam) {
        setSelectedSite(null);
        return;
      }
      void loadSiteDetailByParam(siteParam);
    };

    const timer = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const siteParam = params.get("site");
      if (siteParam) {
        void loadSiteDetailByParam(siteParam);
      }
    }, 0);

    window.addEventListener("popstate", handleParamChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popstate", handleParamChange);
    };
  }, [sites, loadFullSiteAndUnderlays]);

  const handleSelectSite = async (site: CarrierSite) => {
    setDetailError(null);
    setSelectedSite(site);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("site", site.id);
      window.history.pushState({}, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    // Load full site profile & underlays/hops from /api/v1/sites/{id} and /api/v1/sites/{id}/underlays
    setIsLoadingDetail(true);
    try {
      const fullDetail = await loadFullSiteAndUnderlays(site.id, site);
      if (fullDetail) {
        setSelectedSite(fullDetail);
      }
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleRefreshSiteUnderlays = async () => {
    if (!selectedSite) return;
    setIsRefreshingUnderlays(true);
    try {
      invalidateApiCache(`/api/v1/sites/${encodeURIComponent(selectedSite.id)}/underlays`);
      const u = await siteService.getSiteUnderlays(selectedSite.id);
      setSelectedSite((prev) => (prev ? mergeUnderlaysIntoSite(prev, u) : prev));
    } catch (err: unknown) {
      const msg = sanitizeApiError(err, "Something went wrong while refreshing underlays.");
      toast.error("Something went wrong", { description: msg });
    } finally {
      setIsRefreshingUnderlays(false);
    }
  };

  const handleBackToList = () => {
    setSelectedSite(null);
    setDetailError(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("site");
      window.history.pushState({}, "", url.toString());
    }
  };

  const handleUnderlayHealthUpdated = async () => {
    if (!selectedSite) return;
    const [fullDetail] = await Promise.allSettled([
      loadFullSiteAndUnderlays(selectedSite.id, selectedSite),
      fetchSites(),
      fetchSummaryCounts(),
    ]);
    if (fullDetail.status === "fulfilled" && fullDetail.value) {
      setSelectedSite(fullDetail.value);
    }
  };

  // Combine distinct states endpoint with loaded site states
  const statesList = useMemo(() => {
    const merged = new Set<string>(availableStates);
    sites.forEach((s) => {
      if (s.state && s.state !== "Unknown") merged.add(s.state);
    });
    return ["All States", ...Array.from(merged).sort()];
  }, [availableStates, sites]);

  // Show dedicated error screen if direct URL site detail failed to load
  if (detailError && !selectedSite && !isLoadingDetail) {
    return (
      <div className="bg-white dark:bg-[#081220] rounded-2xl border border-rose-200/80 dark:border-rose-900/50 p-12 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <AlertOctagon className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Something went wrong
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          {detailError}
        </p>
        <div className="flex items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleBackToList}
            className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-[#14233a] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#0c1a2d] cursor-pointer"
          >
            Back to All Sites
          </button>
          <button
            type="button"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              const siteParam = params.get("site");
              if (siteParam) {
                invalidateApiCache(`/api/v1/sites/${encodeURIComponent(siteParam)}`);
                setIsLoadingDetail(true);
                void loadFullSiteAndUnderlays(siteParam, null)
                  .then((res) => {
                    if (res) {
                      setDetailError(null);
                      setSelectedSite(res);
                    }
                  })
                  .finally(() => setIsLoadingDetail(false));
              }
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 cursor-pointer inline-flex items-center gap-1.5"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  // If a site is clicked, show the Site Topology Drilldown View
  if (selectedSite) {
    return (
      <div className="relative">
        {isLoadingDetail && (
          <div className="mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/40 text-xs font-medium text-blue-700 dark:text-blue-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading dual underlay telemetry &amp; topology hops...</span>
          </div>
        )}
        <SiteTopologyDetailView
          site={selectedSite}
          onBack={handleBackToList}
          onRefreshUnderlays={handleRefreshSiteUnderlays}
          isRefreshingUnderlays={isRefreshingUnderlays}
          onUnderlayHealthUpdated={handleUnderlayHealthUpdated}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ─── Top Section Header ─── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Title & Subtitle */}
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 dark:text-white tracking-tight">
            Sites Insights
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Browse, search, and drill down into individual carrier network sites
          </p>
        </div>

        {/* Right Controls: Search & Dropdowns */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input with magnifying glass icon */}
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter site, service ID, router..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-xl bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear site search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-0.5 rounded-md cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* All States Dropdown */}
          <div className="relative">
            <select
              aria-label="Filter by state"
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              className="appearance-none pl-3.5 pr-8 py-2 text-xs sm:text-sm rounded-xl bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] text-slate-700 dark:text-slate-300 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
            >
              {statesList.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
          </div>

          {/* All Statuses Dropdown */}
          <div className="relative">
            <select
              aria-label="Filter by status"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="appearance-none pl-3.5 pr-8 py-2 text-xs sm:text-sm rounded-xl bg-white dark:bg-[#081220] border border-slate-200/90 dark:border-[#14233a] text-slate-700 dark:text-slate-300 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs cursor-pointer transition-all"
            >
              <option value="All Statuses">All Statuses</option>
              <option value="Online">Online</option>
              <option value="Warning">Warning</option>
              <option value="Offline">Offline</option>
            </select>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
          </div>

          {/* Create New Site Button (POST /api/v1/sites) */}
          <button
            type="button"
            onClick={() => setIsCreateSiteOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 active:bg-blue-700 shadow-md shadow-blue-500/25 active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Site</span>
          </button>
        </div>
      </div>

      {/* ─── Site Summary Count Badges (GET /api/v1/sites/summary-counts) ─── */}
      {summaryError ? (
        <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300">
          <AlertOctagon size={14} className="shrink-0" />
          <span>Something went wrong loading site summary counts</span>
          <button
            type="button"
            onClick={() => {
              invalidateApiCache("/api/v1/sites/summary-counts");
              void fetchSummaryCounts();
            }}
            className="font-semibold underline hover:no-underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-2.5">
        {[
          {
            label: "Total Sites",
            filterValue: "All Statuses",
            count: summaryCounts?.total ?? 0,
            dotClass: "bg-blue-500",
            activeClass:
              "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300",
          },
          {
            label: "Online",
            filterValue: "Online",
            count: summaryCounts?.online ?? 0,
            dotClass: "bg-emerald-500",
            activeClass:
              "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300",
          },
          {
            label: "Warning",
            filterValue: "Warning",
            count: summaryCounts?.warning ?? 0,
            dotClass: "bg-amber-500",
            activeClass:
              "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300",
          },
          {
            label: "Offline",
            filterValue: "Offline",
            count: summaryCounts?.offline ?? 0,
            dotClass: "bg-rose-500",
            activeClass:
              "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300",
          },
        ].map((pill) => {
          const isSelected = selectedStatus === pill.filterValue;
          return (
            <button
              key={pill.label}
              type="button"
              onClick={() => setSelectedStatus(pill.filterValue)}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                isSelected
                  ? `${pill.activeClass} shadow-2xs`
                  : "bg-white dark:bg-[#081220] border-slate-200/80 dark:border-[#14233a] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#0c1a2d]"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${pill.dotClass}`} />
              <span>{pill.label}</span>
              <span className="font-mono font-bold px-1.5 py-0.2 rounded-md bg-slate-100/80 dark:bg-[#0d1d33] text-slate-900 dark:text-white text-[11px]">
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>
      )}

      {/* ─── 3-Column Sites Grid (Backed by GET /api/v1/sites) ─── */}
      <div>
        {/* 1. Loading State */}
        {isLoading && (
          <div className="bg-white dark:bg-[#081220] rounded-2xl border border-slate-200/80 dark:border-[#14233a] p-14 text-center">
            <div className="flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
              <span className="text-sm font-medium">
                Fetching carrier network sites from server...
              </span>
            </div>
          </div>
        )}

        {/* 2. Error State (Zero Dummy Data) */}
        {!isLoading && error && (
          <div className="bg-white dark:bg-[#081220] rounded-2xl border border-slate-200/80 dark:border-[#14233a] p-14 text-center">
            <div className="flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400 px-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <AlertOctagon className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-white">
                Something went wrong
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                {error}
              </p>
              <button
                type="button"
                onClick={() => {
                  invalidateApiCache("/api/v1/sites");
                  void fetchSites();
                }}
                className="mt-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </button>
            </div>
          </div>
        )}

        {/* 3. Empty State (Zero Dummy Data) */}
        {!isLoading && !error && sites.length === 0 && (
          <div className="bg-white dark:bg-[#081220] rounded-2xl border border-slate-200/80 dark:border-[#14233a] p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Network size={22} />
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-white">
              No Sites Found
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              There are currently no carrier network sites returned by the server matching your filter criteria.
            </p>
            {(searchQuery ||
              selectedState !== "All States" ||
              selectedStatus !== "All Statuses") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedState("All States");
                  setSelectedStatus("All Statuses");
                }}
                className="mt-4 px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-400 transition-colors cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </div>
        )}

        {/* 4. Data Grid */}
        {!isLoading && !error && sites.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {sites.map((site, idx) => (
              <SiteInsightCard
                key={site.id}
                site={site}
                onInspectTopology={handleSelectSite}
                onClick={handleSelectSite}
                className="animate-fade-in"
                style={{
                  animationDelay: `${idx * 40}ms`,
                  animationFillMode: "both",
                } as React.CSSProperties}
              />
            ))}
          </div>
        )}
      </div>

      {/* ─── Create New Site Modal (POST /api/v1/sites) ─── */}
      <CreateSiteModal
        isOpen={isCreateSiteOpen}
        onClose={() => setIsCreateSiteOpen(false)}
        onCreated={async () => {
          await Promise.allSettled([
            fetchSites(),
            fetchStates(),
            fetchSummaryCounts(),
          ]);
        }}
      />
    </div>
  );
}
