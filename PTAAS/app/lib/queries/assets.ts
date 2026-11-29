import { eq } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets } from '@/db/schema';

export interface AssetOption {
  id: string;
  kind: string;
  value: string;
  verifiedAt: Date | null;
}

/** Alvos da org para os filtros do console (sem tokens nem segredos). */
export async function listAssetOptions(orgId: string): Promise<AssetOption[]> {
  return withTenant(orgId, async (tx) =>
    tx
      .select({
        id: assets.id,
        kind: assets.kind,
        value: assets.value,
        verifiedAt: assets.verifiedAt,
      })
      .from(assets)
      .where(eq(assets.orgId, orgId))
      .orderBy(assets.value),
  );
}
