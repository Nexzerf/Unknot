# Unknot

Camera-based posture coach for scapular tension and office syndrome. Thai UI, English code.
Next.js App Router, React, strict TypeScript, Tailwind 4. Read `AGENTS.md` before touching Next.js APIs.

## Commands

- `npm run dev`, `npm run build`, `npm run lint`, `npm run typecheck`, `npm test`
- `npm run assets:models` downloads the pose models into `public/models` (optional; otherwise loaded from Google's bucket)
- `public/wasm` is copied from `node_modules` by `scripts/copy-wasm.mjs`. Generated: do not edit or commit it.

## Rules that must not break

1. **Video never leaves the browser.** No image, frame or raw landmark is stored or sent. Only rounded summaries sync.
2. **MediaPipe is muzzled.** tasks-vision posts usage metrics to Google. `lib/ai/networkGuard.ts` and the CSP in `next.config.ts` block it. Recheck both when upgrading the package, and keep new hosts out of `connect-src`.
3. **Wellness tool, not a diagnosis.** Every route into Practice goes through `useScreeningGate` or `screeningState`. A "yes" answer stops exercises.
4. **Guest Mode is complete.** Without the Supabase variables nothing may fail, warn or look missing. Configuration is read in `lib/supabase/config.ts`.
5. **Ownership.** Records carry `ownerId` (`null` for guests) and every query filters by it, so shared computers never mix people.

## Architecture

- `lib/ai` loads the models and filters landmarks (One Euro). `workers/` runs them: heavy for Practice, lite at 1 FPS for Guardian. Both fall back to the main thread. Practice steps down to full or lite (`modelChoice.ts`) during the briefing only. Never swap or recalibrate by itself mid-exercise: the stretch would be stored as the neutral posture and no repetition could ever count.
- The head needs several witnesses. Pose models read a turned and lowered head far too level, so the levator stretch also uses nose travel in the picture and the face model (`faceDirection.ts`, which remembers the direction while a deep bow hides the face).
- `lib/biomechanics` is pure and tested: features, calibration, exercise rules and state machine, drift monitor, routine builder. Put thresholds here as named constants.
- `lib/studio/studioSession.ts` and `lib/guardian/guardianController.ts` own the camera and loops outside React. They publish small snapshots through `Store`. Never put landmarks or frames in React state.
- `lib/canvas` draws the overlay with requestAnimationFrame, decoupled from inference. `jointMotion.ts` decides which joints are trustworthy enough to show and compensates latency.
- `lib/db` is Dexie and the source of truth. `lib/supabase/sync.ts` upserts by `client_id` and pulls remote history.
- `components/shell/AppShell.tsx` wraps all four routes, so Guardian keeps running between tabs.

Coordinates: landmarks stay unmirrored and anatomical (left is the user's left). Only CSS mirrors the video and canvas.

Voice and counter must agree: a repetition is announced only on the machine's `rep` event, and the counter shows finished repetitions only. Losses of alignment under `FLICKER_MS` are measurement noise and never reach the user.

Exercise rule changes need a case in `tests/` built with `syntheticFrame` from `tests/fixtures.ts`.

## Design

- Tokens live in `app/globals.css`. Use `LiquidGlassCard` and `LiquidGlassPill`; `tone="video"` over the camera. Glass is blur and saturation only, no displacement filters.
- In CSS, write `-webkit-backdrop-filter` before `backdrop-filter`, or the minifier drops the standard one.
- Colour means state: green good, amber adjust, red stop. Everything else is ink on canvas.
- The mannequin in `public/figures` is a set of pre-rendered pictures (CC0 source, see its README). `BodyFigure` tints alpha masks for the zones; do not add a 3D runtime.
- Icons: `lucide-react` at `strokeWidth={1.5}`. Motion: `SPRING` from `lib/utils/motion.ts`. Numbers: `tabular`.
- Not allowed: neon, glowing borders, sci-fi grids, `#00FF00` skeletons, stacked shadow cards, decorative badges, emoji.
- Copy is calm, spoken Thai. Live cues are at most 5 to 7 words and live in `lib/content/cues.ts`; each cue code is also its clip name in `public/audio/th`.
