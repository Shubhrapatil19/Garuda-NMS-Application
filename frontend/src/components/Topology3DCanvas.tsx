"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  RotateCcw,
  Box,
  Layers,
  ZoomIn,
  ZoomOut,
  Activity,
  Cpu,
  Server,
  Maximize2,
  Minimize2,
  Wifi,
  ChevronRight,
  Router,
  Network,
} from "lucide-react";
import { CarrierSite } from "@/data/sitesData";
import AccessPointsModal, {
  AccessPointsModalRouter,
  DownstreamAccessPoint,
} from "./AccessPointsModal";

interface Topology3DCanvasProps {
  site: CarrierSite;
}

// 3D Vector Math Types
interface Point3D {
  x: number;
  y: number;
  z: number;
}

interface Point2D {
  x: number;
  y: number;
  z_view: number;
  scale: number;
}

interface NodeHitbox {
  id: string;
  parentUnderlayId?: string;
  title: string;
  role: string;
  model?: string;
  ip: string;
  status: string;
  interface?: string;
  bandwidth?: string;
  latency?: string;
  screenX: number;
  screenY: number;
  radius: number;
}

interface QuadFace {
  pts: Point2D[];
  color: string;
  stroke: string;
  strokeWidth: number;
  avgZ: number;
  isFront?: boolean;
  chassisId: string;
  isHovered: boolean;
  frontCenter?: Point2D;
  ledPos?: Point2D;
  ledColor?: string;
  ports?: Point2D[];
}

interface LeafNode3D {
  id: string;
  parentUnderlayId: string;
  parentX: number;
  x: number;
  y: number;
  z: number;
  label: string;
  apCount: number;
  showLabel?: boolean;
  role: string;
  ip: string;
  rtt: string;
  status: "online" | "warning" | "offline";
}

function getStatusHex(status: string): string {
  const s = status.toLowerCase();
  if (s === "offline" || s === "down") return "#ef4444";
  if (s === "warning" || s === "degraded") return "#f59e0b";
  return "#10b981";
}

function normalizeHopStatus(status: string): "online" | "warning" | "offline" {
  const s = status.toLowerCase();
  if (s === "offline" || s === "down") return "offline";
  if (s === "warning" || s === "degraded") return "warning";
  return "online";
}

export const Topology3DCanvas: React.FC<Topology3DCanvasProps> = ({ site }) => {
  const [is2DFallback, setIs2DFallback] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenRoot, setFullscreenRoot] = useState<HTMLElement | null>(null);
  const [selectedApRouterId, setSelectedApRouterId] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<NodeHitbox | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{
    x: number;
    y: number;
    containerWidth: number;
  } | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Default camera angles
  const rotYRef = useRef(-16);
  const rotXRef = useRef(22);
  const zoomRef = useRef(1.05);
  const velXRef = useRef(0);
  const velYRef = useRef(0);
  const isDraggingRef = useRef(false);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const animFrameRef = useRef<number | null>(null);
  const pulseOffsetRef = useRef(0);
  const nodeHitboxesRef = useRef<NodeHitbox[]>([]);
  const hoveredNodeIdRef = useRef<string | null>(null);

  const statusColor = getStatusHex(site.status);

  const handleReset = () => {
    rotYRef.current = -16;
    rotXRef.current = 22;
    zoomRef.current = 1.05;
    velXRef.current = 0;
    velYRef.current = 0;
    hoveredNodeIdRef.current = null;
    setHoveredNode(null);
  };

  const handleZoom = (delta: number) => {
    zoomRef.current = Math.max(0.7, Math.min(2.4, zoomRef.current + delta));
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (typeof document === "undefined") return;
      const activeEl = document.fullscreenElement;
      if (!activeEl) {
        setIsFullscreen(false);
        setFullscreenRoot(null);
      } else if (cardRef.current && activeEl === cardRef.current) {
        setIsFullscreen(true);
        setFullscreenRoot(cardRef.current);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        isFullscreen &&
        !selectedApRouterId &&
        !document.fullscreenElement
      ) {
        setIsFullscreen(false);
        setFullscreenRoot(null);
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullscreen, selectedApRouterId]);

  const handleToggleFullscreen = async () => {
    const cardEl = cardRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (cardEl && typeof cardEl.requestFullscreen === "function") {
        try {
          await cardEl.requestFullscreen();
        } catch {
          // Keep full-viewport fixed overlay fallback active if browser blocks native fullscreen
        }
      }
    } else {
      setIsFullscreen(false);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore exitFullscreen error
        }
      }
    }
  };

  // Build 100% API-driven 3D chassis list (Primary Router + Site Aggregator + Underlay Links)
  const { chassisList, underlayEntries, leafNodes, allDownstreamNodes } = useMemo(() => {
    const circuits = site.circuits || [];
    const onlineCircuitCount = circuits.filter((c) => c.status === "online").length;
    const totalUnderlays = circuits.length || site.underlayCount || 0;

    const baseChassis = [
      {
        id: "router-01",
        name: site.primaryRouter,
        role: "Primary CPE Router",
        hardware: site.hardwareModel,
        ip: circuits[0]?.ipAddress || site.devices?.[0]?.ip || "—",
        bandwidth: site.packetLoss
          ? `Avg Loss: ${site.packetLoss}`
          : `${totalUnderlays} Underlay(s)`,
        latency: site.latency,
        interface: undefined as string | undefined,
        pos: { x: 0, y: 95, z: 0 },
        size: { w: 135, h: 28, d: 68 },
        status: site.status,
      },
      {
        id: "site-aggregator",
        name: site.name,
        role: "Site Underlay Fabric",
        hardware: `${totalUnderlays} Configured Underlay(s)`,
        ip: site.serviceId,
        bandwidth: `${onlineCircuitCount}/${totalUnderlays} Underlay(s) Online`,
        latency: site.latency,
        interface: undefined as string | undefined,
        pos: { x: 0, y: 22, z: 0 },
        size: { w: 155, h: 32, d: 74 },
        status: site.status,
      },
    ];

    const uEntries = circuits.map((c, idx) => {
      const count = circuits.length;
      const posX =
        count === 1
          ? 0
          : count === 2
          ? idx === 0
            ? -125
            : 125
          : Math.round(-150 + (idx * 300) / (count - 1));

      return {
        id: c.id || `underlay-${idx}`,
        name: c.name,
        role: c.type,
        hardware:
          c.jitterMs !== undefined || c.lossPercent !== undefined
            ? `Jitter: ${c.jitterMs ?? 0} ms · Loss: ${c.lossPercent ?? 0}%`
            : undefined,
        ip: c.ipAddress,
        bandwidth: c.connectedNodes,
        latency: c.latencyMs !== undefined ? `${c.latencyMs} ms` : undefined,
        interface: c.interface,
        pos: { x: posX, y: -52, z: 15 },
        size: { w: 112, h: 26, d: 62 },
        status: c.status,
        nodes: c.nodes || [],
      };
    });

    // Build downstream Access Points & Nodes list from 100% API underlay nodes
    // and place one clickable small round 3D Access-Points node below each underlay router
    const leaves: LeafNode3D[] = [];
    const downstreamList: DownstreamAccessPoint[] = [];

    uEntries.forEach((u) => {
      const hops = u.nodes;

      hops.forEach((hop, hIdx) => {
        downstreamList.push({
          id: hop.id || `${u.id}-hop-${hop.hopOrder}-${hIdx}`,
          name: hop.nodeName,
          ipAddress: hop.ipAddress || "—",
          rttMs: hop.rttMs,
          status: normalizeHopStatus(hop.status),
          hopOrder: hop.hopOrder,
          nodeType: hop.nodeType || "Access Point",
          parentUnderlayId: u.id,
          parentUnderlayName: u.name,
        });
      });

      const onlineCount = hops.filter(
        (h) => normalizeHopStatus(h.status) === "online"
      ).length;
      const hasOffline = hops.some(
        (h) => normalizeHopStatus(h.status) === "offline"
      );
      const hasWarning = hops.some(
        (h) => normalizeHopStatus(h.status) === "warning"
      );
      const hubStatus: "online" | "warning" | "offline" =
        hops.length === 0
          ? u.status
          : hasOffline
          ? "offline"
          : hasWarning
          ? "warning"
          : "online";

      const leafOffsets = [-38, 0, 38];
      const leafZOffsets = [28, 22, 28];

      leafOffsets.forEach((offsetX, slotIdx) => {
        const mappedHop = hops[slotIdx];
        const slotStatus: "online" | "warning" | "offline" = mappedHop
          ? normalizeHopStatus(mappedHop.status)
          : hubStatus;

        leaves.push({
          id: `ap-hub-${u.id}-${slotIdx}`,
          parentUnderlayId: u.id,
          parentX: u.pos.x,
          x: Math.round(u.pos.x + offsetX),
          y: -116,
          z: leafZOffsets[slotIdx],
          label: mappedHop
            ? mappedHop.nodeName
            : `${u.name} · Access Points`,
          apCount: hops.length,
          showLabel: slotIdx === 1,
          role: mappedHop
            ? `${u.name} · ${mappedHop.nodeType || `Hop #${mappedHop.hopOrder}`}`
            : hops.length === 0
            ? "0 Access Points reported"
            : `${onlineCount}/${hops.length} Access Points Online`,
          ip: mappedHop ? mappedHop.ipAddress || u.ip : u.ip,
          rtt: mappedHop?.rttMs !== undefined
            ? `${mappedHop.rttMs} ms · Click for all (${hops.length})`
            : hops.length === 0
            ? "Click to inspect Access Points"
            : `${hops.length} AP${hops.length === 1 ? "" : "s"} · Click to view list`,
          status: slotStatus,
        });
      });
    });

    (site.devices || []).forEach((dev, idx) => {
      if (!dev.hostname || dev.hostname === site.primaryRouter) return;
      downstreamList.push({
        id: `site-dev-${dev.hostname}-${idx}`,
        name: dev.hostname,
        ipAddress: dev.ip || "—",
        status: normalizeHopStatus(dev.status),
        hopOrder: idx + 1,
        nodeType: dev.role || dev.model || "Access Point",
        parentUnderlayId: "primary-router",
        parentUnderlayName: site.primaryRouter,
      });
    });

    return {
      chassisList: [...baseChassis, ...uEntries],
      underlayEntries: uEntries,
      leafNodes: leaves,
      allDownstreamNodes: downstreamList,
    };
  }, [site]);

  const routerApColumns = useMemo<AccessPointsModalRouter[]>(() => {
    const circuits = site.circuits || [];
    return circuits.map((c, idx) => {
      const id = c.id || `underlay-${idx}`;
      return {
        id,
        name: c.name,
        type: c.type,
        ipAddress: c.ipAddress,
        interface: c.interface,
        status: c.status,
        latencyMs: c.latencyMs,
        jitterMs: c.jitterMs,
        lossPercent: c.lossPercent,
        accessPoints: allDownstreamNodes.filter(
          (ap) => ap.parentUnderlayId === id
        ),
      };
    });
  }, [site.circuits, allDownstreamNodes]);

  const selectedModalRouter = useMemo(
    () =>
      routerApColumns.find((r) => r.id === selectedApRouterId) || null,
    [routerApColumns, selectedApRouterId]
  );

  // 3D Projection Matrix Transformation
  const project3D = useCallback(
    (
      p: Point3D,
      width: number,
      height: number,
      yaw: number,
      pitch: number,
      zoom: number
    ): Point2D => {
      const radY = (yaw * Math.PI) / 180;
      const radX = (pitch * Math.PI) / 180;

      const cosY = Math.cos(radY);
      const sinY = Math.sin(radY);
      const cosX = Math.cos(radX);
      const sinX = Math.sin(radX);

      const rx = p.x * cosY + p.z * sinY;
      const ry = p.y;
      const rz = -p.x * sinY + p.z * cosY;

      const vx = rx;
      const vy = ry * cosX - rz * sinX;
      const vz = ry * sinX + rz * cosX;

      const cameraDistance = 560;
      const responsiveMultiplier = Math.max(1, Math.min(1.65, height / 420));
      const fov = 420 * responsiveMultiplier;
      const scale = (fov / (cameraDistance - vz)) * zoom;

      return {
        x: width / 2 + vx * scale,
        y: height / 2 - vy * scale,
        z_view: vz,
        scale,
      };
    },
    []
  );

  // Normal vector transformed into view space
  const getNormalZ = useCallback(
    (nx: number, ny: number, nz: number, yaw: number, pitch: number): number => {
      const radY = (yaw * Math.PI) / 180;
      const radX = (pitch * Math.PI) / 180;

      const cosY = Math.cos(radY);
      const sinY = Math.sin(radY);
      const cosX = Math.cos(radX);
      const sinX = Math.sin(radX);

      const n_ry = ny;
      const n_rz = -nx * sinY + nz * cosY;

      return n_ry * sinX + n_rz * cosX;
    },
    []
  );

  // Render Loop
  useEffect(() => {
    if (is2DFallback) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let isRunning = true;

    const render = () => {
      if (!isRunning) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = rect.width;
      const height = rect.height;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Inertia & Friction
      if (!isDraggingRef.current) {
        rotYRef.current += velXRef.current;
        rotXRef.current += velYRef.current;
        velXRef.current *= 0.92;
        velYRef.current *= 0.92;
        rotXRef.current = Math.max(8, Math.min(48, rotXRef.current));
      }

      pulseOffsetRef.current = (pulseOffsetRef.current + 0.012) % 1;

      const yaw = rotYRef.current;
      const pitch = rotXRef.current;
      const zoom = zoomRef.current;

      const project = (p: Point3D) => project3D(p, width, height, yaw, pitch, zoom);

      // ─── 1. RENDER PERSPECTIVE FLOOR GRID (Floor at y = -120) ───
      const floorY = -120;
      const gridSize = 260;
      const gridSteps = 10;
      ctx.strokeStyle = "rgba(203, 213, 225, 0.45)";
      ctx.lineWidth = 1;

      for (let i = -gridSteps; i <= gridSteps; i++) {
        const coord = (i / gridSteps) * gridSize;

        const p1 = project({ x: -gridSize, y: floorY, z: coord });
        const p2 = project({ x: gridSize, y: floorY, z: coord });
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        const p3 = project({ x: coord, y: floorY, z: -gridSize });
        const p4 = project({ x: coord, y: floorY, z: gridSize });
        ctx.beginPath();
        ctx.moveTo(p3.x, p3.y);
        ctx.lineTo(p4.x, p4.y);
        ctx.stroke();
      }

      const currentHitboxes: NodeHitbox[] = [];

      // ─── 2. CONTACT GROUND SHADOWS BENEATH CHASSIS ───
      chassisList.forEach((chassis) => {
        const { pos, size } = chassis;
        const hw = (size.w / 2) * 1.05;
        const hd = (size.d / 2) * 1.05;

        const s1 = project({ x: pos.x - hw, y: floorY, z: pos.z - hd });
        const s2 = project({ x: pos.x + hw, y: floorY, z: pos.z - hd });
        const s3 = project({ x: pos.x + hw, y: floorY, z: pos.z + hd });
        const s4 = project({ x: pos.x - hw, y: floorY, z: pos.z + hd });

        ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.lineTo(s3.x, s3.y);
        ctx.lineTo(s4.x, s4.y);
        ctx.closePath();
        ctx.fill();
      });

      // ─── 3. 3D CONNECTING CABLES WITH MOVING DATA PACKETS ───
      const draw3DCable = (
        pA: Point3D,
        pB: Point3D,
        color: string,
        pulse: boolean,
        pulseSpeed = 1
      ) => {
        const pt1 = project(pA);
        const pt2 = project(pB);

        const sA = project({ x: pA.x, y: floorY, z: pA.z });
        const sB = project({ x: pB.x, y: floorY, z: pB.z });
        ctx.strokeStyle = "rgba(15, 23, 42, 0.04)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pt1.x, pt1.y);
        ctx.lineTo(pt2.x, pt2.y);
        ctx.stroke();

        if (pulse) {
          const t = (pulseOffsetRef.current * pulseSpeed) % 1;
          const px = pt1.x + (pt2.x - pt1.x) * t;
          const py = pt1.y + (pt2.y - pt1.y) * t;

          ctx.fillStyle = "#ffffff";
          ctx.shadowColor = color;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      };

      // Primary Router (y=95 - 14) to Site Fabric (y=22 + 16)
      draw3DCable({ x: 0, y: 81, z: 0 }, { x: 0, y: 38, z: 0 }, "#2563eb", true, 1.2);

      // Site Fabric to each dynamic Underlay Link
      underlayEntries.forEach((u) => {
        const linkColor = getStatusHex(u.status);
        const anchorX = Math.max(-45, Math.min(45, Math.round(u.pos.x * 0.28)));
        draw3DCable(
          { x: anchorX, y: 6, z: 0 },
          { x: u.pos.x, y: u.pos.y + 13, z: u.pos.z },
          linkColor,
          u.status !== "offline",
          1
        );
      });

      // Drops from each Underlay Link to its real API Hop Nodes (when present)
      leafNodes.forEach((leaf) => {
        const leafColor = getStatusHex(leaf.status);
        draw3DCable(
          { x: leaf.parentX, y: -65, z: 15 },
          { x: leaf.x, y: leaf.y + 6, z: leaf.z },
          leafColor,
          false
        );
      });

      // ─── 4. BUILD 3D SOLID CHASSIS FACES ───
      const renderQueue: QuadFace[] = [];

      chassisList.forEach((chassis) => {
        const { pos, size } = chassis;
        const hw = size.w / 2;
        const hh = size.h / 2;
        const hd = size.d / 2;

        const center2D = project(pos);
        const isHovered = hoveredNodeIdRef.current === chassis.id;
        const chassisLedColor = getStatusHex(chassis.status);

        currentHitboxes.push({
          id: chassis.id,
          title: chassis.name,
          role: chassis.role,
          model: chassis.hardware,
          ip: chassis.ip,
          status: chassis.status,
          bandwidth: chassis.bandwidth,
          latency: chassis.latency,
          interface: chassis.interface,
          screenX: center2D.x,
          screenY: center2D.y,
          radius: (size.w / 2) * center2D.scale * 0.9,
        });

        const v = [
          { x: pos.x - hw, y: pos.y + hh, z: pos.z - hd },
          { x: pos.x + hw, y: pos.y + hh, z: pos.z - hd },
          { x: pos.x + hw, y: pos.y + hh, z: pos.z + hd },
          { x: pos.x - hw, y: pos.y + hh, z: pos.z + hd },
          { x: pos.x - hw, y: pos.y - hh, z: pos.z - hd },
          { x: pos.x + hw, y: pos.y - hh, z: pos.z - hd },
          { x: pos.x + hw, y: pos.y - hh, z: pos.z + hd },
          { x: pos.x - hw, y: pos.y - hh, z: pos.z + hd },
        ];

        const pv = v.map((pt) => project(pt));

        const faces = [
          {
            idx: [0, 3, 2, 1],
            norm: { x: 0, y: 1, z: 0 },
            color: isHovered ? "#3b537a" : "#222f42",
            stroke: isHovered ? "#38bdf8" : "#374a63",
          },
          {
            idx: [3, 7, 6, 2],
            norm: { x: 0, y: 0, z: 1 },
            color: isHovered ? "#16233b" : "#0d1527",
            stroke: isHovered ? "#38bdf8" : "#1a2538",
            isFront: true,
          },
          {
            idx: [2, 6, 5, 1],
            norm: { x: 1, y: 0, z: 0 },
            color: isHovered ? "#1e2c44" : "#141c2c",
            stroke: isHovered ? "#38bdf8" : "#243247",
          },
          {
            idx: [0, 4, 7, 3],
            norm: { x: -1, y: 0, z: 0 },
            color: isHovered ? "#1e2c44" : "#141c2c",
            stroke: isHovered ? "#38bdf8" : "#243247",
          },
          {
            idx: [1, 5, 4, 0],
            norm: { x: 0, y: 0, z: -1 },
            color: "#090f1d",
            stroke: "#131c2e",
          },
          {
            idx: [4, 5, 6, 7],
            norm: { x: 0, y: -1, z: 0 },
            color: "#060a14",
            stroke: "#0f172a",
          },
        ];

        faces.forEach((f) => {
          const nzView = getNormalZ(f.norm.x, f.norm.y, f.norm.z, yaw, pitch);
          if (nzView <= 0) return;

          const pts = f.idx.map((i) => pv[i]);
          const avgZ = pts.reduce((sum, pt) => sum + pt.z_view, 0) / 4;

          let frontCenter: Point2D | undefined;
          let ledPoint: Point2D | undefined;
          const ports: Point2D[] = [];

          if (f.isFront) {
            frontCenter = project({ x: pos.x, y: pos.y, z: pos.z + hd + 1 });
            ledPoint = project({ x: pos.x + hw * 0.65, y: pos.y, z: pos.z + hd + 1 });

            for (let pIdx = -3; pIdx <= 0; pIdx++) {
              const px = pos.x - hw * 0.48 + (pIdx + 3) * (hw * 0.22);
              ports.push(project({ x: px, y: pos.y, z: pos.z + hd + 1 }));
            }
          }

          renderQueue.push({
            pts,
            color: f.color,
            stroke: f.stroke,
            strokeWidth: isHovered ? 2 : 1,
            avgZ,
            isFront: f.isFront,
            chassisId: chassis.id,
            isHovered,
            frontCenter,
            ledPos: ledPoint,
            ledColor: chassisLedColor,
            ports,
          });
        });
      });

      // ─── 5. BUILD 3D SOLID CYLINDRICAL DISKS (API HOP NODES ONLY) ───
      leafNodes.forEach((leaf) => {
        const radius = 10;
        const heightCyl = 10;
        const segments = 12;

        const leafCenter = project({ x: leaf.x, y: leaf.y, z: leaf.z });
        const isHovered = hoveredNodeIdRef.current === leaf.id;

        const sideFill =
          leaf.status === "offline"
            ? isHovered
              ? "#dc2626"
              : "#b91c1c"
            : leaf.status === "warning"
            ? isHovered
              ? "#d97706"
              : "#b45309"
            : isHovered
            ? "#059669"
            : "#047857";
        const sideStroke =
          leaf.status === "offline"
            ? "#991b1b"
            : leaf.status === "warning"
            ? "#92400e"
            : "#065f46";
        const topFill =
          leaf.status === "offline"
            ? isHovered
              ? "#f87171"
              : "#ef4444"
            : leaf.status === "warning"
            ? isHovered
              ? "#fbbf24"
              : "#f59e0b"
            : isHovered
            ? "#34d399"
            : "#10b981";
        const topStroke =
          leaf.status === "offline"
            ? "#fca5a5"
            : leaf.status === "warning"
            ? "#fcd34d"
            : "#34d399";

        currentHitboxes.push({
          id: leaf.id,
          parentUnderlayId: leaf.parentUnderlayId,
          title: leaf.label,
          role: leaf.role,
          ip: leaf.ip,
          status: leaf.status,
          latency: leaf.rtt,
          interface: leaf.label,
          screenX: leafCenter.x,
          screenY: leafCenter.y,
          radius: 26,
        });

        const topY = leaf.y + heightCyl / 2;
        const botY = leaf.y - heightCyl / 2;
        const topCenter = project({ x: leaf.x, y: topY, z: leaf.z });

        for (let i = 0; i < segments; i++) {
          const a1 = (i / segments) * Math.PI * 2;
          const a2 = ((i + 1) / segments) * Math.PI * 2;

          const pTop1 = project({ x: leaf.x + Math.cos(a1) * radius, y: topY, z: leaf.z + Math.sin(a1) * radius });
          const pTop2 = project({ x: leaf.x + Math.cos(a2) * radius, y: topY, z: leaf.z + Math.sin(a2) * radius });
          const pBot2 = project({ x: leaf.x + Math.cos(a2) * radius, y: botY, z: leaf.z + Math.sin(a2) * radius });
          const pBot1 = project({ x: leaf.x + Math.cos(a1) * radius, y: botY, z: leaf.z + Math.sin(a1) * radius });

          const midA = (a1 + a2) / 2;
          const nzView = getNormalZ(Math.cos(midA), 0, Math.sin(midA), yaw, pitch);
          if (nzView > 0) {
            renderQueue.push({
              pts: [pTop1, pTop2, pBot2, pBot1],
              color: sideFill,
              stroke: isHovered ? "#38bdf8" : sideStroke,
              strokeWidth: isHovered ? 1.5 : 0.5,
              avgZ: (pTop1.z_view + pTop2.z_view) / 2,
              chassisId: leaf.id,
              isHovered,
            });
          }
        }

        const nzTop = getNormalZ(0, 1, 0, yaw, pitch);
        if (nzTop > 0) {
          const topCirclePts: Point2D[] = [];
          for (let i = 0; i < segments; i++) {
            const a = (i / segments) * Math.PI * 2;
            topCirclePts.push(
              project({
                x: leaf.x + Math.cos(a) * radius,
                y: topY,
                z: leaf.z + Math.sin(a) * radius,
              })
            );
          }

          renderQueue.push({
            pts: topCirclePts,
            color: topFill,
            stroke: isHovered ? "#38bdf8" : topStroke,
            strokeWidth: isHovered ? 2 : 1,
            avgZ: topCenter.z_view + 1,
            chassisId: leaf.id,
            isHovered,
          });
        }
      });

      nodeHitboxesRef.current = currentHitboxes;

      // ─── 6. DEPTH SORT AND RENDER ───
      renderQueue.sort((a, b) => a.avgZ - b.avgZ);

      renderQueue.forEach((poly) => {
        ctx.fillStyle = poly.color;
        ctx.beginPath();
        poly.pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.fill();

        if (poly.stroke) {
          ctx.strokeStyle = poly.stroke;
          ctx.lineWidth = poly.strokeWidth;
          if (poly.isHovered) {
            ctx.shadowColor = "#38bdf8";
            ctx.shadowBlur = 10;
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        if (poly.isFront) {
          if (poly.ports && poly.ports.length > 0) {
            poly.ports.forEach((ptPort) => {
              ctx.fillStyle = "#1e293b";
              ctx.fillRect(ptPort.x - 3, ptPort.y - 3, 6, 6);
              ctx.strokeStyle = "#334155";
              ctx.lineWidth = 0.8;
              ctx.strokeRect(ptPort.x - 3, ptPort.y - 3, 6, 6);

              ctx.fillStyle = poly.ledColor || "#10b981";
              ctx.fillRect(ptPort.x - 1, ptPort.y - 5.5, 2, 1.5);
            });
          }

          if (poly.ledPos && poly.ledColor) {
            const led = poly.ledPos;

            ctx.fillStyle = poly.ledColor;
            ctx.shadowColor = poly.ledColor;
            ctx.shadowBlur = 12;
            ctx.beginPath();
            ctx.arc(led.x, led.y, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;

            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(led.x, led.y, 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });

      // Draw crisp summary pill below the center small round 3D Access-Points node of each router
      leafNodes.forEach((leaf) => {
        if (!leaf.showLabel) return;
        const pillPos = project({ x: leaf.x, y: leaf.y - 12, z: leaf.z + 22 });
        const isHovered = leafNodes.some(
          (sibling) =>
            sibling.parentUnderlayId === leaf.parentUnderlayId &&
            hoveredNodeIdRef.current === sibling.id
        );
        const text = `${leaf.apCount} AP${leaf.apCount === 1 ? "" : "s"}`;
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        const textW = ctx.measureText(text).width;
        const boxW = textW + 14;
        const boxH = 18;
        const bx = pillPos.x - boxW / 2;
        const by = pillPos.y - boxH / 2 + 8;

        ctx.fillStyle = isHovered
          ? "rgba(37, 99, 235, 0.92)"
          : "rgba(15, 23, 42, 0.82)";
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 9);
        ctx.fill();

        ctx.strokeStyle = isHovered
          ? "#38bdf8"
          : "rgba(148, 163, 184, 0.4)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, pillPos.x, by + boxH / 2);
      });

      ctx.restore();
      animFrameRef.current = requestAnimationFrame(render);
    };

    animFrameRef.current = requestAnimationFrame(render);

    return () => {
      isRunning = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [is2DFallback, project3D, getNormalZ, chassisList, underlayEntries, leafNodes]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (is2DFallback) return;
    isDraggingRef.current = true;
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
    velXRef.current = 0;
    velYRef.current = 0;
    setHoveredNode(null);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (isDraggingRef.current) {
      const dx = e.clientX - lastMouseRef.current.x;
      const dy = e.clientY - lastMouseRef.current.y;
      lastMouseRef.current = { x: e.clientX, y: e.clientY };

      rotYRef.current += dx * 0.45;
      rotXRef.current = Math.max(8, Math.min(48, rotXRef.current - dy * 0.35));
      velXRef.current = dx * 0.25;
      velYRef.current = -dy * 0.2;
      setHoveredNode(null);
    } else {
      const hit = nodeHitboxesRef.current.find((h) => {
        const dist = Math.hypot(mx - h.screenX, my - h.screenY);
        return dist <= h.radius;
      });

      if (hit) {
        hoveredNodeIdRef.current = hit.id;
        setHoveredNode(hit);
        setTooltipPos({
          x: hit.screenX,
          y: hit.screenY,
          containerWidth: rect.width || 400,
        });
      } else {
        hoveredNodeIdRef.current = null;
        setHoveredNode(null);
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    isDraggingRef.current = false;
    if (is2DFallback) return;

    const downPos = mouseDownPosRef.current;
    mouseDownPosRef.current = null;
    if (!downPos) return;

    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (moved >= 6) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const hit = nodeHitboxesRef.current.find((h) => {
      const dist = Math.hypot(mx - h.screenX, my - h.screenY);
      return dist <= h.radius;
    });

    if (hit) {
      const targetRouterId =
        hit.parentUnderlayId ||
        (routerApColumns.some((r) => r.id === hit.id) ? hit.id : null);
      if (targetRouterId) {
        setSelectedApRouterId(targetRouterId);
      }
    }
  };

  const handleMouseLeave = () => {
    isDraggingRef.current = false;
    hoveredNodeIdRef.current = null;
    setHoveredNode(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (is2DFallback) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.06 : 0.06;
    handleZoom(delta);
  };

  return (
    <div
      ref={cardRef}
      className={`bg-white dark:bg-[#081220] flex flex-col justify-between overflow-hidden transition-all duration-200 ${
        isFullscreen
          ? "fixed inset-0 z-99999 w-screen h-screen rounded-none border-0 p-5 sm:p-7"
          : "relative flex-1 h-full rounded-2xl border border-slate-200/80 dark:border-[#14233a] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]"
      }`}
    >
      {/* ─── Top Control Header ─── */}
      <div className="flex items-center justify-between gap-2.5 border-b border-slate-100 dark:border-[#14233a] pb-4 shrink-0">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-white flex-1 min-w-0">
          <span className="font-bold whitespace-nowrap shrink-0">
            {is2DFallback ? "2D Network Topology" : "3D Network Topology"}
          </span>
          <span className="text-slate-300 dark:text-slate-700 shrink-0 hidden sm:inline">|</span>
          <span className="font-mono text-xs text-slate-400 dark:text-slate-500 font-normal truncate hidden sm:inline">
            Service: {site.serviceId}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!is2DFallback && (
            <div className="h-8 flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl px-1 border border-slate-200/80 dark:border-slate-700/60">
              <button
                type="button"
                onClick={() => handleZoom(0.1)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(-0.1)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut size={13} />
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                title="Reset rotation angle"
              >
                <RotateCcw size={13} />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setIs2DFallback(!is2DFallback);
              setHoveredNode(null);
            }}
            title={is2DFallback ? "Switch to 3D Network View" : "Switch to 2D Schematic View"}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl border border-slate-200/90 dark:border-[#1e324d] bg-slate-50/80 dark:bg-[#0c1a2d] hover:bg-slate-100 dark:hover:bg-[#12243e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all shadow-2xs active:scale-95 cursor-pointer whitespace-nowrap"
          >
            {is2DFallback ? (
              <>
                <Box size={13} className="text-blue-500 shrink-0" />
                <span>3D View</span>
              </>
            ) : (
              <>
                <Layers size={13} className="text-blue-500 shrink-0" />
                <span>2D View</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className={`group h-8 inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-all shadow-2xs active:scale-95 cursor-pointer shrink-0 ${
              isFullscreen
                ? "px-2.5 border-blue-300 dark:border-blue-500/50 bg-blue-50/90 dark:bg-blue-950/45 text-blue-700 dark:text-sky-300 hover:bg-blue-100/80 dark:hover:bg-blue-900/50"
                : "w-8 border-slate-200/90 dark:border-[#1e324d] bg-slate-50/80 dark:bg-[#0c1a2d] hover:bg-blue-50/80 dark:hover:bg-[#12243e] hover:border-blue-300/80 dark:hover:border-blue-500/40 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-sky-400"
            }`}
            title={isFullscreen ? "Exit full screen (Esc)" : "View topology in full screen"}
            aria-label={isFullscreen ? "Exit full screen" : "View topology in full screen"}
          >
            {isFullscreen ? (
              <>
                <Minimize2 size={13} className="text-blue-600 dark:text-sky-400 transition-transform duration-200 group-hover:scale-90" />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <Maximize2 size={13} className="text-slate-600 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-transform duration-200 group-hover:scale-110" />
            )}
          </button>
        </div>
      </div>

      {/* ─── Main 3D Canvas / 2D Fallback Area ─── */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onWheel={handleWheel}
        className={`relative w-full flex-1 flex items-center justify-center select-none overflow-hidden ${
          isFullscreen ? "min-h-0" : "min-h-90 sm:min-h-100"
        } ${
          !is2DFallback
            ? hoveredNode
              ? "cursor-pointer"
              : "cursor-grab active:cursor-grabbing"
            : ""
        }`}
      >
        {!is2DFallback ? (
          <>
            <canvas ref={canvasRef} className="w-full h-full block" />

            {/* ─── FLOATING HOVER INFO TOOLTIP ─── */}
            {hoveredNode && tooltipPos && (
              <div
                style={{
                  left: `${Math.min(
                    tooltipPos.containerWidth - 240,
                    Math.max(16, tooltipPos.x - 110)
                  )}px`,
                  top: `${
                    tooltipPos.y < 140 ? tooltipPos.y + 40 : tooltipPos.y - 150
                  }px`,
                }}
                className="absolute pointer-events-none z-30 w-56 sm:w-60 rounded-xl bg-slate-900/95 dark:bg-[#060c16]/95 backdrop-blur-md border border-slate-700/80 dark:border-blue-500/40 p-3.5 shadow-2xl animate-fade-in text-white text-xs select-none"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-2">
                  <div className="font-bold text-xs sm:text-sm text-slate-100 truncate">
                    {hoveredNode.title}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                      hoveredNode.status === "online"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : hoveredNode.status === "warning"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        hoveredNode.status === "online"
                          ? "bg-emerald-400"
                          : hoveredNode.status === "warning"
                          ? "bg-amber-400"
                          : "bg-rose-400"
                      }`}
                    />
                    {hoveredNode.status.toUpperCase()}
                  </span>
                </div>

                <div className="mt-2 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1">
                      <Activity size={12} className="text-blue-400" />
                      Role:
                    </span>
                    <span className="font-medium text-slate-200 truncate max-w-30">
                      {hoveredNode.role}
                    </span>
                  </div>

                  {hoveredNode.model && (
                    <div className="flex items-center justify-between text-slate-400">
                      <span className="flex items-center gap-1">
                        <Cpu size={12} className="text-purple-400" />
                        Info:
                      </span>
                      <span className="font-mono text-slate-200 truncate max-w-34">
                        {hoveredNode.model}
                      </span>
                    </div>
                  )}

                  {hoveredNode.ip && (
                    <div className="flex items-center justify-between text-slate-400">
                      <span className="flex items-center gap-1">
                        <Server size={12} className="text-cyan-400" />
                        Endpoint:
                      </span>
                      <span className="font-mono text-cyan-300 font-semibold">
                        {hoveredNode.ip}
                      </span>
                    </div>
                  )}

                  {hoveredNode.bandwidth && (
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Links / Hops:</span>
                      <span className="font-semibold text-slate-200">
                        {hoveredNode.bandwidth}
                      </span>
                    </div>
                  )}

                  {hoveredNode.latency && (
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Latency:</span>
                      <span className="font-mono text-emerald-400 font-semibold">
                        {hoveredNode.latency}
                      </span>
                    </div>
                  )}

                  {(hoveredNode.parentUnderlayId ||
                    routerApColumns.some((r) => r.id === hoveredNode.id)) && (
                    <div className="pt-1.5 mt-1 border-t border-slate-700/60 text-[10px] font-semibold text-sky-400 flex items-center justify-between">
                      <span>Click to view Access Points list</span>
                      <span>→</span>
                    </div>
                  )}
                </div>

                <div
                  className={`mt-2.5 h-0.5 rounded-full ${
                    hoveredNode.status === "online"
                      ? "bg-emerald-500"
                      : hoveredNode.status === "warning"
                      ? "bg-amber-500"
                      : "bg-rose-500"
                  }`}
                />
              </div>
            )}
          </>
        ) : (
          /* ─── 2D CARRIER NOC SCHEMATIC WITH PER-ROUTER ACCESS POINT BOXES ─── */
          <div className="absolute inset-0 flex flex-col items-center p-4 sm:p-6 overflow-y-auto bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] dark:bg-[radial-gradient(#142540_1px,transparent_1px)] bg-size-[18px_18px]">
            <div className="my-auto w-full max-w-3xl flex flex-col items-center">
              {/* Tier 1: Primary CPE Router Node */}
              <div className="w-full max-w-sm rounded-xl border border-slate-200/90 dark:border-[#1d3354] bg-white/95 dark:bg-[#0b1729]/95 backdrop-blur-xs p-3.5 shadow-sm flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-[#122645] border border-slate-700/70 flex items-center justify-center text-sky-400 shrink-0 shadow-xs">
                    <Router size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Primary CPE Router
                    </div>
                    <div className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                      Router: {site.primaryRouter}
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border shrink-0 ${
                    site.status === "online"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/50"
                      : site.status === "warning"
                      ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/50"
                      : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/50"
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: statusColor }}
                  />
                  {site.status}
                </span>
              </div>

              {/* Tier 1 → Tier 2 Vertical Link */}
              <div className="relative flex flex-col items-center h-7 justify-center shrink-0">
                <div className="w-0.5 h-full bg-blue-500/70 dark:bg-blue-400/60" />
                <span className="absolute w-2 h-2 rounded-full bg-blue-500 ring-2 ring-white dark:ring-[#081220] animate-pulse" />
              </div>

              {/* Tier 2: Site Aggregation Fabric Node */}
              <div className="w-full max-w-md rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-linear-to-b from-blue-50/70 to-white dark:from-[#0e1f38] dark:to-[#0a1628] p-3.5 shadow-sm flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-blue-500/25">
                    <Network size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                      Site Aggregation Fabric
                    </div>
                    <div className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                      {site.name} ({site.hardwareModel})
                    </div>
                  </div>
                </div>
                <span className="px-2 py-1 rounded-lg bg-white/90 dark:bg-[#071120] border border-blue-100 dark:border-[#1c3252] text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                  {routerApColumns.filter((r) => r.status === "online").length}/{routerApColumns.length} Up
                </span>
              </div>

              {/* Tier 2 → Tier 3 Tree Bus Branching Connectors */}
              {routerApColumns.length > 0 && (
                <div className="w-full flex flex-col items-center shrink-0">
                  <div
                    className="w-0.5 h-4"
                    style={{ backgroundColor: statusColor }}
                  />
                  {routerApColumns.length > 1 && (
                    <div
                      className={`hidden sm:block h-0.5 bg-slate-300 dark:bg-[#233a5c] ${
                        routerApColumns.length === 2 ? "w-1/2" : "w-2/3"
                      }`}
                    />
                  )}
                </div>
              )}

              {/* Router Columns: Each Router Box + Its Own Clickable Access Points Box Below */}
              {routerApColumns.length === 0 ? (
                <div className="text-xs text-slate-400 dark:text-slate-500 font-mono py-4">
                  No underlays or downstream routers returned for this site.
                </div>
              ) : (
                <div
                  className={`w-full grid grid-cols-1 gap-4 shrink-0 ${
                    routerApColumns.length === 1
                      ? "max-w-sm"
                      : routerApColumns.length === 2
                      ? "sm:grid-cols-2"
                      : "sm:grid-cols-2 lg:grid-cols-3"
                  }`}
                >
                  {routerApColumns.map((routerCol) => {
                    const dotHex = getStatusHex(routerCol.status);
                    const aps = routerCol.accessPoints;
                    const onlineCount = aps.filter((a) => a.status === "online").length;
                    const warningCount = aps.filter((a) => a.status === "warning").length;
                    const offlineCount = aps.filter((a) => a.status === "offline").length;

                    return (
                      <div key={routerCol.id} className="flex flex-col items-center">
                        {/* Vertical Drop Stem from Horizontal Distribution Bus */}
                        <div className="relative flex flex-col items-center h-4 justify-end">
                          <div
                            className="w-0.5 h-full"
                            style={{ backgroundColor: dotHex }}
                          />
                          <span
                            className="w-1.5 h-1.5 rounded-full -mb-0.5"
                            style={{ backgroundColor: dotHex }}
                          />
                        </div>

                        {/* Tier 3: Underlay Router Card */}
                        <div className="w-full rounded-xl border border-slate-200/90 dark:border-[#1e324d] bg-white/95 dark:bg-[#0c1a2d]/95 backdrop-blur-xs shadow-xs overflow-hidden">
                          <div
                            className="h-1 w-full"
                            style={{ backgroundColor: dotHex }}
                          />
                          <div className="p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-slate-100 dark:ring-[#081220]"
                                  style={{ backgroundColor: dotHex }}
                                />
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {routerCol.name}
                                </span>
                              </div>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#081220] border border-slate-200/80 dark:border-[#1b2f4b] text-slate-600 dark:text-slate-300 shrink-0">
                                {routerCol.type}
                              </span>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-100 dark:border-[#162742] text-[10px]">
                              <div>
                                <span className="text-slate-400 dark:text-slate-500 block">
                                  Interface
                                </span>
                                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                  {routerCol.interface}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-400 dark:text-slate-500 block">
                                  RTT / Loss
                                </span>
                                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                  {routerCol.latencyMs !== undefined
                                    ? `${routerCol.latencyMs} ms`
                                    : "—"}
                                  {routerCol.lossPercent !== undefined
                                    ? ` · ${routerCol.lossPercent}%`
                                    : ""}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-slate-400 dark:text-slate-500 block">
                                  WAN IP
                                </span>
                                <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400 truncate block">
                                  {routerCol.ipAddress}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Branch Connector from This Router to Its Access Points Box */}
                        <div className="relative flex flex-col items-center h-6 justify-center">
                          <div className="w-0.5 h-full bg-slate-300 dark:bg-[#233a5c]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 ring-2 ring-white dark:ring-[#081220]" />
                        </div>

                        {/* Tier 4: Clickable Access Points Box ("Dibba") for This Router */}
                        <button
                          type="button"
                          onClick={() => setSelectedApRouterId(routerCol.id)}
                          className="group w-full p-3.5 rounded-xl border border-slate-200/90 dark:border-[#1e324d] bg-white/95 dark:bg-[#071221]/95 hover:border-blue-400 dark:hover:border-blue-500/60 hover:bg-blue-50/40 dark:hover:bg-[#0b1b33] shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/40 flex items-center justify-center text-blue-600 dark:text-sky-400 shrink-0 group-hover:scale-105 transition-transform">
                                <Wifi size={15} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                  Access Points
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                  {aps.length === 0
                                    ? "0 APs connected"
                                    : `${aps.length} AP${aps.length === 1 ? "" : "s"} under ${routerCol.name}`}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700/60">
                                {aps.length}
                              </span>
                              <ChevronRight
                                size={14}
                                className="text-slate-400 group-hover:text-blue-600 dark:group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all"
                              />
                            </div>
                          </div>

                          {aps.length > 0 ? (
                            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-[#14233a] flex items-center justify-between gap-2 text-[10px] font-medium">
                              <div className="flex items-center gap-2.5">
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  {onlineCount} Online
                                </span>
                                {warningCount > 0 && (
                                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                    {warningCount} Warn
                                  </span>
                                )}
                                {offlineCount > 0 && (
                                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                    {offlineCount} Down
                                  </span>
                                )}
                              </div>
                              <span className="text-blue-600 dark:text-sky-400 font-semibold group-hover:underline">
                                View list
                              </span>
                            </div>
                          ) : (
                            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-[#14233a] flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
                              <span>API telemetry: 0 nodes</span>
                              <span className="text-blue-600 dark:text-sky-400 font-semibold group-hover:underline">
                                Inspect
                              </span>
                            </div>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom-left live API telemetry & Per-Router Access Points Launchers */}
        {!is2DFallback && (
          <div className="absolute left-3.5 bottom-2.5 right-3.5 sm:right-auto flex flex-wrap items-center gap-1.5 select-none">
            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-[#081220]/85 backdrop-blur-xs px-2.5 py-1.5 rounded-lg border border-slate-200/70 dark:border-[#14233a]/80 shadow-2xs pointer-events-none">
              <span>
                Underlays: {underlayEntries.length} · APs: {allDownstreamNodes.length}
              </span>
            </div>

            {routerApColumns.map((routerCol) => (
              <button
                key={routerCol.id}
                type="button"
                onClick={() => setSelectedApRouterId(routerCol.id)}
                title={`View Access Points under ${routerCol.name}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200/90 dark:border-[#1e324d] bg-white/90 dark:bg-[#0c1a2d]/90 hover:border-blue-400 dark:hover:border-blue-500/60 hover:bg-blue-50/90 dark:hover:bg-[#12243e] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-sky-400 backdrop-blur-xs shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                <Wifi size={12} className="text-blue-500 shrink-0" />
                <span className="truncate max-w-28">{routerCol.name}</span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {routerCol.accessPoints.length} AP
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Bottom-right helper text */}
        {!is2DFallback && (
          <div className="hidden md:block absolute right-3.5 bottom-2.5 text-[11px] text-slate-400 dark:text-slate-500 select-none pointer-events-none bg-white/75 dark:bg-[#081220]/75 backdrop-blur-xs px-2.5 py-1.5 rounded-lg border border-slate-200/60 dark:border-[#14233a]/60">
            Click router or AP chip for Access Points · Drag to rotate
          </div>
        )}
      </div>

      {/* Per-Router Access Points Popup Modal */}
      <AccessPointsModal
        isOpen={Boolean(selectedModalRouter)}
        router={selectedModalRouter}
        onClose={() => setSelectedApRouterId(null)}
        portalContainer={fullscreenRoot}
      />
    </div>
  );
};

export default Topology3DCanvas;
