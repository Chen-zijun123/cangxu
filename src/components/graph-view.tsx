"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { includesText, SearchField } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import { formatShanghai } from "@/lib/time";
import type { LibrarySnapshot } from "@/lib/types";

type SimNode = {
  id: string;
  kind: "folder" | "item";
  label: string;
  url: string;
  summary: string;
  time: number | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  folderId: string;
};

const COLORS = ["#5c6b73", "#8d6a56", "#6d7a55", "#7a6278", "#4f6d7a", "#8a7350", "#6a6158", "#3f6f6a"];

function folderShown(node: SimNode, nodes: SimNode[], query: string) {
  if (node.kind !== "folder") return false;
  if (!query.trim()) return true;
  if (includesText(node.label, query) || includesText(node.summary, query)) return true;
  return nodes.some(
    (item) => item.kind === "item" && item.folderId === node.folderId && (includesText(item.label, query) || includesText(item.summary, query)),
  );
}

function placeOpenedItems(nodes: SimNode[], openedFolder: string, itemPage: number, query: string) {
  const folderNode = nodes.find((node) => node.kind === "folder" && node.folderId === openedFolder);
  if (folderNode && !folderShown(folderNode, nodes, query)) return new Set<string>();
  const pageItems = nodes
    .filter((node) => node.kind === "item" && node.folderId === openedFolder)
    .filter((node) => !query.trim() || includesText(node.label, query) || includesText(node.summary, query))
    .slice(itemPage * 5, itemPage * 5 + 5);
  if (folderNode) {
    const span = Math.hypot(folderNode.x, folderNode.y) || 1;
    pageItems.forEach((node, index) => {
      node.x = folderNode.x + (folderNode.x / span) * 170;
      node.y = folderNode.y + (folderNode.y / span) * 36 + (index - (pageItems.length - 1) / 2) * 48;
    });
  }
  return new Set(pageItems.map((node) => node.id));
}

function build(library: LibrarySnapshot): { nodes: SimNode[]; edges: [string, string][] } {
  const nodes: SimNode[] = [];
  const edges: [string, string][] = [];
  library.folders.forEach((folder, index) => {
    const angle = (index / Math.max(library.folders.length, 1)) * Math.PI * 2;
    nodes.push({
      id: `f:${folder.urlToken}`,
      kind: "folder",
      label: folder.displayName,
      url: folder.url,
      summary: folder.description,
      time: null,
      x: Math.cos(angle) * 250,
      y: Math.sin(angle) * 250,
      vx: 0,
      vy: 0,
      color: COLORS[index % COLORS.length] ?? "#5c6b73",
      folderId: folder.urlToken,
    });
  });
  const slot = new Map<string, number>();
  for (const item of library.items) {
    const token = item.memberships[0]?.folderToken ?? "";
    const count = slot.get(token) ?? 0;
    slot.set(token, count + 1);
    const folder = nodes.find((node) => node.id === `f:${token}`);
    const angle = count * 0.7;
    nodes.push({
      id: `i:${item.id}`,
      kind: "item",
      label: item.title,
      url: item.url,
      summary: item.summary,
      time: item.createdAt,
      x: (folder?.x ?? 0) + Math.cos(angle) * 48,
      y: (folder?.y ?? 0) + Math.sin(angle) * 48,
      vx: 0,
      vy: 0,
      color: folder?.color ?? "#8a8478",
      folderId: token,
    });
    for (const membership of item.memberships) {
      edges.push([`f:${membership.folderToken}`, `i:${item.id}`]);
    }
  }
  return { nodes, edges };
}

export function GraphView({ library }: { library: LibrarySnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const graph = useMemo(() => build(library), [library]);
  const view = useRef({ x: 0, y: 0, scale: 0.86 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [hover, setHover] = useState("");
  const [selected, setSelected] = useState("");
  const [openedFolder, setOpenedFolder] = useState("");
  const [itemPage, setItemPage] = useState(0);
  const [full, setFull] = useState(false);
  const [query, setQuery] = useState("");
  const [size, setSize] = useState({ width: 860, height: 560 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      view.current.scale = Math.min(2.4, Math.max(0.45, view.current.scale * (event.deltaY > 0 ? 0.9 : 1.1)));
      setSize((current) => ({ ...current }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new ResizeObserver(() => {
      const rect = wrap.getBoundingClientRect();
      setSize({ width: Math.max(320, Math.round(rect.width)), height: Math.max(420, Math.round(rect.height)) });
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = size.width * ratio;
    canvas.height = size.height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const light = document.documentElement.dataset.mode !== "dark";
    context.fillStyle = light ? "#f7f6f2" : "#1c1b18";
    context.fillRect(0, 0, size.width, size.height);
    const nodes = graph.nodes;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const visibleIds = placeOpenedItems(nodes, openedFolder, itemPage, query);
    const visible = (node: SimNode) => (node.kind === "folder" && folderShown(node, nodes, query)) || visibleIds.has(node.id);
    const focus = nodes.find((node) => node.id === hover);
    const related = new Set<string>();
    if (focus) {
      related.add(focus.id);
      for (const [from, to] of graph.edges) {
        if (from === focus.id) related.add(to);
        if (to === focus.id) related.add(from);
      }
    }
    context.save();
    context.translate(size.width / 2 + view.current.x, size.height / 2 + view.current.y);
    context.scale(view.current.scale, view.current.scale);
    for (const [from, to] of graph.edges) {
      const a = byId.get(from);
      const b = byId.get(to);
      if (!a || !b) continue;
      if (!visible(a) || !visible(b)) continue;
      const hot = !focus || (related.has(a.id) && related.has(b.id));
      context.strokeStyle = hot ? "#8a8175" : "#ddd8d0";
      context.globalAlpha = hot ? 0.9 : 0.25;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    context.globalAlpha = 1;
    for (const node of nodes) {
      if (!visible(node)) continue;
      const hot = !focus || related.has(node.id);
      context.globalAlpha = hot ? 1 : 0.2;
      context.beginPath();
      context.fillStyle = node.color;
      context.arc(node.x, node.y, node.kind === "folder" ? 8 : 4.5, 0, Math.PI * 2);
      context.fill();
      const showLabel = node.kind === "folder" || visibleIds.has(node.id);
      if (!showLabel) continue;
      const text = node.label.length > 16 ? `${node.label.slice(0, 16)}…` : node.label;
      const span = Math.hypot(node.x, node.y) || 1;
      const ox = node.x / span;
      const oy = node.y / span;
      context.font = node.kind === "folder" ? "13px sans-serif" : "12px sans-serif";
      context.lineWidth = 4;
      context.strokeStyle = light ? "#f7f6f2" : "#1c1b18";
      context.textAlign = ox < -0.15 ? "right" : "left";
      context.textBaseline = "middle";
      const labelX = node.x + ox * 16;
      const labelY = node.y + oy * 4;
      context.strokeText(text, labelX, labelY);
      context.fillStyle = light ? "#1c1b19" : "#f4f1ea";
      context.fillText(text, labelX, labelY);
    }
    context.restore();
  }, [graph, hover, selected, size, openedFolder, itemPage, query]);

  function world(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - size.width / 2 - view.current.x) / view.current.scale,
      y: (clientY - rect.top - size.height / 2 - view.current.y) / view.current.scale,
    };
  }

  const picked = graph.nodes.find((node) => node.id === selected);

  if (library.folders.length === 0) return <p className="text-sm text-[var(--muted)]">没有可以连成图的收藏。</p>;

  const openedCount = graph.nodes.filter(
    (node) =>
      node.kind === "item" &&
      node.folderId === openedFolder &&
      (!query.trim() || includesText(node.label, query) || includesText(node.summary, query)),
  ).length;
  const shownFolders = graph.nodes.filter((node) => folderShown(node, graph.nodes, query)).length;
  const itemPages = Math.max(1, Math.ceil(openedCount / 5));

  return (
    <div className={full ? "fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[var(--panel)] p-4" : "flex flex-1 flex-col gap-3"}>
      <SearchField value={query} onChange={setQuery} />
      {query.trim() && shownFolders === 0 && <p className="text-sm text-[var(--muted)]">没有匹配的内容</p>}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <p>默认只显示收藏夹。点一个夹，旁边最多展开 5 条，避免标题叠在一起。</p>
        <div className="flex items-center gap-2">
          {openedFolder && itemPages > 1 && (
            <>
              <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1" disabled={itemPage <= 0} onClick={() => setItemPage((current) => current - 1)}>
                上一批
              </button>
              <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1" disabled={itemPage >= itemPages - 1} onClick={() => setItemPage((current) => current + 1)}>
                下一批
              </button>
            </>
          )}
          <button type="button" className="tap rounded border border-[var(--line)] px-2 py-1" onClick={() => setFull((current) => !current)}>
            {full ? "退出全屏" : "全屏"}
          </button>
        </div>
      </div>
      <div ref={wrapRef} className={`module relative min-h-[28rem] overflow-hidden rounded-2xl border border-[var(--line)] ${full ? "min-h-0 flex-1" : "flex-1"}`}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{ cursor: "grab" }}
          aria-label="知识图谱"
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, vx: view.current.x, vy: view.current.y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current) {
              view.current.x = drag.current.vx + event.clientX - drag.current.x;
              view.current.y = drag.current.vy + event.clientY - drag.current.y;
              setSize((current) => ({ ...current }));
              return;
            }
            const point = world(event.clientX, event.clientY);
            const visibleIds = placeOpenedItems(graph.nodes, openedFolder, itemPage, query);
            const found = graph.nodes.find(
              (node) =>
                ((node.kind === "folder" && folderShown(node, graph.nodes, query)) || visibleIds.has(node.id)) &&
                (node.x - point.x) ** 2 + (node.y - point.y) ** 2 < (node.kind === "folder" ? 220 : 120),
            );
            setHover(found?.id ?? "");
          }}
          onPointerUp={(event) => {
            const moved = drag.current && Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) > 4;
            drag.current = null;
            if (moved) return;
            const point = world(event.clientX, event.clientY);
            const visibleIds = placeOpenedItems(graph.nodes, openedFolder, itemPage, query);
            const found = graph.nodes.find(
              (node) =>
                ((node.kind === "folder" && folderShown(node, graph.nodes, query)) || visibleIds.has(node.id)) &&
                (node.x - point.x) ** 2 + (node.y - point.y) ** 2 < (node.kind === "folder" ? 220 : 120),
            );
            if (!found) return;
            setSelected(found.id);
            if (found.kind === "folder") {
              setOpenedFolder((current) => (current === found.folderId ? "" : found.folderId));
              setItemPage(0);
            }
          }}
        />
      </div>
      {picked && (
        <article className="rounded-2xl border border-[var(--line)] px-4 py-3 text-sm">
          <h3 className="font-medium">{picked.label}</h3>
          {picked.summary.trim() ? <p className="mt-2 whitespace-pre-wrap leading-7 text-[var(--muted)]">{picked.summary}</p> : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[var(--muted)]">
            <ZhihuLink url={picked.url} />
            <span>{picked.time == null ? "" : formatShanghai(picked.time)}</span>
          </div>
        </article>
      )}
    </div>
  );
}
