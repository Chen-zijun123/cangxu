"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { BoardMenu } from "@/components/board-menu";
import { FullscreenToggle } from "@/components/fullscreen-toggle";
import { ItemPicker } from "@/components/item-picker";
import { includesText, SearchField } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import { EMPTY_GRAPH, GRAPH_KEY, readGraph, subscribeKey, uid, writeGraph, type BoardNode, type GraphEdge, type LineStyle } from "@/lib/board-store";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

function subscribeGraph(onChange: () => void) {
  return subscribeKey(GRAPH_KEY, onChange);
}

function useGraph() {
  return useSyncExternalStore(subscribeGraph, readGraph, () => EMPTY_GRAPH);
}

function along(from: { x: number; y: number }, to: { x: number; y: number }, distance: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: from.x + (dx / len) * distance, y: from.y + (dy / len) * distance };
}

export function GraphView({ library, hierarchy }: { library: LibrarySnapshot; hierarchy: HierarchyResult | null }) {
  const board = useGraph();
  const [query, setQuery] = useState("");
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [hover, setHover] = useState("");
  const [hoverEdge, setHoverEdge] = useState("");
  const [pick, setPick] = useState(false);
  const [view, setView] = useState({ x: 40, y: 20, scale: 1 });
  const [rubber, setRubber] = useState<{ from: string; x: number; y: number } | null>(null);
  const [rewire, setRewire] = useState<{ id: string; end: "from" | "to"; x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ kind: "node" | "edge"; id: string; x: number; y: number } | null>(null);
  const [note, setNote] = useState(library.llmConfigured ? "模型可用" : "未调用模型。可以手动建图，生成暂不可用。");
  const [busy, setBusy] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rightGesture = useRef<{ linking: boolean } | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setView((current) => ({ ...current, scale: Math.min(2.2, Math.max(0.45, Math.round(current.scale * (event.deltaY > 0 ? 0.92 : 1.08) * 100) / 100)) }));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [full]);

  useEffect(() => {
    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame += 1;
      const current = readGraph();
      if (current.nodes.length > 1) {
        const next = current.nodes.map((node) => ({ ...node }));
        for (let i = 0; i < next.length; i += 1) {
          for (let j = i + 1; j < next.length; j += 1) {
            const a = next[i];
            const b = next[j];
            if (!a || !b) continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dist = Math.hypot(dx, dy) || 0.1;
            if (dist > 260) continue;
            const force = Math.min(3, 80 / dist);
            a.x += (dx / dist) * force;
            a.y += (dy / dist) * force;
            b.x -= (dx / dist) * force;
            b.y -= (dy / dist) * force;
          }
        }
        for (const edge of current.edges) {
          const a = next.find((node) => node.id === edge.from);
          const b = next.find((node) => node.id === edge.to);
          if (!a || !b) continue;
          a.x += (b.x - a.x) * 0.01;
          a.y += (b.y - a.y) * 0.01;
          b.x -= (b.x - a.x) * 0.01;
          b.y -= (b.y - a.y) * 0.01;
        }
        for (const node of next) {
          node.x = Math.min(760, Math.max(48, node.x));
          node.y = Math.min(460, Math.max(48, node.y));
        }
        const latest = readGraph();
        writeGraph({
          edges: latest.edges,
          nodes: latest.nodes.map((node) => {
            const moved = next.find((entry) => entry.id === node.id);
            return moved ? { ...node, x: moved.x, y: moved.y } : node;
          }),
        });
      }
      if (frame < 24) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [board.nodes.length]);

  function world(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - view.x) / view.scale, y: (clientY - rect.top - view.y) / view.scale };
  }

  function nearestNode(point: { x: number; y: number }, skip: string) {
    let best = "";
    let distance = 48;
    for (const node of readGraph().nodes) {
      if (node.id === skip) continue;
      const gap = Math.hypot(node.x - point.x, node.y - point.y);
      if (gap < distance) {
        distance = gap;
        best = node.id;
      }
    }
    return best;
  }

  function addBlank() {
    const node: BoardNode = { id: uid("g"), x: 360 + board.nodes.length * 28, y: 200 + board.nodes.length * 18, title: "新节点", note: "", kind: "blank", ref: "", url: "" };
    writeGraph({ ...board, nodes: [...board.nodes, node] });
    setSelected({ kind: "node", id: node.id });
  }

  function addItem(id: string) {
    const item = library.items.find((entry) => entry.id === id);
    if (!item || board.nodes.some((node) => node.ref === item.id)) return;
    const node: BoardNode = { id: uid("g"), x: 280 + board.nodes.length * 24, y: 160, title: item.title, note: "", kind: "item", ref: item.id, url: item.url };
    writeGraph({ ...board, nodes: [...board.nodes, node] });
    setSelected({ kind: "node", id: node.id });
  }

  function patchNode(id: string, patch: Partial<BoardNode>) {
    const current = readGraph();
    writeGraph({ ...current, nodes: current.nodes.map((node) => (node.id === id ? { ...node, ...patch } : node)) });
  }

  function patchEdge(id: string, patch: Partial<GraphEdge>) {
    const current = readGraph();
    writeGraph({ ...current, edges: current.edges.map((edge) => (edge.id === id ? { ...edge, ...patch } : edge)) });
  }

  function setIncidentStyle(id: string, style: LineStyle) {
    const current = readGraph();
    writeGraph({ ...current, edges: current.edges.map((edge) => (edge.from === id || edge.to === id ? { ...edge, style } : edge)) });
  }

  function beginRight(nodeId: string, event: React.PointerEvent) {
    const origin = view;
    const toWorld = (clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return { x: (clientX - rect.left - origin.x) / origin.scale, y: (clientY - rect.top - origin.y) / origin.scale };
    };
    const startX = event.clientX;
    const startY = event.clientY;
    const state = { linking: false };
    rightGesture.current = state;
    const arm = () => {
      state.linking = true;
      const point = toWorld(startX, startY);
      setRubber({ from: nodeId, x: point.x, y: point.y });
    };
    const timer = window.setTimeout(arm, 340);
    const move = (ev: PointerEvent) => {
      if (!state.linking && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) arm();
      if (!state.linking) return;
      const point = toWorld(ev.clientX, ev.clientY);
      setRubber({ from: nodeId, x: point.x, y: point.y });
    };
    const up = (ev: PointerEvent) => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (state.linking) {
        const hit = nearestNode(toWorld(ev.clientX, ev.clientY), nodeId);
        if (hit) {
          const current = readGraph();
          const exists = current.edges.some((edge) => edge.from === nodeId && edge.to === hit);
          if (!exists) writeGraph({ ...current, edges: [...current.edges, { id: uid("e"), from: nodeId, to: hit, note: "", style: "solid" }] });
        }
        setRubber(null);
        window.setTimeout(() => {
          if (rightGesture.current === state) rightGesture.current = null;
        }, 0);
        return;
      }
      setMenu({ kind: "node", id: nodeId, x: ev.clientX, y: ev.clientY });
      setSelected({ kind: "node", id: nodeId });
      window.setTimeout(() => {
        if (rightGesture.current === state) rightGesture.current = null;
      }, 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  async function generate() {
    if (!library.llmConfigured) {
      setNote("未调用模型。可以手动建图，生成暂不可用。");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/logic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "graph" }),
      });
      const data = (await response.json()) as { label?: string; graph?: { nodes?: { ref?: string }[]; edges?: { from?: string; to?: string }[] } | null };
      setNote(data.label || "未生成");
      const raw = data.graph;
      if (!raw?.nodes) return;
      const created: BoardNode[] = [];
      const byRef = new Map<string, string>();
      raw.nodes.forEach((node, index) => {
        const item = library.items.find((entry) => entry.id === node.ref);
        if (!item || !node.ref) return;
        const id = uid("g");
        const angle = (index / Math.max(raw.nodes?.length ?? 1, 1)) * Math.PI * 2;
        created.push({ id, x: 420 + Math.cos(angle) * 160, y: 260 + Math.sin(angle) * 120, title: item.title, note: "", kind: "item", ref: item.id, url: item.url });
        byRef.set(node.ref, id);
      });
      const createdEdges = (raw.edges ?? []).flatMap((edge) => {
        const from = byRef.get(edge.from ?? "");
        const to = byRef.get(edge.to ?? "");
        return from && to ? [{ id: uid("e"), from, to, note: "", style: "solid" as const }] : [];
      });
      writeGraph({ nodes: [...board.nodes, ...created], edges: [...board.edges, ...createdEdges] });
    } catch {
      setNote("模型调用失败，未生成");
    } finally {
      setBusy(false);
    }
  }

  const picked = board.nodes.find((node) => selected?.kind === "node" && node.id === selected.id);
  const menuNode = board.nodes.find((node) => menu?.kind === "node" && node.id === menu.id);
  const menuEdge = board.edges.find((edge) => menu?.kind === "edge" && edge.id === menu.id);
  const field = "mt-1 block h-8 w-full rounded-lg border border-[var(--line)] bg-transparent px-2";

  return (
    <div className={full ? "fixed inset-0 z-[60] flex flex-col bg-[var(--panel)] p-4" : "flex flex-1 flex-col gap-3"}>
      <SearchField value={query} onChange={setQuery} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="pill" onClick={addBlank}>
          新建节点
        </button>
        <button type="button" className="pill" aria-pressed={pick} onClick={() => setPick((current) => !current)}>
          加入收藏条目
        </button>
        <button type="button" className="pill" disabled={!library.llmConfigured || busy} onClick={() => void generate()}>
          {busy ? "生成中…" : "生成"}
        </button>
        <span className="text-xs text-[var(--muted)]">{note}</span>
      </div>
      {pick && <ItemPicker library={library} hierarchy={hierarchy} taken={new Set(board.nodes.map((node) => node.ref).filter(Boolean))} onPick={addItem} />}
      {query.trim() && board.nodes.every((node) => !includesText(node.title, query) && !includesText(node.note, query)) && <p className="text-sm text-[var(--muted)]">没有匹配的内容</p>}
      <div
        ref={stageRef}
        className="module relative min-h-[32rem] flex-1 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)]"
        onContextMenu={(event) => event.preventDefault()}
      >
        <svg width="1100" height="640" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}>
          {board.edges.map((edge) => {
            const from = board.nodes.find((node) => node.id === edge.from);
            const to = board.nodes.find((node) => node.id === edge.to);
            if (!from || !to) return null;
            const shown = !query.trim() || ((includesText(from.title, query) || includesText(from.note, query)) && (includesText(to.title, query) || includesText(to.note, query)));
            const dragging = rewire?.id === edge.id;
            const x1 = dragging && rewire.end === "from" ? rewire.x : from.x;
            const y1 = dragging && rewire.end === "from" ? rewire.y : from.y;
            const x2 = dragging && rewire.end === "to" ? rewire.x : to.x;
            const y2 = dragging && rewire.end === "to" ? rewire.y : to.y;
            const active = hoverEdge === edge.id || (selected?.kind === "edge" && selected.id === edge.id);
            const start = along({ x: x1, y: y1 }, { x: x2, y: y2 }, 26);
            const end = along({ x: x2, y: y2 }, { x: x1, y: y1 }, 26);
            return (
              <g key={edge.id} opacity={shown ? 1 : 0.15}>
                <line
                  data-edge={edge.id}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="transparent"
                  strokeWidth="14"
                  onPointerEnter={() => setHoverEdge(edge.id)}
                  onPointerLeave={() => setHoverEdge("")}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenu({ kind: "edge", id: edge.id, x: event.clientX, y: event.clientY });
                    setSelected({ kind: "edge", id: edge.id });
                  }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.stopPropagation();
                    const point = world(event.clientX, event.clientY);
                    const dFrom = Math.hypot(point.x - from.x, point.y - from.y);
                    const dTo = Math.hypot(point.x - to.x, point.y - to.y);
                    const endName = dFrom <= dTo ? "from" : "to";
                    setSelected({ kind: "edge", id: edge.id });
                    if (Math.min(dFrom, dTo) > 28) return;
                    const origin = view;
                    const toWorld = (clientX: number, clientY: number) => {
                      const rect = stageRef.current?.getBoundingClientRect();
                      if (!rect) return { x: 0, y: 0 };
                      return { x: (clientX - rect.left - origin.x) / origin.scale, y: (clientY - rect.top - origin.y) / origin.scale };
                    };
                    setRewire({ id: edge.id, end: endName, x: point.x, y: point.y });
                    const move = (ev: PointerEvent) => {
                      const at = toWorld(ev.clientX, ev.clientY);
                      setRewire({ id: edge.id, end: endName, x: at.x, y: at.y });
                    };
                    const up = (ev: PointerEvent) => {
                      window.removeEventListener("pointermove", move);
                      window.removeEventListener("pointerup", up);
                      setRewire(null);
                      const at = toWorld(ev.clientX, ev.clientY);
                      const skip = endName === "from" ? edge.to : edge.from;
                      const hit = nearestNode(at, skip);
                      if (!hit) return;
                      const nextFrom = endName === "from" ? hit : edge.from;
                      const nextTo = endName === "to" ? hit : edge.to;
                      const latest = readGraph();
                      if (latest.edges.some((entry) => entry.id !== edge.id && entry.from === nextFrom && entry.to === nextTo)) return;
                      writeGraph({ ...latest, edges: latest.edges.map((entry) => (entry.id === edge.id ? { ...entry, from: nextFrom, to: nextTo } : entry)) });
                    };
                    window.addEventListener("pointermove", move);
                    window.addEventListener("pointerup", up);
                  }}
                />
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={active ? 2.4 : 1.6} strokeDasharray={edge.style === "dashed" ? "7 5" : undefined} className="pointer-events-none text-[var(--ink)]" />
                {active && (
                  <>
                    <circle cx={start.x} cy={start.y} r="5" className="pointer-events-none fill-[var(--press)]" />
                    <circle cx={end.x} cy={end.y} r="5" className="pointer-events-none fill-[var(--press)]" />
                  </>
                )}
              </g>
            );
          })}
          {rubber && board.nodes.some((node) => node.id === rubber.from) && (
            <line
              x1={board.nodes.find((node) => node.id === rubber.from)?.x}
              y1={board.nodes.find((node) => node.id === rubber.from)?.y}
              x2={rubber.x}
              y2={rubber.y}
              stroke="currentColor"
              strokeWidth="1.6"
              className="pointer-events-none text-[var(--press)]"
            />
          )}
          {board.nodes.map((node) => {
            const shown = !query.trim() || includesText(node.title, query) || includesText(node.note, query);
            return (
              <g
                key={node.id}
                data-node={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                opacity={shown ? 1 : 0.2}
                onPointerEnter={() => setHover(node.id)}
                onPointerLeave={() => setHover("")}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (rightGesture.current?.linking) return;
                  setMenu({ kind: "node", id: node.id, x: event.clientX, y: event.clientY });
                  setSelected({ kind: "node", id: node.id });
                }}
                onPointerDown={(event) => {
                  if (event.button === 2) {
                    event.preventDefault();
                    event.stopPropagation();
                    beginRight(node.id, event);
                    return;
                  }
                  if (event.button !== 0) return;
                  const startX = event.clientX;
                  const startY = event.clientY;
                  const originX = node.x;
                  const originY = node.y;
                  const move = (ev: PointerEvent) => {
                    const next = readGraph();
                    writeGraph({
                      ...next,
                      nodes: next.nodes.map((entry) => (entry.id === node.id ? { ...entry, x: originX + (ev.clientX - startX) / view.scale, y: originY + (ev.clientY - startY) / view.scale } : entry)),
                    });
                  };
                  const up = () => {
                    window.removeEventListener("pointermove", move);
                    window.removeEventListener("pointerup", up);
                  };
                  window.addEventListener("pointermove", move);
                  window.addEventListener("pointerup", up);
                  setSelected({ kind: "node", id: node.id });
                  setMenu(null);
                }}
              >
                <circle r={hover === node.id || picked?.id === node.id ? 16 : 12} className={picked?.id === node.id ? "fill-[var(--press)]" : "fill-[var(--ink)]"} />
                <text x="18" y="4" className="fill-[var(--ink)] text-[13px]">
                  {node.title.slice(0, 16)}
                </text>
              </g>
            );
          })}
        </svg>
        <FullscreenToggle full={full} onToggle={() => setFull((current) => !current)} className="absolute right-3 top-3 z-20" />
        {board.nodes.length === 0 && <p className="absolute left-4 top-4 text-sm text-[var(--muted)]">还没有节点。可以新建、从收藏加入，或在配置模型后生成。</p>}
      </div>
      {picked && (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <label>
            标题
            <input value={picked.title} onChange={(event) => patchNode(picked.id, { title: event.target.value })} className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3" />
          </label>
          <label>
            备注
            <input value={picked.note} onChange={(event) => patchNode(picked.id, { note: event.target.value })} className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3" />
          </label>
          <ZhihuLink url={picked.url} />
          <button
            type="button"
            className="tap justify-self-start rounded px-2 py-1 text-xs text-[var(--muted)]"
            onClick={() => {
              const current = readGraph();
              writeGraph({
                nodes: current.nodes.filter((node) => node.id !== picked.id),
                edges: current.edges.filter((edge) => edge.from !== picked.id && edge.to !== picked.id),
              });
              setSelected(null);
            }}
          >
            删除节点
          </button>
        </div>
      )}
      <p className="text-xs text-[var(--muted)]">在节点上长按右键拉出直线，松手落到另一个节点即连上。点按右键打开设置。拖线的端点可以改接。滚轮只缩放这张图。</p>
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
            <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1 text-xs" onClick={() => setIncidentStyle(menuNode.id, "solid")}>
              实线
            </button>
            <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1 text-xs" onClick={() => setIncidentStyle(menuNode.id, "dashed")}>
              虚线
            </button>
          </div>
          <button
            type="button"
            className="tap mt-3 rounded px-2 py-1 text-xs text-[var(--muted)]"
            onClick={() => {
              const current = readGraph();
              writeGraph({
                nodes: current.nodes.filter((node) => node.id !== menuNode.id),
                edges: current.edges.filter((edge) => edge.from !== menuNode.id && edge.to !== menuNode.id),
              });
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
              const current = readGraph();
              writeGraph({ ...current, edges: current.edges.filter((edge) => edge.id !== menuEdge.id) });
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
