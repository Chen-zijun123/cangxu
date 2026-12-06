"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { BookReader, type ReaderOrigin } from "@/components/book-reader";
import type { HierarchyResult, LibraryFolder, LibraryItem, LibrarySnapshot } from "@/lib/types";

type Mode = "folders" | "graph";

type Palette = { base: string; dark: string; light: string; accent: string };

type ShelfRect = { cx: number; cy: number; w: number; h: number; row: number };

type SceneBook = {
  folder: LibraryFolder;
  items: LibraryItem[];
  count: number;
  palette: Palette;
  shelf: ShelfRect;
  star: { x: number; y: number; r: number };
  phase: number;
};

type Scene = {
  W: number;
  H: number;
  books: SceneBook[];
  edges: { a: number; b: number; w: number }[];
  caseRect: { left: number; right: number; top: number; bottom: number };
  rowTops: number[];
  rowH: number;
};

type Sky = {
  canvas: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
  twinkles: { x: number; y: number; r: number; a: number; phase: number; speed: number }[];
  brights: { x: number; y: number; r: number; phase: number }[];
};

type HitBook = { token: string; cx: number; cy: number; w: number; h: number };
type HitStar = { token: string; x: number; y: number; r: number };

const PALETTE: Palette[] = [
  { base: "#33402f", dark: "#0f140d", light: "#4d5c43", accent: "#c0a469" },
  { base: "#542927", dark: "#1a0908", light: "#733a35", accent: "#c5a068" },
  { base: "#28323f", dark: "#0a0f16", light: "#3d4d61", accent: "#b99c63" },
  { base: "#503c28", dark: "#18110a", light: "#6f5636", accent: "#cbae76" },
  { base: "#382b3f", dark: "#110c15", light: "#513d5a", accent: "#bfa36c" },
  { base: "#29403d", dark: "#0a1514", light: "#3f5955", accent: "#b49b66" },
  { base: "#574325", dark: "#1b140a", light: "#796038", accent: "#d3b778" },
  { base: "#333a33", dark: "#0e120e", light: "#4b564b", accent: "#b59d67" },
];

const FILLER = ["#2a332b", "#3a2724", "#26303c", "#3a2e22", "#2f2836", "#233331", "#403327"];

function hashOf(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

function smooth(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function ellipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
}

function bezier(p0: number, p1: number, p2: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * p0 + 2 * mt * t * p1 + t * t * p2;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function mixColor(from: string, to: string, t: number, alpha = 1): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return `rgba(${Math.round(lerp(a[0], b[0], t))}, ${Math.round(lerp(a[1], b[1], t))}, ${Math.round(
    lerp(a[2], b[2], t),
  )}, ${alpha})`;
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

/* -------------------------------------------------------------------------- */
/* 场景排布                                                                    */
/* -------------------------------------------------------------------------- */

function buildScene(library: LibrarySnapshot, W: number, H: number): Scene {
  const folders = library.folders;
  const caseW = Math.min(W * 0.52, 690);
  const left = (W - caseW) / 2;
  const right = left + caseW;
  const top = H * 0.52;
  const bottom = H * 0.985;
  const innerTop = top + (bottom - top) * 0.03;
  const innerBottom = bottom - (bottom - top) * 0.025;
  const rowH = (innerBottom - innerTop) / 4;
  const rowTops = Array.from({ length: 4 }, (_, index) => innerTop + rowH * index);

  const rowCounts = [4, 3, 4, 3];
  const books: SceneBook[] = [];
  let cursor = 0;

  for (let row = 0; row < 4; row += 1) {
    const number = Math.min(rowCounts[row], folders.length - cursor);
    if (number <= 0) break;
    const slice = folders.slice(cursor, cursor + number);
    const widths = slice.map((folder) =>
      clamp(20 + Math.sqrt(Math.max(0, folder.itemCount)) * 1.4, 20, 30),
    );
    const gap = 12;
    const total = widths.reduce((sum, width) => sum + width, 0) + gap * (number - 1);
    let x = W / 2 - total / 2;
    slice.forEach((folder, index) => {
      const width = widths[index];
      const height = rowH * (0.76 + (hashOf(folder.urlToken) % 12) / 100);
      const palette = PALETTE[(hashOf(folder.urlToken) + index) % PALETTE.length];
      books.push({
        folder,
        items: itemsIn(library, folder),
        count: folder.itemCount,
        palette,
        shelf: { cx: x + width / 2, cy: rowTops[row] + rowH * 0.5, w: width, h: height, row },
        star: { x: 0, y: 0, r: 0 },
        phase: (hashOf(folder.urlToken) % 628) / 100,
      });
      x += width + gap;
    });
    cursor += number;
  }

  const total = books.length || 1;
  const starCx = W / 2;
  const starCy = H * 0.44;
  const starRx = Math.min(W * 0.4, 520);
  const starRy = Math.min(H * 0.31, 250);
  books.forEach((book, index) => {
    const ring = 0.58 + (index % 4) * 0.135;
    const angle = (index / total) * Math.PI * 2 + (index % 2 ? 0.16 : -0.1);
    book.star = {
      x: clamp(starCx + Math.cos(angle) * starRx * ring * 1.18, 58, W - 58),
      y: clamp(starCy + Math.sin(angle) * starRy * ring * 1.18, 78, H - 64),
      r: 9 + Math.min(15, Math.sqrt(Math.max(1, book.count)) * 2.8),
    };
  });

  const indexOf = new Map(books.map((book, index) => [book.folder.urlToken, index]));
  const pairMap = new Map<string, { a: number; b: number; w: number }>();
  for (const item of library.items) {
    const tokens = [...new Set(item.memberships.map((membership) => membership.folderToken))].filter((token) =>
      indexOf.has(token),
    );
    for (let i = 0; i < tokens.length; i += 1) {
      for (let j = i + 1; j < tokens.length; j += 1) {
        const a = indexOf.get(tokens[i])!;
        const b = indexOf.get(tokens[j])!;
        const key = [Math.min(a, b), Math.max(a, b)].join("-");
        const current = pairMap.get(key) ?? { a: Math.min(a, b), b: Math.max(a, b), w: 0 };
        current.w += 1;
        pairMap.set(key, current);
      }
    }
  }

  return {
    W,
    H,
    books,
    edges: [...pairMap.values()],
    caseRect: { left, right, top, bottom },
    rowTops,
    rowH,
  };
}

/* -------------------------------------------------------------------------- */
/* 星空底图                                                                    */
/* -------------------------------------------------------------------------- */

function buildSky(W: number, H: number, dpr: number): Sky {
  const logicalW = W * 1.3;
  const logicalH = H * 1.3;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.floor(logicalW * dpr));
  canvas.height = Math.max(2, Math.floor(logicalH * dpr));
  const g = canvas.getContext("2d");
  if (!g) {
    return { canvas, logicalW, logicalH, twinkles: [], brights: [] };
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  const rnd = makeRng(20261204);
  const base = g.createLinearGradient(0, 0, logicalW * 0.2, logicalH);
  base.addColorStop(0, "#04060f");
  base.addColorStop(0.42, "#081021");
  base.addColorStop(0.75, "#0b1630");
  base.addColorStop(1, "#060a17");
  g.fillStyle = base;
  g.fillRect(0, 0, logicalW, logicalH);

  // 星云：蓝紫冷光
  const clouds = [
    { x: 0.46, y: 0.28, r: 0.36, c: "rgba(66, 96, 190, 0.12)" },
    { x: 0.62, y: 0.52, r: 0.32, c: "rgba(92, 74, 172, 0.09)" },
    { x: 0.3, y: 0.62, r: 0.3, c: "rgba(40, 84, 152, 0.08)" },
    { x: 0.7, y: 0.18, r: 0.22, c: "rgba(120, 152, 220, 0.06)" },
  ];
  for (const cloud of clouds) {
    const cx = cloud.x * logicalW;
    const cy = cloud.y * logicalH;
    const radius = Math.max(logicalW, logicalH) * cloud.r;
    const gradient = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, cloud.c);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, logicalW, logicalH);
  }

  // 银河：一条从左上斜贯到右下的发光带
  const band = (t: number) => ({
    x: bezier(logicalW * 0.4, logicalW * 0.53, logicalW * 0.7, t),
    y: bezier(-logicalH * 0.06, logicalH * 0.44, logicalH * 1.06, t),
  });
  const tangent = (t: number) => {
    const before = band(Math.max(0, t - 0.01));
    const after = band(Math.min(1, t + 0.01));
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  };

  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 360; i += 1) {
    const t = rnd();
    const point = band(t);
    const dir = tangent(t);
    const width = lerp(logicalW * 0.045, logicalW * 0.15, Math.sin(t * Math.PI));
    const spread = (rnd() - 0.5) * width;
    const cx = point.x + -dir.y * spread;
    const cy = point.y + dir.x * spread;
    const radius = 18 + rnd() * 96;
    const tint = rnd();
    const color =
      tint > 0.72
        ? `rgba(178, 168, 232, ${0.03 + rnd() * 0.045})`
        : tint > 0.38
          ? `rgba(126, 160, 244, ${0.035 + rnd() * 0.055})`
          : `rgba(214, 228, 255, ${0.04 + rnd() * 0.065})`;
    const gradient = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gradient;
    g.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }

  // 银河里更密的小星
  for (let i = 0; i < 4200; i += 1) {
    const t = rnd();
    const point = band(t);
    const dir = tangent(t);
    const width = lerp(logicalW * 0.015, logicalW * 0.09, Math.sin(t * Math.PI));
    const spread = (rnd() + rnd() + rnd() - 1.5) * width * 0.6;
    const x = point.x + -dir.y * spread;
    const y = point.y + dir.x * spread;
    const r = 0.25 + Math.pow(rnd(), 3) * 1.5;
    const alpha = 0.26 + rnd() * 0.72;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = `rgba(${205 + Math.round(rnd() * 40)}, ${214 + Math.round(rnd() * 30)}, 255, ${alpha})`;
    g.fill();
  }
  g.restore();

  // 银河外圈的蓝色薄雾，让整条带子真正亮起来
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 150; i += 1) {
    const t = rnd();
    const point = band(t);
    const dir = tangent(t);
    const spread = (rnd() - 0.5) * logicalW * 0.2;
    const cx = point.x + -dir.y * spread;
    const cy = point.y + dir.x * spread;
    const radius = 70 + rnd() * 190;
    const gradient = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, `rgba(86, 126, 235, ${0.012 + rnd() * 0.016})`);
    gradient.addColorStop(1, "rgba(60, 90, 200, 0)");
    g.fillStyle = gradient;
    g.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }
  g.restore();

  // 暗尘带：把银河切出纹理
  g.save();
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 90; i += 1) {
    const t = rnd();
    const point = band(t);
    const dir = tangent(t);
    const spread = (rnd() - 0.5) * logicalW * 0.08;
    const cx = point.x + -dir.y * spread;
    const cy = point.y + dir.x * spread;
    const radius = 10 + rnd() * 46;
    const gradient = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, `rgba(3, 4, 10, ${0.2 + rnd() * 0.26})`);
    gradient.addColorStop(1, "rgba(3, 4, 10, 0)");
    g.fillStyle = gradient;
    g.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }
  g.restore();

  // 满天背景星
  for (let i = 0; i < 8200; i += 1) {
    const x = rnd() * logicalW;
    const y = rnd() * logicalH;
    const brightness = Math.pow(rnd(), 2.4);
    const r = 0.18 + brightness * 1.35;
    const alpha = 0.18 + rnd() * 0.75;
    const tint = rnd();
    const color =
      tint > 0.93
        ? `rgba(255, 238, 210, ${alpha})`
        : tint > 0.55
          ? `rgba(214, 226, 255, ${alpha})`
          : `rgba(245, 247, 255, ${alpha})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    if (brightness > 0.75) {
      const halo = g.createRadialGradient(x, y, 0, x, y, r * 8);
      halo.addColorStop(0, `rgba(200, 218, 255, ${alpha * 0.22})`);
      halo.addColorStop(1, "rgba(160, 190, 255, 0)");
      g.fillStyle = halo;
      g.fillRect(x - r * 8, y - r * 8, r * 16, r * 16);
    }
  }

  // 靠近地平线的一点冷光
  const horizon = g.createLinearGradient(0, logicalH * 0.55, 0, logicalH);
  horizon.addColorStop(0, "rgba(70, 100, 170, 0)");
  horizon.addColorStop(1, "rgba(70, 100, 170, 0.08)");
  g.fillStyle = horizon;
  g.fillRect(0, logicalH * 0.55, logicalW, logicalH * 0.45);

  const twinkles = Array.from({ length: 34 }, () => ({
    x: rnd(),
    y: rnd() * 0.92,
    r: 0.9 + rnd() * 1.5,
    a: 0.35 + rnd() * 0.5,
    phase: rnd() * Math.PI * 2,
    speed: 0.4 + rnd() * 1.5,
  }));

  const brights = [
    { x: 0.16, y: 0.2, r: 2.6, phase: 0.4 },
    { x: 0.68, y: 0.14, r: 1.9, phase: 2.1 },
    { x: 0.52, y: 0.36, r: 1.5, phase: 4.2 },
    { x: 0.31, y: 0.07, r: 1.4, phase: 1.2 },
    { x: 0.83, y: 0.44, r: 1.3, phase: 3.4 },
  ];

  // 参考图左上角那颗带星芒的亮星
  const hero = { x: logicalW * 0.15, y: logicalH * 0.185 };
  const heroGlow = g.createRadialGradient(hero.x, hero.y, 0, hero.x, hero.y, 46);
  heroGlow.addColorStop(0, "rgba(255,255,255,0.95)");
  heroGlow.addColorStop(0.1, "rgba(220,232,255,0.6)");
  heroGlow.addColorStop(0.42, "rgba(150,180,255,0.14)");
  heroGlow.addColorStop(1, "rgba(120,150,255,0)");
  g.fillStyle = heroGlow;
  g.fillRect(hero.x - 46, hero.y - 46, 92, 92);
  g.save();
  g.strokeStyle = "rgba(255,255,255,0.72)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(hero.x - 38, hero.y);
  g.lineTo(hero.x + 38, hero.y);
  g.moveTo(hero.x, hero.y - 38);
  g.lineTo(hero.x, hero.y + 38);
  g.stroke();
  g.strokeStyle = "rgba(220,232,255,0.28)";
  g.beginPath();
  g.moveTo(hero.x - 20, hero.y - 20);
  g.lineTo(hero.x + 20, hero.y + 20);
  g.moveTo(hero.x - 20, hero.y + 20);
  g.lineTo(hero.x + 20, hero.y - 20);
  g.stroke();
  g.restore();

  return { canvas, logicalW, logicalH, twinkles, brights };
}

function buildGrain(): HTMLCanvasElement {
  const size = 180;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  const image = g.createImageData(size, size);
  const rnd = makeRng(77);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = 100 + Math.floor(rnd() * 155);
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = Math.floor(rnd() * 26);
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/* -------------------------------------------------------------------------- */
/* 画                                                                          */
/* -------------------------------------------------------------------------- */

function drawVerticalTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  maxHeight: number,
  color: string,
) {
  const characters = [...text];
  const step = size * 1.08;
  const limit = Math.max(1, Math.floor(maxHeight / step));
  const shown = characters.length > limit ? [...characters.slice(0, Math.max(1, limit - 1)), "…"] : characters;
  ctx.font = `${size}px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  let cursor = y - ((shown.length - 1) * step) / 2;
  for (const character of shown) {
    ctx.fillText(character, x, cursor);
    cursor += step;
  }
}

function drawBookSpine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: Palette,
  count: number,
  title: string,
  titleAlpha: number,
  alpha: number,
  warm: number,
) {
  if (alpha <= 0.01 || w < 1.5 || h < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = Math.min(9, w * 0.35);
  ctx.shadowOffsetY = 5;
  const gradient = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  gradient.addColorStop(0, "#050505");
  gradient.addColorStop(0.06, palette.dark);
  gradient.addColorStop(0.22, palette.base);
  gradient.addColorStop(0.38, palette.light);
  gradient.addColorStop(0.52, palette.base);
  gradient.addColorStop(0.8, palette.base);
  gradient.addColorStop(0.92, palette.dark);
  gradient.addColorStop(1, "#060606");
  roundRect(ctx, -w / 2, -h / 2, w, h, 1.4);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;

  // 皮面细纹
  ctx.save();
  roundRect(ctx, -w / 2, -h / 2, w, h, 1.4);
  ctx.clip();
  for (let line = -w / 2 + 1.5; line < w / 2 - 1; line += 2.4) {
    ctx.strokeStyle = "rgba(0,0,0,0.05)";
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(line, -h / 2);
    ctx.lineTo(line + 0.4, h / 2);
    ctx.stroke();
  }
  ctx.restore();

  // 书脊上的凸起压带
  for (const ratio of [-0.36, 0.36]) {
    const bandY = h * ratio;
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(-w / 2 + 1, bandY - 1.4, w - 2, 1.4);
    ctx.fillStyle = "rgba(235, 205, 150, 0.16)";
    ctx.fillRect(-w / 2 + 1, bandY, w - 2, 0.7);
  }

  // 上下两条烫金细线
  ctx.fillStyle = `rgba(206, 176, 116, ${0.4 * titleAlpha + 0.1})`;
  ctx.fillRect(-w / 2 + 2.5, -h / 2 + 6.5, w - 5, 0.8);
  ctx.fillRect(-w / 2 + 2.5, h / 2 - 7.3, w - 5, 0.8);

  // 左侧一点暖光，右侧压暗
  ctx.fillStyle = `rgba(255, 224, 168, ${0.12 * warm})`;
  ctx.fillRect(-w / 2 + 0.6, -h / 2 + 1, 0.7, h - 2);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(w / 2 - 1.2, -h / 2 + 1, 0.9, h - 2);

  if (titleAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = alpha * titleAlpha;
    const fontSize = clamp(w * 0.24, 7, 9.5);
    drawVerticalTitle(
      ctx,
      title,
      0,
      -h * 0.02,
      fontSize,
      h - 16,
      count === 0 ? "rgba(196, 180, 146, 0.55)" : "rgba(230, 209, 165, 0.92)",
    );
    ctx.font = `${clamp(w * 0.15, 6, 7.5)}px "Segoe UI", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = "rgba(222, 202, 162, 0.42)";
    ctx.fillText(count === 0 ? "空" : `${count}`, 0, h / 2 - 10);
    ctx.restore();
  }
  roundRect(ctx, -w / 2, -h / 2, w, h, 1.4);
  ctx.strokeStyle = `rgba(214, 184, 124, ${0.14 + 0.12 * titleAlpha})`;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

function spineLabel(title: string): string {
  return title.replace(/[·\s]+\d{4,}.*$/, "").trim() || title;
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  twinkle = 1,
) {
  if (alpha <= 0.005) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius * 6.5);
  halo.addColorStop(0, `rgba(255,255,255,${0.95 * alpha})`);
  halo.addColorStop(0.1, `rgba(226,235,255,${0.58 * alpha})`);
  halo.addColorStop(0.34, `rgba(166,192,255,${0.16 * alpha})`);
  halo.addColorStop(0.72, `rgba(120,150,255,${0.04 * alpha})`);
  halo.addColorStop(1, "rgba(100,130,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, radius * 6.5, 0, Math.PI * 2);
  ctx.fill();

  const arm = radius * (3.8 + 1.5 * twinkle);
  const spike = ctx.createLinearGradient(x - arm, y, x + arm, y);
  spike.addColorStop(0, "rgba(210,225,255,0)");
  spike.addColorStop(0.5, `rgba(255,255,255,${0.65 * alpha})`);
  spike.addColorStop(1, "rgba(210,225,255,0)");
  ctx.strokeStyle = spike;
  ctx.lineWidth = Math.max(0.5, radius * 0.12);
  ctx.beginPath();
  ctx.moveTo(x - arm, y);
  ctx.lineTo(x + arm, y);
  ctx.moveTo(x, y - arm);
  ctx.lineTo(x, y + arm);
  ctx.stroke();

  const short = arm * 0.45;
  const diagonal = ctx.createLinearGradient(x - short, y - short, x + short, y + short);
  diagonal.addColorStop(0, "rgba(200,220,255,0)");
  diagonal.addColorStop(0.5, `rgba(230,240,255,${0.28 * alpha})`);
  diagonal.addColorStop(1, "rgba(200,220,255,0)");
  ctx.strokeStyle = diagonal;
  ctx.lineWidth = Math.max(0.5, radius * 0.1);
  ctx.beginPath();
  ctx.moveTo(x - short, y - short);
  ctx.lineTo(x + short, y + short);
  ctx.moveTo(x - short, y + short);
  ctx.lineTo(x + short, y - short);
  ctx.stroke();

  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.6, radius * 0.42), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWoodGrain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  const rnd = makeRng(seed);
  ctx.save();
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 26; i += 1) {
    const offset = rnd() * w;
    ctx.strokeStyle = rnd() > 0.5 ? "rgba(255, 220, 170, 0.18)" : "rgba(0, 0, 0, 0.35)";
    ctx.lineWidth = 0.6 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x + offset, y);
    ctx.bezierCurveTo(
      x + offset + (rnd() - 0.5) * 8,
      y + h * 0.33,
      x + offset + (rnd() - 0.5) * 10,
      y + h * 0.66,
      x + offset + (rnd() - 0.5) * 6,
      y + h,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* 组件                                                                        */
/* -------------------------------------------------------------------------- */

type StarlitStageProps = {
  library: LibrarySnapshot;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  hierarchy?: HierarchyResult | null;
  fullBleed?: boolean;
  /** 翻开的收藏夹变化时上报 token，AI 伴读用它来定位「正在读」。 */
  onReaderChange?: (token: string | null) => void;
  /** 阅读器里点某一篇的「伴读」。 */
  onCompanion?: (item: LibraryItem) => void;
};

export function StarlitStage({
  library,
  mode,
  onModeChange,
  hierarchy,
  fullBleed = false,
  onReaderChange,
  onCompanion,
}: StarlitStageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(0);
  const targetRef = useRef(mode === "graph" ? 1 : 0);
  const modeRef = useRef(mode);
  const viewRef = useRef({ scale: 1, tx: 0, ty: 0 });
  const hoverTokenRef = useRef<string | null>(null);
  const hoverUiRef = useRef<string | null>(null);
  const onModeChangeRef = useRef(onModeChange);
  const hitRef = useRef<{ books: HitBook[]; stars: HitStar[] }>({ books: [], stars: [] });
  const [reader, setReader] = useState<{ token: string; origin: ReaderOrigin } | null>(null);
  const [hover, setHover] = useState<{ token: string; title: string; meta: string; x: number; y: number } | null>(
    null,
  );

  onModeChangeRef.current = onModeChange;

  useEffect(() => {
    modeRef.current = mode;
    targetRef.current = mode === "graph" ? 1 : 0;
  }, [mode]);

  const closeReader = useCallback(() => setReader(null), []);
  const readerFolder = reader ? library.folders.find((entry) => entry.urlToken === reader.token) ?? null : null;
  const readerItems = readerFolder ? itemsIn(library, readerFolder) : [];
  const readerIndex = readerFolder ? library.folders.findIndex((entry) => entry.urlToken === readerFolder.urlToken) : 0;

  const onReaderChangeRef = useRef(onReaderChange);
  useEffect(() => {
    onReaderChangeRef.current = onReaderChange;
  }, [onReaderChange]);

  useEffect(() => {
    onReaderChangeRef.current?.(reader?.token ?? null);
  }, [reader]);

  useEffect(() => () => onReaderChangeRef.current?.(null), []);

  function raiseToSea() {
    setReader(null);
    targetRef.current = 1;
    onModeChangeRef.current("graph");
  }

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const photo = new Image();
    let photoReady = false;
    photo.onload = () => {
      photoReady = true;
    };
    photo.src = "/library-dome.jpg";
    let W = 0;
    let H = 0;
    let scene: Scene | null = null;
    let sky: Sky | null = null;
    const grain = buildGrain();
    let raf = 0;
    let lastTime = 0;
    let announced = modeRef.current;
    let motes: { x: number; y: number; r: number; speed: number; phase: number; warm: boolean }[] = [];

    const state = {
      dragging: false,
      lastX: 0,
      lastY: 0,
      moved: 0,
      mouseX: -999,
      mouseY: -999,
      hovered: null as SceneBook | null,
    };

    const showHover = (
      next: { token: string; title: string; meta: string; x: number; y: number } | null,
      token: string | null,
    ) => {
      if (hoverUiRef.current === token) return;
      hoverUiRef.current = token;
      setHover(next);
    };

    const resize = () => {
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      if (!W || !H) return;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene = buildScene(library, W, H);
      sky = buildSky(W, H, dpr);
      viewRef.current = { scale: 1, tx: 0, ty: 0 };
      const moteRng = makeRng(Math.round(W * 13 + H * 7));
      motes = Array.from({ length: 70 }, () => ({
        x: moteRng(),
        y: moteRng(),
        r: 0.5 + moteRng() * 1.6,
        speed: 0.25 + moteRng() * 0.9,
        phase: moteRng() * Math.PI * 2,
        warm: moteRng() > 0.45,
      }));
    };

    const viewPoint = (x: number, y: number) => {
      const view = viewRef.current;
      return {
        x: W / 2 + (x - W / 2) * view.scale + view.tx,
        y: H / 2 + (y - H / 2) * view.scale + view.ty,
      };
    };

    const oculus = (p: number) => ({
      cx: W * 0.5,
      cy: H * (0.3 + 0.2 * p),
      rx: W * (0.47 + 0.85 * p * p),
      ry: H * (0.33 + 0.92 * p * p),
    });

    const drawBackdrop = (p: number) => {
      const base = ctx.createRadialGradient(W * 0.5, H * 0.52, H * 0.05, W * 0.5, H * 0.52, W * 0.78);
      base.addColorStop(0, "#1a130e");
      base.addColorStop(0.42, "#0c0907");
      base.addColorStop(1, "#040302");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, W, H);

      const warmLeft = ctx.createRadialGradient(W * 0.04, H * 0.54, 0, W * 0.04, H * 0.54, W * 0.34);
      warmLeft.addColorStop(0, `rgba(178, 112, 44, ${0.16 - p * 0.1})`);
      warmLeft.addColorStop(1, "rgba(80, 40, 12, 0)");
      ctx.fillStyle = warmLeft;
      ctx.fillRect(0, 0, W, H);
      const warmRight = ctx.createRadialGradient(W * 0.96, H * 0.54, 0, W * 0.96, H * 0.54, W * 0.34);
      warmRight.addColorStop(0, `rgba(178, 112, 44, ${0.15 - p * 0.09})`);
      warmRight.addColorStop(1, "rgba(80, 40, 12, 0)");
      ctx.fillStyle = warmRight;
      ctx.fillRect(0, 0, W, H);
    };

    const drawSkyDome = (p: number) => {
      if (!sky) return;
      const dome = oculus(p);
      ctx.save();
      ellipse(ctx, dome.cx, dome.cy, dome.rx, dome.ry);
      ctx.clip();

      const zoom = 1 + p * 0.16;
      const sw = sky.logicalW * zoom;
      const sh = sky.logicalH * zoom;
      const parallaxX = state.mouseX > -100 ? ((state.mouseX - W / 2) / W) * 10 : 0;
      const parallaxY = state.mouseY > -100 ? ((state.mouseY - H / 2) / H) * 7 : 0;
      const offsetX = W / 2 - sw / 2 - W * 0.015 * p + parallaxX;
      const offsetY = H * (0.52 - 0.05 * p) - sh * 0.52 + parallaxY;
      ctx.globalAlpha = 0.8 + 0.2 * smooth(0, 0.5, p);
      ctx.drawImage(sky.canvas, offsetX, offsetY, sw, sh);
      ctx.globalAlpha = 1;

      const mapX = (x: number) => offsetX + x * sw;
      const mapY = (y: number) => offsetY + y * sh;

      const time = performance.now();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const star of sky.twinkles) {
        const alpha = star.a * (0.55 + 0.45 * Math.sin(time * 0.0012 * star.speed + star.phase));
        const x = mapX(star.x);
        const y = mapY(star.y);
        ctx.beginPath();
        ctx.arc(x, y, star.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(235, 242, 255, ${alpha})`;
        ctx.fill();
        const halo = ctx.createRadialGradient(x, y, 0, x, y, star.r * 9);
        halo.addColorStop(0, `rgba(190, 210, 255, ${alpha * 0.28})`);
        halo.addColorStop(1, "rgba(140, 170, 255, 0)");
        ctx.fillStyle = halo;
        ctx.fillRect(x - star.r * 9, y - star.r * 9, star.r * 18, star.r * 18);
      }
      for (const star of sky.brights) {
        const alpha = 0.5 + 0.35 * Math.sin(time * 0.0008 + star.phase);
        drawStarShape(ctx, mapX(star.x), mapY(star.y), star.r, alpha, 0.8);
      }
      ctx.restore();

      // 书架上方那层薄薄的雾，把星空和室内接起来
      const haze = ctx.createLinearGradient(0, dome.cy + dome.ry * 0.15, 0, dome.cy + dome.ry);
      haze.addColorStop(0, "rgba(5, 7, 14, 0)");
      haze.addColorStop(1, `rgba(5, 7, 14, ${0.55 * (1 - smooth(0.4, 0.95, p))})`);
      ctx.fillStyle = haze;
      ctx.fillRect(dome.cx - dome.rx, dome.cy, dome.rx * 2, dome.ry);
      ctx.restore();

      // 圆形天窗的木框
      if (p < 0.96) {
        const frame = 30 * (1 - smooth(0.35, 0.96, p));
        ctx.save();
        ellipse(ctx, dome.cx, dome.cy, dome.rx + frame / 2, dome.ry + frame / 2);
        ctx.strokeStyle = "rgba(24, 15, 9, 0.94)";
        ctx.lineWidth = frame;
        ctx.stroke();
        ellipse(ctx, dome.cx, dome.cy, dome.rx - 1, dome.ry - 1);
        ctx.strokeStyle = "rgba(206, 156, 92, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ellipse(ctx, dome.cx, dome.cy, dome.rx + frame, dome.ry + frame);
        ctx.strokeStyle = "rgba(255, 200, 120, 0.12)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawPhoto = (p: number): boolean => {
      if (!photoReady || !photo.naturalWidth || !photo.naturalHeight) return false;
      const iw = photo.naturalWidth;
      const ih = photo.naturalHeight;
      const stageAspect = W / H;

      let coverW = iw;
      let coverH = ih;
      if (iw / ih > stageAspect) {
        coverW = ih * stageAspect;
      } else {
        coverH = iw / stageAspect;
      }
      const cover = {
        x: (iw - coverW) / 2,
        y: (ih - coverH) / 2,
        w: coverW,
        h: coverH,
      };

      // 抬头后镜头推进到天窗中央：从整张藏书楼收窄到上半部银河
      const sky = { x: iw * 0.18, y: ih * 0.005, w: iw * 0.64, h: ih * 0.45 };
      const t = smooth(0, 1, p);
      const src = {
        x: lerp(cover.x, sky.x, t),
        y: lerp(cover.y, sky.y, t),
        w: lerp(cover.w, sky.w, t),
        h: lerp(cover.h, sky.h, t),
      };
      ctx.drawImage(photo, src.x, src.y, src.w, src.h, 0, 0, W, H);

      // 统一调色：压暗顶部和底部，让前景书架和 UI 有落点
      const shade = ctx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, `rgba(2, 4, 12, ${0.32 - 0.12 * p})`);
      shade.addColorStop(0.42, "rgba(2, 4, 12, 0.06)");
      shade.addColorStop(0.72, "rgba(2, 3, 8, 0.04)");
      shade.addColorStop(1, `rgba(2, 3, 8, ${0.5 - 0.16 * p})`);
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W, H);

      // 星图态再压一层冷色，保证星名和连线有对比
      const sea = smooth(0.35, 0.92, p);
      if (sea > 0.01) {
        const cool = ctx.createLinearGradient(0, 0, 0, H);
        cool.addColorStop(0, `rgba(3, 6, 16, ${0.2 * sea})`);
        cool.addColorStop(0.55, `rgba(3, 8, 22, ${0.08 * sea})`);
        cool.addColorStop(1, `rgba(2, 4, 12, ${0.24 * sea})`);
        ctx.fillStyle = cool;
        ctx.fillRect(0, 0, W, H);
      }
      return true;
    };

    const drawGalleries = (p: number, dome: ReturnType<typeof oculus>) => {
      const fade = 1 - smooth(0.28, 0.94, p);
      if (fade <= 0.01) return;

      for (let ring = 1; ring <= 4; ring += 1) {
        const rx = dome.rx * (1 + ring * 0.085);
        const ry = dome.ry * (1 + ring * 0.12);
        const cy = dome.cy + H * 0.018 * ring;
        const bandWidth = H * (0.05 + ring * 0.006);
        ctx.save();

        // 环廊的木质顶冠
        ellipse(ctx, dome.cx, cy, rx, ry);
        ctx.strokeStyle = `rgba(30, 19, 12, ${0.95 * fade})`;
        ctx.lineWidth = bandWidth * 2.2;
        ctx.stroke();
        ellipse(ctx, dome.cx, cy, rx, ry);
        ctx.strokeStyle = `rgba(178, 118, 62, ${0.2 * fade})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // 环廊上的书：一根根细书脊
        const count = 190 + ring * 50;
        ctx.save();
        ctx.globalAlpha = 1;
        for (let i = 0; i < count; i += 1) {
          const angle = (i / count) * Math.PI * 2 + ring * 0.31;
          const x = dome.cx + Math.cos(angle) * rx;
          const y = cy + Math.sin(angle) * ry;
          if (x < -30 || x > W + 30 || y < -30 || y > H + 30) continue;
          const height = bandWidth * (0.6 + ((hashOf(`${ring}-${i}`) % 100) / 100) * 0.9);
          const width = 1.4 + ((hashOf(`w-${ring}-${i}`) % 100) / 100) * 2.8;
          const lean = Math.cos(angle) * 0.16;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(angle + Math.PI / 2 + lean);
          ctx.globalAlpha = fade * (0.5 + ((hashOf(`a-${ring}-${i}`) % 100) / 100) * 0.45);
          ctx.fillStyle = FILLER[(ring + i) % FILLER.length];
          ctx.fillRect(-width / 2, -height / 2, width, height);
          ctx.fillStyle = `rgba(216, 174, 112, ${0.2 * fade})`;
          ctx.fillRect(-width / 2, -height * 0.24, width, 0.8);
          ctx.restore();
        }
        ctx.restore();

        // 环廊的层板
        ctx.save();
        ctx.globalAlpha = 0.55 * fade;
        for (const offset of [-0.3, 0, 0.3]) {
          ellipse(ctx, dome.cx, cy, rx + bandWidth * offset, ry + bandWidth * offset);
          ctx.strokeStyle = "rgba(214, 164, 102, 0.22)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();

        // 环向的肋
        ctx.save();
        ctx.globalAlpha = 0.5 * fade;
        ctx.strokeStyle = "rgba(10, 7, 5, 0.9)";
        ctx.lineWidth = 3;
        for (let i = 0; i < 16; i += 1) {
          const angle = (i / 16) * Math.PI * 2 + ring * 0.12;
          ctx.beginPath();
          ctx.moveTo(dome.cx + Math.cos(angle) * rx * 0.98, cy + Math.sin(angle) * ry * 0.98);
          ctx.lineTo(dome.cx + Math.cos(angle) * (rx + bandWidth), cy + Math.sin(angle) * (ry + bandWidth));
          ctx.stroke();
        }
        ctx.restore();
        ctx.restore();
      }

      // 左右两盏壁灯
      const lamps = [
        { x: W * 0.045, y: H * 0.43, scale: 1.15 },
        { x: W * 0.955, y: H * 0.43, scale: 1.05 },
        { x: W * 0.105, y: H * 0.68, scale: 0.72 },
        { x: W * 0.895, y: H * 0.68, scale: 0.68 },
      ];
      for (const lamp of lamps) {
        const radius = 46 * lamp.scale;
        const glow = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, radius * 3.4);
        glow.addColorStop(0, `rgba(255, 208, 132, ${0.4 * fade})`);
        glow.addColorStop(0.18, `rgba(255, 172, 88, ${0.2 * fade})`);
        glow.addColorStop(0.52, `rgba(190, 100, 40, ${0.06 * fade})`);
        glow.addColorStop(1, "rgba(120, 60, 20, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(lamp.x - radius * 3.4, lamp.y - radius * 3.4, radius * 6.8, radius * 6.8);
        ctx.fillStyle = `rgba(255, 238, 200, ${0.85 * fade})`;
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, 2.2 * lamp.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawCase = (p: number) => {
      if (!scene) return;
      const fade = 1 - smooth(0.06, 0.62, p);
      if (fade <= 0.01) return;
      const { left, right, top, bottom } = scene.caseRect;
      const width = right - left;
      const cx = W / 2;

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(cx, bottom + H * 0.58 * p);
      ctx.transform(1 - 0.1 * p, 0, -0.07 * p, 1 - 0.78 * p, 0, 0);
      ctx.translate(-cx, -bottom);

      // 书架与照片背景之间的柔和阴影，避免像贴上去的
      ctx.save();
      ctx.translate(cx, H * 0.52);
      ctx.scale(1, 0.34);
      const aura = ctx.createRadialGradient(0, 0, width * 0.1, 0, 0, width * 0.74);
      aura.addColorStop(0, "rgba(2, 3, 6, 0.86)");
      aura.addColorStop(0.56, "rgba(2, 3, 6, 0.58)");
      aura.addColorStop(1, "rgba(2, 3, 6, 0)");
      ctx.fillStyle = aura;
      ctx.fillRect(-width * 0.95, -width * 0.95, width * 1.9, width * 1.9);
      ctx.restore();

      // 背板
      roundRect(ctx, left, top, width, bottom - top, 6);
      const back = ctx.createLinearGradient(left, top, right, bottom);
      back.addColorStop(0, "#060403");
      back.addColorStop(0.5, "#0b0705");
      back.addColorStop(1, "#050302");
      ctx.fillStyle = back;
      ctx.fill();

      // 内腔的暖光
      const glow = ctx.createRadialGradient(cx, top + (bottom - top) * 0.45, 10, cx, top + (bottom - top) * 0.45, width * 0.55);
      glow.addColorStop(0, "rgba(120, 76, 34, 0.2)");
      glow.addColorStop(0.55, "rgba(70, 42, 18, 0.08)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(left, top, width, bottom - top);

      // 每一层的填充书，先铺满，主角书后面再画
      ctx.save();
      ctx.globalAlpha = 0.32;
      for (let row = 0; row < 4; row += 1) {
        const rowTop = scene.rowTops[row];
        const rowH = scene.rowH;
        let x = left + 20;
        let index = 0;
        while (x < right - 22) {
          const seed = hashOf(`${row}-${index}`);
          const bookW = 5 + (seed % 7);
          const bookH = rowH * (0.58 + ((seed >> 3) % 30) / 100);
          const gap = 1 + ((seed >> 5) % 3);
          if (x + bookW > right - 20) break;
          if ((seed >> 9) % 17 === 0) {
            x += bookW + 9;
            index += 1;
            continue;
          }
          if ((seed >> 11) % 13 === 0) {
            const stackW = bookW * 1.8;
            for (let stack = 0; stack < 3; stack += 1) {
              ctx.fillStyle = FILLER[(seed + stack) % FILLER.length];
              ctx.fillRect(x, rowTop + rowH - 8 - stack * 4, stackW, 3);
              ctx.fillStyle = "rgba(206, 170, 108, 0.12)";
              ctx.fillRect(x + 1, rowTop + rowH - 8 - stack * 4, stackW - 2, 0.6);
            }
            x += stackW + 6;
            index += 1;
            continue;
          }
          const fill = FILLER[seed % FILLER.length];
          ctx.fillStyle = fill;
          ctx.fillRect(x, rowTop + rowH - bookH - 5, bookW, bookH);
          ctx.fillStyle = `rgba(206, 170, 108, ${0.12 + ((seed >> 7) % 12) / 100})`;
          ctx.fillRect(x + 1, rowTop + rowH - bookH - 5 + bookH * 0.16, bookW - 2, 0.7);
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.fillRect(x + bookW - 1, rowTop + rowH - bookH - 5, 1, bookH);
          x += bookW + gap;
          index += 1;
        }
      }
      ctx.restore();

      // 木结构：立柱、横板、顶冠、踢脚
      const stile = Math.max(14, width * 0.026);
      const shelfBoard = Math.max(8, scene.rowH * 0.075);
      const wood = ctx.createLinearGradient(left, 0, right, 0);
      wood.addColorStop(0, "#100a06");
      wood.addColorStop(0.06, "#2a1a0f");
      wood.addColorStop(0.16, "#190f09");
      wood.addColorStop(0.5, "#24160d");
      wood.addColorStop(0.84, "#190f09");
      wood.addColorStop(0.94, "#2b1a0f");
      wood.addColorStop(1, "#0e0805");

      ctx.fillStyle = wood;
      ctx.fillRect(left, top, stile, bottom - top);
      ctx.fillRect(right - stile, top, stile, bottom - top);
      ctx.fillRect(left + width * 0.5 - stile * 0.32, top, stile * 0.64, bottom - top);

      // 立柱上的凹槽，让边框不再是平板
      ctx.save();
      ctx.globalAlpha = 0.5;
      for (const baseX of [left + stile * 0.28, right - stile * 0.62, left + width * 0.5 - stile * 0.16]) {
        for (let groove = 0; groove < 2; groove += 1) {
          const gx = baseX + groove * 3.4;
          ctx.strokeStyle = "rgba(0,0,0,0.45)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(gx, top + 2);
          ctx.lineTo(gx, bottom - 2);
          ctx.stroke();
          ctx.strokeStyle = "rgba(255, 214, 158, 0.1)";
          ctx.beginPath();
          ctx.moveTo(gx + 1.1, top + 2);
          ctx.lineTo(gx + 1.1, bottom - 2);
          ctx.stroke();
        }
      }
      ctx.restore();

      for (const rowTop of scene.rowTops) {
        ctx.fillStyle = wood;
        ctx.fillRect(left + stile, rowTop + scene.rowH - shelfBoard, width - stile * 2, shelfBoard);
        ctx.fillStyle = "rgba(255, 214, 158, 0.17)";
        ctx.fillRect(left + stile, rowTop + scene.rowH - shelfBoard, width - stile * 2, 1.2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillRect(left + stile, rowTop + scene.rowH - 2, width - stile * 2, 5);
      }

      // 顶冠：三层线脚
      const crownH = Math.max(17, H * 0.028);
      ctx.fillStyle = wood;
      ctx.fillRect(left - 12, top - crownH * 0.42, width + 24, crownH * 0.42);
      ctx.fillStyle = "#0f0906";
      ctx.fillRect(left - 17, top - crownH * 0.92, width + 34, crownH * 0.5);
      ctx.fillStyle = wood;
      ctx.fillRect(left - 21, top - crownH * 1.3, width + 42, crownH * 0.42);
      ctx.fillStyle = "rgba(142, 174, 222, 0.16)";
      ctx.fillRect(left - 21, top - crownH * 1.3, width + 42, 1.1);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(left - 6, top - 1, width + 12, 4);

      // 檐口下的齿饰
      const dentilY = top - crownH * 0.42;
      for (let x = left + 10; x < right - 12; x += 12) {
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(x, dentilY, 5, crownH * 0.2);
        ctx.fillStyle = "rgba(228, 184, 118, 0.14)";
        ctx.fillRect(x, dentilY, 5, 0.7);
      }

      // 顶冠中央的锁石
      const keyW = Math.min(64, width * 0.09);
      ctx.fillStyle = wood;
      ctx.fillRect(cx - keyW / 2, top - crownH * 1.52, keyW, crownH * 0.55);
      ctx.strokeStyle = "rgba(222, 182, 112, 0.24)";
      ctx.lineWidth = 0.8;
      ctx.strokeRect(cx - keyW / 2 + 1, top - crownH * 1.52 + 1, keyW - 2, crownH * 0.55 - 2);
      ctx.beginPath();
      ctx.arc(cx, top - crownH * 1.24, keyW * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(214, 174, 104, 0.22)";
      ctx.fill();

      // 立柱柱头
      for (const pilasterX of [left - 2, right - stile - 2]) {
        ctx.fillStyle = wood;
        ctx.fillRect(pilasterX, top + 2, stile + 4, 9);
        ctx.fillStyle = "rgba(232, 190, 124, 0.16)";
        ctx.fillRect(pilasterX, top + 2, stile + 4, 1);
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(pilasterX, top + 11, stile + 4, 2);
      }

      // 踢脚
      ctx.fillStyle = "#0d0805";
      ctx.fillRect(left - 14, bottom - 7, width + 28, 13);
      ctx.fillStyle = wood;
      ctx.fillRect(left - 19, bottom + 5, width + 38, 9);
      ctx.fillStyle = "rgba(255, 196, 120, 0.12)";
      ctx.fillRect(left - 19, bottom + 5, width + 38, 1);

      drawWoodGrain(ctx, left, top, stile, bottom - top, 11);
      drawWoodGrain(ctx, right - stile, top, stile, bottom - top, 23);
      drawWoodGrain(ctx, left, top - 12, width, 14, 41);

      // 天窗落下来的冷光，和两侧壁灯的暖光
      const topLight = ctx.createLinearGradient(0, top + 2, 0, top + H * 0.12);
      topLight.addColorStop(0, "rgba(120, 154, 224, 0.08)");
      topLight.addColorStop(1, "rgba(120, 154, 224, 0)");
      ctx.fillStyle = topLight;
      ctx.fillRect(left - 20, top + 2, width + 40, H * 0.12);

      const sideWarm = ctx.createLinearGradient(left, 0, right, 0);
      sideWarm.addColorStop(0, "rgba(255, 168, 76, 0.16)");
      sideWarm.addColorStop(0.1, "rgba(255, 168, 76, 0.02)");
      sideWarm.addColorStop(0.9, "rgba(255, 168, 76, 0.02)");
      sideWarm.addColorStop(1, "rgba(255, 168, 76, 0.14)");
      ctx.fillStyle = sideWarm;
      ctx.fillRect(left, top, width, bottom - top);

      // 铜牌
      const plaqueW = Math.min(120, width * 0.2);
      roundRect(ctx, cx - plaqueW / 2, bottom - 26, plaqueW, 14, 2);
      ctx.fillStyle = "rgba(92, 62, 28, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(226, 188, 120, 0.35)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.font = `9px "Noto Serif SC", "Songti SC", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(238, 210, 156, 0.7)";
      ctx.fillText("藏 序", cx, bottom - 19);

      // 暗角
      const shade = ctx.createLinearGradient(left, 0, right, 0);
      shade.addColorStop(0, "rgba(0,0,0,0.62)");
      shade.addColorStop(0.16, "rgba(0,0,0,0)");
      shade.addColorStop(0.84, "rgba(0,0,0,0)");
      shade.addColorStop(1, "rgba(0,0,0,0.62)");
      ctx.fillStyle = shade;
      ctx.fillRect(left, top, width, bottom - top);
      ctx.restore();

      if (p > 0.02) {
        ctx.fillStyle = `rgba(0, 0, 0, ${0.45 * smooth(0.05, 0.9, p)})`;
        ctx.fillRect(left, top, width, bottom - top);
      }
    };

    const drawShelfLight = (p: number) => {
      if (!scene) return;
      const current = scene;
      const fade = 1 - smooth(0.42, 0.82, p);
      if (fade <= 0.01) return;
      const { left, right, top, bottom } = current.caseRect;
      const width = right - left;
      const cx = (left + right) / 2;
      const cy = (top + bottom) / 2;

      ctx.save();
      const niche = ctx.createRadialGradient(cx, cy, width * 0.12, cx, cy, width * 0.62);
      niche.addColorStop(0, `rgba(2, 3, 7, ${0.42 * fade})`);
      niche.addColorStop(0.62, `rgba(2, 3, 7, ${0.3 * fade})`);
      niche.addColorStop(1, "rgba(2, 3, 7, 0)");
      ctx.fillStyle = niche;
      ctx.fillRect(left - 40, top - 40, width + 80, bottom - top + 80);

      // 让主角书有一个能站住的暖色层板
      current.rowTops.forEach((rowTop) => {
        const y = rowTop + current.rowH - 3;
        ctx.fillStyle = `rgba(0, 0, 0, ${0.4 * fade})`;
        ctx.fillRect(left - 4, y + 1.5, width + 8, 3);
        ctx.fillStyle = `rgba(228, 176, 104, ${0.18 * fade})`;
        ctx.fillRect(left - 4, y, width + 8, 0.8);
      });

      const topRim = ctx.createLinearGradient(0, top - H * 0.02, 0, top + H * 0.05);
      topRim.addColorStop(0, `rgba(126, 164, 232, ${0.18 * fade})`);
      topRim.addColorStop(1, "rgba(126, 164, 232, 0)");
      ctx.fillStyle = topRim;
      ctx.fillRect(left - 16, top - H * 0.02, width + 32, H * 0.07);
      ctx.restore();
    };

    const drawGodRays = (p: number) => {
      const fade = 1 - smooth(0.25, 0.92, p);
      if (fade <= 0.01) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let index = 0; index < 5; index += 1) {
        const topX = W * (0.31 + index * 0.095);
        const spread = W * (0.032 + index * 0.005);
        const beam = ctx.createLinearGradient(0, H * 0.28, 0, H * 0.96);
        beam.addColorStop(0, `rgba(136, 174, 255, ${0.06 * fade})`);
        beam.addColorStop(0.45, `rgba(112, 150, 240, ${0.03 * fade})`);
        beam.addColorStop(1, "rgba(80, 120, 220, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(topX - spread * 0.32, H * 0.285);
        ctx.lineTo(topX + spread * 0.32, H * 0.285);
        ctx.lineTo(topX + spread, H * 0.97);
        ctx.lineTo(topX - spread, H * 0.97);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    const drawMotes = (p: number, time: number) => {
      const px = state.mouseX > -100 ? ((state.mouseX - W / 2) / W) * 16 : 0;
      const py = state.mouseY > -100 ? ((state.mouseY - H / 2) / H) * 12 : 0;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const mote of motes) {
        const x = mote.x * W + Math.sin(time * 0.00012 * mote.speed + mote.phase) * 12 + px;
        const y = mote.y * H + Math.cos(time * 0.00009 * mote.speed + mote.phase) * 10 + py;
        if (y < H * 0.18) continue;
        const twinkle = 0.5 + 0.5 * Math.sin(time * 0.001 * mote.speed + mote.phase);
        const alpha = (0.07 + 0.24 * twinkle) * (1 - p * 0.55);
        ctx.beginPath();
        ctx.arc(x, y, mote.r, 0, Math.PI * 2);
        ctx.fillStyle = mote.warm ? `rgba(255, 224, 172, ${alpha})` : `rgba(180, 205, 255, ${alpha})`;
        ctx.fill();
        if (mote.r > 1.65) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, mote.r * 7);
          glow.addColorStop(0, mote.warm ? `rgba(255, 220, 160, ${alpha * 0.45})` : `rgba(170, 200, 255, ${alpha * 0.4})`);
          glow.addColorStop(1, "rgba(120, 150, 220, 0)");
          ctx.fillStyle = glow;
          ctx.fillRect(x - mote.r * 7, y - mote.r * 7, mote.r * 14, mote.r * 14);
        }
      }
      ctx.restore();
    };

    const drawMorphBooks = (p: number) => {
      if (!scene) return;
      const sea = smooth(0.55, 0.98, p);
      const labelFade = smooth(0.62, 0.97, p);
      const bookLayer: { x: number; y: number; w: number; h: number; rot: number; t: number; book: SceneBook }[] = [];

      scene.books.forEach((book, index) => {
        const stagger = (index % 5) * 0.018;
        const t = smooth(0.04 + stagger, 0.46 + stagger, p);
        const shelf = book.shelf;
        const target = viewPoint(book.star.x, book.star.y);
        const side = index % 2 === 0 ? 1 : -1;
        const controlX = (shelf.cx + target.x) / 2 + side * W * 0.06;
        const controlY = Math.min(shelf.cy, target.y) - H * 0.13 - (index % 4) * 12;
        const x = bezier(shelf.cx, controlX, target.x, t);
        const y = bezier(shelf.cy, controlY, target.y, t);
        const w = lerp(shelf.w, book.star.r * 0.85, t);
        const h = lerp(shelf.h, book.star.r * 0.85, t);
        const rot = Math.sin(t * Math.PI) * 0.32 * side;
        bookLayer.push({ x, y, w, h, rot, t, book });
      });

      // 飞行时拖出的细光
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const item of bookLayer) {
        if (item.t < 0.1 || item.t > 0.92) continue;
        const tail = smooth(0.08, 0.35, item.t) * (1 - smooth(0.7, 0.98, item.t));
        const gradient = ctx.createRadialGradient(item.x, item.y, 0, item.x, item.y, 34);
        gradient.addColorStop(0, `rgba(255, 224, 180, ${0.22 * tail})`);
        gradient.addColorStop(0.45, `rgba(190, 200, 255, ${0.08 * tail})`);
        gradient.addColorStop(1, "rgba(120, 150, 255, 0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(item.x - 34, item.y - 34, 68, 68);
      }
      ctx.restore();

      bookLayer.sort((a, b) => a.t - b.t);
      for (const item of bookLayer) {
        const { book } = item;
        const titleAlpha = 1 - smooth(0.14, 0.42, item.t);
        const white = smooth(0.62, 0.95, item.t);
        const bookAlpha = 1 - smooth(0.78, 0.99, item.t);
        const palette: Palette = {
          dark: mixColor(book.palette.dark, "#ffffff", white * 0.8, 1),
          base: mixColor(book.palette.base, "#ffffff", white * 0.9, 1),
          light: mixColor(book.palette.light, "#ffffff", white, 1),
          accent: mixColor(book.palette.accent, "#ffffff", white, 1),
        };
        const hovered = hoverTokenRef.current === book.folder.urlToken && item.t < 0.12;
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);
        if (hovered) ctx.scale(1.045, 1.045);
        if (item.t < 0.55) {
          const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(item.w, item.h) * 1.1);
          glow.addColorStop(0, `rgba(255, 214, 152, ${0.22 * (1 - item.t / 0.55)})`);
          glow.addColorStop(1, "rgba(255, 160, 60, 0)");
          ctx.fillStyle = glow;
          ctx.fillRect(
            -Math.max(item.w, item.h) * 1.1,
            -Math.max(item.w, item.h) * 1.1,
            Math.max(item.w, item.h) * 2.2,
            Math.max(item.w, item.h) * 2.2,
          );
        }
        drawBookSpine(
          ctx,
          0,
          0,
          item.w,
          item.h,
          palette,
          book.count,
          spineLabel(book.folder.displayName),
          titleAlpha,
          bookAlpha,
          hovered ? 1 : 0.85,
        );
        ctx.restore();

        const starAlpha = smooth(0.58, 0.94, item.t);
        if (starAlpha > 0.01) {
          const twinkle = 0.65 + 0.35 * Math.sin(performance.now() * 0.0011 + book.phase);
          drawStarShape(ctx, item.x, item.y, book.star.r * 0.55, starAlpha, twinkle);
        }
      }

      // 星图：连线和名字
      if (sea > 0.02) {
        ctx.save();
        ctx.globalAlpha = sea;
        for (const edge of scene.edges) {
          const a = scene.books[edge.a];
          const b = scene.books[edge.b];
          if (!a || !b) continue;
          const pa = viewPoint(a.star.x, a.star.y);
          const pb = viewPoint(b.star.x, b.star.y);
          const mx = (pa.x + pb.x) / 2;
          const my = (pa.y + pb.y) / 2 - Math.hypot(pb.x - pa.x, pb.y - pa.y) * 0.12;
          const alpha = 0.22 + Math.min(0.36, edge.w * 0.06);
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
          ctx.strokeStyle = `rgba(188, 210, 255, ${alpha * 0.35})`;
          ctx.lineWidth = 3.5;
          ctx.stroke();
          ctx.strokeStyle = `rgba(208, 224, 255, ${alpha})`;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
        ctx.restore();
      }

      if (labelFade > 0.01) {
        ctx.save();
        ctx.globalAlpha = labelFade;
        const fontPx = Math.round(12.5 * clamp(W / 1000, 0.88, 1.08));
        const labels = scene.books
          .map((book) => {
            const point = viewPoint(book.star.x, book.star.y);
            const active = hoverTokenRef.current === book.folder.urlToken;
            if (book.count === 0 && !active) return null;
            const text = book.folder.displayName;
            const font = `${active ? 600 : 400} ${fontPx}px "Noto Serif SC", "Songti SC", "STSong", serif`;
            ctx.font = font;
            const width = Math.max(ctx.measureText(text).width, [...text].length * fontPx * 0.88);
            const dx = point.x - W / 2;
            const dy = point.y - H * 0.44;
            const length = Math.hypot(dx, dy) || 1;
            return {
              book,
              point,
              text,
              font,
              width,
              active,
              anchorX: point.x + (dx / length) * 24,
              anchorY: point.y + (dy / length) * 24,
              preferRight: dx >= 0,
            };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
        labels.sort((a, b) => a.point.y - b.point.y);
        const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];

        for (const item of labels) {
          const gap = 14;
          const height = fontPx + 5;
          const preferRight = item.preferRight;
          let chosen: { x: number; y: number } | null = null;
          for (let step = 0; step < 9; step += 1) {
            const direction = step % 2 ? -1 : 1;
            const offset = Math.ceil(step / 2) * (height + 2) * direction;
            const options = preferRight
              ? [
                  { x: item.anchorX + gap, y: item.anchorY + offset },
                  { x: item.anchorX - gap - item.width, y: item.anchorY + offset },
                ]
              : [
                  { x: item.anchorX - gap - item.width, y: item.anchorY + offset },
                  { x: item.anchorX + gap, y: item.anchorY + offset },
                ];
            for (const option of options) {
              if (option.x < 6 || option.x + item.width > W - 6) continue;
              if (option.y < 26 || option.y > H - 16) continue;
              const rect = {
                x1: option.x - 2,
                y1: option.y - height / 2,
                x2: option.x + item.width + 2,
                y2: option.y + height / 2,
              };
              const hit = placed.some(
                (entry) => !(rect.x2 < entry.x1 || rect.x1 > entry.x2 || rect.y2 < entry.y1 || rect.y1 > entry.y2),
              );
              if (!hit) {
                chosen = option;
                placed.push(rect);
                break;
              }
            }
            if (chosen) break;
          }
          if (!chosen) continue;
          const alignLeft = chosen.x >= item.anchorX;
          if (Math.hypot(chosen.x - item.point.x, chosen.y - item.point.y) > 10) {
            ctx.strokeStyle = "rgba(210, 224, 255, 0.22)";
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(item.point.x, item.point.y);
            ctx.lineTo(alignLeft ? chosen.x - 3 : chosen.x + item.width + 3, chosen.y);
            ctx.stroke();
          }
          ctx.font = item.font;
          ctx.textAlign = alignLeft ? "left" : "right";
          ctx.textBaseline = "middle";
          ctx.shadowColor = "rgba(0,0,0,0.95)";
          ctx.shadowBlur = 8;
          ctx.fillStyle = item.active ? "rgba(255,255,255,1)" : "rgba(226, 232, 245, 0.88)";
          ctx.fillText(item.text, alignLeft ? chosen.x : chosen.x + item.width, chosen.y);
          ctx.shadowBlur = 0;
        }
        ctx.restore();
      }
    };

    const drawAtmosphere = (p: number) => {
      // 顶部与四角的压暗，让中央天窗更亮
      const vignette = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.18, W / 2, H * 0.45, Math.max(W, H) * 0.72);
      vignette.addColorStop(0, "rgba(0,0,0,0)");
      vignette.addColorStop(0.62, "rgba(0,0,0,0.18)");
      vignette.addColorStop(1, "rgba(0,0,0,0.78)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, W, H);

      // 颗粒
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.globalCompositeOperation = "overlay";
      const pattern = ctx.createPattern(grain, "repeat");
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();

      // 底部一层暖光，把书架和地面托住
      const floor = ctx.createLinearGradient(0, H * 0.72, 0, H);
      floor.addColorStop(0, "rgba(0,0,0,0)");
      floor.addColorStop(1, `rgba(64, 34, 12, ${0.14 * (1 - p * 0.7)})`);
      ctx.fillStyle = floor;
      ctx.fillRect(0, H * 0.72, W, H * 0.28);
    };

    const draw = (time: number) => {
      raf = requestAnimationFrame(draw);
      if (!scene) return;
      const delta = lastTime ? Math.min(48, time - lastTime) : 16.7;
      lastTime = time;

      const ease = Math.min(1, delta * 0.0068);
      const current = progressRef.current;
      const target = targetRef.current;
      let next = current + (target - current) * ease;
      if (Math.abs(target - next) < 0.0006) next = target;
      progressRef.current = next;

      const p = next;
      wrap.style.setProperty("--p", p.toFixed(4));
      const seaFade = smooth(0.56, 0.74, p);
      wrap.style.setProperty("--book-fade", (1 - seaFade).toFixed(4));
      wrap.style.setProperty("--sea-fade", seaFade.toFixed(4));
      wrap.style.setProperty("--rail", p.toFixed(4));

      if (p > 0.28 && p < 0.75 && state.hovered) {
        state.hovered = null;
        hoverTokenRef.current = null;
        showHover(null, null);
      }

      if (p < 0.16) {
        const view = viewRef.current;
        view.scale += (1 - view.scale) * 0.12;
        view.tx += (0 - view.tx) * 0.12;
        view.ty += (0 - view.ty) * 0.12;
      }

      if (p > 0.982 && announced !== "graph") {
        announced = "graph";
        onModeChangeRef.current("graph");
      } else if (p < 0.005 && announced !== "folders") {
        announced = "folders";
        onModeChangeRef.current("folders");
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const photoDrawn = drawPhoto(p);
      if (!photoDrawn) {
        drawBackdrop(p);
        const dome = oculus(p);
        drawSkyDome(p);
        drawGodRays(p);
        drawGalleries(p, dome);
      }
      drawCase(p);
      drawMotes(p, time);
      drawMorphBooks(p);
      drawAtmosphere(p);

      // 命中区域
      const books: HitBook[] = scene.books.map((book) => ({
        token: book.folder.urlToken,
        cx: book.shelf.cx,
        cy: book.shelf.cy,
        w: book.shelf.w,
        h: book.shelf.h,
      }));
      const stars: HitStar[] = scene.books.map((book) => {
        const point = viewPoint(book.star.x, book.star.y);
        return { token: book.folder.urlToken, x: point.x, y: point.y, r: book.star.r * 1.4 + 8 };
      });
      hitRef.current = { books, stars };

      const nextHover = state.hovered;
      const nextToken = nextHover?.folder.urlToken ?? null;
      if (nextToken !== hoverTokenRef.current) {
        hoverTokenRef.current = nextToken;
      }
    };

    const pickBook = (x: number, y: number): SceneBook | null => {
      if (!scene) return null;
      for (const book of scene.books) {
        const rect = book.shelf;
        if (Math.abs(x - rect.cx) <= rect.w / 2 + 10 && Math.abs(y - rect.cy) <= rect.h / 2 + 10) {
          return book;
        }
      }
      return null;
    };

    const pickStar = (x: number, y: number): SceneBook | null => {
      if (!scene) return null;
      let best: SceneBook | null = null;
      let bestDistance = 34;
      for (const book of scene.books) {
        const point = viewPoint(book.star.x, book.star.y);
        const distance = Math.hypot(x - point.x, y - point.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = book;
        }
      }
      return best;
    };

    const onWheel = (event: WheelEvent) => {
      const p = progressRef.current;
      if (p < 0.02 && event.deltaY < 0) return;
      event.preventDefault();

      if (p > 0.97) {
        const view = viewRef.current;
        if (event.deltaY < 0 && view.scale > 1.02) {
          zoomAt(event.clientX, event.clientY, event.deltaY);
          return;
        }
        if (event.deltaY < 0) {
          targetRef.current = 0;
          return;
        }
        if (event.deltaY > 0) {
          zoomAt(event.clientX, event.clientY, event.deltaY);
          return;
        }
      }

      targetRef.current = clamp(targetRef.current + event.deltaY * 0.00105, 0, 1);
    };

    const zoomAt = (clientX: number, clientY: number, deltaY: number) => {
      const rect = canvas.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const view = viewRef.current;
      const wx = W / 2 + (mx - W / 2 - view.tx) / view.scale;
      const wy = H / 2 + (my - H / 2 - view.ty) / view.scale;
      view.scale = clamp(view.scale * Math.exp(-deltaY * 0.0012), 1, 3.2);
      view.tx = mx - W / 2 - (wx - W / 2) * view.scale;
      view.ty = my - H / 2 - (wy - H / 2) * view.scale;
    };

    const updateHover = (x: number, y: number) => {
      state.mouseX = x;
      state.mouseY = y;
      if (progressRef.current < 0.3) {
        const book = pickBook(x, y);
        state.hovered = book;
        canvas.style.cursor = book ? "pointer" : "default";
        showHover(
          book
            ? {
                token: book.folder.urlToken,
                title: book.folder.displayName,
                meta: `${book.count} 条收藏${book.count === 0 ? " · 这个夹是空的" : ""}`,
                x: book.shelf.cx,
                y: book.shelf.cy - book.shelf.h / 2 - 12,
              }
            : null,
          book?.folder.urlToken ?? null,
        );
        return;
      }
      if (progressRef.current > 0.7) {
        const book = pickStar(x, y);
        state.hovered = book;
        canvas.style.cursor = book ? "pointer" : "grab";
        showHover(
          book
            ? {
                token: book.folder.urlToken,
                title: book.folder.displayName,
                meta: `${book.count} 条收藏${book.count === 0 ? " · 这个夹是空的" : ""}`,
                x: viewPoint(book.star.x, book.star.y).x,
                y: viewPoint(book.star.x, book.star.y).y - 22,
              }
            : null,
          book?.folder.urlToken ?? null,
        );
        return;
      }
      state.hovered = null;
      canvas.style.cursor = "default";
      showHover(null, null);
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (state.dragging) {
        if (progressRef.current > 0.55) {
          const view = viewRef.current;
          view.tx += event.clientX - state.lastX;
          view.ty += event.clientY - state.lastY;
          state.lastX = event.clientX;
          state.lastY = event.clientY;
          state.moved += Math.abs(event.movementX) + Math.abs(event.movementY);
          canvas.style.cursor = "grabbing";
          return;
        }
      }
      updateHover(x, y);
    };

    const onPointerDown = (event: PointerEvent) => {
      state.dragging = true;
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      state.moved = 0;
      canvas.setPointerCapture(event.pointerId);
      if (progressRef.current > 0.55) canvas.style.cursor = "grabbing";
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!state.dragging) return;
      state.dragging = false;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (state.moved < 6) {
        if (progressRef.current < 0.3) {
          const book = pickBook(x, y);
          if (book) {
            setReader({
              token: book.folder.urlToken,
              origin: {
                left: rect.left + book.shelf.cx - book.shelf.w / 2,
                top: rect.top + book.shelf.cy - book.shelf.h / 2,
                width: book.shelf.w,
                height: book.shelf.h,
              },
            });
            return;
          }
        } else if (progressRef.current > 0.7) {
          const book = pickStar(x, y);
          if (book) {
            const point = viewPoint(book.star.x, book.star.y);
            const size = book.star.r * 2.2;
            setReader({
              token: book.folder.urlToken,
              origin: {
                left: rect.left + point.x - size / 2,
                top: rect.top + point.y - size / 2,
                width: size,
                height: size,
              },
            });
            const view = viewRef.current;
            view.scale = Math.max(view.scale, 1.35);
            return;
          }
        }
      }
      updateHover(x, y);
    };

    const onPointerLeave = () => {
      state.hovered = null;
      hoverTokenRef.current = null;
      showHover(null, null);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();
    const kick = window.setTimeout(resize, 120);
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(draw);

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(kick);
      window.removeEventListener("resize", resize);
      observer.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [library]);

  const style = {
    "--p": "0",
    "--book-fade": "1",
    "--sea-fade": "0",
    "--rail": "0",
  } as CSSProperties;

  return (
    <div
      ref={wrapRef}
      className={`stageRoot relative flex flex-1 flex-col overflow-hidden bg-[#050505] ${
        fullBleed
          ? "h-full min-h-0 rounded-none border-0"
          : "min-h-[clamp(520px,72vh,820px)] rounded-[26px] border border-[rgba(255,255,255,0.12)]"
      }`}
      style={style}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full"
        aria-label="藏序星穹书架：滚动或点击标签，在书架与书海之间切换"
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-32 bg-gradient-to-b from-[rgba(2,2,4,0.78)] via-[rgba(2,2,4,0.3)] to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-24 bg-gradient-to-t from-[rgba(2,2,4,0.62)] to-transparent" />

      {!fullBleed && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-5 sm:p-6">
          <div>
            <p className="font-serif text-[17px] tracking-[0.32em] text-[rgba(244,238,224,0.92)]">藏序</p>
            <p className="mt-1 text-[10.5px] tracking-[0.16em] text-[rgba(226,220,205,0.42)]">
              见一隅 · 知全局
            </p>
          </div>
          <p className="text-right text-[10.5px] leading-5 tracking-[0.08em] text-[rgba(226,220,205,0.46)]">
            {library.folders.length} 个收藏夹 · {library.fullItemCount} 条内容
            <br />
            {library.mode === "live" ? "已授权账号" : "本地样例"}
          </p>
        </div>
      )}

      {fullBleed && (
        <p className="pointer-events-none absolute right-6 top-20 z-10 text-right text-[10px] leading-5 tracking-[0.1em] text-[rgba(228,222,208,0.4)]">
          {library.folders.length} 个收藏夹 · {library.fullItemCount} 条内容
          <br />
          {library.mode === "live" ? "已授权账号" : "本地样例"}
        </p>
      )}

      <div
        className="pointer-events-none absolute bottom-4 left-5 z-10 flex max-w-[70%] flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-[rgba(220,228,244,0.64)] sm:bottom-5 sm:left-6"
        style={{ opacity: "var(--sea-fade)" }}
      >
        <span>✦ 收藏夹</span>
        <span>· 已收藏条目</span>
        <span>○ 空收藏夹</span>
        <span>— 同一条目被两个夹收过</span>
      </div>

      <button
        type="button"
        onClick={() => {
          if (mode === "graph") {
            targetRef.current = 0;
            onModeChangeRef.current("folders");
          } else {
            raiseToSea();
          }
        }}
        className="absolute bottom-3 right-4 z-20 rounded-full border border-[rgba(255,255,255,0.14)] bg-[rgba(8,8,10,0.46)] px-4 py-1.5 text-[10.5px] tracking-[0.14em] text-[rgba(238,234,222,0.62)] backdrop-blur-sm transition hover:border-[rgba(255,255,255,0.3)] hover:text-[rgba(255,255,255,0.9)] sm:bottom-4 sm:right-5"
      >
        <span style={{ opacity: "var(--book-fade)" }}>滚轮向下 · 抬头看星图</span>
        <span className="absolute inset-0 flex items-center justify-center" style={{ opacity: "var(--sea-fade)" }}>
          滚轮向上 · 回到书架
        </span>
      </button>

      <div className="pointer-events-none absolute right-3 top-1/2 z-10 hidden h-32 w-px -translate-y-1/2 bg-[rgba(255,255,255,0.12)] sm:block">
        <span
          className="absolute -left-[2px] h-[5px] w-[5px] rounded-full bg-[rgba(226,206,164,0.9)] shadow-[0_0_10px_rgba(226,206,164,0.7)]"
          style={{ top: "calc(var(--rail) * 123px)" }}
        />
      </div>

      {hover && (
        <div
          className="pointer-events-none absolute z-20 max-w-[220px] rounded-lg border border-[rgba(255,255,255,0.12)] bg-[rgba(10,10,12,0.82)] px-3 py-2 text-[11px] text-[rgba(240,238,230,0.9)] shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur"
          style={{
            left: clamp(hover.x + 14, 14, 720),
            top: clamp(hover.y - 10, 60, 560),
          }}
        >
          <p className="font-medium tracking-[0.04em]">{hover.title}</p>
          <p className="mt-0.5 text-[10px] text-[rgba(220,218,208,0.55)]">{hover.meta}</p>
        </div>
      )}

      {reader && readerFolder ? (
        <div className="absolute inset-x-0 bottom-0 top-[104px] z-40">
          <BookReader
            folder={readerFolder}
            items={readerItems}
            index={readerIndex}
            origin={reader.origin}
            hierarchy={hierarchy}
            onClose={closeReader}
            onRaise={raiseToSea}
            onCompanion={onCompanion}
          />
        </div>
      ) : null}
    </div>
  );
}
