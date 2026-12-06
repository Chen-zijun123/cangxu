"use client";

import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

export type ThemeMode = "light" | "dark";
export type ThemeStyle = "tech" | "cyber" | "literary";

const STYLES: { id: ThemeStyle; label: string }[] = [
  { id: "tech", label: "极简科技" },
  { id: "cyber", label: "赛博朋克" },
  { id: "literary", label: "文艺" },
];

const EVENT = "cangxu-theme";

function parseStyle(value: string | undefined): ThemeStyle {
  return value === "cyber" || value === "literary" ? value : "tech";
}

function snapshot(): string {
  const mode: ThemeMode = document.documentElement.dataset.mode === "light" ? "light" : "dark";
  const style = parseStyle(document.documentElement.dataset.style);
  return `${mode}:${style}`;
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener(EVENT, onStoreChange);
  return () => window.removeEventListener(EVENT, onStoreChange);
}

function applyTheme(mode: ThemeMode, style: ThemeStyle) {
  const root = document.documentElement;
  root.dataset.mode = mode;
  root.dataset.style = style;
  root.classList.toggle("dark", mode === "dark");
  localStorage.setItem("cangxu-mode", mode);
  localStorage.setItem("cangxu-style", style);
  window.dispatchEvent(new Event(EVENT));
}

export function ThemeControls() {
  const value = useSyncExternalStore(subscribe, snapshot, () => "dark:tech");
  const [mode, style] = value.split(":") as [ThemeMode, ThemeStyle];

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => applyTheme(mode === "dark" ? "light" : "dark", style)}>
        {mode === "dark" ? "浅色" : "深色"}
      </Button>
      {STYLES.map((entry) => (
        <Button
          key={entry.id}
          type="button"
          size="sm"
          variant={style === entry.id ? "default" : "outline"}
          aria-pressed={style === entry.id}
          onClick={() => applyTheme(mode, entry.id)}
        >
          {entry.label}
        </Button>
      ))}
    </div>
  );
}
