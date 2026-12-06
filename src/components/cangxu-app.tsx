"use client";

import { useState, type CSSProperties } from "react";

import { AiCompanion } from "@/components/ai-companion";
import { EntriesView } from "@/components/entries-view";
import { TreeView } from "@/components/tree-view";
import { SettingsMenu } from "@/components/settings-menu";
import { StarlitStage } from "@/components/starlit-stage";
import type { HierarchyResult, LibraryItem, LibrarySnapshot } from "@/lib/types";

type Section = "folders" | "entries" | "tree" | "graph";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "folders", label: "书架" },
  { id: "entries", label: "条目" },
  { id: "tree", label: "层级结构" },
  { id: "graph", label: "书海" },
];

const MAIN_SECTIONS = SECTIONS.filter((entry) => entry.id === "folders" || entry.id === "graph");

async function readJson(response: Response): Promise<{ ok: boolean; data: unknown }> {
  const data = (await response.json().catch(() => ({}))) as unknown;
  return { ok: response.ok, data };
}

function errorFrom(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string" && data.error.trim()) {
    return data.error;
  }
  return fallback;
}

export function CangxuApp() {
  const [key, setKey] = useState("");
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibrarySnapshot | null>(null);
  const [hierarchy, setHierarchy] = useState<HierarchyResult | null>(null);
  const [hierarchyError, setHierarchyError] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("folders");
  const [readerToken, setReaderToken] = useState<string | null>(null);
  const [companionSeed, setCompanionSeed] = useState<{ itemId: string; at: number } | null>(null);

  function openCompanion(item: LibraryItem) {
    setCompanionSeed({ itemId: item.id, at: Date.now() });
  }

  async function loadLibrary(source: "auto" | "fixture", refresh: boolean) {
    const params = new URLSearchParams();
    if (refresh) params.set("refresh", "1");
    if (source === "fixture") params.set("source", "fixture");
    const suffix = params.size ? `?${params.toString()}` : "";
    const libraryResult = await readJson(await fetch(`/api/library${suffix}`, { cache: "no-store" }));
    if (!libraryResult.ok) {
      setStarted(false);
      setError(errorFrom(libraryResult.data, "读取失败。"));
      return;
    }
    setLibrary(libraryResult.data as LibrarySnapshot);
    setStarted(true);
    setError(null);
    const hierarchyResult = await readJson(await fetch(`/api/hierarchy${suffix}`, { cache: "no-store" }));
    if (!hierarchyResult.ok) {
      setHierarchy(null);
      setHierarchyError(errorFrom(hierarchyResult.data, "层级没有整理出来。"));
      return;
    }
    setHierarchy(hierarchyResult.data as HierarchyResult);
    setHierarchyError(null);
  }

  async function start(source: "auto" | "fixture") {
    setLoading(true);
    setError(null);
    try {
      if (source === "auto") {
        const session = await readJson(
          await fetch("/api/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key }),
          }),
        );
        setKey("");
        if (!session.ok) {
          setError(errorFrom(session.data, "密钥没有记下。"));
          return;
        }
      }
      await loadLibrary(source, false);
    } catch {
      setError("页面没有连上本地接口。");
    } finally {
      setLoading(false);
    }
  }

  async function clearKey() {
    await fetch("/api/session", { method: "DELETE" });
    setKey("");
    setStarted(false);
    setLibrary(null);
    setHierarchy(null);
    setHierarchyError(null);
    setError(null);
  }

  const sectionLabel = SECTIONS.find((entry) => entry.id === section)?.label ?? "";
  const isStage = section === "folders" || section === "graph";

  const immersive = started && isStage;
  const shellStyle = !started || immersive
    ? ({
        "--ink": "#f4f1ea",
        "--muted": "#a8a399",
        "--line": "rgba(255,255,255,0.14)",
        "--panel": "#121110",
        "--press": "#f4f1ea",
        "--press-ink": "#141311",
        "--destructive": "#e08a7a",
      } as CSSProperties)
    : undefined;

  const stageMode = section === "graph" ? "graph" : "folders";

  if (!started) {
    return (
      <div
        className="relative flex min-h-screen w-full items-center justify-center overflow-y-auto bg-[#050505] px-5 py-12 text-[#f4f1ea] sm:py-16"
        style={shellStyle}
      >
        <div
          aria-hidden
          className="absolute inset-0 bg-cover"
          style={{
            backgroundImage: "url('/library-dome.jpg')",
            backgroundPosition: "center 34%",
            filter: "blur(1.5px) brightness(0.72)",
          }}
        />
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(2,3,8,0.82) 0%, rgba(2,3,8,0.32) 46%, rgba(2,3,8,0.9) 100%)",
          }}
        />
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background: "radial-gradient(circle at 50% 43%, rgba(216,196,137,0.08), transparent 52%)",
          }}
        />

        <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <p className="brand-name text-2xl tracking-[0.12em] text-[#f4f1ea]">藏序</p>
          <SettingsMenu
            browseSection={null}
            browseHint="还没进入时，会先用本地样例打开"
            onBrowse={(next) => {
              setSection(next);
              void start("fixture");
            }}
          />
        </header>

        <main className="relative z-10 w-full max-w-[430px]">
          <div className="rounded-[26px] border border-white/10 bg-[rgba(6,6,10,0.58)] p-7 shadow-[0_35px_110px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:p-9">
            <p className="text-[9.5px] tracking-[0.38em] text-[rgba(216,196,137,0.6)]">THE STARLIT LIBRARY</p>
            <h1 className="brand-name mt-5 text-[32px] leading-tight tracking-[0.08em] text-[#f4f1ea]">
              进入藏书楼
            </h1>
            <p className="mt-3 text-[12.5px] leading-6 text-white/50">藏器待时，序守我思</p>
            <div className="mt-7 h-px w-10 bg-[rgba(216,196,137,0.5)]" />

            <form
              className="mt-7 flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void start("auto");
              }}
            >
              <label className="text-[9.5px] tracking-[0.22em] text-white/35" htmlFor="access-key">
                访问密钥
              </label>
              <input
                id="access-key"
                type="password"
                autoComplete="off"
                value={key}
                placeholder="知乎开放平台 Access Secret"
                onChange={(event) => setKey(event.target.value)}
                className="h-12 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-[13px] text-white outline-none transition placeholder:text-white/25 focus:border-[rgba(216,196,137,0.55)] focus:bg-white/[0.06]"
              />
              <button
                type="submit"
                disabled={loading}
                className="mt-2 h-12 rounded-xl bg-[#e9e1cf] text-[13px] tracking-[0.14em] text-[#171510] transition hover:bg-[#f4eddf] disabled:opacity-60"
              >
                {loading ? "正在呈现…" : "开始呈现"}
              </button>
              <button
                type="button"
                onClick={() => void start("fixture")}
                className="mt-2 self-center text-[11px] tracking-[0.08em] text-white/40 transition hover:text-white/80"
              >
                先逛本地样例 →
              </button>
            </form>

            {error && (
              <div className="mt-5 text-[11.5px] leading-6 text-[#e08a7a]" role="alert">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => void start("fixture")}
                  className="mt-1 text-white/50 underline underline-offset-4 hover:text-white/80"
                >
                  用本地样例预览
                </button>
              </div>
            )}

            <p className="mt-8 border-t border-white/[0.08] pt-4 text-[9.5px] leading-5 tracking-[0.08em] text-white/25">
              密钥只用于本次会话读取你授权的收藏夹，不会回显，也不爬取公开页面。
            </p>
          </div>
        </main>
      </div>
    );
  }

  if (immersive && library) {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-[#050505] text-[#f4f1ea]" style={shellStyle}>
        <div className="absolute inset-0 flex">
          <StarlitStage
            library={library}
            mode={stageMode}
            onModeChange={setSection}
            hierarchy={hierarchy}
            fullBleed
            onReaderChange={setReaderToken}
            onCompanion={openCompanion}
          />
        </div>

        <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-4 px-5 py-4 sm:px-8">
          <button
            type="button"
            className="pointer-events-auto brand-name text-2xl text-[#f4f1ea]"
            onClick={() => setStarted(false)}
          >
            藏序
          </button>
          <div className="pointer-events-auto">
            <SettingsMenu
              browseSection={section === "folders" ? "folders" : null}
              onBrowse={setSection}
              onClearKey={() => void clearKey()}
            />
          </div>
        </header>

        <nav className="absolute left-5 top-[62px] z-30 flex flex-wrap gap-2 sm:left-8">
          {MAIN_SECTIONS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="pill backdrop-blur-sm"
              aria-pressed={section === entry.id}
              onClick={() => setSection(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </nav>

        <AiCompanion library={library} activeFolderToken={readerToken} seed={companionSeed} />
      </div>
    );
  }

  return (
    <div className={immersive ? "min-h-screen bg-[#050505] text-[#f4f1ea]" : "min-h-screen px-3 py-4 sm:px-6 sm:py-8"}>
      <div
        className={
          immersive
            ? "mx-auto flex h-screen w-full flex-col px-4 py-4 sm:px-8 sm:py-5"
            : "frame module mx-auto flex min-h-[calc(100vh-2rem)] w-full max-w-5xl flex-col px-5 py-6 sm:min-h-[calc(100vh-4rem)] sm:px-10 sm:py-8"
        }
        style={shellStyle}
      >
        {started && library && (
          <div className="flex flex-1 flex-col">
            <header className="flex items-start justify-between gap-4 px-1">
              <button type="button" className="brand-name text-2xl" onClick={() => setStarted(false)}>
                藏序
              </button>
              <div className="flex items-center gap-4">
                <SettingsMenu
                  browseSection={section === "folders" || section === "entries" || section === "tree" ? section : null}
                  onBrowse={setSection}
                  onClearKey={() => void clearKey()}
                />
              </div>
            </header>
            <nav className={immersive ? "mt-5 flex flex-wrap gap-2 px-1" : "mt-8 flex flex-wrap gap-2"}>
              {MAIN_SECTIONS.map((entry) => (
                <button key={entry.id} type="button" className="pill" aria-pressed={section === entry.id} onClick={() => setSection(entry.id)}>
                  {entry.label}
                </button>
              ))}
            </nav>
            <section className={immersive ? "mt-4 flex min-h-0 flex-1 flex-col" : "mt-8 flex flex-1 flex-col"}>
              {isStage ? (
                <StarlitStage
                  library={library}
                  mode={section}
                  onModeChange={setSection}
                  hierarchy={hierarchy}
                  fullBleed={immersive}
                  onReaderChange={setReaderToken}
                  onCompanion={openCompanion}
                />
              ) : (
                <>
                  <div className="mb-4">
                    <h1 className="text-lg font-medium">{sectionLabel}</h1>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {library.folders.length} 个收藏夹 · {library.fullItemCount} 条内容
                    </p>
                  </div>
                  <div className="flex flex-1 flex-col">
                    {section === "tree" ? (
                      <TreeView library={library} hierarchy={hierarchy} error={hierarchyError} />
                    ) : (
                      <EntriesView library={library} />
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>

      {started && library ? (
        <AiCompanion library={library} activeFolderToken={readerToken} seed={companionSeed} />
      ) : null}
    </div>
  );
}
