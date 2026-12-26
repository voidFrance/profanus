import { and, desc, eq } from "drizzle-orm";
import type { ReactNode } from "react";
import { withTenant } from "@/db/client";
import { authorizations } from "@/db/schema";
import { StatusMark, type StatusKind } from "@/components/ui/status-mark";
import { formatDetected } from "@/lib/queries/format";
import { AuthorizationModal } from "./authorization-modal";

type AuthState = "active" | "scheduled" | "expired" | "revoked";

const STATE_META: Record<AuthState, { label: string; kind: StatusKind; hint: string }> = {
  active: { label: "Vigente", kind: "verified", hint: "A janela está aberta: varreduras podem ser agendadas." },
  scheduled: { label: "Agendada", kind: "queued", hint: "A janela ainda não começou. Nenhuma varredura roda antes dela." },
  expired: { label: "Expirada", kind: "error", hint: "A janela terminou. Declare uma nova autorização para varrer este alvo." },
  revoked: { label: "Revogada", kind: "error", hint: "Esta autorização foi revogada. Nenhuma varredura roda sob ela." },
};

export interface AssetAuthorization {
  id: string;
  windowFrom: Date;
  windowTo: Date;
  methods: string[];
  exclusions: string[];
  maxRps: number;
  revokedAt: Date | null;
  termsVersion: string | null;
  declared: boolean;
}

/** Autorização mais recente do alvo (revogadas incluídas), sob RLS. */
export async function getAssetAuthorization(
  orgId: string,
  assetId: string,
): Promise<AssetAuthorization | null> {
  return withTenant(orgId, async (tx) => {
    const [row] = await tx
      .select()
      .from(authorizations)
      .where(and(eq(authorizations.orgId, orgId), eq(authorizations.assetId, assetId)))
      .orderBy(desc(authorizations.createdAt))
      .limit(1);
    if (!row) return null;
    return {
      id: row.id,
      windowFrom: row.windowFrom,
      windowTo: row.windowTo,
      methods: row.methods,
      exclusions: row.exclusions,
      maxRps: row.maxRps,
      revokedAt: row.revokedAt,
      termsVersion: row.termsVersion,
      declared: row.termsVersion !== null && row.acceptedAt !== null,
    };
  });
}

function stateOf(auth: AssetAuthorization, now: number): AuthState {
  if (auth.revokedAt) return "revoked";
  if (now < auth.windowFrom.getTime()) return "scheduled";
  if (now >= auth.windowTo.getTime()) return "expired";
  return "active";
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-void-900 px-4 py-3.5">
      <dt className="font-mono text-micro uppercase text-alabaster-400">{label}</dt>
      <dd className="mt-1.5 break-words text-body text-alabaster-100">{children}</dd>
    </div>
  );
}

/**
 * Autorização do alvo: janela, métodos, exclusões, taxa máxima, estado
 * (inclusive revogada) e link para a carta renderizada. Servidor: a carta vem de
 * /api/assets/[id]/authorization-letter, que só serve autorização não revogada.
 */
export async function AuthorizationPanel({
  orgId,
  assetId,
  assetValue,
  isVerified,
}: {
  orgId: string;
  assetId: string;
  assetValue: string;
  isVerified: boolean;
}) {
  let auth: AssetAuthorization | null;
  try {
    auth = await getAssetAuthorization(orgId, assetId);
  } catch {
    return (
      <section aria-labelledby="asset-auth-title" className="frame px-4 py-4">
        <h2 id="asset-auth-title" className="text-body font-medium text-alabaster-100">Autorização</h2>
        <p role="alert" className="mt-2 text-body text-crit">
          Não conseguimos carregar a autorização agora. Recarregue a página em alguns minutos.
        </p>
      </section>
    );
  }

  if (!auth) {
    return (
      <section aria-labelledby="asset-auth-title" className="frame px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="asset-auth-title" className="text-body font-medium text-alabaster-100">Autorização</h2>
            <p className="mt-1 text-body text-alabaster-300">
              Nenhuma autorização declarada para este alvo. Sem ela, nenhuma varredura roda.
            </p>
          </div>
          <AuthorizationModal
            assetId={assetId}
            assetValue={assetValue}
            isVerified={isVerified}
            hasActiveAuth={false}
          />
        </div>
      </section>
    );
  }

  const state = stateOf(auth, Date.now());
  const meta = STATE_META[state];
  const letterHref = `/api/assets/${assetId}/authorization-letter`;

  return (
    <section aria-labelledby="asset-auth-title" className="frame">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 px-4 py-3">
        <div className="flex items-center gap-3">
          <h2 id="asset-auth-title" className="text-body font-medium text-alabaster-100">Autorização</h2>
          <StatusMark kind={meta.kind}>{meta.label}</StatusMark>
        </div>
        <AuthorizationModal
          assetId={assetId}
          assetValue={assetValue}
          isVerified={isVerified}
          hasActiveAuth={state === "active" || state === "scheduled"}
        />
      </header>
      <p className="px-4 pt-3 text-body text-alabaster-300">
        {meta.hint}
        {state === "revoked" && auth.revokedAt ? ` Revogada em ${formatDetected(auth.revokedAt)}.` : ""}
      </p>
      <dl className="mt-3 grid grid-cols-1 gap-px border-t border-void-700 bg-void-700 sm:grid-cols-2 lg:grid-cols-4">
        <Cell label="Janela">
          <span className="font-mono text-micro tabular-nums">
            {formatDetected(auth.windowFrom)}
            <br />
            até {formatDetected(auth.windowTo)}
          </span>
        </Cell>
        <Cell label="Métodos">{auth.methods.length ? auth.methods.join(", ") : "—"}</Cell>
        <Cell label="Exclusões">{auth.exclusions.length ? auth.exclusions.join(", ") : "Nenhuma"}</Cell>
        <Cell label="Taxa máxima">
          <span className="font-mono tabular-nums">{auth.maxRps} req/s</span>
        </Cell>
      </dl>
      <footer className="border-t border-void-700 px-4 py-3 text-body">
        {state === "revoked" ? (
          <span className="text-alabaster-400">A carta de uma autorização revogada não é mais emitida.</span>
        ) : auth.declared ? (
          <a
            href={letterHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Ver carta de autorização
          </a>
        ) : (
          <span className="text-alabaster-400">Autorização anterior ao aceite dos Termos: sem carta.</span>
        )}
      </footer>
    </section>
  );
}
