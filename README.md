# Compound

**Resolutions don't die from laziness — they die on the first missed day. Compound is the Hinglish voice coach that rescues that day in 15 seconds.**

> Strava made running social. Compound makes consistency social — aura for showing up, double for coming back.

- **Live Link:** https://compound-aura.vercel.app
- **Demo Video (75s):** `[Add Loom / YouTube link]`

---

## Sarvam AI Tech Stack

| Model | Role in Compound | API Route |
| :--- | :--- | :--- |
| **`saaras:v4`** (`codemix` mode) | Transcribes messy 15-second Hinglish/English voice excuses directly from the mic. | [`src/app/api/stt/route.ts`](src/app/api/stt/route.ts) |
| **`sarvam-105b`** | Diagnoses the real barrier (never shaming) and prescribes a 2–8 minute floor version + cue + honest identity evidence. | [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts) |
| **`bulbul:v4-flash`** (fallback `bulbul:v3`) | Speaks warm, plain, zero-guilt coaching back in the user's own language mix. | [`src/app/api/tts/route.ts`](src/app/api/tts/route.ts) |

---

## Psychology Loop

- **Miss:** You skip the 45-minute gym block after an 8 PM escalation and speak a 15-second Hinglish voice check-in instead of vanishing.
- **Barrier diagnosis:** `sarvam-105b` identifies the real friction (*energy*, *time*, *travel*, *forgot*) without resetting streaks or blaming character.
- **Floor version:** Shrinks tonight's workout into a 2–8 minute rescue action anchored to an existing cue (*"7-min walk + 20 squats · Shoes by the charger, right after your last call"*).
- **Comeback aura:** Tapping **Done — claim +250 aura** flips `AURA AT RISK` to `AURA PROTECTED` and fills today's capsule—rewarding recovery more than effortless streaks.

---

## Rescue Moment Screenshot

![Compound rescue moment](./docs/screenshot.png)

---

## Aura Scoring Rules

- **+100 aura:** Normal full show-up
- **+250 comeback aura:** Missed day rescued with tonight's floor version (comebacks count more than easy days)
- **-300 aura at risk:** Warning shown when today sits at zero — never an instant reset to zero

---

## Run Locally

```bash
npm install
# Add SARVAM_API_KEY=... to .env.local
npm run dev
```
