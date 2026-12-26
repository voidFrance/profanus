"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { csrfHeaders } from "../csrf";

const CLASSES = [
  { id: "public", label: "Superfície pública", hint: "O que está aberto, sem conta." },
  { id: "idor", label: "IDOR", hint: "Um recurso de uma conta aberto por outra." },
  { id: "admin", label: "Área de admin", hint: "Páginas que só um administrador deveria ver." },
  { id: "graphql", label: "GraphQL", hint: "O endpoint da API." },
  { id: "reset", label: "Recuperação de senha", hint: "A página de esqueci a senha." },
  { id: "login", label: "Login", hint: "Enumeração e limite de tentativas." },
  { id: "write", label: "Escrita", hint: "Um POST que não deveria aceitar um campo." },
  { id: "race", label: "Corrida", hint: "Vários pedidos iguais ao mesmo tempo." },
] as const;

type ClassId = (typeof CLASSES)[number]["id"];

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

const FIELD = "mt-1 w-full border border-line-ui bg-void-950 px-3 py-2 font-mono text-body text-alabaster-100";
const LABEL = "mt-3 block text-micro font-medium text-alabaster-400";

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
    <fieldset className="mt-4 border border-void-700 p-3">
      <legend className="px-1 text-micro font-medium text-alabaster-100">{title}</legend>
      <p className="text-micro text-alabaster-400">
        Use uma conta criada para o teste. Não coloque a senha de um cliente final.
      </p>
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
        <input className={FIELD} type="password" value={account.password} onChange={set("password")} autoComplete="new-password" />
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
        Frase que só aparece nesse perfil
        <input className={FIELD} value={account.marker} onChange={set("marker")} autoComplete="off" />
      </label>
    </fieldset>
  );
}

const AVULSO_CREDITS = 50;
const PROFILE_LABEL = {
  quick: "Rápida",
  standard: "Padrão",
  deep: "Profunda",
} as const;

export function ScanIntent({
  assetId,
  onRequestReverify,
}: {
  assetId: string;
  onRequestReverify?: () => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"scan" | "avulso">("scan");
  const [classes, setClasses] = useState<ClassId[]>(["public"]);
  const [profile, setProfile] = useState<"quick" | "standard" | "deep">("standard");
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

  const on = (id: ClassId) => classes.includes(id);
  const toggle = (id: ClassId) => {
    setClasses((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };
  const needsAccounts = on("idor") || on("admin") || on("write");

  const submit = async () => {
    setState("sending");
    setMessage("");
    setErrorCode("");
    setAcceptAt(null);
    const bodyPayload = mode === "avulso"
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
      setMessage(`Pedido ${body?.requestId ?? ""} registrado. A varredura entra na fila depois da confirmação.`);
    } catch {
      setState("error");
      setErrorCode("network");
      setMessage("Não foi possível pedir a varredura.");
    }
  };

  return (
    <section aria-labelledby="scan-intent-title" className="frame p-5">
      <h2 id="scan-intent-title" className="text-h3 font-semibold text-alabaster-100">
        {mode === "avulso" ? "Teste avulso" : "O que esta varredura deve provar"}
      </h2>
      <p className="mt-1 max-w-xl text-body text-alabaster-300">
        {mode === "avulso"
          ? `Uma rodada neste alvo, por ${AVULSO_CREDITS} créditos. O relatório sobe redirect para fora do host, XSS em HTML, erro de banco, SSRF e leitura de arquivo quando o testemunho repete. Cabeçalho, cookie e CVE por versão ficam fora deste teste.`
          : "Marque só o que o seu SaaS expõe. Cada item abre os dados que a prova precisa. Sem eles, o teste nem começa."}
      </p>
      <fieldset className="mt-4">
        <legend className="text-micro font-medium text-alabaster-400">Modo</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={mode === "scan"}
            onClick={() => setMode("scan")}
            className={`h-9 border px-3 font-mono text-micro ${mode === "scan" ? "border-ember bg-ember-wash text-alabaster-100" : "border-line-ui text-alabaster-300"}`}
          >
            Varredura
          </button>
          <button
            type="button"
            aria-pressed={mode === "avulso"}
            onClick={() => setMode("avulso")}
            className={`h-9 border px-3 font-mono text-micro ${mode === "avulso" ? "border-ember bg-ember-wash text-alabaster-100" : "border-line-ui text-alabaster-300"}`}
          >
            Teste avulso · {AVULSO_CREDITS} créditos
          </button>
        </div>
      </fieldset>
      {mode === "scan" ? (
      <>
      <fieldset className="mt-4">
        <legend className="text-micro font-medium text-alabaster-400">Perfil</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["quick", "standard", "deep"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={profile === item}
              onClick={() => setProfile(item)}
              className={`h-9 border px-3 font-mono text-micro ${profile === item ? "border-ember bg-ember-wash text-alabaster-100" : "border-line-ui text-alabaster-300"}`}
            >
              {PROFILE_LABEL[item]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="text-micro font-medium text-alabaster-400">Classes</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {CLASSES.map((item) => (
            <label key={item.id} className="flex gap-2 border border-void-700 px-3 py-2">
              <input type="checkbox" checked={on(item.id)} onChange={() => toggle(item.id)} />
              <span>
                <span className="block text-body text-alabaster-100">{item.label}</span>
                <span className="block text-micro text-alabaster-400">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {needsAccounts ? <AccountFields title="Conta A" account={alice} onChange={setAlice} /> : null}
      {on("idor") ? <AccountFields title="Conta B" account={bruno} onChange={setBruno} /> : null}
      {on("idor") ? (
        <label className={LABEL}>
          URL do recurso, com {"{id}"}
          <input className={FIELD} value={idorUrl} onChange={(event) => setIdorUrl(event.target.value)} />
        </label>
      ) : null}
      {on("admin") ? (
        <>
          <label className={LABEL}>
            URL de admin
            <input className={FIELD} value={adminUrl} onChange={(event) => setAdminUrl(event.target.value)} />
          </label>
          <label className={LABEL}>
            Texto que só o admin vê
            <input className={FIELD} value={adminMarker} onChange={(event) => setAdminMarker(event.target.value)} />
          </label>
        </>
      ) : null}
      {on("graphql") ? (
        <label className={LABEL}>
          Endpoint GraphQL
          <input className={FIELD} value={graphqlUrl} onChange={(event) => setGraphqlUrl(event.target.value)} />
        </label>
      ) : null}
      {on("reset") ? (
        <label className={LABEL}>
          URL de esqueci a senha
          <input className={FIELD} value={resetUrl} onChange={(event) => setResetUrl(event.target.value)} />
        </label>
      ) : null}
      {on("login") ? (
        <label className={LABEL}>
          URL de login
          <input className={FIELD} value={loginUrl} onChange={(event) => setLoginUrl(event.target.value)} />
        </label>
      ) : null}
      {on("write") ? (
        <>
          <label className={LABEL}>
            URL do POST
            <input className={FIELD} value={postUrl} onChange={(event) => setPostUrl(event.target.value)} />
          </label>
          <label className={LABEL}>
            Corpo
            <input className={FIELD} value={postBody} onChange={(event) => setPostBody(event.target.value)} />
          </label>
          <label className={LABEL}>
            Campo que não deveria ser aceito
            <input className={FIELD} value={postField} onChange={(event) => setPostField(event.target.value)} />
          </label>
          <label className={LABEL}>
            Valor
            <input className={FIELD} value={postValue} onChange={(event) => setPostValue(event.target.value)} />
          </label>
        </>
      ) : null}
      {on("race") ? (
        <>
          <label className={LABEL}>
            URL da corrida
            <input className={FIELD} value={raceUrl} onChange={(event) => setRaceUrl(event.target.value)} />
          </label>
          <label className={LABEL}>
            URL do contador
            <input className={FIELD} value={raceState} onChange={(event) => setRaceState(event.target.value)} />
          </label>
          <label className={LABEL}>
            Corpo
            <input className={FIELD} value={raceBody} onChange={(event) => setRaceBody(event.target.value)} />
          </label>
        </>
      ) : null}
      </>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void submit()} loading={state === "sending"}>
          {mode === "avulso" ? "Pedir teste avulso" : "Pedir varredura"}
        </Button>
        {message ? (
          <div className="flex flex-col items-start gap-2.5">
            <p role={state === "error" ? "alert" : "status"} className={state === "error" ? "text-body text-crit" : "text-body text-alabaster-300"}>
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
      </div>
    </section>
  );
}
