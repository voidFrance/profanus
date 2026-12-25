"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  ALL_ATTACK_CLASS_IDS,
  ATTACK_CATEGORIES,
  ATTACK_CLASSES,
  HTTP_METHODS,
  NON_INTRUSIVE_ATTACK_CLASS_IDS,
  PASSIVE_ATTACK_CLASS_IDS,
  type AttackCategory,
  type AttackImpact,
  type HttpMethod,
} from "@/lib/attack-classes";
import { csrfHeaders } from "../csrf";

// Declaração de autorização (terceiro elo do portão: termos -> posse -> autorização).
// Agora inclui seleção explícita do que a Profanus vai atacar ou não (classes de ataque
// em `methods` / `exclusions`, conforme o contrato A1 do motor em `scope.py`).

const SAFE_METHODS = new Set<HttpMethod>(["GET", "HEAD", "OPTIONS"]);
const WINDOW_DAYS = [7, 30, 90] as const;

type AttackPreset = "all" | "non_intrusive" | "passive" | "custom";

const IMPACT_META: Record<
  AttackImpact,
  { label: string; className: string }
> = {
  passive: {
    label: "passivo",
    className: "border-void-700 bg-void-900 text-alabaster-400",
  },
  active: {
    label: "ativo",
    className: "border-void-600 bg-void-900 text-alabaster-200",
  },
  intrusive: {
    label: "intrusivo",
    className: "border-warn/50 bg-void-900 text-warn",
  },
};

type Failure = {
  code: string;
  message: string;
  acceptAt?: string | undefined;
  field?: string | undefined;
};

function CheckBoxRow({
  checked,
  onChange,
  title,
  hint,
  required = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  hint: string;
  required?: boolean;
}) {
  return (
    <label
      className={[
        "group relative flex cursor-pointer items-start gap-3.5 border px-4 py-3.5 transition-colors duration-(--motion-dur-1) ease-out",
        checked
          ? "border-ember/70 bg-ember-wash"
          : "border-void-700 bg-void-950/70 hover-fine:border-line-ui hover-fine:bg-void-900",
      ].join(" ")}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={[
          "mt-0.5 flex size-4 shrink-0 items-center justify-center border transition-colors duration-(--motion-dur-1)",
          "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ember-hot",
          checked
            ? "border-ember bg-ember text-on-ember"
            : "border-line-ui bg-void-900 text-transparent group-hover:border-alabaster-300",
        ].join(" ")}
      >
        <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M2.2 6.2 4.8 8.8 9.8 3.2" strokeLinecap="square" strokeLinejoin="miter" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-body font-medium text-alabaster-100">{title}</span>
          <span
            className={[
              "border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
              required
                ? checked
                  ? "border-ember/50 bg-void-950/60 text-ember-text"
                  : "border-void-600 bg-void-900 text-alabaster-300"
                : "border-void-700 bg-void-900 text-alabaster-400",
            ].join(" ")}
          >
            {required ? "Obrigatório" : "Opcional"}
          </span>
        </span>
        <span className="mt-1 block text-micro text-alabaster-400">{hint}</span>
      </span>
    </label>
  );
}

export function AuthorizationDeclare({ assetId }: { assetId: string }) {
  const router = useRouter();
  const [powers, setPowers] = useState(false);
  const [notified, setNotified] = useState(false);
  const [methods, setMethods] = useState<HttpMethod[]>(["GET", "HEAD"]);
  const [preset, setPreset] = useState<AttackPreset>("all");
  const [selectedClasses, setSelectedClasses] = useState<string[]>([
    ...ALL_ATTACK_CLASS_IDS,
  ]);
  const [days, setDays] = useState<number>(30);
  const [maxRps, setMaxRps] = useState(5);
  const [exclusions, setExclusions] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const selectedSet = new Set(selectedClasses);
  const blockedClasses = ALL_ATTACK_CLASS_IDS.filter((id) => !selectedSet.has(id));

  const toggleMethod = (m: HttpMethod) =>
    setMethods((cur) => {
      if (cur.includes(m)) {
        return cur.length > 1 ? cur.filter((x) => x !== m) : cur;
      }
      return [...cur, m];
    });

  const applyPreset = (next: AttackPreset) => {
    setPreset(next);
    setFailure(null);
    if (next === "all") {
      setSelectedClasses([...ALL_ATTACK_CLASS_IDS]);
    } else if (next === "non_intrusive") {
      setSelectedClasses([...NON_INTRUSIVE_ATTACK_CLASS_IDS]);
    } else if (next === "passive") {
      setSelectedClasses([...PASSIVE_ATTACK_CLASS_IDS]);
    }
  };

  const toggleAttackClass = (id: string) => {
    setPreset("custom");
    setFailure(null);
    setSelectedClasses((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    );
  };

  const setCategoryClasses = (category: AttackCategory, checked: boolean) => {
    const ids = ATTACK_CLASSES.filter((item) => item.category === category).map(
      (item) => item.id,
    );
    setPreset("custom");
    setFailure(null);
    setSelectedClasses((cur) => {
      const next = new Set(cur);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return ALL_ATTACK_CLASS_IDS.filter((id) => next.has(id));
    });
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (selectedClasses.length === 0) {
      setFailure({
        code: "validation_failed",
        message: "Selecione pelo menos uma classe de ataque permitida.",
      });
      return;
    }

    setBusy(true);
    setFailure(null);
    const from = new Date();
    const to = new Date(from.getTime() + days * 86_400_000);
    const pathExclusions = exclusions
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    // Garante compatibilidade com `scope.py`:
    // - Verbos HTTP em `methods`
    // - Classes permitidas em `methods` (allowlist)
    // - Classes desmarcadas + caminhos em `exclusions` (denylist explícita)
    const activeHttpMethods = methods.length > 0 ? methods : (["GET", "HEAD"] as HttpMethod[]);
    const finalMethods = [...new Set([...activeHttpMethods, ...selectedClasses])];
    const finalExclusions = [...new Set([...blockedClasses, ...pathExclusions])].slice(0, 100);

    try {
      const response = await fetch(`/api/assets/${assetId}/authorization`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({
          declaredPowers: powers,
          notifiedProvider: notified,
          methods: finalMethods,
          maxRps: Math.max(1, Math.min(100, Number.isFinite(maxRps) ? maxRps : 5)),
          windowFrom: from.toISOString(),
          windowTo: to.toISOString(),
          exclusions: finalExclusions,
        }),
      });
      if (response.ok) {
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => null)) as
        | { code?: string; message?: string; acceptAt?: string; field?: string }
        | null;
      setFailure({
        code: body?.code ?? "error",
        message: body?.message ?? "Não foi possível declarar a autorização.",
        acceptAt: body?.acceptAt,
        field: body?.field,
      });
    } catch {
      setFailure({ code: "network", message: "Falha de rede. Tente outra vez." });
    } finally {
      setBusy(false);
    }
  }

  const activeMethods = methods.length > 0 ? methods : (["GET", "HEAD"] as HttpMethod[]);
  const hasMutating = activeMethods.some((m) => !SAFE_METHODS.has(m));

  return (
    <form onSubmit={submit} className="space-y-6 border-t border-void-700 px-5 py-5">
      {/* 1. Declarações legais */}
      <div className="space-y-2.5">
        <p className="font-mono text-micro uppercase text-alabaster-400">
          Declaração de responsabilidade
        </p>
        <div className="space-y-2">
          <CheckBoxRow
            checked={powers}
            onChange={setPowers}
            required
            title="Declaro que tenho poderes para autorizar o teste deste alvo"
            hint="Proprietário do domínio, responsável técnico designado ou procurador formalmente autorizado."
          />
          <CheckBoxRow
            checked={notified}
            onChange={setNotified}
            title="Notifiquei quem hospeda ou opera o alvo, quando aplicável"
            hint="Recomendado quando a infraestrutura pertence a terceiros, provedores gerenciados ou parceiros."
          />
        </div>
      </div>

      {/* 2. Escopo de ataque: o que a Profanus vai testar ou não */}
      <fieldset className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <legend className="font-mono text-micro uppercase text-alabaster-400">
            O que a Profanus vai atacar
          </legend>
          <span className="font-mono text-micro tabular-nums text-alabaster-400">
            <span className="text-alabaster-100">{selectedClasses.length}</span> atacadas ·{" "}
            <span className={blockedClasses.length > 0 ? "text-ember-text" : "text-alabaster-400"}>
              {blockedClasses.length} bloqueadas
            </span>
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: "Tudo permitido" },
              { id: "non_intrusive", label: "Sem testes intrusivos" },
              { id: "passive", label: "Somente passivo" },
              { id: "custom", label: "Personalizado" },
            ] as const
          ).map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(item.id)}
                className={[
                  "cursor-pointer border px-3 py-1.5 font-mono text-micro uppercase transition-colors",
                  active
                    ? "border-ember bg-ember-wash text-alabaster-100"
                    : "border-void-700 bg-void-950/70 text-alabaster-400 hover-fine:border-line-ui hover-fine:text-alabaster-100",
                ].join(" ")}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {ATTACK_CATEGORIES.map((category) => {
            const items = ATTACK_CLASSES.filter(
              (item) => item.category === category.id,
            );
            const selectedCount = items.filter((item) =>
              selectedSet.has(item.id),
            ).length;
            return (
              <div
                key={category.id}
                className="border border-void-700 bg-void-950/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-void-700 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-body font-medium text-alabaster-100">
                      {category.label}
                      <span className="ml-2 font-mono text-micro tabular-nums text-alabaster-400">
                        {selectedCount}/{items.length}
                      </span>
                    </p>
                    <p className="text-micro text-alabaster-400">
                      {category.hint}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase">
                    <button
                      type="button"
                      onClick={() => setCategoryClasses(category.id, true)}
                      className="cursor-pointer text-alabaster-300 underline decoration-void-600 underline-offset-4 hover:text-alabaster-100 hover:decoration-ember"
                    >
                      Atacar todas
                    </button>
                    <span aria-hidden="true" className="text-void-600">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => setCategoryClasses(category.id, false)}
                      className="cursor-pointer text-alabaster-400 underline decoration-void-600 underline-offset-4 hover:text-ember-text hover:decoration-ember"
                    >
                      Bloquear todas
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-px bg-void-700 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => {
                    const checked = selectedSet.has(item.id);
                    const impact = IMPACT_META[item.impact];
                    return (
                      <label
                        key={item.id}
                        className={[
                          "flex cursor-pointer items-start gap-3 p-3 transition-colors",
                          checked
                            ? "bg-void-900 text-alabaster-100"
                            : "bg-void-950 text-alabaster-400 hover-fine:bg-void-900/70",
                        ].join(" ")}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAttackClass(item.id)}
                          className="peer sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={[
                            "mt-0.5 flex size-4 shrink-0 items-center justify-center border transition-colors",
                            "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ember-hot",
                            checked
                              ? "border-ember bg-ember text-on-ember"
                              : "border-void-600 bg-void-950 text-transparent",
                          ].join(" ")}
                        >
                          <svg
                            viewBox="0 0 12 12"
                            className="size-3"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              d="M2.2 6.2 4.8 8.8 9.8 3.2"
                              strokeLinecap="square"
                              strokeLinejoin="miter"
                            />
                          </svg>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center justify-between gap-1.5">
                            <span
                              className={[
                                "text-micro font-medium",
                                checked ? "text-alabaster-100" : "text-alabaster-400 line-through decoration-void-600",
                              ].join(" ")}
                            >
                              {item.label}
                            </span>
                            <span
                              className={[
                                "border px-1 py-0.5 font-mono text-[9px] uppercase",
                                impact.className,
                              ].join(" ")}
                            >
                              {impact.label}
                            </span>
                          </span>
                          <span className="mt-1 block text-[11px] leading-snug text-alabaster-400">
                            {item.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>

      {/* 3. Escopo técnico: métodos HTTP */}
      <fieldset className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <legend className="font-mono text-micro uppercase text-alabaster-400">
            Métodos HTTP permitidos
          </legend>
          <span className="font-mono text-micro tabular-nums text-alabaster-400">
            {activeMethods.length}/{HTTP_METHODS.length} ativos
            {hasMutating ? (
              <span className="ml-2 text-warn">· inclui escrita</span>
            ) : (
              <span className="ml-2 text-alabaster-400">· somente leitura</span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {HTTP_METHODS.map((method) => {
            const active = activeMethods.includes(method);
            return (
              <button
                key={method}
                type="button"
                aria-pressed={active}
                onClick={() => toggleMethod(method)}
                className={[
                  "inline-flex h-9 cursor-pointer items-center gap-2 border px-3 font-mono text-micro uppercase transition-colors duration-(--motion-dur-1) ease-out",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot",
                  active
                    ? "border-ember bg-ember-wash text-alabaster-100"
                    : "border-void-700 bg-void-950/70 text-alabaster-400 hover-fine:border-line-ui hover-fine:text-alabaster-100",
                ].join(" ")}
              >
                <span
                  aria-hidden="true"
                  className={[
                    "size-1.5 shrink-0 transition-colors",
                    active ? "bg-ember" : "bg-void-600",
                  ].join(" ")}
                />
                {method}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* 4. Limites operacionais: janela + taxa máxima + exclusões */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <fieldset className="sm:col-span-5">
          <legend className="mb-2 font-mono text-micro uppercase text-text-secondary">
            Janela de validade
          </legend>
          <div className="grid grid-cols-3 border border-line-ui bg-void-900">
            {WINDOW_DAYS.map((option, idx) => {
              const selected = days === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setDays(option)}
                  className={[
                    "h-10 cursor-pointer font-mono text-micro tabular-nums transition-colors duration-(--motion-dur-1)",
                    "focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot",
                    idx > 0 ? "border-l border-void-700" : "",
                    selected
                      ? "bg-ember-wash font-semibold text-alabaster-100 shadow-[inset_0_-2px_0_var(--color-ember)]"
                      : "text-alabaster-400 hover-fine:bg-void-850 hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  {option} dias
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="sm:col-span-3">
          <label
            htmlFor={`auth-rps-${assetId}`}
            className="mb-2 block text-micro font-medium uppercase text-text-secondary"
          >
            Taxa máxima
          </label>
          <div className="flex h-10 items-stretch border border-line-ui bg-void-900 transition-colors focus-within:border-ember-hot hover-fine:border-text-meta">
            <input
              id={`auth-rps-${assetId}`}
              type="number"
              min={1}
              max={100}
              value={maxRps}
              onChange={(event) => setMaxRps(Number(event.target.value))}
              className="w-full min-w-0 bg-transparent px-3 font-mono text-body tabular-nums text-text-primary focus:outline-none"
            />
            <span className="flex shrink-0 items-center border-l border-void-700 bg-void-850 px-2.5 font-mono text-micro text-alabaster-400">
              req/s
            </span>
          </div>
        </div>

        <div className="sm:col-span-4">
          <Field
            label="Caminhos excluídos"
            type="text"
            value={exclusions}
            onChange={(event) => setExclusions(event.target.value)}
            placeholder="/admin, /checkout"
            hint="Rotas ou URLs que a Profanus não pode tocar (separadas por vírgula)"
          />
        </div>
      </div>

      {failure ? (
        <div
          role="alert"
          className="border border-crit/40 bg-void-950 px-4 py-3 text-body text-crit"
        >
          {failure.message}
          {failure.acceptAt ? (
            <>
              {" "}
              <a
                href={failure.acceptAt}
                className="underline decoration-ember underline-offset-4 hover:text-alabaster-100"
              >
                Aceitar os termos
              </a>
            </>
          ) : null}
        </div>
      ) : null}

      {/* 5. Rodapé de confirmação */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-void-700 pt-4">
        <p className="font-mono text-micro tabular-nums text-alabaster-400">
          {powers ? (
            <>
              Escopo: <span className="text-alabaster-100">{days} dias</span> ·{" "}
              <span className="text-alabaster-100">{maxRps} req/s</span> ·{" "}
              <span className="text-alabaster-100">{activeMethods.join(", ")}</span> ·{" "}
              <span className="text-alabaster-100">
                {selectedClasses.length}/{ALL_ATTACK_CLASS_IDS.length} classes
              </span>
            </>
          ) : (
            "Marque a declaração obrigatória acima para liberar a autorização."
          )}
        </p>
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={busy}
          disabled={busy || !powers || selectedClasses.length === 0}
        >
          {busy ? "Declarando…" : "Declarar autorização"}
        </Button>
      </div>
    </form>
  );
}
