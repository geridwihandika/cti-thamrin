import { DashboardClient } from "@/components/DashboardClient";
import { loadCompetitorsData } from "@/lib/llm";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const brands = loadCompetitorsData();
  return <DashboardClient brands={brands} />;
}
