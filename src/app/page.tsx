import { DashboardClient } from "@/components/DashboardClient";
import { loadCompetitorsData, loadThamrinBrandsData } from "@/lib/llm";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const brands = loadCompetitorsData();
  const thamrinBrands = loadThamrinBrandsData();
  return <DashboardClient brands={brands} thamrinBrands={thamrinBrands} />;
}
