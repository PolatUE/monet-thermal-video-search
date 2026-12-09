// The only place that decides between real and mock data; components never know.
import { mockApi } from "./mock";
import { realApi } from "./client";
import type { Api } from "./types";

export const api: Api = import.meta.env.VITE_DATA === "mock" ? mockApi : realApi;

export * from "./types";
