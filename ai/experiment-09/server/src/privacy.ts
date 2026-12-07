import type { DB } from "./db";

// Privacy: take less, keep it for less time, let people delete it, and say clearly what happens.
export const retentionDays = () => Number(process.env.RETENTION_DAYS || 30);

// "Delete my data": everything the server knows about this user goes, in one go.
export async function deleteUser(db: DB, userId: string) {
  const counts: Record<string, number> = {};
  for (const table of ["messages", "conversations", "usage_log", "ai_calls", "feedback"]) {
    const r = await db.q(`DELETE FROM ${table} WHERE user_id=$1 RETURNING 1`, [userId]);
    counts[table] = r.length;
  }
  return counts;
}

// Retention: old chats and logs are removed by themselves.
export async function purgeOld(db: DB) {
  const days = String(retentionDays());
  const gone: Record<string, number> = {};
  gone.messages = (await db.q(`DELETE FROM messages WHERE created_at < now() - ($1 || ' days')::interval RETURNING 1`, [days])).length;
  gone.conversations = (await db.q(`DELETE FROM conversations c WHERE created_at < now() - ($1 || ' days')::interval AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=c.id) RETURNING 1`, [days])).length;
  gone.ai_calls = (await db.q(`DELETE FROM ai_calls WHERE at < now() - ($1 || ' days')::interval RETURNING 1`, [days])).length;
  gone.answer_cache = (await db.q(`DELETE FROM answer_cache WHERE created_at < now() - interval '2 days' RETURNING 1`)).length;
  return gone;
}
