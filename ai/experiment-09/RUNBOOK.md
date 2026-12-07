# Runbook — HCS Assistant

What to do when an alert fires. Whoever is awake at 2 AM follows the list; nobody has to think from scratch.

## 🚨 Errors above 10% in 5 minutes
1. Open the Control Room → **Live traces**. Click a red `FAILED` trace.
2. Look at the slowest or red stop:
   - `model · primary` red, with `503` or `timeout` → the provider is the problem. Go to **Provider down**.
   - `context` or `cache` slow → our database is the problem. Check the database and `/health`.
3. If one feature is causing it, switch it off with its **kill switch**. Don't take the whole app down.

## 🔀 Provider down (circuit open: primary)
1. Check that the backup is answering: traces show `FALLBACK`, and the phone says *backup model answered*.
2. Do nothing else. The breaker tries the primary again by itself every `BREAKER_COOL_MS`.
3. If the backup also fails, users get the honest message and can tap Retry. Put up a **banner**: "AI thodi der busy hai, aapke sawaal save hain."

## 💸 Spend spike (3x normal)
1. In **Live traces**, look for one user or one feature with many calls, or long agent loops.
2. Switch that feature off (kill switch), or lower **Max tokens**.
3. If an API key may have leaked: rotate it in the provider dashboard, update `.env`, and restart.

## 🐢 Slow (p95 above 10 s)
1. Check the **provider queue**. If many are waiting, raise `MAX_IN_FLIGHT` (within the provider's limit) or add servers.
2. If the primary itself is slow, turn on routing so easy questions go to the small model.

## 📉 A new prompt makes answers worse
1. Switch **Prompt version** back to the last version with a full exam pass. It takes one click and needs no app update.
2. Add the bad questions from 👎 feedback to the **golden set**.

## After every incident: postmortem (no blame)
- What happened, minute by minute (the traces and the alert log have the times)
- Why it happened
- What we change so it doesn't happen again
- Which line of this runbook was missing
