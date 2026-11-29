/** Tipos e rótulos partilhados entre o servidor (data.ts) e o cliente (assets-view.tsx). */

export type Severity = 'crit' | 'high' | 'med' | 'low';

export const SEVERITY_LABEL: Record<Severity, string> = {
  crit: 'CRÍTICA',
  high: 'ALTA',
  med: 'MÉDIA',
  low: 'BAIXA',
};

export const KIND_LABEL: Record<string, string> = {
  domain: 'Domínio',
  ip: 'Endereço IP',
};

export interface AssetLastRun {
  id: string;
  state: string;
  startedAtIso: string;
  startedAtLabel: string;
}

export interface AssetRow {
  id: string;
  kind: string;
  value: string;
  verifyToken: string;
  verifiedAtIso: string | null;
  verifiedAtLabel: string | null;
  createdAtIso: string;
  lastRun: AssetLastRun | null;
  maxSeverity: Severity | null;
}
