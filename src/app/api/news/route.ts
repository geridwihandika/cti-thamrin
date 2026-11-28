import { NextRequest, NextResponse } from "next/server";
import { fetchLiveCompetitorNews } from "@/lib/news";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const refreshParam = req.nextUrl.searchParams.get("refresh");
    const forceRefresh = refreshParam === "1" || refreshParam === "true";
    const data = await fetchLiveCompetitorNews(forceRefresh);
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Gagal memuat berita live.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
