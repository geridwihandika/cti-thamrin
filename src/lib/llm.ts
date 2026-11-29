import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { CompetitorBrand, ThamrinBrandLineup } from "./types";

export const SUZUKI_ENGINE_FACT_RULE = `ATURAN KERAS FAKTA MESIN SUZUKI INDONESIA:
- Suzuki XL7 dan Suzuki Grand Vitara di Indonesia menggunakan mesin BENSIN MILD-HYBRID (SHVS), BUKAN diesel.
- Suzuki Ertiga Hybrid dan Suzuki Fronx juga berbasis mesin bensin / bensin mild-hybrid, sedangkan S-Presso, Baleno, dan New Carry bermesin bensin (ICE).
- DILARANG KERAS menyebut kata "diesel" untuk Suzuki XL7, Grand Vitara, atau lini mobil Suzuki mana pun. Wajib sebut "bensin mild-hybrid" bila perlu menyebut jenis mesin XL7 atau Grand Vitara.`;

function sanitizeSuzukiEngineMentions<T>(value: T): T {
  if (typeof value === "string") {
    return value
      .replace(
        /\b((?:suzuki\s+)?(?:xl7|grand\s*vitara)(?:\s+\w+){0,3})\s+diesel\b/gi,
        "$1 bensin mild-hybrid"
      )
      .replace(
        /\bdiesel\s+((?:suzuki\s+)?(?:xl7|grand\s*vitara))\b/gi,
        "bensin mild-hybrid $1"
      )
      .replace(
        /\b(lini|mobil|suv|mesin)\s+diesel\s+suzuki\b/gi,
        "$1 bensin mild-hybrid Suzuki"
      ) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeSuzukiEngineMentions(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeSuzukiEngineMentions(v);
    }
    return out as T;
  }
  return value;
}

export function loadCompetitorsData(): CompetitorBrand[] {
  const filePath = path.join(process.cwd(), "data", "competitors.json");
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as CompetitorBrand[];
}

export function loadThamrinBrandsData(): ThamrinBrandLineup[] {
  const filePath = path.join(process.cwd(), "data", "thamrin-brands.json");
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as ThamrinBrandLineup[];
}

export function hashPayload(data: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 16);
}

export function getLlmConfig() {
  const apiKey = process.env.LLM_API_KEY?.trim() || "";
  const baseUrl = (process.env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1").replace(
    /\/+$/,
    ""
  );
  const model = process.env.LLM_MODEL?.trim() || "gpt-4o-mini";
  return {
    configured: apiKey.length > 0,
    apiKey,
    baseUrl,
    model,
  };
}

export async function callLlmJson<T>(
  systemPrompt: string,
  userPrompt: string,
  historyMessages: { role: "user" | "assistant"; content: string }[] = [],
  options?: { temperature?: number }
): Promise<T> {
  const { apiKey, baseUrl, model } = getLlmConfig();
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    signal: AbortSignal.timeout(52_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: options?.temperature ?? 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        ...historyMessages,
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Respons LLM kosong");
  }

  // Strip optional markdown code fences if a provider ignores response_format
  const cleaned = content
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");

  const parsed = JSON.parse(cleaned) as T;
  return sanitizeSuzukiEngineMentions(parsed);
}
