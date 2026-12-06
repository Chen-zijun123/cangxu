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
  color-scheme: dark;
}
html[data-mode="bloom"] {
  --paper: #fcffff;
  --panel: rgba(252, 255, 255, 0.86);
  --panel-raised: rgba(255, 255, 255, 0.72);
  --ink: #14324a;
  --muted: #5d7384;
  --line: #d7e8ef;
  --press: #0593c6;
  --press-ink: #fcffff;
  --spot: #d83995;
  color-scheme: light;
}
html, body {
  background: var(--paper);
  color: var(--ink);
  background-image: none;
}
html[data-mode="bloom"] body {
  background-image: linear-gradient(180deg, #fcffff 0%, #f5fcfe 68%, #e8f6fb 100%);
}
html[data-mode="bloom"] .frame {
  background: rgba(252, 255, 255, 0.8);
  border-color: rgba(5, 147, 198, 0.2);
  box-shadow: 0 18px 48px rgba(5, 147, 198, 0.08);
  backdrop-filter: blur(12px);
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
.pill[aria-pressed="true"] {
  background: var(--press);
  color: var(--press-ink);
  border-color: var(--press);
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
