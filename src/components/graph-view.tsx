"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

type Kind = "topic" | "folder" | "item";

type GraphNode = {
  id: string;
  kind: Kind;
  label: string;
  x: number;
  y: number;
};

type GraphEdge = {
  from: string;
  to: string;
  hierarchy: boolean;
};

function buildGraph(library: LibrarySnapshot, hierarchy: HierarchyResult | null) {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const cx = 0;
  const cy = 0;
  const folderRadius = 280;
  library.folders.forEach((folder, index) => {
    const angle = (index / Math.max(library.folders.length, 1)) * Math.PI * 2 - Math.PI / 2;
    nodes.push({
      id: `f:${folder.urlToken}`,
      kind: "folder",
      label: folder.displayName,
      x: cx + Math.cos(angle) * folderRadius,
      y: cy + Math.sin(angle) * folderRadius,
    });
  });
  const grouped = new Map<string, number>();
  library.items.forEach((item) => {
    const token = item.memberships[0]?.folderToken ?? "";
    const slot = grouped.get(token) ?? 0;
    grouped.set(token, slot + 1);
    const folder = nodes.find((node) => node.id === `f:${token}`);
    const angle = slot * 0.9;
    const distance = 54 + (slot % 4) * 16;
    nodes.push({
      id: `i:${item.id}`,
      kind: "item",
      label: item.title,
      x: (folder?.x ?? cx) + Math.cos(angle) * distance,
      y: (folder?.y ?? cy) + Math.sin(angle) * distance,
    });
    for (const membership of item.memberships) {
      edges.push({ from: `f:${membership.folderToken}`, to: `i:${item.id}`, hierarchy: false });
    }
  });
  hierarchy?.topics.forEach((topic, index) => {
    const angle = (index / Math.max(hierarchy.topics.length, 1)) * Math.PI * 2 + Math.PI / 4;
    nodes.push({
      id: `t:${topic.id}`,
      kind: "topic",
      label: topic.title,
      x: cx + Math.cos(angle) * 460,
      y: cy + Math.sin(angle) * 460,
    });
    for (const token of topic.folderTokens) {
      edges.push({ from: `t:${topic.id}`, to: `f:${token}`, hierarchy: true });
    }
  });
  return { nodes, edges };
}

export function GraphView({ library, hierarchy }: { library: LibrarySnapshot; hierarchy: HierarchyResult | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const graph = useMemo(() => buildGraph(library, hierarchy), [library, hierarchy]);
  const view = useRef({ x: 0, y: 0, scale: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [hover, setHover] = useState("");
  const [size, setSize] = useState({ width: 800, height: 560 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const next = view.current.scale * (event.deltaY > 0 ? 0.9 : 1.1);
      view.current.scale = Math.min(2.6, Math.max(0.35, next));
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
      setSize({ width: Math.max(320, rect.width), height: 560 });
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
    const styles = getComputedStyle(document.documentElement);
    const panel = styles.getPropertyValue("--panel").trim() || "#191a23";
    const text = styles.getPropertyValue("--foreground").trim() || "#f3f3f7";
    const muted = styles.getPropertyValue("--muted-foreground").trim() || "#9a9caa";
    const accent = styles.getPropertyValue("--primary").trim() || "#8d7cf8";
    const mint = styles.getPropertyValue("--mint").trim() || "#55c8b2";
    const border = styles.getPropertyValue("--border").trim() || "rgba(243,243,247,.2)";
    context.clearRect(0, 0, size.width, size.height);
    context.fillStyle = panel;
    context.fillRect(0, 0, size.width, size.height);
    context.save();
    context.translate(size.width / 2 + view.current.x, size.height / 2 + view.current.y);
    context.scale(view.current.scale, view.current.scale);
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    context.lineWidth = 1;
    for (const edge of graph.edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) continue;
      context.strokeStyle = edge.hierarchy ? accent : border;
      context.globalAlpha = edge.hierarchy ? 0.9 : 0.65;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
    }
    context.globalAlpha = 1;
    for (const node of graph.nodes) {
      const radius = node.kind === "topic" ? 9 : node.kind === "folder" ? 7 : 3.5;
      context.beginPath();
      context.fillStyle = node.kind === "topic" ? mint : node.kind === "folder" ? accent : muted;
      context.arc(node.x, node.y, radius, 0, Math.PI * 2);
      context.fill();
      if (node.kind !== "item" || node.label === hover) {
        context.fillStyle = text;
        context.font = node.kind === "item" ? "12px sans-serif" : "13px sans-serif";
        context.fillText(node.label.slice(0, node.kind === "item" ? 18 : 12), node.x + radius + 4, node.y + 4);
      }
    }
    context.restore();
  }, [graph, hover, size]);

  function toWorld(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left - size.width / 2 - view.current.x) / view.current.scale;
    const y = (clientY - rect.top - size.height / 2 - view.current.y) / view.current.scale;
    return { x, y };
  }

  function redraw() {
    setSize((current) => ({ ...current }));
  }

  if (library.folders.length === 0 && library.items.length === 0) {
    return <p className="text-sm text-muted-foreground">没有可以画成图谱的收藏夹或条目。</p>;
  }

  return (
    <div className="space-y-3">
      <div ref={wrapRef} className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)]">
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height, cursor: "grab" }}
          aria-label="知识图谱"
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, vx: view.current.x, vy: view.current.y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current) {
              view.current.x = drag.current.vx + event.clientX - drag.current.x;
              view.current.y = drag.current.vy + event.clientY - drag.current.y;
              redraw();
              return;
            }
            const point = toWorld(event.clientX, event.clientY);
            const found = graph.nodes.find((node) => (node.x - point.x) ** 2 + (node.y - point.y) ** 2 < 140);
            setHover(found?.label ?? "");
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{hover ? `当前：${hover}` : "把指针移到节点上看标题。"}</p>
    </div>
  );
}
