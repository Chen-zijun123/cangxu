import type { ChainStep, HierarchyResult, LibraryItem, LibrarySnapshot, TopicNode } from "@/lib/types";

export const HIERARCHY_DISCLAIMER =
  "这些主题彼此并列。这里没有、也不会生成一条覆盖全部收藏的「从小学到大学」总树。空收藏夹不进入逻辑链。收藏时间在「时间线」里单独看。";

const STUDY_STEPS: { token: string; stage: string; note: string }[] = [
  {
    token: "983761351",
    stage: "专四应试",
    note: "夹名是「专四」。按学业上的递进放在一般写作前面，不是按收藏时间。",
  },
  {
    token: "944722813",
    stage: "一般写作",
    note: "这是有 3 条内容的「写作」。另一个同名夹 979538075 是空的，不放进这条递进。",
  },
  {
    token: "969035820",
    stage: "语言学理论",
    note: "夹名是「语言学」。到这里是语言这一路的理论，不再往写作上接。",
  },
];

const PHILOSOPHY_LADDER: { part: string; stage: string; note: string }[] = [
  {
    part: "西方哲学的50个命题",
    stage: "通识地图",
    note: "先有一张命题地图。这一步是阅读顺序，不是收藏时间。",
  },
  {
    part: "罗素｜哲学的价值",
    stage: "通识地图",
    note: "仍在通识里，问哲学值不值得读。它的收藏时间晚于后面的康德条目。",
  },
  {
    part: "可以直接读康德吗",
    stage: "过渡",
    note: "看完哲学史之后，要不要直接读康德。这是过渡，不是收藏先后。",
  },
  {
    part: "通俗版解读哲学巅峰巨著",
    stage: "过渡",
    note: "用通俗解读接上《纯粹理性批判》，还不是概念拆解。",
  },
  {
    part: "先天、先验、绝对",
    stage: "概念深挖",
    note: "把先验、超验和旁边的概念分开。",
  },
  {
    part: "什么是“先验”",
    stage: "概念深挖",
    note: "对着《纯粹理性批判》区分先验和超验。",
  },
];

function folderTitle(snapshot: LibrarySnapshot, token: string): string {
  return snapshot.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;
}

function findItem(snapshot: LibrarySnapshot, part: string): LibraryItem | undefined {
  return snapshot.items.find((item) => item.title.includes(part));
}

function itemStep(item: LibraryItem, stage: string, note: string): ChainStep {
  return { itemId: item.id, folderToken: "", title: item.title, stage, note };
}

export function buildHierarchy(snapshot: LibrarySnapshot): HierarchyResult {
  const study: TopicNode = {
    id: "study",
    title: "学业与语言",
    summary: "这一组最像递进：专四应试，然后一般写作，再到语言学理论。空的写作夹不占一步。",
    relation: "sequence",
    relationLabel: "递进",
    folderTokens: STUDY_STEPS.map((step) => step.token),
    chain: STUDY_STEPS.map((step) => ({
      itemId: "",
      folderToken: step.token,
      title: folderTitle(snapshot, step.token),
      stage: step.stage,
      note: step.note,
    })),
    asideItemIds: [],
    notes: [
      "私密夹「我的收藏」里有胡壮麟《语言学教程》学习笔记。主题上靠近语言学，但人放在了默认夹，所以不并进这条递进，也不接到写作链。",
    ],
  };

  const exam: TopicNode = {
    id: "exam",
    title: "升学规划",
    summary: "转专业和考研相邻，有重叠的条目。这不是已经证明的「先转专业再考研」。",
    relation: "related",
    relationLabel: "相邻，不是先后",
    folderTokens: ["949008939", "937597795"],
    chain: [],
    asideItemIds: [],
    notes: [],
  };

  const ladder: ChainStep[] = [];
  for (const step of PHILOSOPHY_LADDER) {
    const item = findItem(snapshot, step.part);
    if (item) ladder.push(itemStep(item, step.stage, step.note));
  }
  const aside = snapshot.items.filter(
    (item) =>
      item.memberships.some((membership) => membership.folderToken === "932168484") &&
      item.title.includes("境界上显得很深邃"),
  );
  const philosophy: TopicNode = {
    id: "philosophy",
    title: "哲学",
    summary: "只在这个夹里面排阅读阶梯：通识地图，过渡到能不能读康德，再深挖先验和超验。旁支不硬塞。",
    relation: "ladder",
    relationLabel: "夹内阅读阶梯",
    folderTokens: ["932168484"],
    chain: ladder,
    asideItemIds: aside.map((item) => item.id),
    notes: ["这张阶梯不使用 FavTime。收藏时间在时间线里。"],
  };

  const life: TopicNode = {
    id: "life",
    title: "生活技能",
    summary: "兼职收入、生活实用、吉他并列。医疗是空夹，只标出来，不当成有内容的一步。",
    relation: "parallel",
    relationLabel: "并列",
    folderTokens: ["937597951", "933288916", "938519924", "930025158"],
    chain: [],
    asideItemIds: [],
    notes: [],
  };

  return {
    source: "fallback",
    label: "未调用模型",
    disclaimer: HIERARCHY_DISCLAIMER,
    topics: [study, exam, philosophy, life],
    emptyFolderTokens: snapshot.folders.filter((folder) => folder.empty).map((folder) => folder.urlToken),
    flaggedFolderTokens: snapshot.folders.filter((folder) => folder.nameFlag.flagged).map((folder) => folder.urlToken),
    unplacedItemIds: [],
  };
}

const CURRICULUM = /小学到大学|从小学|学段/;

export function acceptLlmTopics(snapshot: LibrarySnapshot, payload: unknown): HierarchyResult | null {
  if (!payload || typeof payload !== "object") return null;
  const topicsRaw = (payload as { topics?: unknown }).topics;
  if (!Array.isArray(topicsRaw) || topicsRaw.length === 0) return null;

  const known = new Map(snapshot.items.map((item) => [item.id, item]));
  const topics: TopicNode[] = [];
  const used = new Set<string>();

  for (const entry of topicsRaw) {
    if (!entry || typeof entry !== "object") return null;
    const title = typeof (entry as { title?: unknown }).title === "string" ? (entry as { title: string }).title.trim() : "";
    const summary =
      typeof (entry as { summary?: unknown }).summary === "string" ? (entry as { summary: string }).summary.trim() : "";
    if (!title || CURRICULUM.test(`${title}${summary}`)) return null;
    const chainRaw = (entry as { chain?: unknown }).chain;
    if (!Array.isArray(chainRaw)) return null;
    const chain: ChainStep[] = [];
    for (const step of chainRaw) {
      if (!step || typeof step !== "object") return null;
      const itemId = typeof (step as { itemId?: unknown }).itemId === "string" ? (step as { itemId: string }).itemId : "";
      const item = known.get(itemId);
      if (!item || used.has(itemId)) continue;
      const stage = typeof (step as { stage?: unknown }).stage === "string" ? (step as { stage: string }).stage.trim() : "";
      const note = typeof (step as { note?: unknown }).note === "string" ? (step as { note: string }).note.trim() : "";
      if (!stage) continue;
      used.add(itemId);
      chain.push({ itemId, folderToken: "", title: item.title, stage, note: note || "模型给出的这一步。" });
    }
    const asideRaw = (entry as { asideItemIds?: unknown }).asideItemIds;
    const asideItemIds: string[] = [];
    if (Array.isArray(asideRaw)) {
      for (const id of asideRaw) {
        if (typeof id !== "string" || !known.has(id) || used.has(id)) continue;
        used.add(id);
        asideItemIds.push(id);
      }
    }
    if (chain.length === 0 && asideItemIds.length === 0) continue;
    const related = [...chain.map((step) => step.itemId), ...asideItemIds]
      .map((id) => known.get(id))
      .filter((item): item is LibraryItem => Boolean(item));
    topics.push({
      id: `llm-${topics.length + 1}`,
      title,
      summary: summary || "模型按条目内容归成的一组，仍与其他主题并列。",
      relation: "ladder",
      relationLabel: "模型整理",
      folderTokens: [
        ...new Set(related.flatMap((item) => item.memberships.map((membership) => membership.folderToken))),
      ],
      chain,
      asideItemIds,
      notes: [],
    });
  }

  if (topics.length === 0) return null;
  return {
    source: "llm",
    label: "已调用模型",
    disclaimer: HIERARCHY_DISCLAIMER,
    topics,
    emptyFolderTokens: snapshot.folders.filter((folder) => folder.empty).map((folder) => folder.urlToken),
    flaggedFolderTokens: snapshot.folders.filter((folder) => folder.nameFlag.flagged).map((folder) => folder.urlToken),
    unplacedItemIds: snapshot.items.filter((item) => !used.has(item.id)).map((item) => item.id),
  };
}
