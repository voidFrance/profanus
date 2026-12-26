"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { csrfHeaders } from "../csrf";

type EndpointCategory = "api" | "auth" | "admin" | "graphql" | "reset" | "page";

interface DiscoveredEndpoint {
  path: string;
  category: EndpointCategory;
  source: string;
}

interface DiscoverResponse {
  host?: string;
  scannedAt?: string;
  stats?: { pagesFetched: number; jsFetched: number };
  endpoints?: DiscoveredEndpoint[];
  code?: string;
  message?: string;
}

interface AuthApiError {
  code?: string;
  message?: string;
  acceptAt?: string;
}

const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

const CAT_LABEL: Record<EndpointCategory, string> = {
  api: "API",
  auth: "Auth",
  admin: "Admin",
  graphql: "GraphQL",
  reset: "Reset",
  page: "Página",
};

function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 flex size-4 shrink-0 items-center justify-center border transition-colors duration-(--motion-dur-1) ease-smooth ${
        checked
          ? "border-ember bg-ember text-on-ember"
          : "border-line-ui bg-void-950 text-transparent"
      }`}
    >
      <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M2.2 6.3 4.8 8.9 9.8 3.2" strokeLinecap="square" strokeLinejoin="miter" />
      </svg>
    </span>
  );
}

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AuthorizationModal({
  assetId,
  assetValue,
  isVerified,
  hasActiveAuth,
}: {
  assetId: string;
  assetValue: string;
  isVerified: boolean;
  hasActiveAuth: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Etapa 1: descoberta de endpoints
  const [discoverState, setDiscoverState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverCode, setDiscoverCode] = useState<string | null>(null);
  const [endpoints, setEndpoints] = useState<DiscoveredEndpoint[]>([]);
  const [stats, setStats] = useState<{ pagesFetched: number; jsFetched: number } | null>(null);

  // Etapa 2: formulário de autorização
  const [methods, setMethods] = useState<string[]>(["GET", "HEAD"]);
  const [maxRps, setMaxRps] = useState(5);
  const [windowFrom, setWindowFrom] = useState(() => toLocalInput(new Date()));
  const [windowTo, setWindowTo] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86400_000)));
  const [exclusionsText, setExclusionsText] = useState("");
  const [declaredPowers, setDeclaredPowers] = useState(false);
  const [notifiedProvider, setNotifiedProvider] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitCode, setSubmitCode] = useState<string | null>(null);
  const [acceptAt, setAcceptAt] = useState<string | null>(null);

  const runDiscovery = async () => {
    setDiscoverState("loading");
    setDiscoverError(null);
    setDiscoverCode(null);
    try {
      const response = await fetch(`/api/assets/${encodeURIComponent(assetId)}/discover`, {
        method: "POST",
        credentials: "same-origin",
        headers: { ...csrfHeaders() },
      });
      const body = (await response.json().catch(() => null)) as DiscoverResponse | null;
      if (!response.ok) {
        setDiscoverState("error");
        setDiscoverCode(body?.code ?? null);
        setDiscoverError(body?.message ?? "Não foi possível mapear os endpoints agora.");
        return;
      }
      setEndpoints(body?.endpoints ?? []);
      setStats(body?.stats ?? null);
      setDiscoverState("done");
    } catch {
      setDiscoverState("error");
      setDiscoverError("Sem conexão para fazer a descoberta de endpoints.");
    }
  };

  useEffect(() => {
    if (!open) return;
    setWindowFrom(toLocalInput(new Date()));
    setWindowTo(toLocalInput(new Date(Date.now() + 7 * 86400_000)));
    setSubmitError(null);
    setSubmitCode(null);
    setAcceptAt(null);
    if (isVerified && discoverState === "idle") {
      void runDiscovery();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleMethod = (m: string) => {
    setMethods((prev) =>
      prev.includes(m) ? prev.filter((item) => item !== m) : [...prev, m],
    );
  };

  const parsedExclusions = exclusionsText
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);

  const toggleExclusion = (path: string) => {
    const current = new Set(parsedExclusions);
    if (current.has(path)) {
      current.delete(path);
    } else {
      current.add(path);
    }
    setExclusionsText([...current].join("\n"));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setSubmitCode(null);
    setAcceptAt(null);

    if (methods.length === 0) {
      setSubmitError("Selecione ao menos um método HTTP permitido.");
      return;
    }
    if (!declaredPowers) {
      setSubmitError(
        "Confirme a declaração de autorização expressa para liberar os testes neste sistema.",
      );
      return;
    }

    const fromDate = new Date(windowFrom);
    const toDate = new Date(windowTo);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      setSubmitError("Informe uma janela de data/hora válida.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/assets/${encodeURIComponent(assetId)}/authorization`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...csrfHeaders(),
        },
        body: JSON.stringify({
          declaredPowers,
          notifiedProvider,
          methods,
          maxRps: Math.max(1, Math.min(100, Math.round(Number(maxRps) || 5))),
          windowFrom: fromDate.toISOString(),
          windowTo: toDate.toISOString(),
          exclusions: [...new Set(parsedExclusions)],
        }),
      });
      const body = (await response.json().catch(() => null)) as AuthApiError | null;
      if (!response.ok) {
        setSubmitCode(body?.code ?? null);
        setAcceptAt(body?.acceptAt ?? null);
        setSubmitError(body?.message ?? "Não foi possível registrar a autorização.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setSubmitError("Sem conexão com o servidor. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        variant={hasActiveAuth ? "outline" : "primary"}
        size="sm"
        onClick={() => setOpen(true)}
      >
        {hasActiveAuth ? "Atualizar autorização" : "Declarar autorização"}
      </Button>

      <Dialog
        open={open}
        onClose={() => {
          if (!submitting) setOpen(false);
        }}
        title="Autorizar testes neste sistema"
        panelClassName="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
          <p className="text-micro text-alabaster-300">
            Alvo: <code className="font-mono text-alabaster-100">{assetValue}</code>. Antes de
            confirmar, mapeamos os endpoints públicos expostos para que você revise o escopo e defina
            eventuais exclusões.
          </p>

          {/* Etapa 1: Varredura de endpoints */}
          <section className="border border-void-700 bg-void-950 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="font-mono text-micro font-semibold uppercase text-alabaster-100">
                  1. Descoberta de endpoints
                </h3>
                <p className="mt-0.5 text-micro text-alabaster-400">
                  {discoverState === "loading"
                    ? "Varrendo /, robots.txt, sitemap.xml e bundles JS públicos…"
                    : discoverState === "done"
                      ? `${endpoints.length} rota(s) encontrada(s)${stats ? ` (${stats.pagesFetched} páginas, ${stats.jsFetched} JS)` : ""}. Clique para excluir da varredura.`
                      : "Mapeamento passivo somente leitura (GET) antes da autorização."}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={discoverState === "loading"}
                onClick={() => void runDiscovery()}
                disabled={!isVerified}
              >
                {discoverState === "done" ? "Reescanear" : "Varrer endpoints"}
              </Button>
            </div>

            {!isVerified ? (
              <p className="mt-3 border border-void-700 px-3 py-2 text-micro text-alabaster-300">
                Comprove a posse do domínio antes de executar a descoberta automática de endpoints.
              </p>
            ) : null}

            {discoverState === "error" && discoverError ? (
              <p role="alert" className="mt-3 border border-sev-critical/50 px-3 py-2 text-micro text-sev-critical">
                {discoverError}
                {discoverCode === "ownership_unproven" ? " Verifique o domínio acima e tente novamente." : ""}
              </p>
            ) : null}

            {discoverState === "done" && endpoints.length > 0 ? (
              <ul className="mt-3 max-h-44 space-y-1 overflow-y-auto border-t border-void-700 pt-3">
                {endpoints.map((ep) => {
                  const excluded = parsedExclusions.includes(ep.path);
                  return (
                    <li key={ep.path} className="flex items-center justify-between gap-2 text-micro">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-0.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ember">
                        <input
                          type="checkbox"
                          checked={excluded}
                          onChange={() => toggleExclusion(ep.path)}
                          className="sr-only"
                        />
                        <CheckBox checked={excluded} />
                        <span className="shrink-0 border border-void-700 px-1.5 py-0.5 font-mono uppercase text-alabaster-400">
                          {CAT_LABEL[ep.category]}
                        </span>
                        <code className={`truncate font-mono ${excluded ? "text-alabaster-500 line-through" : "text-alabaster-100"}`}>
                          {ep.path}
                        </code>
                      </label>
                      <span className="shrink-0 font-mono text-alabaster-500">
                        {excluded ? "excluído" : ep.source}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {discoverState === "done" && endpoints.length === 0 ? (
              <p className="mt-3 border-t border-void-700 pt-2 text-micro text-alabaster-400">
                Nenhuma rota adicional encontrada nos arquivos públicos. Você ainda pode informar
                exclusões manualmente abaixo.
              </p>
            ) : null}
          </section>

          {/* Etapa 2: Escopo e permissões */}
          <section className="space-y-4">
            <h3 className="font-mono text-micro font-semibold uppercase text-alabaster-100">
              2. Escopo e janela autorizada
            </h3>

            <fieldset>
              <legend className="text-micro font-medium text-alabaster-400">Métodos HTTP permitidos</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {HTTP_METHODS.map((m) => {
                  const active = methods.includes(m);
                  return (
                    <label
                      key={m}
                      className={`inline-flex h-8 cursor-pointer items-center gap-1.5 border px-2.5 font-mono text-micro transition-colors ${
                        active
                          ? "border-ember bg-ember-wash text-alabaster-100"
                          : "border-void-700 bg-void-900 text-alabaster-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleMethod(m)}
                        className="sr-only"
                      />
                      {m}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block text-micro text-alabaster-400">
                Início da janela
                <input
                  type="datetime-local"
                  value={windowFrom}
                  onChange={(e) => setWindowFrom(e.target.value)}
                  className="mt-1 h-9 w-full border border-void-700 bg-void-950 px-2 font-mono text-micro text-alabaster-100 focus-visible:border-ember focus-visible:outline-none"
                  required
                />
              </label>
              <label className="block text-micro text-alabaster-400">
                Fim da janela
                <input
                  type="datetime-local"
                  value={windowTo}
                  onChange={(e) => setWindowTo(e.target.value)}
                  className="mt-1 h-9 w-full border border-void-700 bg-void-950 px-2 font-mono text-micro text-alabaster-100 focus-visible:border-ember focus-visible:outline-none"
                  required
                />
              </label>
              <label className="block text-micro text-alabaster-400">
                Taxa máx. (req/s)
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxRps}
                  onChange={(e) => setMaxRps(Number(e.target.value))}
                  className="mt-1 h-9 w-full border border-void-700 bg-void-950 px-2 font-mono text-micro text-alabaster-100 focus-visible:border-ember focus-visible:outline-none"
                  required
                />
              </label>
            </div>

            <label className="block text-micro text-alabaster-400">
              Caminhos excluídos (um por linha — ex.: /logout, /api/webhooks)
              <textarea
                rows={3}
                value={exclusionsText}
                onChange={(e) => setExclusionsText(e.target.value)}
                placeholder="/logout&#10;/api/billing/charge"
                className="mt-1 w-full border border-void-700 bg-void-950 px-3 py-2 font-mono text-micro text-alabaster-100 focus-visible:border-ember focus-visible:outline-none"
              />
            </label>
          </section>

          {/* Etapa 3: Declaração expressa de permissão */}
          <section className="space-y-3 border-t border-void-700 pt-4">
            <label className="flex cursor-pointer items-start gap-3 border border-void-700 bg-void-950 px-3.5 py-3 transition-colors duration-(--motion-dur-1) ease-smooth has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ember hover-fine:border-line-ui">
              <input
                type="checkbox"
                checked={declaredPowers}
                onChange={(e) => setDeclaredPowers(e.target.checked)}
                className="sr-only"
                required
              />
              <CheckBox checked={declaredPowers} />
              <span className="text-micro leading-relaxed text-alabaster-200">
                Declaro que sou proprietário ou representante legalmente autorizado deste sistema e{" "}
                <strong className="font-semibold text-alabaster-100">
                  concedo permissão expressa
                </strong>{" "}
                para que o Profanus realize testes de segurança autorizados dentro do escopo, dos
                métodos e da janela definidos acima, em conformidade com os{" "}
                <Link href="/termos" target="_blank" className="text-ember-text underline underline-offset-4">
                  Termos de Uso
                </Link>
                .
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 px-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ember">
              <input
                type="checkbox"
                checked={notifiedProvider}
                onChange={(e) => setNotifiedProvider(e.target.checked)}
                className="sr-only"
              />
              <CheckBox checked={notifiedProvider} />
              <span className="text-micro leading-relaxed text-alabaster-400">
                Confirmo que o provedor de hospedagem/nuvem aplicável foi notificado sobre o teste
                (quando exigido contratualmente).
              </span>
            </label>
          </section>

          {submitError ? (
            <div role="alert" className="space-y-2 border border-sev-critical/50 bg-void-950 px-3 py-2.5 text-micro text-sev-critical">
              <p>{submitError}</p>
              {submitCode === "consent_required" ? (
                <Link
                  href={(acceptAt ?? "/termos") as Route}
                  className={buttonClasses({ variant: "outline", size: "sm" })}
                >
                  Aceitar termos vigentes
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-void-700 pt-4">
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" loading={submitting} disabled={!declaredPowers}>
              Confirmar autorização
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
