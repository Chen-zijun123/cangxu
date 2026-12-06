"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { includesText, SearchField } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import { EMPTY_GRAPH, GRAPH_KEY, readGraph, subscribeKey, uid, writeGraph, type BoardNode } from "@/lib/board-store";

import type { LibrarySnapshot } from "@/lib/types";

function subscribeGraph(onChange: () => void) {
  return subscribeKey(GRAPH_KEY, onChange);
}

function useGraph() {
  return useSyncExternalStore(subscribeGraph, readGraph, () => EMPTY_GRAPH);
}

export function GraphView({ library }: { library: LibrarySnapshot }) {
  const board = useGraph();
  const [query, setQuery] = useState("");
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState("");
  const [hover, setHover] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkFrom, setLinkFrom] = useState("");
  const [pick, setPick] = useState(false);
  const [view, setView] = useState({ x: 40, y: 20, scale: 1 });
  const [note, setNote] = useState(library.llmConfigured ? "模型可用" : "未调用模型。可以手动建图，生成暂不可用。");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stage = document.getElementById("graph-stage");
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
        writeGraph({ nodes: next, edges: current.edges });
      }
      if (frame < 24) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [board.nodes.length]);

  function addBlank() {
    const node: BoardNode = { id: uid("g"), x: 360 + board.nodes.length * 28, y: 200 + board.nodes.length * 18, title: "新节点", note: "", kind: "blank", ref: "", url: "" };
    writeGraph({ ...board, nodes: [...board.nodes, node] });
    setSelected(node.id);
  }

  function addItem(id: string) {
    const item = library.items.find((entry) => entry.id === id);
    if (!item) return;
    const node: BoardNode = { id: uid("g"), x: 280 + board.nodes.length * 24, y: 160, title: item.title, note: "", kind: "item", ref: item.id, url: item.url };
    writeGraph({ ...board, nodes: [...board.nodes, node] });
    setPick(false);
    setSelected(node.id);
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
        return from && to ? [{ id: uid("e"), from, to, note: "" }] : [];
      });
      writeGraph({ nodes: [...board.nodes, ...created], edges: [...board.edges, ...createdEdges] });
    } catch {
      setNote("模型调用失败，未生成");
    } finally {
      setBusy(false);
    }
  }

  const picked = board.nodes.find((node) => node.id === selected);

  return (
    <div className={full ? "fixed inset-0 z-[60] flex flex-col bg-[var(--panel)] p-4" : "flex flex-1 flex-col gap-3"}>
      <SearchField value={query} onChange={setQuery} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="pill" onClick={addBlank}>
          新建节点
        </button>
        <button type="button" className="pill" onClick={() => setPick((current) => !current)}>
          加入收藏条目
        </button>
        <button type="button" className="pill" disabled={!library.llmConfigured || busy} onClick={() => void generate()}>
          {busy ? "生成中…" : "生成"}
        </button>
        <button
          type="button"
          className="pill"
          aria-pressed={linking}
          onClick={() => {
            setLinking((current) => !current);
            setLinkFrom("");
          }}
        >
          {linking ? "取消连线" : "连线"}
        </button>
        <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1 text-xs" onClick={() => setFull((current) => !current)}>
          {full ? "退出全屏" : "全屏"}
        </button>
        <span className="text-xs text-[var(--muted)]">{note}</span>
      </div>
      {pick && (
        <select className="h-10 max-w-md rounded-xl border border-[var(--line)] bg-transparent px-2 text-sm" defaultValue="" onChange={(event) => addItem(event.target.value)}>
          <option value="">选择一条收藏</option>
          {library.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title.slice(0, 42)}
            </option>
          ))}
        </select>
      )}
      {query.trim() && board.nodes.every((node) => !includesText(node.title, query) && !includesText(node.note, query)) && <p className="text-sm text-[var(--muted)]">没有匹配的内容</p>}
      <div id="graph-stage" className="module relative min-h-[32rem] flex-1 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)]">
        <svg width="1100" height="640" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}>
          {board.edges.map((edge) => {
            const from = board.nodes.find((node) => node.id === edge.from);
            const to = board.nodes.find((node) => node.id === edge.to);
            if (!from || !to) return null;
            const shown = !query.trim() || ((includesText(from.title, query) || includesText(from.note, query)) && (includesText(to.title, query) || includesText(to.note, query)));
            return (
              <line key={edge.id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="currentColor" strokeWidth="1.6" className="text-[var(--muted)]" opacity={shown ? 1 : 0.15} />
            );
          })}
          {board.nodes.map((node) => {
            const shown = !query.trim() || includesText(node.title, query) || includesText(node.note, query);
            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                opacity={shown ? 1 : 0.2}
                onPointerEnter={() => setHover(node.id)}
                onPointerLeave={() => setHover("")}
                onPointerDown={(event) => {
                  if (linking) {
                    if (!linkFrom) {
                      setLinkFrom(node.id);
                      return;
                    }
                    if (linkFrom !== node.id) writeGraph({ ...board, edges: [...board.edges, { id: uid("e"), from: linkFrom, to: node.id, note: "" }] });
                    setLinkFrom("");
                    setLinking(false);
                    return;
                  }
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
                  setSelected(node.id);
                }}
              >
                <circle r={hover === node.id || selected === node.id ? 16 : 12} className={selected === node.id ? "fill-[var(--press)]" : "fill-[var(--ink)]"} />
                <text x="18" y="4" className="fill-[var(--ink)] text-[13px]">
                  {node.title.slice(0, 16)}
                </text>
              </g>
            );
          })}
        </svg>
        {board.nodes.length === 0 && <p className="absolute left-4 top-4 text-sm text-[var(--muted)]">还没有节点。可以新建、从收藏加入，或在配置模型后生成。</p>}
      </div>
      {picked && (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <label>
            标题
            <input
              value={picked.title}
              onChange={(event) => writeGraph({ ...board, nodes: board.nodes.map((node) => (node.id === picked.id ? { ...node, title: event.target.value } : node)) })}
              className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3"
            />
          </label>
          <label>
            备注
            <input
              value={picked.note}
              onChange={(event) => writeGraph({ ...board, nodes: board.nodes.map((node) => (node.id === picked.id ? { ...node, note: event.target.value } : node)) })}
              className="mt-1 block h-9 w-full rounded-xl border border-[var(--line)] bg-transparent px-3"
            />
          </label>
          <ZhihuLink url={picked.url} />
          <button
            type="button"
            className="tap justify-self-start rounded px-2 py-1 text-xs text-[var(--muted)]"
            onClick={() => {
              writeGraph({
                nodes: board.nodes.filter((node) => node.id !== picked.id),
                edges: board.edges.filter((edge) => edge.from !== picked.id && edge.to !== picked.id),
              });
              setSelected("");
            }}
          >
            删除节点
          </button>
        </div>
      )}
      <p className="text-xs text-[var(--muted)]">拖动节点。点「连线」后再点两个节点，会连一条直线。滚轮只缩放这张图。</p>
    </div>
  );
}
