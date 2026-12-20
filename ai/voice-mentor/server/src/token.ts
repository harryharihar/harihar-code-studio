import { randomUUID } from "node:crypto";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { AGENT_NAME, config } from "./config.ts";

/** A pass that lets one phone into one new room, and asks our agent to join it. */
export async function createCall() {
  const room = `call-${randomUUID()}`;
  const token = new AccessToken(config.livekitKey, config.livekitSecret, {
    identity: `phone-${randomUUID().slice(0, 8)}`,
    ttl: "10m",
  });
  token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  token.roomConfig = new RoomConfiguration({
    maxParticipants: 2,
    emptyTimeout: 30,
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
  });
  return { room, token: await token.toJwt() };
}

/** "localhost" on the phone means the phone itself, so send back the address it used to reach us. */
export function urlForPhone(livekitUrl: string, hostname: string) {
  const url = new URL(livekitUrl);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") url.hostname = hostname;
  return url.toString().replace(/\/$/, "");
}
