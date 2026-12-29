import Link from "next/link";

export function LandingView() {
  return (
    <main className="min-h-screen flex flex-col justify-between px-5 pt-6 pb-8 mx-auto max-w-md">
      <header className="flex items-center justify-between gap-3">
        <span className="text-lg font-semibold tracking-tight text-[var(--ink)]">
          Compound
        </span>
        <Link
          href="/sign-in"
          className="rounded-full border border-[var(--border-hair)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-white/25 transition-colors no-underline"
        >
          Log in
        </Link>
      </header>

      <div className="space-y-8 py-10">
        <section className="space-y-4">
          <div className="text-[11px] font-semibold tracking-[0.18em] text-[var(--ink-muted)] uppercase">
            Voice habit coach · Sarvam AI
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-[var(--ink)] leading-[1.1]">
            Missed today? Keep the thread alive.
          </h1>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
            Resolutions don&apos;t die from laziness — they die on the first messy day when
            work, travel, or low energy steals your full hour. Speak what happened and Compound
            turns tonight into a realistic 2–8 minute comeback.
          </p>
        </section>

        <section className="space-y-3">
          <Link
            href="/sign-up"
            className="w-full flex items-center justify-center rounded-full bg-white px-6 py-4 text-base font-semibold text-[#09090B] hover:opacity-95 transition-opacity no-underline"
          >
            Create account
          </Link>
          <Link
            href="/sign-in"
            className="w-full flex items-center justify-center rounded-full border border-[var(--border-hair)] bg-[var(--surface)] px-6 py-3.5 text-sm font-medium text-[var(--ink)] hover:border-white/25 transition-colors no-underline"
          >
            Already have an account? Log in
          </Link>
        </section>

        <section className="border-t border-white/10 pt-6 grid grid-cols-1 gap-3.5 text-xs">
          <div className="flex items-start gap-3">
            <span className="font-semibold text-[var(--lime-safe)] tabular">01</span>
            <p className="text-[var(--ink-muted)] leading-relaxed">
              <span className="text-[var(--ink)] font-medium">Set your baseline.</span> Tell
              Compound the habit you&apos;re building and what usually breaks your streak.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <span className="font-semibold text-[var(--lime-safe)] tabular">02</span>
            <p className="text-[var(--ink-muted)] leading-relaxed">
              <span className="text-[var(--ink)] font-medium">Rescue rough days by voice.</span>{" "}
              <span className="text-[var(--ink)]">saaras:v4</span> hears English or Indic
              check-ins; <span className="text-[var(--ink)]">sarvam-105b</span> prescribes a tiny
              floor action.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <span className="font-semibold text-[var(--lime-safe)] tabular">03</span>
            <p className="text-[var(--ink-muted)] leading-relaxed">
              <span className="text-[var(--ink)] font-medium">Track real comebacks &amp; usage.</span>{" "}
              Earn Aura for showing up and extra credit whenever you recover a tough night.
            </p>
          </div>
        </section>
      </div>

      <footer className="text-center text-[11px] text-[var(--ink-muted)] tabular">
        POWERED BY SARVAM · SAARAS · 105B · BULBUL
      </footer>
    </main>
  );
}
