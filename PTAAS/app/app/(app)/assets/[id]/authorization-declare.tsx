"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { csrfHeaders } from "../csrf";

// Declaração de autorização (o terceiro elo do portão: termos -> posse -> autorização).
// Sem isto o cliente paga, prova a posse e não consegue disparar nada: o gate responde
// `authorization_missing` com `declareAt: /api/assets/:id/authorization` e não havia
// nenhum botão que chamasse esse endpoint.

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
type Method = (typeof METHODS)[number];
const WINDOW_DAYS = [7, 30, 90] as const;

type Failure = {
  code: string;
  message: string;
  acceptAt?: string | undefined;
  field?: string | undefined;
};

export function AuthorizationDeclare({ assetId }: { assetId: string }) {
  const router = useRouter();
  const [powers, setPowers] = useState(false);
  const [notified, setNotified] = useState(false);
  const [methods, setMethods] = useState<Method[]>(["GET", "HEAD"]);
  const [days, setDays] = useState<number>(30);
  const [maxRps, setMaxRps] = useState(5);
  const [exclusions, setExclusions] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const toggle = (m: Method) =>
    setMethods((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const from = new Date();
    const to = new Date(from.getTime() + days * 86_400_000);
    const exclusionsList = exclusions
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 100);
    try {
      const response = await fetch(`/api/assets/${assetId}/authorization`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({
          declaredPowers: powers,
          notifiedProvider: notified,
          methods: methods.length > 0 ? methods : ["GET", "HEAD"],
          maxRps,
          windowFrom: from.toISOString(),
          windowTo: to.toISOString(),
          exclusions: exclusionsList,
        }),
      });
      if (response.ok) {
        router.refresh();
        return;
      }
      // apiError espalha o extra no topo do corpo ({code, message, ...extra}), não em `detail`.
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

  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-4 border-t border-void-700 pt-4">
      <label className="flex items-start gap-3 text-body text-alabaster-200">
        <input
          type="checkbox"
          checked={powers}
          onChange={(event) => setPowers(event.target.checked)}
          className="mt-1"
        />
        <span>
          Declaro que tenho poderes para autorizar o teste deste alvo (dono, responsável
          técnico ou procurador).
        </span>
      </label>

      <label className="flex items-start gap-3 text-body text-alabaster-200">
        <input
          type="checkbox"
          checked={notified}
          onChange={(event) => setNotified(event.target.checked)}
          className="mt-1"
        />
        <span>Notifiquei quem hospeda ou opera o alvo, quando aplicável.</span>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-mono text-micro uppercase text-alabaster-400">Métodos</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {METHODS.map((method) => (
            <label key={method} className="flex items-center gap-2 font-mono text-micro text-alabaster-100">
              <input
                type="checkbox"
                checked={methods.includes(method)}
                onChange={() => toggle(method)}
              />
              {method}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-mono text-micro uppercase text-alabaster-400">Janela</span>
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="tabular-nums"
          >
            {WINDOW_DAYS.map((option) => (
              <option key={option} value={option}>
                {option} dias
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="font-mono text-micro uppercase text-alabaster-400">Taxa máxima</span>
          <span className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={100}
              value={maxRps}
              onChange={(event) => setMaxRps(Number(event.target.value))}
              className="w-20 tabular-nums"
            />
            <span className="text-micro text-alabaster-400">req/s</span>
          </span>
        </label>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="font-mono text-micro uppercase text-alabaster-400">
          Exclusões (caminhos, separados por vírgula)
        </span>
        <input
          type="text"
          value={exclusions}
          onChange={(event) => setExclusions(event.target.value)}
          placeholder="/admin, /checkout"
        />
      </label>

      {failure ? (
        <p role="alert" className="text-body text-crit">
          {failure.message}
          {failure.acceptAt ? (
            <>
              {" "}
              <a href={failure.acceptAt} className="underline">
                Aceitar os termos
              </a>
            </>
          ) : null}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={busy || !powers}
        className="w-fit border border-void-600 px-4 py-2 font-mono text-micro font-medium uppercase text-alabaster-100 disabled:opacity-40"
      >
        {busy ? "A declarar…" : "Declarar autorização"}
      </button>
    </form>
  );
}
