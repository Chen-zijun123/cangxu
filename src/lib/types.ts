export type Author = {
  name: string;
  urlToken: string;
  url: string;
  headline: string;
};

export type Membership = {
  folderToken: string;
  folderTitle: string;
  favTime: number | null;
};

export type LibraryItem = {
  id: string;
  contentType: string;
  contentTypeLabel: string;
  url: string;
  title: string;
  summary: string;
  createdAt: number | null;
  author: Author | null;
  likeCount: number | null;
  commentCount: number | null;
  favoriteCount: number | null;
  memberships: Membership[];
};

export type NameFlag = {
  flagged: boolean;
  reason: string;
};

export type LibraryFolder = {
  urlToken: string;
  url: string;
  title: string;
  description: string;
  isPublic: boolean;
  displayName: string;
  duplicateTitle: boolean;
  empty: boolean;
  itemCount: number;
  readError: string | null;
  nameFlag: NameFlag;
};

export type LibrarySnapshot = {
  mode: "fixture" | "live";
  warnings: string[];
  folders: LibraryFolder[];
  items: LibraryItem[];
  recentCollectionCount: number;
  fullItemCount: number;
  membershipCount: number;
  recentOnlyNote: string;
  llmConfigured: boolean;
};

export type ChainStep = {
  itemId: string;
  folderToken: string;
  title: string;
  stage: string;
  note: string;
};

export type TopicRelation = "sequence" | "related" | "parallel" | "ladder";

export type TopicNode = {
  id: string;
  title: string;
  summary: string;
  relation: TopicRelation;
  relationLabel: string;
  folderTokens: string[];
  chain: ChainStep[];
  asideItemIds: string[];
  notes: string[];
};

export type HierarchyResult = {
  source: "fallback" | "llm";
  label: string;
  disclaimer: string;
  topics: TopicNode[];
  emptyFolderTokens: string[];
  flaggedFolderTokens: string[];
  unplacedItemIds: string[];
};
