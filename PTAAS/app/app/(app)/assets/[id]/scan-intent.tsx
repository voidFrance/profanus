"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { csrfHeaders } from "../csrf";

const CLASSES = [
  { id: "public", label: "Superfície pública", hint: "Exposição aberta, sem conta.", badge: "" },
  { id: "login", label: "Login", hint: "Enumeração e limite de tentativas.", badge: "" },
  { id: "reset", label: "Recuperação de senha", hint: "Fluxo de esqueci a senha.", badge: "" },
  { id: "graphql", label: "GraphQL", hint: "Introspecção e autorização da API.", badge: "" },
  { id: "admin", label: "Área de admin", hint: "Páginas restritas a administradores.", badge: "1 conta" },
  { id: "write", label: "Escrita", hint: "POST com mass assignment / campo indevido.", badge: "1 conta" },
  { id: "idor", label: "IDOR", hint: "Recurso de uma conta acessado por outra.", badge: "2 contas" },
  { id: "race", label: "Corrida", hint: "Requisições paralelas / TOCTOU.", badge: "" },
] as const;

type ClassId = (typeof CLASSES)[number]["id"];
type ProfileId = "quick" | "standard" | "deep" | "avulso";

interface ProfilePreset {
  id: ProfileId;
  label: string;
  tag: string;
  credits: number;
  summary: string;
  scopeNote: string;
  classes: readonly ClassId[];
}

const PROFILES: readonly ProfilePreset[] = [
  {
    id: "quick",
    label: "Rápida",
    tag: "Pós-deploy",
    credits: 5,
    summary: "Superfície pública, rotas abertas e checagem rápida sem credenciais.",
    scopeNote: "1 classe pronta",
    classes: ["public"],
  },
  {
    id: "standard",
    label: "Padrão",
    tag: "Recomendado",
    credits: 15,
    summary: "Superfície pública + autenticação (login e recuperação de senha).",
    scopeNote: "3 classes prontas",
    classes: ["public", "login", "reset"],
  },
  {
    id: "deep",
    label: "Profunda",
    tag: "Completa",
    credits: 40,
    summary: "Todas as 8 classes: IDOR, admin, escrita, corrida, GraphQL e agentes IA.",
    scopeNote: "8 classes prontas",
    classes: ["public", "idor", "admin", "graphql", "reset", "login", "write", "race"],
  },
  {
    id: "avulso",
    label: "Teste avulso",
    tag: "Pontual",
    credits: 50,
    summary: "Rodada direta focada em redirect externo, XSS, erro de BD, SSRF e LFI.",
    scopeNote: "Sem headers/cookie/CVE",
    classes: ["public"],
  },
];

interface Account {
  name: string;
  role: string;
  id: string;
  username: string;
  password: string;
  loginUrl: string;
  markerUrl: string;
  marker: string;
  capture: string;
}

const EMPTY: Account = {
  name: "",
  role: "user",
  id: "",
  username: "",
  password: "",
  loginUrl: "/login",
  markerUrl: "/api/me",
  marker: "",
  capture: "cookie",
};

const FIELD =
  "mt-1.5 h-10 w-full rounded-none border border-void-700 bg-void-950 px-3 font-mono text-body text-alabaster-100 " +
  "transition-colors duration-(--motion-dur-1) ease-smooth placeholder:text-alabaster-400/60 " +
  "hover-fine:border-line-ui focus-visible:border-ember focus-visible:outline-none";

const LABEL = "block font-mono text-micro uppercase text-alabaster-400";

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

function sameClasses(a: readonly ClassId[], b: readonly ClassId[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((item) => set.has(item));
}

function AccountFields({
  title,
  account,
  onChange,
}: {
  title: string;
  account: Account;
  onChange: (next: Account) => void;
}) {
  const set = (key: keyof Account) => (event: ChangeEvent<HTMLInputElement>) =>
    onChange({ ...account, [key]: event.target.value });
  return (
    <fieldset className="border border-void-700 bg-void-900/40 p-4">
      <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
        {title}
      </legend>
      <p className="text-micro text-alabaster-400">
        Use uma conta criada para o teste. Não coloque a senha de um cliente final.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <label className={LABEL}>
          Nome
          <input className={FIELD} value={account.name} onChange={set("name")} autoComplete="off" />
        </label>
        <label className={LABEL}>
          Papel
          <input className={FIELD} value={account.role} onChange={set("role")} autoComplete="off" />
        </label>
        <label className={LABEL}>
          Id na sua app
          <input className={FIELD} value={account.id} onChange={set("id")} autoComplete="off" />
        </label>
        <label className={LABEL}>
          Usuário
          <input className={FIELD} value={account.username} onChange={set("username")} autoComplete="off" />
        </label>
        <label className={LABEL}>
          Senha
          <input
            className={FIELD}
            type="password"
            value={account.password}
            onChange={set("password")}
            autoComplete="new-password"
          />
        </label>
        <label className={LABEL}>
          URL de login
          <input className={FIELD} value={account.loginUrl} onChange={set("loginUrl")} autoComplete="off" />
        </label>
        <label className={LABEL}>
          URL do perfil
          <input className={FIELD} value={account.markerUrl} onChange={set("markerUrl")} autoComplete="off" />
        </label>
        <label className={LABEL}>
          Frase exclusiva desse perfil
          <input className={FIELD} value={account.marker} onChange={set("marker")} autoComplete="off" />
        </label>
      </div>
    </fieldset>
  );
}

export function ScanIntent({
  assetId,
  onRequestReverify,
}: {
  assetId: string;
  onRequestReverify?: () => void;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileId>("standard");
  const [classes, setClasses] = useState<ClassId[]>(["public", "login", "reset"]);
  const [alice, setAlice] = useState<Account>({ ...EMPTY, name: "alice", role: "user" });
  const [bruno, setBruno] = useState<Account>({ ...EMPTY, name: "bruno", role: "admin" });
  const [idorUrl, setIdorUrl] = useState("/api/users/{id}");
  const [adminUrl, setAdminUrl] = useState("/admin");
  const [adminMarker, setAdminMarker] = useState("");
  const [graphqlUrl, setGraphqlUrl] = useState("/graphql");
  const [resetUrl, setResetUrl] = useState("/forgot");
  const [loginUrl, setLoginUrl] = useState("/login");
  const [postUrl, setPostUrl] = useState("/api/me");
  const [postBody, setPostBody] = useState("nickname=teste");
  const [postField, setPostField] = useState("role");
  const [postValue, setPostValue] = useState("admin");
  const [raceUrl, setRaceUrl] = useState("/api/credit");
  const [raceState, setRaceState] = useState("/api/balance");
  const [raceBody, setRaceBody] = useState("amount=1");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [acceptAt, setAcceptAt] = useState<string | null>(null);
  const [genState, setGenState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [genSource, setGenSource] = useState<"4devs" | "local" | null>(null);
  const autoGeneratedRef = useRef(false);

  const activePreset = PROFILES.find((p) => p.id === profile) ?? PROFILES[1]!;
  const isAvulso = profile === "avulso";
  const isCustomized = !isAvulso && !sameClasses(classes, activePreset.classes);

  const selectProfile = (id: ProfileId) => {
    const preset = PROFILES.find((p) => p.id === id);
    if (!preset) return;
    setProfile(id);
    setClasses([...preset.classes]);
    setMessage("");
    setErrorCode("");
  };

  const on = (id: ClassId) => classes.includes(id);
  const toggle = (id: ClassId) => {
    if (isAvulso) return;
    setClasses((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const needsAccounts = !isAvulso && (on("idor") || on("admin") || on("write"));

  const generateTestAccounts = async () => {
    setGenState("loading");
    try {
      const response = await fetch("/api/assets/test-identities", {
        method: "POST",
        credentials: "same-origin",
        headers: { ...csrfHeaders() },
      });
      if (!response.ok) {
        setGenState("error");
        return;
      }
      const data = (await response.json()) as {
        source?: "4devs" | "local";
        accounts?: Partial<Account>[];
      };
      const [a, b] = data.accounts ?? [];
      if (a) {
        setAlice((prev) => ({
          ...prev,
          name: a.name || prev.name,
          role: a.role || prev.role,
          id: a.id || prev.id,
          username: a.username || prev.username,
          password: a.password || prev.password,
          marker: a.marker || prev.marker,
        }));
      }
      if (b) {
        setBruno((prev) => ({
          ...prev,
          name: b.name || prev.name,
          role: b.role || prev.role,
          id: b.id || prev.id,
          username: b.username || prev.username,
          password: b.password || prev.password,
          marker: b.marker || prev.marker,
        }));
      }
      setGenSource(data.source ?? "local");
      setGenState("done");
    } catch {
      setGenState("error");
    }
  };

  useEffect(() => {
    if (!needsAccounts) return;
    if (autoGeneratedRef.current) return;
    if (!alice.username && !alice.password && !bruno.username && !bruno.password) {
      autoGeneratedRef.current = true;
      void generateTestAccounts();
    }
  }, [needsAccounts, alice.username, alice.password, bruno.username, bruno.password]);
  const hasRouteConfig =
    !isAvulso &&
    (on("idor") || on("admin") || on("graphql") || on("reset") || on("login") || on("write") || on("race"));

  const submit = async () => {
    setState("sending");
    setMessage("");
    setErrorCode("");
    setAcceptAt(null);
    const bodyPayload = isAvulso
      ? {
          assetId,
          profile: "avulso",
          intake: { classes: ["public"], accounts: [] },
        }
      : {
          assetId,
          profile,
          intake: {
            classes,
            accounts: needsAccounts ? [alice, ...(on("idor") ? [bruno] : [])] : [],
            idorUrl,
            adminUrls: [adminUrl],
            adminMarker,
            graphqlUrl,
            resetUrl,
            loginUrl,
            postUrl,
            postBody,
            postField,
            postValue,
            raceUrl,
            raceState,
            raceBody,
          },
        };
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", ...csrfHeaders() },
        body: JSON.stringify(bodyPayload),
      });
      const body = (await response.json().catch(() => null)) as {
        code?: string;
        message?: string;
        runId?: string;
        requestId?: string;
        acceptAt?: string;
      } | null;
      if (!response.ok) {
        setState("error");
        setErrorCode(body?.code ?? "");
        setAcceptAt(body?.acceptAt ?? null);
        setMessage(body?.message ?? "Não foi possível pedir a varredura.");
        return;
      }
      if (body?.runId) {
        router.push(`/runs/${body.runId}` as Route);
        router.refresh();
        return;
      }
      setState("done");
      setMessage(
        `Pedido ${body?.requestId ?? ""} registrado. A varredura entra na fila depois da confirmação.`,
      );
    } catch {
      setState("error");
      setErrorCode("network");
      setMessage("Não foi possível pedir a varredura.");
    }
  };

  return (
    <section aria-labelledby="scan-intent-title" className="frame p-5">
      <header className="border-b border-void-700 pb-4">
        <h2 id="scan-intent-title" className="text-h3 font-semibold text-alabaster-100">
          O que esta varredura deve provar
        </h2>
        <p className="mt-1 max-w-2xl text-body text-alabaster-300">
          Escolha um perfil pronto abaixo — as classes já vêm pré-selecionadas e você pode ajustar
          se precisar.
        </p>
      </header>

      {/* Etapa 1: Perfis prontos separados com checkbox */}
      <fieldset className="mt-5">
        <legend className="font-mono text-micro font-semibold uppercase text-alabaster-400">
          1. Perfil pronto
        </legend>
        <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PROFILES.map((preset) => {
            const selected = profile === preset.id;
            return (
              <label
                key={preset.id}
                className={`flex cursor-pointer flex-col justify-between gap-3 border p-3.5 transition-[border-color,background-color] duration-(--motion-dur-1) ease-smooth has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ember ${
                  selected
                    ? "border-ember bg-ember-wash"
                    : "border-void-700 bg-void-900/50 hover-fine:border-line-ui hover-fine:bg-void-850"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => selectProfile(preset.id)}
                    className="sr-only"
                    aria-label={`Selecionar perfil ${preset.label}`}
                  />
                  <CheckBox checked={selected} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-body font-semibold text-alabaster-100">
                        {preset.label}
                      </span>
                      <span className="border border-void-700 bg-void-950 px-1.5 py-0.5 font-mono text-[10px] uppercase text-alabaster-400">
                        {preset.tag}
                      </span>
                    </div>
                    <p className="mt-1.5 text-micro leading-relaxed text-alabaster-300">
                      {preset.summary}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-void-700/70 pt-2.5 font-mono text-micro">
                  <span className="text-alabaster-400">{preset.scopeNote}</span>
                  <span className={selected ? "font-semibold text-alabaster-100" : "text-alabaster-300"}>
                    {preset.credits} créd.
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Etapa 2: Classes do perfil (personalizáveis em varreduras normais) */}
      {!isAvulso ? (
        <fieldset className="mt-6 border-t border-void-700 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <legend className="font-mono text-micro font-semibold uppercase text-alabaster-400">
                2. Classes incluídas ({classes.length}/{CLASSES.length})
              </legend>
              {isCustomized ? (
                <span className="border border-ember/60 bg-ember-wash px-1.5 py-0.5 font-mono text-[10px] uppercase text-alabaster-100">
                  Personalizado
                </span>
              ) : (
                <span className="border border-void-700 bg-void-950 px-1.5 py-0.5 font-mono text-[10px] uppercase text-alabaster-400">
                  Perfil {activePreset.label}
                </span>
              )}
            </div>
            {isCustomized ? (
              <button
                type="button"
                onClick={() => setClasses([...activePreset.classes])}
                className="cursor-pointer font-mono text-micro uppercase text-ember-text underline underline-offset-4 hover-fine:text-alabaster-100"
              >
                Restaurar {activePreset.label}
              </button>
            ) : null}
          </div>

          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {CLASSES.map((item) => {
              const checked = on(item.id);
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-3 border px-3.5 py-3 transition-[border-color,background-color] duration-(--motion-dur-1) ease-smooth has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ember ${
                    checked
                      ? "border-ember bg-ember-wash"
                      : "border-void-700 bg-void-900/50 hover-fine:border-line-ui hover-fine:bg-void-850"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(item.id)}
                    className="sr-only"
                  />
                  <CheckBox checked={checked} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-body font-medium text-alabaster-100">
                        {item.label}
                      </span>
                      {item.badge ? (
                        <span className="border border-void-700 bg-void-950 px-1.5 py-0.5 font-mono text-[10px] uppercase text-alabaster-400">
                          {item.badge}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-micro text-alabaster-400">
                      {item.hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <div className="mt-5 border border-void-700 bg-void-950 px-4 py-3 text-micro text-alabaster-300">
          O <strong className="font-semibold text-alabaster-100">Teste avulso</strong> executa uma
          rodada única sobre a superfície pública (redirect para fora do host, XSS em HTML, erro de
          banco, SSRF e leitura de arquivo). Cabeçalhos, cookies e CVE por versão ficam fora deste
          perfil.
        </div>
      )}

      {/* Etapa 3: Credenciais de teste */}
      {needsAccounts ? (
        <div className="mt-6 space-y-4 border-t border-void-700 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-mono text-micro font-semibold uppercase text-alabaster-400">
                3. Credenciais de teste
              </h3>
              <p className="mt-0.5 text-micro text-alabaster-400">
                {genState === "loading"
                  ? "Gerando contas sintéticas via 4Devs…"
                  : genSource
                    ? `Geradas automaticamente (${genSource === "4devs" ? "4Devs" : "fallback local"}). Crie essas contas no seu sistema antes de rodar IDOR/admin/escrita.`
                    : "Preenchidas automaticamente via 4Devs. Crie essas contas no seu sistema antes da varredura autenticada."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={genState === "loading"}
              onClick={() => void generateTestAccounts()}
            >
              Gerar via 4Devs
            </Button>
          </div>
          {genState === "error" ? (
            <p role="alert" className="text-micro text-crit">
              Não foi possível gerar credenciais agora. Preencha manualmente ou tente de novo.
            </p>
          ) : null}
          <AccountFields title="Conta A" account={alice} onChange={setAlice} />
          {on("idor") ? <AccountFields title="Conta B" account={bruno} onChange={setBruno} /> : null}
        </div>
      ) : null}

      {/* Etapa 4: Rotas específicas agrupadas por classe */}
      {hasRouteConfig ? (
        <div className="mt-6 space-y-4 border-t border-void-700 pt-5">
          <h3 className="font-mono text-micro font-semibold uppercase text-alabaster-400">
            {needsAccounts ? "4." : "3."} Rotas e parâmetros específicos
          </h3>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {on("login") ? (
              <fieldset className="border border-void-700 bg-void-900/40 p-4">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  Login
                </legend>
                <label className={LABEL}>
                  URL de login
                  <input className={FIELD} value={loginUrl} onChange={(event) => setLoginUrl(event.target.value)} />
                </label>
              </fieldset>
            ) : null}

            {on("reset") ? (
              <fieldset className="border border-void-700 bg-void-900/40 p-4">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  Recuperação de senha
                </legend>
                <label className={LABEL}>
                  URL de esqueci a senha
                  <input className={FIELD} value={resetUrl} onChange={(event) => setResetUrl(event.target.value)} />
                </label>
              </fieldset>
            ) : null}

            {on("graphql") ? (
              <fieldset className="border border-void-700 bg-void-900/40 p-4">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  GraphQL
                </legend>
                <label className={LABEL}>
                  Endpoint GraphQL
                  <input className={FIELD} value={graphqlUrl} onChange={(event) => setGraphqlUrl(event.target.value)} />
                </label>
              </fieldset>
            ) : null}

            {on("idor") ? (
              <fieldset className="border border-void-700 bg-void-900/40 p-4">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  IDOR
                </legend>
                <label className={LABEL}>
                  URL do recurso, com {"{id}"}
                  <input className={FIELD} value={idorUrl} onChange={(event) => setIdorUrl(event.target.value)} />
                </label>
              </fieldset>
            ) : null}

            {on("admin") ? (
              <fieldset className="space-y-3 border border-void-700 bg-void-900/40 p-4">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  Área de admin
                </legend>
                <label className={LABEL}>
                  URL de admin
                  <input className={FIELD} value={adminUrl} onChange={(event) => setAdminUrl(event.target.value)} />
                </label>
                <label className={LABEL}>
                  Texto que só o admin vê
                  <input className={FIELD} value={adminMarker} onChange={(event) => setAdminMarker(event.target.value)} />
                </label>
              </fieldset>
            ) : null}

            {on("write") ? (
              <fieldset className="grid grid-cols-1 gap-3 border border-void-700 bg-void-900/40 p-4 sm:grid-cols-2">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  Escrita (POST)
                </legend>
                <label className={LABEL}>
                  URL do POST
                  <input className={FIELD} value={postUrl} onChange={(event) => setPostUrl(event.target.value)} />
                </label>
                <label className={LABEL}>
                  Corpo
                  <input className={FIELD} value={postBody} onChange={(event) => setPostBody(event.target.value)} />
                </label>
                <label className={LABEL}>
                  Campo proibido
                  <input className={FIELD} value={postField} onChange={(event) => setPostField(event.target.value)} />
                </label>
                <label className={LABEL}>
                  Valor de teste
                  <input className={FIELD} value={postValue} onChange={(event) => setPostValue(event.target.value)} />
                </label>
              </fieldset>
            ) : null}

            {on("race") ? (
              <fieldset className="grid grid-cols-1 gap-3 border border-void-700 bg-void-900/40 p-4 sm:grid-cols-2">
                <legend className="px-2 font-mono text-micro font-semibold uppercase text-alabaster-100">
                  Corrida (TOCTOU)
                </legend>
                <label className={LABEL}>
                  URL da corrida
                  <input className={FIELD} value={raceUrl} onChange={(event) => setRaceUrl(event.target.value)} />
                </label>
                <label className={LABEL}>
                  URL do contador
                  <input className={FIELD} value={raceState} onChange={(event) => setRaceState(event.target.value)} />
                </label>
                <label className={`${LABEL} sm:col-span-2`}>
                  Corpo
                  <input className={FIELD} value={raceBody} onChange={(event) => setRaceBody(event.target.value)} />
                </label>
              </fieldset>
            ) : null}
          </div>
        </div>
      ) : null}

      <footer className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-void-700 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => void submit()} loading={state === "sending"}>
            {isAvulso ? "Pedir teste avulso" : `Pedir varredura ${activePreset.label.toLowerCase()}`}
          </Button>
          <span className="font-mono text-micro text-alabaster-400">
            {activePreset.credits} créditos · {classes.length} {classes.length === 1 ? "classe" : "classes"}
          </span>
        </div>

        {message ? (
          <div className="flex flex-col items-start gap-2.5">
            <p
              role={state === "error" ? "alert" : "status"}
              className={state === "error" ? "text-body text-crit" : "text-body text-alabaster-300"}
            >
              {message}
            </p>
            {state === "error" && (errorCode === "ownership_unproven" || /posse|verifique o ativo/i.test(message)) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (onRequestReverify) {
                    onRequestReverify();
                    return;
                  }
                  document.getElementById("asset-verify-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                Verificar domínio novamente
              </Button>
            ) : null}
            {state === "error" && (errorCode === "authorization_missing" || errorCode === "authorization_expired") ? (
              <a
                href="#asset-auth-title"
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                Declarar autorização
              </a>
            ) : null}
            {state === "error" && errorCode === "insufficient_credits" ? (
              <Link
                href="/creditos"
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                Comprar créditos
              </Link>
            ) : null}
            {state === "error" && errorCode === "consent_required" ? (
              <Link
                href={(acceptAt ?? "/termos") as Route}
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                Aceitar os termos
              </Link>
            ) : null}
          </div>
        ) : null}
      </footer>
    </section>
  );
}
