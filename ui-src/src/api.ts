import type { Brief, Config, DemoRound, FoolResult, QuietItem, ReplayFile, ReplayRun, StateDoc } from "./types";

// The page talks only to the app's own Writer, through the gateway. It never calls a registry or GitHub.
export const API_BASE = "/apps/sexton-vigil/api";

export interface Transport {
  raw(path: string, init?: RequestInit): Promise<Response>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly errors: readonly string[];
  constructor(message: string, status: number, errors: readonly string[] = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

async function readError(err: unknown): Promise<ApiError> {
  const e = err as { status?: number; body?: string; message?: string };
  let errors: string[] = [];
  let message = "The Writer could not answer.";
  if (typeof e?.body === "string") {
    try {
      const parsed = JSON.parse(e.body);
      if (Array.isArray(parsed.errors)) errors = parsed.errors.map(String);
      if (typeof parsed.error === "string") message = parsed.error;
    } catch {
      // Not JSON. Keep the plain message.
    }
  }
  return new ApiError(errors[0] ?? message, typeof e?.status === "number" ? e.status : 0, errors);
}

export function createApi(transport: Transport) {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await transport.raw(`${API_BASE}${path}`, init);
    } catch (err) {
      throw await readError(err);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw await readError({ status: res.status, body });
    }
    return (await res.json()) as T;
  }
  const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return {
    state: () => call<StateDoc>("/state"),
    saveConfig: (update: Partial<Config>) => call<Config>("/config", json("PUT", update)),
    requestRounds: () => call<{ demo?: boolean; requested: boolean; started?: boolean; reason?: string | null; round?: DemoRound }>("/rounds/request", json("POST", {})),
    replay: (slug: string) => call<ReplayFile>(`/replay/${encodeURIComponent(slug)}`),
    keepQuiet: (changeId: string, reason: string, expiresAt: string) => call<QuietItem>("/waiver", json("POST", { changeId, reason, expiresAt })),
    stopQuiet: (id: string) => call<{ removed: string }>(`/waiver/${encodeURIComponent(id)}`, { method: "DELETE" }),
    fool: () => call<FoolResult>("/fool", json("POST", {})),
    runReplay: (slug: string) => call<ReplayRun>(`/replay/${encodeURIComponent(slug)}/run`, json("POST", {})),
    replayRun: (slug: string, runId: string) => call<ReplayRun>(`/replay/${encodeURIComponent(slug)}/run/${encodeURIComponent(runId)}`),
    askJudgeForReplay: (slug: string, runId: string) => call<{ requested: boolean; started: boolean; reason: string | null }>(`/replay/${encodeURIComponent(slug)}/run/${encodeURIComponent(runId)}/judge`, json("POST", {})),
    roundBrief: (roundId: string) => call<{ brief: Brief }>(`/round/${encodeURIComponent(roundId)}/brief`),
  };
}

export type Api = ReturnType<typeof createApi>;
