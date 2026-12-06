import { connection } from "next/server";

import { generateGraphSketch, generateLogicChain } from "@/lib/llm";
import { getLibrary } from "@/lib/load-library";
import { resolveSecret } from "@/lib/session";

export async function POST(request: Request) {
  await connection();
  let template = "";
  let kind: "logic" | "graph" = "logic";
  try {
    const body = (await request.json()) as { template?: unknown; kind?: unknown };
    if (typeof body.template === "string") template = body.template.slice(0, 2000);
    if (body.kind === "graph") kind = "graph";
  } catch {
    template = "";
  }
  try {
    const secret = await resolveSecret();
    const library = await getLibrary(false, { fixture: !secret, secret });
    if (kind === "graph") {
      const result = await generateGraphSketch(library, template);
      return Response.json(result);
    }
    const result = await generateLogicChain(library, template);
    return Response.json(result);
  } catch {
    return Response.json({ label: "模型调用失败，未生成", chain: null, graph: null });
  }
}
