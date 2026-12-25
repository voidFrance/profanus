"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { OwnershipBadge } from "@/app/(app)/_components/status";
import { csrfHeaders } from "../csrf";
import { ScanIntent } from "./scan-intent";
import { txtRecord } from "../token";

type VerifyState = "idle" | "sending" | "verified" | "pending" | "error";
type Method = "dns" | "file";

/** Repetição automática em tempo real depois de "ainda não encontrado": 15s, até 24 tentativas (~6 min; limite da API: 120/h). */
const AUTO_RETRY_SECONDS = 15;
const AUTO_RETRY_MAX = 24;
const FOCUS_RECHECK_COOLDOWN_MS = 5_000;

const PROVIDERS: readonly { id: string; name: string; path: string }[] = [
  { id: "registro", name: "Registro.br", path: "Entre em registro.br → clique no domínio → Configurar zona DNS → Nova entrada." },
  { id: "cloudflare", name: "Cloudflare", path: "Abra o domínio → DNS → Records → Add record." },
  { id: "hostinger", name: "Hostinger", path: "Domínios → seu domínio → DNS / Nameservers → Gerenciar registros DNS." },
  { id: "godaddy", name: "GoDaddy", path: "Meus produtos → DNS ao lado do domínio → Adicionar novo registro." },
  { id: "outro", name: "Outro", path: "No painel onde comprou o domínio, procure por “DNS”, “Zona DNS” ou “Gerenciar DNS”." },
];

interface ApiBody {
  code?: string;
  state?: string;
  reason?: string;
}

function verifyErrorMessage(body: ApiBody | null): string {
  switch (body?.code) {
    case "unauthorized":
      return "Sua sessão expirou. Entre de novo e clique em Verificar.";
    case "not_found":
      return "Este alvo não existe mais nesta organização.";
    case "forbidden":
      return "Sua conta não tem permissão para verificar este alvo. Peça a um administrador.";
    case "rate_limited":
      return "Muitas tentativas seguidas. Espere uma hora e tente de novo.";
    default:
      return "Não conseguimos verificar agora. Tente de novo em alguns minutos.";
  }
}

const CHOICE =
  "h-9 border px-3 text-micro font-medium transition-[border-color,background-color,color] duration-(--motion-dur-1) ease-smooth " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember";

function choiceClass(active: boolean) {
  return `${CHOICE} ${
    active
      ? "border-ember bg-ember-wash text-alabaster-100"
      : "border-line-ui bg-void-900 text-alabaster-300 hover-fine:border-alabaster-400 hover-fine:text-alabaster-100"
  }`;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[32px_1fr] gap-3">
      <span
        aria-hidden="true"
        className="flex size-8 items-center justify-center border border-line-ui font-mono text-body font-semibold text-alabaster-100"
      >
        {n}
      </span>
      <div className="min-w-0 pt-1">
        <h3 className="text-body font-medium text-alabaster-100">
          <span className="sr-only">Passo {n}: </span>
          {title}
        </h3>
        <div className="mt-2 text-body text-alabaster-300">{children}</div>
      </div>
    </li>
  );
}

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard indisponível");
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2400);
  };

  return (
    <div className="grid grid-cols-1 gap-2 border-b border-void-700 px-3 py-3 last:border-b-0 sm:grid-cols-[120px_1fr_auto] sm:items-center">
      <span className="text-micro font-medium text-alabaster-400">{label}</span>
      <div className="min-w-0">
        <code className="block break-all font-mono text-body text-alabaster-100" style={{ userSelect: "all" }}>
          {value}
        </code>
        {hint ? <p className="mt-1 text-micro text-alabaster-400">{hint}</p> : null}
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void copy()}
        aria-label={`Copiar ${label}`}
        className="justify-self-start sm:justify-self-end"
      >
        {state === "copied" ? "Copiado ✓" : state === "failed" ? "Selecione e copie" : "Copiar"}
      </Button>
      <span role="status" className="sr-only">
        {state === "copied" ? `${label} copiado.` : ""}
      </span>
    </div>
  );
}

export function AssetActions({
  assetId,
  kind,
  value,
  verifyToken,
  verifiedAtLabel,
  verificationExpired = false,
}: {
  assetId: string;
  kind: string;
  value: string;
  verifyToken: string;
  verifiedAtLabel: string | null;
  verificationExpired?: boolean;
}) {
  const router = useRouter();
  const isDomain = kind === "domain";
  const [verified, setVerified] = useState(verifiedAtLabel !== null && !verificationExpired);
  const [reverifyOpen, setReverifyOpen] = useState(verificationExpired);
  const [method, setMethod] = useState<Method>(isDomain ? "dns" : "file");
  const [provider, setProvider] = useState(PROVIDERS[0]?.id ?? "outro");
  const [verifyState, setVerifyState] = useState<VerifyState>("idle");
  const [message, setMessage] = useState("");
  const [retries, setRetries] = useState(0);
  const [nextCheckIn, setNextCheckIn] = useState<number | null>(null);
  const [autoActive, setAutoActive] = useState(true);
  const lastCheckAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const initialCheckedRef = useRef<boolean>(false);

  const openReverify = () => {
    setReverifyOpen(true);
    setVerified(false);
    setAutoActive(true);
    setRetries(0);
    setNextCheckIn(null);
    initialCheckedRef.current = false;
    window.setTimeout(() => {
      document.getElementById("asset-verify-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const record = txtRecord(verifyToken);
  const host = value.includes(":") && !value.startsWith("[") ? `[${value}]` : value;
  const fileUrl = `${isDomain ? "https" : "http"}://${host}/.well-known/profanus-verify.txt`;
  const providerPath = PROVIDERS.find((p) => p.id === provider)?.path ?? "";

  const handleVerify = async (auto = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    lastCheckAtRef.current = Date.now();
    if (!auto) {
      setRetries(0);
      setAutoActive(true);
    }
    setNextCheckIn(null);
    setVerifyState("sending");
    if (!auto) setMessage("");

    try {
      const response = await fetch(`/api/assets/${assetId}/verify`, {
        method: "POST",
        credentials: "same-origin",
        headers: { ...csrfHeaders() },
      });
      const body = (await response.json().catch(() => null)) as ApiBody | null;

      if (!response.ok) {
        setVerifyState("error");
        setAutoActive(false);
        setNextCheckIn(null);
        setMessage(verifyErrorMessage(body));
        return;
      }

      if (body?.state === "verified") {
        setVerified(true);
        setReverifyOpen(false);
        setAutoActive(false);
        setNextCheckIn(null);
        setVerifyState("verified");
        router.refresh();
        return;
      }

      if (body?.reason === "wildcard_txt") {
        setVerifyState("error");
        setAutoActive(false);
        setNextCheckIn(null);
        setMessage(
          "Detectamos um registro TXT curinga neste domínio. Remova o curinga e deixe apenas o registro exato de verificação.",
        );
        return;
      }

      setVerifyState("pending");
      setMessage(
        method === "dns"
          ? "Ainda não encontramos o registro. Assim que propagar no DNS, a verificação libera automaticamente."
          : "Ainda não encontramos o arquivo. Assim que estiver acessível no link do passo 2, a verificação libera automaticamente.",
      );
      if (auto) {
        setRetries((r) => r + 1);
      }
      if (retries + (auto ? 1 : 0) < AUTO_RETRY_MAX) {
        setNextCheckIn(AUTO_RETRY_SECONDS);
      } else {
        setAutoActive(false);
        setNextCheckIn(null);
      }
    } catch {
      setVerifyState("error");
      setNextCheckIn(null);
      setMessage("Sem conexão com o servidor. Verifique sua internet e tente de novo.");
    } finally {
      inFlightRef.current = false;
    }
  };

  const verifyRef = useRef(handleVerify);
  verifyRef.current = handleVerify;

  // Dispara a 1ª verificação automática assim que a seção de verificação abre.
  useEffect(() => {
    if (verified && !reverifyOpen) return;
    if (initialCheckedRef.current) return;
    initialCheckedRef.current = true;
    const t = window.setTimeout(() => {
      if (!document.hidden) void verifyRef.current(true);
    }, 300);
    return () => window.clearTimeout(t);
  }, [verified, reverifyOpen]);

  // Contagem regressiva de 1s em tempo real; pausa enquanto a aba estiver oculta.
  useEffect(() => {
    if ((verified && !reverifyOpen) || !autoActive || verifyState !== "pending" || nextCheckIn === null) {
      return;
    }
    if (nextCheckIn <= 0) {
      if (document.hidden) return;
      void verifyRef.current(true);
      return;
    }
    const id = window.setTimeout(() => {
      if (!document.hidden) {
        setNextCheckIn((sec) => (sec === null ? null : Math.max(0, sec - 1)));
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [verified, reverifyOpen, autoActive, verifyState, nextCheckIn]);

  // Ao voltar para a aba (ex.: após salvar o DNS), checa imediatamente.
  useEffect(() => {
    if (verified && !reverifyOpen) return;
    const onReturn = () => {
      if (document.hidden || inFlightRef.current) return;
      if (Date.now() - lastCheckAtRef.current < FOCUS_RECHECK_COOLDOWN_MS) return;
      setAutoActive(true);
      void verifyRef.current(true);
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [verified, reverifyOpen]);

  const downloadFile = () => {
    const url = URL.createObjectURL(new Blob([`${record}\n`], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "profanus-verify.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (verified && !reverifyOpen) {
    return (
      <div className="space-y-6">
        <section
          key="verified"
          id="asset-verify-section"
          aria-labelledby="ownership-title"
          className="fx-enter flex flex-wrap items-center justify-between gap-4 frame px-5 py-4 scroll-mt-6"
        >
          <div className="flex min-w-0 items-center gap-3">
            <OwnershipBadge verified />
            <div className="min-w-0">
              <h2 id="ownership-title" className="text-body font-medium text-alabaster-100">
                Pronto. {isDomain ? "O domínio" : "O endereço"} está confirmado como seu.
              </h2>
              <p className="mt-0.5 text-micro text-alabaster-400">
                {verifiedAtLabel
                  ? `Confirmado em ${verifiedAtLabel}.`
                  : "Já pode rodar varreduras neste alvo."}
              </p>
            </div>
          </div>
          <p className="break-all font-mono text-micro text-alabaster-400">{value}</p>
        </section>
        <ScanIntent assetId={assetId} onRequestReverify={openReverify} />
      </div>
    );
  }

  const lastStep = (
    <Step n={3} title="Clique em Verificar">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button onClick={() => void handleVerify()} loading={verifyState === "sending"} size="lg">
          {verifyState === "pending" || verifyState === "error" ? "Verificar agora" : "Verificar"}
        </Button>
        {verifyState === "sending" ? (
          <span role="status" className="font-mono text-micro text-alabaster-300">
            Verificando em tempo real…
          </span>
        ) : verifyState === "pending" && autoActive && nextCheckIn !== null ? (
          <span role="status" className="font-mono text-micro tabular-nums text-alabaster-400">
            Próxima checagem automática em {nextCheckIn}s
          </span>
        ) : null}
      </div>
      {message ? (
        <p
          role="status"
          className={`mt-3 max-w-xl border-l-2 pl-3 text-body ${
            verifyState === "error" ? "border-crit text-crit" : "border-warn text-alabaster-100"
          }`}
        >
          <span key={message} className="fx-enter inline-block">
            {message}
          </span>
        </p>
      ) : null}
    </Step>
  );

  return (
    <section id="asset-verify-section" aria-labelledby="ownership-title" className="frame p-5 scroll-mt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="ownership-title" className="text-h3 font-semibold text-alabaster-100">
            {verificationExpired
              ? `Verifique ${isDomain ? "o domínio" : "o endereço"} novamente`
              : `Confirme que ${isDomain ? "o domínio" : "o endereço"} é seu`}
          </h2>
          <p className="mt-1 text-body text-alabaster-300">
            {verificationExpired
              ? "A prova de posse anterior venceu. Revalide o registro DNS ou o arquivo abaixo para liberar novas varreduras."
              : "Só fazemos varreduras em alvos que você comprova ser dono. Leva uns 5 minutos e é feito uma vez só."}
          </p>
        </div>
        <OwnershipBadge verified={false} />
      </div>

      {isDomain ? (
        <fieldset className="mt-5">
          <legend className="text-micro font-medium text-alabaster-400">Como prefere fazer?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" aria-pressed={method === "dns"} onClick={() => setMethod("dns")} className={choiceClass(method === "dns")}>
              No painel do domínio (recomendado)
            </button>
            <button type="button" aria-pressed={method === "file"} onClick={() => setMethod("file")} className={choiceClass(method === "file")}>
              Com um arquivo no site
            </button>
          </div>
        </fieldset>
      ) : null}

      {method === "dns" ? (
        <ol className="mt-6 flex flex-col gap-6">
          <Step n={1} title="Abra o painel onde você comprou o domínio">
            <p>Onde o domínio está registrado?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={provider === p.id}
                  onClick={() => setProvider(p.id)}
                  className={choiceClass(provider === p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <p className="mt-3 border border-void-700 bg-void-950 px-3 py-2 text-alabaster-100">{providerPath}</p>
          </Step>

          <Step n={2} title="Crie um registro novo com estes dados">
            <p>Copie cada valor e cole no campo com o mesmo nome. Depois clique em Salvar.</p>
            <div className="mt-3 border border-void-700 bg-void-950">
              <CopyField label="Tipo" value="TXT" />
              <CopyField label="Nome / Host" value="@" hint="Se o painel não aceitar @, deixe este campo vazio." />
              <CopyField label="Valor / Conteúdo" value={record} hint="Cole exatamente como está, sem espaços a mais." />
              <div className="grid grid-cols-1 gap-2 px-3 py-3 sm:grid-cols-[120px_1fr] sm:items-center">
                <span className="text-micro font-medium text-alabaster-400">TTL</span>
                <span className="text-body text-alabaster-100">Deixe o padrão</span>
              </div>
            </div>
          </Step>

          {lastStep}
        </ol>
      ) : (
        <ol className="mt-6 flex flex-col gap-6">
          <Step n={1} title="Baixe o arquivo de verificação">
            <Button variant="outline" size="md" onClick={downloadFile}>
              Baixar profanus-verify.txt
            </Button>
          </Step>

          <Step n={2} title="Publique o arquivo no seu site">
            <p>
              Peça para quem cuida do site colocar o arquivo numa pasta chamada{" "}
              <code className="font-mono text-alabaster-100">.well-known</code>. Ele precisa abrir neste endereço:
            </p>
            <div className="mt-3 border border-void-700 bg-void-950">
              <CopyField label="Endereço" value={fileUrl} />
            </div>
            <a
              href={fileUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-2 inline-block text-body text-ember-text underline underline-offset-4 hover-fine:decoration-2"
            >
              Abrir o endereço para conferir ↗
            </a>
          </Step>

          {lastStep}
        </ol>
      )}
    </section>
  );
}
