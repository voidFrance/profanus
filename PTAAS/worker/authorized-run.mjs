import { createHash } from 'node:crypto';
import { domainToASCII } from 'node:url';

export function authorizedRun(row, now = Date.now()) {
  if (!row.scope_canonical || createHash('sha256').update(row.scope_canonical).digest('hex') !== row.scope_sha256) return false;
  let scope;
  try {
    scope = JSON.parse(row.scope_canonical);
  } catch {
    return false;
  }
  const host = row.kind === 'domain' ? domainToASCII(row.value.trim().replace(/\.$/, '').toLowerCase()) : row.value.trim();
  if (row.mode === 'live' && (!Array.isArray(row.intake?.classes) ||
      !row.intake.classes.length || row.intake.base !== `https://${host}`)) return false;
  return !!scope && scope.mode === row.mode && scope.run_id === row.id && scope.org_id === row.org_id &&
    scope.asset_id === row.asset_id && scope.asset_kind === row.kind &&
    scope.profile === row.profile && !!host && scope.host === host &&
    Date.parse(scope.window_from) <= now && now < Date.parse(scope.window_to) &&
    (row.intake == null ? scope.intake_sha256 === undefined :
      !!row.intake_digest && scope.intake_sha256 === row.intake_digest);
}
