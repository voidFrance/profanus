import crypto from 'node:crypto';

/**
 * scope.json v1 (contrato A1). Canonical form identical to the engine's
 * `json.dumps(o, sort_keys=True, separators=(",",":"), ensure_ascii=True)`.
 */
export interface Scope {
  v: 1;
  intake_sha256?: string;
  run_id: string;
  org_id: string;
  asset_id: string;
  authorization_id: string;
  mode: 'live' | 'fixture';
  profile: 'quick' | 'standard' | 'deep' | 'avulso';
  asset_kind: 'domain' | 'ip';
  host: string;
  verified_ips: string[];
  ports: number[];
  methods: string[];
  exclusions: string[];
  max_rps: number;
  window_from: string;
  window_to: string;
  issued_at: string;
  terms_version: string;
  letter_version: string;
}

export class ScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScopeError';
  }
}

const ASCII_PRINTABLE = /^[\x20-\x7e]*$/;

function canon(value: unknown, path: string): string {
  if (typeof value === 'string') {
    if (!ASCII_PRINTABLE.test(value)) throw new ScopeError(`non-ascii string at ${path}`);
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new ScopeError(`non-integer number at ${path}`);
    }
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v, i) => canon(v, `${path}[${i}]`)).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys
      .map((k) => {
        if (!ASCII_PRINTABLE.test(k)) throw new ScopeError(`non-ascii key at ${path}`);
        return `${JSON.stringify(k)}:${canon(obj[k], `${path}.${k}`)}`;
      })
      .join(',')}}`;
  }
  throw new ScopeError(`unsupported value at ${path}`);
}

export function canonicalScope(scope: Scope | Record<string, unknown>): string {
  return canon(scope, '$');
}

export function scopeSha256(scope: Scope | Record<string, unknown>): string {
  return crypto.createHash('sha256').update(canonicalScope(scope), 'utf8').digest('hex');
}

/** "YYYY-MM-DDTHH:MM:SSZ", UTC, second precision. */
export function scopeTimestamp(d: Date): string {
  return `${d.toISOString().slice(0, 19)}Z`;
}
