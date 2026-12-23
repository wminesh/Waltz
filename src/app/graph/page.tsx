"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/ThemeProvider";
import { ENTITY_TYPE_CONFIG } from "@/components/EntityBadge";
import { GraphNodePanel } from "@/components/GraphNodePanel";
import type {
  Entity,
  EntityType,
  GraphData,
  GraphEdge,
  GraphEdgeKind,
  GraphNode,
} from "@/lib/types";
import {
  GitBranch,
  Inbox,
  Maximize2,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

type ColorByMode = "type" | "status" | "horizon" | "staleness";
type SizeByMode = "degree" | "tasks";

const STATUS_COLORS: Record<string, string> = {
  blocked: "#ef4444",
  revisited: "#ef4444",
  in_progress: "#f59e0b",
  proposed: "#f59e0b",
  planned: "#6366f1",
  idea: "#8b5cf6",
  shipped: "#10b981",
  accepted: "#10b981",
  unprocessed: "#0ea5e9",
  processed: "#10b981",
  archived: "#71717a",
  superseded: "#71717a",
};

const HORIZON_COLORS: Record<string, string> = {
  now: "#f43f5e",
  next: "#6366f1",
  later: "#64748b",
  "": "#71717a",
};

function getStalenessColor(updatedAt: string): string {
  const ageDays = (Date.now() - new Date(updatedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (Number.isNaN(ageDays) || ageDays < 7) return "#10b981";
  if (ageDays < 30) return "#f59e0b";
  return "#71717a";
}

function getNodeColor(n: GraphNode, mode: ColorByMode): string {
  if (mode === "status") {
    return STATUS_COLORS[n.status] || "#71717a";
  }
  if (mode === "horizon") {
    return HORIZON_COLORS[n.horizon || ""] || "#71717a";
  }
  if (mode === "staleness") {
    return getStalenessColor(n.updated_at);
  }
  return (ENTITY_TYPE_CONFIG[n.type] || ENTITY_TYPE_CONFIG.note).dotColor;
}

function getNodeRadius(n: GraphNode, mode: SizeByMode): number {
  if (mode === "tasks") {
    return Math.min(18, 7 + n.openTaskCount * 2.2);
  }
  return Math.min(15, 7 + n.degree * 1.4);
}

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface HoveredEdgeInfo {
  edge: GraphEdge;
  sourceTitle: string;
  targetTitle: string;
  x: number;
  y: number;
}

const EDGE_KIND_COLORS: Record<GraphEdgeKind, { light: string; dark: string; label: string }> = {
  decided: { light: "rgba(217, 119, 6, 0.9)", dark: "rgba(251, 191, 36, 0.9)", label: "decided" },
  shapes: { light: "rgba(5, 150, 105, 0.9)", dark: "rgba(52, 211, 153, 0.9)", label: "shapes" },
  attended: { light: "rgba(2, 132, 199, 0.9)", dark: "rgba(56, 189, 248, 0.9)", label: "attended" },
  informs: { light: "rgba(124, 58, 237, 0.9)", dark: "rgba(167, 139, 250, 0.9)", label: "informs" },
  relates: { light: "rgba(225, 29, 72, 0.85)", dark: "rgba(251, 113, 133, 0.85)", label: "relates" },
  mentions: { light: "rgba(79, 70, 229, 0.85)", dark: "rgba(129, 140, 248, 0.85)", label: "mentions" },
};

const ALL_TYPES: EntityType[] = [
  "project",
  "meeting",
  "decision",
  "stakeholder",
  "capture",
  "note",
];

export default function GraphPage() {
  const router = useRouter();
  const { refreshTick, theme, triggerRefresh } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);
  const [graph, setGraph] = useState<GraphData>({ nodes: [], edges: [] });
  const [activeTypes, setActiveTypes] = useState<EntityType[]>(ALL_TYPES);
  const [tagFilter, setTagFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [colorBy, setColorBy] = useState<ColorByMode>("type");
  const [sizeBy, setSizeBy] = useState<SizeByMode>("degree");
  const [orphansOnly, setOrphansOnly] = useState(false);
  const [focusMode, setFocusMode] = useState<"off" | "1hop" | "2hop">("off");
  const [allProjects, setAllProjects] = useState<Array<{ id: string; title: string }>>([]);
  const [triageBusy, setTriageBusy] = useState(false);
  const [selectedNode, setSelectedNode] = useState<SimNode | null>(null);
  const [hoveredEdgeInfo, setHoveredEdgeInfo] = useState<HoveredEdgeInfo | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredEdgeKeyRef = useRef<string | null>(null);
  const selectedNodeRef = useRef<SimNode | null>(null);
  const colorByRef = useRef<ColorByMode>(colorBy);
  const sizeByRef = useRef<SizeByMode>(sizeBy);
  const searchQueryRef = useRef(searchQuery);
  useEffect(() => {
    selectedNodeRef.current = selectedNode;
  }, [selectedNode]);
  useEffect(() => {
    colorByRef.current = colorBy;
  }, [colorBy]);
  useEffect(() => {
    sizeByRef.current = sizeBy;
  }, [sizeBy]);
  useEffect(() => {
    searchQueryRef.current = searchQuery.trim().toLowerCase();
  }, [searchQuery]);

  const simNodesRef = useRef<SimNode[]>([]);
  const panRef = useRef({ x: 0, y: 0, scale: 1 });
  const dragRef = useRef<{
    dragging: boolean;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({ dragging: false, lastX: 0, lastY: 0, moved: false });

  const load = useCallback(async () => {
    if (activeTypes.length === 0) {
      setGraph({ nodes: [], edges: [] });
      setSelectedNode(null);
      return;
    }

    const params = new URLSearchParams();
    if (activeTypes.length < ALL_TYPES.length) {
      params.set("types", activeTypes.join(","));
    }
    if (tagFilter) params.set("tag", tagFilter);

    const [gRes, mRes, pRes] = await Promise.all([
      fetch(`/api/graph?${params.toString()}`),
      fetch("/api/meta"),
      fetch("/api/entities?type=project"),
    ]);

    if (gRes.ok) {
      const data: GraphData = await gRes.json();
      setGraph(data);
      setSelectedNode((prev) =>
        prev && data.nodes.some((n) => n.id === prev.id) ? prev : null
      );
    }
    if (mRes.ok) {
      const m = await mRes.json();
      setAvailableTags((m.tags || []).map((t: { tag: string }) => t.tag));
    }
    if (pRes.ok) {
      const p = await pRes.json();
      setAllProjects(
        ((p.entities || []) as Entity[]).map((e) => ({ id: e.id, title: e.title }))
      );
    }
  }, [activeTypes, tagFilter]);

  const orphanCount = useMemo(
    () => graph.nodes.filter((n) => n.degree === 0).length,
    [graph.nodes]
  );

  const displayGraph = useMemo<GraphData>(() => {
    let nodes = graph.nodes;
    let edges = graph.edges;

    if (orphansOnly) {
      nodes = nodes.filter((n) => n.degree === 0);
      const ids = new Set(nodes.map((n) => n.id));
      edges = edges.filter((e) => ids.has(e.source) && ids.has(e.target));
    }

    if (focusMode !== "off" && selectedNode) {
      const adj = new Map<string, Set<string>>();
      for (const e of edges) {
        if (!adj.has(e.source)) adj.set(e.source, new Set());
        if (!adj.has(e.target)) adj.set(e.target, new Set());
        adj.get(e.source)!.add(e.target);
        adj.get(e.target)!.add(e.source);
      }

      const keep = new Set<string>([selectedNode.id]);
      const hop1 = adj.get(selectedNode.id) || new Set<string>();
      for (const n1 of hop1) keep.add(n1);

      if (focusMode === "2hop") {
        for (const n1 of hop1) {
          const hop2 = adj.get(n1) || new Set<string>();
          for (const n2 of hop2) keep.add(n2);
        }
      }

      nodes = nodes.filter((n) => keep.has(n.id));
      edges = edges.filter((e) => keep.has(e.source) && keep.has(e.target));
    }

    return { nodes, edges };
  }, [graph, orphansOnly, focusMode, selectedNode]);

  const visibleNodeIds = useMemo(
    () => new Set(displayGraph.nodes.map((n) => n.id)),
    [displayGraph.nodes]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedNode(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSelectConnectedNode = useCallback((id: string) => {
    const target = simNodesRef.current.find((n) => n.id === id);
    if (!target) return;
    setSelectedNode(target);
    const canvas = canvasRef.current;
    if (canvas) {
      const w = canvas.clientWidth || 700;
      const h = canvas.clientHeight || 560;
      const { scale } = panRef.current;
      panRef.current.x = w / 2 - target.x * scale;
      panRef.current.y = h / 2 - target.y * scale;
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncCanvasSize = () => {
      const w = canvas.clientWidth || 900;
      const h = canvas.clientHeight || 560;
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      return { width: w, height: h, dpr };
    };

    const { width: initW, height: initH } = syncCanvasSize();

    const isGridLayout = orphansOnly && displayGraph.edges.length === 0;
    const cols = Math.max(1, Math.ceil(Math.sqrt(displayGraph.nodes.length)));
    const nodes: SimNode[] = displayGraph.nodes.map((n, idx) => {
      if (isGridLayout) {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const rows = Math.ceil(displayGraph.nodes.length / cols);
        const spacingX = Math.min(180, (initW - 160) / Math.max(1, cols));
        const spacingY = Math.min(110, (initH - 120) / Math.max(1, rows));
        return {
          ...n,
          x: initW / 2 + (col - (cols - 1) / 2) * spacingX,
          y: initH / 2 + (row - (rows - 1) / 2) * spacingY,
          vx: 0,
          vy: 0,
        };
      }
      const angle = (idx / Math.max(1, displayGraph.nodes.length)) * Math.PI * 2;
      const radius = Math.min(initW, initH) * 0.42;
      return {
        ...n,
        x: initW / 2 + Math.cos(angle) * radius,
        y: initH / 2 + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      };
    });
    simNodesRef.current = nodes;

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const neighbors = new Map<string, Set<string>>();
    for (const e of displayGraph.edges) {
      if (!neighbors.has(e.source)) neighbors.set(e.source, new Set());
      if (!neighbors.has(e.target)) neighbors.set(e.target, new Set());
      neighbors.get(e.source)!.add(e.target);
      neighbors.get(e.target)!.add(e.source);
    }

    const totalSteps = isGridLayout ? 0 : 180;
    let frame = 0;
    let rafId = 0;

    const stepSimulation = (w: number, h: number, stepIndex: number) => {
      const alpha = Math.max(0.05, 1 - stepIndex / totalSteps);
      const kRepel = 7500;
      const kSpring = 0.012;
      const targetDist = 210;
      const minSeparation = 75;
      const maxSpeed = 12;

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = b.x - a.x || 0.1;
          const dy = b.y - a.y || 0.1;
          const distSq = Math.max(250, dx * dx + dy * dy);
          const dist = Math.sqrt(distSq);
          let force = (kRepel / distSq) * alpha;
          if (dist < minSeparation) {
            force += ((minSeparation - dist) / minSeparation) * 1.5 * alpha;
          }
          const fx = (force * dx) / dist;
          const fy = (force * dy) / dist;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      for (const edge of displayGraph.edges) {
        const a = nodeMap.get(edge.source);
        const b = nodeMap.get(edge.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const diff = (dist - targetDist) * kSpring * alpha;
        const fx = (diff * dx) / dist;
        const fy = (diff * dy) / dist;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      // Gentle center gravity + strong damping to prevent bouncing
      for (const n of nodes) {
        n.vx += (w / 2 - n.x) * 0.0018 * alpha;
        n.vy += (h / 2 - n.y) * 0.0018 * alpha;
        n.vx *= 0.68;
        n.vy *= 0.68;
        const speed = Math.hypot(n.vx, n.vy);
        if (speed > maxSpeed) {
          n.vx = (n.vx / speed) * maxSpeed;
          n.vy = (n.vy / speed) * maxSpeed;
        }
        n.x += n.vx;
        n.y += n.vy;
      }
    };

    // Pre-warm layout so it opens mostly settled without chaotic bouncing
    if (!isGridLayout) {
      for (let i = 0; i < 80; i++) {
        stepSimulation(initW, initH, frame++);
      }
    }

    const tick = () => {
      const { width, height, dpr } = syncCanvasSize();

      if (frame < totalSteps) {
        stepSimulation(width, height, frame++);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const { x: panX, y: panY, scale } = panRef.current;
      ctx.translate(panX, panY);
      ctx.scale(scale, scale);

      const focusId = hoveredIdRef.current || selectedNodeRef.current?.id || null;
      const focusNeighbors = focusId ? neighbors.get(focusId) : null;
      const hoveredEdgeKey = hoveredEdgeKeyRef.current;

      const isDark = themeRef.current === "dark";
      const edgeKeySet = new Set(
        displayGraph.edges.map((e) => `${e.source}->${e.target}`)
      );

      // Draw edges with directionality & type styling
      for (const edge of displayGraph.edges) {
        const a = nodeMap.get(edge.source);
        const b = nodeMap.get(edge.target);
        if (!a || !b) continue;
        const edgeKey = `${edge.source}->${edge.target}`;
        const hasReverse = edgeKeySet.has(`${edge.target}->${edge.source}`);
        const isEdgeHovered = hoveredEdgeKey === edgeKey;
        const isHighlighted =
          isEdgeHovered ||
          (focusId && (edge.source === focusId || edge.target === focusId));

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / dist;
        const ny = dx / dist;
        const curveOffset = hasReverse ? 22 : 0;
        const cx = (a.x + b.x) / 2 + nx * curveOffset;
        const cy = (a.y + b.y) / 2 + ny * curveOffset;

        const kindColor = EDGE_KIND_COLORS[edge.kind] || EDGE_KIND_COLORS.mentions;
        const strokeColor = isHighlighted
          ? isDark
            ? kindColor.dark
            : kindColor.light
          : focusId || hoveredEdgeKey
            ? isDark
              ? "rgba(113, 113, 122, 0.14)"
              : "rgba(113, 113, 122, 0.16)"
            : isDark
              ? "rgba(113, 113, 122, 0.35)"
              : "rgba(113, 113, 122, 0.32)";

        ctx.save();
        if (edge.implicit) {
          ctx.setLineDash([4, 4]);
        }
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        if (hasReverse) {
          ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        } else {
          ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isEdgeHovered ? 2.6 : isHighlighted ? 2 : 1;
        ctx.stroke();
        ctx.setLineDash([]);

        // Directional arrowhead at target node perimeter
        const targetRadius = getNodeRadius(b, sizeByRef.current);
        const tangentX = hasReverse ? b.x - cx : dx;
        const tangentY = hasReverse ? b.y - cy : dy;
        const tLen = Math.max(1, Math.hypot(tangentX, tangentY));
        const ux = tangentX / tLen;
        const uy = tangentY / tLen;
        const tipX = b.x - ux * (targetRadius + 3);
        const tipY = b.y - uy * (targetRadius + 3);
        const arrowLen = isHighlighted ? 8 : 6;
        const arrowAngle = Math.PI / 6;
        const angle = Math.atan2(uy, ux);

        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(
          tipX - arrowLen * Math.cos(angle - arrowAngle),
          tipY - arrowLen * Math.sin(angle - arrowAngle)
        );
        ctx.lineTo(
          tipX - arrowLen * Math.cos(angle + arrowAngle),
          tipY - arrowLen * Math.sin(angle + arrowAngle)
        );
        ctx.closePath();
        ctx.fillStyle = strokeColor;
        ctx.fill();
        ctx.restore();
      }

      // Draw nodes
      const q = searchQueryRef.current;
      for (const n of nodes) {
        const radius = getNodeRadius(n, sizeByRef.current);
        const isFocus = n.id === focusId;
        const isNeighbor = focusNeighbors?.has(n.id);
        const matchesQuery =
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q));
        const dimmed =
          (focusId && !isFocus && !isNeighbor) || (q && !matchesQuery);

        ctx.globalAlpha = dimmed ? 0.2 : 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = getNodeColor(n, colorByRef.current);
        ctx.fill();

        if (isFocus || (q && matchesQuery)) {
          ctx.lineWidth = isFocus ? 2.5 : 2;
          ctx.strokeStyle = isFocus
            ? isDark
              ? "#ffffff"
              : "#18181b"
            : "#6366f1";
          ctx.stroke();
        }

        ctx.font = "11px sans-serif";
        ctx.fillStyle = isDark ? "#e4e4e7" : "#27272a";
        ctx.textAlign = "center";
        ctx.fillText(
          n.title.length > 26 ? `${n.title.slice(0, 24)}…` : n.title,
          n.x,
          n.y + radius + 14
        );
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [displayGraph, orphansOnly]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const oldScale = panRef.current.scale;
      const newScale = Math.max(0.4, Math.min(2.5, oldScale * factor));
      if (newScale !== oldScale) {
        const ratio = newScale / oldScale;
        panRef.current.x = mx - (mx - panRef.current.x) * ratio;
        panRef.current.y = my - (my - panRef.current.y) * ratio;
        panRef.current.scale = newScale;
      }
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, []);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const { x: panX, y: panY, scale } = panRef.current;
    return {
      x: (clientX - rect.left - panX) / scale,
      y: (clientY - rect.top - panY) / scale,
    };
  };

  const findNodeAt = (wx: number, wy: number): SimNode | null => {
    for (let i = simNodesRef.current.length - 1; i >= 0; i--) {
      const n = simNodesRef.current[i];
      const r = getNodeRadius(n, sizeByRef.current) + 6;
      const dx = n.x - wx;
      const dy = n.y - wy;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  };

  const findEdgeAt = (
    wx: number,
    wy: number
  ): { edge: GraphEdge; source: SimNode; target: SimNode } | null => {
    const nodeMap = new Map(simNodesRef.current.map((n) => [n.id, n]));
    const edgeKeySet = new Set(
      displayGraph.edges.map((e) => `${e.source}->${e.target}`)
    );
    const threshold = 7 / panRef.current.scale;

    for (const edge of displayGraph.edges) {
      const a = nodeMap.get(edge.source);
      const b = nodeMap.get(edge.target);
      if (!a || !b) continue;
      const hasReverse = edgeKeySet.has(`${edge.target}->${edge.source}`);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.hypot(dx, dy));

      let d = Infinity;
      if (hasReverse) {
        const nx = -dy / dist;
        const ny = dx / dist;
        const cx = (a.x + b.x) / 2 + nx * 22;
        const cy = (a.y + b.y) / 2 + ny * 22;
        // Sample 5 points along the quadratic curve for accurate hit testing
        for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          const mt = 1 - t;
          const px = mt * mt * a.x + 2 * mt * t * cx + t * t * b.x;
          const py = mt * mt * a.y + 2 * mt * t * cy + t * t * b.y;
          d = Math.min(d, Math.hypot(wx - px, wy - py));
        }
      } else {
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) continue;
        const t = Math.max(0, Math.min(1, ((wx - a.x) * dx + (wy - a.y) * dy) / lenSq));
        const px = a.x + t * dx;
        const py = a.y + t * dy;
        d = Math.hypot(wx - px, wy - py);
      }

      if (d <= threshold) {
        return { edge, source: a, target: b };
      }
    }
    return null;
  };

  const toggleType = (t: EntityType, isolate = false) => {
    if (isolate) {
      setActiveTypes((prev) =>
        prev.length === 1 && prev[0] === t ? ALL_TYPES : [t]
      );
      return;
    }
    setActiveTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );
  };

  const hasActiveFilters =
    activeTypes.length < ALL_TYPES.length ||
    tagFilter !== "" ||
    orphansOnly ||
    focusMode !== "off" ||
    searchQuery.trim() !== "";

  const resetFilters = () => {
    setActiveTypes(ALL_TYPES);
    setTagFilter("");
    setOrphansOnly(false);
    setFocusMode("off");
    setSearchQuery("");
  };

  const handleZoom = (factor: number) => {
    const canvas = canvasRef.current;
    const cx = (canvas?.clientWidth || 700) / 2;
    const cy = (canvas?.clientHeight || 500) / 2;
    const prevScale = panRef.current.scale;
    const nextScale = Math.max(0.4, Math.min(2.5, prevScale * factor));
    const ratio = nextScale / prevScale;
    panRef.current.x = cx - (cx - panRef.current.x) * ratio;
    panRef.current.y = cy - (cy - panRef.current.y) * ratio;
    panRef.current.scale = nextScale;
  };

  const handleFitView = () => {
    const nodes = simNodesRef.current;
    const canvas = canvasRef.current;
    if (!canvas || nodes.length === 0) {
      panRef.current = { x: 0, y: 0, scale: 1 };
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const w = canvas.clientWidth || 700;
    const h = canvas.clientHeight || 500;
    const spanX = Math.max(120, maxX - minX + 120);
    const spanY = Math.max(120, maxY - minY + 120);
    const nextScale = Math.max(0.45, Math.min(1.4, Math.min(w / spanX, h / spanY)));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    panRef.current = {
      x: w / 2 - midX * nextScale,
      y: h / 2 - midY * nextScale,
      scale: nextScale,
    };
  };

  const handleQuickStatus = async (nodeId: string, nextStatus: string) => {
    setTriageBusy(true);
    try {
      const res = await fetch(`/api/entities/${nodeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await load();
        triggerRefresh();
      }
    } finally {
      setTriageBusy(false);
    }
  };

  const handleLinkProject = async (nodeId: string, projectId: string) => {
    const project = allProjects.find((p) => p.id === projectId);
    if (!project) return;
    setTriageBusy(true);
    try {
      const detailRes = await fetch(`/api/entities/${nodeId}`);
      if (!detailRes.ok) return;
      const { entity } = (await detailRes.json()) as { entity: Entity };
      const wikiRef = `[[${project.title}]]`;
      const nextBody = entity.body.includes(wikiRef)
        ? entity.body
        : `${entity.body.trimEnd()}\n\nRelated: ${wikiRef}`.trimStart();
      const patch: Record<string, unknown> = {
        body: nextBody,
        meta: { ...entity.meta, projectId: project.id },
      };
      if (entity.type === "capture" && entity.status === "unprocessed") {
        patch.status = "processed";
      }
      const res = await fetch(`/api/entities/${nodeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await load();
        triggerRefresh();
      }
    } finally {
      setTriageBusy(false);
    }
  };

  const legendItems = useMemo(() => {
    if (colorBy === "status") {
      return [
        { label: "Blocked / Revisited", color: "#ef4444" },
        { label: "In Progress / Proposed", color: "#f59e0b" },
        { label: "Planned", color: "#6366f1" },
        { label: "Shipped / Accepted", color: "#10b981" },
        { label: "Unprocessed", color: "#0ea5e9" },
        { label: "Archived / Superseded", color: "#71717a" },
      ];
    }
    if (colorBy === "horizon") {
      return [
        { label: "Now", color: "#f43f5e" },
        { label: "Next", color: "#6366f1" },
        { label: "Later", color: "#64748b" },
        { label: "Unset", color: "#71717a" },
      ];
    }
    if (colorBy === "staleness") {
      return [
        { label: "< 7 days", color: "#10b981" },
        { label: "7–30 days", color: "#f59e0b" },
        { label: "> 30 days", color: "#71717a" },
      ];
    }
    return [];
  }, [colorBy]);

  return (
    <div className="space-y-4 h-full flex flex-col">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Knowledge Graph
            </h1>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Click a node for context, double-click to open, ⌘+Click a type pill to isolate.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchQuery.trim()) {
                  const q = searchQuery.trim().toLowerCase();
                  const hit = simNodesRef.current.find(
                    (n) =>
                      n.title.toLowerCase().includes(q) ||
                      n.tags.some((t) => t.toLowerCase().includes(q))
                  );
                  if (hit) handleSelectConnectedNode(hit.id);
                }
              }}
              placeholder="Find node..."
              aria-label="Find node in graph"
              className="w-36 rounded-md border bg-[var(--bg-card)] pl-7 pr-2.5 py-1 text-xs placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          {ALL_TYPES.map((t) => {
            const cfg = ENTITY_TYPE_CONFIG[t];
            const active = activeTypes.includes(t);
            return (
              <button
                key={t}
                type="button"
                onClick={(e) => toggleType(t, e.metaKey || e.ctrlKey)}
                title="Click to toggle · ⌘+Click to isolate"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity ${
                  active ? "opacity-100 bg-[var(--bg-card)]" : "opacity-40"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: cfg.dotColor }}
                />
                {cfg.label}
              </button>
            );
          })}

          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs"
          >
            <option value="">All #tags</option>
            {availableTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOrphansOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              orphansOnly
                ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            Orphans only
            <span className="rounded-full bg-black/10 dark:bg-white/10 px-1.5 py-0.2 text-[10px]">
              {orphanCount}
            </span>
          </button>

          {selectedNode && (
            <div className="inline-flex items-center rounded-lg border bg-[var(--bg-card)] p-0.5 text-[11px]">
              {(["off", "1hop", "2hop"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFocusMode(m)}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    focusMode === m
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {m === "off" ? "All" : m === "1hop" ? "1-hop" : "2-hop"}
                </button>
              ))}
            </div>
          )}

          <select
            value={colorBy}
            onChange={(e) => setColorBy(e.target.value as ColorByMode)}
            aria-label="Color nodes by"
            className="rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs"
          >
            <option value="type">Color: Type</option>
            <option value="status">Color: Status</option>
            <option value="horizon">Color: Horizon</option>
            <option value="staleness">Color: Staleness</option>
          </select>

          <select
            value={sizeBy}
            onChange={(e) => setSizeBy(e.target.value as SizeByMode)}
            aria-label="Size nodes by"
            className="rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs"
          >
            <option value="degree">Size: Connections</option>
            <option value="tasks">Size: Open Tasks</option>
          </select>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={resetFilters}
            title="Reset all filters"
            className={`inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium transition-opacity ${
              hasActiveFilters
                ? "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] opacity-100"
                : "text-[var(--text-muted)] opacity-35 cursor-default"
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-[500px] gap-3 overflow-hidden">
        {selectedNode && (
          <GraphNodePanel
            node={selectedNode}
            visibleNodeIds={visibleNodeIds}
            allProjects={allProjects}
            triageBusy={triageBusy}
            focusMode={focusMode}
            onChangeFocusMode={setFocusMode}
            activeTag={tagFilter}
            onSelectTag={(tag) =>
              setTagFilter((prev) => (prev === tag ? "" : tag))
            }
            onClose={() => setSelectedNode(null)}
            onSelectNodeId={handleSelectConnectedNode}
            onLinkProject={handleLinkProject}
            onQuickStatus={handleQuickStatus}
          />
        )}

        <div className="relative flex-1 min-w-0 rounded-lg border bg-[var(--bg-card)] bg-drafting-grid shadow-[var(--shadow-sm)] overflow-hidden">
        <canvas
          ref={canvasRef}
          className="w-full h-full block cursor-grab active:cursor-grabbing"
          onMouseDown={(e) => {
            dragRef.current = {
              dragging: true,
              lastX: e.clientX,
              lastY: e.clientY,
              moved: false,
            };
          }}
          onMouseMove={(e) => {
            if (dragRef.current.dragging) {
              const dx = e.clientX - dragRef.current.lastX;
              const dy = e.clientY - dragRef.current.lastY;
              if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                dragRef.current.moved = true;
              }
              panRef.current.x += dx;
              panRef.current.y += dy;
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastY = e.clientY;
              return;
            }
            const { x, y } = screenToWorld(e.clientX, e.clientY);
            const hit = findNodeAt(x, y);
            hoveredIdRef.current = hit ? hit.id : null;
            if (hit) {
              if (hoveredEdgeKeyRef.current !== null) {
                hoveredEdgeKeyRef.current = null;
                setHoveredEdgeInfo(null);
              }
              e.currentTarget.style.cursor = "pointer";
              return;
            }
            const edgeHit = findEdgeAt(x, y);
            if (edgeHit) {
              const key = `${edgeHit.edge.source}->${edgeHit.edge.target}`;
              const rect = e.currentTarget.getBoundingClientRect();
              const localX = e.clientX - rect.left;
              const localY = e.clientY - rect.top;
              if (hoveredEdgeKeyRef.current !== key) {
                hoveredEdgeKeyRef.current = key;
                setHoveredEdgeInfo({
                  edge: edgeHit.edge,
                  sourceTitle: edgeHit.source.title,
                  targetTitle: edgeHit.target.title,
                  x: localX,
                  y: localY,
                });
              }
              e.currentTarget.style.cursor = "help";
            } else {
              if (hoveredEdgeKeyRef.current !== null) {
                hoveredEdgeKeyRef.current = null;
                setHoveredEdgeInfo(null);
              }
              e.currentTarget.style.cursor = "grab";
            }
          }}
          onMouseLeave={() => {
            dragRef.current.dragging = false;
            hoveredIdRef.current = null;
            hoveredEdgeKeyRef.current = null;
            setHoveredEdgeInfo(null);
          }}
          onMouseUp={(e) => {
            const wasMoved = dragRef.current.moved;
            dragRef.current.dragging = false;
            if (!wasMoved) {
              const { x, y } = screenToWorld(e.clientX, e.clientY);
              const hit = findNodeAt(x, y);
              setSelectedNode(hit);
            }
          }}
          onDoubleClick={(e) => {
            const { x, y } = screenToWorld(e.clientX, e.clientY);
            const hit = findNodeAt(x, y);
            if (hit) {
              router.push(`/entity/${hit.id}`);
            }
          }}
        />

        {hoveredEdgeInfo && (
          <div
            className="pointer-events-none absolute z-10 max-w-xs rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 shadow-lg text-xs space-y-1"
            style={{
              left: Math.min(hoveredEdgeInfo.x + 12, 520),
              top: Math.max(12, hoveredEdgeInfo.y - 12),
            }}
          >
            <div className="flex items-center gap-1.5 flex-wrap font-medium text-[var(--text-primary)]">
              <span className="truncate max-w-[110px]">{hoveredEdgeInfo.sourceTitle}</span>
              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--accent-text)]">
                {hoveredEdgeInfo.edge.kind}
              </span>
              <span className="truncate max-w-[110px]">{hoveredEdgeInfo.targetTitle}</span>
              {hoveredEdgeInfo.edge.implicit && (
                <span className="text-[10px] text-[var(--text-muted)]">(meta)</span>
              )}
            </div>
            {hoveredEdgeInfo.edge.snippet && (
              <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                {hoveredEdgeInfo.edge.snippet}
              </p>
            )}
          </div>
        )}

        {legendItems.length > 0 && (
          <div className="pointer-events-none absolute bottom-4 left-4 rounded-lg border bg-[var(--bg-elevated)]/90 backdrop-blur px-3 py-2 shadow-sm flex flex-wrap gap-x-3 gap-y-1 max-w-sm">
            {legendItems.map((item) => (
              <span
                key={item.label}
                className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </span>
            ))}
          </div>
        )}

        <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-lg border bg-[var(--bg-elevated)]/90 backdrop-blur p-1 shadow-sm">
          <button
            type="button"
            onClick={() => handleZoom(1.2)}
            title="Zoom in"
            aria-label="Zoom in"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(0.83)}
            title="Zoom out"
            aria-label="Zoom out"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitView}
            title="Fit graph to view"
            aria-label="Fit graph to view"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
