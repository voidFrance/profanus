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
  listPriceCents?: number | undefined;
  coupon?: string | null | undefined;
  creditsGranted: number;
  brCode: string;
  brCodeBase64: string;
  expiresAt: string | null;
  status: "pending" | "approved" | "failed" | "refunded";
  balanceAfter?: number | undefined;
  amountMismatch?: boolean | undefined;
}

interface CouponQuote {
  packageCode: string;
  packageName: string;
  listPriceCents: number;
  amountCents: number;
  discountCents: number;
  coupon: string;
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
    listPriceCents,
    coupon,
    creditsGranted,
    brCode,
    brCodeBase64,
    expiresAt,
    status,
    amountMismatch,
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

  const parsedListPriceCents =
    typeof listPriceCents === "number" &&
    Number.isFinite(listPriceCents) &&
    listPriceCents > 0
      ? listPriceCents
      : undefined;

  const parsedCoupon =
    typeof coupon === "string" && coupon.trim().length > 0
      ? coupon.trim()
      : null;

  return {
    paymentId,
    gatewayPaymentId,
    packageCode,
    packageName,
    amountCents,
    ...(parsedListPriceCents !== undefined
      ? { listPriceCents: parsedListPriceCents }
      : {}),
    coupon: parsedCoupon,
    creditsGranted,
    brCode,
    brCodeBase64,
    expiresAt,
    status: "pending",
    ...(amountMismatch === true ? { amountMismatch: true } : {}),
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

function isValidCouponQuote(body: unknown): body is CouponQuote {
  if (typeof body !== "object" || body === null) return false;
  const obj = body as Record<string, unknown>;
  return (
    typeof obj.packageCode === "string" &&
    typeof obj.packageName === "string" &&
    typeof obj.listPriceCents === "number" &&
    Number.isFinite(obj.listPriceCents) &&
    obj.listPriceCents > 0 &&
    typeof obj.amountCents === "number" &&
    Number.isFinite(obj.amountCents) &&
    obj.amountCents > 0 &&
    typeof obj.discountCents === "number" &&
    Number.isFinite(obj.discountCents) &&
    obj.discountCents >= 0 &&
    typeof obj.coupon === "string" &&
    obj.coupon.trim().length > 0
  );
}

export function PixCheckout({
  packages,
  gatewayEnabled,
  initialPackageCode,
}: {
  packages: CreditPackageRow[];
  gatewayEnabled: boolean;
  initialPackageCode?: string | undefined;
}) {
  const router = useRouter();
  const [coupon, setCoupon] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, CouponQuote>>({});
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [creatingCode, setCreatingCode] = useState<string | null>(null);
  const [pendingReplaceCode, setPendingReplaceCode] = useState<string | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [charge, setCharge] = useState<ActivePixCharge | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedCardRef = useRef<HTMLDivElement | null>(null);
  const didScrollRef = useRef(false);
  const hadChargeRef = useRef(false);

  const normalizedInitialCode = initialPackageCode?.trim() || null;
  const matchedInitialCode =
    normalizedInitialCode &&
    packages.some((pkg) => pkg.code === normalizedInitialCode)
      ? normalizedInitialCode
      : null;

  useEffect(() => {
    if (!matchedInitialCode || didScrollRef.current) return;
    didScrollRef.current = true;
    selectedCardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [matchedInitialCode]);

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
          amountMismatch?: boolean;
        };
        const hasMismatch = data.amountMismatch === true;
        if (data.status === "approved") {
          setPendingReplaceCode(null);
          setCharge((prev) =>
            prev && prev.paymentId === paymentId
              ? {
                  ...prev,
                  status: "approved",
                  balanceAfter:
                    typeof data.balance === "number" ? data.balance : undefined,
                  ...(hasMismatch ? { amountMismatch: true } : {}),
                }
              : prev,
          );
          router.refresh();
        } else if (data.status === "failed" || data.status === "refunded") {
          setPendingReplaceCode(null);
          setCharge((prev) =>
            prev && prev.paymentId === paymentId
              ? {
                  ...prev,
                  status: data.status as "failed" | "refunded",
                  ...(hasMismatch ? { amountMismatch: true } : {}),
                }
              : prev,
          );
        } else if (hasMismatch) {
          setCharge((prev) =>
            prev && prev.paymentId === paymentId
              ? { ...prev, amountMismatch: true }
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
    if (stored.charge.coupon) {
      setCoupon(stored.charge.coupon);
      setAppliedCoupon(stored.charge.coupon);
    }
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
      setPendingReplaceCode(null);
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

  async function handleApplyCoupon(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const code = coupon.trim();
    if (!code) {
      setAppliedCoupon(null);
      setQuotes({});
      setQuoteErrors({});
      setCouponError("Informe um código de cupom.");
      return;
    }
    setCouponError(null);
    setError(null);
    setApplyingCoupon(true);
    try {
      const results = await Promise.all(
        packages.map(async (pkg) => {
          try {
            const url = `/api/credits/quote?packageCode=${encodeURIComponent(pkg.code)}&coupon=${encodeURIComponent(code)}`;
            const res = await fetch(url, {
              method: "GET",
              headers: { Accept: "application/json" },
              cache: "no-store",
            });
            const body = (await res.json().catch(() => null)) as unknown;
            if (!res.ok) {
              return {
                ok: false as const,
                packageCode: pkg.code,
                message: readErrorMessage(
                  body,
                  "Cupom não aplicável a este pacote.",
                ),
              };
            }
            if (!isValidCouponQuote(body)) {
              return {
                ok: false as const,
                packageCode: pkg.code,
                message: "Resposta inválida ao consultar cupom.",
              };
            }
            return { ok: true as const, packageCode: pkg.code, quote: body };
          } catch {
            return {
              ok: false as const,
              packageCode: pkg.code,
              message: "Falha de rede ao consultar cupom.",
            };
          }
        }),
      );

      const nextQuotes: Record<string, CouponQuote> = {};
      const nextErrors: Record<string, string> = {};
      let firstCoupon: string | null = null;
      let firstError: string | null = null;

      for (const result of results) {
        if (result.ok) {
          nextQuotes[result.packageCode] = result.quote;
          if (!firstCoupon) firstCoupon = result.quote.coupon;
        } else {
          nextErrors[result.packageCode] = result.message;
          if (!firstError) firstError = result.message;
        }
      }

      if (Object.keys(nextQuotes).length === 0) {
        setAppliedCoupon(null);
        setQuotes({});
        setQuoteErrors({});
        setCouponError(
          firstError ?? "Não foi possível aplicar o cupom informado.",
        );
        return;
      }

      const normalizedCoupon = firstCoupon ?? code.toUpperCase();
      setCoupon(normalizedCoupon);
      setAppliedCoupon(normalizedCoupon);
      setQuotes(nextQuotes);
      setQuoteErrors(nextErrors);
    } finally {
      setApplyingCoupon(false);
    }
  }

  function handleRemoveCoupon() {
    setCoupon("");
    setAppliedCoupon(null);
    setQuotes({});
    setQuoteErrors({});
    setCouponError(null);
  }

  function handleCloseCharge() {
    setPendingReplaceCode(null);
    setCharge(null);
  }

  function handleRequestPix(packageCode: string) {
    if (charge?.status === "pending") {
      setPendingReplaceCode(packageCode);
      return;
    }
    void handleCreatePix(packageCode);
  }

  async function handleCreatePix(
    packageCode: string,
    couponOverride?: string | null,
  ) {
    setError(null);
    setCopied(false);
    setPendingReplaceCode(null);
    setCreatingCode(packageCode);
    const effectiveCoupon =
      couponOverride !== undefined
        ? couponOverride?.trim() || undefined
        : coupon.trim() || undefined;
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
          ...(effectiveCoupon ? { coupon: effectiveCoupon } : {}),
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
      setError(
        "Não foi possível copiar automaticamente. Selecione o código manualmente.",
      );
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
  const isCouponDirty =
    appliedCoupon !== null &&
    coupon.trim().toUpperCase() !== appliedCoupon.trim().toUpperCase();
  const pendingReplacePackage = pendingReplaceCode
    ? packages.find((pkg) => pkg.code === pendingReplaceCode)
    : undefined;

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

      <form onSubmit={handleApplyCoupon} className="max-w-lg space-y-2">
        <label htmlFor="pix-coupon-input" className="block">
          <span className="font-mono text-micro uppercase text-alabaster-400">
            Cupom
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="pix-coupon-input"
            value={coupon}
            onChange={(event) => {
              setCoupon(event.target.value);
              if (couponError) setCouponError(null);
            }}
            autoComplete="off"
            spellCheck={false}
            maxLength={32}
            placeholder="Código do cupom"
            className="min-w-0 flex-1 border border-line-ui bg-void-950 px-3 py-2 font-mono text-body uppercase text-alabaster-100"
          />
          <Button
            type="submit"
            variant="outline"
            size="md"
            loading={applyingCoupon}
            disabled={!gatewayEnabled || applyingCoupon || !coupon.trim()}
          >
            {applyingCoupon ? "Aplicando..." : "Aplicar cupom"}
          </Button>
          {(appliedCoupon || coupon.trim().length > 0 || couponError) && (
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={applyingCoupon}
              onClick={handleRemoveCoupon}
            >
              Remover
            </Button>
          )}
        </div>
        {couponError && (
          <p role="alert" className="font-mono text-micro text-ember-text">
            {couponError}
          </p>
        )}
        {appliedCoupon && isCouponDirty && (
          <p className="font-mono text-micro text-alabaster-400">
            Clique em &ldquo;Aplicar cupom&rdquo; para atualizar a prévia de
            desconto.
          </p>
        )}
        {appliedCoupon && !isCouponDirty && !couponError && (
          <p className="font-mono text-micro text-state-verified">
            Cupom {appliedCoupon} aplicado na prévia dos pacotes elegíveis.
          </p>
        )}
      </form>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {packages.map((pkg) => {
          const totalCredits = pkg.credits + pkg.bonusCredits;
          const isFeatured = pkg.code === "continuo";
          const isSelected = pkg.code === matchedInitialCode;
          const isCreating = creatingCode === pkg.code;
          const quote = appliedCoupon ? quotes[pkg.code] : undefined;
          const pkgQuoteError = appliedCoupon
            ? quoteErrors[pkg.code]
            : undefined;
          const hasDiscount =
            quote !== undefined &&
            quote.discountCents > 0 &&
            quote.amountCents < pkg.priceCents;

          return (
            <div
              key={pkg.code}
              ref={isSelected ? selectedCardRef : null}
              className={`flex flex-col justify-between border p-5 ${
                isSelected
                  ? "border-ember bg-void-950 ring-1 ring-ember/70"
                  : isFeatured
                    ? "border-ember/70 bg-void-950"
                    : "border-void-700 bg-void-950"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-mono text-micro uppercase text-alabaster-300">
                    {pkg.name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isSelected && (
                      <span className="border border-ember px-1.5 py-0.5 font-mono text-[10px] uppercase text-ember-text">
                        selecionado
                      </span>
                    )}
                    {isFeatured && (
                      <span className="border border-ember/60 px-1.5 py-0.5 font-mono text-[10px] uppercase text-ember-text">
                        recomendado
                      </span>
                    )}
                  </div>
                </div>

                {hasDiscount ? (
                  <div className="mt-3 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-micro tabular-nums text-alabaster-400 line-through">
                        {formatBrl(quote.listPriceCents)}
                      </span>
                      <span className="border border-state-verified/60 px-1.5 py-0.5 font-mono text-[10px] uppercase text-state-verified">
                        {quote.coupon}
                      </span>
                    </div>
                    <p className="font-display text-h2 tabular-nums text-alabaster-100">
                      {formatBrl(quote.amountCents)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 font-display text-h2 tabular-nums text-alabaster-100">
                    {formatBrl(pkg.priceCents)}
                  </p>
                )}

                <p className="mt-1 font-mono text-micro tabular-nums text-alabaster-300">
                  {totalCredits.toLocaleString("pt-BR")}{" "}
                  {totalCredits === 1 ? "crédito" : "créditos"}
                  {pkg.bonusCredits > 0
                    ? ` (+${pkg.bonusCredits.toLocaleString("pt-BR")} bônus)`
                    : ""}
                </p>

                {pkgQuoteError && (
                  <p className="mt-2 font-mono text-micro text-ember-text">
                    {pkgQuoteError}
                  </p>
                )}
              </div>

              <div className="mt-5">
                <Button
                  type="button"
                  variant={isFeatured || isSelected ? "primary" : "outline"}
                  size="md"
                  className="w-full"
                  loading={isCreating}
                  disabled={!gatewayEnabled || creatingCode !== null}
                  onClick={() => handleRequestPix(pkg.code)}
                >
                  {isCreating ? "Gerando Pix..." : "Gerar Pix"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {pendingReplaceCode && charge?.status === "pending" && (
        <div
          role="alertdialog"
          aria-label="Confirmar substituição de cobrança Pix pendente"
          className="flex flex-wrap items-center justify-between gap-4 border border-ember/70 bg-void-950 px-4 py-3"
        >
          <p className="text-body text-alabaster-200">
            Já existe um Pix pendente ({charge.packageName} ·{" "}
            <span className="tabular-nums">
              {formatBrl(charge.amountCents)}
            </span>
            ). Deseja gerar um novo Pix para{" "}
            {pendingReplacePackage?.name ?? pendingReplaceCode}?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={creatingCode === pendingReplaceCode}
              disabled={creatingCode !== null}
              onClick={() => handleCreatePix(pendingReplaceCode)}
            >
              Confirmar novo Pix
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={creatingCode !== null}
              onClick={() => setPendingReplaceCode(null)}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {!gatewayEnabled && (
        <p className="font-mono text-micro text-alabaster-400">
          Pagamento via Pix temporariamente indisponível neste ambiente. Tente
          novamente mais tarde.
        </p>
      )}

      {charge && (
        <div
          aria-live="polite"
          className={`border p-5 ${
            charge.status === "approved"
              ? "border-state-verified/60 bg-void-950"
              : charge.status === "failed" || charge.status === "refunded"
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
                  Cupom {charge.coupon}. De {formatBrl(charge.listPriceCents)}{" "}
                  por {formatBrl(charge.amountCents)}.
                </p>
              ) : null}
            </div>

            <span
              className={`font-mono text-micro uppercase ${
                charge.status === "approved"
                  ? "text-state-verified"
                  : charge.status === "failed" || charge.status === "refunded"
                    ? "text-ember-text"
                    : "text-alabaster-300"
              }`}
            >
              {charge.status === "approved"
                ? "Pagamento confirmado"
                : charge.status === "failed"
                  ? "Cobrança expirada"
                  : charge.status === "refunded"
                    ? "Pagamento estornado"
                    : "Aguardando pagamento"}
            </span>
          </div>

          {charge.amountMismatch && (
            <div
              role="alert"
              className="mt-4 border border-ember bg-void-900 px-4 py-3 font-mono text-micro text-ember-text"
            >
              O pagamento foi recebido com valor divergente da cobrança. Entre
              em contato com o suporte informando o ID do pagamento:{" "}
              <span className="select-all text-alabaster-100">
                {charge.paymentId}
              </span>
              .
            </div>
          )}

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
                    Escaneie o QR Code ou copie o código no aplicativo do banco.
                    Os créditos entram automaticamente após a confirmação.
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
                    onClick={handleCloseCharge}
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
                {charge.creditsGranted.toLocaleString("pt-BR")} créditos
                adicionados à carteira.
                {charge.balanceAfter !== undefined
                  ? ` Saldo atual: ${charge.balanceAfter.toLocaleString("pt-BR")} créditos.`
                  : ""}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCloseCharge}
              >
                Fechar
              </Button>
            </div>
          )}

          {charge.status === "failed" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-body text-alabaster-300">
                {charge.amountMismatch
                  ? "Aguarde a verificação do suporte antes de gerar um novo Pix."
                  : "Esta cobrança expirou ou foi cancelada. Gere um novo Pix para concluir a compra."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {!charge.amountMismatch && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={creatingCode === charge.packageCode}
                    disabled={!gatewayEnabled || creatingCode !== null}
                    onClick={() =>
                      handleCreatePix(
                        charge.packageCode,
                        charge.coupon ?? (coupon.trim() || appliedCoupon || null),
                      )
                    }
                  >
                    Gerar novo Pix
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleCloseCharge}
                >
                  Fechar
                </Button>
              </div>
            </div>
          )}

          {charge.status === "refunded" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-body text-alabaster-300">
                Este pagamento foi estornado e os créditos correspondentes foram
                ajustados na carteira.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCloseCharge}
              >
                Fechar
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
