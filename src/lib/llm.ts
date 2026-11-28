import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { CompetitorBrand } from "./types";

export function loadCompetitorsData(): CompetitorBrand[] {
  const filePath = path.join(process.cwd(), "data", "competitors.json");
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as CompetitorBrand[];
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
  historyMessages: { role: "user" | "assistant"; content: string }[] = []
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
      temperature: 0.2,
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

  return JSON.parse(cleaned) as T;
}
