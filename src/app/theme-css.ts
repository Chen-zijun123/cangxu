export const themeCss = `
:root {
  --paper: #f4f3ef;
  --panel: #ffffff;
  --panel-raised: #f7f6f2;
  --ink: #1c1b19;
  --muted: #6f6a62;
  --line: #e4e0d8;
  --background: var(--paper);
  --foreground: var(--ink);
  --card: var(--panel);
  --card-foreground: var(--ink);
  --popover: var(--panel);
  --popover-foreground: var(--ink);
  --primary: var(--ink);
  --primary-foreground: #fafaf8;
  --secondary: var(--panel-raised);
  --secondary-foreground: var(--ink);
  --muted-foreground: var(--muted);
  --accent: var(--panel-raised);
  --accent-foreground: var(--ink);
  --destructive: #9a4038;
  --border: var(--line);
  --input: var(--line);
  --ring: var(--ink);
  --mint: #8a8478;
  --press: #1c1b19;
  --press-ink: #fafaf8;
  --spot: #1c1b19;
  --line-strong: #c8c4bc;
  --lift: 0 10px 28px rgba(28, 27, 25, 0.06);
  --lift-press: 0 3px 10px rgba(28, 27, 25, 0.05);
  --radius: 18px;
  color-scheme: light;
}
html[data-mode="dark"] {
  --paper: #141311;
  --panel: #1c1b18;
  --panel-raised: #262420;
  --ink: #f4f1ea;
  --muted: #b3ab9f;
  --line: #34322c;
  --press: #f4f1ea;
  --press-ink: #141311;
  --spot: #f4f1ea;
  --line-strong: #4a463e;
  --lift: 0 10px 28px rgba(0, 0, 0, 0.35);
  --lift-press: 0 3px 10px rgba(0, 0, 0, 0.28);
  color-scheme: dark;
}
html[data-mode="bloom"] {
  --paper: #fcffff;
  --panel: #ffffff;
  --panel-raised: #ffffff;
  --ink: #1c1b19;
  --muted: #6f6a62;
  --line: #e6e4e0;
  --press: #0593c6;
  --press-ink: #ffffff;
  --spot: #d83995;
  --line-strong: #c8c4bc;
  --lift: 0 10px 28px rgba(28, 27, 25, 0.06);
  --lift-press: 0 3px 10px rgba(28, 27, 25, 0.05);
  color-scheme: light;
}
html, body {
  background: var(--paper);
  color: var(--ink);
  background-image: none;
}
html[data-mode="bloom"] .zhihu-link {
  color: var(--spot);
}
body {
  font-family: "Segoe UI", "Microsoft YaHei", "WenQuanYi Micro Hei", system-ui, sans-serif;
}
.brand-name {
  font-family: "Iowan Old Style", Palatino, "Palatino Linotype", "Songti SC", "Noto Serif SC", serif;
  letter-spacing: 0.08em;
}
.frame {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 28px;
}
.pill {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--ink);
  padding: 0.4rem 0.95rem;
  font-size: 0.92rem;
}
.pill, .outline-toggle, .tap {
  transition: background-color 200ms ease, color 200ms ease, border-color 200ms ease, transform 200ms ease, box-shadow 200ms ease, filter 200ms ease;
}
.pill:hover, .outline-toggle:hover, .tap:hover {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
  transform: translateY(-2px);
}
.pill[aria-pressed="true"] {
  background: var(--press);
  color: var(--press-ink);
  border-color: var(--press);
}
.pill[aria-pressed="true"]:hover {
  background: var(--press);
  filter: brightness(0.94);
  transform: translateY(-2px);
}
.pill:active, .outline-toggle:active, .tap:active,
.pill[aria-pressed="true"]:active {
  transform: translateY(0) scale(0.96);
  filter: none;
}
.tap:disabled:hover, .tap:disabled:active {
  transform: none;
  background: transparent;
}
.tap[aria-pressed="true"]:hover {
  background: var(--press);
  filter: brightness(0.94);
  transform: translateY(-2px);
}
.module {
  transition: border-color 220ms ease, box-shadow 220ms ease;
}
.module:hover {
  border-color: var(--line-strong);
  box-shadow: var(--lift);
}
.module:active {
  box-shadow: var(--lift-press);
}
.outline-toggle {
  display: inline-flex;
  width: 36px;
  height: 28px;
  flex: none;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
  color: var(--muted);
}
.outline-toggle[aria-pressed="true"] {
  border-color: var(--press);
  color: var(--press);
}
.row-line {
  border-bottom: 1px solid var(--line);
}
.clip {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
`;
