export type PortName = "top" | "right" | "bottom" | "left";

export type BoardNode = {
  id: string;
  x: number;
  y: number;
  title: string;
  note: string;
  /** Short text drawn on the canvas; falls back to title when missing. */
  label?: string;
  kind: "blank" | "item";
  ref: string;
  url: string;
};

export type LineStyle = "solid" | "dashed";

export type LogicEdge = {
  id: string;
  from: string;
  to: string;
  fromPort: PortName;
  toPort: PortName;
  note: string;
  style?: LineStyle;
  /** Elbow position. Horizontal exits store an x; vertical exits store a y. */
  bend?: number;
};

export type LogicFolder = { id: string; name: string };

export type LogicChain = {
  id: string;
  folderId: string;
  title: string;
  summary: string;
  nodes: BoardNode[];
  edges: LogicEdge[];
};

export type PromptTemplate = { id: string; name: string; text: string };

export type LogicBoard = {
  folders: LogicFolder[];
  chains: LogicChain[];
  templates: PromptTemplate[];
};

export type GraphEdge = { id: string; from: string; to: string; note: string; style?: LineStyle };

export type GraphBoard = { nodes: BoardNode[]; edges: GraphEdge[]; seed?: number };

export const LOGIC_KEY = "cangxu-logic-board";
export const GRAPH_KEY = "cangxu-graph-board";

export function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export const EMPTY_LOGIC: LogicBoard = { folders: [], chains: [], templates: [] };
export const EMPTY_GRAPH: GraphBoard = { nodes: [], edges: [] };

const cache = new Map<string, { raw: string; value: unknown }>();

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key) ?? "";
    const hit = cache.get(key);
    if (hit && hit.raw === raw) return hit.value as T;
    if (!raw) {
      cache.set(key, { raw, value: fallback });
      return fallback;
    }
    const parsed = JSON.parse(raw) as T;
    const value = parsed && typeof parsed === "object" ? parsed : fallback;
    cache.set(key, { raw, value });
    return value;
  } catch {
    return fallback;
  }
}

export function readLogic(): LogicBoard {
  const board = readJson<LogicBoard>(LOGIC_KEY, EMPTY_LOGIC);
  if (!Array.isArray(board.folders) || !Array.isArray(board.chains) || !Array.isArray(board.templates)) return EMPTY_LOGIC;
  return board;
}

export function readGraph(): GraphBoard {
  const board = readJson<GraphBoard>(GRAPH_KEY, EMPTY_GRAPH);
  if (!Array.isArray(board.nodes) || !Array.isArray(board.edges)) return EMPTY_GRAPH;
  return board;
}

export function writeLogic(board: LogicBoard) {
  const raw = JSON.stringify(board);
  cache.set(LOGIC_KEY, { raw, value: board });
  localStorage.setItem(LOGIC_KEY, raw);
  window.dispatchEvent(new Event(LOGIC_KEY));
}

export function writeGraph(board: GraphBoard) {
  const raw = JSON.stringify(board);
  cache.set(GRAPH_KEY, { raw, value: board });
  localStorage.setItem(GRAPH_KEY, raw);
  window.dispatchEvent(new Event(GRAPH_KEY));
}

export function subscribeKey(key: string, onChange: () => void) {
  window.addEventListener(key, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(key, onChange);
    window.removeEventListener("storage", onChange);
  };
}
