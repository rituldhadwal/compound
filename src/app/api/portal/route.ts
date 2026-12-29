import { NextRequest, NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import {
  createEmptyUsage,
  extractOnboardingJson,
  fallbackOnboardingPersonalization,
  getLanguageLabel,
  getLocalDateKey,
  type BarrierType,
  type OnboardingInput,
  type PortalState,
} from "@/lib/sarvam";

async function generatePersonalization(input: OnboardingInput) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return { personalization: fallbackOnboardingPersonalization(input), llmUsed: false };
  }

  try {
    const langLabel = getLanguageLabel(input.languageCode);
    const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: "sarvam-105b",
        reasoning_effort: "none",
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content: `You are Compound, a habit consistency coach onboarding a brand new user.
Personalize their account based strictly on their inputs. Respond ONLY with valid JSON:
{
  "identityStatement": "one crisp sentence starting with Show up for..., no flattery",
  "customFloorAction": "concrete ${input.floorMinutes || "5 min"} minimum version of their habit doable on bad days",
  "customCue": "short anchor attached to their check-in window (${input.checkInWindow})",
  "welcomeNote": "one warm, grounded sentence in ${langLabel}"
}`,
          },
          {
            role: "user",
            content: `Habit goal: ${input.habit}
Usual streak breaker: ${input.barrierReason}
Minimum rescue duration: ${input.floorMinutes}
Check-in window: ${input.checkInWindow}
Preferred language: ${langLabel} (${input.languageCode})`,
          },
        ],
      }),
    });

    if (!res.ok) {
      return { personalization: fallbackOnboardingPersonalization(input), llmUsed: false };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content || "";
    const parsed = extractOnboardingJson(raw) || fallbackOnboardingPersonalization(input);
    return { personalization: parsed, llmUsed: true };
  } catch {
    return { personalization: fallbackOnboardingPersonalization(input), llmUsed: false };
  }
}

async function readUserPortal(userId: string): Promise<PortalState | null> {
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const existing = (user.publicMetadata as { compound?: PortalState } | undefined)?.compound;
  if (!existing || !existing.onboarded) return null;
  return existing;
}

async function saveUserPortal(userId: string, portal: PortalState): Promise<void> {
  const client = await clerkClient();
  await client.users.updateUserMetadata(userId, {
    publicMetadata: { compound: portal },
  });
}

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const portal = await readUserPortal(userId);
    return NextResponse.json({ portal });
  } catch (err) {
    console.error("GET /api/portal error:", err);
    return NextResponse.json({ error: "Could not load portal state" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      input?: OnboardingInput;
      dateKey?: string;
      kind?: "rescue" | "full";
      source?: "voice" | "text";
      summary?: string;
      floorAction?: string;
      barrier?: BarrierType;
      usedStt?: boolean;
      usedTts?: boolean;
      identityStatement?: string;
      languageCode?: string;
      customFloorAction?: string;
      customCue?: string;
    };

    if (body.action === "onboard") {
      const input = body.input;
      if (!input || !input.habit?.trim()) {
        return NextResponse.json({ error: "Habit goal is required" }, { status: 400 });
      }

      const { personalization, llmUsed } = await generatePersonalization(input);
      const usage = createEmptyUsage();
      if (llmUsed) usage.llmCalls = 1;

      const portal: PortalState = {
        onboarded: true,
        createdAt: new Date().toISOString(),
        aura: 100,
        habit: input.habit.trim(),
        barrierReason: input.barrierReason.trim() || "Busy schedule",
        floorMinutes: input.floorMinutes.trim() || "5 min",
        checkInWindow: input.checkInWindow.trim() || "Evening",
        languageCode: input.languageCode || "en-IN",
        identityStatement: personalization.identityStatement,
        customFloorAction: personalization.customFloorAction,
        customCue: personalization.customCue,
        welcomeNote: personalization.welcomeNote,
        completedDates: [],
        usage,
        history: [],
      };

      await saveUserPortal(userId, portal);
      return NextResponse.json({ portal });
    }

    const current = await readUserPortal(userId);
    if (!current) {
      return NextResponse.json({ error: "Onboarding required" }, { status: 400 });
    }

    const todayKey = body.dateKey || getLocalDateKey();

    if (body.action === "record_checkin") {
      const nowIso = new Date().toISOString();
      const next: PortalState = {
        ...current,
        usage: {
          ...current.usage,
          totalCheckins: current.usage.totalCheckins + 1,
          voiceCheckins: current.usage.voiceCheckins + (body.source === "voice" ? 1 : 0),
          textCheckins: current.usage.textCheckins + (body.source === "text" ? 1 : 0),
          sttCalls: current.usage.sttCalls + (body.usedStt ? 1 : 0),
          llmCalls: current.usage.llmCalls + 1,
          ttsCalls: current.usage.ttsCalls + (body.usedTts ? 1 : 0),
          lastActiveAt: nowIso,
        },
        history: [
          {
            id: `${Date.now()}`,
            date: todayKey,
            kind: "rescue" as const,
            source: body.source || "text",
            summary: (body.summary || "").slice(0, 140),
            floorAction: (body.floorAction || "").slice(0, 80),
            barrier: body.barrier || "other",
            auraDelta: 0,
            createdAt: nowIso,
          },
          ...current.history,
        ].slice(0, 12),
      };

      await saveUserPortal(userId, next);
      return NextResponse.json({ portal: next });
    }

    if (body.action === "claim_day") {
      const alreadyDone = current.completedDates.includes(todayKey);
      if (alreadyDone) {
        return NextResponse.json({ portal: current });
      }

      const kind: "rescue" | "full" = body.kind === "full" ? "full" : "rescue";
      const auraGain = kind === "rescue" ? 250 : 100;
      const nowIso = new Date().toISOString();

      let nextHistory = [...current.history];
      if (kind === "rescue" && nextHistory.length > 0 && nextHistory[0].date === todayKey && nextHistory[0].auraDelta === 0) {
        nextHistory[0] = { ...nextHistory[0], auraDelta: auraGain };
      } else {
        nextHistory = [
          {
            id: `${Date.now()}`,
            date: todayKey,
            kind,
            source: "text" as const,
            summary: kind === "full" ? `Full session: ${current.habit}` : "Completed tonight's rescue floor",
            floorAction: kind === "rescue" ? current.customFloorAction : undefined,
            auraDelta: auraGain,
            createdAt: nowIso,
          },
          ...nextHistory,
        ].slice(0, 12);
      }

      const next: PortalState = {
        ...current,
        aura: current.aura + auraGain,
        completedDates: [todayKey, ...current.completedDates].slice(0, 60),
        usage: {
          ...current.usage,
          totalCheckins:
            kind === "full" ? current.usage.totalCheckins + 1 : current.usage.totalCheckins,
          rescuesClaimed:
            current.usage.rescuesClaimed + (kind === "rescue" ? 1 : 0),
          fullShowUps:
            current.usage.fullShowUps + (kind === "full" ? 1 : 0),
          lastActiveAt: nowIso,
        },
        history: nextHistory,
      };

      await saveUserPortal(userId, next);
      return NextResponse.json({ portal: next });
    }

    if (body.action === "update_profile") {
      const next: PortalState = {
        ...current,
        identityStatement: body.identityStatement?.trim() || current.identityStatement,
        languageCode: body.languageCode?.trim() || current.languageCode,
        customFloorAction: body.customFloorAction?.trim() || current.customFloorAction,
        customCue: body.customCue?.trim() || current.customCue,
      };
      await saveUserPortal(userId, next);
      return NextResponse.json({ portal: next });
    }

    if (body.action === "reset") {
      const client = await clerkClient();
      await client.users.updateUserMetadata(userId, {
        publicMetadata: { compound: null },
      });
      return NextResponse.json({ portal: null });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/portal error:", err);
    return NextResponse.json({ error: "Could not save portal state" }, { status: 500 });
  }
}
