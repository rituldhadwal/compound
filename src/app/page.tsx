"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, RotateCcw, Square, Volume2 } from "lucide-react";
import { GoogleOneTap, Show, SignInButton, UserButton, useUser } from "@clerk/nextjs";
import type { CompoundCoachResponse } from "@/lib/sarvam";

interface DayBar {
  id: string;
  label: string;
  state: "done" | "today" | "empty";
}

interface Telemetry {
  sttMs: number | null;
  llmMs: number | null;
  ttsMs: number | null;
  ttsModel: string | null;
}

interface SquadMember {
  id: string;
  initials: string;
  name: string;
  status: string;
  aura: number;
  boosted: boolean;
}

const DEMO_PROMPT =
  "Aaj gym nahi gaya, office mein 8 baje escalation aa gaya, ab bilkul energy nahi hai.";

const INITIAL_DAYS: DayBar[] = [
  { id: "m", label: "M", state: "done" },
  { id: "t", label: "T", state: "done" },
  { id: "w", label: "W", state: "done" },
  { id: "th", label: "T", state: "done" },
  { id: "f", label: "F", state: "today" },
  { id: "s1", label: "S", state: "empty" },
  { id: "s2", label: "S", state: "empty" },
];

const INITIAL_SQUAD: SquadMember[] = [
  { id: "s1", initials: "AK", name: "Aarav", status: "Rescued · 6-min walk", aura: 2350, boosted: false },
  { id: "s2", initials: "MR", name: "Meera", status: "Showed up · 40-min lift", aura: 2600, boosted: false },
  { id: "s3", initials: "RD", name: "Rohan", status: "Rescued · 15 pushups", aura: 2150, boosted: false },
];

export default function CompoundPage() {
  const { user, isLoaded: isUserLoaded } = useUser();
  const storagePrefix = user?.id ? `compound_${user.id}` : "compound";

  const [tab, setTab] = useState<"today" | "squad" | "you">("today");
  const [identity, setIdentity] = useState(
    "Show up for gym consistency even on messy workdays."
  );

  const [aura, setAura] = useState(2200);
  const [displayAura, setDisplayAura] = useState(2200);
  const [rescuedToday, setRescuedToday] = useState(false);

  const [days, setDays] = useState<DayBar[]>(INITIAL_DAYS);
  const [squad, setSquad] = useState<SquadMember[]>(INITIAL_SQUAD);

  const [showTypeBox, setShowTypeBox] = useState(false);
  const [inputText, setInputText] = useState("");
  const [transcript, setTranscript] = useState<string>("");
  const [inputSource, setInputSource] = useState<"voice" | "text">("text");
  const [langCode, setLangCode] = useState<string>("hi-IN");

  const [result, setResult] = useState<CompoundCoachResponse | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry>({
    sttMs: null,
    llmMs: null,
    ttsMs: null,
    ttsModel: null,
  });

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [loadingStage, setLoadingStage] = useState<"idle" | "stt" | "chat" | "tts">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState<string>("audio/wav");
  const [ttsFailed, setTtsFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const restoredPrefixRef = useRef<string | null>(null);

  // Restore saved localStorage state scoped per user
  useEffect(() => {
    if (!isUserLoaded) return;
    try {
      const savedAura = localStorage.getItem(`${storagePrefix}_aura_v3`);
      if (savedAura) {
        const n = Number(savedAura);
        if (!Number.isNaN(n) && n >= 0) {
          setAura(n);
          setDisplayAura(n);
        }
      } else {
        setAura(2200);
        setDisplayAura(2200);
      }

      const savedRescued = localStorage.getItem(`${storagePrefix}_rescued_v3`);
      setRescuedToday(savedRescued === "true");

      const savedId = localStorage.getItem(`${storagePrefix}_identity_v3`);
      if (savedId) setIdentity(savedId);

      const savedLast = localStorage.getItem(`${storagePrefix}_last_v3`);
      if (savedLast) {
        const parsed = JSON.parse(savedLast) as {
          transcript?: string;
          result?: CompoundCoachResponse;
        };
        setTranscript(parsed.transcript || "");
        setResult(parsed.result || null);
      } else {
        setTranscript("");
        setResult(null);
      }
      restoredPrefixRef.current = storagePrefix;
    } catch {
      restoredPrefixRef.current = storagePrefix;
    }
  }, [isUserLoaded, storagePrefix]);

  // Smooth aura count-up animation
  useEffect(() => {
    if (displayAura === aura) return;
    const startVal = displayAura;
    const diff = aura - startVal;
    const duration = 500;
    const startTs = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayAura(Math.round(startVal + diff * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [aura, displayAura]);

  useEffect(() => {
    if (!isUserLoaded || restoredPrefixRef.current !== storagePrefix) return;
    try {
      localStorage.setItem(`${storagePrefix}_aura_v3`, String(aura));
      localStorage.setItem(`${storagePrefix}_rescued_v3`, String(rescuedToday));
      localStorage.setItem(`${storagePrefix}_identity_v3`, identity);
    } catch {
      // Ignore quota errors
    }
  }, [aura, rescuedToday, identity, isUserLoaded, storagePrefix]);

  const playBase64Audio = useCallback(async (b64: string, mime: string) => {
    try {
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(`data:${mime};base64,${b64}`);
      audioRef.current = audio;
      audio.onplay = () => setIsPlaying(true);
      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => {
        setIsPlaying(false);
        setTtsFailed(true);
      };
      await audio.play();
    } catch {
      setIsPlaying(false);
    }
  }, []);

  const fetchAndPlayTts = useCallback(
    async (text: string, lang: string, signal?: AbortSignal) => {
      setLoadingStage("tts");
      setTtsFailed(false);
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language_code: lang }),
          signal,
        });
        const json = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          modelUsed?: string;
          latencyMs?: number;
        };

        if (!res.ok || !json.audioBase64) {
          setTtsFailed(true);
          setTelemetry((prev) => ({ ...prev, ttsMs: json.latencyMs ?? null }));
          return;
        }

        const mime = json.mimeType || "audio/wav";
        setAudioBase64(json.audioBase64);
        setAudioMime(mime);
        setTelemetry((prev) => ({
          ...prev,
          ttsMs: json.latencyMs ?? null,
          ttsModel: json.modelUsed ?? null,
        }));
        await playBase64Audio(json.audioBase64, mime);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setTtsFailed(true);
      } finally {
        setLoadingStage("idle");
      }
    },
    [playBase64Audio]
  );

  const runCoachingLoop = useCallback(
    async (spokenOrTyped: string, detectedLang = "hi-IN", origin: "voice" | "text" = "text") => {
      const clean = spokenOrTyped.trim();
      if (!clean) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMsg(null);
      setInputSource(origin);
      setTranscript(clean);
      setLangCode(detectedLang);
      setLoadingStage("chat");

      try {
        const chatRes = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: clean, identity }),
          signal: controller.signal,
        });

        const chatJson = (await chatRes.json()) as {
          data?: CompoundCoachResponse;
          latencyMs?: number;
        };

        if (!chatJson.data) {
          setErrorMsg("Could not diagnose right now — try again.");
          setLoadingStage("idle");
          return;
        }

        setResult(chatJson.data);
        setTelemetry((prev) => ({
          ...prev,
          llmMs: chatJson.latencyMs ?? null,
        }));

        try {
          localStorage.setItem(
            `${storagePrefix}_last_v3`,
            JSON.stringify({ transcript: clean, result: chatJson.data })
          );
        } catch {
          // Ignore storage error
        }

        await fetchAndPlayTts(chatJson.data.voice_reply, detectedLang, controller.signal);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setErrorMsg("Network hiccup — please retry.");
          setLoadingStage("idle");
        }
      }
    },
    [fetchAndPlayTts, identity, storagePrefix]
  );

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
    setRecording(false);
  }, []);

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setShowTypeBox(true);
      setErrorMsg("Mic unavailable — type below or tap Demo.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg("Too short — speak 2–15s or type below.");
          return;
        }

        setLoadingStage("stt");
        try {
          const form = new FormData();
          const ext = mimeType.includes("mp4") ? "mp4" : "webm";
          form.append("file", blob, `checkin.${ext}`);
          const res = await fetch("/api/stt", { method: "POST", body: form });
          const sttJson = (await res.json()) as {
            transcript?: string;
            language_code?: string;
            latencyMs?: number;
            error?: string;
          };

          if (!res.ok || !sttJson.transcript) {
            setShowTypeBox(true);
            setErrorMsg(sttJson.error || "Could not hear clearly — type below or tap Demo.");
            setLoadingStage("idle");
            return;
          }

          setTelemetry((prev) => ({
            ...prev,
            sttMs: sttJson.latencyMs ?? null,
          }));

          await runCoachingLoop(sttJson.transcript, sttJson.language_code || "hi-IN", "voice");
        } catch {
          setShowTypeBox(true);
          setErrorMsg("STT failed — type below or tap Demo.");
          setLoadingStage("idle");
        }
      };

      recorder.start();
      setRecording(true);
      setRecordSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev + 1 >= 15) {
            stopRecording();
            return 15;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setShowTypeBox(true);
      setErrorMsg("Mic blocked — type below or tap Demo.");
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = inputText.trim();
    if (!val) return;
    setInputText("");
    await runCoachingLoop(val, "hi-IN", "text");
  };

  const handleDemoSeed = async () => {
    setShowTypeBox(true);
    setInputText(DEMO_PROMPT);
    await runCoachingLoop(DEMO_PROMPT, "hi-IN", "text");
  };

  const handleClaimRescue = () => {
    if (!rescuedToday) {
      setRescuedToday(true);
      setAura((prev) => prev + 250);
    }
  };

  const handleBoostSquad = (id: string) => {
    setSquad((prev) =>
      prev.map((m) => (m.id === id && !m.boosted ? { ...m, aura: m.aura + 10, boosted: true } : m))
    );
  };

  const isBusy = loadingStage !== "idle";

  // Aura Ring Geometry (SVG)
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const ringProgress = rescuedToday ? 1.0 : 0.62;
  const dashOffset = circumference * (1 - ringProgress);
  const ringStroke = rescuedToday ? "var(--lime-safe)" : "var(--orange-risk)";

  return (
    <main className="min-h-screen flex flex-col justify-between px-5 pt-6 pb-6 mx-auto max-w-md">
      <Show when="signed-out">
        <GoogleOneTap signInForceRedirectUrl="/" signUpForceRedirectUrl="/" />
      </Show>
      <div className="space-y-7">
        {/* Minimal Brand Header */}
        <header className="flex items-center justify-between gap-3">
          <span className="text-lg font-semibold tracking-tight text-[var(--ink)]">
            Compound
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-[var(--ink-muted)] tabular">DAY 17</span>
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="rounded-full border border-[var(--border-hair)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-white/25 cursor-pointer transition-colors"
                >
                  Sign in
                </button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <UserButton />
            </Show>
          </div>
        </header>

        {tab === "today" && (
          <div className="space-y-7">
            {/* 1. Type Does the Work */}
            <section className="space-y-1.5">
              <h1 className="text-4xl font-bold tracking-tight text-[var(--ink)] leading-tight">
                Missed today?
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                We&apos;ll shrink the day instead of cancelling it.
              </p>
            </section>

            {/* 2. One Focal Object: The Aura Ring + Clean Legend */}
            <section className="flex items-center gap-6">
              <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#222228"
                    strokeWidth="7"
                  />
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke={ringStroke}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    style={{
                      transition: "stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1), stroke 400ms ease",
                    }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold tracking-tight text-[var(--ink)] tabular">
                    {displayAura.toLocaleString("en-IN")}
                  </span>
                  <span className="text-[10px] font-semibold tracking-[0.2em] text-[var(--ink-muted)] mt-0.5">
                    AURA
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-sm">
                <div className="text-[var(--ink)]">
                  <span className="font-semibold tabular">+100</span>{" "}
                  <span className="text-[var(--ink-muted)]">show up</span>
                </div>
                <div className="text-[var(--ink)]">
                  <span className="font-semibold tabular">+250</span>{" "}
                  <span className="text-[var(--ink-muted)]">comeback</span>
                </div>
                {rescuedToday ? (
                  <div
                    className="font-semibold"
                    style={{ color: "var(--lime-safe)" }}
                  >
                    +250 protected
                  </div>
                ) : (
                  <div
                    className="font-semibold"
                    style={{ color: "var(--orange-risk)" }}
                  >
                    −300 at midnight
                  </div>
                )}
              </div>
            </section>

            {/* 3. Primary Voice CTA + Clean Fallbacks */}
            <section className="space-y-3">
              <button
                type="button"
                onClick={recording ? stopRecording : startRecording}
                disabled={isBusy}
                className="w-full flex items-center justify-center gap-2.5 rounded-full bg-white px-6 py-4 text-base font-semibold text-[#09090B] transition-transform active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                {recording ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current text-[#FF5A36]" />
                    <span className="tabular">
                      Stop · 0:{String(recordSeconds).padStart(2, "0")} / 0:15
                    </span>
                  </>
                ) : loadingStage === "stt" ? (
                  <span>Listening...</span>
                ) : loadingStage === "chat" ? (
                  <span>Finding tonight&apos;s floor...</span>
                ) : loadingStage === "tts" ? (
                  <span>Preparing voice reply...</span>
                ) : (
                  <>
                    <span className="h-2.5 w-2.5 rounded-full bg-[#09090B]" />
                    <span>Say what happened</span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between px-1 text-xs text-[var(--ink-muted)]">
                <button
                  type="button"
                  onClick={() => setShowTypeBox((v) => !v)}
                  className="hover:text-[var(--ink)] cursor-pointer bg-transparent border-0 p-0"
                >
                  {showTypeBox ? "Hide text input" : "or type it"}
                </button>
                <button
                  type="button"
                  onClick={handleDemoSeed}
                  disabled={isBusy || recording}
                  className="hover:text-[var(--ink)] cursor-pointer bg-transparent border-0 p-0 disabled:opacity-40"
                >
                  Demo: late-office day
                </button>
              </div>

              {showTypeBox && (
                <form onSubmit={handleTextSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="What happened today?"
                    disabled={isBusy || recording}
                    className="flex-1 min-w-0 rounded-full border border-[var(--border-hair)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={isBusy || recording || !inputText.trim()}
                    className="rounded-full border border-[var(--border-hair)] bg-[var(--surface-2)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                  >
                    Go
                  </button>
                </form>
              )}

              {errorMsg && (
                <p className="text-xs px-1" style={{ color: "var(--orange-risk)" }}>
                  {errorMsg}
                </p>
              )}
            </section>

            {/* 4. Rescue Output Sheet (Revealed when check-in runs) */}
            {result && (
              <section className="rounded-2xl border border-[var(--border-hair)] bg-[var(--surface)] p-5 space-y-4">
                {transcript && (
                  <div className="text-xs text-[var(--ink-muted)]">
                    <span className="uppercase tracking-wider">
                      {inputSource === "voice" ? `Saaras · ${langCode}` : "You"}
                    </span>
                    <p className="mt-1 text-sm text-[var(--ink)]">&ldquo;{transcript}&rdquo;</p>
                  </div>
                )}

                <div className="border-t border-[var(--border-hair)] pt-3.5 space-y-1">
                  <div className="text-[11px] font-medium tracking-wider text-[var(--ink-muted)] uppercase">
                    Pattern · {result.barrier}
                  </div>
                  <p className="text-sm text-[var(--ink)] leading-relaxed">{result.pattern}</p>
                </div>

                <div className="border-t border-[var(--border-hair)] pt-3.5 space-y-1.5">
                  <div className="text-[11px] font-medium tracking-wider text-[var(--ink-muted)] uppercase">
                    Tonight&apos;s floor
                  </div>
                  <p className="text-base font-semibold text-[var(--ink)]">
                    {result.floor_action}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">{result.cue}</p>
                </div>

                <div className="rounded-xl bg-[var(--surface-2)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--ink-muted)]">
                      {telemetry.ttsModel || "Bulbul voice"}
                    </span>
                    {audioBase64 ? (
                      <button
                        type="button"
                        onClick={() => playBase64Audio(audioBase64, audioMime)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink)] cursor-pointer bg-transparent border-0 p-0"
                      >
                        <Volume2 className="h-3.5 w-3.5" style={{ color: "var(--lime-safe)" }} />
                        <span>{isPlaying ? "Playing" : "Play"}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fetchAndPlayTts(result.voice_reply, langCode)}
                        disabled={loadingStage === "tts"}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink)] cursor-pointer bg-transparent border-0 p-0"
                      >
                        {ttsFailed ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" style={{ color: "var(--orange-risk)" }} />
                            <span>Retry</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" style={{ color: "var(--lime-safe)" }} />
                            <span>Play</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-[var(--ink)] leading-relaxed">{result.voice_reply}</p>
                </div>

                <button
                  type="button"
                  onClick={handleClaimRescue}
                  className="w-full flex items-center justify-center gap-2 rounded-full py-3.5 text-sm font-semibold transition-transform active:scale-[0.98] cursor-pointer"
                  style={{
                    backgroundColor: rescuedToday ? "rgba(196, 250, 79, 0.14)" : "var(--lime-safe)",
                    color: rescuedToday ? "var(--lime-safe)" : "#09090B",
                    border: rescuedToday ? "1px solid var(--lime-safe)" : "none",
                  }}
                >
                  <Check className="h-4 w-4" />
                  <span>{rescuedToday ? "Aura protected · +250 claimed" : "Done — claim +250 aura"}</span>
                </button>
              </section>
            )}

            {/* 5. Week Reduced to a Thin Line (M T W T F S S) */}
            <section className="pt-2">
              <div className="grid grid-cols-7 gap-2.5">
                {days.map((d) => {
                  let barColor = "#2A2A30";
                  if (d.state === "done") barColor = "#FAFAFA";
                  if (d.state === "today") {
                    barColor = rescuedToday ? "var(--lime-safe)" : "var(--orange-risk)";
                  }
                  return (
                    <div key={d.id} className="flex flex-col items-center gap-2">
                      <span
                        className="h-[3px] w-full rounded-full transition-colors duration-300"
                        style={{ backgroundColor: barColor }}
                      />
                      <span
                        className="text-xs font-medium"
                        style={{
                          color:
                            d.state === "today"
                              ? rescuedToday
                                ? "var(--lime-safe)"
                                : "var(--orange-risk)"
                              : "var(--ink-muted)",
                        }}
                      >
                        {d.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: SQUAD (Strava comeback layer lives cleanly in its tab) */}
        {tab === "squad" && (
          <section className="space-y-5">
            <div className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)]">Squad</h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Comebacks count more than streaks. Tap boost to give +10 aura.
              </p>
            </div>
            <div className="divide-y divide-white/10 border-y border-white/10">
              {squad.map((m) => (
                <div key={m.id} className="py-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-xs font-semibold text-[var(--ink)] shrink-0">
                      {m.initials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--ink)]">{m.name}</div>
                      <div className="text-xs text-[var(--ink-muted)] truncate">{m.status}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-[var(--ink-muted)] tabular">
                      {m.aura.toLocaleString("en-IN")}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBoostSquad(m.id)}
                      disabled={m.boosted}
                      className="rounded-full px-3 py-1 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: m.boosted ? "rgba(196, 250, 79, 0.14)" : "var(--surface-2)",
                        color: m.boosted ? "var(--lime-safe)" : "var(--ink)",
                        border: "1px solid var(--border-hair)",
                      }}
                    >
                      {m.boosted ? "Boosted" : "Boost"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 3: YOU (Identity & Live Sarvam Telemetry) */}
        {tab === "you" && (
          <section className="space-y-6">
            <div className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)]">You</h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Your target identity, Google account, and Sarvam voice telemetry.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4 flex items-center justify-between gap-3">
              <Show when="signed-in">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--ink)] truncate">
                    {user?.fullName || user?.firstName || "Signed in"}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] truncate">
                    {user?.primaryEmailAddress?.emailAddress || "Google account linked"}
                  </div>
                </div>
                <UserButton />
              </Show>
              <Show when="signed-out">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--ink)]">Save your aura</div>
                  <div className="text-xs text-[var(--ink-muted)]">
                    One-click Google sign-in syncs your rescues.
                  </div>
                </div>
                <SignInButton mode="modal">
                  <button
                    type="button"
                    className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#09090B] shrink-0 cursor-pointer"
                  >
                    Continue
                  </button>
                </SignInButton>
              </Show>
            </div>
            <div className="space-y-2">
              <label htmlFor="id-input" className="block text-xs text-[var(--ink-muted)]">
                Habit focus
              </label>
              <input
                id="id-input"
                type="text"
                value={identity}
                onChange={(e) => setIdentity(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
              />
            </div>
            <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4 space-y-2 text-xs text-[var(--ink-muted)] tabular">
              <div className="flex justify-between">
                <span>STT (saaras:v4)</span>
                <span>{telemetry.sttMs !== null ? `${telemetry.sttMs} ms` : "ready"}</span>
              </div>
              <div className="flex justify-between">
                <span>Reasoning (sarvam-105b)</span>
                <span>{telemetry.llmMs !== null ? `${telemetry.llmMs} ms` : "ready"}</span>
              </div>
              <div className="flex justify-between">
                <span>TTS ({telemetry.ttsModel || "bulbul:v4-flash"})</span>
                <span>{telemetry.ttsMs !== null ? `${telemetry.ttsMs} ms` : "ready"}</span>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Bottom Navigation + Subtle Stack Proof */}
      <footer className="pt-8 space-y-3">
        <nav
          className="grid grid-cols-3 border-t border-white/10 pt-3 text-center text-sm"
          aria-label="Primary tabs"
        >
          {(["today", "squad", "you"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className="capitalize py-1 bg-transparent border-0 cursor-pointer transition-colors"
              style={{
                color: tab === t ? "var(--ink)" : "var(--ink-muted)",
                fontWeight: tab === t ? 600 : 400,
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <div className="text-center text-[11px] text-[var(--ink-muted)] tabular">
          SAARAS {telemetry.sttMs !== null ? `${telemetry.sttMs}ms` : "✓"} · 105B{" "}
          {telemetry.llmMs !== null ? `${telemetry.llmMs}ms` : "✓"} · BULBUL{" "}
          {telemetry.ttsMs !== null ? `${telemetry.ttsMs}ms` : "✓"}
        </div>
      </footer>
    </main>
  );
}
