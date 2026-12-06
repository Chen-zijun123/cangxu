export type Paging = {
  IsEnd?: boolean;
  NextOffset?: number;
  Totals?: number;
};

export type FavlistItem = {
  UrlToken: number | string;
  Url?: string;
  Title?: string;
  Description?: string;
  IsPublic?: boolean;
};

export type FavlistRef = {
  UrlToken?: number | string;
  Title?: string;
  Url?: string;
};

export type AuthorRaw = {
  Name?: string;
  UrlToken?: string;
  Url?: string;
  Gender?: number;
  Headline?: string;
};

export type CollectionContentItem = {
  ContentType?: string;
  Url?: string;
  CreatedAt?: number | string;
  FavTime?: number | string;
  LikeCount?: number;
  CommentCount?: number;
  FavoriteCount?: number;
  Title?: string;
  Summary?: string;
  Favlists?: FavlistRef[];
  Author?: AuthorRaw;
};

export type Page<T> = {
  items: T[];
  paging?: Paging | null;
};
