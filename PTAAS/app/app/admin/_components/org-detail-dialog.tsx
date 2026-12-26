"use client";

import { useEffect, useState } from "react";
import { Badge, type BadgeSeverity } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUtc } from "@/lib/queries/format";
import {
  formatInt,
  formatRelativeAge,
  formatShortDate,
  isAdminOrgDetailData,
  type AdminOrgDetailData,
} from "../_lib/format";

export interface OrgDetailDialogProps {
  orgId: string | null;
  orgNameHint?: string | undefined;
  onClose: () => void;
  onAdjustCredits: (orgId: string) => void;
  onFilterQueue: (org: { id: string; name: string }) => void;
}

type DetailTab = "team" | "assets" | "runs" | "ledger";

function runBadgeSeverity(state: string): BadgeSeverity {
  if (state === "done") return "ok";
  if (state === "running") return "warn";
  if (state === "pending") return "info";
  if (state === "error") return "crit";
  return "low";
}

function assetVerificationState(asset: AdminOrgDetailData["assets"][number]): {
  label: string;
  severity: BadgeSeverity;
} {
  if (!asset.verifiedAt) return { label: "PENDENTE", severity: "low" };
  if (asset.verificationExpiresAt) {
    const exp = Date.parse(asset.verificationExpiresAt);
    if (Number.isFinite(exp) && exp < Date.now()) {
      return { label: "EXPIRADO", severity: "warn" };
    }
  }
  return { label: "VERIFICADO", severity: "ok" };
}

function authState(auth: AdminOrgDetailData["assets"][number]["authorization"]): {
  label: string;
  severity: BadgeSeverity;
} {
  if (!auth) return { label: "SEM CARTA", severity: "low" };
  if (auth.revokedAt) return { label: "REVOGADA", severity: "crit" };
  const now = Date.now();
  const from = Date.parse(auth.windowFrom);
  const to = Date.parse(auth.windowTo);
  if (Number.isFinite(to) && to < now) return { label: "VENCIDA", severity: "warn" };
  if (Number.isFinite(from) && from > now) return { label: "AGENDADA", severity: "info" };
  return { label: "VIGENTE", severity: "ok" };
}

export function OrgDetailDialog({
  orgId,
  orgNameHint,
  onClose,
  onAdjustCredits,
  onFilterQueue,
}: OrgDetailDialogProps) {
  const [detail, setDetail] = useState<AdminOrgDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>("team");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    setTab("team");

    (async () => {
      try {
        const res = await fetch(`/api/admin/orgs/${encodeURIComponent(orgId)}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          if (!cancelled) {
            setError(
              res.status === 404
                ? "Organização não encontrada."
                : "Não foi possível carregar a ficha desta organização.",
            );
          }
          return;
        }
        const body: unknown = await res.json().catch(() => null);
        if (!isAdminOrgDetailData(body)) {
          if (!cancelled) setError("Resposta inválida ao carregar a ficha.");
          return;
        }
        if (!cancelled) setDetail(body);
      } catch {
        if (!cancelled) setError("Falha de conexão ao buscar ficha da organização.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [orgId]);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => {
        setCopied((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // ignore
    }
  }

  const title = detail
    ? `FICHA CRM · ${detail.org.name}`
    : orgNameHint
      ? `FICHA CRM · ${orgNameHint}`
      : "FICHA CRM DA ORGANIZAÇÃO";

  return (
    <Dialog
      open={orgId !== null}
      onClose={onClose}
      title={title}
      panelClassName="max-w-4xl"
    >
      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="border border-void-700 bg-void-950 p-3">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="mt-2 h-6 w-12" />
              </div>
            ))}
          </div>
          <Skeleton className="h-40 w-full" />
        </div>
      ) : error ? (
        <div className="border border-void-700 border-t-2 border-t-sev-critical bg-void-950 p-4">
          <p className="font-mono text-micro uppercase text-ember-text">
            ERRO AO ABRIR FICHA
          </p>
          <p className="mt-1 text-body text-alabaster-300">{error}</p>
        </div>
      ) : detail ? (
        <div className="space-y-5">
          {/* Header & ações rápidas */}
          <div className="flex flex-col gap-3 border-b border-void-700 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="font-display text-h3 font-bold text-alabaster-100">
                {detail.org.name}
              </p>
              <div className="flex flex-wrap items-center gap-2 font-mono text-micro text-text-meta">
                <span>slug: {detail.org.slug}</span>
                <span aria-hidden="true">·</span>
                <span>criada em {formatShortDate(detail.org.createdAt)}</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void copyText("org-id", detail.org.id)}
                  className="cursor-pointer underline decoration-void-600 underline-offset-2 hover-fine:text-alabaster-100"
                >
                  {copied === "org-id" ? "UUID copiado" : detail.org.id}
                </button>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  onFilterQueue({ id: detail.org.id, name: detail.org.name });
                }}
              >
                Ver fila
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onAdjustCredits(detail.org.id);
                }}
              >
                Ajustar créditos
              </Button>
            </div>
          </div>

          {/* Mini KPI strip */}
          <div className="grid grid-cols-2 gap-px border border-void-700 bg-void-700 sm:grid-cols-5">
            <div className="bg-void-950 p-3">
              <p className="hud-micro text-alabaster-400">SALDO</p>
              <p
                className={`mt-1 font-mono text-h3 font-bold tabular-nums ${
                  detail.wallet.balance <= 0 ? "text-ember-text" : "text-alabaster-100"
                }`}
              >
                {formatInt(detail.wallet.balance)}
              </p>
            </div>
            <div className="bg-void-950 p-3">
              <p className="hud-micro text-alabaster-400">MEMBROS</p>
              <p className="mt-1 font-mono text-h3 font-bold tabular-nums text-alabaster-100">
                {formatInt(detail.members.length)}
              </p>
            </div>
            <div className="bg-void-950 p-3">
              <p className="hud-micro text-alabaster-400">ATIVOS</p>
              <p className="mt-1 font-mono text-h3 font-bold tabular-nums text-alabaster-100">
                {formatInt(detail.assets.length)}
              </p>
            </div>
            <div className="bg-void-950 p-3">
              <p className="hud-micro text-alabaster-400">RUNS (ÚLT. 15)</p>
              <p className="mt-1 font-mono text-h3 font-bold tabular-nums text-alabaster-100">
                {formatInt(detail.runs.length)}
              </p>
            </div>
            <div className="col-span-2 bg-void-950 p-3 sm:col-span-1">
              <p className="hud-micro text-alabaster-400">ACHADOS</p>
              <p className="mt-1 font-mono text-h3 font-bold tabular-nums text-alabaster-100">
                {formatInt(detail.findingsSummary.total)}
              </p>
              <p className="font-mono text-micro tabular-nums text-text-meta">
                C:{detail.findingsSummary.critical} A:{detail.findingsSummary.high} M:{detail.findingsSummary.medium}
              </p>
            </div>
          </div>

          {/* Sub-abas da ficha */}
          <div className="flex flex-wrap gap-1 border-b border-void-700 pb-2" role="tablist" aria-label="Seções da ficha">
            {(
              [
                { id: "team", label: `EQUIPE (${detail.members.length})` },
                { id: "assets", label: `ATIVOS (${detail.assets.length})` },
                { id: "runs", label: `RUNS (${detail.runs.length})` },
                { id: "ledger", label: `CRÉDITOS & LOG (${detail.creditTransactions.length})` },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={[
                    "cursor-pointer border px-3 py-1.5 font-mono text-micro font-medium uppercase tabular-nums transition-colors",
                    active
                      ? "border-ember bg-ember-wash text-alabaster-100"
                      : "border-transparent bg-void-950 text-alabaster-400 hover-fine:border-void-700 hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Conteúdo */}
          {tab === "team" ? (
            <div className="space-y-2">
              {detail.members.length === 0 ? (
                <p className="py-6 font-mono text-micro uppercase text-text-meta">
                  Nenhum usuário encontrado nesta organização.
                </p>
              ) : (
                <div className="divide-y divide-void-700 border border-void-700 bg-void-950/60">
                  {detail.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => void copyText(`m-${m.id}`, m.email)}
                          className="cursor-pointer truncate font-mono text-body text-alabaster-100 hover-fine:text-ember-text"
                          title="Copiar e-mail"
                        >
                          {copied === `m-${m.id}` ? "E-mail copiado" : m.email}
                        </button>
                        <p className="font-mono text-micro text-text-meta">
                          desde {formatShortDate(m.createdAt)} ({formatRelativeAge(m.createdAt)})
                        </p>
                      </div>
                      <Badge severity={m.role === "owner" ? "ok" : "info"}>
                        {m.role}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === "assets" ? (
            <div className="space-y-2">
              {detail.assets.length === 0 ? (
                <p className="py-6 font-mono text-micro uppercase text-text-meta">
                  Nenhum ativo cadastrado.
                </p>
              ) : (
                <div className="divide-y divide-void-700 border border-void-700 bg-void-950/60">
                  {detail.assets.map((asset) => {
                    const ver = assetVerificationState(asset);
                    const auth = authState(asset.authorization);
                    return (
                      <div
                        key={asset.id}
                        className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-body font-semibold text-alabaster-100">
                            {asset.value}
                          </p>
                          <p className="font-mono text-micro text-text-meta">
                            {asset.kind.toUpperCase()}
                            {asset.verifiedChannel ? ` · prova: ${asset.verifiedChannel}` : ""}
                            {asset.authorization ? ` · ${asset.authorization.maxRps} req/s` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <Badge severity={ver.severity}>{ver.label}</Badge>
                          <Badge severity={auth.severity}>{auth.label}</Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {tab === "runs" ? (
            <div className="space-y-2">
              {detail.runs.length === 0 ? (
                <p className="py-6 font-mono text-micro uppercase text-text-meta">
                  Nenhuma varredura executada ainda.
                </p>
              ) : (
                <div className="overflow-x-auto border border-void-700 bg-void-950/60">
                  <table className="w-full border-collapse text-left font-mono text-micro tabular-nums">
                    <thead className="border-b border-void-700 bg-void-850 text-alabaster-400">
                      <tr>
                        <th className="px-3 py-2 uppercase">ALVO</th>
                        <th className="px-3 py-2 uppercase">ESTADO</th>
                        <th className="px-3 py-2 uppercase">PERFIL</th>
                        <th className="px-3 py-2 text-right uppercase">ACHADOS</th>
                        <th className="px-3 py-2 text-right uppercase">INÍCIO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-void-700">
                      {detail.runs.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2.5 text-alabaster-100">{r.target}</td>
                          <td className="px-3 py-2.5">
                            <Badge severity={runBadgeSeverity(r.state)}>{r.state}</Badge>
                          </td>
                          <td className="px-3 py-2.5 uppercase text-alabaster-300">
                            {r.profile}
                            {r.mode === "fixture" ? " (fixture)" : ""}
                          </td>
                          <td className="px-3 py-2.5 text-right text-alabaster-100">
                            {formatInt(r.findingsCount)}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap text-text-meta">
                            {formatRelativeAge(r.startedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === "ledger" ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="hud-micro text-alabaster-400">
                  MOVIMENTAÇÕES DE CRÉDITO (ÚLT. 20)
                </p>
                {detail.creditTransactions.length === 0 ? (
                  <p className="border border-void-700 bg-void-950/60 p-4 font-mono text-micro text-text-meta">
                    Sem movimentações.
                  </p>
                ) : (
                  <div className="max-h-64 divide-y divide-void-700 overflow-y-auto border border-void-700 bg-void-950/60">
                    {detail.creditTransactions.map((tx) => (
                      <div key={tx.id} className="space-y-0.5 px-3 py-2 font-mono text-micro tabular-nums">
                        <div className="flex items-center justify-between gap-2">
                          <span className="uppercase text-alabaster-300">{tx.kind}</span>
                          <span
                            className={`font-semibold ${
                              tx.delta > 0
                                ? "text-state-verified"
                                : tx.delta < 0
                                  ? "text-ember-text"
                                  : "text-alabaster-400"
                            }`}
                          >
                            {tx.delta > 0 ? `+${formatInt(tx.delta)}` : formatInt(tx.delta)} → {formatInt(tx.balanceAfter)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-text-meta">
                          <span className="truncate">{tx.reference ?? "—"}</span>
                          <span className="shrink-0">{formatRelativeAge(tx.createdAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="hud-micro text-alabaster-400">
                  AUDITORIA RECENTE (ÚLT. 15)
                </p>
                {detail.auditEntries.length === 0 ? (
                  <p className="border border-void-700 bg-void-950/60 p-4 font-mono text-micro text-text-meta">
                    Sem eventos de auditoria.
                  </p>
                ) : (
                  <div className="max-h-64 divide-y divide-void-700 overflow-y-auto border border-void-700 bg-void-950/60">
                    {detail.auditEntries.map((ev) => (
                      <div key={ev.id} className="space-y-0.5 px-3 py-2 font-mono text-micro">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-alabaster-100">{ev.action}</span>
                          <span className="shrink-0 text-text-meta" title={formatUtc(ev.createdAt)}>
                            {formatRelativeAge(ev.createdAt)}
                          </span>
                        </div>
                        <p className="truncate text-text-meta">
                          {ev.actorEmail ?? "sistema"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
