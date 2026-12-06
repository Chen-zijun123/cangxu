"use client";

import { Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  COMPANION_ACTIONS,
  PASSAGE_LIMIT,
  actionLabel,
  type CompanionAction,
  type CompanionContext,
  type CompanionReply,
} from "@/lib/companion";
import type { LibraryItem, LibrarySnapshot } from "@/lib/types";

type CompanionEntry = {
  id: string;
  action: CompanionAction;
  passage: string;
  question: string;
  label: string;
  source: "llm" | "fallback";
  reply: CompanionReply;
};

type AiCompanionProps = {
  library: LibrarySnapshot | null;
  /** 当前翻开的收藏夹，用来把「正在读」定位到这本书。 */
  activeFolderToken?: string | null;
  /** 在阅读器里点了某一篇的「伴读」时递增，用来自动打开抽屉并选中这篇。 */
  seed?: { itemId: string; at: number } | null;
};

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function favTimeIn(item: LibraryItem, token: string): number {
  const times = item.memberships
    .filter((membership) => membership.folderToken === token && membership.favTime != null)
    .map((membership) => membership.favTime as number);
  return times.length ? Math.max(...times) : 0;
}

const MUTED_LINE = "color-mix(in srgb, var(--ink) 13%, transparent)";
const SOFT_FILL = "color-mix(in srgb, var(--ink) 4%, transparent)";
const SOFT_INK = "color-mix(in srgb, var(--ink) 78%, transparent)";

export function AiCompanion({ library, activeFolderToken = null, seed = null }: AiCompanionProps) {
  const [open, setOpen] = useState(false);
  const [passage, setPassage] = useState("");
  const [question, setQuestion] = useState("");
  const [action, setAction] = useState<CompanionAction>("explain");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<CompanionEntry[]>([]);
  const [itemId, setItemId] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const lastEntryRef = useRef<HTMLElement | null>(null);

  const candidates = useMemo(() => {
    if (!library) return [];
    if (!activeFolderToken) return library.items.slice(0, 30);
    const inFolder = library.items
      .filter((item) => item.memberships.some((membership) => membership.folderToken === activeFolderToken))
      .sort((left, right) => favTimeIn(right, activeFolderToken) - favTimeIn(left, activeFolderToken));
    return inFolder.slice(0, 30);
  }, [library, activeFolderToken]);

  const item = useMemo(() => {
    if (!itemId || !library) return null;
    return library.items.find((entry) => entry.id === itemId) ?? null;
  }, [itemId, library]);

  const context: CompanionContext = useMemo(() => {
    const folderName =
      (item ? item.memberships.find((membership) => membership.folderToken === activeFolderToken)?.folderTitle : "") ||
      (item?.memberships[0]?.folderTitle ?? "") ||
      (library?.folders.find((folder) => folder.urlToken === activeFolderToken)?.displayName ?? "");
    return {
      folder: folderName,
      title: item?.title ?? "",
      summary: item?.summary ?? "",
      url: item?.url ?? "",
    };
  }, [item, activeFolderToken, library]);

  const [seenSeed, setSeenSeed] = useState<number | null>(null);
  if (seed && seed.at !== seenSeed) {
    setSeenSeed(seed.at);
    setOpen(true);
    setItemId(seed.itemId);
  }

  useEffect(() => {
    if (!open) return;
    const textarea = inputRef.current;
    textarea?.focus({ preventScroll: true });
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    const thread = threadRef.current;
    if (!thread || !open) return;
    // 等待时贴着底部；出结果后回到这一条的开头，先看结论再从第一段读。
    if (busy) {
      thread.scrollTop = thread.scrollHeight;
      return;
    }
    const target = lastEntryRef.current;
    if (!target) return;
    const offset = target.getBoundingClientRect().top - thread.getBoundingClientRect().top + thread.scrollTop - 6;
    thread.scrollTop = Math.max(0, offset);
  }, [entries.length, busy, open]);

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setError("剪贴板是空的。");
        return;
      }
      setPassage(text.trim().slice(0, PASSAGE_LIMIT));
      setError(null);
      inputRef.current?.focus({ preventScroll: true });
    } catch {
      setError("浏览器不让读剪贴板，直接按 Ctrl+V 贴进来就行。");
    }
  }

  async function send() {
    const text = passage.trim();
    if (!text) {
      setError("先把你看不懂的那段贴进来。");
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    if (text.length > PASSAGE_LIMIT) {
      setError(`这段太长了，先贴 ${PASSAGE_LIMIT} 字以内的一小段。`);
      return;
    }

    setBusy(true);
    setError(null);
    const history = entries.slice(-2).flatMap((entry) => [
      { role: "user" as const, content: `${actionLabel(entry.action)}：${entry.passage.slice(0, 300)}` },
      {
        role: "assistant" as const,
        content: [entry.reply.oneLine, ...entry.reply.blocks.map((block) => `${block.label}：${block.text}`)].join("\n"),
      },
    ]);

    try {
      const response = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passage: text, question, action, context, history }),
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: unknown;
        label?: unknown;
        source?: unknown;
        reply?: unknown;
      };
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "接口没答上来，再试一次。");
        return;
      }
      if (!data.reply || typeof data.reply !== "object") {
        setError("接口返回的形状不对，再试一次。");
        return;
      }
      setEntries((current) => [
        ...current,
        {
          id: uid(),
          action,
          passage: text,
          question: question.trim(),
          label: typeof data.label === "string" ? data.label : "",
          source: data.source === "llm" ? "llm" : "fallback",
          reply: data.reply as CompanionReply,
        },
      ]);
      setPassage("");
      setQuestion("");
    } catch {
      setError("没连上本地接口，确认 dev 还在跑。");
    } finally {
      setBusy(false);
    }
  }

  function askFollowUp(entry: CompanionEntry, text: string) {
    setPassage(entry.passage);
    setQuestion(text);
    inputRef.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls="ai-companion-panel"
        className={`fixed bottom-[84px] right-4 z-[60] flex h-[50px] items-center gap-2 rounded-full border pl-3 pr-4 text-[var(--ink)] shadow-[0_18px_46px_rgba(0,0,0,0.42)] backdrop-blur-md transition duration-300 hover:-translate-y-0.5 sm:bottom-[88px] sm:right-5 ${
          open ? "pointer-events-none translate-x-3 opacity-0" : "opacity-100"
        }`}
        style={{
          background: "color-mix(in srgb, var(--panel) 82%, transparent)",
          borderColor: "color-mix(in srgb, var(--ink) 20%, transparent)",
        }}
      >
        <span
          className="flex h-8 w-8 items-center justify-center rounded-full"
          style={{ background: "color-mix(in srgb, var(--ink) 88%, transparent)", color: "var(--panel)" }}
        >
          <Sparkles size={15} strokeWidth={1.7} aria-hidden />
        </span>
        <span className="text-[12px] tracking-[0.1em]">AI 伴读</span>
      </button>

      <aside
        id="ai-companion-panel"
        role="dialog"
        aria-label="AI 伴读"
        aria-hidden={!open}
        inert={!open}
        className="fixed right-0 top-0 z-[70] flex h-full w-full max-w-[430px] flex-col border-l text-[var(--ink)] shadow-[-32px_0_90px_rgba(0,0,0,0.45)] backdrop-blur-xl"
        style={{
          background: "color-mix(in srgb, var(--panel) 94%, transparent)",
          borderColor: MUTED_LINE,
          transform: open ? "none" : "translateX(100%)",
          transition: "transform 340ms cubic-bezier(.2,.85,.25,1)",
        }}
      >
        <header className="flex items-start justify-between gap-3 border-b px-5 pb-4 pt-5" style={{ borderColor: MUTED_LINE }}>
          <div className="min-w-0">
            <p className="text-[9px] tracking-[0.34em]" style={{ color: "var(--muted)" }}>
              AI 伴读 · READ WITH ME
            </p>
            <h2 className="brand-name mt-2 text-[21px] leading-tight">看不懂的那段，丢进来</h2>
            <p className="mt-1.5 text-[10.5px] leading-5" style={{ color: "var(--muted)" }}>
              不上传你的收藏，只把贴进来的这段和文章标题发给模型。
            </p>
          </div>
          <div className="flex flex-none items-center gap-1">
            {entries.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setEntries([]);
                  setError(null);
                }}
                className="rounded-full px-2 py-1 text-[10px] tracking-[0.08em] transition hover:opacity-100"
                style={{ color: "var(--muted)" }}
              >
                清空
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="收起伴读"
              className="flex h-7 w-7 items-center justify-center rounded-full border transition hover:opacity-100"
              style={{ borderColor: MUTED_LINE, color: "var(--muted)" }}
            >
              <X size={14} strokeWidth={1.7} aria-hidden />
            </button>
          </div>
        </header>

        <div className="border-b px-5 py-3.5" style={{ borderColor: MUTED_LINE }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[9.5px] tracking-[0.22em]" style={{ color: "var(--muted)" }}>
              正在读
            </p>
            <span className="text-[10px]" style={{ color: "var(--muted)" }}>
              {candidates.length} 篇可选
            </span>
          </div>
          <select
            value={itemId}
            onChange={(event) => setItemId(event.target.value)}
            className="mt-2 w-full rounded-lg border px-2.5 py-2 text-[12px] outline-none transition"
            style={{
              borderColor: MUTED_LINE,
              background: "color-mix(in srgb, var(--panel) 96%, var(--ink) 4%)",
              color: "var(--ink)",
            }}
          >
            <option value="">不指定文章（只看这一段）</option>
            {candidates.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.title.length > 34 ? `${entry.title.slice(0, 34)}…` : entry.title}
              </option>
            ))}
          </select>
          <p className="mt-2 text-[10.5px] leading-5" style={{ color: "var(--muted)" }}>
            {context.title
              ? `回答会贴着「${context.title.length > 18 ? `${context.title.slice(0, 18)}…` : context.title}」讲。`
              : "选一篇文章，回答会更贴原文；不选也能解释。"}
          </p>
        </div>

        <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {entries.length === 0 ? (
            <div className="rounded-xl border p-4" style={{ borderColor: MUTED_LINE, background: SOFT_FILL }}>
              <p className="text-[11px] tracking-[0.16em]" style={{ color: "var(--muted)" }}>
                这么用
              </p>
              <ol className="mt-3 space-y-2.5 text-[12px] leading-6" style={{ color: SOFT_INK }}>
                <li>
                  <span style={{ color: "var(--muted)" }}>01</span> 点开收藏夹里的某一篇，在知乎那边读到卡住的地方。
                </li>
                <li>
                  <span style={{ color: "var(--muted)" }}>02</span> 选中那一段复制，回到这里贴进下面的框。
                </li>
                <li>
                  <span style={{ color: "var(--muted)" }}>03</span> 问一句「这里我看不懂」，它会拆句子、补前置概念。
                </li>
              </ol>
              <p className="mt-3 border-t pt-3 text-[10.5px] leading-5" style={{ borderColor: MUTED_LINE, color: "var(--muted)" }}>
                没接模型时也能用：会退成本地拆句，并明确标出来。
              </p>
            </div>
          ) : (
            entries.map((entry, entryIndex) => (
              <article
                key={entry.id}
                ref={entryIndex === entries.length - 1 ? lastEntryRef : undefined}
                className="mb-6 last:mb-2"
              >
                <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: MUTED_LINE, background: SOFT_FILL }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] tracking-[0.18em]" style={{ color: "var(--muted)" }}>
                      {actionLabel(entry.action)} · 原文
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpanded((current) => ({ ...current, [entry.id]: !current[entry.id] }))}
                      className="text-[10px] transition hover:opacity-100"
                      style={{ color: "var(--muted)" }}
                    >
                      {expanded[entry.id] ? "收起" : "展开"}
                    </button>
                  </div>
                  <p
                    className={`mt-1.5 text-[11.5px] leading-6 ${expanded[entry.id] ? "whitespace-pre-line" : "line-clamp-3"}`}
                    style={{ color: SOFT_INK }}
                  >
                    {entry.passage}
                  </p>
                  {entry.question ? (
                    <p className="mt-2 text-[11px] leading-5" style={{ color: "var(--muted)" }}>
                      你的问题：{entry.question}
                    </p>
                  ) : null}
                </div>

                <div className="mt-3">
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-[3px] text-[9px] tracking-[0.12em]"
                    style={{
                      borderColor: MUTED_LINE,
                      color: entry.source === "llm" ? "var(--muted)" : "color-mix(in srgb, #e0a87a 88%, var(--ink))",
                    }}
                  >
                    {entry.source === "llm" ? "AI 伴读" : entry.label || "本地拆句"}
                  </span>
                  <p className="mt-2.5 text-[13px] font-medium leading-6">{entry.reply.oneLine}</p>

                  {entry.reply.blocks.map((block) => (
                    <div key={block.label} className="mt-3">
                      <p className="text-[9.5px] tracking-[0.2em]" style={{ color: "var(--muted)" }}>
                        {block.label}
                      </p>
                      <p className="mt-1 whitespace-pre-line text-[12.5px] leading-[1.9]" style={{ color: SOFT_INK }}>
                        {block.text}
                      </p>
                    </div>
                  ))}

                  {entry.reply.terms.length > 0 ? (
                    <div className="mt-3">
                      <p className="text-[9.5px] tracking-[0.2em]" style={{ color: "var(--muted)" }}>
                        先弄懂这几个词
                      </p>
                      <ul className="mt-1.5 space-y-1.5">
                        {entry.reply.terms.map((term) => (
                          <li key={term.term} className="text-[12px] leading-6">
                            <span className="font-medium">{term.term}</span>
                            <span style={{ color: "var(--muted)" }}> — {term.note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {entry.reply.followUps.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {entry.reply.followUps.map((text) => (
                        <button
                          key={text}
                          type="button"
                          onClick={() => askFollowUp(entry, text)}
                          className="rounded-full border px-2.5 py-1 text-[10.5px] transition hover:-translate-y-px"
                          style={{ borderColor: MUTED_LINE, color: SOFT_INK }}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </article>
            ))
          )}

          {busy ? (
            <div className="mb-4 flex items-center gap-2 text-[11.5px]" style={{ color: "var(--muted)" }}>
              <span className="flex gap-1">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:160ms]" />
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:320ms]" />
              </span>
              正在读这段…
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="mb-2 rounded-lg border px-3 py-2 text-[11.5px] leading-5" style={{ borderColor: "color-mix(in srgb, #e08a7a 40%, transparent)", color: "#e08a7a" }}>
              {error}
            </p>
          ) : null}
        </div>

        <div className="border-t px-5 pb-5 pt-4" style={{ borderColor: MUTED_LINE }}>
          <label className="text-[9.5px] tracking-[0.22em]" style={{ color: "var(--muted)" }} htmlFor="companion-passage">
            贴一段看不懂的原文
          </label>
          <textarea
            id="companion-passage"
            ref={inputRef}
            rows={3}
            value={passage}
            onChange={(event) => setPassage(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="在知乎那边选中 → Ctrl+C → 回到这里 Ctrl+V"
            className="mt-2 w-full resize-none rounded-xl border bg-transparent px-3 py-2.5 text-[12.5px] leading-6 outline-none transition placeholder:opacity-40"
            style={{ borderColor: MUTED_LINE, color: "var(--ink)" }}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void pasteFromClipboard()}
              className="text-[10.5px] underline decoration-dotted underline-offset-2 transition hover:opacity-100"
              style={{ color: "var(--muted)" }}
            >
              粘贴剪贴板
            </button>
            <span
              className="text-[10px] tabular-nums"
              style={{ color: passage.length > PASSAGE_LIMIT ? "#e08a7a" : "var(--muted)" }}
            >
              {passage.length} / {PASSAGE_LIMIT}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {COMPANION_ACTIONS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                title={entry.hint}
                aria-pressed={action === entry.id}
                onClick={() => setAction(entry.id)}
                className="rounded-full border px-2.5 py-1 text-[10.5px] transition hover:-translate-y-px"
                style={
                  action === entry.id
                    ? { borderColor: "var(--press)", background: "var(--press)", color: "var(--press-ink)" }
                    : { borderColor: MUTED_LINE, color: SOFT_INK }
                }
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="mt-2.5 flex items-stretch gap-2">
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder="想问什么？可留空"
              className="h-11 min-w-0 flex-1 rounded-lg border bg-transparent px-3 text-[12px] outline-none transition placeholder:opacity-40"
              style={{ borderColor: MUTED_LINE, color: "var(--ink)" }}
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy}
              className="h-11 flex-none rounded-lg px-5 text-[12.5px] tracking-[0.1em] transition disabled:opacity-50"
              style={{ background: "var(--press)", color: "var(--press-ink)" }}
            >
              {busy ? "正在读…" : "问 AI"}
            </button>
          </div>
          <p className="mt-2 text-center text-[10px]" style={{ color: "var(--muted)" }}>
            Ctrl / ⌘ + Enter 发送 · 回答只针对贴进来的这一段
          </p>
        </div>
      </aside>
    </>
  );
}