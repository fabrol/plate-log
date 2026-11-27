// A stand-in for the Anthropic API, for the local end-to-end test. Accepts one key, answers /v1/models,
// and answers /v1/messages with canned JSON shaped like Claude's replies (pausing once, like a web search turn).
import http from "node:http";

export const GOOD_KEY = "sk-ant-test-" + "x".repeat(32);
export const calls = [];

const reply = (res, status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
const est = (name, kcal) => ({ is_food: true, name, items: [name.toLowerCase() + ", 1 serving"], kcal, protein_g: 30, carbs_g: 50, fat_g: 20, fiber_g: 6, score: 7, tags: ["home-cooked"], note: "Good protein." });

export function start(port = 8788) {
  const paused = new Set();
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", c => (body += c));
    req.on("end", () => {
      if (req.headers["x-api-key"] !== GOOD_KEY) return reply(res, 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
      if (req.method === "GET" && req.url.startsWith("/v1/models")) return reply(res, 200, { data: [{ id: "claude-opus-5-5" }] });
      if (req.method !== "POST" || req.url !== "/v1/messages") return reply(res, 404, {});
      const b = JSON.parse(body);
      const prompt = b.messages[0].content.map(c => c.text || "").join("");
      const hasImage = b.messages[0].content.some(c => c.type === "image");
      calls.push({ model: b.model, tools: (b.tools || []).map(t => t.type), tz: (b.tools || [])[0]?.user_location?.timezone, hasImage, kind: /end-of-day/.test(prompt) ? "day" : /weekly food report/.test(prompt) ? "week" : /split into separate/.test(prompt) ? "split" : "meal", prompt });
      // First call for each prompt pauses, as a long web search turn does.
      if (b.tools && b.messages.length === 1 && !paused.has(prompt)) { paused.add(prompt); return reply(res, 200, { model: b.model, stop_reason: "pause_turn", content: [{ type: "text", text: "Searching…" }] }); }
      let out;
      if (/end-of-day/.test(prompt)) out = { score: 7, headline: "A steady day with good protein.", good: ["Protein at every meal"], watch: ["Few vegetables"], tomorrow: "Add a salad at lunch." };
      else if (/weekly food report/.test(prompt)) out = { score: 6, headline: "A decent week.", wins: ["Logged most days"], patterns: ["Late dinners"], focus: "Eat dinner before 8." };
      else if (/split into separate/.test(prompt)) out = { split: [
        { date: "", time: "08:30", said: "oatmeal with banana", est: est("Oatmeal with banana", 380), confidence: "medium", basis: "USDA values.", sources: [] },
        { date: "", time: "13:00", said: "chicken burrito", est: est("Chicken burrito", 1050), confidence: "high", basis: "Official nutrition.", sources: [{ title: "Chipotle nutrition", url: "https://www.chipotle.com/nutrition-calculator" }] }
      ], foods: [{ id: "chipotle-chicken-burrito", name: "Chicken burrito", place: "Chipotle", serving: "1 burrito", kcal: 1065, protein_g: 60, carbs_g: 112, fat_g: 40, fiber_g: 15, url: "https://www.chipotle.com/nutrition-calculator" }] };
      else out = { est: est(hasImage ? "Salmon rice bowl" : "Described meal", 720), confidence: "medium", basis: "Built from USDA values.", sources: [], foods: [] };
      reply(res, 200, { model: b.model, stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 50 }, content: [{ type: "text", text: "```json\n" + JSON.stringify(out) + "\n```", citations: [{ url: "https://fdc.nal.usda.gov/", title: "USDA FoodData Central" }] }] });
    });
  });
  return new Promise(r => server.listen(port, "127.0.0.1", () => r(server)));
}
