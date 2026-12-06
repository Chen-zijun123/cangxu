"use client";

import { useMemo, useState } from "react";

import { Pager } from "@/components/pager";
import { includesText, SearchField } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import { formatShanghai } from "@/lib/time";
import type { LibraryItem, LibrarySnapshot } from "@/lib/types";

type SortField = "created" | "fav";
type SortDir = "asc" | "desc";
const PAGE_SIZE = 15;

function firstSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const cut = trimmed.split(/[。！？]/)[0]?.trim() ?? trimmed;
  return cut;
}

function favKey(item: LibraryItem): number | null {
  const times = item.memberships.map((membership) => membership.favTime).filter((time): time is number => time != null);
  if (times.length === 0) return null;
  return Math.min(...times);
}

export function EntriesView({ library }: { library: LibrarySnapshot }) {
  const [field, setField] = useState<SortField>("created");
  const [dir, setDir] = useState<SortDir>("desc");
  const [sentences, setSentences] = useState<Record<string, { label: string; sentence: string | null }>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");

  const folderName = (token: string, fallback: string) =>
    library.folders.find((folder) => folder.urlToken === token)?.displayName ?? fallback;

  const rows = useMemo(() => {
    const copy = library.items.filter(
      (item) =>
        includesText(item.title, query) ||
        includesText(item.summary, query) ||
        includesText(item.contentTypeLabel, query) ||
        item.memberships.some((membership) =>
          includesText(library.folders.find((folder) => folder.urlToken === membership.folderToken)?.displayName ?? membership.folderTitle, query),
        ),
    );
    copy.sort((a, b) => {
      const left = field === "created" ? a.createdAt : favKey(a);
      const right = field === "created" ? b.createdAt : favKey(b);
      if (left == null && right == null) return a.title.localeCompare(b.title, "zh");
      if (left == null) return 1;
      if (right == null) return -1;
      return dir === "asc" ? left - right : right - left;
    });
    return copy;
  }, [library.items, library.folders, field, dir, query]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  async function summarize(item: LibraryItem) {
    setPendingId(item.id);
    try {
      const response = await fetch("/api/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: item.title, summary: item.summary }),
      });
      const data = (await response.json().catch(() => ({}))) as { label?: string; sentence?: string | null; error?: string };
      setSentences((current) => ({
        ...current,
        [item.id]: {
          label: response.ok ? data.label || "未调用模型" : data.error || "没有生成摘要。",
          sentence: data.sentence ?? null,
        },
      }));
    } catch {
      setSentences((current) => ({ ...current, [item.id]: { label: "没有生成摘要。", sentence: null } }));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="flex min-h-[calc(100%+240px)] flex-col pb-2">
      <SearchField
        value={query}
        onChange={(value) => {
          setQuery(value);
          setPage(0);
        }}
      />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead className="text-left text-xs text-[var(--muted)]">
            <tr>
              <th colSpan={3} className="pb-2 font-normal">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <button type="button" className="pill" aria-pressed={field === "created"} onClick={() => setField("created")}>
                    发布时间
                  </button>
                  <button type="button" className="pill" aria-pressed={field === "fav"} onClick={() => setField("fav")}>
                    收藏时间
                  </button>
                  {!library.llmConfigured && <span className="text-xs text-[var(--muted)]">未调用模型</span>}
                </div>
              </th>
              <th className="w-44 pb-2 text-right font-normal">
                <div className="inline-flex gap-1 text-[11px] leading-none">
                  <button
                    type="button"
                    aria-pressed={dir === "asc"}
                    className={`rounded px-1.5 py-1 ${dir === "asc" ? "bg-[var(--press)] text-[var(--press-ink)]" : "text-[var(--muted)]"}`}
                    onClick={() => setDir("asc")}
                  >
                    升序
                  </button>
                  <button
                    type="button"
                    aria-pressed={dir === "desc"}
                    className={`rounded px-1.5 py-1 ${dir === "desc" ? "bg-[var(--press)] text-[var(--press-ink)]" : "text-[var(--muted)]"}`}
                    onClick={() => setDir("desc")}
                  >
                    降序
                  </button>
                </div>
              </th>
            </tr>
            <tr className="row-line">
              <th className="w-14 py-2 font-normal">序列</th>
              <th className="py-2 font-normal">标题</th>
              <th className="w-56 py-2 font-normal">属性 / 标签</th>
              <th className="w-44 py-2 font-normal">时间</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((item, index) => {
              const generated = sentences[item.id];
              const line = generated?.sentence || firstSentence(item.summary);
              const time = field === "created" ? item.createdAt : favKey(item);
              return (
                <tr key={item.id} className="row-line align-top" onClick={() => setSelectedId(item.id)}>
                  <td className="py-2.5 text-[var(--muted)]">{safePage * PAGE_SIZE + index + 1}</td>
                  <td className="max-w-[28rem] py-2.5 pr-4">
                    <p className="clip font-medium">{item.title}</p>
                    {line && <p className="clip text-[var(--muted)]">{line}</p>}
                    {selectedId === item.id && (
                      <button
                        type="button"
                        className="mt-1 text-xs text-[var(--muted)] underline-offset-2 hover:underline"
                        disabled={pendingId === item.id}
                        onClick={(event) => {
                          event.stopPropagation();
                          void summarize(item);
                        }}
                      >
                        {pendingId === item.id ? "正在生成…" : "生成一句摘要"}
                      </button>
                    )}
                    {generated && <span className="ml-2 text-xs text-[var(--muted)]">{generated.label}</span>}
                    <div className="mt-1">
                      <ZhihuLink url={item.url} />
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--muted)]">
                    <p className="clip">{item.contentTypeLabel}</p>
                    <p className="clip">{item.memberships.map((membership) => folderName(membership.folderToken, membership.folderTitle)).join(" · ")}</p>
                  </td>
                  <td className="py-3 text-xs text-[var(--muted)]">
                    {field === "created" ? "发表" : "收藏"} {formatShanghai(time)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="py-6 text-sm text-[var(--muted)]">{query.trim() ? "没有匹配的内容" : "没有条目。"}</p>}
      {rows.length > 0 && (
        <div className="sticky bottom-0 z-10 mt-2 bg-[var(--panel)]">
          <Pager page={safePage} pageCount={pageCount} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
