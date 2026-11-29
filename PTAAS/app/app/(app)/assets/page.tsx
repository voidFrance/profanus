import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AssetsView } from "./assets-view";
import { loadAssets } from "./data";

export const metadata = { title: "Alvos" };

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ novo?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const assets = await loadAssets(session.orgId);
  const initialNew = (Array.isArray(params.novo) ? params.novo[0] : params.novo) === "1";

  return <AssetsView initialAssets={assets} initialNew={initialNew} />;
}
