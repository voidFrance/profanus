import { Icon } from "@/components/ui/icon";
import type { RunState } from "@/lib/queries/shared";

export interface ChainStep {
  id: string;
  label: string;
  state: RunState;
  stateLabel: string;
  duration: string | null;
}

function Marker({ state }: { state: RunState }) {
  const base = "grid size-5 shrink-0 place-items-center rounded-full border";
  if (state === "done") {
    return (
      <span aria-hidden="true" className={`${base} border-state-verified/40 bg-state-verified/12 text-state-verified`}>
        <Icon name="check" className="size-3" />
      </span>
    );
  }
  if (state === "running") {
    return (
      <span aria-hidden="true" className={`${base} border-state-running/50 bg-state-running/12`}>
        <span className="size-1.5 animate-pulse rounded-full bg-state-running motion-reduce:animate-none" />
      </span>
    );
  }
  if (state === "error") {
    return (
      <span aria-hidden="true" className={`${base} border-state-error/40 bg-state-error/12 text-state-error`}>
        <Icon name="x" className="size-3" />
      </span>
    );
  }
  return <span aria-hidden="true" className={`${base} border-border-strong bg-surface-base`} />;
}

/** Cadeia da varredura, da esquerda para a direita; quebra linha no mobile. */
export function ChainStrip({ steps }: { steps: ChainStep[] }) {
  return (
    <section
      aria-labelledby="chain-title"
      className="rounded-[8px] border border-border-hairline bg-surface-elevated p-4"
    >
      <h2
        id="chain-title"
        className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
      >
        Cadeia da varredura
      </h2>
      <ol className="flex flex-wrap items-center gap-y-3">
        {steps.map((step, index) => {
          const previous = index > 0 ? steps[index - 1] : undefined;
          return (
            <li key={step.id} className="contents">
              {previous ? (
                <span
                  aria-hidden="true"
                  className={`mx-1.5 h-px w-5 shrink-0 sm:w-8 ${previous.state === "done" ? "bg-ember" : "bg-border-hairline"}`}
                />
              ) : null}
              <div
                aria-current={step.state === "running" ? "step" : undefined}
                className={`flex min-w-0 items-center gap-2.5 rounded-[8px] border bg-surface-base px-3 py-2 ${step.state === "running" ? "border-state-running/40" : "border-border-hairline"}`}
              >
                <Marker state={step.state} />
                <span className="min-w-0">
                  <span className="sr-only">{step.stateLabel}: </span>
                  <span className="block truncate text-[13px] font-medium text-alabaster-100">
                    {step.label}
                  </span>
                  <span className="block font-mono text-[10.5px] tabular-nums text-alabaster-400">
                    {step.duration ?? step.stateLabel}
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
