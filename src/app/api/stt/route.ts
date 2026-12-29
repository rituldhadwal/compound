import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const apiKey = process.env.SARVAM_API_KEY;

  try {
    const incoming = await req.formData();
    const file = incoming.get("file");

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: "Missing audio file" }, { status: 400 });
    }

    if (!apiKey) {
      return NextResponse.json({
        transcript: "Aaj gym nahi gaya, office mein 8 baje escalation aa gaya, ab bilkul energy nahi hai.",
        language_code: "hi-IN",
        latencyMs: Date.now() - startedAt,
        source: "fallback",
      });
    }

    const forward = new FormData();
    const filename = file instanceof File && file.name ? file.name : "checkin.webm";
    forward.append("file", file, filename);
    forward.append("model", "saaras:v4");
    forward.append("mode", "codemix");

    const res = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
      },
      body: forward,
    });

    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const errBody = await res.text();
      console.error("Sarvam STT error:", res.status, errBody);
      return NextResponse.json(
        {
          error: `Sarvam STT returned ${res.status}`,
          latencyMs,
        },
        { status: 502 }
      );
    }

    const json = (await res.json()) as {
      transcript?: string;
      language_code?: string;
    };

    return NextResponse.json({
      transcript: (json.transcript || "").trim(),
      language_code: json.language_code || "hi-IN",
      latencyMs,
      source: "live",
    });
  } catch (err) {
    console.error("STT route error:", err);
    return NextResponse.json(
      {
        error: "Could not transcribe audio",
        latencyMs: Date.now() - startedAt,
      },
      { status: 500 }
    );
  }
}
