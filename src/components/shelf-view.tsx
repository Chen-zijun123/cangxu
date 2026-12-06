"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { includesText } from "@/components/search-field";
import { ZhihuLink } from "@/components/zhihu-link";
import { formatShanghai } from "@/lib/time";
import type { HierarchyResult, LibraryFolder, LibraryItem, LibrarySnapshot } from "@/lib/types";

import "./bookshelf.css";

const styles = {
  back: "back",
  book: "book",
  bookShell: "bookShell",
  coverBack: "coverBack",
  coverFace: "coverFace",
  coverFlip: "coverFlip",
  coverFoot: "coverFoot",
  coverHint: "coverHint",
  coverKicker: "coverKicker",
  coverRule: "coverRule",
  coverTitle: "coverTitle",
  empty: "empty",
  entry: "entry",
  entryIndex: "entryIndex",
  entryLink: "entryLink",
  entryMeta: "entryMeta",
  entryTitle: "entryTitle",
  front: "front",
  frontKicker: "frontKicker",
  frontMeta: "frontMeta",
  frontRule: "frontRule",
  frontTitle: "frontTitle",
  head: "head",
  note: "note",
  page: "page",
  pageDesc: "pageDesc",
  pageFoot: "pageFoot",
  pageKicker: "pageKicker",
  pageLeft: "pageLeft",
  pageMeta: "pageMeta",
  pageNo: "pageNo",
  pageRight: "pageRight",
  pageRule: "pageRule",
  pages: "pages",
  pageTitle: "pageTitle",
  panel: "panel",
  panelDesc: "panelDesc",
  panelDivider: "panelDivider",
  panelEmpty: "panelEmpty",
  panelEyebrow: "panelEyebrow",
  panelMeta: "panelMeta",
  panelTitle: "panelTitle",
  reader: "reader",
  readerGrid: "readerGrid",
  seal: "seal",
  search: "search",
  shelf: "shelf",
  slot: "slot",
  spine: "spine",
  spineCount: "spineCount",
  spineTitle: "spineTitle",
  stage: "stage",
  toc: "toc",
  tocHead: "tocHead",
  tocMore: "tocMore",
  tocRow: "tocRow",
  track: "track",
  turn: "turn",
  wrap: "wrap",
} as const;

const PALETTE = [
  { bg: "#2f4b3c", fg: "#f3eedd", accent: "#d8c489" },
  { bg: "#8c3a33", fg: "#f8ead9", accent: "#e4bf88" },
  { bg: "#2c3e5e", fg: "#eee9db", accent: "#c8a45c" },
  { bg: "#7c5a35", fg: "#f8efdb", accent: "#e7d2a2" },
  { bg: "#53395d", fg: "#f2e9f3", accent: "#d7b36d" },
  { bg: "#35595a", fg: "#eaf1eb", accent: "#ccaf71" },
  { bg: "#a17431", fg: "#fff6e0", accent: "#efd699" },
  { bg: "#3f4a42", fg: "#eff1e7", accent: "#cab77d" },
  { bg: "#6b3038", fg: "#f7e7e3", accent: "#dbb077" },
  { bg: "#3a5170", fg: "#eaeff7", accent: "#c4a769" },
  { bg: "#6e552f", fg: "#faf0da", accent: "#e0c58f" },
  { bg: "#2f4f43", fg: "#ebf3e9", accent: "#cea85d" },
];

function hashOf(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function itemsIn(library: LibrarySnapshot, folder: LibraryFolder): LibraryItem[] {
  return library.items
    .filter((item) => item.memberships.some((membership) => membership.folderToken === folder.urlToken))
    .sort((left, right) => {
      const leftTime = left.memberships.find((entry) => entry.folderToken === folder.urlToken)?.favTime ?? 0;
      const rightTime = right.memberships.find((entry) => entry.folderToken === folder.urlToken)?.favTime ?? 0;
      return rightTime - leftTime;
    });
}

function favTimeIn(item: LibraryItem, token: string): number | null {
  const times = item.memberships
    .filter((membership) => membership.folderToken === token && membership.favTime != null)
    .map((membership) => membership.favTime as number);
  return times.length ? Math.max(...times) : null;
}

function bookStyle(folder: LibraryFolder): CSSProperties {
  const hash = hashOf(folder.urlToken);
  const palette = PALETTE[hash % PALETTE.length];
  return {
    "--book-bg": palette.bg,
    "--book-fg": palette.fg,
    "--book-accent": palette.accent,
    "--w": `${50 + (hash % 4) * 3}px`,
    "--h": `${300 + (hash % 4) * 10}px`,
  } as CSSProperties;
}

function folderFlags(folder: LibraryFolder): string[] {
  const flags: string[] = [];
  if (folder.empty) flags.push("空");
  if (folder.duplicateTitle) flags.push("同名");
  if (folder.nameFlag.flagged) flags.push("名称不符");
  if (folder.readError) flags.push("读取失败");
  return flags;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ShelfView({
  library,
  hierarchy,
}: {
  library: LibrarySnapshot;
  hierarchy?: HierarchyResult | null;
}) {
  const [query, setQuery] = useState("");
  const [hotToken, setHotToken] = useState<string | null>(null);
  const [selectedToken, setSelectedToken] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [closing, setClosing] = useState(false);
  const [nonce, setNonce] = useState(0);
  const backRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const lastTokenRef = useRef<string | null>(null);

  const folders = library.folders.filter((folder) => {
    if (!query.trim()) return true;
    if (includesText(folder.displayName, query) || includesText(folder.description, query)) return true;
    return itemsIn(library, folder).some(
      (item) => includesText(item.title, query) || includesText(item.summary, query),
    );
  });

  const selected = library.folders.find((folder) => folder.urlToken === selectedToken) ?? null;
  const selectedItems = selected ? itemsIn(library, selected) : [];
  const selectedIndex = selected ? library.folders.findIndex((folder) => folder.urlToken === selected.urlToken) : -1;

  function openFolder(token: string, element: HTMLButtonElement) {
    const rect = element.getBoundingClientRect();
    originRef.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    setOpened(prefersReducedMotion());
    setClosing(false);
    setSelectedToken(token);
    setNonce((current) => current + 1);
  }

  const closeFolder = useCallback(async () => {
    if (prefersReducedMotion()) {
      setSelectedToken(null);
      return;
    }
    const shell = shellRef.current;
    const origin = originRef.current;
    if (!shell || !origin) {
      setSelectedToken(null);
      return;
    }
    setClosing(true);
    const target = shell.getBoundingClientRect();
    const dx = origin.left + origin.width / 2 - (target.left + target.width / 2);
    const dy = origin.top + origin.height / 2 - (target.top + target.height / 2);
    const sx = origin.width / target.width;
    const sy = origin.height / target.height;
    try {
      await shell.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.35 },
        ],
        { duration: 420, easing: "cubic-bezier(.5, 0, .75, 0)", fill: "forwards" },
      ).finished;
    } catch {
      /* noop */
    }
    setClosing(false);
    setSelectedToken(null);
  }, []);

  useLayoutEffect(() => {
    if (!selectedToken) return;
    lastTokenRef.current = selectedToken;
    if (prefersReducedMotion() || !shellRef.current || !originRef.current) {
      backRef.current?.focus({ preventScroll: true });
      return;
    }
    const shell = shellRef.current;
    const origin = originRef.current;
    const target = shell.getBoundingClientRect();
    const dx = origin.left + origin.width / 2 - (target.left + target.width / 2);
    const dy = origin.top + origin.height / 2 - (target.top + target.height / 2);
    const sx = origin.width / target.width;
    const sy = origin.height / target.height;
    const flight = shell.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.65 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 620, easing: "cubic-bezier(.2, .85, .25, 1)" },
    );
    let frame = 0;
    const timer = window.setTimeout(() => {
      backRef.current?.focus({ preventScroll: true });
      frame = window.requestAnimationFrame(() => setOpened(true));
    }, 560);
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      flight.cancel();
    };
  }, [selectedToken, nonce]);

  useEffect(() => {
    if (!selectedToken) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") void closeFolder();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedToken, closeFolder]);

  useEffect(() => {
    if (selectedToken || !lastTokenRef.current) return;
    const token = lastTokenRef.current;
    lastTokenRef.current = null;
    const book = document.querySelector<HTMLButtonElement>(`[data-book="${token}"]`);
    book?.focus({ preventScroll: true });
  }, [selectedToken]);

  if (!selected) {
    return (
      <div className="shelfRoot">
      <div className={styles.wrap}>
        <div className={styles.head}>
          <p className={styles.note}>点击书脊，翻开一个收藏夹</p>
          <input
            type="search"
            className={styles.search}
            value={query}
            placeholder="搜索收藏夹或条目"
            aria-label="搜索收藏夹或条目"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className={styles.shelf}>
          {folders.length === 0 ? (
            <p className={styles.empty}>{query.trim() ? "没有匹配的收藏夹。" : "还没有收藏夹。"}</p>
          ) : (
            <div className={styles.track}>
              {folders.map((folder, index) => {
                const count = itemsIn(library, folder).length;
                return (
                  <div
                    key={folder.urlToken}
                    className={styles.slot}
                    style={{ "--i": index } as CSSProperties}
                  >
                    <button
                      type="button"
                      className={styles.book}
                      style={bookStyle(folder)}
                      data-book={folder.urlToken}
                      data-hot={hotToken === folder.urlToken}
                      aria-label={`翻开「${folder.displayName}」，${count} 条收藏`}
                      onMouseEnter={() => setHotToken(folder.urlToken)}
                      onFocus={() => setHotToken(folder.urlToken)}
                      onMouseLeave={() => setHotToken(null)}
                      onBlur={() => setHotToken(null)}
                      onClick={(event) => openFolder(folder.urlToken, event.currentTarget)}
                    >
                      <span className={styles.spine} aria-hidden>
                        <span className={styles.seal}>序</span>
                        <span className={styles.spineTitle}>{folder.displayName}</span>
                        <span className={styles.spineCount}>{count} 条</span>
                      </span>
                      <span className={styles.front} aria-hidden data-initial={folder.displayName.slice(0, 1)}>
                        <span className={styles.frontRule} />
                        <span className={styles.frontKicker}>藏序 · 收藏夹</span>
                        <span className={styles.frontTitle}>{folder.displayName}</span>
                        <span className={styles.frontMeta}>
                          <span>{folder.isPublic ? "公开" : "私密"}</span>
                          <span>{count} 条</span>
                        </span>
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      </div>
    );
  }

  const flags = folderFlags(selected);
  const style = bookStyle(selected);

  return (
    <div className="shelfRoot">
    <div className={styles.reader} data-closing={closing}>
      <button ref={backRef} type="button" className={styles.back} onClick={() => void closeFolder()}>
        ← 返回书架
      </button>
      <div className={styles.readerGrid}>
        <div className={styles.stage}>
          <div ref={shellRef} className={styles.bookShell} data-open={opened} style={style}>
            <div className={styles.pages}>
              <div className={`${styles.page} ${styles.pageLeft}`}>
                <p className={styles.pageKicker}>藏序 · 收藏夹</p>
                <h2 className={styles.pageTitle}>{selected.displayName}</h2>
                <div className={styles.pageRule} />
                <p className={styles.pageMeta}>
                  {selected.isPublic ? "公开收藏夹" : "私密收藏夹"} · {selectedItems.length} 条收藏
                </p>
                {selected.description.trim() ? <p className={styles.pageDesc}>{selected.description}</p> : null}
                <p className={styles.pageFoot}>ZHIHU · FAVORITES</p>
              </div>
              <div className={`${styles.page} ${styles.pageRight}`}>
                <div className={styles.tocHead}>
                  <span>目录</span>
                  <span>{selectedItems.length} 篇</span>
                </div>
                <div className={styles.toc}>
                  {selectedItems.slice(0, 8).map((item, index) => (
                    <div
                      key={item.id}
                      className={styles.tocRow}
                      style={{ "--i": Math.min(index, 8) } as CSSProperties}
                    >
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <span>{item.title}</span>
                    </div>
                  ))}
                </div>
                {selectedItems.length === 0 ? <p className={styles.tocMore}>这一册还没有内容。</p> : null}
                {selectedItems.length > 8 ? (
                  <p className={styles.tocMore}>…… 还有 {selectedItems.length - 8} 篇</p>
                ) : null}
                <p className={styles.pageNo}>{String(selectedIndex + 1).padStart(2, "0")}</p>
              </div>
              <div className={styles.turn} aria-hidden />
            </div>
            <div className={styles.coverFlip} aria-hidden>
              <div className={styles.coverFace} data-initial={selected.displayName.slice(0, 1)}>
                <span className={styles.coverRule} />
                <span className={styles.coverKicker}>藏序 · 收藏夹 {String(selectedIndex + 1).padStart(2, "0")}</span>
                <span className={styles.coverTitle}>{selected.displayName}</span>
                <span className={styles.coverFoot}>
                  <span>{selected.isPublic ? "公开收藏" : "私密收藏"}</span>
                  <span className={styles.coverHint}>翻开</span>
                </span>
              </div>
              <div className={`${styles.coverFace} ${styles.coverBack}`} />
            </div>
          </div>
        </div>

        <aside className={styles.panel}>
          <p className={styles.panelEyebrow}>Collection · {String(selectedIndex + 1).padStart(2, "0")}</p>
          <h3 className={styles.panelTitle}>{selected.displayName}</h3>
          <p className={styles.panelMeta}>
            <span>{selected.isPublic ? "公开" : "私密"}</span>
            <span>{selectedItems.length} 条收藏</span>
            {flags.map((flag) => (
              <span key={flag}>· {flag}</span>
            ))}
          </p>
          {selected.description.trim() ? <p className={styles.panelDesc}>{selected.description}</p> : null}
          <div className={styles.panelDivider} />
          {(() => {
            const related = (hierarchy?.topics ?? []).filter((topic) =>
              topic.folderTokens.includes(selected.urlToken)
            );
            if (!hierarchy) return null;
            if (!related.length) {
              return (
                <div className="mb-3">
                  <p className={styles.panelEyebrow}>书院 · 层级</p>
                  <p className={styles.panelEmpty}>这个夹还没归入任何主题。</p>
                  <div className={styles.panelDivider} />
                </div>
              );
            }
            return (
              <div className="mb-3">
                <p className={styles.panelEyebrow}>书院 · 层级</p>
                {related.map((topic, index) => (
                  <article
                    key={topic.id}
                    className={styles.entry}
                    style={{ "--i": Math.min(index, 6) } as CSSProperties}
                  >
                    <span className={styles.entryIndex}>◈</span>
                    <div>
                      <p className={styles.entryTitle}>{topic.title}</p>
                      <p className={styles.entryMeta}>
                        {topic.relationLabel} · 链路 {topic.chain.length} 步
                        {topic.chain[0]?.stage ? ` · ${topic.chain[0].stage}` : ""}
                      </p>
                    </div>
                  </article>
                ))}
                <div className={styles.panelDivider} />
              </div>
            );
          })()}
          {selectedItems.length === 0 ? (
            <p className={styles.panelEmpty}>这个收藏夹是空的。</p>
          ) : (
            selectedItems.map((item, index) => (
              <article
                key={item.id}
                className={styles.entry}
                style={{ "--i": Math.min(index, 10) } as CSSProperties}
              >
                <span className={styles.entryIndex}>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <p className={styles.entryTitle}>{item.title}</p>
                  <p className={styles.entryMeta}>
                    {item.contentTypeLabel} · {formatShanghai(favTimeIn(item, selected.urlToken))}
                  </p>
                </div>
                <span className={styles.entryLink}>
                  <ZhihuLink url={item.url} />
                </span>
              </article>
            ))
          )}
        </aside>
      </div>
    </div>
    </div>
  );
}
