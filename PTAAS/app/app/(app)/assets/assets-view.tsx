"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { OwnershipBadge, SeverityBadge } from "@/app/(app)/_components/status";
import { csrfHeaders } from "./csrf";
import { DeleteAssetDialog } from "./[id]/delete-asset-button";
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
  pending: "Agendada",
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
      return "Sessão expirada. Entre novamente para cadastrar alvos.";
    case "forbidden":
      return "Sem permissão para cadastrar alvos nesta organização.";
    case "rate_limited":
      return "Limite de criação de alvos atingido. Tente novamente mais tarde.";
    case "idempotency_conflict":
    case "conflict":
      return "Este pedido já foi submetido com dados diferentes. Tente novamente.";
    case "internal_error":
      return "Falha interna ao cadastrar o alvo. Tente novamente.";
    default:
      return "Não foi possível cadastrar o alvo. Tente novamente.";
  }
}

const TH = "whitespace-nowrap px-4 py-3 text-left font-mono text-micro font-medium uppercase text-alabaster-400";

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
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [copy, setCopy] = useState<CopyState>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; value: string } | null>(null);
  const copyTimer = useRef<number | null>(null);
  const targetInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAssets(initialAssets);
  }, [initialAssets]);

  useEffect(() => {
    if (!dialogOpen) return;
    const frame = window.requestAnimationFrame(() => targetInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [dialogOpen]);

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
      setCreatedId(row.id);
      setTargetInput("");
      setKindInput("domain");
      closeDialog(true);
    } catch {
      setFormError("Sem conexão com o servidor. Verifique a rede e tente novamente.");
    } finally {
      setCreating(false);
    }
  };

  const copyAsset = copy ? assets.find((asset) => asset.id === copy.id) : undefined;

  return (
    <div className="space-y-6">
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {copy
          ? `${copy.status === "copied" ? "Registro TXT copiado" : "Falha ao copiar o registro TXT"} para ${copyAsset?.value ?? "o alvo"}.`
          : ""}
      </p>

      <PageHeader
        title="Alvos"
        description="Superfície autorizada. A posse é provada por registro TXT antes da primeira varredura."
        action={
          <>
            <Link
              href={"/assets/creditos" as Route}
              className={buttonClasses({ variant: "outline", size: "md" })}
            >
              Créditos
            </Link>
            <Button onClick={() => setDialogOpen(true)}>Novo alvo</Button>
          </>
        }
      />

      {assets.length === 0 ? (
        <EmptyState
          title="Nenhum alvo cadastrado"
          description="Cadastre o primeiro domínio, publique o registro TXT e confirme a posse para desbloquear as varreduras."
          action={<Button onClick={() => setDialogOpen(true)}>Novo alvo</Button>}
        />
      ) : (
        <div className="relative w-full min-w-0 max-w-full overflow-x-auto frame">
          <table aria-label="Tabela de alvos" className="w-full min-w-[860px] border-collapse text-left text-body text-alabaster-100">
            <thead className="border-b border-void-700 bg-void-900">
              <tr>
                <th scope="col" className={TH}>Alvo</th>
                <th scope="col" className={TH}>Tipo</th>
                <th scope="col" className={TH}>Posse</th>
                <th scope="col" className={TH}>Último run</th>
                <th scope="col" className={TH}>Severidade máx.</th>
                <th scope="col" className="w-28 px-4 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            {assets.map((asset) => {
              const copyStatus = copy?.id === asset.id ? copy.status : "idle";
              const verified = asset.verifiedAtIso !== null;

              return (
                <Fragment key={asset.id}>
                  <tbody
                    className={`border-b border-void-700/70 last:border-b-0 ${asset.id === createdId ? "fx-print" : ""}`}
                  >
                    <tr className="group transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 has-[a:focus-visible]:bg-void-850">
                      <td className="max-w-72 px-4 py-3.5 align-middle">
                        <Link
                          href={`/assets/${asset.id}` as Route}
                          title={asset.value}
                          className="block truncate font-mono text-body text-alabaster-100 after:absolute after:inset-0 focus-visible:outline-none focus-visible:underline focus-visible:decoration-ember focus-visible:underline-offset-4"
                        >
                          {asset.value}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <span className="whitespace-nowrap border border-void-700 px-1.5 py-[3px] font-mono text-micro uppercase text-alabaster-300">
                          {KIND_LABEL[asset.kind] ?? asset.kind}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <OwnershipBadge verified={verified} />
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        {asset.lastRun ? (
                          <span className="flex flex-col gap-0.5">
                            <span className="whitespace-nowrap text-micro text-alabaster-100">
                              {RUN_STATE_LABEL[asset.lastRun.state] ?? asset.lastRun.state}
                            </span>
                            <span className="whitespace-nowrap font-mono text-micro tabular-nums text-alabaster-400">
                              {asset.lastRun.startedAtLabel}
                            </span>
                          </span>
                        ) : (
                          <span className="text-micro text-alabaster-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        {asset.maxSeverity ? (
                          <SeverityBadge severity={asset.maxSeverity} />
                        ) : (
                          <span className="text-micro text-alabaster-400">—</span>
                        )}
                      </td>
                      <td className="relative z-10 px-4 py-3.5 text-right align-middle">
                        <div className="inline-flex items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => setPendingDelete({ id: asset.id, value: asset.value })}
                            aria-label={`Remover alvo ${asset.value}`}
                            className="inline-flex h-7 items-center border border-transparent px-2 font-mono text-micro uppercase text-alabaster-400 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:border-sev-critical/60 hover-fine:text-sev-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                          >
                            Remover
                          </button>
                          <Icon
                            name="arrow-right"
                            aria-hidden="true"
                            className="size-3.5 text-alabaster-400 transition-transform duration-(--motion-dur-2) ease-smooth group-hover-fine:translate-x-0.5"
                          />
                        </div>
                      </td>
                    </tr>

                    {verified ? null : (
                      <tr>
                        <td colSpan={6} className="px-4 pb-3.5 pt-0">
                          <div className="flex flex-wrap items-center gap-2 border border-void-700 bg-surface-base px-3 py-2">
                            <span className="font-mono text-micro uppercase text-alabaster-400">
                              Registro TXT
                            </span>
                            <code
                              className="min-w-0 flex-1 truncate font-mono text-micro text-alabaster-100 select-all"
                              title={txtRecord(asset.verifyToken)}
                            >
                              {txtRecord(asset.verifyToken)}
                            </code>
                            <button
                              type="button"
                              onClick={() => void handleCopyToken(asset)}
                              aria-label={`Copiar token TXT de ${asset.value}`}
                              className="inline-flex h-7 shrink-0 items-center border border-void-700 px-2.5 font-mono text-micro uppercase text-alabaster-300 transition-[color,background-color,transform] duration-(--motion-dur-1) ease-smooth active:scale-[0.98] hover-fine:border-line-ui hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
                            >
                              {copyStatus === "copied"
                                ? "Copiado"
                                : copyStatus === "failed"
                                  ? "Falhou"
                                  : "Copiar"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </Fragment>
              );
            })}
          </table>
        </div>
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
              className="font-mono text-micro uppercase text-alabaster-400"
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
              className="h-10 w-full border border-void-700 bg-void-850 px-3 font-sans text-body text-alabaster-100 transition-colors duration-(--motion-dur-2) hover-fine:border-line-ui focus-visible:border-ember focus-visible:outline-none"
            >
              <option value="domain">Domínio</option>
              <option value="ip">Endereço IP</option>
            </select>
          </div>

          <Field
            ref={targetInputRef}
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

      <DeleteAssetDialog
        asset={pendingDelete}
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onDeleted={(removedId) => {
          setAssets((previous) => previous.filter((item) => item.id !== removedId));
          setPendingDelete(null);
          router.refresh();
        }}
      />
    </div>
  );
}
