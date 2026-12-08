import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

/** Um passo do motor: a ferramenta que está a correr e desde quando. */
export interface LiveStep {
  step: string;
  detail?: string;
  at?: string;
}

export interface LivePhase {
  name: string;
  state: "running" | "done" | "error";
  startedAt: Date | null;
  finishedAt: Date | null;
  seconds: number;
  /** Ferramenta a correr agora (a última que o motor registou). */
  step: string | null;
  steps: LiveStep[];
}

const ORDER = ["e0", "e1", "e2", "e3", "e4", "e5"];

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function evidenceRoot(): string {
  return process.env.PROFANUS_EVIDENCE_DIR ?? "/var/lib/profanus/evidence";
}

/**
 * Lê o progresso ao vivo de um run direto do disco do motor.
 *
 * O motor escreve `<evidência>/<run>/progress/<etapa>.live.json` enquanto varre; sem
 * isso a página do run ficava parada (0 fases, 0 eventos) até o motor terminar. Um
 * ficheiro ilegível a meio da escrita é ignorado — o passo seguinte traz a versão boa.
 */
export async function readLivePhases(runId: string): Promise<LivePhase[]> {
  const base = join(evidenceRoot(), runId, "progress");
  let names: string[];
  try {
    names = await readdir(base);
  } catch {
    return [];
  }

  const out: LivePhase[] = [];
  for (const name of names) {
    if (!name.endsWith(".live.json")) continue;
    try {
      const raw = JSON.parse(await readFile(join(base, name), "utf8")) as {
        stage?: unknown;
        state?: unknown;
        started_at?: unknown;
        finished_at?: unknown;
        updated_at?: unknown;
        seconds?: unknown;
        steps?: unknown;
      };
      const steps = Array.isArray(raw.steps) ? (raw.steps as LiveStep[]) : [];
      const state = raw.state === "error" ? "error" : raw.state === "done" ? "done" : "running";
      const startedAt = parseDate(raw.started_at);
      const rawSeconds = Number(raw.seconds ?? 0);
      const seconds = Number.isFinite(rawSeconds) && rawSeconds > 0 ? rawSeconds : 0;
      const finishedAt =
        state === "done" || state === "error"
          ? (parseDate(raw.finished_at) ??
            parseDate(raw.updated_at) ??
            (startedAt && seconds > 0
              ? new Date(startedAt.getTime() + Math.round(seconds * 1000))
              : null))
          : null;
      out.push({
        name: String(raw.stage ?? name.replace(".live.json", "")),
        state,
        startedAt,
        finishedAt,
        seconds,
        step: steps.length > 0 ? String(steps[steps.length - 1]?.step ?? "") || null : null,
        steps,
      });
    } catch {
      // ficheiro a meio da escrita ou de um run antigo com outro formato: ignora
    }
  }

  return out.sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name));
}
