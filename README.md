# Brick 2.0

Your calendar as one continuous strip of time, in the spirit of TimeLiiine, with your effort toward your goals laid on it as bricks.

Brick 1 was a goal tracker with a wall per goal. Brick 2 keeps the idea and changes the picture: everything you do goes on a timeline you can pinch from a single day out to your whole life, and each goal gets its own lane. Zoomed in, a brick is a labelled chip in its day, like a calendar event. Zoomed out, a goal's bricks stack into columns per week, month or year, so you can see the shape of your effort over years. Is the job hunt steady or in bursts? Did German stop for a whole summer? How much have you put in so far?

## How it works

**Say what you did.** Type or dictate a sentence at the bottom: *"This morning I applied for a job, and yesterday evening I did 40 minutes of German."* Claude splits it into separate bricks, finds when each happened ("this morning" → 09:00 today, "yesterday evening" → 19:00 yesterday), sorts each into a goal, and weighs it. The bricks appear at that time and pulse so you can see where they went. You can undo from the toast.

**Three goals, one lane each.** Plus a quieter lane for everything else. Each lane label shows the total so far and how many bricks are in view.

**Bricks are weighted by commitment, not time.** Reading up on something is 1. Sending an application is 5. Finishing a milestone is 8. Click any brick to rename it, move it to another goal or change its weight.

**Pinch to zoom.** On a trackpad pinch (or ⌘-scroll); on a phone use two fingers. Scroll or drag to move through time. Pinch in past Weeks to see single days, with chips at their real hour.

| Zoom | What you see |
| --- | --- |
| Weeks | chips stacked in day columns, weekends shaded |
| Months | a stack of bricks per day |
| Year | a wall of bricks per week |
| Far out | with a birthday set, everything before you were born is starry dark space: *You were not born yet*. Nothing is drawn after the end of your life. |
| Life | your life in weeks, edge to edge: one column per year of age running left to right like the timeline, 52 weeks in each column with week 1 at the bottom, so every year builds upward like a wall. Lived weeks are filled, a week where you worked toward a goal takes that goal's colour, and a split bar on top shows weeks lived and weeks ahead; hover "ahead" for roughly how many years that is. Drag the strip left and you reach the starry dark before you were born. Drag it right and the weeks just fade out, because nobody knows where it ends. |

Pinch out past the widest timeline zoom and you land in the Life grid. Click a week, or pinch in, to go back to the timeline at that point. Tap a goal in the Life legend to show only that goal's weeks.

Keys: `1`–`4` jump between Weeks, Months, Year and Life, `T` goes to today, `+`/`-` zoom, `/` focuses the input.

**Past chapters.** Finished stretches of your life — a business, a job, a degree, a city — can go on the Life view too. Type one in the same box: *"From the age of 24 till 32 I was doing a business called Leap"* or *"I lived in Lisbon from 2016 to 2019"*. Brick recognises a span with a start and an end and makes it a chapter instead of a brick. Its weeks take the chapter's colour, a ✓ bar with its name runs under those years, and it appears in the legend; tap it there to show only that chapter. Goal bricks still win over a chapter's colour in a week where both apply. Settings → *Past chapters* lets you rename, recolour, change the years or ages, or remove one.

**Checklist.** The switch at the top flips between the Calendar and a Checklist. In the Checklist each goal gets a column of next steps. Tick one off and it is laid on the calendar as a brick, at that moment; untick it and the brick goes.

**Sample data.** The first launch shows three years of made-up effort so the zoom has something to show. Settings → *Clear sample data* removes it.

## Running it

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY
npm run dev
```

The web app runs on http://localhost:5179 and the API on :8788.

Without a key the app still works. A rule-based parser handles time words in English and Ukrainian, splits "…, and yesterday…" into separate bricks, reads durations ("40 minutes") and matches goals by word stems. The toast says *offline guess* when this is what ran.

## Using it on your Mac

```bash
npm run app
```

builds Brick and runs it at http://localhost:5179. Your data is saved to a file, `~/Library/Application Support/Brick/brick.json`, a moment after every change, with a daily backup in `backups/` (the last 30 are kept). Clearing the browser does not lose anything: on open, the file wins.

To get a Dock icon: open http://localhost:5179 in Safari and choose File → Add to Dock, or in Chrome use the install icon in the address bar. The app needs `npm run app` (or `npm start` after a build) running in the background. It uses the same address as `npm run dev` (5179), so whatever you already had in the browser there is what gets saved to the file the first time; stop `npm run dev` before starting it.

### Start with your Mac

```bash
npm run autostart
```

installs a background service (a LaunchAgent, `com.brick.app`) that starts Brick when you log in and restarts it if it stops. Logs go to `~/Library/Logs/Brick.log`. After pulling changes, `npm run update` rebuilds and restarts it. `sh scripts/autostart.sh remove` takes it out again.

Several Brick windows can be open at once: each save carries the revision it started from, and if another window saved first, the two are merged (new items from both kept, edits and deletions respected) instead of one overwriting the other.

## Privacy

Goals, bricks, steps and chapters live on your Mac: in the data file above when the local server runs, and in this browser's `localStorage` (`brick2.v1`) as a quick copy. Only the sentence you type is sent to the API to be sorted. Settings has *Save a backup* and *Restore*.

## Layout

- `src/Timeline.tsx` draws the timeline on a canvas. The view is two numbers, the time at the left edge and pixels per day, and everything else follows from those. It also handles wheel, pinch, Safari gesture events, inertia and hit-testing.
- `src/LifeGrid.tsx` draws the life-in-weeks strip, edge to edge, with the draggable starry before-birth space and the fading future.
- `src/sky.ts` draws the starry dark before birth, shared by the timeline and the Life view.
- `src/App.tsx` is the shell: lane labels, the brick card, the toast, zoom presets and keys.
- `src/Composer.tsx` is the input with dictation (`useDictation.ts`, from Brick 1).
- `src/classify.ts` calls `/api/log` and falls back to `src/parse.ts` when there is no API.
- `server/brain.js` holds the prompt and handler (Claude Opus 5.5). `server/index.js` serves it with express on a laptop, and `api/*.js` serves it as Vercel functions.

## Deploying

```bash
npx vercel --prod
```

Add `ANTHROPIC_API_KEY` under Project → Settings → Environment Variables.
