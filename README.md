# Brick

**A calendar for a life with ADHD.** Pick three goals, keep a short checklist of next steps, and every bit of effort becomes a brick on one continuous timeline, from today out to your whole life. So you can see where your time actually goes, which goal is moving and which one quietly stalled.

▶︎ **[Watch the walkthrough](https://www.loom.com/share/89088946401e4433b4881234e5c84e9e)**

[![Brick's calendar: three goal lanes, done bricks behind today, planned steps ahead](docs/calendar.jpg)](https://www.loom.com/share/89088946401e4433b4881234e5c84e9e)

## What it does

- **Say what you did.** Type or dictate a sentence, like *"This morning I applied for a job, and yesterday evening I did 40 minutes of Spanish"*. It becomes bricks at the right time, in the right goal.
- **Checklist first.** Next steps live in a column per goal. Click anywhere on the page to jot a loose thought, and drag it into a goal later. Tick a step off and it's laid on the calendar.
- **One timeline, every zoom.** Pinch from days to weeks, months and years. Steps you've planned show ahead of today. Finished chapters of your life (a degree, a job, a city) show behind it.
- **Your life in weeks.** Zoom all the way out: every week of your life is a square, lived or ahead, coloured by the goal you spent it on.
- **Three goals, on purpose.** Everything lands in one of them or in *everything else*, so focus stays visible.
- **Looks.** Seven colour themes, including a quiet Light and Dark.

![Brick's checklist: a column of next steps per goal, loose notes on the page](docs/checklist.jpg)

![Your life in weeks: past chapters and the weeks spent on each goal](docs/life.jpg)

## Install on your Mac

You need [Node.js](https://nodejs.org) 20 or newer (check with `node -v`).

```bash
git clone https://github.com/hey-niia/brick-2.git brick
cd brick
npm install
npm run app
```

Open **http://localhost:5179**. That's Brick.

**Make it an app.** In Safari, with Brick open, choose **File → Add to Dock**. In Chrome, use **Install** in the address bar. It gets its own icon and window.

**Start it with your Mac** (optional), so you never need the Terminal again:

```bash
npm run autostart
```

It runs quietly in the background and restarts itself if it stops. To undo it: `sh scripts/autostart.sh remove`.

## Add your Claude API key (optional)

Brick works without a key. A built-in parser understands times ("yesterday evening", "on the weekend", "at 3pm") and matches words to your goal names.

With a key, Claude reads what you write and understands it properly. For example, "worked on the deck for Alma" goes to *Launch my studio* even though no word matches.

1. Get a key at [console.anthropic.com](https://console.anthropic.com/settings/keys) (add a payment method under Billing; Brick uses a few cents a month).
2. In the Brick folder, copy the example settings and open them:
   ```bash
   cp .env.example .env
   open -e .env
   ```
3. Paste your key after `ANTHROPIC_API_KEY=` and save.
4. Restart Brick: stop it with Ctrl-C and run `npm run app` again. If you set up autostart, run `npm run update` instead.

You'll know it worked when adding something no longer says *offline guess*.

Your key stays in that file on your Mac. Only the sentence you type is sent to Claude to be sorted: no history, no checklist, nothing else.

## Your data

Everything is saved in a file on your Mac:

```
~/Library/Application Support/Brick/brick.json
```

There's a backup copy every day in `backups/` next to it (the last 30 are kept). Clearing the browser doesn't lose anything. Several Brick windows can be open at once; their changes merge instead of overwriting each other. Settings → *Save a backup* exports everything as a file.

## Updating

```bash
git pull
npm install
npm run update     # or: npm run app
```

## Keys

`1`–`4` Weeks · Months · Year · Life · `T` today · `+`/`-` zoom · Esc closes things

## How it's built

- `src/Timeline.tsx` draws the calendar on a canvas: the view is just the time at the left edge and pixels per day.
- `src/LifeGrid.tsx` draws your life in weeks.
- `src/Checklist.tsx` is the checklist and the loose notes.
- `src/palette.ts` holds the looks.
- `src/store.ts` keeps your data and syncs it to the file, merging between windows.
- `server/index.js` serves the app, saves your data and sorts sentences with Claude (`server/brain.js`).

React, TypeScript, Vite, Express, the Anthropic SDK. Made with Claude Code.
