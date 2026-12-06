"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { SearchField } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import { formatShanghai } from "@/lib/time";
import type { HierarchyResult, LibraryItem, LibrarySnapshot } from "@/lib/types";

type MindNode = {
  id: string;
  label: string;
  url: string;
  summary: string;
  children: MindNode[];
};

type Placed = {
  id: string;
  label: string;
  url: string;
  summary: string;
  x: number;
  y: number;
  parentX: number;
  parentY: number;
  hasChildren: boolean;
  expanded: boolean;
};

const NODE_W = 168;
const NODE_H = 40;
const GAP_X = 56;
const GAP_Y = 14;

function itemsIn(library: LibrarySnapshot, token: string): LibraryItem[] {
  return library.items.filter((item) => item.memberships.some((membership) => membership.folderToken === token));
}

function itemNode(item: LibraryItem): MindNode {
  return { id: item.id, label: item.title, url: item.url, summary: item.summary, children: [] };
}

function buildTree(library: LibrarySnapshot, hierarchy: HierarchyResult): MindNode {
  const folderName = (token: string) => library.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;
  const topics: MindNode[] = hierarchy.topics.map((topic) => {
    if (topic.relation === "ladder") {
      const children = topic.chain
        .map((step) => library.items.find((item) => item.id === step.itemId))
        .filter((item): item is LibraryItem => Boolean(item))
        .map(itemNode);
      const aside = topic.asideItemIds
        .map((id) => library.items.find((item) => item.id === id))
        .filter((item): item is LibraryItem => Boolean(item))
        .map(itemNode);
      return { id: topic.id, label: topic.title, url: "", summary: topic.summary, children: [...children, ...aside] };
    }
    return {
      id: topic.id,
      label: topic.title,
      url: "",
      summary: topic.summary,
      children: topic.folderTokens.map((token) => {
        const folder = library.folders.find((entry) => entry.urlToken === token);
        return {
          id: `folder-${token}`,
          label: folderName(token),
          url: folder?.url ?? "",
          summary: folder?.description ?? "",
          children: itemsIn(library, token).map(itemNode),
        };
      }),
    };
  });
  if (hierarchy.flaggedFolderTokens.length > 0) {
    topics.push({
      id: "flagged",
      label: "未归类",
      url: "",
      summary: "",
      children: hierarchy.flaggedFolderTokens.map((token) => {
        const folder = library.folders.find((entry) => entry.urlToken === token);
        return {
          id: `folder-${token}`,
          label: folderName(token),
          url: folder?.url ?? "",
          summary: folder?.description ?? "",
          children: itemsIn(library, token).map(itemNode),
        };
      }),
    });
  }
  return { id: "root", label: "藏序", url: "", summary: "", children: topics };
}

function measure(node: MindNode, expanded: (id: string) => boolean): number {
  if (!expanded(node.id) || node.children.length === 0) return NODE_H;
  const inner = node.children.reduce((sum, child) => sum + measure(child, expanded), 0);
  return Math.max(NODE_H, inner + GAP_Y * (node.children.length - 1));
}

function findNode(node: MindNode, id: string): MindNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function selfHit(node: MindNode, needle: string) {
  if (!needle) return false;
  return node.label.toLowerCase().includes(needle) || node.summary.toLowerCase().includes(needle);
}

function branchHit(node: MindNode, needle: string): boolean {
  if (selfHit(node, needle)) return true;
  return node.children.some((child) => branchHit(child, needle));
}

function place(
  node: MindNode,
  x: number,
  top: number,
  expanded: (id: string) => boolean,
  parent: { x: number; y: number } | null,
  out: Placed[],
) {
  const height = measure(node, expanded);
  const y = top + height / 2;
  const isOpen = expanded(node.id) && node.children.length > 0;
  out.push({
    id: node.id,
    label: node.label,
    url: node.url,
    summary: node.summary,
    x,
    y,
    parentX: parent?.x ?? x,
    parentY: parent?.y ?? y,
    hasChildren: node.children.length > 0,
    expanded: isOpen,
  });
  if (!isOpen) return;
  let cursor = top;
  for (const child of node.children) {
    const childHeight = measure(child, expanded);
    place(child, x + NODE_W + GAP_X, cursor, expanded, { x, y }, out);
    cursor += childHeight + GAP_Y;
  }
}

export function TreeView({
  library,
  hierarchy,
  error,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  error: string | null;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({ root: true });
  const [selectedId, setSelectedId] = useState("");
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [full, setFull] = useState(false);
  const [mapOpen, setMapOpen] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [query, setQuery] = useState("");
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const tree = useMemo(() => (hierarchy ? buildTree(library, hierarchy) : null), [library, hierarchy]);
  const boardReady = Boolean(tree) && !error;

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const factor = event.deltaY > 0 ? 0.92 : 1.08;
      setScale((current) => Math.min(2.2, Math.max(0.4, Math.round(current * factor * 100) / 100)));
    };
    board.addEventListener("wheel", onWheel, { passive: false });
    return () => board.removeEventListener("wheel", onWheel);
  }, [full, boardReady, mapOpen]);

  if (error) return <p className="text-sm text-[var(--destructive)]">{error}</p>;
  if (!hierarchy || !tree) return <p className="text-sm text-[var(--muted)]">层级还没有整理出来。</p>;

  const needle = query.trim().toLowerCase();
  const anyHit = !needle || branchHit(tree, needle);
  const expanded = (id: string) => {
    if (needle) {
      const node = findNode(tree, id);
      if (node?.children.some((child) => branchHit(child, needle))) return true;
    }
    return open[id] ?? (id === "root" || hierarchy.topics.some((topic) => topic.id === id) || id === "flagged");
  };
  const placed: Placed[] = [];
  place(tree, 0, 0, expanded, null, placed);
  const width = Math.max(...placed.map((node) => node.x)) + NODE_W + 40;
  const height = Math.max(...placed.map((node) => node.y)) + NODE_H;
  const selected = placed.find((node) => node.id === selectedId);

  function toggle(id: string) {
    const current = expanded(id);
    setOpen((state) => ({ ...state, [id]: !current }));
  }

  function zoomBy(factor: number) {
    setScale((current) => Math.min(2.2, Math.max(0.4, Math.round(current * factor * 100) / 100)));
  }

  function focusNode(id: string) {
    if (!tree || !hierarchy) return;
    const nextOpen: Record<string, boolean> = { ...open, root: true };
    function walk(node: MindNode, parents: string[]): boolean {
      if (node.id === id) {
        for (const parent of parents) nextOpen[parent] = true;
        return true;
      }
      return node.children.some((child) => walk(child, [...parents, node.id]));
    }
    walk(tree, []);
    setOpen(nextOpen);
    setSelectedId(id);
    const expandedNow = (nodeId: string) =>
      nextOpen[nodeId] ?? (nodeId === "root" || hierarchy.topics.some((topic) => topic.id === nodeId) || nodeId === "flagged");
    const laid: Placed[] = [];
    place(tree, 0, 0, expandedNow, null, laid);
    const node = laid.find((entry) => entry.id === id);
    if (node) setPan({ x: 36 - Math.min(node.x, 280), y: 28 - Math.min(node.y, 180) });
  }

  function Outline({ node, depth }: { node: MindNode; depth: number }) {
    const isOpen = expanded(node.id);
    return (
      <li>
        <div className="flex items-center" style={{ paddingLeft: depth * 12 }}>
          {node.children.length > 0 ? (
            <button type="button" className="w-5 text-xs text-[var(--muted)]" onClick={() => toggle(node.id)} aria-label={isOpen ? "收起" : "展开"}>
              {isOpen ? "▾" : "▸"}
            </button>
          ) : (
            <span className="w-5" />
          )}
          <button
            type="button"
            className={`min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-sm ${selectedId === node.id ? "bg-[var(--panel-raised)]" : ""} ${needle && selfHit(node, needle) ? "font-medium" : ""}`}
            onClick={() => focusNode(node.id)}
          >
            {node.label}
          </button>
        </div>
        {isOpen && node.children.length > 0 && (
          <ul>
            {node.children
              .filter((child) => !needle || branchHit(child, needle))
              .map((child) => (
                <Outline key={child.id} node={child} depth={depth + 1} />
              ))}
          </ul>
        )}
      </li>
    );
  }

  const mapPanel = (
    <div className={full ? "fixed inset-0 z-50 flex flex-col bg-[var(--panel)] p-4" : "flex shrink-0 flex-col"}>
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2 text-sm">
        <div className="flex items-center gap-1">
          <button type="button" className="rounded border border-[var(--line)] px-2 py-0.5 text-xs" onClick={() => zoomBy(0.85)} aria-label="缩小">
            缩小
          </button>
          <span className="w-12 text-center text-xs text-[var(--muted)]">{Math.round(scale * 100)}%</span>
          <button type="button" className="rounded border border-[var(--line)] px-2 py-0.5 text-xs" onClick={() => zoomBy(1.15)} aria-label="放大">
            放大
          </button>
          <button type="button" className="rounded border border-[var(--line)] px-2 py-0.5 text-xs" onClick={() => setFull((current) => !current)}>
            {full ? "退出全屏" : "全屏"}
          </button>
        </div>
      </div>
      <div
        ref={boardRef}
        className={`relative overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] ${full ? "h-[calc(100vh-5.5rem)]" : "h-80 shrink-0"}`}
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          setPan({ x: drag.current.px + event.clientX - drag.current.x, y: drag.current.py + event.clientY - drag.current.y });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <div style={{ width, height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transformOrigin: "0 0" }}>
          <svg width={width} height={height} className="absolute left-0 top-0">
            {placed
              .filter((node) => node.id !== "root")
              .map((node) => {
                const x1 = node.parentX + NODE_W;
                const y1 = node.parentY;
                const x2 = node.x;
                const y2 = node.y;
                return (
                  <path
                    key={node.id}
                    d={`M ${x1} ${y1} C ${x1 + 28} ${y1}, ${x2 - 28} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    className="text-[var(--line)]"
                  />
                );
              })}
          </svg>
          {placed.map((node) => (
            <div key={node.id} className="absolute flex items-center" style={{ left: node.x, top: node.y - NODE_H / 2, width: NODE_W, height: NODE_H }}>
              <button
                type="button"
                title={node.label}
                onClick={() => setSelectedId(node.id)}
                className={`h-full min-w-0 flex-1 truncate rounded-xl border bg-[var(--panel)] px-3 text-left text-sm ${
                  selectedId === node.id || (needle && findNode(tree, node.id) && selfHit(findNode(tree, node.id) as MindNode, needle))
                    ? "border-[var(--ink)]"
                    : "border-[var(--line)]"
                }`}
              >
                {node.label}
              </button>
              {node.hasChildren && (
                <button
                  type="button"
                  aria-label={node.expanded ? "收起" : "展开"}
                  className="ml-1 h-7 w-7 shrink-0 rounded-full border border-[var(--line)] bg-[var(--panel)] text-xs"
                  onClick={() => toggle(node.id)}
                >
                  {node.expanded ? "−" : "+"}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const summaryItem = selected ? library.items.find((item) => item.id === selected.id) : undefined;

  return (
    <div className="flex min-h-[calc(100%+220px)] flex-col gap-3 pb-6">
      <SearchField value={query} onChange={setQuery} />
      {needle && !anyHit && <p className="text-sm text-[var(--muted)]">没有匹配的内容</p>}
      <div>
        <button
          type="button"
          className="pill"
          aria-pressed={mapOpen || full}
          onClick={() => {
            setMapOpen((current) => {
              if (current || full) setFull(false);
              return !(current || full);
            });
          }}
        >
          层级导图
        </button>
      </div>
      {(mapOpen || full) && mapPanel}
      <div className="flex h-96 min-w-0 gap-3">
        {outlineOpen ? (
          <aside className="flex h-full w-64 shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
            <div className="border-b border-[var(--line)] px-3 py-2">
              <button type="button" className="outline-toggle" title="目录" aria-pressed="true" aria-label="收起目录" onClick={() => setOutlineOpen(false)}>
                <svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true">
                  <rect x="1" y="1" width="20" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M7 1.5 V14.5" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </button>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto p-2">
              {needle && !anyHit ? <li className="px-1 py-2 text-sm text-[var(--muted)]">没有匹配的内容</li> : <Outline node={tree} depth={0} />}
            </ul>
          </aside>
        ) : (
          <button type="button" className="outline-toggle self-start" title="目录" aria-pressed="false" aria-label="展开目录" onClick={() => setOutlineOpen(true)}>
            <svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true">
              <rect x="1" y="1" width="20" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M7 1.5 V14.5" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
        )}
        <article className="h-full min-w-0 flex-1 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <h2 className="text-sm text-[var(--muted)]">内容摘要</h2>
          {selected && selected.id !== "root" ? (
            <div className="mt-3">
              <h3 className="font-medium leading-6">{selected.label}</h3>
              {selected.summary.trim() ? <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{selected.summary}</p> : null}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--muted)]">
                <ZhihuLink url={selected.url} />
                <time>{formatShanghai(summaryItem?.createdAt ?? null)}</time>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">点一项，这里显示标题和摘要。</p>
          )}
        </article>
      </div>
    </div>
  );
}
