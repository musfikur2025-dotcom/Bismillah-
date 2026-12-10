import { google } from "googleapis";
import { getKV, setKV } from "./db";

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const redirect = () => process.env.GOOGLE_REDIRECT_URI || "http://localhost:3000/api/google/callback";
const client = () => new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, redirect());

export const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar",
];
export const authUrl = (state: string) =>
  client().generateAuthUrl({ access_type: "offline", prompt: "consent", scope: SCOPES, state });
export async function saveCode(code: string) {
  const { tokens } = await client().getToken(code);
  const old = getKV("google_tokens");
  setKV("google_tokens", JSON.stringify({ ...(old ? JSON.parse(old) : {}), ...tokens }));
}

function authed() {
  const t = getKV("google_tokens");
  if (!googleConfigured() || !t) return null;
  const c = client();
  c.setCredentials(JSON.parse(t));
  c.on("tokens", (n) => setKV("google_tokens", JSON.stringify({ ...JSON.parse(getKV("google_tokens")!), ...n })));
  return c;
}
const demoNote = "DEMO MODE: Google is not connected. Tell the user to open /api/google/auth to connect Gmail & Calendar.";
const dec = (s = "") => s.replace(/=\?UTF-8\?B\?(.+?)\?=/gi, (_, b) => Buffer.from(b, "base64").toString());
const raw = (to: string, subject: string, body: string) =>
  Buffer.from(
    [
      `To: ${to}`,
      `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(body).toString("base64"),
    ].join("\r\n")
  ).toString("base64url");

export async function unreadEmails(max = 5) {
  const auth = authed();
  if (!auth)
    return {
      demo: true, note: demoNote,
      emails: [
        { from: "Demo Sender <demo@example.com>", subject: "Welcome to Bismillah Agent", snippet: "This is a demo email.", date: new Date().toUTCString() },
      ],
    };
  const gm = google.gmail({ version: "v1", auth });
  const list = await gm.users.messages.list({ userId: "me", q: "is:unread", maxResults: Math.min(max, 10) });
  const emails = [];
  for (const m of list.data.messages ?? []) {
    const d = await gm.users.messages.get({ userId: "me", id: m.id!, format: "metadata", metadataHeaders: ["From", "Subject", "Date"] });
    const h = (n: string) => dec(d.data.payload?.headers?.find((x) => x.name === n)?.value ?? "");
    emails.push({ from: h("From"), subject: h("Subject"), date: h("Date"), snippet: d.data.snippet });
  }
  return { count: emails.length, emails };
}
export async function draftEmail(to: string, subject: string, body: string) {
  const auth = authed();
  if (!auth) return { demo: true, note: demoNote, draft: { to, subject, body } };
  const r = await google.gmail({ version: "v1", auth }).users.drafts.create({ userId: "me", requestBody: { message: { raw: raw(to, subject, body) } } });
  return { ok: true, draftId: r.data.id };
}
export async function sendEmail(to: string, subject: string, body: string) {
  const auth = authed();
  if (!auth) return { demo: true, note: demoNote, wouldSend: { to, subject, body } };
  const r = await google.gmail({ version: "v1", auth }).users.messages.send({ userId: "me", requestBody: { raw: raw(to, subject, body) } });
  return { ok: true, messageId: r.data.id };
}
export async function listEvents(days = 7) {
  const auth = authed();
  if (!auth) {
    const t = new Date(Date.now() + 36e5).toISOString();
    return { demo: true, note: demoNote, events: [{ title: "Demo meeting", start: t }] };
  }
  const r = await google.calendar({ version: "v3", auth }).events.list({
    calendarId: "primary", timeMin: new Date().toISOString(), timeMax: new Date(Date.now() + days * 864e5).toISOString(),
    singleEvents: true, orderBy: "startTime", maxResults: 25,
  });
  return { events: (r.data.items ?? []).map((e) => ({ id: e.id, title: e.summary, start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date, location: e.location })) };
}
export async function createEvent(title: string, start: string, end: string, description?: string) {
  const auth = authed();
  if (!auth) return { demo: true, note: demoNote, wouldCreate: { title, start, end } };
  const r = await google.calendar({ version: "v3", auth }).events.insert({
    calendarId: "primary", requestBody: { summary: title, description, start: { dateTime: start }, end: { dateTime: end } },
  });
  return { ok: true, id: r.data.id, link: r.data.htmlLink };
}
