/**
 * Reconciliação periódica de pagamentos Pix pendentes (worker -> app via loopback HMAC).
 *
 * Extraído de index.mjs para ser testável isoladamente sem arrancar o worker.
 * Assina `ts.nonce.body` com PROFANUS_HMAC (mesmo contrato de app/lib/hmac.ts).
 */
import crypto from 'node:crypto';

export const RECONCILE_PATH = '/api/internal/payments/reconcile';

/** Deriva o endpoint de reconciliação a partir do callbackUrl local do worker. */
export function deriveReconcileUrl(callbackUrl) {
  const url = new URL(callbackUrl);
  url.pathname = RECONCILE_PATH;
  url.search = '';
  url.hash = '';
  return url.toString();
}

/** Assina `ts.nonce.body` com HMAC-SHA256 em hex (compatível com app/lib/hmac.ts). */
export function signInternalRequest(secret, ts, nonce, body) {
  return crypto
    .createHmac('sha256', secret)
    .update(String(ts), 'utf8')
    .update('.', 'utf8')
    .update(String(nonce), 'utf8')
    .update('.', 'utf8')
    .update(body, 'utf8')
    .digest('hex');
}

/**
 * Dispara uma rodada de reconciliação de pagamentos Pix pendentes na app local.
 * Nunca lança erro fatal no loop do worker: registra falhas no log estruturado.
 */
export async function reconcilePaymentsOnce(
  options,
  log = () => {},
  fetchImpl = fetch,
) {
  const {
    reconcileUrl,
    hmacSecret,
    timeoutMs = 15000,
    limit = 50,
    maxAgeHours = 72,
  } = options;

  const body = JSON.stringify({ limit, maxAgeHours });
  const ts = Math.floor(Date.now() / 1000);
  const nonce = `reconcile-${crypto.randomUUID()}`;
  const sig = signInternalRequest(hmacSecret, ts, nonce, body);

  try {
    const res = await fetchImpl(reconcileUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-prof-ts': String(ts),
        'x-prof-nonce': nonce,
        'x-prof-sig': sig,
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 503) {
      return { ok: false, unconfigured: true, status: 503 };
    }

    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // resposta não-JSON
    }

    if (!res.ok) {
      log('warn', 'payments.reconcile_failed', {
        status: res.status,
        code: json?.code ?? null,
      });
      return { ok: false, status: res.status };
    }

    if (
      (json?.confirmed ?? 0) > 0 ||
      (json?.failed ?? 0) > 0 ||
      (json?.amountMismatches ?? 0) > 0 ||
      (json?.errors ?? 0) > 0
    ) {
      log('info', 'payments.reconciled', {
        checked: json.checked ?? 0,
        confirmed: json.confirmed ?? 0,
        alreadyApproved: json.alreadyApproved ?? 0,
        failed: json.failed ?? 0,
        stillPending: json.stillPending ?? 0,
        amountMismatches: json.amountMismatches ?? 0,
        errors: json.errors ?? 0,
      });
    }

    return { ok: true, status: res.status, result: json };
  } catch (err) {
    log('warn', 'payments.reconcile_error', {
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
