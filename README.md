# Plate Log

A photo food log that lives on your phone's home screen. Snap what you eat, or just describe it afterwards ("oatmeal for breakfast, a burrito around 1"). Claude works out what was in it, checks the numbers against real nutrition data, and writes you a day score at night and a week report on Sunday.

It runs entirely in **your own Cloudflare account** (free plan is fine) on **your own Anthropic API key**. Nobody else sees your log, and there's no subscription.

<p>
<img src="docs/setup.png" width="260" alt="Setup page asking for an Anthropic API key">
<img src="docs/app.png" width="260" alt="A day in Plate Log: calories, protein, last bite and day score, with meals on a timeline">
<img src="docs/app-dark.png" width="260" alt="The same day in dark mode">
</p>

## What you get

- **Day timeline and month calendar.** Every meal with its time, calories, protein and a 1–10 quality score, plus a "kitchen closes" line so late eating stands out.
- **Log by photo or in words.** Forgot to log? Describe a whole day at once and it's split into meals with sensible times.
- **Grounded estimates.** Claude searches for official nutrition info for restaurant and packaged food, builds home food from USDA values, and shows its sources. Foods it looks up are saved and reused.
- **Reports.** A day score pushed to your phone at 10:30 pm, and a week report on Sunday nights.
- **A phone shortcut.** Log from the Lock Screen, the Action Button or Back Tap without opening the app.

## Set it up (about 10 minutes)

You need:

- a **Cloudflare account** (free): [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up)
- a **GitHub account** (free), which the button uses to give you your own copy of the code
- an **Anthropic API key** with some credit: [console.anthropic.com](https://console.anthropic.com/settings/keys)

Then:

1. **Click the button.**

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/fabrol/plate-log)

   Sign in to Cloudflare, connect GitHub when it asks, leave the names as they are and press **Create and deploy**. It makes a database, a photo bucket and a job queue in your account. If Cloudflare asks you to turn on R2 (its photo storage), do that first. It's free for the first 10 GB, which is thousands of photos.

2. **Open your Plate Log.** When the deploy finishes, Cloudflare shows your Worker's address, something like `https://plate-log.yourname.workers.dev`. Open it, paste your Anthropic API key and tap **Make my link**.

3. **Put it on your phone.** Scan the QR code with your iPhone camera (or open the link in Safari), tap Share, then **Add to Home Screen**, and open Plate Log from the new icon.

4. **Tell it about you.** In settings (top right), add your goals and a line or two about how you usually eat, turn on the nightly score, and get the phone shortcut if you want it. When Shortcuts asks for your Plate Log link, tap **Copy your link** in settings and paste it.

That's it. Do step 2 soon after deploying: the first person to open the address sets it up.

## What it costs

- **Cloudflare:** nothing on the free plan for one person's log. Photos use R2 (10 GB free), meals use D1, and Claude runs from a Queue, all within free limits.
- **Anthropic:** you pay for what Claude uses, billed to your API key. Each entry is one Claude call with web search; each report is one call without. The default is Claude Opus, the most careful. Switch to Claude Sonnet in settings to spend less.

## Privacy

- Your photos, meals, reports and API key are stored only in your Cloudflare account.
- Your private link works like a password: anyone who has it can see and add to your log. Don't share it.
- Your API key is checked against Anthropic when you paste it, kept in your own database, and never shown again or sent anywhere except to Anthropic.
- Settings has **Download everything** for a JSON copy of your log. To keep the photos on your computer too, run `node tools/backup.mjs "<your link>"` now and then (or nightly); it copies new ones into `~/Pictures/Plate Log`.

## Troubleshooting

- **Lost your link?** Open your Worker's address again (`https://plate-log.yourname.workers.dev`) and paste the same API key. You'll get the link back.
- **Entries say "Waiting for your API key".** The key was removed or stopped working. Paste a new one in settings.
- **An entry says "Couldn't read this photo".** Tap it, add a note saying what it is, and tap **Read again**.
- **The shortcut says the photo came through as HEIC.** You have an old copy of the shortcut. Get it again from settings.
- **No nightly notification.** Notifications only work from the home-screen app, not a Safari tab. Open Plate Log from its icon, then turn the nightly score on in settings.

## Without the button

If you'd rather use the command line (Node 22 or later):

```sh
git clone https://github.com/fabrol/plate-log && cd plate-log
npm install
npx wrangler login
npx wrangler queues create plate-log-jobs
npx wrangler deploy
```

`wrangler deploy` creates the database and photo bucket the first time. Then open the address it prints and carry on from step 2.

Optional: if your Cloudflare account has Images, uncomment the `[images]` lines in `wrangler.toml` and Plate Log will also shrink very large photos and accept HEIC ones.

## Updating

The button gave you your own copy of this repository on GitHub, connected to your Worker: anything pushed to it deploys automatically. To pick up a newer version, sync your copy with this one on GitHub ("Sync fork", or merge the changes in). Your log isn't touched by updates.

## Developing

```sh
npm install
npm test     # runs the Worker locally against a stand-in Claude API and checks setup, logging, reports and settings
npm run dev  # local server at http://localhost:8787
```

The whole app is three files: `src/index.js` (the Worker: API, Claude jobs, cron, push), `src/index.html` (the phone app) and `src/setup.html` (the first-run page).

The phone shortcut (`src/plate-log.shortcut`) is built by `tools/make-shortcut.py` and signed on a Mac with `shortcuts sign --mode anyone`. Apple's signature on it lasts about a year, so re-sign it before then.

## License

MIT
