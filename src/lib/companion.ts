/**
 * AI 伴读的共用类型与本地降级。
 * 客户端只用到类型与动作标签；服务端在没接模型、或模型结果不能用时用 buildFallbackReply 兜底。
 */

export type CompanionAction = "explain" | "example" | "plain" | "concept";

export const COMPANION_ACTIONS: { id: CompanionAction; label: string; hint: string }[] = [
  { id: "explain", label: "解释这段", hint: "这段到底在说什么" },
  { id: "example", label: "举个例子", hint: "用具体例子落地" },
  { id: "plain", label: "换成白话", hint: "把术语都翻成人话" },
  { id: "concept", label: "拆开概念", hint: "先补哪几个前置概念" },
];

export function isCompanionAction(value: unknown): value is CompanionAction {
  return value === "explain" || value === "example" || value === "plain" || value === "concept";
}

export function actionLabel(action: CompanionAction): string {
  return COMPANION_ACTIONS.find((entry) => entry.id === action)?.label ?? "解释这段";
}

export type CompanionBlock = { label: string; text: string };
export type CompanionTerm = { term: string; note: string };

export type CompanionReply = {
  oneLine: string;
  blocks: CompanionBlock[];
  terms: CompanionTerm[];
  followUps: string[];
};

export type CompanionContext = {
  folder?: string;
  title?: string;
  summary?: string;
  url?: string;
};

export type CompanionTurn = { role: "user" | "assistant"; content: string };

export const PASSAGE_LIMIT = 6000;

/** 按中文标点断句，长句再按逗号切一刀，供本地拆句用。 */
export function splitSentences(passage: string): string[] {
  const flat = passage.replace(/\s+/g, " ").trim();
  if (!flat) return [];
  const rough = flat.split(/(?<=[。！？!?；;])/g).map((part) => part.trim()).filter(Boolean);
  const out: string[] = [];
  for (const sentence of rough) {
    if (sentence.length <= 80) {
      out.push(sentence);
      continue;
    }
    let buffer = "";
    for (const piece of sentence.split(/(?<=[，,、：:])/g)) {
      if (buffer && (buffer + piece).length > 60) {
        out.push(buffer.trim());
        buffer = piece;
      } else {
        buffer += piece;
      }
    }
    if (buffer.trim()) out.push(buffer.trim());
  }
  return out;
}

function clip(text: string, max: number): string {
  const value = text.trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/** 抽出读者最可能卡住的几处：书名/引号里的术语、英文词、括号里的补充。 */
function pickTerms(passage: string): CompanionTerm[] {
  const terms: CompanionTerm[] = [];
  const seen = new Set<string>();
  const push = (term: string, note: string) => {
    const key = term.trim();
    if (!key || key.length < 2 || seen.has(key) || terms.length >= 3) return;
    seen.add(key);
    terms.push({ term: key, note });
  };

  for (const match of passage.matchAll(/[《「“"]([^》」”"]{2,16})[》」”"]/g)) {
    push(match[1], "原文特意加了书名号或引号，通常是一个专名或一组被重新定义的说法，先弄清它在本文里指什么。");
  }
  for (const match of passage.matchAll(/[（(]([^）)]{2,20})[）)]/g)) {
    push(match[1], "括号里的补充往往是作者对前一句的限定，先读它再回看主句，意思会变清楚。");
  }
  for (const match of passage.matchAll(/\b([A-Za-z][A-Za-z-]{2,18})\b/g)) {
    push(match[1], "英文术语：本地没有词典，先按上下文猜它的作用，接上模型后会给准确释义。");
  }
  return terms;
}

/**
 * 没有模型时的兜底：只做拆句、标出可能卡住的位置、给读法，
 * 不假装理解了内容，界面上会明确标「本地拆句」。
 */
export function buildFallbackReply(
  passage: string,
  question: string,
  action: CompanionAction,
  context?: CompanionContext,
): CompanionReply {
  const sentences = splitSentences(passage);
  const longest = sentences.reduce((max, sentence) => Math.max(max, sentence.length), 0);
  const longOnes = sentences.filter((sentence) => sentence.length > 45);
  const body = passage.trim().length > 120 ? clip(passage, 120) : passage.trim();

  const skeleton = sentences
    .slice(0, 6)
    .map((sentence, index) => `${index + 1}. ${clip(sentence, 58)}`)
    .join("\n");

  const stuck: string[] = [];
  if (longOnes.length > 0) {
    const where = sentences.findIndex((sentence) => sentence.length > 45) + 1;
    stuck.push(`第 ${where} 句有 ${longOnes[0].length} 字，属于长句：先找「谁 · 做了什么 · 对谁」，其余成分都是修饰。`);
  }
  if (/[（(]/.test(passage)) stuck.push("括号里的补充是对前一句的限定，先跳过括号读主干，再回填。");
  if (/[；;]/.test(passage)) stuck.push("分号两侧是并列的两层意思，可以各自当一句读。");
  if (stuck.length === 0) stuck.push("这段句子不算长，卡的地方多半是词，不是结构。");

  const reading =
    action === "example"
      ? "本地没法替你造例子：先把这段的主语和结论各写一行，再找一个你熟悉的具体场景套进去，套不进去的地方就是没读懂的地方。"
      : action === "plain"
        ? "本地不生成译文：试着把每个术语换成一个日常词，换不动的那个词就是这段的门槛。"
        : action === "concept"
          ? "本地不判定前置概念：把这段里出现的专名单独列出来，先弄懂出现次数最多的那个。"
          : "先读首句，再读末句，中间当作解释；读完合上原文，用自己的话复述一遍，说不出来的地方再回来读。";

  return {
    oneLine: `没接模型，这段先按本地拆句看：共 ${passage.trim().length} 字 / ${sentences.length} 句，最长一句 ${longest} 字${context?.title ? `（${clip(context.title, 20)}）` : ""}。`,
    blocks: [
      { label: "原文长相", text: body },
      { label: "句子骨架", text: skeleton || "没有识别到完整句子，可能是碎片化的半句。" },
      { label: "先卡在哪", text: stuck.join("\n") },
      { label: "怎么读下去", text: reading },
    ],
    terms: pickTerms(passage),
    followUps: [
      "这段的中心句是哪一句",
      "这句话前后是什么关系",
      question.trim() ? "换个说法再解释一次" : "帮我问作者三个问题",
    ],
  };
}

function readStrings(value: unknown, max: number, cap: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
    .map((entry) => clip(entry, cap))
    .slice(0, max);
}

/** 校验模型回来的 JSON，形状不对就返回 null，交给本地兜底。 */
export function readModelReply(parsed: unknown): CompanionReply | null {
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as { oneLine?: unknown; blocks?: unknown; terms?: unknown; followUps?: unknown };
  const oneLine = typeof record.oneLine === "string" ? record.oneLine.trim() : "";
  if (!oneLine) return null;

  const blocks: CompanionBlock[] = Array.isArray(record.blocks)
    ? record.blocks
        .filter((entry): entry is { label?: unknown; text?: unknown } => Boolean(entry) && typeof entry === "object")
        .map((entry) => ({
          label: typeof entry.label === "string" ? entry.label.trim().slice(0, 12) : "",
          text: typeof entry.text === "string" ? entry.text.trim() : "",
        }))
        .filter((entry) => entry.text.length > 0)
        .slice(0, 4)
    : [];

  const terms: CompanionTerm[] = Array.isArray(record.terms)
    ? record.terms
        .filter((entry): entry is { term?: unknown; note?: unknown } => Boolean(entry) && typeof entry === "object")
        .map((entry) => ({
          term: typeof entry.term === "string" ? entry.term.trim().slice(0, 24) : "",
          note: typeof entry.note === "string" ? entry.note.trim() : "",
        }))
        .filter((entry) => entry.term.length > 0 && entry.note.length > 0)
        .slice(0, 3)
    : [];

  if (blocks.length === 0) return null;

  return {
    oneLine: clip(oneLine, 160),
    blocks: blocks.map((block) => ({ label: block.label || "解释", text: clip(block.text, 900) })),
    terms,
    followUps: readStrings(record.followUps, 3, 40),
  };
}