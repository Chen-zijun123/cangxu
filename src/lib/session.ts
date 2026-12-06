import "server-only";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "cangxu_session";

export async function readSessionKey(): Promise<string> {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value?.trim() ?? "";
}

export async function resolveSecret(): Promise<string> {
  const sessionKey = await readSessionKey();
  if (sessionKey) return sessionKey;
  return process.env.ZHIHU_ACCESS_SECRET?.trim() ?? "";
}

export function hasServerSecret(): boolean {
  return Boolean(process.env.ZHIHU_ACCESS_SECRET?.trim());
}

export function secretCacheKey(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}
