"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** 片尾淡出时长（秒）：视频最后 0.8 秒边播边淡出。 */
const FADE_SECONDS = 0.8;
/** 手动跳过的淡出时长（毫秒）。 */
const SKIP_FADE_MS = 420;
/** 兜底：视频迟迟不动时最长停留（毫秒），避免把人卡在黑屏上。 */
const WATCHDOG_MS = 16_000;

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  const mql = window.matchMedia(REDUCED_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

export function IntroSplash({ src = "/intro.mp4" }: { src?: string }) {
  const [done, setDone] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const finishedRef = useRef(false);

  // 系统开了「减少动效」就不放这一段。
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setLeaving(true);
    window.setTimeout(() => setDone(true), SKIP_FADE_MS);
  }, []);

  const active = !done && !reduced;

  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const video = videoRef.current;
    const shell = shellRef.current;
    if (!video || !shell) return;

    let raf = 0;
    const tick = () => {
      if (finishedRef.current) return;
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0) {
        const remaining = duration - video.currentTime;
        // 只在最后 FADE_SECONDS 秒开始淡出，之前一直是全不透明。
        const opacity = remaining >= FADE_SECONDS ? 1 : Math.max(0, remaining / FADE_SECONDS);
        shell.style.opacity = String(opacity);
        if (remaining <= 0.02) {
          finish();
          return;
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);

    const watchdog = window.setTimeout(finish, WATCHDOG_MS);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        finish();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(watchdog);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active, finish]);

  if (!active) return null;

  return (
    <div
      ref={shellRef}
      className="fixed inset-0 z-[100] overflow-hidden bg-[#050505]"
      style={{
        opacity: leaving ? 0 : 1,
        transition: leaving ? `opacity ${SKIP_FADE_MS}ms ease` : undefined,
      }}
      aria-label="开屏动画"
    >
      <video
        ref={videoRef}
        src={src}
        autoPlay
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        onPlaying={() => setPlaying(true)}
        onEnded={finish}
        onError={finish}
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* 视频还没起来时先立住品牌，避免一段黑屏 */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-500"
        style={{ opacity: playing ? 0 : 1 }}
      >
        <p className="brand-name animate-pulse text-[30px] tracking-[0.3em] text-[#e8e3d6]">藏序</p>
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute bottom-6 right-6 z-10 rounded-full border border-white/20 bg-black/35 px-4 py-1.5 text-[11px] tracking-[0.16em] text-white/70 backdrop-blur-sm transition hover:border-white/45 hover:text-white"
      >
        跳过 →
      </button>
    </div>
  );
}