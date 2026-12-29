export type BarrierType = "time" | "energy" | "forgot" | "shame" | "travel" | "other";

export interface CompoundCoachResponse {
  pattern: string;
  barrier: BarrierType;
  floor_action: string;
  cue: string;
  voice_reply: string;
  identity_evidence: string;
}

const VALID_BARRIERS: BarrierType[] = ["time", "energy", "forgot", "shame", "travel", "other"];

const cacheStore = new Map<string, { value: unknown; expiresAt: number }>();

export function getCached<T>(key: string): T | null {
  const hit = cacheStore.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return hit.value as T;
}

export function setCached(key: string, value: unknown, ttlMs = 1000 * 60 * 10): void {
  if (cacheStore.size > 100) {
    const firstKey = cacheStore.keys().next().value;
    if (firstKey) cacheStore.delete(firstKey);
  }
  cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function extractCoachJson(raw: string): CompoundCoachResponse | null {
  try {
    const stripped = raw
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .trim();

    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start === -1 || end === -1) return null;

    const parsed = JSON.parse(stripped.slice(start, end + 1)) as Partial<CompoundCoachResponse>;
    if (!parsed.pattern || !parsed.floor_action || !parsed.cue || !parsed.voice_reply) {
      return null;
    }

    const barrier = VALID_BARRIERS.includes(parsed.barrier as BarrierType)
      ? (parsed.barrier as BarrierType)
      : "other";

    return {
      pattern: String(parsed.pattern).trim(),
      barrier,
      floor_action: String(parsed.floor_action).trim(),
      cue: String(parsed.cue).trim(),
      voice_reply: String(parsed.voice_reply).trim(),
      identity_evidence: String(
        parsed.identity_evidence ||
          "Doing the small version tonight proves you still show up when days go sideways."
      ).trim(),
    };
  } catch {
    return null;
  }
}

export function fallbackCoachResponse(userText: string): CompoundCoachResponse {
  const lower = userText.toLowerCase();
  const isHindiMix =
    /aaj|nahi|gaya|baje|mein|bilkul|yaar|office|kaam|thak|raha|kar|kyunki|kal/.test(lower);

  if (lower.includes("escalation") || lower.includes("office") || lower.includes("call") || lower.includes("late")) {
    return isHindiMix
      ? {
          pattern: "8 baje ki escalation ke baad 45-min gym nahi milne par poora din zero ho raha hai, laziness nahi.",
          barrier: "energy",
          floor_action: "7-min walk + 20 squats",
          cue: "Shoes by the charger. Right after your last call.",
          voice_reply:
            "8 baje escalation ke baad heavy gym skip hona normal hai. Bas 7 minute walk aur 20 squats kar lo abhi, kaafi hai.",
          identity_evidence:
            "Showing up for 7 minutes after an 8 PM escalation proves you are still the person who shows up.",
        }
      : {
          pattern: "You don't quit from laziness — when 45 minutes isn't available after a late call, you take zero.",
          barrier: "energy",
          floor_action: "7-min walk + 20 squats",
          cue: "Shoes by the charger. Right after your last call.",
          voice_reply:
            "An 8 PM escalation wipes anyone out. Just do a 7-minute walk and 20 squats right after closing your laptop.",
          identity_evidence:
            "Showing up for seven minutes after a rough workday proves you don't let bad days erase you.",
        };
  }

  return isHindiMix
    ? {
        pattern: "Schedule tight hone pe all-or-nothing rule ki wajah se workout skip ho raha hai.",
        barrier: "time",
        floor_action: "5-min mobility + 15 pushups",
        cue: "Phone charger pe lagane se turant pehle.",
        voice_reply:
          "Full workout miss hona normal hai jab din packed ho. Sirf 5 minute move kar lo sone se pehle.",
        identity_evidence:
          "Five deliberate minutes tonight keeps your gym identity intact without burning out.",
      }
    : {
        pattern: "Schedule compression triggered an all-or-nothing skip rather than a lack of discipline.",
        barrier: "time",
        floor_action: "5-min stretch + 15 wall pushups",
        cue: "Right before plugging in your phone for the night.",
        voice_reply:
          "Packed days squeeze out full sessions. Take five minutes next to your bed tonight so the day still counts.",
        identity_evidence:
          "Choosing five minutes over zero keeps the habit thread unbroken.",
      };
}
