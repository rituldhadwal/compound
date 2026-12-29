# Compound

**Resolutions don't die from laziness — they die on the first missed day. Compound is a voice-first habit rescue coach powered by Sarvam AI.**

- **Live Link:** https://compound-aura.vercel.app

---

## User Journey

1. **Landing (`/`):** Zero prefilled data — crisp Hero overview with **Create account** (`/sign-up`) and **Log in** (`/sign-in`), plus floating Google One-Tap.
2. **New User Onboarding:** Collects your real habit goal, preferred Sarvam language, typical streak breaker, bare-minimum floor duration, and check-in window → runs an animated **+100 Aura** setup loader while `sarvam-105b` personalizes your identity line, floor action, and daily cue → lets you refine before entering your portal.
3. **Existing User Portal:** Routes returning accounts straight into their live portal with real Day counter, real 7-day calendar line, voice/text check-ins, and a **Usage** tab tracking real check-ins, comebacks, full show-ups, Sarvam API call counts, and activity history.

---

## Sarvam AI Tech Stack

| Model | Role in Compound | API Route |
| :--- | :--- | :--- |
| **`saaras:v4`** (`codemix`) | Transcribes 2–15s voice check-ins across English and Indian languages. | [`src/app/api/stt/route.ts`](src/app/api/stt/route.ts) |
| **`sarvam-105b`** | Personalizes onboarding goals, diagnoses missed-day barriers, and generates 2–8 min floor rescues. | [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts) / [`src/app/api/portal/route.ts`](src/app/api/portal/route.ts) |
| **`bulbul:v4-flash`** / **`bulbul:v3`** | Speaks warm, non-shaming voice replies across Sarvam's 11 supported Indian languages (`en-IN`, `hi-IN`, `bn-IN`, `ta-IN`, `te-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `gu-IN`, `pa-IN`, `od-IN`). | [`src/app/api/tts/route.ts`](src/app/api/tts/route.ts) |

---

## Aura Scoring Rules

- **+100 starter aura:** Awarded once account setup & goal personalization completes
- **+100 show up:** Full daily habit completion
- **+250 comeback aura:** Missed or exhausting day rescued with tonight's floor action
- **-300 at midnight:** Warning state when today has not yet been logged

---

## Authentication & Persistence

- **Auth:** `@clerk/nextjs` (Core 3) supporting Google OAuth, Google One-Tap, and `/sign-in` / `/sign-up`.
- **State & Usage:** Stored per user in Clerk metadata via [`src/app/api/portal/route.ts`](src/app/api/portal/route.ts).

---

## Run Locally

```bash
npm install
# Add SARVAM_API_KEY, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, and CLERK_SECRET_KEY to .env.local
npm run dev
```
