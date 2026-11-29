"use client";

import { useRef, useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { OwnershipBadge } from "@/app/(app)/_components/status";
import { csrfHeaders } from "../csrf";
import { txtRecord } from "../token";

type VerifyState = "idle" | "sending" | "verified" | "pending" | "error";
type CopyState = "idle" | "copied" | "failed";
type ScanState = "idle" | "sending" | "error";

interface ApiBody {
  code?: string;
  state?: string;
  verifiedAt?: string;
}

interface RunBody {
  code?: string;
  run?: { id: string };
}

/** Erros de POST /api/runs (envelope `{ code }` de lib/api-error.ts) em pt-BR. */
function scanErrorMessage(body: RunBody | null): string {
  switch (body?.code) {
    case "unauthorized":
      return "Sessão expirada. Entre novamente para pedir a varredura.";
    case "forbidden":
      return "Pedido bloqueado. Recarregue a página e tente de novo.";
    case "not_found":
      return "Alvo não encontrado nesta organização.";
    case "rate_limited":
      return "Limite de varreduras atingido (6 por hora por usuário). Tente mais tarde.";
    case "idempotency_conflict":
      return "Este pedido já foi enviado com outros dados. Tente de novo.";
    default:
      return "Não foi possível pedir a varredura. Tente de novo.";
  }
}

function verifyErrorMessage(body: ApiBody | null): string {
  switch (body?.code) {
    case "unauthorized":
      return "Sessão expirada. Entre novamente para verificar a posse.";
    case "not_found":
      return "Alvo não encontrado nesta organização.";
    case "forbidden":
      return "Sem permissão para verificar a posse deste alvo.";
    case "rate_limited":
      return "Limite de verificações atingido. Tente novamente mais tarde.";
    case "internal_error":
      return "Falha ao verificar a posse. Tente novamente.";
    default:
      return "Não foi possível verificar a posse. Tente novamente.";
  }
}

export function AssetActions({
  assetId,
  kind,
  value,
  verifyToken,
  verifiedAtLabel,
}: {
  assetId: string;
  kind: string;
  value: string;
  verifyToken: string;
  verifiedAtLabel: string | null;
}) {
  const router = useRouter();
  const [verified, setVerified] = useState(verifiedAtLabel !== null);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [verifyState, setVerifyState] = useState<VerifyState>("idle");
  const [message, setMessage] = useState("");
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanMessage, setScanMessage] = useState("");
  // Uma chave por intenção: um duplo clique não cria duas varreduras.
  const scanKey = useRef<string | null>(null);

  const record = txtRecord(verifyToken);
  const isDomain = kind === "domain";

  const handleScan = async () => {
    if (scanState === "sending") return;
    setScanState("sending");
    setScanMessage("");
    scanKey.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": scanKey.current,
          ...csrfHeaders(),
        },
        body: JSON.stringify({ assetId }),
      });
      const body = (await response.json().catch(() => null)) as RunBody | null;
      if (!response.ok || !body?.run?.id) {
        setScanState("error");
        setScanMessage(scanErrorMessage(body));
        scanKey.current = null;
        return;
      }
      router.push(`/runs/${body.run.id}` as Route);
    } catch {
      setScanState("error");
      setScanMessage("Sem conexão com o servidor. Verifique a rede e tente de novo.");
      scanKey.current = null;
    }
  };

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard indisponível");
      }
      await navigator.clipboard.writeText(record);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 2400);
  };

  const handleVerify = async () => {
    if (verifyState === "sending") return;
    setVerifyState("sending");
    setMessage("");

    try {
      const response = await fetch(`/api/assets/${assetId}/verify`, {
        method: "POST",
        credentials: "same-origin",
        headers: { ...csrfHeaders() },
      });
      const body = (await response.json().catch(() => null)) as ApiBody | null;

      if (!response.ok) {
        setVerifyState("error");
        setMessage(verifyErrorMessage(body));
        return;
      }

      if (body?.state === "verified") {
        setVerified(true);
        setVerifyState("verified");
        setMessage("Posse confirmada.");
        router.refresh();
        return;
      }

      setVerifyState("pending");
      setMessage(
        "Registro ainda não encontrado. Publique-o e aguarde a propagação do DNS; depois verifique de novo.",
      );
    } catch {
      setVerifyState("error");
      setMessage("Sem conexão com o servidor. Verifique a rede e tente novamente.");
    }
  };

  if (verified) {
    return (
      <section
        key="verified"
        aria-labelledby="ownership-title"
        className="fx-enter rounded-lg border border-border bg-surface px-5 py-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <OwnershipBadge verified />
            <div className="min-w-0">
              <h2 id="ownership-title" className="text-[14px] font-medium text-fg">
                Posse confirmada
              </h2>
              <p className="mt-0.5 text-[13px] text-fg-3">
                {verifiedAtLabel
                  ? `Verificado em ${verifiedAtLabel}. O alvo pode ser varrido.`
                  : "O alvo pode ser varrido."}
              </p>
            </div>
          </div>
          <Button onClick={() => void handleScan()} loading={scanState === "sending"}>
            Pedir varredura
          </Button>
        </div>
        {scanMessage ? (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {scanMessage}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="ownership-title"
      className="rounded-lg border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ownership-title" className="text-[16px] font-semibold text-fg">
            Prove a posse
          </h2>
          <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-fg-2">
            {isDomain
              ? "Publique este registro TXT no DNS do domínio. A propagação pode levar alguns minutos. Sem acesso ao DNS, sirva o valor em /.well-known/profanus-verify.txt."
              : "Sirva este valor em /.well-known/profanus-verify.txt neste IP (HTTPS e, em último caso, HTTP): resposta 2xx, sem redirecionamento, até 4 KiB."}
          </p>
        </div>
        <OwnershipBadge verified={false} />
      </div>

      {isDomain ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-bg px-3 py-2">
          <span className="text-[12.5px] text-fg-3">Nome</span>
          <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-fg">_profanus.{value}</code>
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg px-3 py-2">
        <span className="text-[12.5px] text-fg-3">{isDomain ? "Valor" : "Conteúdo"}</span>
        <code
          className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-fg"
          style={{ userSelect: "all" }}
        >
          {record}
        </code>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`Copiar registro TXT de ${value}`}
          className="inline-flex h-8 shrink-0 items-center rounded-md border border-border px-2.5 text-[12.5px] font-medium text-fg-2 transition-[color,border-color,scale] duration-(--motion-dur-1) ease-out active:scale-[0.98] hover-fine:border-void-600 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {copyState === "copied" ? "Copiado" : copyState === "failed" ? "Falhou" : "Copiar"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          onClick={() => void handleVerify()}
          loading={verifyState === "sending"}
          size="sm"
        >
          Verificar posse
        </Button>
        {message ? (
          <p
            role="status"
            className={[
              "text-xs",
              verifyState === "error"
                ? "text-crit"
                : verifyState === "verified"
                  ? "text-ok"
                  : "text-warn",
            ].join(" ")}
          >
            <span key={message} className="fx-enter inline-block">
              {message}
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
