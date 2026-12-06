"use client";

import { Settings } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type Appearance = "light" | "dark" | "bloom";

const APPEARANCES: { id: Appearance; label: string }[] = [
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
  { id: "bloom", label: "蓝粉" },
];

function readAppearance(): Appearance {
  const mode = document.documentElement.dataset.mode;
  return mode === "dark" || mode === "bloom" ? mode : "light";
}

function subscribeAppearance(onChange: () => void) {
  window.addEventListener("cangxu-appearance", onChange);
  return () => window.removeEventListener("cangxu-appearance", onChange);
}

function setAppearance(mode: Appearance) {
  document.documentElement.dataset.mode = mode;
  localStorage.setItem("cangxu-appearance", mode);
  window.dispatchEvent(new Event("cangxu-appearance"));
}

type SettingsMenuProps = {
  browseSection?: "folders" | "entries" | "tree" | null;
  onBrowse?: (section: "folders" | "entries" | "tree") => void;
  onClearKey?: () => void;
  browseHint?: string;
};

export function SettingsMenu({ browseSection = null, onBrowse, onClearKey, browseHint }: SettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const mode = useSyncExternalStore(subscribeAppearance, readAppearance, () => "light" as Appearance);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        className="tap inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm text-[var(--ink)] opacity-75 hover:opacity-100"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Settings size={15} strokeWidth={1.6} aria-hidden />
        <span>设置</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" aria-hidden onClick={close} />
          <div
            ref={panelRef}
            role="dialog"
            aria-label="设置"
            tabIndex={-1}
            style={{ animation: "cangxu-settings-in 190ms cubic-bezier(.2,.8,.2,1) both" }}
            className="absolute right-0 top-full z-50 mt-3 w-72 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[var(--lift)] outline-none"
          >
            <style>{`@keyframes cangxu-settings-in{from{opacity:0;transform:translateY(-7px) scale(.97)}to{opacity:1;transform:none}}`}</style>
            <p className="text-sm font-medium">设置</p>

            {onBrowse && (
              <div className="mt-4">
                <p className="text-xs text-[var(--muted)]">浏览</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="pill flex-1"
                    aria-pressed={browseSection === "folders"}
                    onClick={() => {
                      onBrowse("folders");
                      close();
                    }}
                  >
                    收藏夹
                  </button>
                  <button
                    type="button"
                    className="pill flex-1"
                    aria-pressed={browseSection === "entries"}
                    onClick={() => {
                      onBrowse("entries");
                      close();
                    }}
                  >
                    条目
                  </button>
                  <button
                    type="button"
                    className="pill flex-1"
                    aria-pressed={browseSection === "tree"}
                    onClick={() => {
                      onBrowse("tree");
                      close();
                    }}
                  >
                    层级结构
                  </button>
                </div>
                {browseHint ? <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">{browseHint}</p> : null}
              </div>
            )}

            <div className={`${onBrowse ? "mt-4 border-t border-[var(--line)] pt-4" : "mt-4"}`}>
              <p className="text-xs text-[var(--muted)]">外观</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {APPEARANCES.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className="pill"
                    aria-pressed={mode === entry.id}
                    onClick={() => setAppearance(entry.id)}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </div>

            {onClearKey && (
              <div className="mt-4 border-t border-[var(--line)] pt-4">
                <p className="text-xs text-[var(--muted)]">账号</p>
                <button
                  type="button"
                  className="tap mt-2 rounded text-sm text-[var(--destructive)] underline-offset-2 hover:underline"
                  onClick={() => {
                    onClearKey();
                    close();
                  }}
                >
                  清除本次密钥
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
