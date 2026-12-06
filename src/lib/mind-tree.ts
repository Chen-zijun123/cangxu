import type { HierarchyResult, LibraryItem, LibrarySnapshot } from "@/lib/types";

export type MindNode = {
  id: string;
  label: string;
  url: string;
  summary: string;
  children: MindNode[];
};

function itemsIn(library: LibrarySnapshot, token: string): LibraryItem[] {
  return library.items.filter((item) => item.memberships.some((membership) => membership.folderToken === token));
}

function itemNode(item: LibraryItem): MindNode {
  return { id: item.id, label: item.title, url: item.url, summary: item.summary, children: [] };
}

/** Same tree the hierarchy mind map draws: topics, then folders or ladder steps, then items. */
export function buildMindTree(library: LibrarySnapshot, hierarchy: HierarchyResult): MindNode {
  const folderName = (token: string) => library.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;
  const topics: MindNode[] = hierarchy.topics.map((topic) => {
    if (topic.relation === "ladder") {
      const children = topic.chain
        .map((step) => library.items.find((item) => item.id === step.itemId))
        .filter((item): item is LibraryItem => Boolean(item))
        .map(itemNode);
      const aside = topic.asideItemIds
        .map((id) => library.items.find((item) => item.id === id))
        .filter((item): item is LibraryItem => Boolean(item))
        .map(itemNode);
      return { id: topic.id, label: topic.title, url: "", summary: topic.summary, children: [...children, ...aside] };
    }
    return {
      id: topic.id,
      label: topic.title,
      url: "",
      summary: topic.summary,
      children: topic.folderTokens.map((token) => {
        const folder = library.folders.find((entry) => entry.urlToken === token);
        return {
          id: `folder-${token}`,
          label: folderName(token),
          url: folder?.url ?? "",
          summary: folder?.description ?? "",
          children: itemsIn(library, token).map(itemNode),
        };
      }),
    };
  });
  if (hierarchy.flaggedFolderTokens.length > 0) {
    topics.push({
      id: "flagged",
      label: "未归类",
      url: "",
      summary: "",
      children: hierarchy.flaggedFolderTokens.map((token) => {
        const folder = library.folders.find((entry) => entry.urlToken === token);
        return {
          id: `folder-${token}`,
          label: folderName(token),
          url: folder?.url ?? "",
          summary: folder?.description ?? "",
          children: itemsIn(library, token).map(itemNode),
        };
      }),
    });
  }
  return { id: "root", label: "藏序", url: "", summary: "", children: topics };
}

export function branchHit(node: MindNode, needle: string): boolean {
  if (!needle) return true;
  const self = node.label.toLowerCase().includes(needle) || node.summary.toLowerCase().includes(needle);
  if (self) return true;
  return node.children.some((child) => branchHit(child, needle));
}
