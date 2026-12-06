import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { acceptLlmTopics, buildHierarchy } from "@/lib/hierarchy";
import { seedGraph } from "@/lib/graph-seed";
import { buildSnapshot } from "@/lib/library";
import { formatShanghai, parseShanghaiLocal, parseZhihuTime } from "@/lib/time";
import { fixtureFolderTitles, readFixtureCollections, readFixtureContents, readFixtureFavlists } from "@/lib/zhihu/fixtures";
import { collectFavlistContents, collectFavlists } from "@/lib/zhihu/paging";
import type { CollectionContentItem, FavlistItem } from "@/lib/zhihu/types";

async function sampleLibrary() {
  const folders = await collectFavlists(async () => readFixtureFavlists());
  const contentsByToken = new Map<string, { items: CollectionContentItem[]; readError: string | null }>();
  for (const folder of folders.items) {
    const token = String(folder.UrlToken);
    const page = await collectFavlistContents(async (args) => readFixtureContents(token, args.offset, args.limit));
    contentsByToken.set(token, { items: page.items, readError: page.incomplete ? "内容没有读完。" : null });
  }
  return buildSnapshot({
    mode: "fixture",
    warnings: folders.warnings,
    folders: folders.items,
    contentsByToken,
    recentItems: readFixtureCollections().items,
    llmConfigured: false,
  });
}

describe("时间", () => {
  it("按上海时间显示并带 UTC+8", () => {
    assert.equal(formatShanghai(parseShanghaiLocal("2025-06-11 17:17:54")), "2025-06-11 17:17（UTC+8）");
    assert.equal(formatShanghai(1725156900), "2024-09-01 10:15（UTC+8）");
    assert.equal(formatShanghai(null), "时间未知");
    assert.equal(parseZhihuTime(1725156900000), 1725156900);
    assert.equal(parseZhihuTime("2024-09-01T02:15:00.000Z"), 1725156900);
  });
});

describe("收藏夹边界", () => {
  it("使用脱敏验证数据里的 14 个夹", async () => {
    const text = readFileSync("fixtures/folder_titles.txt", "utf8");
    assert.match(text, /token=979538075/);
    assert.match(text, /token=944722813/);
    assert.match(text, /token=955816413/);
    assert.equal(readFixtureFavlists().paging, null);
    assert.equal(fixtureFolderTitles().length, 14);

    const snapshot = await sampleLibrary();
    assert.equal(snapshot.folders.length, 14);
    const emptyWriting = snapshot.folders.find((folder) => folder.urlToken === "979538075");
    const writing = snapshot.folders.find((folder) => folder.urlToken === "944722813");
    assert.equal(emptyWriting?.title, "写作");
    assert.equal(emptyWriting?.empty, true);
    assert.equal(emptyWriting?.itemCount, 0);
    assert.equal(writing?.title, "写作");
    assert.equal(writing?.itemCount, 3);
    assert.notEqual(emptyWriting?.displayName, writing?.displayName);

    const mine = snapshot.folders.find((folder) => folder.title === "我的收藏");
    assert.equal(mine?.isPublic, false);
    assert.equal(mine?.itemCount, 36);
    assert.equal(mine?.nameFlag.flagged, true);
    assert.equal(snapshot.folders.find((folder) => folder.title === "我的收藏夹")?.nameFlag.flagged, true);
    const pile = snapshot.folders.find((folder) => folder.title === "积累");
    assert.equal(pile?.nameFlag.flagged, true);
    assert.match(pile?.nameFlag.reason ?? "", /黄帝内经/);
    assert.equal(snapshot.folders.find((folder) => folder.urlToken === "930025158")?.empty, true);

    assert.equal(snapshot.fullItemCount, 67);
    assert.equal(snapshot.membershipCount, 78);
    assert.equal(snapshot.recentCollectionCount, 0);
    assert.match(snapshot.warnings.join("\n"), /没有请求知乎/);
    assert.match(snapshot.warnings.join("\n"), /Totals/);
  });
});

describe("主题与时间线分开", () => {
  it("按说明里的兜底结构分组，并且不跟收藏时间混在一起", async () => {
    const snapshot = await sampleLibrary();
    const hierarchy = buildHierarchy(snapshot);
    assert.equal(hierarchy.label, "未调用模型");
    assert.match(hierarchy.disclaimer, /从小学到大学/);
    assert.equal(
      hierarchy.topics.some((topic) => /小学|是什么 → 为什么/.test(topic.title + topic.summary)),
      false,
    );

    const study = hierarchy.topics.find((topic) => topic.id === "study");
    assert.deepEqual(
      study?.chain.map((step) => step.stage),
      ["专四应试", "一般写作", "语言学理论"],
    );
    assert.deepEqual(
      study?.chain.map((step) => step.folderToken),
      ["983761351", "944722813", "969035820"],
    );
    assert.equal(study?.chain.some((step) => step.folderToken === "979538075"), false);
    assert.match(study?.notes.join("\n") ?? "", /胡壮麟/);
    assert.equal(study?.chain.some((step) => step.title.includes("胡壮麟")), false);

    const exam = hierarchy.topics.find((topic) => topic.id === "exam");
    assert.equal(exam?.relation, "related");
    assert.equal(exam?.chain.length, 0);
    assert.deepEqual(exam?.folderTokens, ["949008939", "937597795"]);

    const philosophy = hierarchy.topics.find((topic) => topic.id === "philosophy");
    const stages = philosophy?.chain.map((step) => step.stage) ?? [];
    const mapAt = stages.indexOf("通识地图");
    const bridgeAt = stages.indexOf("过渡");
    const deepAt = stages.indexOf("概念深挖");
    assert.ok(mapAt >= 0 && mapAt < bridgeAt && bridgeAt < deepAt);
    const russell = snapshot.items.find((item) => item.title.includes("罗素｜哲学的价值"));
    const prior = snapshot.items.find((item) => item.title.includes("什么是“先验”"));
    const russellFav = Math.min(...(russell?.memberships.map((membership) => membership.favTime ?? 0) ?? [0]));
    const priorFav = Math.min(...(prior?.memberships.map((membership) => membership.favTime ?? 0) ?? [0]));
    assert.ok(russellFav > priorFav);
    assert.ok((philosophy?.chain.findIndex((step) => step.title.includes("罗素")) ?? -1) < (philosophy?.chain.findIndex((step) => step.title.includes("先验")) ?? -1));
    assert.ok(philosophy?.asideItemIds.some((id) => snapshot.items.find((item) => item.id === id)?.title.includes("很幼稚")));

    const life = hierarchy.topics.find((topic) => topic.id === "life");
    assert.equal(life?.relation, "parallel");
    assert.ok(life?.folderTokens.includes("930025158"));
    assert.equal(
      hierarchy.topics.some((topic) => topic.chain.some((step) => step.title.includes("南北开战") || step.title.includes("黄帝内经"))),
      false,
    );
    for (const token of ["745796383", "468050290", "955816413"]) {
      assert.ok(hierarchy.flaggedFolderTokens.includes(token));
    }
    assert.ok(hierarchy.emptyFolderTokens.includes("979538075"));
    assert.ok(hierarchy.emptyFolderTokens.includes("930025158"));

    const rejected = acceptLlmTopics(snapshot, {
      topics: [
        {
          title: "从小学到大学",
          summary: "一条总树",
          chain: [{ itemId: snapshot.items[0]?.id, stage: "全部" }],
        },
      ],
    });
    assert.equal(rejected, null);
  });
});

describe("知识图谱", () => {
  it("知识图谱进来就有图，主题、条目和收藏夹都连在链上", async () => {
    const snapshot = await sampleLibrary();
    const board = seedGraph(buildHierarchy(snapshot), snapshot);
    assert.equal(board.nodes.length, 20);
    assert.equal(board.edges.length, 16);
    const ids = new Set(board.nodes.map((node) => node.id));
    for (const edge of board.edges) {
      assert.ok(ids.has(edge.from) && ids.has(edge.to));
    }
    assert.ok(board.nodes.every((node) => node.x >= 48 && node.x <= 760 && node.y >= 48 && node.y <= 460));
    assert.equal(board.nodes.find((node) => node.id === "seed-hub-philosophy")?.title, "哲学");
    const head = board.nodes.find((node) => node.id === "seed-philosophy-0");
    assert.equal(head?.kind, "item");
    assert.ok(snapshot.items.some((item) => item.id === head?.ref));
  });
});

describe("分页", () => {
  it("收藏夹列表在 Offset 被忽略时停止", async () => {
    const page: FavlistItem[] = [
      { UrlToken: 1, Title: "甲" },
      { UrlToken: 2, Title: "乙" },
    ];
    const result = await collectFavlists(async ({ offset }) => {
      if (offset == null) return { items: page, paging: { IsEnd: false, NextOffset: 2 } };
      return { items: page, paging: { IsEnd: false, NextOffset: 4 } };
    });
    assert.equal(result.items.length, 2);
    assert.match(result.warnings.join("\n"), /忽略/);
  });

  it("收藏夹内容跟着 NextOffset 翻页，缺 NextOffset 就停", async () => {
    const all = [1, 2, 3, 4, 5].map((n) => ({ Url: `https://example.com/${n}`, Title: String(n) }));
    let calls = 0;
    const paged = await collectFavlistContents(async ({ offset }) => {
      calls += 1;
      const items = all.slice(offset, offset + 2);
      const next = offset + items.length;
      const isEnd = next >= all.length;
      return {
        items,
        paging: isEnd ? { IsEnd: true, Totals: all.length } : { IsEnd: false, NextOffset: next, Totals: all.length },
      };
    });
    assert.equal(paged.items.length, 5);
    assert.equal(calls, 3);
    assert.equal(paged.incomplete, false);

    let incompleteCalls = 0;
    const stopped = await collectFavlistContents(async () => {
      incompleteCalls += 1;
      return { items: [{ Url: "https://example.com/a", Title: "甲" }], paging: { IsEnd: false } };
    });
    assert.equal(incompleteCalls, 1);
    assert.equal(stopped.incomplete, true);
    assert.match(stopped.warnings.join("\n"), /NextOffset/);
  });
});
