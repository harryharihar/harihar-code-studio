import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { TokenVerifier } from "livekit-server-sdk";
import { app } from "../src/app.ts";
import { AGENT_NAME, config } from "../src/config.ts";
import { isSensitivity, turnDetection } from "../src/sensitivity.ts";
import { urlForPhone } from "../src/token.ts";

test("POST /token gives a ten minute pass for one room and calls the agent", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const ask = async () => (await fetch(`http://127.0.0.1:${port}/token`, { method: "POST" })).json();
  const [a, b] = await Promise.all([ask(), ask()]);

  assert.notEqual(a.room, b.room);
  assert.ok(!JSON.stringify(a).includes(config.livekitSecret));
  const claims = await new TokenVerifier(config.livekitKey, config.livekitSecret).verify(a.token);
  assert.equal(claims.video?.room, a.room);
  assert.equal(claims.video?.roomJoin, true);
  assert.equal(claims.video?.roomAdmin, undefined);
  assert.equal(claims.roomConfig?.agents?.[0]?.agentName, AGENT_NAME);
  const minutes = (Number(claims.exp) * 1000 - Date.now()) / 60_000;
  assert.ok(minutes > 9 && minutes <= 10.1, `expires in ${minutes} minutes`);
});

test("localhost becomes the laptop's address, a cloud URL stays as it is", () => {
  assert.equal(urlForPhone("ws://localhost:7880", "192.168.1.5"), "ws://192.168.1.5:7880");
  assert.equal(urlForPhone("wss://demo.livekit.cloud", "192.168.1.5"), "wss://demo.livekit.cloud");
});

test("higher sensitivity needs less certainty before it interrupts", () => {
  assert.ok(turnDetection("high").threshold < turnDetection("medium").threshold);
  assert.ok(turnDetection("medium").threshold < turnDetection("low").threshold);
  assert.ok(isSensitivity("low"));
  for (const bad of ["toString", "", undefined]) assert.ok(!isSensitivity(bad));
});
