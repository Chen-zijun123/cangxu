"use client";

import { useState } from "react";

import { ZhihuLink } from "@/components/zhihu-link";
import type { HierarchyResult, LibraryItem, LibrarySnapshot } from "@/lib/types";

function itemsIn(library: LibrarySnapshot, token: string): LibraryItem[] {
  return library.items.filter((item) => item.memberships.some((membership) => membership.folderToken === token));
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
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string>("");

  if (error) return <p className="text-sm text-[var(--destructive)]">{error}</p>;
  if (!hierarchy) return <p className="text-sm text-[var(--muted)]">层级还没有整理出来。</p>;

  const folderName = (token: string) => library.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;
  const selectedItem = library.items.find((item) => item.id === selected);
  const isOpen = (id: string, initial = true) => open[id] ?? initial;

  function toggle(id: string, initial = true) {
    setOpen((current) => ({ ...current, [id]: !(current[id] ?? initial) }));
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.7fr)]">
      <div>
        <p className="mb-3 text-sm text-[var(--muted)]">
          {hierarchy.label}。这是目录，不是逻辑链，也不按收藏时间排。
        </p>
        <ul className="text-sm">
          {hierarchy.topics.map((topic) => {
            const topicOpen = isOpen(topic.id);
            return (
              <li key={topic.id}>
                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--panel-raised)]" onClick={() => toggle(topic.id)}>
                  <span className="w-3 text-[var(--muted)]">{topicOpen ? "▾" : "▸"}</span>
                  <span className="font-medium">{topic.title}</span>
                  <span className="text-xs text-[var(--muted)]">{topic.relationLabel}</span>
                </button>
                {topicOpen && (
                  <ul className="ml-4 border-l border-[var(--line)] pl-2">
                    {topic.folderTokens.map((token) => {
                      const folderOpen = isOpen(token, false);
                      const items = itemsIn(library, token);
                      const folder = library.folders.find((entry) => entry.urlToken === token);
                      return (
                        <li key={token}>
                          <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--panel-raised)]" onClick={() => toggle(token, false)}>
                            <span className="w-3 text-[var(--muted)]">{folderOpen ? "▾" : "▸"}</span>
                            <span>{folderName(token)}</span>
                            <span className="text-xs text-[var(--muted)]">{folder?.isPublic ? "公开" : "私密"}</span>
                          </button>
                          {folderOpen && (
                            <ul className="ml-4">
                              {folder?.empty && <li className="px-2 py-1 text-[var(--muted)]">空收藏夹</li>}
                              {items.map((item) => (
                                <li key={item.id}>
                                  <button
                                    type="button"
                                    onClick={() => setSelected(item.id)}
                                    className={`w-full rounded-lg px-2 py-1.5 text-left ${selected === item.id ? "bg-[var(--panel-raised)]" : "hover:bg-[var(--panel-raised)]"}`}
                                  >
                                    <span className="mr-2 text-[var(--muted)]">·</span>
                                    <span className="clip inline-block max-w-[18rem] align-bottom">{item.title}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
          <li>
            <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--panel-raised)]" onClick={() => toggle("flagged")}>
              <span className="w-3 text-[var(--muted)]">{isOpen("flagged", false) ? "▾" : "▸"}</span>
              <span className="font-medium">未归类</span>
              <span className="text-xs text-[var(--muted)]">名实不符</span>
            </button>
            {isOpen("flagged", false) && (
              <ul className="ml-4 border-l border-[var(--line)] pl-2">
                {hierarchy.flaggedFolderTokens.map((token) => (
                  <li key={token} className="px-2 py-1.5">
                    {folderName(token)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        </ul>
      </div>
      <aside className="text-sm leading-6 text-[var(--muted)]">
        {selectedItem ? (
          <>
            <p className="font-medium text-[var(--ink)]">{selectedItem.title}</p>
            {selectedItem.summary.trim() ? <p className="mt-2">{selectedItem.summary}</p> : <p className="mt-2">没有摘要。</p>}
            <div className="mt-3">
              <ZhihuLink url={selectedItem.url} />
            </div>
          </>
        ) : (
          <p>点开文件夹，再选一条，摘要会出现在这里。</p>
        )}
      </aside>
    </div>
  );
}
