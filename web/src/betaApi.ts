import { getAuth, getEstimateOrigin } from "./api";

const enginePaths: Record<string, string> = {
  meta: "/api/v1/engine/meta", counties: "/api/v1/engine/counties",
  search: "/api/v1/engine/search", coverage: "/api/v1/engine/coverage",
  estimate: "/api/v1/estimate", "issue-report": "/api/v1/reports",
};
const engineOrigin = import.meta.env.VITE_ENGINE_API === "true"
  ? (import.meta.env.VITE_API_URL || "").replace(/\/$/, "") : "";

export class BetaApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export async function betaApi<T>(path: string, body?: unknown, token?: string): Promise<T> {
  const credential = token ?? (await getAuth()?.auth.getSession())?.data.session?.access_token;
  const headers: Record<string, string> = {};
  if (credential) headers.Authorization = `Bearer ${credential}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const publicOrigin = path === "estimate" ? getEstimateOrigin() : "";
  const url = publicOrigin
    ? publicOrigin + enginePaths.estimate
    : engineOrigin && enginePaths[path] ? engineOrigin + enginePaths[path] : `/beta-api/${path}`;
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new BetaApiError(data.detail || "Davapprove is temporarily unavailable.", response.status, data.code);
  return data;
}
