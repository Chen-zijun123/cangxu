"use client";

import { useEffect, useRef, useState } from "react";

import { ZhihuLink } from "@/components/zhihu-link";
import type { BoardNode, LogicChain, LogicEdge, PortName } from "@/lib/board-store";
import { uid } from "@/lib/board-store";
import type { LibrarySnapshot } from "@/lib/types";

const NODE_W = 168;

function nodeH(node: BoardNode) {
  return node.note.trim() ? 74 : 46;
}

function portPoint(node: BoardNode, port: PortName) {
  const h = nodeH(node);
  if (port === "top") return { x: node.x + NODE_W / 2, y: node.y };
  if (port === "bottom") return { x: node.x + NODE_W / 2, y: node.y + h };
  if (port === "left") return { x: node.x, y: node.y + h / 2 };
  return { x: node.x + NODE_W, y: node.y + h / 2 };
}

function nudge(point: { x: number; y: number }, port: PortName, distance: number) {
  if (port === "top") return { x: point.x, y: point.y - distance };
  if (port === "bottom") return { x: point.x, y: point.y + distance };
  if (port === "left") return { x: point.x - distance, y: point.y };
  return { x: point.x + distance, y: point.y };
}

function ortho(edge: Pick<LogicEdge, "fromPort" | "toPort">, from: BoardNode, to: BoardNode) {
  const start = portPoint(from, edge.fromPort);
  const end = portPoint(to, edge.toPort);
  const leave = nudge(start, edge.fromPort, 28);
  const enter = nudge(end, edge.toPort, 28);
  const horizontal = edge.fromPort === "left" || edge.fromPort === "right";
  const points = [start, leave];
  if (Math.abs(leave.x - enter.x) < 2 || Math.abs(leave.y - enter.y) < 2) {
    points.push(enter);
  } else if (horizontal) {
    const mid = (leave.x + enter.x) / 2;
    points.push({ x: mid, y: leave.y }, { x: mid, y: enter.y }, enter);
  } else {
    const mid = (leave.y + enter.y) / 2;
    points.push({ x: leave.x, y: mid }, { x: enter.x, y: mid }, enter);
  }
  points.push(end);
  return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
}

function midpoint(edge: LogicEdge, from: BoardNode, to: BoardNode) {
  const start = nudge(portPoint(from, edge.fromPort), edge.fromPort, 28);
  const end = nudge(portPoint(to, edge.toPort), edge.toPort, 28);
  return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
}

export function ChainThumb({ chain }: { chain: LogicChain }) {
  const xs = chain.nodes.map((node) => node.x);
  const ys = chain.nodes.map((node) => node.y);
  const minX = Math.min(0, ...xs);
  const minY = Math.min(0, ...ys);
  const maxX = Math.max(160, ...xs.map((value) => value + 40));
  const maxY = Math.max(80, ...ys.map((value) => value + 24));
  return (
    <svg viewBox={`${minX - 8} ${minY - 8} ${maxX - minX + 16} ${maxY - minY + 16}`} className="h-16 w-28 rounded-xl border border-[var(--line)] bg-[var(--panel-raised)]">
      {chain.edges.map((edge) => {
        const from = chain.nodes.find((node) => node.id === edge.from);
        const to = chain.nodes.find((node) => node.id === edge.to);
        if (!from || !to) return null;
        return <line key={edge.id} x1={from.x + 12} y1={from.y + 8} x2={to.x + 12} y2={to.y + 8} stroke="currentColor" strokeWidth="2" className="text-[var(--muted)]" />;
      })}
      {chain.nodes.map((node) => (
        <rect key={node.id} x={node.x} y={node.y} width="28" height="16" rx="4" className="fill-[var(--panel)] stroke-[var(--ink)]" />
      ))}
    </svg>
  );
}

export function LogicCanvas({
  library,
  chain,
  onBack,
  onSave,
}: {
  library: LibrarySnapshot;
  chain: LogicChain;
  onBack: () => void;
  onSave: (chain: LogicChain) => void;
}) {
  const [draft, setDraft] = useState(chain);
  const [view, setView] = useState({ x: 24, y: 24, scale: 1 });
  const [selected, setSelected] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [hover, setHover] = useState("");
  const [link, setLink] = useState<{ from: string; port: PortName; x: number; y: number } | null>(null);
  const [pick, setPick] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ kind: "pan" | "node"; id?: string; x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY > 0 ? 0.92 : 1.08;
      setView((current) => ({ ...current, scale: Math.min(2, Math.max(0.4, Math.round(current.scale * factor * 100) / 100)) }));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  function world(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - view.x) / view.scale, y: (clientY - rect.top - view.y) / view.scale };
  }

  function nearestPort(point: { x: number; y: number }, skip: string) {
    let best: { id: string; port: PortName; distance: number } | null = null;
    for (const node of draft.nodes) {
      if (node.id === skip) continue;
      for (const port of ["top", "right", "bottom", "left"] as PortName[]) {
        const at = portPoint(node, port);
        const distance = Math.hypot(at.x - point.x, at.y - point.y);
        if (distance < 48 && (!best || distance < best.distance)) best = { id: node.id, port, distance };
      }
    }
    return best;
  }

  function addBlank() {
    const node: BoardNode = { id: uid("n"), x: 64 + draft.nodes.length * 250, y: 120, title: "新节点", note: "", kind: "blank", ref: "", url: "" };
    setDraft((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelected({ kind: "node", id: node.id });
  }

  function addItem(id: string) {
    const item = library.items.find((entry) => entry.id === id);
    if (!item || draft.nodes.some((node) => node.ref === item.id)) return;
    const node: BoardNode = {
      id: uid("n"),
      x: 120 + draft.nodes.length * 36,
      y: 140,
      title: item.title,
      note: "",
      kind: "item",
      ref: item.id,
      url: item.url,
    };
    setDraft((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setPick(false);
  }

  const selectedNode = draft.nodes.find((node) => selected?.kind === "node" && node.id === selected.id);
  const selectedEdge = draft.edges.find((edge) => selected?.kind === "edge" && edge.id === selected.id);

  return (
    <div className="module flex flex-1 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="pill" onClick={onBack}>
          完成
        </button>
        <input
          value={draft.title}
          aria-label="链名称"
          onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
          className="h-9 min-w-40 flex-1 rounded-xl border border-[var(--line)] bg-transparent px-3 text-sm"
        />
        <button type="button" className="pill" onClick={() => setPick((current) => !current)}>
          加入收藏条目
        </button>
        <button type="button" className="pill" onClick={addBlank}>
          新建节点
        </button>
        <button type="button" className="pill" aria-pressed="true" onClick={() => onSave(draft)}>
          保存
        </button>
      </div>
      {pick && (
        <select className="mt-3 h-10 max-w-md rounded-xl border border-[var(--line)] bg-transparent px-2 text-sm" defaultValue="" onChange={(event) => addItem(event.target.value)}>
          <option value="">选择一条收藏</option>
          {library.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title.slice(0, 42)}
            </option>
          ))}
        </select>
      )}
      <div
        ref={stageRef}
        className="relative mt-3 h-[32rem] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)]"
        onPointerDown={(event) => {
          const port = (event.target as HTMLElement).dataset.port as PortName | undefined;
          const nodeId = (event.target as HTMLElement).closest("[data-node]")?.getAttribute("data-node") ?? "";
          const point = world(event.clientX, event.clientY);
          if (port && nodeId) {
            setLink({ from: nodeId, port, x: point.x, y: point.y });
            return;
          }
          const node = draft.nodes.find((entry) => entry.id === nodeId);
          if (!node) {
            if (event.target === event.currentTarget) drag.current = { kind: "pan", x: event.clientX, y: event.clientY, ox: view.x, oy: view.y };
            return;
          }
          drag.current = { kind: "node", id: node.id, x: event.clientX, y: event.clientY, ox: point.x - node.x, oy: point.y - node.y };
          setSelected({ kind: "node", id: node.id });
        }}
        onPointerMove={(event) => {
          if (drag.current?.kind === "pan") {
            const ox = drag.current.ox;
            const oy = drag.current.oy;
            const x = drag.current.x;
            const y = drag.current.y;
            setView((current) => ({ ...current, x: ox + event.clientX - x, y: oy + event.clientY - y }));
            return;
          }
          if (drag.current?.kind === "node" && drag.current.id) {
            const point = world(event.clientX, event.clientY);
            const id = drag.current.id;
            const ox = drag.current.ox;
            const oy = drag.current.oy;
            setDraft((current) => ({
              ...current,
              nodes: current.nodes.map((node) => (node.id === id ? { ...node, x: point.x - ox, y: point.y - oy } : node)),
            }));
            return;
          }
          if (link) {
            const point = world(event.clientX, event.clientY);
            setLink({ ...link, x: point.x, y: point.y });
          }
        }}
        onPointerUp={(event) => {
          if (link) {
            const hit = nearestPort(world(event.clientX, event.clientY), link.from);
            if (hit) {
              setDraft((current) => ({
                ...current,
                edges: [...current.edges, { id: uid("e"), from: link.from, to: hit.id, fromPort: link.port, toPort: hit.port, note: "" }],
              }));
            }
            setLink(null);
          }
          drag.current = null;
        }}
      >
        <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}>
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1">
            <defs>
              <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
              </marker>
            </defs>
            {draft.edges.map((edge) => {
              const from = draft.nodes.find((node) => node.id === edge.from);
              const to = draft.nodes.find((node) => node.id === edge.to);
              if (!from || !to) return null;
              const mid = midpoint(edge, from, to);
              return (
                <g key={edge.id}>
                  <path d={ortho(edge, from, to)} fill="none" stroke="transparent" strokeWidth="14" className="pointer-events-auto" onClick={() => setSelected({ kind: "edge", id: edge.id })} />
                  <path d={ortho(edge, from, to)} fill="none" stroke="currentColor" strokeWidth={selectedEdge?.id === edge.id ? 2.4 : 1.4} markerEnd="url(#arrow)" className="text-[var(--ink)]" />
                  {edge.note.trim() ? (
                    <text x={mid.x} y={mid.y - 6} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">
                      {edge.note}
                    </text>
                  ) : null}
                </g>
              );
            })}
            {link && draft.nodes.some((node) => node.id === link.from) && (
              <path
                d={`M ${portPoint(draft.nodes.find((node) => node.id === link.from) as BoardNode, link.port).x} ${portPoint(draft.nodes.find((node) => node.id === link.from) as BoardNode, link.port).y} L ${link.x} ${link.y}`}
                fill="none"
                stroke="currentColor"
                className="text-[var(--press)]"
              />
            )}
          </svg>
          {draft.nodes.map((node) => {
            const h = nodeH(node);
            const active = hover === node.id || selectedNode?.id === node.id;
            return (
              <div
                key={node.id}
                className={`absolute rounded-xl border bg-[var(--panel)] px-3 py-2 ${selectedNode?.id === node.id ? "border-[var(--ink)]" : "border-[var(--line)]"}`}
                data-node={node.id}
                style={{ left: node.x, top: node.y, width: NODE_W, minHeight: h }}
                onPointerEnter={() => setHover(node.id)}
                onPointerLeave={() => setHover("")}
              >
                <p className="truncate text-sm font-medium">{node.title}</p>
                {node.note.trim() ? <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{node.note}</p> : null}
                {node.url ? (
                  <div className="mt-1">
                    <ZhihuLink url={node.url} />
                  </div>
                ) : null}
                {active &&
                  (["top", "right", "bottom", "left"] as PortName[]).map((port) => {
                    const at = portPoint(node, port);
                    return (
                      <button
                        key={port}
                        type="button"
                        data-port={port}
                        aria-label={port}
                        className="absolute h-3 w-3 rounded-full border border-[var(--press)] bg-[var(--panel)]"
                        style={{ left: at.x - node.x - 6, top: at.y - node.y - 6 }}
                      />
                    );
                  })}
              </div>
            );
          })}
        </div>
      </div>
      {selectedNode && (
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          {selectedNode.kind === "blank" ? (
            <label>
              标题
              <input
                value={selectedNode.title}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, nodes: current.nodes.map((node) => (node.id === selectedNode.id ? { ...node, title: event.target.value } : node)) }))
                }
                className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3"
              />
            </label>
          ) : (
            <p className="text-[var(--muted)]">{selectedNode.title}</p>
          )}
          <label>
            节点备注
            <input
              value={selectedNode.note}
              onChange={(event) =>
                setDraft((current) => ({ ...current, nodes: current.nodes.map((node) => (node.id === selectedNode.id ? { ...node, note: event.target.value } : node)) }))
              }
              className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3"
            />
          </label>
        </div>
      )}
      {selectedEdge && (
        <label className="mt-3 block text-sm">
          连线备注
          <input
            value={selectedEdge.note}
            onChange={(event) =>
              setDraft((current) => ({ ...current, edges: current.edges.map((edge) => (edge.id === selectedEdge.id ? { ...edge, note: event.target.value } : edge)) }))
            }
            className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3"
          />
        </label>
      )}
    </div>
  );
}
