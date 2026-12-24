import { ENTITY_TYPE_CONFIG } from "@/components/EntityBadge";
import type {
  EntityType,
  GraphEdge,
  GraphEdgeKind,
  GraphNode,
} from "@/lib/types";

export type ColorByMode = "type" | "status" | "horizon" | "staleness";
export type SizeByMode = "degree" | "tasks";

export interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface HoveredEdgeInfo {
  edge: GraphEdge;
  sourceTitle: string;
  targetTitle: string;
  x: number;
  y: number;
}

export const ALL_GRAPH_TYPES: EntityType[] = [
  "project",
  "meeting",
  "decision",
  "stakeholder",
  "capture",
  "note",
];

export const STATUS_COLORS: Record<string, string> = {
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

export const HORIZON_COLORS: Record<string, string> = {
  now: "#f43f5e",
  next: "#6366f1",
  later: "#64748b",
  "": "#71717a",
};

export const EDGE_KIND_COLORS: Record<
  GraphEdgeKind,
  { light: string; dark: string; label: string }
> = {
  decided: {
    light: "rgba(217, 119, 6, 0.9)",
    dark: "rgba(251, 191, 36, 0.9)",
    label: "decided",
  },
  shapes: {
    light: "rgba(5, 150, 105, 0.9)",
    dark: "rgba(52, 211, 153, 0.9)",
    label: "shapes",
  },
  attended: {
    light: "rgba(2, 132, 199, 0.9)",
    dark: "rgba(56, 189, 248, 0.9)",
    label: "attended",
  },
  informs: {
    light: "rgba(124, 58, 237, 0.9)",
    dark: "rgba(167, 139, 250, 0.9)",
    label: "informs",
  },
  relates: {
    light: "rgba(225, 29, 72, 0.85)",
    dark: "rgba(251, 113, 133, 0.85)",
    label: "relates",
  },
  mentions: {
    light: "rgba(79, 70, 229, 0.85)",
    dark: "rgba(129, 140, 248, 0.85)",
    label: "mentions",
  },
};

export function getStalenessColor(updatedAt: string, nowMs: number): string {
  const ageDays =
    (nowMs - new Date(updatedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (Number.isNaN(ageDays) || ageDays < 7) return "#10b981";
  if (ageDays < 30) return "#f59e0b";
  return "#71717a";
}

export function getNodeColor(
  n: GraphNode,
  mode: ColorByMode,
  nowMs: number
): string {
  if (mode === "status") {
    return STATUS_COLORS[n.status] || "#71717a";
  }
  if (mode === "horizon") {
    return HORIZON_COLORS[n.horizon || ""] || "#71717a";
  }
  if (mode === "staleness") {
    return getStalenessColor(n.updated_at, nowMs);
  }
  return (ENTITY_TYPE_CONFIG[n.type] || ENTITY_TYPE_CONFIG.note).dotColor;
}

export function getNodeRadius(n: GraphNode, mode: SizeByMode): number {
  if (mode === "tasks") {
    return Math.min(18, 7 + n.openTaskCount * 2.2);
  }
  return Math.min(15, 7 + n.degree * 1.4);
}

export function initializeSimNodes(
  nodes: GraphNode[],
  width: number,
  height: number,
  isGridLayout: boolean
): SimNode[] {
  const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
  const rows = Math.ceil(nodes.length / cols);

  return nodes.map((n, idx) => {
    if (isGridLayout) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const spacingX = Math.min(180, (width - 160) / Math.max(1, cols));
      const spacingY = Math.min(110, (height - 120) / Math.max(1, rows));
      return {
        ...n,
        x: width / 2 + (col - (cols - 1) / 2) * spacingX,
        y: height / 2 + (row - (rows - 1) / 2) * spacingY,
        vx: 0,
        vy: 0,
      };
    }
    const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
    const radius = Math.min(width, height) * 0.42;
    return {
      ...n,
      x: width / 2 + Math.cos(angle) * radius,
      y: height / 2 + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    };
  });
}

export function stepForceSimulation(
  nodes: SimNode[],
  nodeMap: Map<string, SimNode>,
  edges: GraphEdge[],
  width: number,
  height: number,
  stepIndex: number,
  totalSteps: number
): void {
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

  for (const edge of edges) {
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

  for (const n of nodes) {
    n.vx += (width / 2 - n.x) * 0.0018 * alpha;
    n.vy += (height / 2 - n.y) * 0.0018 * alpha;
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
}

export function findNodeAtPoint(
  nodes: SimNode[],
  wx: number,
  wy: number,
  sizeBy: SizeByMode
): SimNode | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    const r = getNodeRadius(n, sizeBy) + 6;
    const dx = n.x - wx;
    const dy = n.y - wy;
    if (dx * dx + dy * dy <= r * r) return n;
  }
  return null;
}

export function findEdgeAtPoint(
  edges: GraphEdge[],
  nodeMap: Map<string, SimNode>,
  edgeKeySet: Set<string>,
  wx: number,
  wy: number,
  scale: number
): { edge: GraphEdge; source: SimNode; target: SimNode } | null {
  const threshold = 7 / scale;

  for (const edge of edges) {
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
      for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        const mt = 1 - t;
        const px = mt * mt * a.x + 2 * mt * t * cx + t * t * b.x;
        const py = mt * mt * a.y + 2 * mt * t * cy + t * t * b.y;
        d = Math.min(d, Math.hypot(wx - px, wy - py));
      }
    } else {
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) continue;
      const t = Math.max(
        0,
        Math.min(1, ((wx - a.x) * dx + (wy - a.y) * dy) / lenSq)
      );
      const px = a.x + t * dx;
      const py = a.y + t * dy;
      d = Math.hypot(wx - px, wy - py);
    }

    if (d <= threshold) {
      return { edge, source: a, target: b };
    }
  }
  return null;
}

export function drawGraphCanvas(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  pan: { x: number; y: number; scale: number };
  nodes: SimNode[];
  nodeMap: Map<string, SimNode>;
  edges: GraphEdge[];
  edgeKeySet: Set<string>;
  neighbors: Map<string, Set<string>>;
  focusId: string | null;
  hoveredEdgeKey: string | null;
  isDark: boolean;
  colorBy: ColorByMode;
  sizeBy: SizeByMode;
  searchQuery: string;
  nowMs: number;
}): void {
  const {
    ctx,
    width,
    height,
    dpr,
    pan,
    nodes,
    nodeMap,
    edges,
    edgeKeySet,
    neighbors,
    focusId,
    hoveredEdgeKey,
    isDark,
    colorBy,
    sizeBy,
    searchQuery,
    nowMs,
  } = params;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  ctx.translate(pan.x, pan.y);
  ctx.scale(pan.scale, pan.scale);

  const focusNeighbors = focusId ? neighbors.get(focusId) : null;

  // Draw directional edges
  for (const edge of edges) {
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

    // Directional arrowhead at target perimeter
    const targetRadius = getNodeRadius(b, sizeBy);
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
  for (const n of nodes) {
    const radius = getNodeRadius(n, sizeBy);
    const isFocus = n.id === focusId;
    const isNeighbor = focusNeighbors?.has(n.id);
    const matchesQuery =
      !searchQuery ||
      n.title.toLowerCase().includes(searchQuery) ||
      n.tags.some((t) => t.toLowerCase().includes(searchQuery));
    const dimmed =
      (focusId && !isFocus && !isNeighbor) || (searchQuery && !matchesQuery);

    ctx.globalAlpha = dimmed ? 0.2 : 1;
    ctx.beginPath();
    ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = getNodeColor(n, colorBy, nowMs);
    ctx.fill();

    if (isFocus || (searchQuery && matchesQuery)) {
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
}
