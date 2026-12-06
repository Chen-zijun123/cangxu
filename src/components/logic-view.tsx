"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { includesText, SearchField } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

type FlowNode = {
  id: string;
  label: string;
  url: string;
  kind: "folder" | "item";
};

type FlowEdge = {
  from: string;
  to: string;
  kind: "sequence" | "adjacent";
};

type NamedChain = {
  id: string;
  title: string;
  source: "rule" | "llm" | "user";
  note: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
};

type StoredChain = {
  id: string;
  title: string;
  nodes: { id: string; ref: string; kind: "folder" | "item" }[];
  edges: FlowEdge[];
};

const STORAGE_KEY = "cangxu-user-chains";

function folderOf(library: LibrarySnapshot, token: string) {
  return library.folders.find((folder) => folder.urlToken === token);
}

function itemOf(library: LibrarySnapshot, id: string) {
  return library.items.find((item) => item.id === id);
}

function ruleChains(library: LibrarySnapshot, hierarchy: HierarchyResult): NamedChain[] {
  return hierarchy.topics.map((topic) => {
    const nodes: FlowNode[] = [];
    const edges: FlowEdge[] = [];
    if (topic.relation === "ladder") {
      for (const step of topic.chain) {
        const item = itemOf(library, step.itemId);
        if (!item) continue;
        nodes.push({ id: item.id, label: item.title, url: item.url, kind: "item" });
      }
      for (let index = 0; index < nodes.length - 1; index += 1) {
        const from = nodes[index];
        const to = nodes[index + 1];
        if (from && to) edges.push({ from: from.id, to: to.id, kind: "sequence" });
      }
    } else if (topic.relation === "sequence") {
      for (const step of topic.chain) {
        const folder = folderOf(library, step.folderToken);
        if (!folder) continue;
        nodes.push({ id: folder.urlToken, label: folder.displayName, url: folder.url, kind: "folder" });
      }
      for (let index = 0; index < nodes.length - 1; index += 1) {
        const from = nodes[index];
        const to = nodes[index + 1];
        if (from && to) edges.push({ from: from.id, to: to.id, kind: "sequence" });
      }
    } else if (topic.relation === "related") {
      for (const token of topic.folderTokens) {
        const folder = folderOf(library, token);
        if (!folder) continue;
        nodes.push({ id: folder.urlToken, label: folder.displayName, url: folder.url, kind: "folder" });
      }
      if (nodes.length >= 2 && nodes[0] && nodes[1]) {
        edges.push({ from: nodes[0].id, to: nodes[1].id, kind: "adjacent" });
      }
    } else {
      for (const token of topic.folderTokens) {
        const folder = folderOf(library, token);
        if (!folder) continue;
        nodes.push({ id: folder.urlToken, label: folder.displayName, url: folder.url, kind: "folder" });
      }
    }
    return {
      id: `rule-${topic.id}`,
      title: topic.title,
      source: "rule",
      note: topic.relation === "parallel" ? "这些是并列的，不连成一条先后链。" : topic.summary,
      nodes,
      edges,
    };
  });
}

function resolveStored(library: LibrarySnapshot, stored: StoredChain): NamedChain {
  const nodes: FlowNode[] = [];
  for (const node of stored.nodes) {
    if (node.kind === "folder") {
      const folder = folderOf(library, node.ref);
      if (!folder) continue;
      nodes.push({ id: node.id, label: folder.displayName, url: folder.url, kind: "folder" });
    } else {
      const item = itemOf(library, node.ref);
      if (!item) continue;
      nodes.push({ id: node.id, label: item.title, url: item.url, kind: "item" });
    }
  }
  const ids = new Set(nodes.map((node) => node.id));
  return {
    id: stored.id,
    title: stored.title,
    source: "user",
    note: "这条是你在这台浏览器里画的。",
    nodes,
    edges: stored.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
  };
}

function parseStored(raw: string): StoredChain[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry && typeof entry === "object" && typeof (entry as StoredChain).title === "string") as StoredChain[];
  } catch {
    return [];
  }
}

function subscribeChains(onChange: () => void) {
  window.addEventListener("cangxu-chains", onChange);
  return () => window.removeEventListener("cangxu-chains", onChange);
}

function Flowchart({ chain }: { chain: NamedChain }) {
  const [picked, setPicked] = useState<string>("");
  const ranks = new Map<string, number>();
  for (const node of chain.nodes) ranks.set(node.id, 0);
  for (let pass = 0; pass < chain.nodes.length; pass += 1) {
    for (const edge of chain.edges) {
      if (edge.kind !== "sequence") continue;
      ranks.set(edge.to, Math.max(ranks.get(edge.to) ?? 0, (ranks.get(edge.from) ?? 0) + 1));
    }
  }
  const columns = new Map<number, FlowNode[]>();
  for (const node of chain.nodes) {
    const rank = ranks.get(node.id) ?? 0;
    const list = columns.get(rank) ?? [];
    list.push(node);
    columns.set(rank, list);
  }
  const orderedRanks = [...columns.keys()].sort((a, b) => a - b);
  const position = new Map<string, { x: number; y: number }>();
  const sideBySide = !chain.edges.some((edge) => edge.kind === "sequence");
  if (sideBySide) {
    chain.nodes.forEach((node, index) => {
      position.set(node.id, { x: 150 + index * 210, y: 46 });
    });
  }
  orderedRanks.forEach((rank, column) => {
    const list = columns.get(rank) ?? [];
    list.forEach((node, row) => {
      if (sideBySide) return;
      position.set(node.id, { x: 150 + column * 210, y: 46 + row * 92 });
    });
  });
  const width = sideBySide
    ? Math.max(320, chain.nodes.length * 210 + 40)
    : Math.max(320, (orderedRanks.length || 1) * 210 + 40);
  const height = sideBySide
    ? 110
    : Math.max(140, Math.max(1, ...[...columns.values()].map((list) => list.length)) * 92 + 30);
  const selected = chain.nodes.find((node) => node.id === picked);

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--muted)]">{chain.note}</p>
      {chain.edges.length === 0 ? (
        <div className="flex flex-wrap gap-2">
          {chain.nodes.map((node) => (
            <button key={node.id} type="button" className="rounded-2xl border border-[var(--line)] px-3 py-2 text-left text-sm" onClick={() => setPicked(node.id)}>
              {node.label}
            </button>
          ))}
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-3xl" role="img" aria-label={chain.title}>
          {chain.edges.map((edge) => {
            const from = position.get(edge.from);
            const to = position.get(edge.to);
            if (!from || !to) return null;
            const adjacent = edge.kind === "adjacent";
            return (
              <g key={`${edge.from}-${edge.to}-${edge.kind}`}>
                <line
                  x1={from.x + 70}
                  y1={from.y}
                  x2={to.x - 74}
                  y2={to.y}
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeDasharray={adjacent ? "4 4" : undefined}
                  markerEnd={adjacent ? undefined : "url(#arrow)"}
                />
                {adjacent && (
                  <text x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 8} textAnchor="middle" fontSize="12" fill="currentColor">
                    相邻
                  </text>
                )}
              </g>
            );
          })}
          <defs>
            <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="currentColor" />
            </marker>
          </defs>
          {chain.nodes.map((node) => {
            const point = position.get(node.id);
            if (!point) return null;
            return (
              <g key={node.id} onClick={() => setPicked(node.id)} className="cursor-pointer">
                <rect x={point.x - 74} y={point.y - 22} width="148" height="44" rx="12" fill="var(--panel)" stroke="currentColor" />
                <text x={point.x} y={point.y + 4} textAnchor="middle" fontSize="12" fill="currentColor">
                  {node.label.length > 12 ? `${node.label.slice(0, 12)}…` : node.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      {selected && (
        <p className="text-sm">
          {selected.label} <ZhihuLink url={selected.url} />
        </p>
      )}
    </div>
  );
}

export function LogicView({
  library,
  hierarchy,
  error,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  error: string | null;
}) {
  const [openId, setOpenId] = useState("");
  const [query, setQuery] = useState("");
  const storedRaw = useSyncExternalStore(
    subscribeChains,
    () => {
      try {
        return localStorage.getItem(STORAGE_KEY) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]",
  );
  const stored = useMemo(() => parseStored(storedRaw), [storedRaw]);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [draftNodes, setDraftNodes] = useState<StoredChain["nodes"]>([]);
  const [draftEdges, setDraftEdges] = useState<FlowEdge[]>([]);
  const [pick, setPick] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [relation, setRelation] = useState<"sequence" | "adjacent">("sequence");
  const [llmNote, setLlmNote] = useState(hierarchy?.label ?? "未调用模型");
  const [generated, setGenerated] = useState<NamedChain | null>(null);
  const [busy, setBusy] = useState(false);

  const rules = useMemo(() => (hierarchy ? ruleChains(library, hierarchy) : []), [library, hierarchy]);
  const mine = stored.map((chain) => resolveStored(library, chain));
  const chains = [...rules, ...(generated ? [generated] : []), ...mine];

  function saveStored(next: StoredChain[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("cangxu-chains"));
  }

  function addNode() {
    const [kind, ref] = pick.split(":");
    if ((kind !== "folder" && kind !== "item") || !ref) return;
    setDraftNodes((current) => [...current, { id: `${kind}-${ref}-${current.length}`, ref, kind }]);
  }

  function addEdge() {
    if (!fromId || !toId || fromId === toId) return;
    setDraftEdges((current) => [...current, { from: fromId, to: toId, kind: relation }]);
  }

  function saveDraft() {
    const name = title.trim();
    if (!name || draftNodes.length === 0) return;
    saveStored([...stored, { id: `user-${Date.now()}`, title: name, nodes: draftNodes, edges: draftEdges }]);
    setTitle("");
    setDraftNodes([]);
    setDraftEdges([]);
    setEditing(false);
  }

  async function askModel() {
    setBusy(true);
    try {
      const response = await fetch("/api/logic", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as {
        label?: string;
        chain?: { title?: string; nodes?: { ref?: string; kind?: string }[]; edges?: { from?: string; to?: string; kind?: string }[] } | null;
      };
      setLlmNote(data.label || "未调用模型");
      const raw = data.chain;
      if (!raw || !Array.isArray(raw.nodes)) return;
      const nodes: FlowNode[] = [];
      for (const node of raw.nodes) {
        if (node.kind === "folder" && node.ref) {
          const folder = folderOf(library, node.ref);
          if (folder) nodes.push({ id: folder.urlToken, label: folder.displayName, url: folder.url, kind: "folder" });
        }
        if (node.kind === "item" && node.ref) {
          const item = itemOf(library, node.ref);
          if (item) nodes.push({ id: item.id, label: item.title, url: item.url, kind: "item" });
        }
      }
      const ids = new Set(nodes.map((node) => node.id));
      const edges: FlowEdge[] = (raw.edges ?? [])
        .filter((edge) => edge.from && edge.to && ids.has(edge.from) && ids.has(edge.to))
        .map((edge) => ({
          from: edge.from as string,
          to: edge.to as string,
          kind: edge.kind === "adjacent" ? "adjacent" : "sequence",
        }));
      if (nodes.length < 2) return;
      const chain: NamedChain = {
        id: "llm-latest",
        title: raw.title?.trim() || "模型整理的一条链",
        source: "llm",
        note: data.label || "已调用模型",
        nodes,
        edges,
      };
      setGenerated(chain);
      setOpenId(chain.id);
    } catch {
      setLlmNote("模型调用失败，已保留规则链");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="text-sm text-[var(--destructive)]">{error}</p>;
  if (!hierarchy) return <p className="text-sm text-[var(--muted)]">逻辑链还没有整理出来。</p>;

  const visibleChains = chains.filter(
    (chain) => includesText(chain.title, query) || includesText(chain.note, query) || chain.nodes.some((node) => includesText(node.label, query)),
  );

  return (
    <div className="module flex flex-1 flex-col space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
      <SearchField value={query} onChange={setQuery} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-[var(--muted)]">{llmNote}</span>
        <button type="button" className="pill" disabled={busy} onClick={() => void askModel()}>
          {busy ? "正在请模型整理…" : "让模型生成逻辑链"}
        </button>
        <button type="button" className="pill" onClick={() => setEditing((current) => !current)}>
          {editing ? "收起编辑" : "新建逻辑链"}
        </button>
      </div>
      {editing && (
        <form
          className="space-y-3 rounded-2xl border border-[var(--line)] p-4 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            saveDraft();
          }}
        >
          <label className="block">
            名称
            <input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 block h-10 w-full rounded-xl border border-[var(--line)] bg-transparent px-3" />
          </label>
          <div className="flex flex-wrap gap-2">
            <select value={pick} onChange={(event) => setPick(event.target.value)} className="h-10 max-w-full rounded-xl border border-[var(--line)] bg-transparent px-2">
              <option value="">选择收藏夹或条目</option>
              {library.folders.map((folder) => (
                <option key={folder.urlToken} value={`folder:${folder.urlToken}`}>
                  夹 · {folder.displayName}
                </option>
              ))}
              {library.items.map((item) => (
                <option key={item.id} value={`item:${item.id}`}>
                  条 · {item.title.slice(0, 28)}
                </option>
              ))}
            </select>
            <button type="button" className="pill" onClick={addNode}>
              加为节点
            </button>
          </div>
          <ul className="text-[var(--muted)]">
            {draftNodes.map((node) => (
              <li key={node.id}>{node.kind === "folder" ? folderOf(library, node.ref)?.displayName : itemOf(library, node.ref)?.title}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <select value={fromId} onChange={(event) => setFromId(event.target.value)} className="h-10 rounded-xl border border-[var(--line)] bg-transparent px-2">
              <option value="">从</option>
              {draftNodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.kind === "folder" ? folderOf(library, node.ref)?.displayName : itemOf(library, node.ref)?.title.slice(0, 16)}
                </option>
              ))}
            </select>
            <select value={toId} onChange={(event) => setToId(event.target.value)} className="h-10 rounded-xl border border-[var(--line)] bg-transparent px-2">
              <option value="">到</option>
              {draftNodes.map((node) => (
                <option key={`to-${node.id}`} value={node.id}>
                  {node.kind === "folder" ? folderOf(library, node.ref)?.displayName : itemOf(library, node.ref)?.title.slice(0, 16)}
                </option>
              ))}
            </select>
            <select value={relation} onChange={(event) => setRelation(event.target.value === "adjacent" ? "adjacent" : "sequence")} className="h-10 rounded-xl border border-[var(--line)] bg-transparent px-2">
              <option value="sequence">递进</option>
              <option value="adjacent">相邻</option>
            </select>
            <button type="button" className="pill" onClick={addEdge}>
              连上
            </button>
          </div>
          <button type="submit" className="pill" aria-pressed="true">
            保存到这台浏览器
          </button>
        </form>
      )}
      {visibleChains.length === 0 && <p className="text-sm text-[var(--muted)]">没有匹配的内容</p>}
      <ul className="space-y-3">
        {visibleChains.map((chain) => {
          const expanded = openId === chain.id;
          return (
            <li key={chain.id} className="rounded-2xl border border-[var(--line)]">
              <button type="button" className="w-full px-4 py-3 text-left" aria-expanded={expanded} onClick={() => setOpenId(expanded ? "" : chain.id)}>
                <span className="font-medium">
                  {expanded ? "▾" : "▸"} {chain.title}
                </span>
                <span className="ml-2 text-xs text-[var(--muted)]">
                  {chain.source === "user" ? "自建" : chain.source === "llm" ? "模型" : "规则"}
                </span>
              </button>
              {expanded && (
                <div className="border-t border-[var(--line)] px-4 py-4">
                  <Flowchart chain={chain} />
                  {chain.source === "user" && (
                    <button
                      type="button"
                      className="mt-3 text-sm text-[var(--muted)]"
                      onClick={() => saveStored(stored.filter((entry) => entry.id !== chain.id))}
                    >
                      删除这条
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
