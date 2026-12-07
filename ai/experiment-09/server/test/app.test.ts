import request from "supertest";
import { createApp } from "../src/app";
import { chat } from "../src/chat";
import { openDB, type DB } from "../src/db";
import { fakeProviders } from "../src/fake";
import { resetLimits } from "../src/guard";
import { splitTokens } from "../src/usage";

let db: DB, app: any, token: string, device: string;
const providers = fakeProviders(0);
let n = 0; const id = () => `test-id-${Date.now()}-${n++}`;

beforeAll(async () => {
  process.env.NODE_ENV = "test"; process.env.PRICE_INPUT = "0.1"; process.env.PRICE_OUTPUT = "0.5"; process.env.USD_TO_INR = "90";
  db = await openDB(undefined, null);
  app = createApp(db, providers);
});
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  resetLimits(); process.env.MESSAGES_PER_MINUTE = "10"; process.env.TOKENS_PER_DAY = "200000"; process.env.PASS_MINUTES = "60";
  device = id(); token = (await request(app).post("/auth/device").send({ deviceId: device })).body.token;
});

const post = (p: string, body: object, tk = token) => request(app).post(p).set("Authorization", `Bearer ${tk}`).send(body);
const events = (r: any): any[] => r.text.split("\n\n").filter(Boolean).map((l: string) => JSON.parse(l.replace(/^data: /, "")));
const of = (ev: any[], t: string) => ev.filter((e) => e.t === t);
const say = async (text: string, conversationId = id(), clientId = id()) => events(await post("/chat", { clientId, conversationId, text }));
const usage = async () => (await request(app).get("/usage").set("Authorization", `Bearer ${token}`)).body;

test("no pass, no answer", async () => {
  expect((await request(app).post("/chat").send({})).status).toBe(401);
  expect((await post("/chat", {}, "bad")).status).toBe(401);
});

test("an entry pass runs out, and the same device gets a new one", async () => {
  process.env.PASS_MINUTES = String(1 / 60); // one second
  const short = (await request(app).post("/auth/device").send({ deviceId: device })).body.token;
  await new Promise((r) => setTimeout(r, 2100));
  expect((await post("/chat", { clientId: id(), conversationId: id(), text: "hi" }, short)).status).toBe(401);
});

test("an empty message never reaches the AI", async () => {
  const r = await post("/chat", { clientId: id(), conversationId: id(), text: "   " });
  expect(r.status).toBe(400);
  expect(r.body.error).toBe("Pehle kuch likhiye.");
  expect((await usage()).answers).toBe(0);
});

test("streams many pieces and ends with tokens and cost", async () => {
  const ev = await say("Kal maa ka birthday hai, budget 500 rupaye hai");
  expect(of(ev, "delta").length).toBeGreaterThan(10);
  const d = of(ev, "done")[0];
  expect(of(ev, "delta").map((e) => e.text).join("")).toBe(d.text);
  expect(d.text).toContain("Haath se likhi");
  expect(d.usage.input).toBeGreaterThan(0); expect(d.usage.output).toBeGreaterThan(0);
  expect(d.usage.usd).toBeCloseTo((d.usage.input * 0.1 + d.usage.output * 0.5) / 1e6, 9);
  expect(d.usage.inr).toBeCloseTo(d.usage.usd * 90, 9);
});

test("the AI forgets; the app sends the earlier messages", async () => {
  const c = id();
  await say("Kal maa ka birthday hai", c);
  const ev = await say("Unko meetha pasand nahi, cake ki jagah kya laoon?", c);
  expect(of(ev, "context")[0].messages).toBe(2);
  expect(of(ev, "done")[0].text).toContain("namkeen");
  // the same question in a new chat has no earlier messages, so the AI cannot know who "unko" is
  expect(of(await say("Unko meetha pasand nahi, cake ki jagah kya laoon?"), "done")[0].text).toContain("kiske liye");
});

test("a long chat is squeezed into a summary", async () => {
  const c = id();
  for (let i = 0; i < 6; i++) await say(`phool ${i}`, c);
  const ev = await say("phool aur", c);
  expect(of(ev, "context")[0]).toMatchObject({ summary: true });
  expect(of(ev, "context")[0].messages).toBeLessThan(12); // 13 messages in the chat, at most 10 go to the AI
});

test("idempotency: the same message sent twice is answered and paid once", async () => {
  const c = id(), cid = id();
  const first = await say("Maa ke liye gift idea do", c, cid);
  const again = await say("Maa ke liye gift idea do", c, cid);
  expect(of(again, "done")[0]).toMatchObject({ text: of(first, "done")[0].text, replayed: true });
  expect((await usage()).answers).toBe(1);
  const [{ n: count }] = await db.q("SELECT count(*)::int n FROM messages WHERE conversation_id=$1 AND role='user'", [c]);
  expect(count).toBe(1);
});

test("connection breaks mid-answer: the answer finishes on the server and the phone gets it all", async () => {
  const slow = fakeProviders(15), c = id(), cid = id(), got: any[] = [];
  const gone = new AbortController();
  const first = chat({ db, providers: slow, userId: device, conversationId: c, clientId: cid, text: "maa ke liye 4 line ki kavita", gone: gone.signal, emit: (e) => got.push(e) });
  await new Promise((r) => setTimeout(r, 250));
  gone.abort(); // network gone
  await first;
  const half = got.filter((e) => e.t === "delta").map((e) => e.text).join("");
  expect(half.length).toBeGreaterThan(0);
  const back: any[] = [];
  await chat({ db, providers: slow, userId: device, conversationId: c, clientId: cid, text: "maa ke liye 4 line ki kavita", gone: new AbortController().signal, emit: (e) => back.push(e) });
  const done = back.find((e) => e.t === "done");
  expect(done.text).toContain("Janamdin mubarak ho maa");
  expect(done.text.startsWith(half)).toBe(true);
});

test("Stop tells the server, and the AI stops writing", async () => {
  const slow = fakeProviders(15), c = id(), cid = id(), got: any[] = [];
  const run = chat({ db, providers: slow, userId: device, conversationId: c, clientId: cid, text: "maa ke liye kavita", gone: new AbortController().signal, emit: (e) => got.push(e) });
  await new Promise((r) => setTimeout(r, 250));
  expect((await post("/chat/stop", { clientId: cid })).body.stopped).toBe(true);
  await run;
  const done = got.find((e) => e.t === "done");
  expect(done.stopped).toBe(true);
  expect(done.text.length).toBeGreaterThan(0);
  expect(done.text).not.toContain("Janamdin mubarak");
});

test("cache: the same stand-alone question is answered from the register for 0 tokens", async () => {
  await say("Phool kahan milenge?");
  const ev = await say("phool  kahan milenge");
  expect(of(ev, "done")[0]).toMatchObject({ cached: true, usage: { input: 0, output: 0 } });
  expect((await usage()).saved).toBe(1);
});

test("rate limit: too many messages → slow down; a retry of the same message is free", async () => {
  process.env.MESSAGES_PER_MINUTE = "2";
  const c = id(), cid = id();
  await say("hi", c, cid); await say("hello", c);
  const r = await post("/chat", { clientId: id(), conversationId: c, text: "hey" });
  expect(r.status).toBe(429);
  expect(r.body).toMatchObject({ code: "slow_down" });
  expect(r.body.error).toContain("Thoda ruk jaiye");
  expect((await post("/chat", { clientId: cid, conversationId: c, text: "hi" })).status).toBe(200);
});

test("daily budget: once today's tokens are used, the AI is not called", async () => {
  await say(`phool ${id()}`); // a new question, so it is not a saved answer
  process.env.TOKENS_PER_DAY = "1";
  const r = await post("/chat", { clientId: id(), conversationId: id(), text: "hello" });
  expect(r.body.code).toBe("daily_limit");
  const u = await usage();
  expect(u.today).toBeGreaterThan(0);
  expect(u.spentToday.inr).toBeGreaterThan(0);
});

test("someone else's chat cannot be read or written", async () => {
  const c = id();
  await say("hi", c);
  const other = (await request(app).post("/auth/device").send({ deviceId: id() })).body.token;
  const ev = events(await post("/chat", { clientId: id(), conversationId: c, text: "hi" }, other));
  expect(of(ev, "error")[0].error).toBe("Chat not found.");
});

test("tokens split back into the same text", () => {
  const t = "Kal maa ka birthday hai 🎂";
  const s = splitTokens(t);
  expect(s.pieces.map((p) => p.text).join("")).toBe(t);
  expect(s.total).toBeGreaterThan(3);
});
