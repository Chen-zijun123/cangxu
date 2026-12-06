import type { GraphBoard } from "@/lib/board-store";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

const HUB_X = 64;
const STEP_X = 116;
const LANE_TOP = 70;
const LANE_SPAN = 390;

export function seedGraph(hierarchy: HierarchyResult | null, library: LibrarySnapshot): GraphBoard {
  const topics = hierarchy?.topics ?? [];
  const nodes: GraphBoard["nodes"] = [];
  const edges: GraphBoard["edges"] = [];
  const items = new Map(library.items.map((item) => [item.id, item]));
  const folders = new Map(library.folders.map((folder) => [folder.urlToken, folder]));
  const rowGap = topics.length > 1 ? Math.min(112, LANE_SPAN / (topics.length - 1)) : 0;

  topics.forEach((topic, row) => {
    const y = topics.length > 1 ? LANE_TOP + row * rowGap : (LANE_TOP + LANE_SPAN) / 2;
    const hubId = `seed-hub-${topic.id}`;
    nodes.push({ id: hubId, x: HUB_X, y, title: topic.title, note: topic.summary, label: topic.title, kind: "blank", ref: "", url: "" });

    const steps = topic.chain.length
      ? topic.chain.map((step) => ({ title: step.title, itemId: step.itemId, folderToken: step.folderToken, stage: step.stage }))
      : topic.folderTokens.flatMap((token) => {
          const folder = folders.get(token);
          return folder
            ? [{ title: folder.displayName, itemId: "", folderToken: folder.urlToken, stage: "" }]
            : [];
        });

    let previous = hubId;
    steps.forEach((step, index) => {
      const item = step.itemId ? items.get(step.itemId) : undefined;
      const folder = !item && step.folderToken ? folders.get(step.folderToken) : undefined;
      const id = `seed-${topic.id}-${index}`;
      nodes.push({
        id,
        x: HUB_X + (index + 1) * STEP_X,
        y,
        title: item?.title ?? step.title,
        note: item?.title ?? (folder?.empty ? "空收藏夹" : folder?.displayName) ?? step.title,
        label: step.stage || folder?.displayName,
        kind: item ? "item" : "blank",
        ref: item?.id ?? "",
        url: item?.url ?? folder?.url ?? "",
      });
      edges.push({ id: `seed-edge-${topic.id}-${index}`, from: previous, to: id, note: step.stage, style: "solid" });
      previous = id;
    });

    topic.asideItemIds.forEach((itemId, index) => {
      const item = items.get(itemId);
      if (!item) return;
      const id = `seed-${topic.id}-aside-${index}`;
      nodes.push({ id, x: HUB_X, y: y + 58 + index * 44, title: item.title, note: "旁支", kind: "item", ref: item.id, url: item.url });
      edges.push({ id: `seed-edge-${topic.id}-aside-${index}`, from: hubId, to: id, note: "旁支", style: "dashed" });
    });
  });

  return { nodes, edges };
}
