"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorNotice } from "@/app/(app)/_components/console-states";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { BtnIcon, Button, buttonClasses } from "@/components/ui/button";
import { formatUtc } from "@/lib/queries/format";
import {
  formatInt,
  isAdminOrgsPageData,
  isAdminOverviewData,
  isAdminRunsPageData,
  isQueueStale,
  type AdminOrgListItem,
  type AdminOverviewData,
  type AdminRunListItem,
} from "../_lib/format";
import { CreditAdjustmentForm } from "./credit-adjustment-form";
import { OrgDetailDialog } from "./org-detail-dialog";
import { OrgsCrmPanel } from "./orgs-crm-panel";
import { OverviewStrip } from "./overview-strip";
import { RunsByStateCard } from "./runs-by-state-card";
import { RunsQueuePanel } from "./runs-queue-panel";

type AdminTab = "orgs" | "queue" | "credits";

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
        headers: { Accept: "application/json" },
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
  const [activeTab, setActiveTab] = useState<AdminTab>("orgs");

  // Overview state
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewError, setOverviewError] =
    useState<OverviewErrorState | null>(null);

  // Orgs CRM state
  const [orgs, setOrgs] = useState<AdminOrgListItem[]>([]);
  const [orgsCursor, setOrgsCursor] = useState<string | null>(null);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [loadingMoreOrgs, setLoadingMoreOrgs] = useState(false);
  const [orgsError, setOrgsError] = useState<string | null>(null);

  // Runs queue state
  const [runs, setRuns] = useState<AdminRunListItem[]>([]);
  const [runsCursor, setRunsCursor] = useState<string | null>(null);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [loadingMoreRuns, setLoadingMoreRuns] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [queueFilterOrg, setQueueFilterOrg] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // CRM modal + credit preselect
  const [detailOrgId, setDetailOrgId] = useState<string | null>(null);
  const [detailOrgNameHint, setDetailOrgNameHint] = useState<string | undefined>(
    undefined,
  );
  const [selectedCreditOrgId, setSelectedCreditOrgId] = useState<string>("");

  const mountedRef = useRef(false);
  const overviewRef = useRef<AdminOverviewData | null>(null);
  const requestSeqRef = useRef(0);

  const loadOverview = useCallback(async (mode: "initial" | "refresh") => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;

    if (mode === "initial" || overviewRef.current === null) {
      setLoadingOverview(true);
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

    setLoadingOverview(false);
    setRefreshing(false);
  }, []);

  const loadOrgs = useCallback(
    async (opts: { cursor?: string | null; append?: boolean } = {}) => {
      const append = opts.append === true;
      if (append) setLoadingMoreOrgs(true);
      else setLoadingOrgs(true);
      setOrgsError(null);

      try {
        const params = new URLSearchParams({ limit: "200" });
        if (opts.cursor) params.set("cursor", opts.cursor);
        const res = await fetch(`/api/admin/orgs?${params.toString()}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          if (mountedRef.current) {
            setOrgsError(`Erro ao consultar organizações (HTTP ${res.status}).`);
          }
          return;
        }
        const body: unknown = await res.json().catch(() => null);
        if (!isAdminOrgsPageData(body)) {
          if (mountedRef.current) {
            setOrgsError("Formato inválido ao ler lista de organizações.");
          }
          return;
        }
        if (mountedRef.current) {
          setOrgs((prev) => {
            if (!append) return body.items;
            const seen = new Set(prev.map((o) => o.id));
            return [...prev, ...body.items.filter((o) => !seen.has(o.id))];
          });
          setOrgsCursor(body.nextCursor);
        }
      } catch {
        if (mountedRef.current) {
          setOrgsError("Falha de conexão ao carregar organizações.");
        }
      } finally {
        if (mountedRef.current) {
          setLoadingOrgs(false);
          setLoadingMoreOrgs(false);
        }
      }
    },
    [],
  );

  const loadRuns = useCallback(
    async (
      opts: {
        cursor?: string | null;
        append?: boolean;
        orgId?: string | null;
      } = {},
    ) => {
      const append = opts.append === true;
      if (append) setLoadingMoreRuns(true);
      else setLoadingRuns(true);
      setRunsError(null);

      try {
        const params = new URLSearchParams({ limit: "100" });
        if (opts.orgId) params.set("orgId", opts.orgId);
        if (opts.cursor) params.set("cursor", opts.cursor);
        const res = await fetch(`/api/admin/runs?${params.toString()}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          if (mountedRef.current) {
            setRunsError(`Erro ao consultar fila de varreduras (HTTP ${res.status}).`);
          }
          return;
        }
        const body: unknown = await res.json().catch(() => null);
        if (!isAdminRunsPageData(body)) {
          if (mountedRef.current) {
            setRunsError("Formato inválido ao ler fila de varreduras.");
          }
          return;
        }
        if (mountedRef.current) {
          setRuns((prev) => {
            if (!append) return body.items;
            const seen = new Set(prev.map((r) => r.id));
            return [...prev, ...body.items.filter((r) => !seen.has(r.id))];
          });
          setRunsCursor(body.nextCursor);
        }
      } catch {
        if (mountedRef.current) {
          setRunsError("Falha de conexão ao carregar fila de varreduras.");
        }
      } finally {
        if (mountedRef.current) {
          setLoadingRuns(false);
          setLoadingMoreRuns(false);
        }
      }
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadOverview("refresh"),
      loadOrgs(),
      loadRuns({ orgId: queueFilterOrg?.id ?? null }),
    ]);
  }, [loadOverview, loadOrgs, loadRuns, queueFilterOrg]);

  useEffect(() => {
    mountedRef.current = true;
    void loadOverview("initial");
    void loadOrgs();
    void loadRuns();
    return () => {
      mountedRef.current = false;
    };
  }, [loadOverview, loadOrgs, loadRuns]);

  const activeQueueOrgIds = useMemo(
    () => new Set(runs.map((r) => r.orgId)),
    [runs],
  );

  const handleOpenOrg = useCallback((org: AdminOrgListItem) => {
    setDetailOrgNameHint(org.name);
    setDetailOrgId(org.id);
  }, []);

  const handleOpenOrgId = useCallback(
    (orgId: string) => {
      const found = orgs.find((o) => o.id === orgId);
      setDetailOrgNameHint(found?.name);
      setDetailOrgId(orgId);
    },
    [orgs],
  );

  const handleAdjustCredits = useCallback((orgId: string) => {
    setSelectedCreditOrgId(orgId);
    setActiveTab("credits");
  }, []);

  const handleFilterQueue = useCallback(
    (org: { id: string; name: string }) => {
      setQueueFilterOrg(org);
      setActiveTab("queue");
      void loadRuns({ orgId: org.id });
    },
    [loadRuns],
  );

  const handleClearQueueFilter = useCallback(() => {
    setQueueFilterOrg(null);
    void loadRuns({ orgId: null });
  }, [loadRuns]);

  const staleQueue =
    overview !== null && isQueueStale(overview.oldestPendingSeconds);

  const headerMeta = (
    <span className="flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
      <span>CRM · MODO OPERADOR</span>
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

  const showOverviewPanels = loadingOverview || overview !== null;
  const hideSplitForAuth =
    (overviewError?.status === 401 || overviewError?.status === 403) &&
    overview === null;

  const isAnyBusy = loadingOverview || refreshing;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/dashboard", label: "Voltar ao console" }}
        title="PAINEL DE OPERAÇÃO"
        description="CRM de clientes, fila de varreduras em tempo real e ajuste auditado de créditos."
        meta={headerMeta}
        action={
          <Button
            variant="outline"
            size="md"
            loading={isAnyBusy}
            onClick={() => void refreshAll()}
          >
            <BtnIcon name="refresh" />
            Atualizar
          </Button>
        }
      />

      <div role="status" aria-live="polite" className="sr-only">
        {refreshing ? "Atualizando painel de operação." : ""}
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
            onRetry={() => void refreshAll()}
          />
        ) : (
          <ErrorNotice
            title="Não foi possível carregar a visão geral"
            description={overviewError.message}
            onRetry={() => void refreshAll()}
          />
        )
      ) : null}

      {showOverviewPanels ? (
        <OverviewStrip
          overview={overview}
          loading={loadingOverview}
          refreshing={refreshing}
        />
      ) : null}

      {!hideSplitForAuth ? (
        <>
          {/* Navegação operacional CRM */}
          <nav
            aria-label="Seções do painel admin"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 pb-3"
          >
            <div className="flex flex-wrap gap-1.5" role="tablist">
              {(
                [
                  {
                    id: "orgs",
                    label: "CLIENTES",
                    count: overview?.orgs ?? orgs.length,
                    alert: false,
                  },
                  {
                    id: "queue",
                    label: "FILA DE RUNS",
                    count: runs.length,
                    alert: staleQueue,
                  },
                  {
                    id: "credits",
                    label: "CRÉDITOS",
                    count: null,
                    alert: false,
                  },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={[
                      "inline-flex h-10 cursor-pointer items-center gap-2 border px-4 font-mono text-micro font-semibold uppercase tabular-nums transition-colors duration-(--motion-dur-1) ease-out",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot",
                      active
                        ? "border-ember bg-ember-wash text-alabaster-100"
                        : "border-void-700 bg-void-900 text-alabaster-400 hover-fine:border-line-ui hover-fine:text-alabaster-100",
                    ].join(" ")}
                  >
                    {tab.alert ? (
                      <span
                        aria-hidden="true"
                        className="size-1.5 shrink-0 bg-ember"
                      />
                    ) : null}
                    <span>{tab.label}</span>
                    {tab.count !== null ? (
                      <span
                        className={
                          active
                            ? "text-ember-text"
                            : tab.id === "queue" && tab.count > 0
                              ? "text-state-running"
                              : "text-text-meta"
                        }
                      >
                        {formatInt(tab.count)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </nav>

          {activeTab === "orgs" ? (
            <OrgsCrmPanel
              orgs={orgs}
              loading={loadingOrgs}
              loadingMore={loadingMoreOrgs}
              hasMore={orgsCursor !== null}
              error={orgsError}
              activeQueueOrgIds={activeQueueOrgIds}
              onLoadMore={() => {
                if (orgsCursor) void loadOrgs({ cursor: orgsCursor, append: true });
              }}
              onRetry={() => void loadOrgs()}
              onOpenOrg={handleOpenOrg}
              onAdjustCredits={(org) => handleAdjustCredits(org.id)}
            />
          ) : null}

          {activeTab === "queue" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              {showOverviewPanels ? (
                <div className="min-w-0 lg:col-span-4">
                  <RunsByStateCard
                    runsByState={overview?.runsByState ?? null}
                    loading={loadingOverview && overview === null}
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
                <RunsQueuePanel
                  runs={runs}
                  loading={loadingRuns}
                  loadingMore={loadingMoreRuns}
                  hasMore={runsCursor !== null}
                  error={runsError}
                  filterOrg={queueFilterOrg}
                  onClearFilter={handleClearQueueFilter}
                  onLoadMore={() => {
                    if (runsCursor) {
                      void loadRuns({
                        cursor: runsCursor,
                        append: true,
                        orgId: queueFilterOrg?.id ?? null,
                      });
                    }
                  }}
                  onRetry={() =>
                    void loadRuns({ orgId: queueFilterOrg?.id ?? null })
                  }
                  onOpenOrgId={handleOpenOrgId}
                />
              </div>
            </div>
          ) : null}

          {activeTab === "credits" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              {showOverviewPanels ? (
                <div className="min-w-0 lg:col-span-4">
                  <RunsByStateCard
                    runsByState={overview?.runsByState ?? null}
                    loading={loadingOverview && overview === null}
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
                  orgs={orgs}
                  selectedOrgId={selectedCreditOrgId}
                  onSelectOrg={setSelectedCreditOrgId}
                  onAdjusted={() => refreshAll()}
                />
              </div>
            </div>
          ) : null}

          <OrgDetailDialog
            orgId={detailOrgId}
            orgNameHint={detailOrgNameHint}
            onClose={() => setDetailOrgId(null)}
            onAdjustCredits={handleAdjustCredits}
            onFilterQueue={handleFilterQueue}
          />
        </>
      ) : null}
    </div>
  );
}
