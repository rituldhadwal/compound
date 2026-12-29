"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UserButton, useUser } from "@clerk/nextjs";
import { Check, RotateCcw, Square, Volume2 } from "lucide-react";
import {
  SUPPORTED_LANGUAGES,
  computeDayNumber,
  getCurrentWeekBars,
  getLocalDateKey,
  type CompoundCoachResponse,
  type PortalState,
} from "@/lib/sarvam";

interface PortalViewProps {
  portal: PortalState;
  onPortalUpdate: (next: PortalState) => void;
  onResetRequested: () => void;
}

interface Telemetry {
  sttMs: number | null;
  llmMs: number | null;
  ttsMs: number | null;
  ttsModel: string | null;
}

export function PortalView({ portal, onPortalUpdate, onResetRequested }: PortalViewProps) {
  const { user } = useUser();

  const [tab, setTab] = useState<"today" | "usage" | "you">("today");
  const [displayAura, setDisplayAura] = useState(portal.aura);

  const [identityDraft, setIdentityDraft] = useState(portal.identityStatement);
  const [floorDraft, setFloorDraft] = useState(portal.customFloorAction);
  const [cueDraft, setCueDraft] = useState(portal.customCue);
  const [langDraft, setLangDraft] = useState(portal.languageCode);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const [showTypeBox, setShowTypeBox] = useState(false);
  const [inputText, setInputText] = useState("");
  const [transcript, setTranscript] = useState("");
  const [inputSource, setInputSource] = useState<"voice" | "text">("text");
  const [detectedLang, setDetectedLang] = useState(portal.languageCode || "en-IN");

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
  const [claimingDay, setClaimingDay] = useState(false);

  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState<string>("audio/wav");
  const [ttsFailed, setTtsFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const todayKey = getLocalDateKey();
  const claimedToday = portal.completedDates.includes(todayKey);
  const weekBars = getCurrentWeekBars(portal.completedDates);
  const dayNumber = computeDayNumber(portal.createdAt);

  useEffect(() => {
    setIdentityDraft(portal.identityStatement);
    setFloorDraft(portal.customFloorAction);
    setCueDraft(portal.customCue);
    setLangDraft(portal.languageCode);
  }, [portal]);

  // Smooth Aura Ring counter animation
  useEffect(() => {
    if (displayAura === portal.aura) return;
    const startVal = displayAura;
    const diff = portal.aura - startVal;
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
  }, [portal.aura, displayAura]);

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
    async (text: string, lang: string, signal?: AbortSignal): Promise<boolean> => {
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
          return false;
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
        return true;
      } catch (err) {
        if ((err as Error).name !== "AbortError") setTtsFailed(true);
        return false;
      } finally {
        setLoadingStage("idle");
      }
    },
    [playBase64Audio]
  );

  const persistPortalAction = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const json = (await res.json()) as { portal?: PortalState | null };
        if (json.portal) onPortalUpdate(json.portal);
        return json.portal ?? null;
      }
      return null;
    },
    [onPortalUpdate]
  );

  const runCoachingLoop = useCallback(
    async (spokenOrTyped: string, lang: string, origin: "voice" | "text") => {
      const clean = spokenOrTyped.trim();
      if (!clean) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMsg(null);
      setInputSource(origin);
      setTranscript(clean);
      setDetectedLang(lang);
      setLoadingStage("chat");

      try {
        const chatRes = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: clean,
            identity: portal.identityStatement,
            languageCode: lang,
          }),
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
        setTelemetry((prev) => ({ ...prev, llmMs: chatJson.latencyMs ?? null }));

        const ttsOk = await fetchAndPlayTts(chatJson.data.voice_reply, lang, controller.signal);

        await persistPortalAction({
          action: "record_checkin",
          dateKey: todayKey,
          source: origin,
          summary: clean,
          floorAction: chatJson.data.floor_action,
          barrier: chatJson.data.barrier,
          usedStt: origin === "voice",
          usedTts: ttsOk,
        });
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setErrorMsg("Network hiccup — please retry.");
          setLoadingStage("idle");
        }
      }
    },
    [fetchAndPlayTts, persistPortalAction, portal.identityStatement, todayKey]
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
      setErrorMsg("Mic unavailable — type below instead.");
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
            setErrorMsg(sttJson.error || "Could not hear clearly — type below.");
            setLoadingStage("idle");
            return;
          }

          setTelemetry((prev) => ({ ...prev, sttMs: sttJson.latencyMs ?? null }));
          const chosenLang = sttJson.language_code || portal.languageCode || "en-IN";
          await runCoachingLoop(sttJson.transcript, chosenLang, "voice");
        } catch {
          setShowTypeBox(true);
          setErrorMsg("STT failed — type below.");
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
      setErrorMsg("Mic blocked — type below.");
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = inputText.trim();
    if (!val) return;
    setInputText("");
    await runCoachingLoop(val, portal.languageCode || "en-IN", "text");
  };

  const handleClaimDay = async (kind: "rescue" | "full") => {
    if (claimedToday || claimingDay) return;
    setClaimingDay(true);
    try {
      await persistPortalAction({ action: "claim_day", dateKey: todayKey, kind });
    } finally {
      setClaimingDay(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setSavedBanner(false);
    try {
      await persistPortalAction({
        action: "update_profile",
        identityStatement: identityDraft,
        customFloorAction: floorDraft,
        customCue: cueDraft,
        languageCode: langDraft,
      });
      setSavedBanner(true);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleReset = async () => {
    await fetch("/api/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    });
    onResetRequested();
  };

  const isBusy = loadingStage !== "idle";

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const doneInWeekCount = weekBars.filter((b) => b.state === "done").length;
  const ringProgress = claimedToday ? 1.0 : Math.max(0.18, doneInWeekCount / 7);
  const dashOffset = circumference * (1 - ringProgress);
  const ringStroke = claimedToday ? "var(--lime-safe)" : "var(--orange-risk)";

  return (
    <main className="min-h-screen flex flex-col justify-between px-5 pt-6 pb-6 mx-auto max-w-md">
      <div className="space-y-7">
        <header className="flex items-center justify-between gap-3">
          <span className="text-lg font-semibold tracking-tight text-[var(--ink)]">
            Compound
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-[var(--ink-muted)] tabular">
              DAY {dayNumber}
            </span>
            <UserButton />
          </div>
        </header>

        {tab === "today" && (
          <div className="space-y-7">
            <section className="space-y-1.5">
              <h1 className="text-4xl font-bold tracking-tight text-[var(--ink)] leading-tight">
                {claimedToday ? "Day protected." : "Missed today?"}
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                {portal.identityStatement}
              </p>
            </section>

            {/* Focal Aura Ring */}
            <section className="flex items-center gap-6">
              <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
                  <circle cx="66" cy="66" r={radius} fill="none" stroke="#222228" strokeWidth="7" />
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
                      transition:
                        "stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1), stroke 400ms ease",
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
                {claimedToday ? (
                  <div className="font-semibold" style={{ color: "var(--lime-safe)" }}>
                    today logged
                  </div>
                ) : (
                  <div className="font-semibold" style={{ color: "var(--orange-risk)" }}>
                    −300 at midnight
                  </div>
                )}
              </div>
            </section>

            {/* Primary Voice Check-in + Text / Full Show-Up */}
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
                {!claimedToday && (
                  <button
                    type="button"
                    disabled={claimingDay || isBusy || recording}
                    onClick={() => handleClaimDay("full")}
                    className="hover:text-[var(--ink)] cursor-pointer bg-transparent border-0 p-0 disabled:opacity-40"
                  >
                    I showed up full (+100)
                  </button>
                )}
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

            {/* Rescue Output Card (Only shown after user submits voice or text) */}
            {result && (
              <section className="rounded-2xl border border-[var(--border-hair)] bg-[var(--surface)] p-5 space-y-4">
                {transcript && (
                  <div className="text-xs text-[var(--ink-muted)]">
                    <span className="uppercase tracking-wider">
                      {inputSource === "voice" ? `Voice note · ${detectedLang}` : "You"}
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
                      Voice reply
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
                        onClick={() => fetchAndPlayTts(result.voice_reply, detectedLang)}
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
                  disabled={claimedToday || claimingDay}
                  onClick={() => handleClaimDay("rescue")}
                  className="w-full flex items-center justify-center gap-2 rounded-full py-3.5 text-sm font-semibold transition-transform active:scale-[0.98] cursor-pointer disabled:cursor-default"
                  style={{
                    backgroundColor: claimedToday ? "rgba(196, 250, 79, 0.14)" : "var(--lime-safe)",
                    color: claimedToday ? "var(--lime-safe)" : "#09090B",
                    border: claimedToday ? "1px solid var(--lime-safe)" : "none",
                  }}
                >
                  <Check className="h-4 w-4" />
                  <span>
                    {claimedToday
                      ? "Aura protected · today logged"
                      : claimingDay
                      ? "Saving..."
                      : "Done — claim +250 aura"}
                  </span>
                </button>
              </section>
            )}

            {/* Real 7-Day Line for the Current Week */}
            <section className="pt-2">
              <div className="grid grid-cols-7 gap-2.5">
                {weekBars.map((d) => {
                  let barColor = "#2A2A30";
                  if (d.state === "done") {
                    barColor = d.dateKey === todayKey ? "var(--lime-safe)" : "#FAFAFA";
                  } else if (d.state === "today") {
                    barColor = "var(--orange-risk)";
                  }
                  const labelColor =
                    d.dateKey === todayKey
                      ? d.state === "done"
                        ? "var(--lime-safe)"
                        : "var(--orange-risk)"
                      : "var(--ink-muted)";

                  return (
                    <div key={d.id} className="flex flex-col items-center gap-2">
                      <span
                        className="h-[3px] w-full rounded-full transition-colors duration-300"
                        style={{ backgroundColor: barColor }}
                      />
                      <span className="text-xs font-medium" style={{ color: labelColor }}>
                        {d.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: USAGE (Real User Activity & Sarvam Telemetry Tracker) */}
        {tab === "usage" && (
          <section className="space-y-6">
            <div className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)]">Usage</h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Real check-ins, comebacks, and voice coaching sessions on your account.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 tabular">
              <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4">
                <div className="text-xs text-[var(--ink-muted)]">Total check-ins</div>
                <div className="text-2xl font-bold text-[var(--ink)] mt-1">
                  {portal.usage.totalCheckins}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4">
                <div className="text-xs text-[var(--ink-muted)]">Comebacks rescued</div>
                <div className="text-2xl font-bold mt-1" style={{ color: "var(--lime-safe)" }}>
                  {portal.usage.rescuesClaimed}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4">
                <div className="text-xs text-[var(--ink-muted)]">Voice vs text</div>
                <div className="text-lg font-semibold text-[var(--ink)] mt-1">
                  {portal.usage.voiceCheckins} / {portal.usage.textCheckins}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4">
                <div className="text-xs text-[var(--ink-muted)]">Full show-ups</div>
                <div className="text-lg font-semibold text-[var(--ink)] mt-1">
                  {portal.usage.fullShowUps}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4 space-y-2 text-xs text-[var(--ink-muted)] tabular">
              <div className="text-[11px] uppercase tracking-wider text-[var(--ink)] font-medium mb-1">
                Voice &amp; coach activity
              </div>
              <div className="flex justify-between">
                <span>Voice check-ins transcribed</span>
                <span>{portal.usage.sttCalls}</span>
              </div>
              <div className="flex justify-between">
                <span>Rescue plans generated</span>
                <span>{portal.usage.llmCalls}</span>
              </div>
              <div className="flex justify-between">
                <span>Voice replies spoken</span>
                <span>{portal.usage.ttsCalls}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                Recent activity
              </div>
              {portal.history.length === 0 ? (
                <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-5 text-xs text-[var(--ink-muted)]">
                  No sessions logged yet. Check in from Today to start tracking real activity.
                </div>
              ) : (
                <div className="divide-y divide-white/10 border-y border-white/10">
                  {portal.history.map((item) => (
                    <div key={item.id} className="py-3.5 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--ink-muted)] tabular">
                          {item.date} · {item.source}
                        </span>
                        {item.auraDelta > 0 && (
                          <span className="font-semibold tabular" style={{ color: "var(--lime-safe)" }}>
                            +{item.auraDelta} aura
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[var(--ink)]">{item.summary}</p>
                      {item.floorAction && (
                        <p className="text-xs text-[var(--ink-muted)]">Floor: {item.floorAction}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 3: YOU (Google Account & Personalized Goal Settings) */}
        {tab === "you" && (
          <section className="space-y-6">
            <div className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)]">You</h1>
              <p className="text-sm text-[var(--ink-muted)]">
                Your Google account and personalized rescue baseline.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--ink)] truncate">
                  {user?.fullName || user?.firstName || "Account active"}
                </div>
                <div className="text-xs text-[var(--ink-muted)] truncate">
                  {user?.primaryEmailAddress?.emailAddress || "Account synced"}
                </div>
              </div>
              <UserButton />
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="id-input" className="block text-xs text-[var(--ink-muted)]">
                  Habit identity
                </label>
                <input
                  id="id-input"
                  type="text"
                  value={identityDraft}
                  onChange={(e) => setIdentityDraft(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="floor-input" className="block text-xs text-[var(--ink-muted)]">
                  Default floor rescue
                </label>
                <input
                  id="floor-input"
                  type="text"
                  value={floorDraft}
                  onChange={(e) => setFloorDraft(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cue-input" className="block text-xs text-[var(--ink-muted)]">
                  Check-in cue
                </label>
                <input
                  id="cue-input"
                  type="text"
                  value={cueDraft}
                  onChange={(e) => setCueDraft(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="lang-pref" className="block text-xs text-[var(--ink-muted)]">
                  Voice language
                </label>
                <select
                  id="lang-pref"
                  value={langDraft}
                  onChange={(e) => setLangDraft(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#09090B] cursor-pointer disabled:opacity-50"
                >
                  {savingProfile ? "Saving..." : "Save changes"}
                </button>
                {savedBanner && (
                  <span className="text-xs" style={{ color: "var(--lime-safe)" }}>
                    Saved
                  </span>
                )}
              </div>
            </form>

            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-[var(--ink-muted)] hover:text-[var(--orange-risk)] bg-transparent border-0 p-0 cursor-pointer"
              >
                Re-run onboarding &amp; reset goal setup
              </button>
            </div>
          </section>
        )}
      </div>

      <footer className="pt-8 space-y-3">
        <nav
          className="grid grid-cols-3 border-t border-white/10 pt-3 text-center text-sm"
          aria-label="Primary tabs"
        >
          {(["today", "usage", "you"] as const).map((t) => (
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
          {telemetry.sttMs !== null || telemetry.llmMs !== null || telemetry.ttsMs !== null
            ? `VOICE ${telemetry.sttMs ?? "—"}ms · PLAN ${telemetry.llmMs ?? "—"}ms · AUDIO ${telemetry.ttsMs ?? "—"}ms`
            : "PRIVATE ACCOUNT · VOICE & TEXT CHECK-INS"}
        </div>
      </footer>
    </main>
  );
}
