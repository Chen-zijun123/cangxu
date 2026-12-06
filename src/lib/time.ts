const SHANGHAI = "Asia/Shanghai";

export function parseShanghaiLocal(value: string): number | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  return Math.floor(Date.UTC(year, month - 1, day, hour - 8, minute, second) / 1000);
}

export function parseZhihuTime(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value <= 0) return null;
    return value >= 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) return parseZhihuTime(Number(trimmed));
    const shanghai = parseShanghaiLocal(trimmed);
    if (shanghai != null) return shanghai;
    const ms = Date.parse(trimmed);
    if (Number.isNaN(ms)) return null;
    return Math.floor(ms / 1000);
  }
  return null;
}

function parts(seconds: number) {
  const formatted = new Intl.DateTimeFormat("zh-CN", {
    timeZone: SHANGHAI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(seconds * 1000));
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    formatted.find((part) => part.type === type)?.value ?? "";
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: pick("hour"),
    minute: pick("minute"),
  };
}

export function formatShanghai(seconds: number | null): string {
  if (seconds == null) return "时间未知";
  const { year, month, day, hour, minute } = parts(seconds);
  return `${year}-${month}-${day} ${hour}:${minute}（UTC+8）`;
}

export function formatShanghaiDate(seconds: number): string {
  const { year, month, day } = parts(seconds);
  return `${year}-${month}-${day}（UTC+8）`;
}
