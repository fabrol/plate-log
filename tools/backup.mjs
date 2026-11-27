// Copies your Plate Log photos to a folder on your computer (one folder per month) and keeps meals.json there with what each photo was.
// Safe to run every night (cron, launchd, Task Scheduler): it only fetches what changed and never deletes anything.
//   node tools/backup.mjs "<your Plate Log link>" [folder, default ~/Pictures/Plate Log]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const link = process.argv[2];
if (!link || !/^https:\/\/.+\/app\/[A-Za-z0-9_-]{16,64}\/?$/.test(link)) { console.error('Usage: node tools/backup.mjs "https://plate-log.you.workers.dev/app/…/" [folder]'); process.exit(1); }
const BASE = link.replace(/\/?$/, "/");
const DEST = process.argv[3] || path.join(os.homedir(), "Pictures", "Plate Log");
const CAT = path.join(DEST, "meals.json");
fs.mkdirSync(DEST, { recursive: true });
let cat = {};
try { cat = JSON.parse(fs.readFileSync(CAT, "utf8")); } catch {}
const meals = cat.meals || {};
let since = cat.since || 0, copied = 0, updated = 0;
const pad = n => String(n).padStart(2, "0");
for (;;) {
  const r = await fetch(BASE + "api/export?since=" + since);
  if (!r.ok) throw new Error("export failed: HTTP " + r.status);
  const { meals: batch } = await r.json();
  for (const m of batch) {
    const e = meals[m.id] || {};
    if (m.kind === "text") { e.file = null; }
    else if (!e.file || !fs.existsSync(path.join(DEST, e.file))) {
      const d = new Date(m.ts);
      const folder = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      fs.mkdirSync(path.join(DEST, folder), { recursive: true });
      let name = `${m.day} ${pad(d.getHours())}.${pad(d.getMinutes())}`, file = `${folder}/${name}.jpg`, i = 2;
      while (fs.existsSync(path.join(DEST, file))) file = `${folder}/${name} (${i++}).jpg`;
      const p = await fetch(BASE + `photo/full/${m.id}.jpg`);
      if (!p.ok) { console.log("skip", m.id, "photo HTTP", p.status); continue; }
      fs.writeFileSync(path.join(DEST, file), Buffer.from(await p.arrayBuffer()));
      fs.utimesSync(path.join(DEST, file), d, d);
      e.file = file; copied++;
    } else updated++;
    meals[m.id] = { file: e.file, day: m.day, ts: m.ts, note: m.note || "", said: m.said || null, est: m.est || null };
    since = Math.max(since, m.updated);
  }
  if (batch.length < 1000) break;
}
const tmp = CAT + ".tmp";
fs.writeFileSync(tmp, JSON.stringify({ since, meals }, null, 1));
fs.renameSync(tmp, CAT);
console.log(new Date().toISOString(), `copied ${copied} new photos, refreshed ${updated}, ${Object.keys(meals).length} in the catalog`);
