"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme, useWorkspace } from "@/components/ThemeProvider";
import { GraphNodePanel } from "@/components/GraphNodePanel";
import { GraphToolbar } from "@/components/graph/GraphToolbar";
import {
  ALL_GRAPH_TYPES,
  drawGraphCanvas,
  findEdgeAtPoint,
  findNodeAtPoint,
  initializeSimNodes,
  stepForceSimulation,
  type ColorByMode,
  type HoveredEdgeInfo,
  type SimNode,
  type SizeByMode,
} from "@/lib/graph-layout";
import type { Entity, EntityType, GraphData, GraphNode } from "@/lib/types";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";

export default function GraphPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const { refreshTick, triggerRefresh } = useWorkspace();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [graph, setGraph] = useState<GraphData>({ nodes: [], edges: [] });
  const [activeTypes, setActiveTypes] = useState<EntityType[]>(ALL_GRAPH_TYPES);
  const [tagFilter, setTagFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [colorBy, setColorBy] = useState<ColorByMode>("type");
  const [sizeBy, setSizeBy] = useState<SizeByMode>("degree");
  const [orphansOnly, setOrphansOnly] = useState(false);
  const [focusMode, setFocusMode] = useState<"off" | "1hop" | "2hop">("off");
  const [allProjects, setAllProjects] = useState<
    Array<{ id: string; title: string }>
  >([]);
  const [triageBusy, setTriageBusy] = useState(false);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [hoveredEdgeInfo, setHoveredEdgeInfo] =
    useState<HoveredEdgeInfo | null>(null);

  // Refs for imperative canvas rendering (avoids 60fps loop when idle)
  const themeRef = useRef(theme);
  const selectedNodeIdRef = useRef<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredEdgeKeyRef = useRef<string | null>(null);
  const colorByRef = useRef<ColorByMode>(colorBy);
  const sizeByRef = useRef<SizeByMode>(sizeBy);
  const searchQueryRef = useRef("");
  const simNodesRef = useRef<SimNode[]>([]);
  const nodeMapRef = useRef<Map<string, SimNode>>(new Map());
  const edgeKeySetRef = useRef<Set<string>>(new Set());
  const neighborsRef = useRef<Map<string, Set<string>>>(new Map());
  const panRef = useRef({ x: 0, y: 0, scale: 1 });
  const dragRef = useRef({ dragging: false, lastX: 0, lastY: 0, moved: false });
  const scheduleDrawRef = useRef<() => void>(() => {});

  // Fetch graph, tags, and projects cleanly on filter/refresh changes
  useEffect(() => {
    if (activeTypes.length === 0) return;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (activeTypes.length < ALL_GRAPH_TYPES.length) {
      params.set("types", activeTypes.join(","));
    }
    if (tagFilter) params.set("tag", tagFilter);

    Promise.all([
      fetch(`/api/graph?${params.toString()}`, { signal: controller.signal }),
      fetch("/api/meta", { signal: controller.signal }),
      fetch("/api/entities?type=project", { signal: controller.signal }),
    ])
      .then(async ([gRes, mRes, pRes]) => {
        if (controller.signal.aborted) return;
        if (gRes.ok) {
          const data: GraphData = await gRes.json();
          setGraph(data);
          // Refresh selectedNode with latest status/degree/tasks from server
          setSelectedNode((prev) => {
            if (!prev) return null;
            return data.nodes.find((n) => n.id === prev.id) ?? null;
          });
        }
        if (mRes.ok) {
          const m = await mRes.json();
          setAvailableTags((m.tags || []).map((t: { tag: string }) => t.tag));
        }
        if (pRes.ok) {
          const p = await pRes.json();
          setAllProjects(
            ((p.entities || []) as Entity[]).map((e) => ({
              id: e.id,
              title: e.title,
            }))
          );
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [activeTypes, tagFilter, refreshTick]);

  const effectiveGraph = useMemo<GraphData>(
    () => (activeTypes.length === 0 ? { nodes: [], edges: [] } : graph),
    [activeTypes.length, graph]
  );

  const orphanCount = useMemo(
    () => effectiveGraph.nodes.filter((n) => n.degree === 0).length,
    [effectiveGraph.nodes]
  );

  const displayGraph = useMemo<GraphData>(() => {
    let nodes = effectiveGraph.nodes;
    let edges = effectiveGraph.edges;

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
  }, [effectiveGraph, orphansOnly, focusMode, selectedNode]);

  const visibleNodeIds = useMemo(
    () => new Set(displayGraph.nodes.map((n) => n.id)),
    [displayGraph.nodes]
  );

  // Sync visual refs and request a single redraw when display options change
  useEffect(() => {
    themeRef.current = theme;
    selectedNodeIdRef.current = selectedNode?.id ?? null;
    colorByRef.current = colorBy;
    sizeByRef.current = sizeBy;
    searchQueryRef.current = searchQuery.trim().toLowerCase();
    scheduleDrawRef.current();
  }, [theme, selectedNode, colorBy, sizeBy, searchQuery]);

  // Escape closes node panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedNode(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Force simulation + on-demand canvas draw loop (0fps when settled & idle)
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
    const nodes = initializeSimNodes(
      displayGraph.nodes,
      initW,
      initH,
      isGridLayout
    );
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const edgeKeySet = new Set(
      displayGraph.edges.map((e) => `${e.source}->${e.target}`)
    );
    const neighbors = new Map<string, Set<string>>();
    for (const e of displayGraph.edges) {
      if (!neighbors.has(e.source)) neighbors.set(e.source, new Set());
      if (!neighbors.has(e.target)) neighbors.set(e.target, new Set());
      neighbors.get(e.source)!.add(e.target);
      neighbors.get(e.target)!.add(e.source);
    }

    simNodesRef.current = nodes;
    nodeMapRef.current = nodeMap;
    edgeKeySetRef.current = edgeKeySet;
    neighborsRef.current = neighbors;

    const totalSteps = isGridLayout ? 0 : 180;
    let frame = 0;

    // Pre-warm layout so it opens mostly settled
    if (!isGridLayout) {
      for (let i = 0; i < 80; i++) {
        stepForceSimulation(
          nodes,
          nodeMap,
          displayGraph.edges,
          initW,
          initH,
          frame++,
          totalSteps
        );
      }
    }

    let rafId = 0;
    const renderFrame = () => {
      rafId = 0;
      const { width, height, dpr } = syncCanvasSize();
      const stillSettling = frame < totalSteps;
      if (stillSettling) {
        stepForceSimulation(
          nodes,
          nodeMap,
          displayGraph.edges,
          width,
          height,
          frame++,
          totalSteps
        );
      }

      const ctx = canvas.getContext("2d");
      if (ctx) {
        drawGraphCanvas({
          ctx,
          width,
          height,
          dpr,
          pan: panRef.current,
          nodes,
          nodeMap,
          edges: displayGraph.edges,
          edgeKeySet,
          neighbors,
          focusId: hoveredIdRef.current || selectedNodeIdRef.current,
          hoveredEdgeKey: hoveredEdgeKeyRef.current,
          isDark: themeRef.current === "dark",
          colorBy: colorByRef.current,
          sizeBy: sizeByRef.current,
          searchQuery: searchQueryRef.current,
          nowMs: Date.now(),
        });
      }

      if (stillSettling) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const scheduleDraw = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };
    scheduleDrawRef.current = scheduleDraw;
    scheduleDraw();

    const resizeObserver = new ResizeObserver(() => scheduleDraw());
    resizeObserver.observe(canvas);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      scheduleDrawRef.current = () => {};
    };
  }, [displayGraph, orphansOnly]);

  // Wheel zoom listener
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
        scheduleDrawRef.current();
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
      scheduleDrawRef.current();
    }
  }, []);

  const toggleType = (t: EntityType, isolate = false) => {
    if (isolate) {
      setActiveTypes((prev) =>
        prev.length === 1 && prev[0] === t ? ALL_GRAPH_TYPES : [t]
      );
      return;
    }
    setActiveTypes((prev) => {
      const next = prev.includes(t)
        ? prev.filter((x) => x !== t)
        : [...prev, t];
      if (next.length === 0) setSelectedNode(null);
      return next;
    });
  };

  const hasActiveFilters =
    activeTypes.length < ALL_GRAPH_TYPES.length ||
    tagFilter !== "" ||
    orphansOnly ||
    focusMode !== "off" ||
    searchQuery.trim() !== "";

  const resetFilters = () => {
    setActiveTypes(ALL_GRAPH_TYPES);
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
    scheduleDrawRef.current();
  };

  const handleFitView = () => {
    const nodes = simNodesRef.current;
    const canvas = canvasRef.current;
    if (!canvas || nodes.length === 0) {
      panRef.current = { x: 0, y: 0, scale: 1 };
      scheduleDrawRef.current();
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
    const nextScale = Math.max(
      0.45,
      Math.min(1.4, Math.min(w / spanX, h / spanY))
    );
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    panRef.current = {
      x: w / 2 - midX * nextScale,
      y: h / 2 - midY * nextScale,
      scale: nextScale,
    };
    scheduleDrawRef.current();
  };

  const handleQuickStatus = async (nodeId: string, nextStatus: string) => {
    setTriageBusy(true);
    try {
      const res = await fetch(`/api/entities/${nodeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) triggerRefresh();
    } finally {
      setTriageBusy(false);
    }
  };

  const handleLinkProject = async (nodeId: string, projectId: string) => {
    const project = projectId
      ? allProjects.find((p) => p.id === projectId)
      : null;
    if (projectId && !project) return;
    setTriageBusy(true);
    try {
      const detailRes = await fetch(`/api/entities/${nodeId}`);
      if (!detailRes.ok) return;
      const { entity } = (await detailRes.json()) as { entity: Entity };

      const patch: Record<string, unknown> = {
        meta: { projectId: project ? project.id : null },
      };

      if (project) {
        const wikiRef = `[[${project.title}]]`;
        if (!entity.body.includes(wikiRef)) {
          patch.body = `${entity.body.trimEnd()}\n\nRelated: ${wikiRef}`.trimStart();
        }
      }
      if (
        project &&
        entity.type === "capture" &&
        entity.status === "unprocessed"
      ) {
        patch.status = "processed";
      }
      const res = await fetch(`/api/entities/${nodeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) triggerRefresh();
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
      <GraphToolbar
        searchQuery={searchQuery}
        onChangeSearch={setSearchQuery}
        onSearchSubmit={() => {
          const q = searchQuery.trim().toLowerCase();
          const hit = simNodesRef.current.find(
            (n) =>
              n.title.toLowerCase().includes(q) ||
              n.tags.some((t) => t.toLowerCase().includes(q))
          );
          if (hit) handleSelectConnectedNode(hit.id);
        }}
        activeTypes={activeTypes}
        onToggleType={toggleType}
        tagFilter={tagFilter}
        availableTags={availableTags}
        onChangeTagFilter={setTagFilter}
        orphansOnly={orphansOnly}
        orphanCount={orphanCount}
        onToggleOrphans={() => setOrphansOnly((v) => !v)}
        hasSelectedNode={Boolean(selectedNode)}
        focusMode={focusMode}
        onChangeFocusMode={setFocusMode}
        colorBy={colorBy}
        onChangeColorBy={setColorBy}
        sizeBy={sizeBy}
        onChangeSizeBy={setSizeBy}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
      />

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
                scheduleDrawRef.current();
                return;
              }
              const { x, y } = screenToWorld(e.clientX, e.clientY);
              const hit = findNodeAtPoint(
                simNodesRef.current,
                x,
                y,
                sizeByRef.current
              );
              const nextHoveredId = hit ? hit.id : null;
              if (hoveredIdRef.current !== nextHoveredId) {
                hoveredIdRef.current = nextHoveredId;
                scheduleDrawRef.current();
              }
              if (hit) {
                if (hoveredEdgeKeyRef.current !== null) {
                  hoveredEdgeKeyRef.current = null;
                  setHoveredEdgeInfo(null);
                  scheduleDrawRef.current();
                }
                e.currentTarget.style.cursor = "pointer";
                return;
              }
              const edgeHit = findEdgeAtPoint(
                displayGraph.edges,
                nodeMapRef.current,
                edgeKeySetRef.current,
                x,
                y,
                panRef.current.scale
              );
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
                  scheduleDrawRef.current();
                }
                e.currentTarget.style.cursor = "help";
              } else {
                if (hoveredEdgeKeyRef.current !== null) {
                  hoveredEdgeKeyRef.current = null;
                  setHoveredEdgeInfo(null);
                  scheduleDrawRef.current();
                }
                e.currentTarget.style.cursor = "grab";
              }
            }}
            onMouseLeave={() => {
              dragRef.current.dragging = false;
              const needsRedraw =
                hoveredIdRef.current !== null ||
                hoveredEdgeKeyRef.current !== null;
              hoveredIdRef.current = null;
              hoveredEdgeKeyRef.current = null;
              setHoveredEdgeInfo(null);
              if (needsRedraw) scheduleDrawRef.current();
            }}
            onMouseUp={(e) => {
              const wasMoved = dragRef.current.moved;
              dragRef.current.dragging = false;
              if (!wasMoved) {
                const { x, y } = screenToWorld(e.clientX, e.clientY);
                const hit = findNodeAtPoint(
                  simNodesRef.current,
                  x,
                  y,
                  sizeByRef.current
                );
                setSelectedNode(hit);
              }
            }}
            onDoubleClick={(e) => {
              const { x, y } = screenToWorld(e.clientX, e.clientY);
              const hit = findNodeAtPoint(
                simNodesRef.current,
                x,
                y,
                sizeByRef.current
              );
              if (hit) router.push(entityHref(hit.id));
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
                <span className="truncate max-w-[110px]">
                  {hoveredEdgeInfo.sourceTitle}
                </span>
                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--accent-text)]">
                  {hoveredEdgeInfo.edge.kind}
                </span>
                <span className="truncate max-w-[110px]">
                  {hoveredEdgeInfo.targetTitle}
                </span>
                {hoveredEdgeInfo.edge.implicit && (
                  <span className="text-[10px] text-[var(--text-muted)]">
                    (meta)
                  </span>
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
