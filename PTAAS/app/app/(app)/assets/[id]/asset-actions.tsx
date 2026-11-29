"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { OwnershipBadge } from "@/app/(app)/_components/status";
import { csrfHeaders } from "../csrf";
import { txtRecord } from "../token";

type VerifyState = "idle" | "sending" | "verified" | "pending" | "error";
type CopyState = "idle" | "copied" | "failed";

interface ApiBody {
  code?: string;
  state?: string;
  verifiedAt?: string;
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
  value,
  verifyToken,
  verifiedAtLabel,
}: {
  assetId: string;
  value: string;
  verifyToken: string;
  verifiedAtLabel: string | null;
}) {
  const router = useRouter();
  const [verified, setVerified] = useState(verifiedAtLabel !== null);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [verifyState, setVerifyState] = useState<VerifyState>("idle");
  const [message, setMessage] = useState("");

  const record = txtRecord(verifyToken);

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
        "TXT ainda não encontrado. Publique o registo e aguarde a propagação DNS; repita a verificação.",
      );
    } catch {
      setVerifyState("error");
      setMessage("Sem ligação ao servidor. Verifique a rede e tente novamente.");
    }
  };

  if (verified) {
    return (
      <section
        key="verified"
        aria-labelledby="ownership-title"
        className="fx-enter flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-void-700 bg-void-900 px-5 py-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <OwnershipBadge verified />
          <div className="min-w-0">
            <h2 id="ownership-title" className="text-sm font-medium text-alabaster-100">
              Posse confirmada
            </h2>
            <p className="mt-0.5 text-xs text-alabaster-400">
              {verifiedAtLabel
                ? `Verificado em ${verifiedAtLabel}.`
                : "O alvo está pronto para a próxima varredura."}
            </p>
          </div>
        </div>
        <p className="text-xs text-alabaster-400">{value}</p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="ownership-title"
      className="rounded-[10px] border border-void-700 bg-void-900 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ownership-title" className="text-base font-medium text-alabaster-100">
            Prove a posse
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-alabaster-300">
            Publique este registo TXT no DNS do domínio. A propagação pode levar alguns minutos.
          </p>
        </div>
        <OwnershipBadge verified={false} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-void-700 bg-void-950 px-3 py-2">
        <code
          className="min-w-0 flex-1 break-all font-mono text-xs text-alabaster-300"
          style={{ userSelect: "all" }}
        >
          {record}
        </code>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`Copiar registo TXT de ${value}`}
          className="inline-flex h-7 shrink-0 items-center rounded-sm border border-void-700 px-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-alabaster-400 transition-[color,border-color,scale] duration-(--motion-dur-1) ease-out active:scale-[0.98] hover-fine:border-void-600 hover-fine:text-alabaster-100"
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
