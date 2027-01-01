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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const response = await fetch(url, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => ({}))
    : await response.text().catch(() => "");

  if (!response.ok) {
    throw new ApiError(response.status, payload);
  }

  return payload as T;
}
