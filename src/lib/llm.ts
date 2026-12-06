import "server-only";

import { acceptLlmTopics, buildHierarchy } from "@/lib/hierarchy";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

const ITEM_CAP = 120;
const SUMMARY_CAP = 180;

function llmEnv(): { base: string; key: string; model: string } | null {
  const base = process.env.LLM_BASE_URL?.trim() ?? "";
  const key = process.env.LLM_API_KEY?.trim() ?? "";
  const model = process.env.LLM_MODEL?.trim() ?? "";
  if (!base || !key || !model) return null;
  return { base, key, model };
}

export function isLlmConfigured(): boolean {
  return llmEnv() !== null;
}

function endpoint(base: string): string {
  const trimmed = base.replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

function compact(snapshot: LibrarySnapshot) {
  return {
    rules: [
      "主题彼此并列，不要做成从小学到大学的一条总树。",
      "不要使用收藏时间。时间线是另一个视图。",
      "同名收藏夹已经按 urlToken 分开，不要合并。空的写作夹 979538075 不要当成有内容的一步。",
      "学业与语言若排递进，顺序是专四应试、一般写作 944722813、语言学理论。胡壮麟笔记留在默认夹，不要并进写作链。",
      "转专业和考研只是相邻，不要写成先转专业再考研。",
      "哲学只在夹内排阅读阶梯：通识地图、过渡到康德、再深挖先验和超验。旁支放 asideItemIds。",
      "生活技能并列。我的收藏、我的收藏夹、积累不要当成主题。",
      "itemId 必须使用输入里的 id。",
    ],
    folders: snapshot.folders.map((folder) => ({
      urlToken: folder.urlToken,
      title: folder.title,
      description: folder.description,
      empty: folder.empty,
      duplicateTitle: folder.duplicateTitle,
      nameMismatch: folder.nameFlag.flagged,
    })),
    items: snapshot.items.slice(0, ITEM_CAP).map((item) => ({
      id: item.id,
      title: item.title,
      summary: item.summary.slice(0, SUMMARY_CAP),
      folderTokens: item.memberships.map((membership) => membership.folderToken),
    })),
  };
}

export async function structureHierarchy(snapshot: LibrarySnapshot): Promise<HierarchyResult> {
  const fallback = buildHierarchy(snapshot);
  const env = llmEnv();
  if (!env) return fallback;
  if (snapshot.items.length > ITEM_CAP) {
    return {
      ...fallback,
      label: "未调用模型",
    };
  }

  const body = {
    model: env.model,
    response_format: { type: "json_object" },
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "你只输出 JSON 对象，帮助把收藏条目分成并列主题，并在每个主题里排一条逻辑链。不要输出密钥，不要编造输入里没有的 id。",
      },
      {
        role: "user",
        content: JSON.stringify({
          schema: {
            topics: [
              {
                title: "主题名",
                summary: "这一组在说什么",
                chain: [{ itemId: "id", stage: "这一步在说什么", note: "为什么放在这里" }],
                asideItemIds: ["id"],
              },
            ],
          },
          catalog: compact(snapshot),
        }),
      },
    ],
  };

  let response: Response;
  try {
    response = await fetch(endpoint(env.base), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return { ...fallback, label: "模型调用失败，已改用规则结构" };
  }

  if (!response.ok) {
    return { ...fallback, label: "模型调用失败，已改用规则结构" };
  }

  let parsed: unknown;
  try {
    const json = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = json.choices?.[0]?.message?.content;
    parsed = typeof content === "string" ? JSON.parse(content) : content;
  } catch {
    return { ...fallback, label: "模型结果不能用，已改用规则结构" };
  }

  const accepted = acceptLlmTopics(snapshot, parsed);
  if (!accepted) return { ...fallback, label: "模型结果不能用，已改用规则结构" };
  return accepted;
}

export async function summarizeOne(title: string, excerpt: string): Promise<{ label: string; sentence: string | null }> {
  const env = llmEnv();
  if (!env) return { label: "未调用模型", sentence: null };
  try {
    const response = await fetch(endpoint(env.base), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.model,
        response_format: { type: "json_object" },
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: "只用一句中文概括这条收藏。输出 JSON 对象 {\"sentence\":\"...\"}。不要写密钥，不要写成多句。",
          },
          { role: "user", content: JSON.stringify({ title: title.slice(0, 200), excerpt: excerpt.slice(0, 500) }) },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return { label: "模型调用失败，未生成摘要", sentence: null };
    const json = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = json.choices?.[0]?.message?.content;
    const parsed = typeof content === "string" ? JSON.parse(content) : content;
    const sentence =
      parsed && typeof parsed === "object" && typeof (parsed as { sentence?: unknown }).sentence === "string"
        ? (parsed as { sentence: string }).sentence.trim()
        : "";
    if (!sentence) return { label: "模型结果不能用，未生成摘要", sentence: null };
    return { label: "已调用模型", sentence };
  } catch {
    return { label: "模型调用失败，未生成摘要", sentence: null };
  }
}

export async function generateLogicChain(snapshot: LibrarySnapshot): Promise<{
  label: string;
  chain: { title: string; nodes: { kind: "folder" | "item"; ref: string }[]; edges: { from: string; to: string; kind: "sequence" | "adjacent" }[] } | null;
}> {
  const env = llmEnv();
  if (!env) return { label: "未调用模型", chain: null };
  const catalog = {
    folders: snapshot.folders.slice(0, 40).map((folder) => ({ ref: folder.urlToken, title: folder.title })),
    items: snapshot.items.slice(0, 40).map((item) => ({ ref: item.id, title: item.title })),
  };
  try {
    const response = await fetch(endpoint(env.base), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.model,
        response_format: { type: "json_object" },
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "只输出一个 JSON 对象，描述一条逻辑链。nodes 用 kind=folder 或 item，ref 必须来自输入。edges.kind 只能是 sequence 或 adjacent。不要把没有先后的关系画成 sequence。不要做成从小学到大学的总树。不要输出密钥。",
          },
          { role: "user", content: JSON.stringify(catalog) },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return { label: "模型调用失败，已保留规则链", chain: null };
    const json = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = json.choices?.[0]?.message?.content;
    const parsed = typeof content === "string" ? JSON.parse(content) : content;
    if (!parsed || typeof parsed !== "object") return { label: "模型结果不能用，已保留规则链", chain: null };
    const title = typeof (parsed as { title?: unknown }).title === "string" ? (parsed as { title: string }).title : "模型整理的一条链";
    const nodes = Array.isArray((parsed as { nodes?: unknown }).nodes) ? (parsed as { nodes: { kind?: string; ref?: string }[] }).nodes : [];
    const edges = Array.isArray((parsed as { edges?: unknown }).edges) ? (parsed as { edges: { from?: string; to?: string; kind?: string }[] }).edges : [];
    return {
      label: "已调用模型",
      chain: {
        title,
        nodes: nodes
          .filter((node) => (node.kind === "folder" || node.kind === "item") && typeof node.ref === "string")
          .map((node) => ({ kind: node.kind as "folder" | "item", ref: node.ref as string })),
        edges: edges
          .filter((edge) => typeof edge.from === "string" && typeof edge.to === "string")
          .map((edge) => ({
            from: edge.from as string,
            to: edge.to as string,
            kind: edge.kind === "adjacent" ? "adjacent" : "sequence",
          })),
      },
    };
  } catch {
    return { label: "模型调用失败，已保留规则链", chain: null };
  }
}
