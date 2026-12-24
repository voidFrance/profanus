"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatBrl } from "@/app/(app)/_components/credit-ui";
import { csrfHeaders } from "@/app/(app)/assets/csrf";
import { BtnIcon, Button } from "@/components/ui/button";
import type { CreditPackageRow } from "@/lib/queries/credits";

interface ActivePixCharge {
  paymentId: string;
  gatewayPaymentId: string;
  packageCode: string;
  packageName: string;
  amountCents: number;
  listPriceCents?: number;
  coupon?: string | null;
  creditsGranted: number;
  brCode: string;
  brCodeBase64: string;
  expiresAt: string | null;
  status: "pending" | "approved" | "failed" | "refunded";
  balanceAfter?: number | undefined;
}

const POLL_INTERVAL_MS = 4000;
const PENDING_CHARGE_STORAGE_KEY = "profanus:pending_pix_charge_v1";

function isChargeExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (!Number.isFinite(parsed)) return false;
  return parsed <= Date.now();
}

function parseStoredCharge(raw: string): ActivePixCharge | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  const {
    paymentId,
    gatewayPaymentId,
    packageCode,
    packageName,
    amountCents,
    creditsGranted,
    brCode,
    brCodeBase64,
    expiresAt,
    status,
  } = obj;

  if (
    typeof paymentId !== "string" ||
    paymentId.trim().length === 0 ||
    typeof gatewayPaymentId !== "string" ||
    gatewayPaymentId.trim().length === 0 ||
    typeof packageCode !== "string" ||
    packageCode.trim().length === 0 ||
    typeof packageName !== "string" ||
    packageName.trim().length === 0 ||
    typeof amountCents !== "number" ||
    !Number.isFinite(amountCents) ||
    amountCents <= 0 ||
    typeof creditsGranted !== "number" ||
    !Number.isFinite(creditsGranted) ||
    creditsGranted <= 0 ||
    typeof brCode !== "string" ||
    brCode.trim().length === 0 ||
    typeof brCodeBase64 !== "string" ||
    brCodeBase64.trim().length === 0 ||
    !(expiresAt === null || typeof expiresAt === "string") ||
    status !== "pending"
  ) {
    return null;
  }

  return {
    paymentId,
    gatewayPaymentId,
    packageCode,
    packageName,
    amountCents,
    creditsGranted,
    brCode,
    brCodeBase64,
    expiresAt,
    status: "pending",
  };
}

function readStoredCharge():
  | { kind: "empty" }
  | { kind: "invalid" }
  | { kind: "valid"; charge: ActivePixCharge } {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PENDING_CHARGE_STORAGE_KEY);
  } catch {
    return { kind: "empty" };
  }
  if (raw === null) return { kind: "empty" };
  const parsed = parseStoredCharge(raw);
  if (!parsed) return { kind: "invalid" };
  return { kind: "valid", charge: parsed };
}

function saveStoredCharge(charge: ActivePixCharge): void {
  try {
    window.sessionStorage.setItem(
      PENDING_CHARGE_STORAGE_KEY,
      JSON.stringify(charge),
    );
  } catch {
    // Armazenamento indisponível ou bloqueado pelo navegador.
  }
}

function clearStoredCharge(): void {
  try {
    window.sessionStorage.removeItem(PENDING_CHARGE_STORAGE_KEY);
  } catch {
    // Armazenamento indisponível ou bloqueado pelo navegador.
  }
}

function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function readErrorMessage(body: unknown, fallback: string): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "message" in body &&
    typeof (body as { message?: unknown }).message === "string"
  ) {
    const msg = (body as { message: string }).message.trim();
    if (msg.length > 0) return msg;
  }
  return fallback;
}

export function PixCheckout({
  packages,
  gatewayEnabled,
}: {
  packages: CreditPackageRow[];
  gatewayEnabled: boolean;
}) {
  const router = useRouter();
  const [coupon, setCoupon] = useState("");
  const [creatingCode, setCreatingCode] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [charge, setCharge] = useState<ActivePixCharge | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hadChargeRef = useRef(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const pollStatus = useCallback(
    async (paymentId: string, manual = false) => {
      if (manual) setChecking(true);
      try {
        const res = await fetch(`/api/credits/payments/${paymentId}`, {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (res.status === 404) {
          setCharge((prev) =>
            prev && prev.paymentId === paymentId ? null : prev,
          );
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          status?: string;
          balance?: number;
        };
        if (data.status === "approved") {
          setCharge((prev) =>
            prev && prev.paymentId === paymentId
              ? {
                  ...prev,
                  status: "approved",
                  balanceAfter:
                    typeof data.balance === "number" ? data.balance : undefined,
                }
              : prev,
          );
          router.refresh();
        } else if (data.status === "failed" || data.status === "refunded") {
          setCharge((prev) =>
            prev && prev.paymentId === paymentId
              ? { ...prev, status: data.status as "failed" | "refunded" }
              : prev,
          );
        }
      } catch {
        // Polling resiliente: tenta novamente no próximo ciclo.
      } finally {
        if (manual) setChecking(false);
      }
    },
    [router],
  );

  useEffect(() => {
    const stored = readStoredCharge();
    if (stored.kind === "empty") return;
    if (stored.kind === "invalid" || isChargeExpired(stored.charge.expiresAt)) {
      clearStoredCharge();
      return;
    }
    if (!gatewayEnabled) return;
    setCharge(stored.charge);
    void pollStatus(stored.charge.paymentId, false);
  }, [gatewayEnabled, pollStatus]);

  useEffect(() => {
    if (charge) {
      hadChargeRef.current = true;
      if (charge.status === "pending" && !isChargeExpired(charge.expiresAt)) {
        saveStoredCharge(charge);
      } else {
        clearStoredCharge();
      }
      return;
    }
    if (hadChargeRef.current) {
      clearStoredCharge();
    }
  }, [charge]);

  useEffect(() => {
    if (!charge || charge.status !== "pending") return;
    const id = charge.paymentId;
    const expiresAt = charge.expiresAt;
    let expired = false;

    const expireLocally = () => {
      if (expired) return;
      expired = true;
      void pollStatus(id, false);
      setCharge((prev) =>
        prev && prev.paymentId === id && prev.status === "pending"
          ? { ...prev, status: "failed" }
          : prev,
      );
    };

    if (isChargeExpired(expiresAt)) {
      expireLocally();
      return;
    }

    const timer = setInterval(() => {
      if (isChargeExpired(expiresAt)) {
        clearInterval(timer);
        expireLocally();
        return;
      }
      if (document.visibilityState === "visible") {
        void pollStatus(id, false);
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && isChargeExpired(expiresAt)) {
        clearInterval(timer);
        expireLocally();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [charge, pollStatus]);

  async function handleCreatePix(packageCode: string) {
    setError(null);
    setCopied(false);
    setCreatingCode(packageCode);
    try {
      const res = await fetch("/api/credits/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...csrfHeaders(),
        },
        body: JSON.stringify({
          packageCode,
          ...(coupon.trim() ? { coupon: coupon.trim() } : {}),
        }),
      });
      const body = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        setError(
          readErrorMessage(
            body,
            "Não foi possível gerar a cobrança Pix. Tente novamente.",
          ),
        );
        return;
      }
      const created = body as ActivePixCharge;
      setCharge({ ...created, status: "pending" });
    } catch {
      setError("Falha de rede ao gerar cobrança Pix. Tente novamente.");
    } finally {
      setCreatingCode(null);
    }
  }

  async function handleCopyCode() {
    if (!charge?.brCode) return;
    try {
      await navigator.clipboard.writeText(charge.brCode);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 3000);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione o código manualmente.");
    }
  }

  if (packages.length === 0) {
    return (
      <p className="mt-3 text-body text-alabaster-300">
        Nenhum pacote de créditos ativo no momento.
      </p>
    );
  }

  const expiresLabel = charge ? formatTime(charge.expiresAt) : null;

  return (
    <div className="mt-4 space-y-5">
      {error && (
        <div
          role="alert"
          className="border border-ember bg-void-950 px-4 py-3 font-mono text-micro text-ember-text"
        >
          {error}
        </div>
      )}

      <label className="block max-w-xs">
        <span className="font-mono text-micro uppercase text-alabaster-400">Cupom</span>
        <input
          value={coupon}
          onChange={(event) => setCoupon(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          maxLength={32}
          placeholder="30PROFANUS"
          className="mt-1 w-full border border-line-ui bg-void-950 px-3 py-2 font-mono text-body uppercase text-alabaster-100"
        />
      </label>

      <div className="grid gap-4 md:grid-cols-3">
        {packages.map((pkg) => {
          const totalCredits = pkg.credits + pkg.bonusCredits;
          const isFeatured = pkg.code === "continuo";
          const isCreating = creatingCode === pkg.code;
          return (
            <div
              key={pkg.code}
              className={`flex flex-col justify-between border p-5 ${
                isFeatured
                  ? "border-ember/70 bg-void-950"
                  : "border-void-700 bg-void-950"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-micro uppercase text-alabaster-300">
                    {pkg.name}
                  </h3>
                  {isFeatured && (
                    <span className="border border-ember/60 px-1.5 py-0.5 font-mono text-[10px] uppercase text-ember-text">
                      recomendado
                    </span>
                  )}
                </div>

                <p className="mt-3 font-display text-h2 tabular-nums text-alabaster-100">
                  {formatBrl(pkg.priceCents)}
                </p>

                <p className="mt-1 font-mono text-micro tabular-nums text-alabaster-300">
                  {totalCredits.toLocaleString("pt-BR")}{" "}
                  {totalCredits === 1 ? "crédito" : "créditos"}
                  {pkg.bonusCredits > 0
                    ? ` (+${pkg.bonusCredits.toLocaleString("pt-BR")} bônus)`
                    : ""}
                </p>
              </div>

              <div className="mt-5">
                <Button
                  type="button"
                  variant={isFeatured ? "primary" : "outline"}
                  size="md"
                  className="w-full"
                  loading={isCreating}
                  disabled={!gatewayEnabled || creatingCode !== null}
                  onClick={() => handleCreatePix(pkg.code)}
                >
                  {isCreating ? "Gerando Pix..." : "Gerar Pix"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {!gatewayEnabled && (
        <p className="font-mono text-micro text-alabaster-400">
          Pagamento via Pix indisponível neste ambiente. Configure ABACATEPAY_API_KEY para habilitar.
        </p>
      )}

      {charge && (
        <div
          aria-live="polite"
          className={`border p-5 ${
            charge.status === "approved"
              ? "border-state-verified/60 bg-void-950"
              : charge.status === "failed"
                ? "border-ember/60 bg-void-950"
                : "border-void-700 bg-void-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 pb-3">
            <div>
              <p className="font-mono text-micro uppercase text-alabaster-400">
                Cobrança Pix · {charge.packageName}
              </p>
              <p className="mt-1 font-mono text-body tabular-nums text-alabaster-100">
                {formatBrl(charge.amountCents)} ·{" "}
                {charge.creditsGranted.toLocaleString("pt-BR")}{" "}
                {charge.creditsGranted === 1 ? "crédito" : "créditos"}
              </p>
              {charge.coupon &&
              charge.listPriceCents &&
              charge.listPriceCents > charge.amountCents ? (
                <p className="mt-1 font-mono text-micro text-alabaster-400">
                  Cupom {charge.coupon}. De {formatBrl(charge.listPriceCents)} por{" "}
                  {formatBrl(charge.amountCents)}.
                </p>
              ) : null}
            </div>

            <span
              className={`font-mono text-micro uppercase ${
                charge.status === "approved"
                  ? "text-state-verified"
                  : charge.status === "failed"
                    ? "text-ember-text"
                    : "text-alabaster-300"
              }`}
            >
              {charge.status === "approved"
                ? "Pagamento confirmado"
                : charge.status === "failed"
                  ? "Cobrança expirada"
                  : "Aguardando pagamento"}
            </span>
          </div>

          {charge.status === "pending" && (
            <div className="mt-5 grid gap-6 md:grid-cols-[208px_1fr]">
              <div className="flex flex-col items-start gap-2">
                <img
                  src={charge.brCodeBase64}
                  alt="QR Code Pix para pagamento de créditos"
                  width={200}
                  height={200}
                  className="size-48 border border-void-700 bg-white p-2"
                />
                {expiresLabel && (
                  <p className="font-mono text-micro tabular-nums text-alabaster-400">
                    Válido até {expiresLabel}
                  </p>
                )}
              </div>

              <div className="flex flex-col justify-between gap-4">
                <div>
                  <label
                    htmlFor="pix-brcode"
                    className="block font-mono text-micro uppercase text-alabaster-400"
                  >
                    Pix Copia e Cola
                  </label>
                  <textarea
                    id="pix-brcode"
                    readOnly
                    rows={4}
                    value={charge.brCode}
                    onFocus={(e) => e.currentTarget.select()}
                    className="mt-2 w-full resize-none border border-void-700 bg-void-900 p-3 font-mono text-micro text-alabaster-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                  />
                  <p className="mt-2 text-micro text-alabaster-400">
                    Escaneie o QR Code ou copie o código no aplicativo do banco. Os créditos entram automaticamente após a confirmação.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={handleCopyCode}
                  >
                    <BtnIcon name="copy" />
                    {copied ? "Código copiado" : "Copiar código Pix"}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    loading={checking}
                    onClick={() => pollStatus(charge.paymentId, true)}
                  >
                    <BtnIcon name="refresh" />
                    Verificar pagamento
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={() => setCharge(null)}
                  >
                    Fechar
                  </Button>
                </div>
              </div>
            </div>
          )}

          {charge.status === "approved" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-body text-alabaster-200">
                {charge.creditsGranted.toLocaleString("pt-BR")} créditos adicionados à carteira.
                {charge.balanceAfter !== undefined
                  ? ` Saldo atual: ${charge.balanceAfter.toLocaleString("pt-BR")} créditos.`
                  : ""}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCharge(null)}
              >
                Fechar
              </Button>
            </div>
          )}

          {charge.status === "failed" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-body text-alabaster-300">
                Esta cobrança expirou ou foi cancelada. Gere um novo Pix para concluir a compra.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleCreatePix(charge.packageCode)}
              >
                Gerar novo Pix
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
