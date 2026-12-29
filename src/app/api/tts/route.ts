import { NextRequest, NextResponse } from "next/server";
import { getCached, setCached } from "@/lib/sarvam";

interface TtsSuccess {
  audioBase64: string;
  mimeType: string;
  modelUsed: string;
}

async function callSarvamTts(
  apiKey: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; audio?: string }> {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.warn("Sarvam TTS attempt failed:", payload.model, res.status, errText);
    return { ok: false };
  }

  const data = (await res.json()) as { audios?: string[] };
  const audio = data.audios?.[0];
  if (!audio) return { ok: false };
  return { ok: true, audio };
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const apiKey = process.env.SARVAM_API_KEY;

  try {
    const body = (await req.json()) as { text?: string; language_code?: string };
    const text = (body.text || "").trim().slice(0, 500);
    const lang = body.language_code || "en-IN";

    if (!text) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }

    const cacheKey = `tts:${lang}:${text}`;
    const cached = getCached<TtsSuccess>(cacheKey);
    if (cached) {
      return NextResponse.json({
        ...cached,
        latencyMs: Date.now() - startedAt,
        source: "cached",
      });
    }

    if (!apiKey) {
      return NextResponse.json(
        {
          error: "Missing SARVAM_API_KEY",
          latencyMs: Date.now() - startedAt,
        },
        { status: 503 }
      );
    }

    const v3Attempt = {
      model: "bulbul:v3",
      payload: {
        text,
        target_language_code: lang,
        model: "bulbul:v3",
        speaker: "shubh",
        pace: 1.0,
        speech_sample_rate: 22050,
      },
    };

    const attempts: Array<{ model: string; payload: Record<string, unknown> }> =
      lang === "hi-IN" || lang === "en-IN"
        ? [
            {
              model: "bulbul:v4-flash",
              payload: {
                text,
                target_language_code: lang,
                model: "bulbul:v4-flash",
                speaker: "shubh_enhi_ads",
                pace: 1.0,
                speech_sample_rate: 22050,
              },
            },
            v3Attempt,
          ]
        : [v3Attempt];

    for (const attempt of attempts) {
      const result = await callSarvamTts(apiKey, attempt.payload);
      if (result.ok && result.audio) {
        const value: TtsSuccess = {
          audioBase64: result.audio,
          mimeType: "audio/wav",
          modelUsed: attempt.model,
        };
        setCached(cacheKey, value);
        return NextResponse.json({
          ...value,
          latencyMs: Date.now() - startedAt,
          source: "live",
        });
      }
    }

    return NextResponse.json(
      {
        error: "Sarvam TTS unavailable",
        latencyMs: Date.now() - startedAt,
      },
      { status: 502 }
    );
  } catch (err) {
    console.error("TTS route error:", err);
    return NextResponse.json(
      {
        error: "TTS request failed",
        latencyMs: Date.now() - startedAt,
      },
      { status: 500 }
    );
  }
}
