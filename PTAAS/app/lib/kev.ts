import { unstable_cache } from "next/cache";

/**
 * Catálogo KEV (Known Exploited Vulnerabilities) da CISA: CVEs com exploração
 * confirmada, cada um com as CWEs da causa. O JSON inteiro passa de 1,9 MB —
 * acima do teto de 2 MB do cache de fetch do Next quando crescer — então o
 * fetch não é cacheado e o que fica em cache é só o recorte já reduzido.
 */
const KEV_URL =
  "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

export const KEV_REVALIDATE_S = 3600;

export interface KevEntry {
  cve: string;
  vendor: string;
  product: string;
  added: string; // AAAA-MM-DD
  cwes: string[];
  ransomware: boolean;
}

export interface KevSnapshot {
  version: string;
  total: number;
  latest: KevEntry[];
}

interface RawKev {
  catalogVersion?: unknown;
  count?: unknown;
  vulnerabilities?: unknown;
}

interface RawEntry {
  cveID?: unknown;
  vendorProject?: unknown;
  product?: unknown;
  dateAdded?: unknown;
  cwes?: unknown;
  knownRansomwareCampaignUse?: unknown;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

function toEntry(raw: RawEntry): KevEntry | null {
  const cve = str(raw.cveID);
  const added = str(raw.dateAdded);
  if (!/^CVE-\d{4}-\d+$/.test(cve) || !/^\d{4}-\d{2}-\d{2}$/.test(added))
    return null;
  return {
    cve,
    vendor: str(raw.vendorProject),
    product: str(raw.product),
    added,
    cwes: Array.isArray(raw.cwes)
      ? raw.cwes.filter((c): c is string => /^CWE-\d+$/.test(str(c)))
      : [],
    ransomware: raw.knownRansomwareCampaignUse === "Known",
  };
}

const loadKev = unstable_cache(
  async (limit: number): Promise<KevSnapshot> => {
    const res = await fetch(KEV_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`KEV ${res.status}`);
    const data = (await res.json()) as RawKev;
    const list = Array.isArray(data.vulnerabilities)
      ? (data.vulnerabilities as RawEntry[])
      : [];
    const entries = list.map(toEntry).filter((e): e is KevEntry => e !== null);
    // dateAdded empata muito (vários por dia): desempate pelo id mais recente.
    entries.sort(
      (a, b) =>
        b.added.localeCompare(a.added) ||
        b.cve.localeCompare(a.cve, "en", { numeric: true }),
    );
    return {
      version: str(data.catalogVersion),
      total: typeof data.count === "number" ? data.count : entries.length,
      latest: entries.slice(0, limit),
    };
  },
  ["kev-latest"],
  { revalidate: KEV_REVALIDATE_S },
);

/** null quando a CISA não responde: a falha não entra no cache, a próxima visita tenta de novo. */
export async function latestKev(limit = 6): Promise<KevSnapshot | null> {
  try {
    return await loadKev(limit);
  } catch {
    return null;
  }
}
