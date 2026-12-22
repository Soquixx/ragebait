# RAGEBAIT

You came to study. The internet had other plans.

RAGEBAIT is a small browser puzzle. Plan your exam day on a 12-hour grid, 8AM to 8PM. Study blocks and life blocks must all fit. Some life blocks lie about how long they take.

Built with Vite and plain JavaScript, DOM and CSS. No game engine. It works on phones and on desktop, and it is fully playable with no AI.

## The game

**Rule:** Place everything. Some blocks lie about how long they take.

- The board has 12 hourly slots in 4 columns and 3 rows. College and Lunch are locked from the start.
- Tap a block, then tap a slot. You can also drag and drop. Tap a placed block to pick it back up.
- Study blocks need contiguous free slots in one row. A tap starts the block at the tapped column, or ends it there if that is the only fit.
- Some life blocks are liars. They claim 1 hour. Liars shimmer a little before they are caught.
- Press **Lock in day**. Liars show their true size, expand into neighbouring slots, and crush any block in the way. A crushed block goes back to the tray and costs 1 star.
- Liars stay revealed after this. Rearrange and lock in again.
- You win when every block is placed and the day locks with no conflicts.
- Stars: 1 lock-in gives 3 stars, 2 gives 2 stars, 3 or more gives 1 star. Each crushed block removes 1 star. The lowest score is 1 star.
- Failed lock-ins include any crush, any liar that bounces off a locked slot or another liar, and any lock-in pressed while blocks are still in the tray. After 4 failed lock-ins the exam starts: "You failed. Reels won." You can then try again or start a new puzzle.
- Puzzles are generated from a seed and checked for solvability in code. If a layout is not solvable, the generator retries.
- **Daily puzzle** uses today's date as the seed. **Random puzzle** uses a fresh seed.
- The result screen shows stars, attempts, time, a share line like `RAGEBAIT 2026-12-22 🟥🟩⬜⬜ ⭐⭐` (one failed lock-in, then a clean win) and a **Copy result** button.
- Streak and best stars are saved in `localStorage`. Keys: `ragebait-streak`, `ragebait-best-stars`, `ragebait-daily-result-<date>`.

## The Director

When a puzzle ends, the game sends a compact summary to `POST /api/director`:

```json
{
  "attempts": 2,
  "failed_lock_ins": 1,
  "worst_liar": "Just one reel",
  "crushes": 1,
  "time_taken": 47,
  "stars": 1,
  "outcome": "win",
  "mode": "daily"
}
```

The API answers with:

```json
{
  "theme": "Deadline Week",
  "block_names": ["Physics", "Maths", "Chem"],
  "liar_growth": 1,
  "liar_count": 2,
  "roast": "You studied hard. The reels studied you harder.",
  "ai_source": "groq"
}
```

- The server calls Groq with the key from the environment. The key never goes to the browser.
- Input and output are cleaned and clamped on both sides: `theme` up to 24 characters, 2 to 4 `block_names` up to 16 characters each, `liar_growth` 1 to 3, `liar_count` 2 to 4, `roast` up to 120 characters.
- The client waits 2 seconds. The server gives Groq 1.8 seconds.
- The roast shows on the result screen. The next puzzle uses the returned theme, subject names and liar settings, and shows a banner: `DIRECTOR MODE: <theme>`.
- If the call fails, times out or no key is set, the game uses 3 hardcoded Director presets in rotation. The game never depends on the AI.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL that Vite prints. In development, Vite serves `/api/director` with the same handler that runs on Vercel.

Optional: copy `.env.example` to `.env` and set:

```bash
GROQ_API_KEY=your_key_here
GROQ_MODEL=openai/gpt-oss-20b
```

`GROQ_MODEL` is optional. Default is `openai/gpt-oss-20b`. `GROQ_API_URL` can also override the endpoint.

## Build

```bash
npm run build
npm run preview
```

The built site is written to `dist/`.

## Deploy on Vercel

1. Import the repository in Vercel. The framework preset is Vite.
2. Add `GROQ_API_KEY` in Project Settings, Environment Variables (Production). Do not use a `VITE_` prefix. Add `GROQ_MODEL` only if you want to override the default.
3. Deploy. `api/director.js` becomes the serverless function at `/api/director`.

Without `GROQ_API_KEY`, the site still works. The Director then uses the hardcoded fallback.

## Project layout

```
index.html          Page shell
src/main.js         App state, rendering, input, sounds, result screen
src/puzzle.js       Pure puzzle logic: seed, generator, solvability check, lock-in, stars, share text
src/director.js     Client Director call, clamping, 3 fallback presets
src/audio.js        Tiny WebAudio synth, no audio files
src/daily.js        Date stamp, daily seed and storage helpers
src/style.css       Dark neon style, animations, mobile layout
api/director.js     Vercel serverless function for /api/director
public/             Favicon
backup/             Older versions kept for reference
```

## Design notes

- The generator packs the true footprint of every block into the free slots with a backtracking search. A layout only ships if `verifySolvable` passes on it.
- Liars claim 1 hour and grow by `liar_growth` hours (max 4 hours total). A liar placed near the end of a row expands left to fit.
- A liar that would grow into College, Lunch or another settled liar bounces back to the tray.
- Daily puzzles always use the base settings, so all players get the same day. Director themes and liar settings apply to the next puzzle after a result.
- `npm run build` strips the local test handle `window.__ragebait` from production.
