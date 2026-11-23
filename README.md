# Brick 2.0

Your calendar as one continuous strip of time, in the spirit of [TimeLiiine](https://timeliiine.com), with your effort toward your goals laid on it as bricks.

Brick 1 was a goal tracker with a wall per goal. Brick 2 keeps the idea and changes the picture: everything you do goes on a timeline you can pinch from a single day out to your whole life, and each goal gets its own lane. Zoomed in, a brick is a labelled chip in its day, like a calendar event. Zoomed out, a goal's bricks stack into columns per week, month or year, so you can see the shape of your effort over years. Is the job hunt steady or in bursts? Did German stop for a whole summer? How much have you put in so far?

## How it works

**Say what you did.** Type or dictate a sentence at the bottom: *"This morning I applied for a job, and yesterday evening I did 40 minutes of German."* Claude splits it into separate bricks, finds when each happened ("this morning" → 09:00 today, "yesterday evening" → 19:00 yesterday), sorts each into a goal, and weighs it. The bricks appear at that time and pulse so you can see where they went. You can undo from the toast.

**Three goals, one lane each.** Plus a quieter lane for everything else. Each lane label shows the total so far and how many bricks are in view.

**Bricks are weighted by commitment, not time.** Reading up on something is 1. Sending an application is 5. Finishing a milestone is 8. Click any brick to rename it, move it to another goal or change its weight.

**Pinch to zoom.** On a trackpad pinch (or ⌘-scroll); on a phone use two fingers. Scroll or drag to move through time.

| Zoom | What you see |
| --- | --- |
| Day | chips at their real hour |
| Weeks | chips stacked in day columns, weekends shaded |
| Months | a stack of bricks per day |
| Year | a wall of bricks per week |
| Life | a column per year across your whole life; years before birth and after the span are hatched, and every year shows your age |

Keys: `1`–`5` jump between scales, `T` goes to today, `+`/`-` zoom, `/` focuses the input.

**Sample data.** The first launch shows three years of made-up effort so the zoom has something to show. Settings → *Clear sample data* removes it.

## Running it

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY
npm run dev
```

The web app runs on http://localhost:5179 and the API on :8788.

Without a key the app still works. A rule-based parser handles time words in English and Ukrainian, splits "…, and yesterday…" into separate bricks, reads durations ("40 minutes") and matches goals by word stems. The toast says *offline guess* when this is what ran.

## Privacy

Goals and bricks live only in this browser's `localStorage` (`brick2.v1`). Only the sentence you type is sent to the API to be sorted. Settings has *Save a backup* and *Restore*.

## Layout

- `src/Timeline.tsx` draws the timeline on a canvas. The view is two numbers, the time at the left edge and pixels per day, and everything else follows from those. It also handles wheel, pinch, Safari gesture events, inertia and hit-testing.
- `src/App.tsx` is the shell: lane labels, the brick card, the toast, zoom presets and keys.
- `src/Composer.tsx` is the input with dictation (`useDictation.ts`, from Brick 1).
- `src/classify.ts` calls `/api/log` and falls back to `src/parse.ts` when there is no API.
- `server/brain.js` holds the prompt and handler (Claude Opus 5.5). `server/index.js` serves it with express on a laptop, and `api/*.js` serves it as Vercel functions.

## Deploying

```bash
npx vercel --prod
```

Add `ANTHROPIC_API_KEY` under Project → Settings → Environment Variables.
