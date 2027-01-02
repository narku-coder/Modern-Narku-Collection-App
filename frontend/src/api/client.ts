export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  query?: string;
  field?: string;
}

export interface PaginatedResponse<T> {
  resource: string;
  items: T[];
  meta: PaginationMeta;
}

export interface ApiErrorPayload {
  error?: string;
  message?: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly payload: ApiErrorPayload | unknown;

  constructor(status: number, payload: unknown, message?: string) {
    const derived =
      message ||
      (typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof (payload as ApiErrorPayload).message === "string"
        ? (payload as ApiErrorPayload).message!
        : `API request failed with status ${status}`);
    super(derived);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "headers"> {
  token?: string | null;
  headers?: Record<string, string>;
}

const rawBase = import.meta.env.VITE_API_BASE_URL ?? "";
const API_BASE = rawBase.replace(/\/+$/, "");

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;

  const res = await fetch(url, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  const contentType = res.headers.get("content-type") || "";
  const text = await res.text();

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}: ${text.slice(0, 200)}`);
  }
  if (!contentType.includes("application/json")) {
    throw new Error(`Expected JSON from ${url}, got ${contentType}: ${text.slice(0, 120)}`);
  }
  return JSON.parse(text) as T;
}

  return payload as T;
}
