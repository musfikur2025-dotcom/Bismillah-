"use client";
import { useEffect, useRef, useState } from "react";

type Msg = { role: "user" | "assistant"; text: string; tools?: string[] };
type Status = "idle" | "listening" | "thinking" | "tool" | "speaking";
type Call = { name: string; args: any };

const COLOR: Record<Status, string> = { idle: "#22d3ee", listening: "#4ade80", thinking: "#a78bfa", tool: "#fbbf24", speaking: "#38bdf8" };
const LABEL: Record<Status, string> = {
  idle: "Ready · প্রস্তুত", listening: "Listening · শুনছি…", thinking: "Thinking · ভাবছি…",
  tool: "Executing tool · কাজ করছি…", speaking: "Speaking · বলছি…",
};
const SPEED: Record<Status, string> = { idle: "4s", listening: "1s", thinking: "1.4s", tool: "0.7s", speaking: "1.1s" };

const hdr = () => ({ "Content-Type": "application/json", "x-passcode": localStorage.getItem("pc") || "" });
async function api(url: string, init?: RequestInit) {
  let r = await fetch(url, { ...init, headers: hdr() });
  if (r.status === 401) {
    const p = prompt("Passcode · পাসকোড:");
    if (p) { localStorage.setItem("pc", p); r = await fetch(url, { ...init, headers: hdr() }); }
  }
  return r;
}

export default function Home() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [toolName, setToolName] = useState("");
  const [pending, setPending] = useState<{ state: any; calls: Call[] } | null>(null);
  const [lang, setLang] = useState("bn-BD");
  const [voice, setVoice] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<any>(null);
  const statusRef = useRef<Status>("idle");
  const hf = useRef(false), voiceRef = useRef(true), langRef = useRef("bn-BD");
  const sendRef = useRef<(t: string) => void>(() => {});
  const toolsRef = useRef<string[]>([]);
  hf.current = handsFree; voiceRef.current = voice; langRef.current = lang; statusRef.current = status;
  const tz = typeof window !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    api("/api/chat").then((r) => (r.ok ? r.json() : [])).then(setMsgs).catch(() => {});
    if ("speechSynthesis" in window) speechSynthesis.getVoices();
    const t = setInterval(async () => {
      try {
        const r = await fetch("/api/due", { headers: hdr() });
        if (!r.ok) return;
        for (const x of await r.json()) {
          const txt = `Reminder · রিমাইন্ডার: ${x.title}`;
          setMsgs((m) => [...m, { role: "assistant", text: "⏰ " + txt }]);
          try { (await navigator.serviceWorker.ready).showNotification("⏰ Bismillah", { body: x.title, icon: "/icon-192.png" }); } catch {}
          speak(x.title, false);
        }
      } catch {}
    }, 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), [msgs, pending, status]);

  function speak(text: string, resumeListen = true) {
    if (!voiceRef.current || !("speechSynthesis" in window)) { setStatus("idle"); return; }
    speechSynthesis.cancel();
    const clean = text.replace(/[*_`#>]/g, "");
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = /[\u0980-\u09FF]/.test(clean) ? "bn-BD" : "en-US";
    const v = speechSynthesis.getVoices().find((x) => x.lang.replace("_", "-").toLowerCase().startsWith(u.lang.slice(0, 2)));
    if (v) u.voice = v;
    u.onstart = () => setStatus("speaking");
    u.onend = u.onerror = () => { setStatus("idle"); if (resumeListen && hf.current) setTimeout(listen, 400); };
    speechSynthesis.speak(u);
  }

  function listen() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { alert("Speech recognition is not supported in this browser. Use Chrome (Android/desktop) or Safari (iOS 14.5+)."); return; }
    speechSynthesis.cancel();
    const r = new SR();
    r.lang = langRef.current; r.interimResults = true; r.continuous = false;
    r.onstart = () => setStatus("listening");
    r.onresult = (e: any) => {
      const t = Array.from(e.results).map((x: any) => x[0].transcript).join("");
      setInput(t);
      if (e.results[e.results.length - 1].isFinal) sendRef.current(t);
    };
    r.onerror = () => { setStatus("idle"); setHandsFree(false); };
    r.onend = () => { if (statusRef.current === "listening") setStatus("idle"); };
    recRef.current = r;
    r.start();
  }
  const toggleMic = () => {
    askNotif();
    if (status === "listening") { recRef.current?.stop(); setHandsFree(false); setStatus("idle"); } else listen();
  };
  const askNotif = () => { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); };

  function onEvt(e: any) {
    if (e.t === "status") {
      if (e.v === "tool") { setStatus("tool"); setToolName(e.name); toolsRef.current.push(e.name); } else setStatus("thinking");
    } else if (e.t === "final") {
      setMsgs((m) => [...m, { role: "assistant", text: e.text, tools: [...new Set(toolsRef.current)] }]);
      toolsRef.current = [];
      speak(e.text);
    } else if (e.t === "confirm") {
      setPending({ state: e.state, calls: e.calls }); setStatus("idle");
    } else if (e.t === "error") {
      setMsgs((m) => [...m, { role: "assistant", text: "⚠️ " + e.message }]); setStatus("idle");
    }
  }
  async function run(body: any) {
    setStatus("thinking");
    try {
      const r = await api("/api/chat", { method: "POST", body: JSON.stringify({ ...body, tz }) });
      if (!r.ok || !r.body) throw new Error("Server error " + r.status);
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (l) onEvt(JSON.parse(l));
        }
      }
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", text: "⚠️ " + e.message }]); setStatus("idle");
    }
  }
  function send(t: string) {
    t = t.trim();
    if (!t || pending) return;
    askNotif(); setInput("");
    setMsgs((m) => [...m, { role: "user", text: t }]);
    run({ message: t });
  }
  sendRef.current = send;
  function decide(approve: boolean) {
    if (!pending) return;
    const p = pending; setPending(null);
    run({ resume: { state: p.state, approve } });
  }

  const c = COLOR[status];
  const busy = status === "thinking" || status === "tool";
  return (
    <main className="mx-auto flex h-[100dvh] max-w-2xl flex-col px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-[max(env(safe-area-inset-top),12px)]">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-wide">বিসমিল্লাহ এজেন্ট</h1>
        <div className="flex gap-2 text-sm">
          <button onClick={() => setLang(lang === "bn-BD" ? "en-US" : "bn-BD")} className="rounded-full border border-white/15 px-3 py-1" aria-label="Voice language">
            {lang === "bn-BD" ? "বাংলা" : "English"}
          </button>
          <button onClick={() => { setVoice(!voice); speechSynthesis.cancel(); }} className="rounded-full border border-white/15 px-3 py-1" aria-label="Toggle voice replies">
            {voice ? "🔊" : "🔇"}
          </button>
          <button onClick={() => { setHandsFree(!handsFree); if (!handsFree) listen(); }}
            className={"rounded-full border px-3 py-1 " + (handsFree ? "border-green-400 text-green-300" : "border-white/15")} aria-label="Hands-free mode">
            🎧
          </button>
          <a href={`/api/google/auth?key=${typeof window !== "undefined" ? localStorage.getItem("pc") || "" : ""}`} className="rounded-full border border-white/15 px-3 py-1" aria-label="Connect Google">G</a>
        </div>
      </header>

      <section className="my-3 flex flex-col items-center gap-2">
        <div className="relative flex h-28 w-28 items-center justify-center" style={{ ["--d" as any]: SPEED[status] }}>
          <div className="ring absolute inset-0 rounded-full border-2 border-dashed" style={{ borderColor: c + (busy ? "cc" : "44") }} />
          <div className="orb h-16 w-16 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, #fff8, ${c})`, boxShadow: `0 0 40px 10px ${c}88` }} />
        </div>
        <p className="text-sm" style={{ color: c }}>{LABEL[status]}{status === "tool" && toolName ? ` · ${toolName}` : ""}</p>
      </section>

      <div className="flex-1 space-y-3 overflow-y-auto pb-2">
        {msgs.length === 0 && (
          <p className="pt-6 text-center text-sm text-white/50">
            মাইক চাপুন বা লিখুন · Tap the mic or type.<br />“আজকের আবহাওয়া কেমন?” · “Add a task: call mom at 6 PM”
          </p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={"flex " + (m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={"max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-[15px] leading-relaxed " + (m.role === "user" ? "bg-cyan-500/20" : "bg-white/[0.06]")}>
              {m.text}
              {!!m.tools?.length && <div className="mt-1 text-xs text-white/40">🛠 {m.tools.join(", ")}</div>}
            </div>
          </div>
        ))}
        {pending && (
          <div className="rounded-2xl border border-amber-400/60 bg-amber-400/10 p-4">
            <p className="mb-2 font-medium text-amber-300">Confirm action · অনুমতি দিন</p>
            {pending.calls.map((cl, i) => (
              <div key={i} className="mb-2 rounded-lg bg-black/40 p-2 text-sm">
                <b>{cl.name}</b>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-xs text-white/70">{JSON.stringify(cl.args, null, 2)}</pre>
              </div>
            ))}
            <div className="flex gap-3">
              <button onClick={() => decide(true)} className="flex-1 rounded-xl bg-green-500 py-2 font-semibold text-black">Approve · অনুমোদন</button>
              <button onClick={() => decide(false)} className="flex-1 rounded-xl bg-red-500/80 py-2 font-semibold">Deny · বাতিল</button>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-center gap-2 pt-2">
        <button type="button" onClick={toggleMic} aria-label="Microphone"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl text-black"
          style={{ background: status === "listening" ? COLOR.listening : COLOR.idle }}>🎤</button>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="বলুন বা লিখুন… · Ask anything"
          className="h-12 min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-4 text-[16px] outline-none focus:border-cyan-400" />
        <button type="submit" disabled={busy || !!pending} className="h-12 shrink-0 rounded-full bg-cyan-500 px-5 font-semibold text-black disabled:opacity-40">Send</button>
      </form>
    </main>
  );
        }
