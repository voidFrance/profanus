/**
 * Nome do cookie de sessão, num módulo sem dependências de Node: o middleware (edge)
 * importa daqui; `lib/auth.ts` reexporta para o resto do servidor.
 */
export const SESSION_COOKIE_NAME = '__Host-sess';

/** Prefixos servidos pelo layout `app/(app)` — todos exigem sessão. */
export const CONSOLE_PREFIXES = ['/dashboard', '/runs', '/findings', '/assets', '/creditos'] as const;

export function isConsolePath(pathname: string): boolean {
  return CONSOLE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}