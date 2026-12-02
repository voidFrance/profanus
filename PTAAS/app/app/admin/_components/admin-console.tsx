"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorNotice } from "@/app/(app)/_components/console-states";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { BtnIcon, Button, buttonClasses } from "@/components/ui/button";
import { formatUtc } from "@/lib/queries/format";
import { isAdminOverviewData, type AdminOverviewData } from "../_lib/format";
import { CreditAdjustmentForm } from "./credit-adjustment-form";
import { OverviewStrip } from "./overview-strip";
import { RunsByStateCard } from "./runs-by-state-card";

interface OverviewErrorState {
  status: number | null;
  message: string;
}

type OverviewFetchResult =
  | { ok: true; data: AdminOverviewData }
  | { ok: false; status: number | null; message: string };

let inFlightOverview: Promise<OverviewFetchResult> | null = null;

function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const seconds = Number(trimmed);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

function fetchAdminOverview(options?: {
  force?: boolean | undefined;
}): Promise<OverviewFetchResult> {
  const force = options?.force === true;

  if (!force && inFlightOverview !== null) {
    return inFlightOverview;
  }

  const request = (async (): Promise<OverviewFetchResult> => {
    try {
      const response = await fetch("/api/admin/overview", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
        },
      });

      if (response.status === 401) {
        return {
          ok: false,
          status: 401,
          message:
            "Sua sessão expirou. Entre novamente para acessar o painel de operação.",
        };
      }

      if (response.status === 403) {
        return {
          ok: false,
          status: 403,
          message:
            "Esta conta não possui permissão de operador do sistema para ler a visão geral.",
        };
      }

      if (response.status === 429) {
        const retryAfter = parseRetryAfterSeconds(
          response.headers.get("retry-after"),
        );
        return {
          ok: false,
          status: 429,
          message:
            retryAfter !== null
              ? `Limite de consultas atingido. Aguarde ${retryAfter}s antes de atualizar novamente.`
              : "Limite de consultas atingido. Aguarde antes de atualizar novamente.",
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          message:
            "O servidor retornou um erro ao consultar a visão geral do sistema. Tente novamente.",
        };
      }

      const body: unknown = await response.json().catch(() => null);

      if (!isAdminOverviewData(body)) {
        return {
          ok: false,
          status: response.status,
          message:
            "A resposta da visão geral chegou em formato inválido. Tente atualizar novamente.",
        };
      }

      return { ok: true, data: body };
    } catch {
      return {
        ok: false,
        status: null,
        message:
          "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.",
      };
    }
  })();

  if (force) {
    return request;
  }

  const tracked = request.finally(() => {
    if (inFlightOverview === tracked) {
      inFlightOverview = null;
    }
  });

  inFlightOverview = tracked;
  return tracked;
}

export function AdminConsole() {
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewError, setOverviewError] =
    useState<OverviewErrorState | null>(null);

  const mountedRef = useRef(false);
  const overviewRef = useRef<AdminOverviewData | null>(null);
  const requestSeqRef = useRef(0);

  const loadOverview = useCallback(async (mode: "initial" | "refresh") => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;

    if (mode === "initial" || overviewRef.current === null) {
      setLoading(true);
      setRefreshing(false);
    } else {
      setRefreshing(true);
    }

    if (mode === "refresh") {
      setOverviewError(null);
    }

    const result = await fetchAdminOverview({ force: mode === "refresh" });

    if (!mountedRef.current || requestSeqRef.current !== seq) {
      return;
    }

    if (result.ok) {
      overviewRef.current = result.data;
      setOverview(result.data);
      setOverviewError(null);
    } else {
      setOverviewError({
        status: result.status,
        message: result.message,
      });
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadOverview("initial");
    return () => {
      mountedRef.current = false;
    };
  }, [loadOverview]);

  const headerMeta = (
    <span className="flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
      <span>MODO OPERADOR</span>
      {overview ? (
        <>
          <span aria-hidden="true" className="hidden text-void-600 sm:inline">
            ·
          </span>
          <span>
            ATUALIZADO{" "}
            <time dateTime={overview.generatedAt}>
              {formatUtc(overview.generatedAt)}
            </time>
          </span>
        </>
      ) : null}
    </span>
  );

  const showOverviewPanels = loading || overview !== null;
  const hideSplitForAuth =
    (overviewError?.status === 401 || overviewError?.status === 403) &&
    overview === null;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/dashboard", label: "Voltar ao console" }}
        title="PAINEL DE OPERAÇÃO"
        description="Leitura do sistema e ajuste auditado de créditos."
        meta={headerMeta}
        action={
          <Button
            variant="outline"
            size="md"
            loading={loading || refreshing}
            onClick={() => void loadOverview("refresh")}
          >
            <BtnIcon name="refresh" />
            Atualizar
          </Button>
        }
      />

      <div role="status" aria-live="polite" className="sr-only">
        {refreshing ? "Atualizando visão geral do sistema." : ""}
      </div>

      {overviewError !== null ? (
        overviewError.status === 401 ? (
          <ErrorNotice
            title="Sessão expirada"
            description={overviewError.message}
            action={
              <Link
                href="/login"
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                Entrar novamente
              </Link>
            }
          />
        ) : overviewError.status === 403 ? (
          <ErrorNotice
            title="Acesso negado"
            description={overviewError.message}
            onRetry={() => void loadOverview("refresh")}
          />
        ) : (
          <ErrorNotice
            title="Não foi possível carregar a visão geral"
            description={overviewError.message}
            onRetry={() => void loadOverview("refresh")}
          />
        )
      ) : null}

      {showOverviewPanels ? (
        <OverviewStrip
          overview={overview}
          loading={loading}
          refreshing={refreshing}
        />
      ) : null}

      {!hideSplitForAuth ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {showOverviewPanels ? (
            <div className="min-w-0 lg:col-span-4">
              <RunsByStateCard
                runsByState={overview?.runsByState ?? null}
                loading={loading && overview === null}
              />
            </div>
          ) : null}

          <div
            className={
              showOverviewPanels
                ? "min-w-0 lg:col-span-8"
                : "min-w-0 lg:col-span-12"
            }
          >
            <CreditAdjustmentForm
              onAdjusted={() => loadOverview("refresh")}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
