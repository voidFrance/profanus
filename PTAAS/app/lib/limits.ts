/**
 * Limites de corpo e de forma (Ronda 05).
 *
 * Antes: nenhuma rota limitava o corpo, e request.json()/text() lia tudo para memoria.
 * Agora: Content-Length quando existe, leitura em streaming com cap real, e recusa de
 * JSON-bomba (profundidade > 8 ou > 1000 chaves).
 */

export const LIMITS = {
  auth: 8 * 1024,
  assets: 16 * 1024,
  callback: 4 * 1024 * 1024,
  default: 64 * 1024,
} as const;

export const MAX_JSON_DEPTH = 8;
export const MAX_JSON_KEYS = 1000;

export class BodyTooLargeError extends Error {
  readonly maxBytes: number;
  constructor(maxBytes: number) {
    super('Payload too large');
    this.name = 'BodyTooLargeError';
    this.maxBytes = maxBytes;
  }
}

export class UnsupportedMediaTypeError extends Error {
  readonly contentType: string;
  constructor(contentType: string) {
    super('Unsupported media type');
    this.name = 'UnsupportedMediaTypeError';
    this.contentType = contentType;
  }
}

export class InvalidBodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidBodyError';
  }
}

/** Resposta 413/415/400 para os erros acima; null se for outro erro. */
export function bodyErrorResponse(err: unknown): Response | null {
  if (err instanceof BodyTooLargeError) {
    return Response.json(
      { code: 'payload_too_large', field: 'body', message: 'Payload too large' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (err instanceof UnsupportedMediaTypeError) {
    return Response.json(
      { code: 'unsupported_media_type', field: 'content-type', message: 'Expected application/json' },
      { status: 415, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (err instanceof InvalidBodyError) {
    return Response.json(
      { code: 'invalid_json', field: 'body', message: err.message },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return null;
}

/** Le o corpo com cap real: se passar maxBytes, corta e atira BodyTooLargeError. */
export async function readText(req: Request, maxBytes: number = LIMITS.default): Promise<string> {
  const declared = req.headers.get('content-length');
  if (declared) {
    const n = Number(declared);
    if (Number.isFinite(n) && n > maxBytes) {
      throw new BodyTooLargeError(maxBytes);
    }
  }

  if (!req.body) {
    return '';
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          throw new BodyTooLargeError(maxBytes);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock?.();
  }

  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    throw new InvalidBodyError('Body is not valid UTF-8');
  }
}

/** Conta profundidade e chaves sem recursao (evita stack overflow no proprio parser). */
function checkShape(value: unknown, maxDepth: number, maxKeys: number): void {
  let keys = 0;
  const stack: Array<{ node: unknown; depth: number }> = [{ node: value, depth: 1 }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item) break;
    const { node, depth } = item;
    if (depth > maxDepth) {
      throw new InvalidBodyError('JSON nested too deeply');
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        stack.push({ node: child, depth: depth + 1 });
      }
      continue;
    }
    if (node && typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>);
      keys += entries.length;
      if (keys > maxKeys) {
        throw new InvalidBodyError('JSON has too many keys');
      }
      for (const [, child] of entries) {
        stack.push({ node: child, depth: depth + 1 });
      }
    }
  }
}

/** Aplica os guardas de profundidade e numero de chaves a um valor ja parseado. */
export function checkJsonShape(value: unknown): void {
  checkShape(value, MAX_JSON_DEPTH, MAX_JSON_KEYS);
}

/** Requer application/json (aceita +json) e devolve o texto dentro do cap. */
export async function readJsonText(req: Request, maxBytes: number = LIMITS.default): Promise<string> {
  const rawType = req.headers.get('content-type') ?? '';
  const mime = rawType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime !== 'application/json' && !mime.endsWith('+json')) {
    throw new UnsupportedMediaTypeError(rawType);
  }
  return readText(req, maxBytes);
}

/** Corpo JSON ja parseado, com os guardas de forma aplicados. */
export async function readJson(req: Request, maxBytes: number = LIMITS.default): Promise<unknown> {
  const text = await readJsonText(req, maxBytes);
  if (text.trim() === '') {
    throw new InvalidBodyError('Empty JSON body');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new InvalidBodyError('Invalid JSON body');
  }
  checkShape(parsed, MAX_JSON_DEPTH, MAX_JSON_KEYS);
  return parsed;
}

/** Nome de ficheiro seguro (basename + allowlist), para nunca sair do workdir. */
export function safeName(raw: string, fallback = 'item'): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 128);
  return cleaned || fallback;
}
