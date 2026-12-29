export type BarrierType = "time" | "energy" | "forgot" | "shame" | "travel" | "other";

export interface LanguageOption {
  code: string;
  label: string;
  short: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "en-IN", label: "English", short: "EN" },
  { code: "hi-IN", label: "Hinglish / Hindi", short: "HI" },
  { code: "bn-IN", label: "Bengali", short: "BN" },
  { code: "ta-IN", label: "Tamil", short: "TA" },
  { code: "te-IN", label: "Telugu", short: "TE" },
  { code: "kn-IN", label: "Kannada", short: "KN" },
  { code: "ml-IN", label: "Malayalam", short: "ML" },
  { code: "mr-IN", label: "Marathi", short: "MR" },
  { code: "gu-IN", label: "Gujarati", short: "GU" },
  { code: "pa-IN", label: "Punjabi", short: "PA" },
  { code: "od-IN", label: "Odia", short: "OD" },
];

export interface CompoundCoachResponse {
  pattern: string;
  barrier: BarrierType;
  floor_action: string;
  cue: string;
  voice_reply: string;
  identity_evidence: string;
}

export interface OnboardingInput {
  habit: string;
  barrierReason: string;
  floorMinutes: string;
  checkInWindow: string;
  languageCode: string;
}

export interface OnboardingPersonalization {
  identityStatement: string;
  customFloorAction: string;
  customCue: string;
  welcomeNote: string;
}

export interface UsageStats {
  totalCheckins: number;
  voiceCheckins: number;
  textCheckins: number;
  rescuesClaimed: number;
  fullShowUps: number;
  sttCalls: number;
  llmCalls: number;
  ttsCalls: number;
  lastActiveAt: string | null;
}

export interface CheckInEntry {
  id: string;
  date: string;
  kind: "rescue" | "full";
  source: "voice" | "text";
  summary: string;
  floorAction?: string;
  barrier?: BarrierType;
  auraDelta: number;
  createdAt: string;
}

export interface PortalState {
  onboarded: boolean;
  createdAt: string;
  aura: number;
  habit: string;
  barrierReason: string;
  floorMinutes: string;
  checkInWindow: string;
  languageCode: string;
  identityStatement: string;
  customFloorAction: string;
  customCue: string;
  welcomeNote: string;
  completedDates: string[];
  usage: UsageStats;
  history: CheckInEntry[];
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

export function getLanguageLabel(code: string): string {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.label || "English";
}

export function createEmptyUsage(): UsageStats {
  return {
    totalCheckins: 0,
    voiceCheckins: 0,
    textCheckins: 0,
    rescuesClaimed: 0,
    fullShowUps: 0,
    sttCalls: 0,
    llmCalls: 0,
    ttsCalls: 0,
    lastActiveAt: null,
  };
}

/** Local calendar key in YYYY-MM-DD so week progress matches the user's real day. */
export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeDayNumber(createdAtIso?: string | null): number {
  if (!createdAtIso) return 1;
  const start = new Date(createdAtIso);
  if (Number.isNaN(start.getTime())) return 1;
  const startMid = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.floor((todayMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays + 1);
}

export interface WeekDayBar {
  id: string;
  label: string;
  dateKey: string;
  state: "done" | "today" | "empty";
}

const WEEK_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

/** Builds Monday-to-Sunday bars strictly from real completed dates. */
export function getCurrentWeekBars(completedDates: string[]): WeekDayBar[] {
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  const doneSet = new Set(completedDates);

  return WEEK_LABELS.map((label, idx) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const dateKey = getLocalDateKey(dt);
    let state: "done" | "today" | "empty" = "empty";
    if (doneSet.has(dateKey)) state = "done";
    else if (dateKey === todayKey) state = "today";

    return { id: dateKey, label, dateKey, state };
  });
}

function stripJsonWrapper(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
}

export function extractCoachJson(raw: string): CompoundCoachResponse | null {
  try {
    const stripped = stripJsonWrapper(raw);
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

export function extractOnboardingJson(raw: string): OnboardingPersonalization | null {
  try {
    const stripped = stripJsonWrapper(raw);
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start === -1 || end === -1) return null;

    const parsed = JSON.parse(stripped.slice(start, end + 1)) as Partial<OnboardingPersonalization>;
    if (!parsed.identityStatement || !parsed.customFloorAction || !parsed.customCue) {
      return null;
    }
    return {
      identityStatement: String(parsed.identityStatement).trim(),
      customFloorAction: String(parsed.customFloorAction).trim(),
      customCue: String(parsed.customCue).trim(),
      welcomeNote: String(
        parsed.welcomeNote || "Your portal is calibrated around realistic comebacks, never perfection."
      ).trim(),
    };
  } catch {
    return null;
  }
}

export function fallbackOnboardingPersonalization(input: OnboardingInput): OnboardingPersonalization {
  const cleanHabit = input.habit.trim();
  const mins = input.floorMinutes.trim() || "5 min";
  const win = input.checkInWindow.trim() || "evening";

  return {
    identityStatement: `Show up for "${cleanHabit}" even when ${input.barrierReason.toLowerCase()} hits.`,
    customFloorAction: `${mins} minimum version of ${cleanHabit}`,
    customCue: `Triggered during your ${win} routine.`,
    welcomeNote: "Built your floor rule so an overloaded day never turns into a zero.",
  };
}

export function fallbackCoachResponse(userText: string, languageCode = "en-IN"): CompoundCoachResponse {
  const lower = userText.toLowerCase();
  const isHindiMix =
    languageCode === "hi-IN" ||
    /aaj|nahi|gaya|baje|mein|bilkul|yaar|office|kaam|thak|raha|kar|kyunki|kal/.test(lower);

  if (lower.includes("escalation") || lower.includes("office") || lower.includes("call") || lower.includes("late")) {
    return isHindiMix
      ? {
          pattern: "Late workday ke baad full session nahi milne par poora din zero ho raha hai, laziness nahi.",
          barrier: "energy",
          floor_action: "5-min reset + 15 reps",
          cue: "Laptop band karne ke turant baad.",
          voice_reply:
            "Late office ke baad heavy session skip hona normal hai. Bas 5 minute ka light floor version kar lo abhi, chain intact rahegi.",
          identity_evidence:
            "Showing up for five minutes after a rough workday proves you still keep the thread alive.",
        }
      : {
          pattern: "Late workday pressure blocked the full session, triggering an all-or-nothing skip.",
          barrier: "energy",
          floor_action: "5-min reset + 15 reps",
          cue: "Right after closing your laptop.",
          voice_reply:
            "Late workdays drain anyone. Just take five minutes right after closing your laptop so today still counts.",
          identity_evidence:
            "Showing up for five minutes after a rough workday proves bad days don't erase you.",
        };
  }

  return isHindiMix
    ? {
        pattern: "Schedule tight hone pe all-or-nothing rule ki wajah se session skip ho raha hai.",
        barrier: "time",
        floor_action: "5-min minimum version",
        cue: "Phone charger pe lagane se turant pehle.",
        voice_reply:
          "Full session miss hona normal hai jab din packed ho. Sirf 5 minute move kar lo sone se pehle.",
        identity_evidence:
          "Five deliberate minutes tonight keeps your identity intact without burning out.",
      }
    : {
        pattern: "Schedule compression triggered an all-or-nothing skip rather than a lack of discipline.",
        barrier: "time",
        floor_action: "5-min minimum version",
        cue: "Right before plugging in your phone for the night.",
        voice_reply:
          "Packed days squeeze out full sessions. Take five minutes tonight so the habit thread stays unbroken.",
        identity_evidence:
          "Choosing five minutes over zero keeps the habit thread unbroken.",
      };
}
