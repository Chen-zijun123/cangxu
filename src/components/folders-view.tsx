"use client";

import { useState } from "react";

import { Pager } from "@/components/pager";
import { ZhihuLink } from "@/components/zhihu-link";
import { formatShanghai } from "@/lib/time";
import type { LibraryItem, LibrarySnapshot } from "@/lib/types";

function itemsIn(library: LibrarySnapshot, token: string): LibraryItem[] {
  return library.items.filter((item) => item.memberships.some((membership) => membership.folderToken === token));
}

const FOLDER_PAGE = 5;
const CARD_PAGE = 3;

function favInFolder(item: LibraryItem, token: string): number | null {
  const times = item.memberships
    .filter((membership) => membership.folderToken === token && membership.favTime != null)
    .map((membership) => membership.favTime as number);
  if (times.length === 0) return null;
  return Math.max(...times);
}

export function FoldersView({ library }: { library: LibrarySnapshot }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(0);
  const [cardPage, setCardPage] = useState<Record<string, number>>({});
  if (library.folders.length === 0) return <p className="text-sm text-[var(--muted)]">没有收藏夹。</p>;
  const pageCount = Math.max(1, Math.ceil(library.folders.length / FOLDER_PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const visibleFolders = library.folders.slice(safePage * FOLDER_PAGE, safePage * FOLDER_PAGE + FOLDER_PAGE);

  return (
    <div>
    <ul className="space-y-3">
      {visibleFolders.map((folder) => {
        const items = itemsIn(library, folder.urlToken);
        const expanded = Boolean(open[folder.urlToken]);
        const cardCount = Math.max(1, Math.ceil(items.length / CARD_PAGE));
        const cardIndex = Math.min(cardPage[folder.urlToken] ?? 0, cardCount - 1);
        const visibleItems = items.slice(cardIndex * CARD_PAGE, cardIndex * CARD_PAGE + CARD_PAGE);
        return (
          <li key={folder.urlToken} className="rounded-2xl border border-[var(--line)]">
            <div className="flex items-center gap-3 pr-4">
              <button
                type="button"
                className="min-w-0 flex-1 px-4 py-3 text-left"
                aria-expanded={expanded}
                onClick={() => setOpen((current) => ({ ...current, [folder.urlToken]: !current[folder.urlToken] }))}
              >
                <span className="block font-medium">
                  {expanded ? "▾" : "▸"} {folder.displayName}
                </span>
                <span className="mt-1 block text-xs text-[var(--muted)]">
                  {folder.isPublic ? "公开" : "私密"}
                  {folder.empty ? " · 空" : ` · ${items.length} 条`}
                  {folder.nameFlag.flagged ? " · 名称不符" : ""}
                  {folder.duplicateTitle ? " · 同名" : ""}
                </span>
              </button>
              <ZhihuLink url={folder.url} />
            </div>
            {expanded && (
              <div className="space-y-3 border-t border-[var(--line)] px-4 py-4">
                {items.length === 0 && <p className="text-sm text-[var(--muted)]">这个收藏夹是空的。</p>}
                {visibleItems.map((item) => (
                  <article key={item.id} className="rounded-2xl border border-[var(--line)] px-4 py-3">
                    <h3 className="font-medium leading-6">{item.title}</h3>
                    {item.summary.trim() ? (
                      <p className="mt-2 line-clamp-3 text-sm leading-6 text-[var(--muted)]">{item.summary}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--muted)]">
                      <ZhihuLink url={item.url} />
                      <time>{formatShanghai(favInFolder(item, folder.urlToken))}</time>
                    </div>
                  </article>
                ))}
                {items.length > 0 && (
                  <Pager
                    page={cardIndex}
                    pageCount={cardCount}
                    onPage={(next) => setCardPage((current) => ({ ...current, [folder.urlToken]: next }))}
                  />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
    <Pager page={safePage} pageCount={pageCount} onPage={setPage} />
    </div>
  );
}
