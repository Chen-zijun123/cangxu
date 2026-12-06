import { connection } from "next/server";

import { generateLogicChain } from "@/lib/llm";
import { getLibrary } from "@/lib/load-library";
import { resolveSecret } from "@/lib/session";

export async function POST() {
  await connection();
  try {
    const secret = await resolveSecret();
    const library = await getLibrary(false, { fixture: !secret, secret });
    const result = await generateLogicChain(library);
    return Response.json(result);
  } catch {
    return Response.json({ label: "模型调用失败，已保留规则链", chain: null });
  }
}
