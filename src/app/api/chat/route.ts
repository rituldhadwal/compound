import { NextRequest, NextResponse } from "next/server";
import {
  extractCoachJson,
  fallbackCoachResponse,
  getCached,
  getLanguageLabel,
  setCached,
  type CompoundCoachResponse,
} from "@/lib/sarvam";

function buildSystemPrompt(languageLabel: string): string {
  return `You are Compound, a plainspoken, warm voice coach who helps people protect habit consistency on the exact day they feel wiped out or miss their planned block.

Strict rules:
- NEVER shame, scold, or lecture.
- NEVER reset progress to zero.
- Shrink the action BEFORE questioning motivation: prescribe a tiny 2-8 minute physical or concrete "floor_action" doable tonight.
- Be specific to the user's actual words and habit.
- NO generic motivational quotes, NO poetic lines, NO companion names.
- Aura framing belongs ONLY in the UI — NEVER mention "aura" or points inside voice_reply.
- voice_reply must be plain, human, warm, max 2 sentences, responding naturally in ${languageLabel} (matching the user's language mix if code-mixed).

Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra keys):
{
  "pattern": "one sentence, names the barrier not the character",
  "barrier": "time|energy|forgot|shame|travel|other",
  "floor_action": "2-8 minute version doable tonight",
  "cue": "existing routine it attaches to",
  "voice_reply": "max 2 sentences, plain, warm, no guilt, matching the user's language",
  "identity_evidence": "one honest line: what today proves about who they're becoming"
}`;
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const apiKey = process.env.SARVAM_API_KEY;

  try {
    const body = (await req.json()) as {
      message?: string;
      identity?: string;
      languageCode?: string;
    };
    const message = (body.message || "").trim();
    const languageCode = (body.languageCode || "en-IN").trim();
    const languageLabel = getLanguageLabel(languageCode);
    const identity = (body.identity || "").trim() || "Consistency even on messy days.";

    if (!message) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const cacheKey = `chat:v3:${languageCode}:${identity}:${message.toLowerCase()}`;
    const cached = getCached<CompoundCoachResponse>(cacheKey);
    if (cached) {
      return NextResponse.json({
        data: cached,
        latencyMs: Date.now() - startedAt,
        source: "cached",
      });
    }

    if (!apiKey) {
      const fb = fallbackCoachResponse(message, languageCode);
      return NextResponse.json({
        data: fb,
        latencyMs: Date.now() - startedAt,
        source: "fallback",
      });
    }

    const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: "sarvam-105b",
        reasoning_effort: "none",
        temperature: 0.35,
        messages: [
          { role: "system", content: buildSystemPrompt(languageLabel) },
          {
            role: "user",
            content: `Target habit identity: "${identity}"\nWhat happened today: "${message}"`,
          },
        ],
      }),
    });

    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const errText = await res.text();
      console.error("Sarvam 105B error:", res.status, errText);
      const fb = fallbackCoachResponse(message, languageCode);
      return NextResponse.json({
        data: fb,
        latencyMs,
        source: "fallback",
      });
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content || "";
    const parsed = extractCoachJson(rawContent) || fallbackCoachResponse(message, languageCode);

    setCached(cacheKey, parsed);

    return NextResponse.json({
      data: parsed,
      latencyMs,
      source: "live",
    });
  } catch (err) {
    console.error("Chat route error:", err);
    return NextResponse.json({
      data: fallbackCoachResponse("", "en-IN"),
      latencyMs: Date.now() - startedAt,
      source: "fallback",
    });
  }
}
