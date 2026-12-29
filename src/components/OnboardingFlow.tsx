"use client";

import { useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { ArrowRight, Check } from "lucide-react";
import {
  SUPPORTED_LANGUAGES,
  type OnboardingInput,
  type PortalState,
} from "@/lib/sarvam";

interface OnboardingFlowProps {
  firstName?: string | null;
  onComplete: (portal: PortalState) => void;
}

const HABIT_SUGGESTIONS = [
  "Strength training",
  "Daily deep work",
  "Evening walk / run",
  "Read before sleep",
];

const BARRIER_OPTIONS = [
  "Late office / escalations",
  "Low evening energy",
  "Travel / shifting schedule",
  "Forgetting at night",
];

const FLOOR_DURATIONS = ["2–3 min", "5 min", "8 min"];
const CHECKIN_WINDOWS = ["Morning (7–9 AM)", "Evening (6–8 PM)", "Late night (9–11 PM)"];

export function OnboardingFlow({ firstName, onComplete }: OnboardingFlowProps) {
  const [stage, setStage] = useState<"collect" | "loading" | "personalize">("collect");
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Clean empty inputs — zero prefilled user answers
  const [habit, setHabit] = useState("");
  const [languageCode, setLanguageCode] = useState("en-IN");
  const [barrierReason, setBarrierReason] = useState("");
  const [floorMinutes, setFloorMinutes] = useState("");
  const [checkInWindow, setCheckInWindow] = useState("");

  const [loaderAura, setLoaderAura] = useState(0);
  const [loaderStep, setLoaderStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [draftPortal, setDraftPortal] = useState<PortalState | null>(null);
  const [editedIdentity, setEditedIdentity] = useState("");
  const [editedFloor, setEditedFloor] = useState("");
  const [editedCue, setEditedCue] = useState("");
  const [savingFinal, setSavingFinal] = useState(false);

  // Animate Aura Ring 0 -> 100 while setting up account
  useEffect(() => {
    if (stage !== "loading") return;
    setLoaderAura(0);
    setLoaderStep(0);

    const start = performance.now();
    const duration = 1800;
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setLoaderAura(Math.round(eased * 100));
      if (t > 0.3) setLoaderStep(1);
      if (t > 0.7) setLoaderStep(2);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  const handleSetupAccount = async () => {
    setErrorMsg(null);
    setStage("loading");

    const startedAt = Date.now();
    const payload: OnboardingInput = {
      habit: habit.trim(),
      barrierReason: barrierReason.trim(),
      floorMinutes: floorMinutes.trim(),
      checkInWindow: checkInWindow.trim(),
      languageCode,
    };

    try {
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "onboard", input: payload }),
      });

      const json = (await res.json()) as { portal?: PortalState; error?: string };
      if (!res.ok || !json.portal) {
        setStage("collect");
        setErrorMsg(json.error || "Could not finish account setup — please try again.");
        return;
      }

      // Let the Aura loader complete its smooth 0 -> 100 animation
      const elapsed = Date.now() - startedAt;
      if (elapsed < 1900) {
        await new Promise((r) => setTimeout(r, 1900 - elapsed));
      }

      setDraftPortal(json.portal);
      setEditedIdentity(json.portal.identityStatement);
      setEditedFloor(json.portal.customFloorAction);
      setEditedCue(json.portal.customCue);
      setStage("personalize");
    } catch {
      setStage("collect");
      setErrorMsg("Network issue while creating account profile.");
    }
  };

  const handleEnterPortal = async () => {
    if (!draftPortal) return;
    const changed =
      editedIdentity.trim() !== draftPortal.identityStatement ||
      editedFloor.trim() !== draftPortal.customFloorAction ||
      editedCue.trim() !== draftPortal.customCue;

    if (!changed) {
      onComplete(draftPortal);
      return;
    }

    setSavingFinal(true);
    try {
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_profile",
          identityStatement: editedIdentity.trim(),
          customFloorAction: editedFloor.trim(),
          customCue: editedCue.trim(),
          languageCode: draftPortal.languageCode,
        }),
      });
      const json = (await res.json()) as { portal?: PortalState };
      onComplete(json.portal || draftPortal);
    } catch {
      onComplete(draftPortal);
    } finally {
      setSavingFinal(false);
    }
  };

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - loaderAura / 100);

  return (
    <main className="min-h-screen flex flex-col justify-between px-5 pt-6 pb-8 mx-auto max-w-md">
      <header className="flex items-center justify-between gap-3">
        <span className="text-lg font-semibold tracking-tight text-[var(--ink)]">
          Compound
        </span>
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-[var(--ink-muted)] tabular">
            {stage === "collect" ? `SETUP ${step}/3` : stage === "loading" ? "CALIBRATING" : "READY"}
          </span>
          <UserButton />
        </div>
      </header>

      {stage === "collect" && (
        <div className="space-y-6 py-8">
          {step === 1 && (
            <section className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)] leading-tight">
                  {firstName ? `Welcome, ${firstName}.` : "Welcome to Compound."}
                </h1>
                <p className="text-sm text-[var(--ink-muted)]">
                  What habit are we protecting first?
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="habit-input" className="block text-xs text-[var(--ink-muted)]">
                  Your goal
                </label>
                <input
                  id="habit-input"
                  type="text"
                  value={habit}
                  onChange={(e) => setHabit(e.target.value)}
                  placeholder="Type a habit (e.g., Gym 4x/week, Read 15 pages)"
                  className="w-full rounded-2xl border border-[var(--border-hair)] bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {HABIT_SUGGESTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setHabit(item)}
                    className="rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer"
                    style={{
                      borderColor: habit === item ? "var(--lime-safe)" : "var(--border-hair)",
                      backgroundColor:
                        habit === item ? "rgba(196, 250, 79, 0.12)" : "var(--surface)",
                      color: habit === item ? "var(--lime-safe)" : "var(--ink-muted)",
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-1">
                <label htmlFor="lang-select" className="block text-xs text-[var(--ink-muted)]">
                  Voice coaching language (Sarvam)
                </label>
                <select
                  id="lang-select"
                  value={languageCode}
                  onChange={(e) => setLanguageCode(e.target.value)}
                  className="w-full rounded-2xl border border-[var(--border-hair)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--ink)]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.code})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!habit.trim()}
                onClick={() => setStep(2)}
                className="w-full flex items-center justify-center gap-2 rounded-full bg-white px-6 py-4 text-sm font-semibold text-[#09090B] disabled:opacity-40 cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </section>
          )}

          {step === 2 && (
            <section className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)] leading-tight">
                  What usually breaks it?
                </h1>
                <p className="text-sm text-[var(--ink-muted)]">
                  Tell Compound your real failure pattern so we rescue it early.
                </p>
              </div>

              <input
                type="text"
                value={barrierReason}
                onChange={(e) => setBarrierReason(e.target.value)}
                placeholder="Type what gets in the way..."
                className="w-full rounded-2xl border border-[var(--border-hair)] bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />

              <div className="flex flex-wrap gap-2">
                {BARRIER_OPTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setBarrierReason(item)}
                    className="rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer"
                    style={{
                      borderColor:
                        barrierReason === item ? "var(--lime-safe)" : "var(--border-hair)",
                      backgroundColor:
                        barrierReason === item ? "rgba(196, 250, 79, 0.12)" : "var(--surface)",
                      color: barrierReason === item ? "var(--lime-safe)" : "var(--ink-muted)",
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-full border border-[var(--border-hair)] bg-[var(--surface)] px-5 py-3.5 text-sm font-medium text-[var(--ink-muted)] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!barrierReason.trim()}
                  onClick={() => setStep(3)}
                  className="flex-1 flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#09090B] disabled:opacity-40 cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)] leading-tight">
                  Set your minimum floor.
                </h1>
                <p className="text-sm text-[var(--ink-muted)]">
                  On rough days, how small can tonight shrink without counting as zero?
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-[var(--ink-muted)]">Rescue floor time</div>
                <div className="grid grid-cols-3 gap-2">
                  {FLOOR_DURATIONS.map((dur) => (
                    <button
                      key={dur}
                      type="button"
                      onClick={() => setFloorMinutes(dur)}
                      className="rounded-xl border py-3 text-xs font-medium cursor-pointer transition-colors"
                      style={{
                        borderColor:
                          floorMinutes === dur ? "var(--lime-safe)" : "var(--border-hair)",
                        backgroundColor:
                          floorMinutes === dur ? "rgba(196, 250, 79, 0.12)" : "var(--surface)",
                        color: floorMinutes === dur ? "var(--lime-safe)" : "var(--ink)",
                      }}
                    >
                      {dur}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-[var(--ink-muted)]">Daily check-in window</div>
                <div className="flex flex-wrap gap-2">
                  {CHECKIN_WINDOWS.map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setCheckInWindow(win)}
                      className="rounded-full border px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors"
                      style={{
                        borderColor:
                          checkInWindow === win ? "var(--lime-safe)" : "var(--border-hair)",
                        backgroundColor:
                          checkInWindow === win ? "rgba(196, 250, 79, 0.12)" : "var(--surface)",
                        color: checkInWindow === win ? "var(--lime-safe)" : "var(--ink-muted)",
                      }}
                    >
                      {win}
                    </button>
                  ))}
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs" style={{ color: "var(--orange-risk)" }}>
                  {errorMsg}
                </p>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-full border border-[var(--border-hair)] bg-[var(--surface)] px-5 py-3.5 text-sm font-medium text-[var(--ink-muted)] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!floorMinutes || !checkInWindow}
                  onClick={handleSetupAccount}
                  className="flex-1 flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#09090B] disabled:opacity-40 cursor-pointer"
                >
                  <span>Personalize account</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {stage === "loading" && (
        <section className="py-12 flex flex-col items-center text-center space-y-7">
          <div className="relative h-36 w-36 flex items-center justify-center">
            <svg className="h-36 w-36 -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
              <circle cx="66" cy="66" r={radius} fill="none" stroke="#222228" strokeWidth="7" />
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="var(--lime-safe)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold tracking-tight text-[var(--ink)] tabular">
                +{loaderAura}
              </span>
              <span className="text-[10px] font-semibold tracking-[0.2em] text-[var(--lime-safe)] mt-0.5">
                AURA
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
              Setting up your portal
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {loaderStep === 0 && "Creating your Compound profile..."}
              {loaderStep === 1 && "Personalizing your floor action with Sarvam 105B..."}
              {loaderStep === 2 && "Seeding +100 starter Aura & usage tracker..."}
            </p>
          </div>
        </section>
      )}

      {stage === "personalize" && draftPortal && (
        <section className="space-y-5 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
                Your plan is ready
              </h1>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                {draftPortal.welcomeNote}
              </p>
            </div>
            <div
              className="rounded-full px-3 py-1 text-xs font-semibold tabular shrink-0"
              style={{
                backgroundColor: "rgba(196, 250, 79, 0.14)",
                color: "var(--lime-safe)",
                border: "1px solid var(--lime-safe)",
              }}
            >
              100 AURA
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hair)] bg-[var(--surface)] p-4 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="pers-id" className="block text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                Identity statement
              </label>
              <input
                id="pers-id"
                type="text"
                value={editedIdentity}
                onChange={(e) => setEditedIdentity(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pers-floor" className="block text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                Personalized floor rescue
              </label>
              <input
                id="pers-floor"
                type="text"
                value={editedFloor}
                onChange={(e) => setEditedFloor(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pers-cue" className="block text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                Daily cue
              </label>
              <input
                id="pers-cue"
                type="text"
                value={editedCue}
                onChange={(e) => setEditedCue(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--ink)]"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={savingFinal}
            onClick={handleEnterPortal}
            className="w-full flex items-center justify-center gap-2 rounded-full py-4 text-sm font-semibold text-[#09090B] cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: "var(--lime-safe)" }}
          >
            <Check className="h-4 w-4" />
            <span>{savingFinal ? "Saving..." : "Enter my portal"}</span>
          </button>
        </section>
      )}

      <footer className="text-center text-[11px] text-[var(--ink-muted)] tabular">
        PERSONALIZED WITH SARVAM-105B
      </footer>
    </main>
  );
}
