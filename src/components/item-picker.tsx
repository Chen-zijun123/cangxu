"use client";

import { useMemo, useState } from "react";

import { SearchField } from "@/components/search-field";
import { branchHit, buildMindTree, type MindNode } from "@/lib/mind-tree";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

function PickerBranch({
  node,
  depth,
  needle,
  open,
  setOpen,
  itemIds,
  taken,
  onPick,
}: {
  node: MindNode;
  depth: number;
  needle: string;
  open: Record<string, boolean>;
  setOpen: (id: string, value: boolean) => void;
  itemIds: Set<string>;
  taken: Set<string>;
  onPick: (id: string) => void;
}) {
  if (needle && !branchHit(node, needle)) return null;
  const isItem = itemIds.has(node.id);
  const expanded = needle ? node.children.some((child) => branchHit(child, needle)) : (open[node.id] ?? (depth < 1 && !isItem));
  if (isItem) {
    const added = taken.has(node.id);
    return (
      <li>
        <button
          type="button"
          disabled={added}
          className="tap block w-full truncate rounded px-2 py-1 text-left text-sm disabled:opacity-50"
          style={{ paddingLeft: depth * 14 + 8 }}
          onClick={() => onPick(node.id)}
        >
          {node.label}
          {added ? " · 已加入" : ""}
        </button>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-1 rounded px-1 py-1 text-left text-sm"
        style={{ paddingLeft: depth * 14 }}
        onClick={() => setOpen(node.id, !expanded)}
        aria-expanded={expanded}
      >
        <span className="w-4 shrink-0 text-xs text-[var(--muted)]">{node.children.length > 0 ? (expanded ? "▾" : "▸") : ""}</span>
        <span className="truncate font-medium">{node.label}</span>
      </button>
      {expanded && node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <PickerBranch
              key={`${node.id}/${child.id}`}
              node={child}
              depth={depth + 1}
              needle={needle}
              open={open}
              setOpen={setOpen}
              itemIds={itemIds}
              taken={taken}
              onPick={onPick}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function ItemPicker({
  library,
  hierarchy,
  taken,
  onPick,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  taken: Set<string>;
  onPick: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpenState] = useState<Record<string, boolean>>({});
  const tree = useMemo(() => (hierarchy ? buildMindTree(library, hierarchy) : null), [hierarchy, library]);
  const itemIds = useMemo(() => new Set(library.items.map((item) => item.id)), [library.items]);
  const needle = query.trim().toLowerCase();

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-3">
      <SearchField value={query} onChange={setQuery} />
      {!hierarchy || !tree ? (
        <p className="mt-3 text-sm text-[var(--muted)]">层级还没有整理出来，暂时不能按层级加入。</p>
      ) : (
        <ul className="mt-3" aria-label="按层级结构选择收藏条目">
          {needle && !branchHit(tree, needle) ? (
            <li className="px-1 py-2 text-sm text-[var(--muted)]">没有匹配的内容</li>
          ) : (
            tree.children.map((child) => (
              <PickerBranch
                key={child.id}
                node={child}
                depth={0}
                needle={needle}
                open={open}
                setOpen={(id, value) => setOpenState((current) => ({ ...current, [id]: value }))}
                itemIds={itemIds}
                taken={taken}
                onPick={onPick}
              />
            ))
          )}
        </ul>
      )}
    </div>
  );
}
