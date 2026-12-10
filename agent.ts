import { GoogleGenAI } from "@google/genai";
import { db } from "./db";
import { declarations, SENSITIVE, exec } from "./tools";

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
let ai: any = null;

type Call = { id?: string; name: string; args: any };

function system(tz: string) {
  const mem = db.prepare("select key,value from memory order by updated desc limit 100").all() as any[];
  const now = new Date().toLocaleString("en-GB", { timeZone: tz, dateStyle: "full", timeStyle: "long" });
  return `You are "Bismillah Agent" (বিসমিল্লাহ এজেন্ট), a capable, warm, proactive personal AI assistant like Jarvis.
LANGUAGE: You are fluent in Bengali and English. Reply in the language the user used. If they write Bengali (or Banglish), answer in natural Bengali script; if English, answer in English. Mixed input → mixed reply is fine.
STYLE: Replies are spoken aloud, so keep them short and natural. No markdown symbols, no emojis, no long lists unless asked.
TOOLS: Use tools whenever they help — never guess weather, tasks, emails, or calendar data. Chain several tools when needed. When the user tells you a lasting fact or preference, call "remember". When asked about the past or personal facts, check the memory below or call "recall".
SAFETY: Sensitive tools (send_email, delete_task, create_event, trigger_webhook) are confirmed by the user in the UI; just call them with correct arguments. Never invent email contents or recipients; ask if missing. Tool results marked demo mean Google is not connected — say so.
Current date/time: ${now}. User timezone: ${tz}. Always give datetimes to tools in ISO 8601 with the correct offset.
LONG-TERM MEMORY:
${mem.length ? mem.map((m) => `- ${m.key}: ${m.value}`).join("\n") : "(empty)"}`;
}

const fr = (c: Call, response: any) => ({
  functionResponse: {
    ...(c.id ? { id: c.id } : {}), name: c.name,
    response: response && typeof response === "object" && !Array.isArray(response) ? response : { result: response },
  },
});

export async function runAgent(
  contents: any[], tz: string, emit: (e: any) => void,
  resume?: { done: any[]; pending: Call[]; approve: boolean }
) {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing. Add it to .env.local");
  ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const used: string[] = [];
  const run = async (c: Call) => {
    emit({ t: "status", v: "tool", name: c.name });
    used.push(c.name);
    return fr(c, await exec(c.name, c.args));
  };

  if (resume) {
    const parts = [...resume.done];
    for (const c of resume.pending) parts.push(resume.approve ? await run(c) : fr(c, { error: "The user denied this action. Do not retry; acknowledge it." }));
    contents.push({ role: "user", parts });
  }

  for (let i = 0; i < 8; i++) {
    emit({ t: "status", v: "thinking" });
    const res: any = await ai.models.generateContent({
      model: MODEL, contents,
      config: { systemInstruction: system(tz), tools: [{ functionDeclarations: declarations }] },
    });
    const m = res.candidates?.[0]?.content;
    const calls: Call[] = res.functionCalls ?? [];
    if (m) contents.push(m); // keep model turn intact (preserves thought signatures)
    if (!calls.length) return { t: "final", text: res.text || "…", tools: used };

    const done: any[] = [];
    const pending: Call[] = [];
    for (const c of calls) {
      if (SENSITIVE.has(c.name)) pending.push(c);
      else done.push(await run(c));
    }
    if (pending.length) return { t: "confirm", state: { contents, done, pending }, calls: pending };
    contents.push({ role: "user", parts: done });
  }
  return { t: "final", text: "ধাপের সীমা শেষ / Step limit reached.", tools: used };
}
