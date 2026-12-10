import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const file =
  process.env.DB_PATH || (process.env.VERCEL ? "/tmp/jarvis.db" : path.join(process.cwd(), "data", "jarvis.db"));
fs.mkdirSync(path.dirname(file), { recursive: true });

const g = globalThis as any;
export const db: Database.Database = g.__bismillahDb ?? (g.__bismillahDb = new Database(file));
db.pragma("journal_mode = WAL");
db.exec(`
create table if not exists messages(id integer primary key autoincrement, role text not null, text text not null, ts text default current_timestamp);
create table if not exists tasks(id integer primary key autoincrement, title text not null, kind text default 'task', due_at text, status text default 'pending', notified integer default 0, created text default current_timestamp);
create table if not exists memory(key text primary key, value text not null, updated text default current_timestamp);
create table if not exists kv(key text primary key, value text not null);
`);

export const getKV = (k: string) => (db.prepare("select value from kv where key=?").get(k) as any)?.value as string | undefined;
export const setKV = (k: string, v: string) =>
  db.prepare("insert into kv(key,value) values(?,?) on conflict(key) do update set value=excluded.value").run(k, v);
