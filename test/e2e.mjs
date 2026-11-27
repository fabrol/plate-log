// End-to-end test on your own machine: runs the Worker with `wrangler dev` (local D1, R2 and Queue) against a stand-in
// Anthropic API, then goes through setup, logging by photo, shortcut and words, reports, settings and export.
//   npm test
import { spawn } from "node:child_process";
import { start, GOOD_KEY, calls } from "./mock-anthropic.mjs";

const PORT = 8790, MOCK = 8788, ORIGIN = `http://127.0.0.1:${PORT}`;
let failures = 0;
const ok = (cond, what) => { console.log((cond ? "  ok   " : "  FAIL ") + what); if (!cond) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn().catch(() => null); if (v) return v; await sleep(500); }
  ok(false, what + " (timed out)"); return null;
}
const jpeg = (n = 4000) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };

const mock = await start(MOCK);
const dev = spawn("npx", ["wrangler", "dev", "--local", "--port", String(PORT), "--ip", "127.0.0.1", "--test-scheduled", "--persist-to", ".wrangler/e2e",
  "--var", `ANTHROPIC_BASE_URL:http://127.0.0.1:${MOCK}`], { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" } });
let log = "";
dev.stdout.on("data", d => (log += d)); dev.stderr.on("data", d => (log += d));
const stop = () => { try { process.kill(-dev.pid, "SIGINT"); } catch {} mock.close(); };

try {
  await until(async () => (await fetch(ORIGIN + "/")).status === 200, "wrangler dev starts", 90000);

  console.log("setup");
  let r = await fetch(ORIGIN + "/"); let h = await r.text();
  ok(h.includes("Set up your Plate Log") && h.includes('"setup"'), "setup page before setup");
  r = await fetch(ORIGIN + "/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "nope", tz: "America/New_York" }) });
  ok(r.status === 400 && /sk-ant-/.test((await r.json()).error), "a malformed key is refused");
  r = await fetch(ORIGIN + "/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-ant-wrong-" + "y".repeat(30), tz: "America/New_York" }) });
  ok(r.status === 400 && /didn't accept/.test((await r.json()).error), "a key Anthropic rejects is refused");
  r = await fetch(ORIGIN + "/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: GOOD_KEY, tz: "America/New_York" }) });
  const { link } = await r.json();
  ok(r.status === 200 && /\/app\/[A-Za-z0-9_-]{20,}\/$/.test(link || ""), "setup returns a private link");
  const BASE = link.replace(/^https?:\/\/[^/]+/, ORIGIN);
  r = await fetch(ORIGIN + "/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: GOOD_KEY }) });
  ok(r.status === 409, "setup can't run twice");
  h = await (await fetch(ORIGIN + "/")).text();
  ok(h.includes('"recover"'), "the page offers recovery after setup");
  r = await fetch(ORIGIN + "/api/recover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-ant-wrong-" + "y".repeat(30) }) });
  ok(r.status === 403, "recovery refuses another key");
  r = await fetch(ORIGIN + "/api/recover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: GOOD_KEY }) });
  ok((await r.json()).link === link, "recovery with the same key returns the link");

  console.log("app files");
  ok((await (await fetch(BASE)).text()).includes("<title>Plate Log</title>"), "app page");
  ok((await (await fetch(BASE + "manifest.webmanifest")).json()).start_url.endsWith("/"), "manifest");
  ok((await fetch(BASE + "sw.js")).status === 200, "service worker");
  ok((await fetch(BASE + "plate-log.shortcut")).headers.get("content-disposition")?.includes("Plate Log.shortcut"), "shortcut download");
  ok((await fetch(ORIGIN + "/app/AAAAAAAAAAAAAAAAAAAAAAAA/")).status === 404, "a wrong token gets nothing");
  const s0 = await (await fetch(BASE + "api/settings")).json();
  ok(s0.engine === "api" && s0.settings.tz === "America/New_York" && s0.settings.model === "claude-opus-5-5" && s0.keyHint === "…" + GOOD_KEY.slice(-4), "settings: key, time zone and model from setup");
  ok(!JSON.stringify(s0).includes(GOOD_KEY), "the key is never sent back");

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(Date.now() - 4 * 3600e3));
  const meals = async () => (await (await fetch(BASE + `api/meals?from=2020-01-01&to=2100-01-01`)).json()).meals;

  console.log("describe in words (app)");
  r = await fetch(BASE + "api/describe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "oatmeal with banana, then a chicken burrito at 1", day: today }) });
  ok((await r.json()).meals[0].split === true, "placeholder created");
  const split = await until(async () => { const m = await meals(); return m.filter(x => x.fromSplit).length === 2 && !m.some(x => x.split) ? m : null; }, "split into two meals");
  if (split) {
    const b = split.find(x => /burrito/i.test(x.est.name));
    ok(b && b.refined && b.sources.length === 1 && b.confidence === "high", "estimate carries sources and confidence");
    const hhmm = new Date(b.ts).toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
    ok(hhmm === "13:00" || b.ts <= Date.now(), "split meal placed at 1 pm New York time (or capped at now): " + hhmm);
  }
  ok(calls.some(c => c.kind === "split" && c.tz === "America/New_York" && c.tools[0] === "web_search_20260318" && c.model === "claude-opus-5-5"), "Claude called with web search, the owner's time zone and Opus");
  ok((await (await fetch(BASE + "api/foods")).json()).foods.length === 1, "reference library saved");

  console.log("photo from the app");
  const fd = new FormData();
  for (const k of ["full", "mid", "thumb"]) fd.append(k, new Blob([jpeg()], { type: "image/jpeg" }), k + ".jpg");
  fd.append("ts", String(Date.now()));
  r = await fetch(BASE + "api/meals", { method: "POST", body: fd });
  const pid = (await r.json()).meal.id;
  await until(async () => (await meals()).find(x => x.id === pid && x.status === "done"), "photo estimated");
  ok(calls.some(c => c.hasImage), "the photo was sent to Claude");
  ok((await fetch(BASE + `photo/thumb/${pid}.jpg`)).status === 200, "thumbnail served");

  console.log("phone shortcut");
  r = await fetch(BASE.replace(/\/$/, "") + "/api/snap", { method: "POST", body: jpeg() });
  ok(r.status === 200 && /Logged at/.test(await r.text()), "photo from the shortcut (link pasted without trailing slash)");
  r = await fetch(BASE + "/api/describe", { method: "POST", headers: { "content-type": "text/plain" }, body: "a banana" });
  ok(r.status === 200 && /Got it/.test(await r.text()), "words from the shortcut (link pasted with trailing slash)");
  const heic = new Uint8Array(4000); heic.set([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypheic")]);
  r = await fetch(BASE + "api/snap", { method: "POST", body: heic });
  ok(r.status === 415 && /shortcut/.test(await r.text()), "a HEIC photo without Images gets a clear message");
  await until(async () => { const m = await meals(); return m.every(x => x.status === "done") ? m : null; }, "everything estimated");

  console.log("reports");
  r = await fetch(BASE + "api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "day", date: today }) });
  ok((await r.json()).report.pending, "day report requested");
  const rep = await until(async () => (await (await fetch(BASE + `api/reports?from=${today}&to=${today}`)).json()).reports.find(x => x.kind === "day" && x.headline), "day report written");
  ok(rep && rep.score === 7, "day report saved");
  r = await fetch(BASE + "api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "week", date: today }) });
  await until(async () => (await (await fetch(BASE + `api/reports?from=2020-01-01&to=2100-01-01`)).json()).reports.find(x => x.kind === "week" && x.headline), "week report written");

  console.log("settings, export, cron");
  r = await fetch(BASE + "api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ goals: "More protein", context: "Vegetarian", cutoff: "21:00", tz: "Europe/London", model: "claude-sonnet-5-5" }) });
  const s1 = (await r.json()).settings;
  ok(s1.goals === "More protein" && s1.tz === "Europe/London" && s1.model === "claude-sonnet-5-5" && s1.cutoff === "21:00", "settings saved");
  r = await fetch(BASE + "api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ tz: "Mars/Olympus", model: "gpt-9" }) });
  const s2 = (await r.json()).settings;
  ok(s2.tz === "Europe/London" && s2.model === "claude-sonnet-5-5" && s2.goals === "More protein", "bad time zone and model ignored, other settings kept");
  calls.length = 0;
  r = await fetch(BASE + "api/describe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "an apple" }) });
  await until(async () => calls.find(c => c.model === "claude-sonnet-5-5" && c.tz === "Europe/London" && /Vegetarian/.test(c.prompt)), "next estimate uses Sonnet, London time and the new context");
  r = await fetch(BASE + "api/key", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-ant-wrong-" + "y".repeat(30) }) });
  ok(r.status === 400, "replacing the key with a bad one is refused");
  r = await fetch(BASE + "api/export?download=1");
  const ex = await r.json();
  ok(r.headers.get("content-disposition")?.startsWith("attachment") && ex.meals.length >= 4 && ex.reports.length >= 2 && !JSON.stringify(ex).includes(GOOD_KEY), "export has meals and reports and no key");
  r = await fetch(ORIGIN + "/cdn-cgi/local/scheduled?cron=" + encodeURIComponent("*/10 * * * *"));
  ok(r.status === 200, "cron runs");
} catch (e) {
  ok(false, "crashed: " + (e && e.stack || e));
} finally {
  if (failures) console.log("\n--- wrangler log ---\n" + log.slice(-4000));
  stop();
  console.log(failures ? `\n${failures} failed` : "\nall passed");
  process.exitCode = failures ? 1 : 0;
}
