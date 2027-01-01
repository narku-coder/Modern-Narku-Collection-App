import { apiRequest } from "./client";
import { BoardGameItem, BookItem, CdItem, VideoGameItem } from "./items";

export type SearchScope = "all" | "books" | "cds" | "board_games" | "video_games";

export interface GlobalSearchResults {
  books: BookItem[];
  cds: CdItem[];
  board_games: BoardGameItem[];
  video_games: VideoGameItem[];
}

export interface GlobalSearchResponse {
  query: string;
  scope: SearchScope;
  results: GlobalSearchResults;
}

export function searchCollection(
  q: string,
  scope: SearchScope = "all"
): Promise<GlobalSearchResponse> {
  const sp = new URLSearchParams({
    q: q.trim(),
    scope,
  });
  return apiRequest<GlobalSearchResponse>(`/api/v1/search?${sp.toString()}`);
}
