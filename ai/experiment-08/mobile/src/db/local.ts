import * as SQLite from "expo-sqlite";
import type { Conversation, Msg } from "@/types";

// The phone's own diary (SQLite). Every message is written here FIRST; the network comes later.
// Messages waiting for the internet stay here too, so closing the app never loses them (the queue).
const db = SQLite.openDatabaseSync("assistant-v2.db");
db.execSync(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, updatedAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, conversationId TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
  status TEXT NOT NULL, error TEXT, meta TEXT NOT NULL, createdAt INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS by_chat ON messages (conversationId, createdAt);`);

const read = (r: any): Msg => ({ ...r, meta: JSON.parse(r.meta) });

export const local = {
  conversations: () => db.getAllSync<Conversation>("SELECT * FROM conversations ORDER BY updatedAt DESC"),
  saveConversation: (c: Conversation) => { db.runSync("INSERT INTO conversations (id,title,updatedAt) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, updatedAt=excluded.updatedAt", c.id, c.title, c.updatedAt); },
  removeConversation: (id: string) => { db.runSync("DELETE FROM messages WHERE conversationId=?", id); db.runSync("DELETE FROM conversations WHERE id=?", id); },
  messages: (id: string) => db.getAllSync<any>("SELECT * FROM messages WHERE conversationId=? ORDER BY createdAt, rowid", id).map(read),
  save: (m: Msg) => { db.runSync(
    `INSERT INTO messages (id,conversationId,role,text,status,error,meta,createdAt) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET text=excluded.text, status=excluded.status, error=excluded.error, meta=excluded.meta`,
    m.id, m.conversationId, m.role, m.text, m.status, m.error ?? null, JSON.stringify(m.meta), m.createdAt); },
  remove: (id: string) => { db.runSync("DELETE FROM messages WHERE id=?", id); },
  // the queue: user messages not answered yet, oldest first
  waiting: () => db.getAllSync<any>("SELECT * FROM messages WHERE role='user' AND status IN ('queued','sending') ORDER BY createdAt, rowid").map(read),
  // the app was closed in the middle of an answer: drop the half answer and send the message again.
  // The server knows its client id, so it is never answered or paid twice.
  recover: () => { db.runSync("DELETE FROM messages WHERE role='assistant' AND status='streaming'"); db.runSync("UPDATE messages SET status='queued' WHERE role='user' AND status='sending'"); },
};
