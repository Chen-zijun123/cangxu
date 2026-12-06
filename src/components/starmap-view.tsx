"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { LibraryFolder, LibraryItem, LibrarySnapshot } from "@/lib/types";

// 书海（星座夜空版）：夹 = 一颗星，条目 = 星旁边更暗的碎星，
// 一个条目同时属于两个夹时，两颗星之间连一条星线。
// 交互不变：悬停高亮、拖拽平移、滚轮缩放、点击推近、碎星极慢绕转。

// 配色：纯黑白（参考图是黑底 + 灰白字）。形状、位置、动效都不动，只把颜色压成灰阶。
const SKY_TOP = "#050505";
const SKY_MID = "#000000";
const SKY_LOW = "#030303";
const STAR_RGB = "236, 236, 236";
const LINE_RGB = "205, 205, 205";

type Star = { x: number; y: number; ang: number; rad: number; likes: number; title: string };
type Book = {
  token: string;
  title: string;
  count: number;
  x: number;
  y: number;
  stars: Star[];
};

function hashOf(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 100000;
  return hash;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 预渲染一颗星：中心亮核 + 十字星芒 + 一圈冷光晕。画的时候只缩放贴图。
function makeStarSprite(): HTMLCanvasElement {
  const size = 180;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return canvas;

  const cx = size / 2;
  const cy = size / 2;
  g.globalCompositeOperation = "lighter";

  const halo = g.createRadialGradient(cx, cy, 0, cx, cy, size / 2);
  halo.addColorStop(0, "rgba(255,255,255,0.92)");
  halo.addColorStop(0.045, "rgba(240,240,240,0.55)");
  halo.addColorStop(0.14, "rgba(210,210,210,0.22)");
  halo.addColorStop(0.34, "rgba(170,170,170,0.085)");
  halo.addColorStop(0.62, "rgba(140,140,140,0.03)");
  halo.addColorStop(1, "rgba(120,120,120,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);

  const arm = (dx: number, dy: number, len: number, width: number, alpha: number) => {
    const grd = g.createLinearGradient(cx, cy, cx + dx * len, cy + dy * len);
    grd.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grd.addColorStop(0.22, `rgba(232,232,232,${alpha * 0.45})`);
    grd.addColorStop(1, "rgba(200,200,200,0)");
    g.strokeStyle = grd;
    g.lineWidth = width;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + dx * len, cy + dy * len);
    g.stroke();
  };

  // 主十字（长）+ 斜十字（短），像照片里被拍出来的星芒
  arm(1, 0, size * 0.5, 2.4, 0.85);
  arm(-1, 0, size * 0.5, 2.4, 0.85);
  arm(0, 1, size * 0.46, 2.4, 0.85);
  arm(0, -1, size * 0.46, 2.4, 0.85);
  const d = Math.SQRT1_2;
  arm(d, d, size * 0.26, 1.3, 0.42);
  arm(-d, d, size * 0.26, 1.3, 0.42);
  arm(d, -d, size * 0.26, 1.3, 0.42);
  arm(-d, -d, size * 0.26, 1.3, 0.42);

  const core = g.createRadialGradient(cx, cy, 0, cx, cy, 11);
  core.addColorStop(0, "rgba(255,255,255,1)");
  core.addColorStop(0.45, "rgba(255,255,255,0.9)");
  core.addColorStop(1, "rgba(230,230,230,0)");
  g.fillStyle = core;
  g.beginPath();
  g.arc(cx, cy, 11, 0, Math.PI * 2);
  g.fill();

  g.beginPath();
  g.arc(cx, cy, 2.6, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,1)";
  g.fill();

  return canvas;
}

function buildScene(library: LibrarySnapshot): { books: Book[]; edges: { a: number; b: number; w: number }[] } {
  const folders = library.folders;
  const byToken = new Map<string, LibraryItem[]>();
  for (const item of library.items) {
    const token = item.memberships[0]?.folderToken;
    if (!token) continue;
    const list = byToken.get(token) ?? [];
    list.push(item);
    byToken.set(token, list);
  }

  const books: Book[] = folders.map((folder: LibraryFolder, i: number) => {
    const n = Math.max(1, folders.length);
    const ring = 0.58 + (i % 4) * 0.14;
    const angle = (i / n) * Math.PI * 2 + (i % 2 ? 0.14 : -0.07);
    const items = byToken.get(folder.urlToken) ?? [];
    const radius = 46 + Math.sqrt(items.length) * 17;

    return {
      token: folder.urlToken,
      title: folder.displayName || folder.title || "未命名",
      count: items.length,
      x: Math.cos(angle) * 520 * ring,
      y: Math.sin(angle) * 250 * ring,
      stars: items.slice(0, 60).map((item, j) => {
        const a = (j / Math.max(1, items.length)) * Math.PI * 2 + ((hashOf(item.id) % 628) / 100);
        const r = radius * (1.25 + (hashOf(item.id) % 60) / 100);
        return {
          x: Math.cos(a) * r,
          y: Math.sin(a) * r,
          ang: a,
          rad: r,
          likes: item.likeCount ?? 0,
          title: item.title,
        };
      }),
    };
  });

  // 一个条目被收进两个夹 → 这两颗星相关
  const pairs = new Map<string, { a: number; b: number; w: number }>();
  const indexOf = new Map(books.map((b, i) => [b.token, i]));
  for (const item of library.items) {
    const tokens = [...new Set(item.memberships.map((m) => m.folderToken))].filter((t) => indexOf.has(t));
    for (let i = 0; i < tokens.length; i += 1) {
      for (let j = i + 1; j < tokens.length; j += 1) {
        const a = indexOf.get(tokens[i])!;
        const b = indexOf.get(tokens[j])!;
        const key = [Math.min(a, b), Math.max(a, b)].join("-");
        const cur = pairs.get(key) ?? { a: Math.min(a, b), b: Math.max(a, b), w: 0 };
        cur.w += 1;
        pairs.set(key, cur);
      }
    }
  }

  return { books, edges: [...pairs.values()].filter((e) => e.w >= 1) };
}

export function StarMapView({ library }: { library: LibrarySnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<Book | null>(null);

  const scene = useMemo(() => buildScene(library), [library]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let W = 0;
    let H = 0;
    let DPR = 1;
    const cam = { x: 0, y: 0, s: 1 };
    let target: { x: number; y: number; s: number } | null = null;
    const mouse = { x: -999, y: -999 };
    const glow = { x: -999, y: -999 };
    let hovered: Book | null = null;
    let dragging = false;
    let last = { x: 0, y: 0 };
    let moved = 0;

    const sprite = makeStarSprite();

    // 天空底图：夜空渐变 + 星云 + 银河带 + 静态星，只在尺寸变化时重画一次
    const sky = document.createElement("canvas");
    let twinklers: { x: number; y: number; r: number; a: number; phase: number; speed: number }[] = [];

    const buildSky = () => {
      if (!W || !H) return;
      sky.width = Math.max(1, Math.floor(W * DPR));
      sky.height = Math.max(1, Math.floor(H * DPR));
      const g = sky.getContext("2d");
      if (!g) return;
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      g.clearRect(0, 0, W, H);

      const base = g.createLinearGradient(W * 0.15, 0, W * 0.85, H);
      base.addColorStop(0, SKY_TOP);
      base.addColorStop(0.45, SKY_MID);
      base.addColorStop(1, SKY_LOW);
      g.fillStyle = base;
      g.fillRect(0, 0, W, H);

      // 星云：形状位置照旧，只是把紫/蓝换成极淡的白灰，让黑底不闷
      const clouds = [
        { x: 0.58, y: 0.58, r: 0.4, c: "rgba(255,255,255,0.030)" },
        { x: 0.6, y: 0.6, r: 0.18, c: "rgba(255,255,255,0.022)" },
        { x: 0.12, y: 0.14, r: 0.46, c: "rgba(255,255,255,0.022)" },
        { x: 0.9, y: 0.18, r: 0.4, c: "rgba(255,255,255,0.018)" },
        { x: 0.3, y: 0.98, r: 0.46, c: "rgba(255,255,255,0.018)" },
      ];
      for (const c of clouds) {
        const rg = g.createRadialGradient(c.x * W, c.y * H, 0, c.x * W, c.y * H, Math.max(W, H) * c.r);
        rg.addColorStop(0, c.c);
        rg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = rg;
        g.fillRect(0, 0, W, H);
      }

      // 银河带：一条斜着的淡光
      g.save();
      g.translate(W * 0.5, H * 0.52);
      g.rotate(-0.52);
      g.scale(1, 0.3);
      const band = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(W, H) * 0.62);
      band.addColorStop(0, "rgba(255,255,255,0.028)");
      band.addColorStop(0.5, "rgba(255,255,255,0.012)");
      band.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = band;
      g.fillRect(-W, -H, W * 2, H * 2);
      g.restore();

      // 满天的背景星
      const rnd = makeRng(Math.round(W * 31 + H * 17) + 20261203);
      const count = Math.max(300, Math.min(1200, Math.round((W * H) / 1700)));
      for (let i = 0; i < count; i += 1) {
        const x = rnd() * W;
        const y = rnd() * H;
        const k = rnd();
        const r = 0.18 + Math.pow(k, 2.6) * 0.95;
        const a = 0.16 + Math.pow(rnd(), 1.4) * 0.74;
        const warm = rnd() > 0.92;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fillStyle = warm ? `rgba(255,255,255,${a})` : `rgba(${STAR_RGB},${a})`;
        g.fill();
        if (r > 0.94) {
          const hg = g.createRadialGradient(x, y, 0, x, y, r * 4);
          hg.addColorStop(0, `rgba(245,245,245,${a * 0.09})`);
          hg.addColorStop(1, "rgba(255,255,255,0)");
          g.fillStyle = hg;
          g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
        }
      }

      // 会呼吸的几颗亮星
      twinklers = Array.from({ length: 26 }, () => ({
        x: rnd() * W,
        y: rnd() * H,
        r: 0.9 + rnd() * 1.4,
        a: 0.4 + rnd() * 0.45,
        phase: rnd() * Math.PI * 2,
        speed: 0.5 + rnd() * 1.4,
      }));
    };

    const fit = () => {
      if (!scene.books.length) return;
      const xs = scene.books.map((b) => b.x);
      const ys = scene.books.map((b) => b.y);
      const w = Math.max(...xs) - Math.min(...xs) + 260;
      const h = Math.max(...ys) - Math.min(...ys) + 220;
      cam.s = Math.max(0.4, Math.min(1.7, Math.min(W / w, H / h)));
      cam.x = (Math.max(...xs) + Math.min(...xs)) / 2;
      cam.y = (Math.max(...ys) + Math.min(...ys)) / 2;
    };

    const resize = () => {
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      if (!W || !H) return;
      canvas.width = W * DPR;
      canvas.height = H * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      buildSky();
      fit();
    };

    const toScreen = (x: number, y: number) => [(x - cam.x) * cam.s + W / 2, (y - cam.y) * cam.s + H / 2];
    const compact = () => W < 520;

    const pick = () => {
      let best: Book | null = null;
      let bestD = 34;
      for (const b of scene.books) {
        const [sx, sy] = toScreen(b.x, b.y);
        const d = Math.hypot(mouse.x - sx, mouse.y - sy);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      return best;
    };

    const drawStar = (sx: number, sy: number, size: number, alpha: number) => {
      if (alpha <= 0.01) return;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite, sx - size / 2, sy - size / 2, size, size);
      ctx.globalAlpha = 1;
    };

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);

      glow.x += (mouse.x - glow.x) * 0.14;
      glow.y += (mouse.y - glow.y) * 0.14;

      if (target) {
        cam.x += (target.x - cam.x) * 0.1;
        cam.y += (target.y - cam.y) * 0.1;
        cam.s += (target.s - cam.s) * 0.1;
        // 三个量都收敛了才收手，否则滚轮一改就永远追不上、一直回弹
        if (Math.abs(target.s - cam.s) < 0.0015 && Math.hypot(target.x - cam.x, target.y - cam.y) < 1.5) {
          target = null;
        }
      }

      ctx.clearRect(0, 0, W, H);
      if (sky.width > 1) ctx.drawImage(sky, 0, 0, W, H);
      else {
        ctx.fillStyle = SKY_MID;
        ctx.fillRect(0, 0, W, H);
      }

      // 呼吸的亮星
      ctx.globalCompositeOperation = "lighter";
      for (const s of twinklers) {
        const a = s.a * (0.55 + 0.45 * Math.sin(t * 0.0012 * s.speed + s.phase));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${STAR_RGB},${a})`;
        ctx.fill();
        if (s.r > 1.6) {
          const hg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 5);
          hg.addColorStop(0, `rgba(240,240,240,${a * 0.16})`);
          hg.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = hg;
          ctx.fillRect(s.x - s.r * 5, s.y - s.r * 5, s.r * 10, s.r * 10);
        }
      }
      ctx.globalCompositeOperation = "source-over";

      // 星线：一条条淡淡的天球连线
      for (const e of scene.edges) {
        const a = scene.books[e.a];
        const b = scene.books[e.b];
        if (!a || !b) continue;
        const [ax, ay] = toScreen(a.x, a.y);
        const [bx, by] = toScreen(b.x, b.y);
        const on = !hovered || hovered.token === a.token || hovered.token === b.token;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.strokeStyle = on
          ? `rgba(${LINE_RGB},${0.26 + Math.min(0.3, e.w * 0.14)})`
          : `rgba(${LINE_RGB},0.06)`;
        ctx.lineWidth = on ? 1 : 0.75;
        ctx.stroke();
      }

      // 碎星：每颗星旁边极慢绕转的那批条目
      ctx.globalCompositeOperation = "lighter";
      for (const book of scene.books) {
        const active = hovered?.token === book.token;
        const dim = hovered && !active;
        for (const star of book.stars) {
          const a = star.ang + t * 0.000012 + (hashOf(book.token) % 10);
          const r = star.rad * (1 + 0.035 * Math.sin(t * 0.00035 + star.ang * 3));
          const [sx, sy] = toScreen(book.x + Math.cos(a) * r, book.y + Math.sin(a) * r);
          if (sx < -30 || sy < -30 || sx > W + 30 || sy > H + 30) continue;
          const size = (1 + Math.min(1.2, star.likes / 14000)) * Math.max(0.75, cam.s) * (active ? 1.3 : 1);
          ctx.beginPath();
          ctx.arc(sx, sy, size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${STAR_RGB},${dim ? 0.1 : 0.42 + Math.min(0.3, star.likes / 60000)})`;
          ctx.fill();
          if (active && size > 1.4) {
            const hg = ctx.createRadialGradient(sx, sy, 0, sx, sy, size * 5);
            hg.addColorStop(0, "rgba(240,240,240,0.22)");
            hg.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = hg;
            ctx.fillRect(sx - size * 5, sy - size * 5, size * 10, size * 10);
          }
        }
      }
      ctx.globalCompositeOperation = "source-over";

      // 星：每个收藏夹一颗
      const labels: { sx: number; sy: number; title: string; active: boolean; dim: boolean }[] = [];
      scene.books.forEach((book) => {
        const active = hovered?.token === book.token;
        const dim = !!hovered && !active;
        const [sx, sy] = toScreen(book.x, book.y);
        const scale = Math.max(0.7, Math.min(1.9, cam.s));

        if (book.count === 0) {
          // 空收藏夹：一颗还没亮起来的星，用虚线圈出来
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          drawStar(sx, sy, 26 * scale, active ? 0.42 : 0.26);
          ctx.restore();
          ctx.save();
          ctx.setLineDash([2.5, 4]);
          ctx.strokeStyle = `rgba(${STAR_RGB},${active ? 0.6 : 0.26})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(sx, sy, 7.5 * scale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          const size = (36 + Math.min(30, Math.sqrt(book.count) * 10)) * scale * (active ? 1.3 : 1);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          drawStar(sx, sy, size, dim ? 0.26 : active ? 1 : 0.92);
          ctx.restore();
        }

        if (compact() && !active) return;
        labels.push({ sx, sy, title: book.title, active, dim });
      });

      // 跟着鼠标的一点冷光，像手电扫过夜空
      if (glow.x > 0) {
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, 90);
        g.addColorStop(0, `rgba(${STAR_RGB},0.09)`);
        g.addColorStop(1, `rgba(${STAR_RGB},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(glow.x - 90, glow.y - 90, 180, 180);
        ctx.globalCompositeOperation = "source-over";
      }

      // 四角压暗
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.78);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,0.72)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, W, H);

      // 星名最后画，压暗不影响字
      const fontPx = Math.round(12.5 * Math.min(1.28, Math.max(0.86, cam.s)));
      const gap = Math.max(12, 10 * Math.max(0.7, Math.min(1.9, cam.s)));
      for (const item of labels) {
        ctx.font = `${item.active ? 600 : 400} ${fontPx}px "Noto Serif SC", "Songti SC", "STSong", serif`;
        const text = item.title.length > 9 ? `${item.title.slice(0, 8)}…` : item.title;
        const tw = ctx.measureText(text).width;
        const toRight = item.sx + gap + tw < W - 8 || item.sx - gap - tw < 8;
        ctx.textAlign = toRight ? "left" : "right";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,0.95)";
        ctx.shadowBlur = 7;
        ctx.fillStyle = item.active
          ? "rgba(255,255,255,1)"
          : item.dim
            ? "rgba(190,190,190,0.34)"
            : "rgba(228,228,228,0.92)";
        ctx.fillText(text, toRight ? item.sx + gap : item.sx - gap, item.sy + 1);
        ctx.shadowBlur = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      if (dragging) {
        cam.x -= (e.clientX - last.x) / cam.s;
        cam.y -= (e.clientY - last.y) / cam.s;
        last = { x: e.clientX, y: e.clientY };
        moved += Math.abs(e.movementX) + Math.abs(e.movementY);
        return;
      }
      const next = pick();
      if (next?.token !== hovered?.token) {
        hovered = next;
        setHover(next);
      }
    };

    const onDown = (e: PointerEvent) => {
      // 手一按下去就放弃推近动画，让拖拽说了算
      target = null;
      dragging = true;
      moved = 0;
      last = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      if (moved < 6 && hovered) {
        target = { x: hovered.x, y: hovered.y, s: Math.min(2.4, Math.max(1.1, cam.s * 1.7)) };
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // 滚轮一滚，立刻取消点星推近的动画，不然会被它一路拽回原来的缩放
      target = null;
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const before = { x: (cx - W / 2) / cam.s + cam.x, y: (cy - H / 2) / cam.s + cam.y };
      cam.s = Math.max(0.3, Math.min(3, cam.s * Math.exp(-e.deltaY * 0.0012)));
      cam.x = before.x - (cx - W / 2) / cam.s;
      cam.y = before.y - (cy - H / 2) / cam.s;
    };

    const onLeave = () => {
      mouse.x = -999;
      mouse.y = -999;
      hovered = null;
      setHover(null);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    requestAnimationFrame(resize);
    raf = requestAnimationFrame(draw);

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [scene]);

  const total = scene.books.reduce((n, b) => n + b.count, 0);
  const empty = scene.books.filter((b) => b.count === 0).length;

  return (
    <div className="flex flex-1 flex-col">
      <div
        ref={wrapRef}
        className="relative min-h-[clamp(360px,56vh,620px)] flex-1 overflow-hidden rounded-3xl border border-[rgba(255,255,255,0.14)]"
      >
        <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full cursor-crosshair" />

        <div className="pointer-events-none absolute bottom-4 left-5 hidden flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-[rgba(214,214,214,0.5)] sm:flex">
          <span>✦ 收藏夹</span>
          <span>· 已收藏条目</span>
          <span>○ 空收藏夹</span>
          <span>— 同一条目被两个夹收过</span>
          <span className="text-[rgba(214,214,214,0.32)]">
            {scene.books.length} 颗星 · {total} 颗碎星 · {empty} 颗暗的
          </span>
        </div>

        {hover && (
          <div className="pointer-events-none absolute bottom-4 right-5 text-right text-[11.5px] text-[rgba(236,236,236,0.92)]">
            <div className="font-medium">{hover.title}</div>
            <div className="text-[10.5px] text-[rgba(214,214,214,0.55)]">
              {hover.count} 条{Number(hover.count) === 0 ? " · 这个夹是空的" : ""}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
