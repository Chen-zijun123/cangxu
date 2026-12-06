"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { ZhihuLink } from "@/components/zhihu-link";
import { formatShanghai } from "@/lib/time";
import type { HierarchyResult, LibraryFolder, LibraryItem } from "@/lib/types";

import "./bookshelf.css";

const styles = {
  back: "back",
  bookShell: "bookShell",
  coverBack: "coverBack",
  coverFace: "coverFace",
  coverFlip: "coverFlip",
  coverFoot: "coverFoot",
  coverHint: "coverHint",
  coverKicker: "coverKicker",
  coverRule: "coverRule",
  coverTitle: "coverTitle",
  entry: "entry",
  entryIndex: "entryIndex",
  entryLink: "entryLink",
  entryMeta: "entryMeta",
  entryTitle: "entryTitle",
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
  stage: "stage",
  toc: "toc",
  tocHead: "tocHead",
  tocMore: "tocMore",
  tocRow: "tocRow",
  turn: "turn",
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

export type ReaderOrigin = { left: number; top: number; width: number; height: number };

function hashOf(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function bookStyle(folder: LibraryFolder): CSSProperties {
  const hash = hashOf(folder.urlToken);
  const palette = PALETTE[hash % PALETTE.length];
  return {
    "--book-bg": palette.bg,
    "--book-fg": palette.fg,
    "--book-accent": palette.accent,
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

function favTimeIn(item: LibraryItem, token: string): number | null {
  const times = item.memberships
    .filter((membership) => membership.folderToken === token && membership.favTime != null)
    .map((membership) => membership.favTime as number);
  return times.length ? Math.max(...times) : null;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type BookReaderProps = {
  folder: LibraryFolder;
  items: LibraryItem[];
  index: number;
  origin: ReaderOrigin | null;
  hierarchy?: HierarchyResult | null;
  onClose: () => void;
  onRaise?: () => void;
  onCompanion?: (item: LibraryItem) => void;
};

export function BookReader({
  folder,
  items,
  index,
  origin,
  hierarchy,
  onClose,
  onRaise,
  onCompanion,
}: BookReaderProps) {
  const [opened, setOpened] = useState(false);
  const [closing, setClosing] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  const close = useCallback(async () => {
    if (prefersReducedMotion()) {
      onClose();
      return;
    }
    const shell = shellRef.current;
    if (!shell || !origin) {
      onClose();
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
    onClose();
  }, [onClose, origin]);

  async function raise() {
    await close();
    onRaise?.();
  }

  useLayoutEffect(() => {
    if (prefersReducedMotion() || !shellRef.current || !origin) {
      setOpened(true);
      backRef.current?.focus({ preventScroll: true });
      return;
    }
    const shell = shellRef.current;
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
  }, [folder.urlToken, origin]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") void close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  const flags = folderFlags(folder);
  const style = bookStyle(folder);
  const related = (hierarchy?.topics ?? []).filter((topic) => topic.folderTokens.includes(folder.urlToken));

  return (
    <div
      className="shelfRoot absolute inset-0 z-40 flex flex-col overflow-y-auto rounded-[22px] border border-[rgba(255,255,255,0.08)] bg-[rgba(4,4,8,0.36)] p-5 text-[#f4f1ea] shadow-[0_30px_90px_rgba(0,0,0,0.65)] backdrop-blur-[3px] sm:p-8"
      style={
        {
          "--ink": "#f4f1ea",
          "--muted": "#aaa499",
          "--line": "rgba(255,255,255,0.12)",
          "--press": "#d8c489",
        } as CSSProperties
      }
      aria-label={`收藏夹「${folder.displayName}」`}
    >
      <div className={styles.reader} data-closing={closing}>
        <div className="flex items-center justify-between gap-3">
          <button ref={backRef} type="button" className={styles.back} onClick={() => void close()}>
            ← 返回书架
          </button>
          {onRaise ? (
            <button
              type="button"
              onClick={() => void raise()}
              className="mb-[18px] rounded-full border border-[rgba(255,255,255,0.2)] px-3.5 py-1 text-[11px] tracking-[0.1em] text-[var(--muted)] transition hover:border-[rgba(255,255,255,0.5)] hover:text-[var(--ink)]"
            >
              抬头看星图 ↓
            </button>
          ) : null}
        </div>
        <div className={styles.readerGrid}>
          <div className={styles.stage}>
            <div ref={shellRef} className={styles.bookShell} data-open={opened} style={style}>
              <div className={styles.pages}>
                <div className={`${styles.page} ${styles.pageLeft}`}>
                  <p className={styles.pageKicker}>藏序 · 收藏夹</p>
                  <h2 className={styles.pageTitle}>{folder.displayName}</h2>
                  <div className={styles.pageRule} />
                  <p className={styles.pageMeta}>
                    {folder.isPublic ? "公开收藏夹" : "私密收藏夹"} · {items.length} 条收藏
                  </p>
                  {folder.description.trim() ? <p className={styles.pageDesc}>{folder.description}</p> : null}
                  <p className={styles.pageFoot}>ZHIHU · FAVORITES</p>
                </div>
                <div className={`${styles.page} ${styles.pageRight}`}>
                  <div className={styles.tocHead}>
                    <span>目录</span>
                    <span>{items.length} 篇</span>
                  </div>
                  <div className={styles.toc}>
                    {items.slice(0, 8).map((item, itemIndex) => (
                      <div
                        key={item.id}
                        className={styles.tocRow}
                        style={{ "--i": Math.min(itemIndex, 8) } as CSSProperties}
                      >
                        <span>{String(itemIndex + 1).padStart(2, "0")}</span>
                        <span>{item.title}</span>
                      </div>
                    ))}
                  </div>
                  {items.length === 0 ? <p className={styles.tocMore}>这一册还没有内容。</p> : null}
                  {items.length > 8 ? <p className={styles.tocMore}>…… 还有 {items.length - 8} 篇</p> : null}
                  <p className={styles.pageNo}>{String(index + 1).padStart(2, "0")}</p>
                </div>
                <div className={styles.turn} aria-hidden />
              </div>
              <div className={styles.coverFlip} aria-hidden>
                <div className={styles.coverFace} data-initial={folder.displayName.slice(0, 1)}>
                  <span className={styles.coverRule} />
                  <span className={styles.coverKicker}>
                    藏序 · 收藏夹 {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className={styles.coverTitle}>{folder.displayName}</span>
                  <span className={styles.coverFoot}>
                    <span>{folder.isPublic ? "公开收藏" : "私密收藏"}</span>
                    <span className={styles.coverHint}>翻开</span>
                  </span>
                </div>
                <div className={`${styles.coverFace} ${styles.coverBack}`} />
              </div>
            </div>
          </div>

          <aside
            className={styles.panel}
            style={{
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 18,
              padding: 18,
              background: "rgba(8,8,12,0.58)",
              backdropFilter: "blur(16px)",
            }}
          >
            <p className={styles.panelEyebrow}>Collection · {String(index + 1).padStart(2, "0")}</p>
            <h3 className={styles.panelTitle}>{folder.displayName}</h3>
            <p className={styles.panelMeta}>
              <span>{folder.isPublic ? "公开" : "私密"}</span>
              <span>{items.length} 条收藏</span>
              {flags.map((flag) => (
                <span key={flag}>· {flag}</span>
              ))}
            </p>
            {folder.description.trim() ? <p className={styles.panelDesc}>{folder.description}</p> : null}
            <div className={styles.panelDivider} />
            {hierarchy ? (
              <div className="mb-3">
                <p className={styles.panelEyebrow}>书院 · 层级</p>
                {related.length === 0 ? (
                  <p className={styles.panelEmpty}>这个夹还没归入任何主题。</p>
                ) : (
                  related.map((topic, topicIndex) => (
                    <article
                      key={topic.id}
                      className={styles.entry}
                      style={{ "--i": Math.min(topicIndex, 6) } as CSSProperties}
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
                  ))
                )}
                <div className={styles.panelDivider} />
              </div>
            ) : null}
            {items.length === 0 ? (
              <p className={styles.panelEmpty}>这个收藏夹是空的。</p>
            ) : (
              items.map((item, itemIndex) => (
                <article
                  key={item.id}
                  className={styles.entry}
                  style={{ "--i": Math.min(itemIndex, 10) } as CSSProperties}
                >
                  <span className={styles.entryIndex}>{String(itemIndex + 1).padStart(2, "0")}</span>
                  <div>
                    <p className={styles.entryTitle}>{item.title}</p>
                    <p className={styles.entryMeta}>
                      {item.contentTypeLabel} · {formatShanghai(favTimeIn(item, folder.urlToken))}
                    </p>
                  </div>
                  <span className={styles.entryLink}>
                    <ZhihuLink url={item.url} />
                    {onCompanion ? (
                      <button
                        type="button"
                        onClick={() => onCompanion(item)}
                        title="把这篇里看不懂的段落贴给 AI 伴读"
                        className="mt-1 block w-full text-right text-[10px] tracking-[0.08em] text-[var(--muted)] underline-offset-2 transition hover:text-[var(--ink)] hover:underline"
                      >
                        伴读
                      </button>
                    ) : null}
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
