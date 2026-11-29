"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { OwnershipBadge, SeverityBadge } from "@/app/(app)/_components/status";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { csrfHeaders } from "./csrf";
import { KIND_LABEL, type AssetRow } from "./labels";
import { txtRecord } from "./token";

type AssetKind = "domain" | "ip";
type CopyState = { id: string; status: "copied" | "failed" } | null;

interface ApiBody {
  code?: string;
  message?: string;
  asset?: {
    id: string;
    kind: string;
    value: string;
    verifyToken: string;
    verifiedAt: string | null;
    createdAt: string;
  };
}

const RUN_STATE_LABEL: Record<string, string> = {
  done: "Concluído",
  running: "Em curso",
  pending: "Na fila",
  error: "Erro",
  failed: "Falhou",
  cancelled: "Cancelado",
};

function normalizeTarget(raw: string, kind: AssetKind): string {
  const trimmed = raw.trim();
  if (kind === "ip") return trimmed;
  const withoutScheme = trimmed.replace(/^https?:\/\//i, "");
  const host = withoutScheme.split(/[/?#]/, 1)[0] ?? "";
  return host.replace(/:\d+$/, "").replace(/\.$/, "").toLowerCase();
}

function createErrorMessage(body: ApiBody | null, kind: AssetKind): string {
  switch (body?.code) {
    case "validation_failed":
      return kind === "domain"
        ? "Domínio inválido. Indique um hostname público, sem esquema nem caminho."
        : "Endereço IP inválido. Indique um IPv4 ou IPv6 público.";
    case "unauthorized":
      return "Sessão expirada. Entre novamente para registar alvos.";
    case "forbidden":
      return "Sem permissão para registar alvos nesta organização.";
    case "rate_limited":
      return "Limite de criação de alvos atingido. Tente novamente mais tarde.";
    case "idempotency_conflict":
    case "conflict":
      return "Este pedido já foi submetido com dados diferentes. Tente novamente.";
    case "internal_error":
      return "Falha interna ao registar o alvo. Tente novamente.";
    default:
      return "Não foi possível registar o alvo. Tente novamente.";
  }
}

export function AssetsView({
  initialAssets,
  initialNew = false,
}: {
  initialAssets: AssetRow[];
  initialNew?: boolean;
}) {
  const router = useRouter();
  const [assets, setAssets] = useState<AssetRow[]>(initialAssets);
  const [dialogOpen, setDialogOpen] = useState(initialNew);
  const [targetInput, setTargetInput] = useState("");
  const [kindInput, setKindInput] = useState<AssetKind>("domain");
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [copy, setCopy] = useState<CopyState>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    setAssets(initialAssets);
  }, [initialAssets]);

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const closeDialog = (refresh = false) => {
    setFormError(undefined);
    setDialogOpen(false);
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("novo")
    ) {
      router.replace("/assets", { scroll: false });
    } else if (refresh) {
      router.refresh();
    }
  };

  const handleCopyToken = async (asset: AssetRow) => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);

    const record = txtRecord(asset.verifyToken);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard indisponível");
      }
      await navigator.clipboard.writeText(record);
      setCopy({ id: asset.id, status: "copied" });
    } catch {
      setCopy({ id: asset.id, status: "failed" });
    }

    copyTimer.current = window.setTimeout(() => {
      setCopy((current) => (current?.id === asset.id ? null : current));
    }, 2400);
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;

    const value = normalizeTarget(targetInput, kindInput);
    if (!value) {
      setFormError(
        kindInput === "domain" ? "Indique o domínio do alvo." : "Indique o endereço IP do alvo.",
      );
      return;
    }
    if (kindInput === "domain" && !value.includes(".")) {
      setFormError("Indique um hostname com domínio (ex.: api.empresa.com.br).");
      return;
    }

    setCreating(true);
    setFormError(undefined);

    try {
      const response = await fetch("/api/assets", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
          ...csrfHeaders(),
        },
        body: JSON.stringify({ kind: kindInput, value }),
      });
      const body = (await response.json().catch(() => null)) as ApiBody | null;
      const asset = body?.asset;

      if (!response.ok || !asset) {
        setFormError(createErrorMessage(body, kindInput));
        return;
      }

      const row: AssetRow = {
        id: asset.id,
        kind: asset.kind,
        value: asset.value,
        verifyToken: asset.verifyToken,
        verifiedAtIso: asset.verifiedAt,
        verifiedAtLabel: null,
        createdAtIso: asset.createdAt,
        lastRun: null,
        maxSeverity: null,
      };
      setAssets((previous) => [row, ...previous]);
      setTargetInput("");
      setKindInput("domain");
      closeDialog(true);
    } catch {
      setFormError("Sem ligação ao servidor. Verifique a rede e tente novamente.");
    } finally {
      setCreating(false);
    }
  };

  const copyAsset = copy ? assets.find((asset) => asset.id === copy.id) : undefined;

  return (
    <div className="space-y-6">
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {copy
          ? `${copy.status === "copied" ? "Registo TXT copiado" : "Falha ao copiar o registo TXT"} para ${copyAsset?.value ?? "o alvo"}.`
          : ""}
      </p>

      <PageHeader
        title="Alvos"
        description="Superfície autorizada. A posse é provada por registo TXT antes da primeira varredura."
        action={<Button onClick={() => setDialogOpen(true)}>Novo alvo</Button>}
      />

      {assets.length === 0 ? (
        <EmptyState
          title="Nenhum alvo registado"
          description="Registe o primeiro domínio, publique o registo TXT e confirme a posse para desbloquear as varreduras."
          action={<Button onClick={() => setDialogOpen(true)}>Registar alvo</Button>}
        />
      ) : (
        <DataTable aria-label="Tabela de alvos" minWidth={860}>
          <DataThead>
            <DataTr>
              <DataTh>Alvo</DataTh>
              <DataTh>Tipo</DataTh>
              <DataTh>Posse</DataTh>
              <DataTh>Último run</DataTh>
              <DataTh>Severidade</DataTh>
              <DataTh>
                <span className="sr-only">Ação</span>
              </DataTh>
            </DataTr>
          </DataThead>
          <DataTbody>
            {assets.map((asset) => {
              const copyStatus = copy?.id === asset.id ? copy.status : "idle";
              const verified = asset.verifiedAtIso !== null;

              return (
                <DataTr key={asset.id}>
                  <DataTd className="max-w-64">
                    <span
                      className="block truncate text-[13.5px] font-medium text-alabaster-100"
                      title={asset.value}
                    >
                      {asset.value}
                    </span>
                  </DataTd>
                  <DataTd>
                    <span className="whitespace-nowrap text-xs text-alabaster-400">
                      {KIND_LABEL[asset.kind] ?? asset.kind}
                    </span>
                  </DataTd>
                  <DataTd>
                    {verified ? (
                      <span title={asset.verifiedAtLabel ?? undefined}>
                        <OwnershipBadge verified />
                      </span>
                    ) : (
                      <div className="flex flex-col items-start gap-1.5">
                        <OwnershipBadge verified={false} />
                        <div className="flex items-center gap-1.5">
                          <code
                            className="max-w-48 truncate rounded-sm border border-void-700 bg-void-950 px-1.5 py-0.5 font-mono text-[10.5px] text-alabaster-300"
                            style={{ userSelect: "all" }}
                            title={`Publicar no registo TXT: ${txtRecord(asset.verifyToken)}`}
                          >
                            {txtRecord(asset.verifyToken)}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyToken(asset)}
                            aria-label={`Copiar token TXT de ${asset.value}`}
                            className="inline-flex h-6 shrink-0 items-center rounded-sm px-1.5 font-mono text-[10.5px] text-alabaster-400 transition-[color,background-color,transform] duration-(--motion-dur-1) ease-out active:scale-[0.98] hover-fine:bg-void-800 hover-fine:text-alabaster-100"
                          >
                            {copyStatus === "copied"
                              ? "Copiado"
                              : copyStatus === "failed"
                                ? "Falhou"
                                : "Copiar"}
                          </button>
                        </div>
                      </div>
                    )}
                  </DataTd>
                  <DataTd>
                    {asset.lastRun ? (
                      <span className="flex flex-col gap-0.5">
                        <span className="whitespace-nowrap text-xs text-alabaster-300">
                          {RUN_STATE_LABEL[asset.lastRun.state] ?? asset.lastRun.state}
                        </span>
                        <span className="whitespace-nowrap font-mono text-[10.5px] text-alabaster-400 tabular-nums">
                          {asset.lastRun.startedAtLabel}
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs text-alabaster-400">—</span>
                    )}
                  </DataTd>
                  <DataTd>
                    {asset.maxSeverity ? (
                      <SeverityBadge severity={asset.maxSeverity} />
                    ) : (
                      <span className="text-xs text-alabaster-400">—</span>
                    )}
                  </DataTd>
                  <DataTd className="text-right">
                    <ArrowLink href={`/assets/${asset.id}` as Route}>Abrir</ArrowLink>
                  </DataTd>
                </DataTr>
              );
            })}
          </DataTbody>
        </DataTable>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => closeDialog()}
        title="Novo alvo"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="asset-kind"
              className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400"
            >
              Tipo
            </label>
            <select
              id="asset-kind"
              value={kindInput}
              onChange={(event) => {
                setKindInput(event.target.value === "ip" ? "ip" : "domain");
                if (formError) setFormError(undefined);
              }}
              className="h-10 w-full rounded-md border border-void-700 bg-void-850 px-3 font-sans text-sm text-alabaster-100 transition-colors duration-(--motion-dur-2) hover-fine:border-void-600 focus-visible:border-ember"
            >
              <option value="domain">Domínio</option>
              <option value="ip">Endereço IP</option>
            </select>
          </div>

          <Field
            label={kindInput === "domain" ? "Domínio" : "Endereço IP"}
            placeholder={kindInput === "domain" ? "api.exemplo.com.br" : "203.0.113.10"}
            value={targetInput}
            onChange={(event) => {
              setTargetInput(event.target.value);
              if (formError) setFormError(undefined);
            }}
            hint="Será gerado um token TXT para provar a posse antes da primeira varredura."
            error={formError}
            required
          />

          <div className="flex items-center justify-end gap-2 border-t border-void-700 pt-4">
            <Button variant="ghost" onClick={() => closeDialog()}>
              Cancelar
            </Button>
            <Button type="submit" loading={creating}>
              Criar alvo
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
