import { Type } from "@google/genai";
import { db } from "./db";
import * as G from "./google";

const S = (description: string) => ({ type: Type.STRING, description });
const N = (description: string) => ({ type: Type.NUMBER, description });
const decl = (name: string, description: string, properties: any = {}, required: string[] = []) => ({
  name, description, parameters: { type: Type.OBJECT, properties, required },
});

/** Actions that need the user's tap on a confirmation card first */
export const SENSITIVE = new Set(["send_email", "delete_task", "create_event", "trigger_webhook"]);

export const declarations: any[] = [
  decl("add_task", "Create a task or a timed reminder.", {
    title: S("What to do"), due_at: S("ISO 8601 datetime WITH timezone offset, e.g. 2026-12-11T09:00:00+06:00. Optional."),
    kind: S("'task' or 'reminder'"),
  }, ["title"]),
  decl("list_tasks", "List tasks/reminders.", { status: S("'pending' (default), 'done' or 'all'") }),
  decl("complete_task", "Mark a task done.", { id: N("Task id") }, ["id"]),
  decl("delete_task", "Permanently delete a task. (Needs user confirmation)", { id: N("Task id") }, ["id"]),
  decl("remember", "Save a long-term fact or preference about the user.", { key: S("Short unique label, e.g. 'sunday_meeting'"), value: S("The fact") }, ["key", "value"]),
  decl("recall", "Search saved long-term memories. Empty query returns all.", { query: S("Search text") }),
  decl("get_weather", "Live weather + 3-day forecast (Open-Meteo).", { location: S("City name. Defaults to the user's city.") }),
  decl("web_search", "Search the web for real-time info.", { query: S("Search query") }, ["query"]),
  decl("fetch_url", "Download a web page and return its readable text.", { url: S("Full http(s) URL") }, ["url"]),
  decl("read_unread_emails", "Read the user's unread Gmail messages.", { max: N("Max emails (default 5)") }),
  decl("draft_email", "Save an email draft in Gmail (does not send).", { to: S("Recipient"), subject: S("Subject"), body: S("Body") }, ["to", "subject", "body"]),
  decl("send_email", "Send an email via Gmail. (Needs user confirmation)", { to: S("Recipient"), subject: S("Subject"), body: S("Body") }, ["to", "subject", "body"]),
  decl("list_events", "List upcoming Google Calendar events.", { days: N("Days ahead (default 7)") }),
  decl("create_event", "Create a Google Calendar event. (Needs user confirmation)", {
    title: S("Title"), start: S("ISO 8601 start with offset"), end: S("ISO 8601 end with offset"), description: S("Optional notes"),
  }, ["title", "start", "end"]),
  decl("trigger_webhook", "Call the user's n8n/Make/Zapier webhook to control other apps (WhatsApp, Notion, smart home...). (Needs user confirmation)", {
    event: S("Action name, e.g. 'send_whatsapp', 'add_notion_page', 'lights_off'"), payload_json: S("JSON string with the data to send"),
  }, ["event"]),
];

const strip = (h: string) =>
  h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ").trim();

const handlers: Record<string, (a: any) => any> = {
  add_task: ({ title, due_at, kind }) => {
    let due: string | null = null;
    if (due_at) {
      const t = Date.parse(due_at);
      if (isNaN(t)) return { error: "Invalid due_at. Use ISO 8601 with timezone offset." };
      due = new Date(t).toISOString();
    }
    const r = db.prepare("insert into tasks(title,kind,due_at) values(?,?,?)").run(title, kind === "reminder" ? "reminder" : "task", due);
    return { ok: true, id: Number(r.lastInsertRowid), title, due_at: due };
  },
  list_tasks: ({ status }) => {
    const s = status || "pending";
    return s === "all"
      ? db.prepare("select id,title,kind,due_at,status from tasks order by id desc limit 50").all()
      : db.prepare("select id,title,kind,due_at,status from tasks where status=? order by coalesce(due_at,'9999') limit 50").all(s);
  },
  complete_task: ({ id }) => ({ ok: db.prepare("update tasks set status='done' where id=?").run(id).changes > 0 }),
  delete_task: ({ id }) => ({ ok: db.prepare("delete from tasks where id=?").run(id).changes > 0 }),
  remember: ({ key, value }) => {
    db.prepare("insert into memory(key,value) values(?,?) on conflict(key) do update set value=excluded.value, updated=current_timestamp").run(key, value);
    return { ok: true, saved: { key, value } };
  },
  recall: ({ query }) =>
    query
      ? db.prepare("select key,value from memory where key like ? or value like ?").all(`%${query}%`, `%${query}%`)
      : db.prepare("select key,value from memory order by updated desc limit 100").all(),
  get_weather: async ({ location }) => {
    const city = location || process.env.DEFAULT_CITY || "Dhaka";
    const geo: any = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`)).json();
    const p = geo.results?.[0];
    if (!p) return { error: `Location not found: ${city}` };
    const w: any = await (await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`
    )).json();
    return { place: `${p.name}, ${p.country}`, current: w.current, daily: w.daily, note: "weather_code follows WMO codes (0 clear, 1-3 cloudy, 45-48 fog, 51-67 rain, 71-77 snow, 80-82 showers, 95-99 thunderstorm)" };
  },
  web_search: async ({ query }) => {
    const res: any[] = [];
    try {
      const html = await (await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), { headers: { "User-Agent": "Mozilla/5.0" } })).text();
      const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
      let m;
      while ((m = re.exec(html)) && res.length < 6) {
        const u = decodeURIComponent(m[1].match(/uddg=([^&]+)/)?.[1] ?? m[1]);
        res.push({ title: strip(m[2]), url: u, snippet: strip(m[3]) });
      }
    } catch {}
    if (!res.length) {
      const w: any = await (await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=5`)).json();
      for (const r of w.query?.search ?? []) res.push({ title: r.title, url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(r.title.replace(/ /g, "_")), snippet: strip(r.snippet) });
    }
    return { results: res };
  },
  fetch_url: async ({ url }) => {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/.test(u.hostname))
      return { error: "URL not allowed" };
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) });
    return { status: r.status, text: strip(await r.text()).slice(0, 6000) };
  },
  read_unread_emails: ({ max }) => G.unreadEmails(max || 5),
  draft_email: ({ to, subject, body }) => G.draftEmail(to, subject, body),
  send_email: ({ to, subject, body }) => G.sendEmail(to, subject, body),
  list_events: ({ days }) => G.listEvents(days || 7),
  create_event: ({ title, start, end, description }) => G.createEvent(title, start, end, description),
  trigger_webhook: async ({ event, payload_json }) => {
    const url = process.env.WEBHOOK_URL;
    if (!url) return { error: "WEBHOOK_URL is not set in .env.local" };
    let payload: any = {};
    try { payload = payload_json ? JSON.parse(payload_json) : {}; } catch { payload = { raw: payload_json }; }
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.WEBHOOK_SECRET ? { "x-webhook-secret": process.env.WEBHOOK_SECRET } : {}) },
      body: JSON.stringify({ event, payload, ts: new Date().toISOString(), source: "bismillah-agent" }),
    });
    return { status: r.status, response: (await r.text()).slice(0, 1000) };
  },
};

export async function exec(name: string, args: any) {
  try {
    const h = handlers[name];
    if (!h) return { error: `Unknown tool: ${name}` };
    return await h(args ?? {});
  } catch (e: any) {
    return { error: String(e?.message || e) };
  }
}
