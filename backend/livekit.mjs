import { ROOM_CAPACITY } from "./capacity.mjs";
import {
  AccessToken,
  RoomServiceClient,
  TrackSource,
} from "livekit-server-sdk";
import { Rejection } from "./rooms.mjs";

export function livekit(db, env = process.env) {
  const {
    LIVEKIT_URL: url,
    LIVEKIT_API_KEY: key,
    LIVEKIT_API_SECRET: secret,
  } = env;
  const client =
    url && key && secret
      ? new RoomServiceClient(
          env.FV_LIVEKIT_INTERNAL || url.replace(/^ws/, "http"),
          key,
          secret,
        )
      : null;
  function member(code, id) {
    const r = db.get("room:" + code);
    if (!r || r.ttl <= Date.now() / 1000 || !r.members.some((m) => m.id === id))
      throw new Rejection("Room membership required.");
    return r;
  }
  const grants = new Map();
  async function sweep(valid) {
    for (const [index, g] of grants) {
      const r = db.get("room:" + g.code);
      if (
        valid(g.login) &&
        r?.ttl > Date.now() / 1000 &&
        r.members.some((m) => m.id === g.id)
      )
        continue;
      try {
        await client.removeParticipant("festive-" + g.code, g.id);
      } catch (e) {
        if (e.code !== "not_found") continue;
      }
      if (grants.get(index) === g && Date.now() > g.recheckUntil)
        grants.delete(index);
    }
  }
  async function issue(user, { code, op, target }, login) {
    if (typeof code !== "string" || !/^[A-F0-9]{16}$/.test(code))
      throw new Rejection("Invalid room.");
    const r = member(code, user.id);
    if (!client)
      throw new Rejection("Local calling is offline. Start npm run celebrate.");
    const name = "festive-" + code;
    try {
      if (op === "endMeeting") {
        if (r.members[0].id !== user.id)
          throw new Rejection("Host access required.");
        await client.deleteRoom(name);
        return { ok: true };
      }
      if (op === "mute" || op === "muteAll") {
        if (
          r.members[0].id !== user.id ||
          (op === "mute" && !r.members.some((m) => m.id === target))
        )
          throw new Rejection("Host access required.");
        const participants =
          op === "muteAll"
            ? (await client.listParticipants(name)).filter(
                (p) => p.identity !== user.id,
              )
            : [await client.getParticipant(name, target)];
        for (const p of participants)
          for (const track of p.tracks)
            if (track.source === TrackSource.MICROPHONE)
              await client.mutePublishedTrack(
                name,
                p.identity,
                track.sid,
                true,
              );
        return { ok: true };
      }
      await client.createRoom({
        name,
        maxParticipants: ROOM_CAPACITY,
        emptyTimeout: 120,
      });
      const fresh = member(code, user.id);
      const m = fresh.members.find((m) => m.id === user.id);
      const ttl = Math.min(
        60,
        Math.min(fresh.ttl, user.exp) - Math.floor(Date.now() / 1000),
      );
      if (ttl < 1) throw new Rejection("Session expired.");
      const token = new AccessToken(key, secret, {
        identity: m.id,
        name: m.name,
        metadata: JSON.stringify({ coat: m.coat }),
        ttl,
      });
      token.addGrant({
        roomJoin: true,
        room: name,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        canPublishSources: [
          TrackSource.CAMERA,
          TrackSource.MICROPHONE,
          TrackSource.SCREEN_SHARE,
        ],
      });
      const jwt = await token.toJwt();
      grants.set(code + ":" + user.id, {
        code,
        id: user.id,
        login,
        recheckUntil: Date.now() + 65000,
      });
      return { url, token: jwt };
    } catch (error) {
      if (error instanceof Rejection) throw error;
      throw new Rejection(
        "LiveKit is unavailable. Check your local server and retry.",
      );
    }
  }
  return Object.assign(issue, { sweep });
}
