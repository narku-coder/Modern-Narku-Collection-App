import { apiRequest, PaginatedResponse } from "./client";

export type ResourceKey = "books" | "cds" | "board-games" | "video-games";

export interface BookItem {
  book_id?: number;
  id?: number | null;
  title: string;
  author: string;
  year_published?: number | string | null;
  publisher?: string | null;
}

export interface CdItem {
  cd_id?: number;
  id?: number | null;
  title: string;
  artist: string;
  year_released?: number | string | null;
  label?: string | null;
}

export interface BoardGameItem {
  board_game_id?: number;
  id?: number | null;
  title: string;
  company: string;
  year_released?: number | string | null;
  category?: string | null;
}

export interface VideoGameItem {
  game_id?: number;
  id?: number | null;
  title: string;
  developer: string;
  year_released?: number | string | null;
  genre?: string | null;
}

export type ResourceItemMap = {
  books: BookItem;
  cds: CdItem;
  "board-games": BoardGameItem;
  "video-games": VideoGameItem;
};

export type CreateBookInput = {
  title: string;
  author: string;
  year_published?: number | null;
  publisher?: string | null;
};

export type CreateCdInput = {
  title: string;
  artist: string;
  year_released?: number | null;
  label?: string | null;
};

export type CreateBoardGameInput = {
  title: string;
  company: string;
  year_released?: number | null;
  category?: string | null;
};

export type CreateVideoGameInput = {
  title: string;
  developer: string;
  year_released?: number | null;
  genre?: string | null;
};

export type CreateResourceInputMap = {
  books: CreateBookInput;
  cds: CreateCdInput;
  "board-games": CreateBoardGameInput;
  "video-games": CreateVideoGameInput;
};

export interface ListItemsParams {
  q?: string;
  field?: string;
  page?: number;
  perPage?: number;
}

export function listItems<K extends ResourceKey>(
  resource: K,
  params: ListItemsParams = {}
): Promise<PaginatedResponse<ResourceItemMap[K]>> {
  const sp = new URLSearchParams();
  if (params.q && params.q.trim()) sp.set("q", params.q.trim());
  if (params.field && params.field.trim()) sp.set("field", params.field.trim());
  if (params.page !== undefined) sp.set("page", String(params.page));
  if (params.perPage !== undefined) sp.set("per_page", String(params.perPage));

  const query = sp.toString();
  return apiRequest<PaginatedResponse<ResourceItemMap[K]>>(
    `/api/v1/${resource}${query ? `?${query}` : ""}`
  );
}

export function createItem<K extends ResourceKey>(
  resource: K,
  payload: CreateResourceInputMap[K],
  token: string
): Promise<ResourceItemMap[K]> {
  return apiRequest<ResourceItemMap[K]>(`/api/v1/${resource}`, {
    method: "POST",
    body: JSON.stringify(payload),
    token,
  });
}
