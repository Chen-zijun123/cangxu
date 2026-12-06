"use client";

import { useEffect, useRef, useState } from "react";

import { BoardMenu } from "@/components/board-menu";
import { FullscreenToggle } from "@/components/fullscreen-toggle";
import { ItemPicker } from "@/components/item-picker";
import { ZhihuLink } from "@/components/zhihu-link";
import type { BoardNode, LogicChain, LogicEdge, PortName } from "@/lib/board-store";
import { uid } from "@/lib/board-store";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

const NODE_W = 168;

type Point = { x: number; y: number };

type Mode =
  | { kind: "pan"; x: number; y: number; ox: number; oy: number }
  | { kind: "node"; id: string; ox: number; oy: number }
  | { kind: "bend"; id: string; horizontal: boolean }
  | { kind: "reconnect"; id: string; end: "from" | "to" }
  | { kind: "link"; from: string; port: PortName };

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

function nudge(point: Point, port: PortName, distance: number) {
  if (port === "top") return { x: point.x, y: point.y - distance };
  if (port === "bottom") return { x: point.x, y: point.y + distance };
  if (port === "left") return { x: point.x - distance, y: point.y };
  return { x: point.x + distance, y: point.y };
}

function routeOf(edge: LogicEdge, from: BoardNode, to: BoardNode) {
  const start = portPoint(from, edge.fromPort);
  const end = portPoint(to, edge.toPort);
  const leave = nudge(start, edge.fromPort, 28);
  const enter = nudge(end, edge.toPort, 28);
  const horizontal = edge.fromPort === "left" || edge.fromPort === "right";
  const c1 = horizontal ? { x: edge.bend ?? (leave.x + enter.x) / 2, y: leave.y } : { x: leave.x, y: edge.bend ?? (leave.y + enter.y) / 2 };
  const c2 = horizontal ? { x: c1.x, y: enter.y } : { x: enter.x, y: c1.y };
  const points = [start, leave, c1, c2, enter, end];
  return { points, horizontal, d: points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ") };
}

function typingTarget(target: EventTarget | null) {
  const tag = (target as HTMLElement | null)?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function ChainThumb({ chain, className }: { chain: LogicChain; className?: string }) {
  const xs = chain.nodes.map((node) => node.x);
  const ys = chain.nodes.map((node) => node.y);
  const minX = Math.min(0, ...xs);
  const minY = Math.min(0, ...ys);
  const maxX = Math.max(160, ...xs.map((value) => value + 40));
  const maxY = Math.max(80, ...ys.map((value) => value + 24));
  return (
    <svg
      viewBox={`${minX - 8} ${minY - 8} ${maxX - minX + 16} ${maxY - minY + 16}`}
      preserveAspectRatio="xMidYMid meet"
      className={className ?? "h-16 w-28 rounded-xl border border-[var(--line)] bg-[var(--panel-raised)]"}
    >
      {chain.edges.map((edge) => {
        const from = chain.nodes.find((node) => node.id === edge.from);
        const to = chain.nodes.find((node) => node.id === edge.to);
        if (!from || !to) return null;
        return (
          <line
            key={edge.id}
            x1={from.x + 12}
            y1={from.y + 8}
            x2={to.x + 12}
            y2={to.y + 8}
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray={edge.style === "dashed" ? "4 3" : undefined}
            className="text-[var(--muted)]"
          />
        );
      })}
      {chain.nodes.map((node) => (
        <rect key={node.id} x={node.x} y={node.y} width="28" height="16" rx="4" className="fill-[var(--panel)] stroke-[var(--ink)]" />
      ))}
    </svg>
  );
}

export function LogicCanvas({
  library,
  hierarchy,
  chain,
  onBack,
  onSave,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  chain: LogicChain;
  onBack: () => void;
  onSave: (chain: LogicChain) => void;
}) {
  const [draft, setDraft] = useState(chain);
  const [view, setView] = useState({ x: 24, y: 24, scale: 1 });
  const [selected, setSelected] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [hover, setHover] = useState("");
  const [hoverEdge, setHoverEdge] = useState("");
  const [link, setLink] = useState<{ from: string; port: PortName; x: number; y: number } | null>(null);
  const [reconnect, setReconnect] = useState<{ id: string; end: "from" | "to"; x: number; y: number } | null>(null);
  const [pick, setPick] = useState(false);
  const [full, setFull] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);
  const [menu, setMenu] = useState<{ kind: "node" | "edge"; id: string; x: number; y: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mode = useRef<Mode | null>(null);
  const spaceRef = useRef(false);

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
  }, [full]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space" || typingTarget(event.target)) return;
      event.preventDefault();
      spaceRef.current = true;
      setSpaceDown(true);
    };
    const up = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      spaceRef.current = false;
      setSpaceDown(false);
    };
    const blur = () => {
      spaceRef.current = false;
      setSpaceDown(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  function world(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - view.x) / view.scale, y: (clientY - rect.top - view.y) / view.scale };
  }

  function nearestPort(point: Point, skip: string) {
    let best: { id: string; port: PortName; distance: number } | null = null;
    for (const node of draft.nodes) {
      if (node.id === skip) continue;
      for (const port of ["top", "right", "bottom", "left"] as PortName[]) {
        const at = portPoint(node, port);
        const distance = Math.hypot(at.x - point.x, at.y - point.y);
        if (distance < 56 && (!best || distance < best.distance)) best = { id: node.id, port, distance };
      }
    }
    return best;
  }

  function addBlank() {
    const node: BoardNode = { id: uid("n"), x: 64 + draft.nodes.length * 40, y: 120 + draft.nodes.length * 28, title: "新节点", note: "", kind: "blank", ref: "", url: "" };
    setDraft((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelected({ kind: "node", id: node.id });
  }

  function addItem(id: string) {
    const item = library.items.find((entry) => entry.id === id);
    if (!item || draft.nodes.some((node) => node.ref === item.id)) return;
    const node: BoardNode = {
      id: uid("n"),
      x: 120 + draft.nodes.length * 36,
      y: 160,
      title: item.title,
      note: "",
      kind: "item",
      ref: item.id,
      url: item.url,
    };
    setDraft((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelected({ kind: "node", id: node.id });
  }

  function patchNode(id: string, patch: Partial<BoardNode>) {
    setDraft((current) => ({ ...current, nodes: current.nodes.map((node) => (node.id === id ? { ...node, ...patch } : node)) }));
  }

  function patchEdge(id: string, patch: Partial<LogicEdge>) {
    setDraft((current) => ({ ...current, edges: current.edges.map((edge) => (edge.id === id ? { ...edge, ...patch } : edge)) }));
  }

  function finish(event: React.PointerEvent<HTMLDivElement>) {
    const current = mode.current;
    mode.current = null;
    setPanning(false);
    if (!current) return;
    const point = world(event.clientX, event.clientY);
    if (current.kind === "link") {
      const hit = nearestPort(point, current.from);
      if (hit) {
        setDraft((board) => ({
          ...board,
          edges: [...board.edges, { id: uid("e"), from: current.from, to: hit.id, fromPort: current.port, toPort: hit.port, note: "", style: "solid" }],
        }));
      }
      setLink(null);
    }
    if (current.kind === "reconnect") {
      const edge = draft.edges.find((entry) => entry.id === current.id);
      if (edge) {
        const skip = current.end === "from" ? edge.to : edge.from;
        const hit = nearestPort(point, skip);
        if (hit) {
          patchEdge(edge.id, current.end === "from" ? { from: hit.id, fromPort: hit.port, bend: undefined } : { to: hit.id, toPort: hit.port, bend: undefined });
        }
      }
      setReconnect(null);
    }
  }

  const selectedNode = draft.nodes.find((node) => selected?.kind === "node" && node.id === selected.id);
  const selectedEdge = draft.edges.find((edge) => selected?.kind === "edge" && edge.id === selected.id);
  const menuNode = draft.nodes.find((node) => menu?.kind === "node" && node.id === menu.id);
  const menuEdge = draft.edges.find((edge) => menu?.kind === "edge" && edge.id === menu.id);
  const field = "mt-1 block h-8 w-full rounded-lg border border-[var(--line)] bg-transparent px-2";

  return (
    <div className={full ? "module fixed inset-0 z-[60] flex flex-col bg-[var(--panel)] p-4" : "module relative flex flex-1 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4"}>
      <FullscreenToggle full={full} onToggle={() => setFull((current) => !current)} className="absolute right-3 top-3 z-20" />
      <div className="flex flex-wrap items-center gap-2 pr-12">
        <button type="button" className="pill" onClick={onBack}>
          完成
        </button>
        <input
          value={draft.title}
          aria-label="链名称"
          onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
          className="h-9 min-w-40 flex-1 rounded-xl border border-[var(--line)] bg-transparent px-3 text-sm"
        />
        <button type="button" className="pill" aria-pressed={pick} onClick={() => setPick((current) => !current)}>
          加入收藏条目
        </button>
        <button type="button" className="pill" onClick={addBlank}>
          新建节点
        </button>
        <button type="button" className="pill" onClick={() => onSave(draft)}>
          保存
        </button>
      </div>
      {pick && (
        <div className="mt-3">
          <ItemPicker library={library} hierarchy={hierarchy} taken={new Set(draft.nodes.map((node) => node.ref).filter(Boolean))} onPick={addItem} />
        </div>
      )}
      <div
        ref={stageRef}
        className={`relative mt-3 touch-none overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] select-none ${full ? "min-h-0 flex-1" : "h-[32rem]"} ${panning ? "cursor-grabbing" : spaceDown ? "cursor-grab" : ""}`}
        onContextMenu={(event) => {
          event.preventDefault();
          const target = event.target as HTMLElement;
          const edgeId =
            target.closest("[data-edge]")?.getAttribute("data-edge") ||
            target.closest("[data-bend]")?.getAttribute("data-bend") ||
            target.closest("[data-rewire]")?.getAttribute("data-rewire") ||
            "";
          if (!edgeId) return;
          setMenu({ kind: "edge", id: edgeId, x: event.clientX, y: event.clientY });
          setSelected({ kind: "edge", id: edgeId });
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const target = event.target as HTMLElement;
          if (target.closest("[data-board-menu]")) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const point = world(event.clientX, event.clientY);
          if (spaceRef.current) {
            mode.current = { kind: "pan", x: event.clientX, y: event.clientY, ox: view.x, oy: view.y };
            setPanning(true);
            return;
          }
          const bend = target.closest("[data-bend]");
          if (bend) {
            const id = bend.getAttribute("data-bend") || "";
            mode.current = { kind: "bend", id, horizontal: bend.getAttribute("data-horizontal") === "1" };
            setSelected({ kind: "edge", id });
            return;
          }
          const rewire = target.closest("[data-rewire]");
          if (rewire) {
            const id = rewire.getAttribute("data-rewire") || "";
            const end = rewire.getAttribute("data-end") === "from" ? "from" : "to";
            mode.current = { kind: "reconnect", id, end };
            setReconnect({ id, end, x: point.x, y: point.y });
            setSelected({ kind: "edge", id });
            return;
          }
          const port = (target.closest("[data-port]")?.getAttribute("data-port") || target.dataset.port) as PortName | undefined;
          const nodeId = target.closest("[data-node]")?.getAttribute("data-node") || "";
          if (port && nodeId) {
            mode.current = { kind: "link", from: nodeId, port };
            setLink({ from: nodeId, port, x: point.x, y: point.y });
            return;
          }
          const edgeId = target.closest("[data-edge]")?.getAttribute("data-edge");
          if (edgeId) {
            setSelected({ kind: "edge", id: edgeId });
            return;
          }
          const node = draft.nodes.find((entry) => entry.id === nodeId);
          if (node && !target.closest("a")) {
            mode.current = { kind: "node", id: node.id, ox: point.x - node.x, oy: point.y - node.y };
            setSelected({ kind: "node", id: node.id });
            setMenu(null);
            return;
          }
          setSelected(null);
          setMenu(null);
        }}
        onPointerMove={(event) => {
          const current = mode.current;
          if (!current) return;
          if (current.kind === "pan") {
            setView((pan) => ({ ...pan, x: current.ox + event.clientX - current.x, y: current.oy + event.clientY - current.y }));
            return;
          }
          const point = world(event.clientX, event.clientY);
          if (current.kind === "node") {
            setDraft((board) => ({
              ...board,
              nodes: board.nodes.map((node) => (node.id === current.id ? { ...node, x: point.x - current.ox, y: point.y - current.oy } : node)),
            }));
            return;
          }
          if (current.kind === "bend") {
            patchEdge(current.id, { bend: current.horizontal ? point.x : point.y });
            return;
          }
          if (current.kind === "link") {
            setLink((line) => (line ? { ...line, x: point.x, y: point.y } : line));
            return;
          }
          if (current.kind === "reconnect") setReconnect({ id: current.id, end: current.end, x: point.x, y: point.y });
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}>
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1">
            <defs>
              <marker id="logic-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
              </marker>
            </defs>
            {draft.edges.map((edge) => {
              const from = draft.nodes.find((node) => node.id === edge.from);
              const to = draft.nodes.find((node) => node.id === edge.to);
              if (!from || !to) return null;
              const route = routeOf(edge, from, to);
              const active = selectedEdge?.id === edge.id || hoverEdge === edge.id;
              const mid = route.points[2] ?? route.points[0];
              return (
                <g key={edge.id} onPointerEnter={() => setHoverEdge(edge.id)} onPointerLeave={() => setHoverEdge("")}>
                  <path data-edge={edge.id} d={route.d} fill="none" stroke="transparent" strokeWidth="16" className="pointer-events-auto" />
                  <path
                    d={route.d}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2.4 : 1.5}
                    strokeDasharray={edge.style === "dashed" ? "7 5" : undefined}
                    markerEnd="url(#logic-arrow)"
                    className="text-[var(--ink)]"
                  />
                  {edge.note.trim() ? (
                    <text x={mid.x} y={mid.y - 8} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">
                      {edge.note}
                    </text>
                  ) : null}
                  {active && (
                    <>
                      <circle data-bend={edge.id} data-horizontal={route.horizontal ? "1" : "0"} cx={route.points[2]?.x} cy={route.points[2]?.y} r="7" className="pointer-events-auto fill-[var(--panel)] stroke-[var(--press)]" strokeWidth="1.5" />
                      <circle data-bend={edge.id} data-horizontal={route.horizontal ? "1" : "0"} cx={route.points[3]?.x} cy={route.points[3]?.y} r="7" className="pointer-events-auto fill-[var(--panel)] stroke-[var(--press)]" strokeWidth="1.5" />
                      <circle data-rewire={edge.id} data-end="from" cx={route.points[1]?.x} cy={route.points[1]?.y} r="6" className="pointer-events-auto fill-[var(--press)]" />
                      <circle data-rewire={edge.id} data-end="to" cx={route.points[4]?.x} cy={route.points[4]?.y} r="6" className="pointer-events-auto fill-[var(--press)]" />
                    </>
                  )}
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
            {reconnect &&
              draft.edges
                .filter((edge) => edge.id === reconnect.id)
                .map((edge) => {
                  const from = draft.nodes.find((node) => node.id === edge.from);
                  const to = draft.nodes.find((node) => node.id === edge.to);
                  if (!from || !to) return null;
                  const fixed = reconnect.end === "from" ? portPoint(to, edge.toPort) : portPoint(from, edge.fromPort);
                  return <path key="reconnect" d={`M ${fixed.x} ${fixed.y} L ${reconnect.x} ${reconnect.y}`} fill="none" stroke="currentColor" strokeDasharray="5 4" className="text-[var(--press)]" />;
                })}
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
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setMenu({ kind: "node", id: node.id, x: event.clientX, y: event.clientY });
                  setSelected({ kind: "node", id: node.id });
                }}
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
      <p className="mt-2 text-xs text-[var(--muted)]">从圆点拉出直角折线。拖折角改路径，拖线端圆点改接接口。按住空格再拖鼠标平移画布。右键节点或连线可改线型、名称和备注。</p>
      {selectedNode && !menu && (
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <label>
            标题
            <input value={selectedNode.title} onChange={(event) => patchNode(selectedNode.id, { title: event.target.value })} className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3" />
          </label>
          <label>
            节点备注
            <input value={selectedNode.note} onChange={(event) => patchNode(selectedNode.id, { note: event.target.value })} className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3" />
          </label>
        </div>
      )}
      {selectedEdge && !menu && (
        <label className="mt-3 block text-sm">
          连线备注
          <input value={selectedEdge.note} onChange={(event) => patchEdge(selectedEdge.id, { note: event.target.value })} className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3" />
        </label>
      )}
      {menu && menuNode && (
        <BoardMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <label className="block text-xs text-[var(--muted)]">
            名称
            <input aria-label="节点名称" value={menuNode.title} onChange={(event) => patchNode(menuNode.id, { title: event.target.value })} className={field} />
          </label>
          <label className="mt-2 block text-xs text-[var(--muted)]">
            备注
            <input aria-label="节点备注" value={menuNode.note} onChange={(event) => patchNode(menuNode.id, { note: event.target.value })} className={field} />
          </label>
          <p className="mt-3 text-xs text-[var(--muted)]">相连的线</p>
          <div className="mt-1 flex gap-2">
            <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1 text-xs" onClick={() => setDraft((current) => ({ ...current, edges: current.edges.map((edge) => (edge.from === menuNode.id || edge.to === menuNode.id ? { ...edge, style: "solid" } : edge)) }))}>
              实线
            </button>
            <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1 text-xs" onClick={() => setDraft((current) => ({ ...current, edges: current.edges.map((edge) => (edge.from === menuNode.id || edge.to === menuNode.id ? { ...edge, style: "dashed" } : edge)) }))}>
              虚线
            </button>
          </div>
          <button
            type="button"
            className="tap mt-3 rounded px-2 py-1 text-xs text-[var(--muted)]"
            onClick={() => {
              setDraft((current) => ({
                ...current,
                nodes: current.nodes.filter((node) => node.id !== menuNode.id),
                edges: current.edges.filter((edge) => edge.from !== menuNode.id && edge.to !== menuNode.id),
              }));
              setSelected(null);
              setMenu(null);
            }}
          >
            删除
          </button>
        </BoardMenu>
      )}
      {menu && menuEdge && (
        <BoardMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <div className="flex gap-2">
            <button type="button" className="pill px-3 py-1 text-xs" aria-pressed={menuEdge.style !== "dashed"} onClick={() => patchEdge(menuEdge.id, { style: "solid" })}>
              实线
            </button>
            <button type="button" className="pill px-3 py-1 text-xs" aria-pressed={menuEdge.style === "dashed"} onClick={() => patchEdge(menuEdge.id, { style: "dashed" })}>
              虚线
            </button>
          </div>
          <label className="mt-3 block text-xs text-[var(--muted)]">
            备注
            <input aria-label="连线备注" value={menuEdge.note} onChange={(event) => patchEdge(menuEdge.id, { note: event.target.value })} className={field} />
          </label>
          <button
            type="button"
            className="tap mt-3 rounded px-2 py-1 text-xs text-[var(--muted)]"
            onClick={() => {
              setDraft((current) => ({ ...current, edges: current.edges.filter((edge) => edge.id !== menuEdge.id) }));
              setSelected(null);
              setMenu(null);
            }}
          >
            删除
          </button>
        </BoardMenu>
      )}
    </div>
  );
}
