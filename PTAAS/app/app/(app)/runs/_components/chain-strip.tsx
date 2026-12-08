import { StatusGlyph, type StatusKind } from "@/components/ui/status-mark";
import type { RunState } from "@/lib/queries/shared";

export interface ChainStep {
  id: string;
  label: string;
  state: RunState;
  stateLabel: string;
  duration: string | null;
}

const KIND: Record<RunState, StatusKind> = {
  pending: "queued",
  running: "running",
  done: "done",
  error: "error",
};

function Marker({ state, stalled }: { state: RunState; stalled: boolean }) {
  return <StatusGlyph kind={state === "running" && stalled ? "stalled" : KIND[state]} className="size-4" />;
}

/**
 * Cadeia da varredura como trilho: colunas de largura igual, glifo sobre a linha,
 * nome e duração centrados por baixo. Uma linha só; abaixo de 7×7.5rem rola na horizontal.
 * O trilho entre dois passos acende em brasa quando o passo da esquerda terminou.
 */
export function ChainStrip({ steps, stalled = false }: { steps: ChainStep[]; stalled?: boolean }) {
  return (
    <section aria-labelledby="chain-title" className="frame p-4">
      <h2 id="chain-title" className="mb-3 text-body font-medium text-alabaster-300">
        Cadeia da varredura
      </h2>
      <ol className="grid auto-cols-[minmax(7.5rem,1fr)] grid-flow-col overflow-x-auto pb-1">
        {steps.map((step, index) => {
          const previous = index > 0 ? steps[index - 1] : undefined;
          const isLast = index === steps.length - 1;
          return (
            <li
              key={step.id}
              aria-current={step.state === "running" ? "step" : undefined}
              className="relative flex min-w-0 flex-col items-center px-2 text-center"
            >
              {previous ? (
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-[calc(50%+14px)] top-2 h-px ${
                    previous.state === "done"
                      ? step.state === "running"
                        ? "bg-state-running/55"
                        : "bg-state-verified/45"
                      : "bg-void-700"
                  }`}
                />
              ) : null}
              {isLast ? null : (
                <span
                  aria-hidden="true"
                  className={`absolute left-[calc(50%+14px)] right-0 top-2 h-px ${
                    step.state === "done" ? "bg-state-verified/45" : "bg-void-700"
                  }`}
                />
              )}
              <Marker state={step.state} stalled={stalled} />
              <span className="sr-only">{step.stateLabel}: </span>
              <span
                title={step.label}
                className={`mt-2 block w-full truncate text-body font-medium ${
                  step.state === "running"
                    ? "text-alabaster-100"
                    : step.state === "pending"
                      ? "text-alabaster-400"
                      : "text-alabaster-100"
                }`}
              >
                {step.label}
              </span>
              <span
                className={`block w-full font-mono text-micro tabular-nums ${
                  step.state === "running"
                    ? stalled
                      ? "text-state-error"
                      : "text-state-running"
                    : step.state === "error"
                      ? "text-state-error"
                      : step.state === "done"
                        ? "text-alabaster-300"
                        : "text-alabaster-400/70"
                }`}
              >
                {step.duration && step.duration !== "—" ? step.duration : step.stateLabel}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
