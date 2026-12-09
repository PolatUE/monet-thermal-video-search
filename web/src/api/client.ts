// Real API client.
import { ApiError, searchParams } from "./types";
import type { Api, Meta, SearchRequest, SearchResponse } from "./types";

function isErrorBody(x: unknown): x is { error: string } {
  return typeof x === "object" && x !== null && typeof (x as { error?: unknown }).error === "string";
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Can't reach the server");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = isErrorBody(body) ? body.error : `HTTP ${res.status}`;
    throw new ApiError(res.status, msg);
  }
  return body as T;
}

export const realApi: Api = {
  search(req: SearchRequest, signal?: AbortSignal) {
    return getJson<SearchResponse>(`/api/search?${searchParams(req).toString()}`, signal);
  },
  meta(signal?: AbortSignal) {
    return getJson<Meta>("/api/meta", signal);
  },
};
