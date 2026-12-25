import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import type { RunPhaseItem } from "../lib/queries/runs.ts";

register(new URL("./esm-alias-loader.mjs", import.meta.url));

const { humanCounters, phaseWindows, fullPipelinePhases, readablePhase } = (await import(
  "../app/(app)/runs/_components/run-model.ts"
)) as typeof import("../app/(app)/runs/_components/run-model.ts");

const END = new Date("2026-12-08T18:35:51.000Z");
const RUN_START = new Date("2026-12-08T18:21:39.000Z");

function phase(name: string, ordinal: number, seconds: number, errors = 0): RunPhaseItem {
  return {
    id: name,
    name,
    ordinal,
    state: "done",
    startedAt: new Date(END.getTime() - seconds * 1000),
    finishedAt: END,
    counters: {
      [`${name}.seconds`]: seconds,
      [`${name}.errors`]: errors,
      [`${name}.degraded`]: errors > 0 ? 1 : 0,
    },
  };
}

test("relógio das fases segue a ordem do motor, não o carimbo do callback", () => {
  const phases = [
    phase("e0", 0, 71),
    phase("e1", 1, 135),
    phase("e2", 2, 14.2),
    phase("e3", 3, 602, 52),
    phase("e4", 4, 12.42),
  ];
  const windows = phaseWindows(phases, RUN_START, END.getTime());
  const coleta = windows.get("e0");
  const classes = windows.get("e3");
  assert.equal(coleta?.start?.toISOString(), RUN_START.toISOString());
  assert.ok(classes?.start && classes.start.getTime() > (coleta?.end?.getTime() ?? 0));
  assert.equal(classes?.ms, 602000);
});

test("pipeline completo aparece na UI, do e0 ao e5", () => {
  const names = fullPipelinePhases([]).map((phase) => phase.name);
  assert.deepEqual(names, ["e0", "e1", "e2", "e3", "e3e", "e4", "e5"]);
  assert.equal(readablePhase("desconhecida", 4).code, "E3E");
});

test("contador degradado sai em português e o zero some", () => {
  const row = humanCounters(phase("e3", 3, 602, 52));
  assert.deepEqual(
    row.map((item) => item.text),
    ["52 erros", "1 degradado"],
  );
  assert.equal(row[0]?.alert, true);
});
