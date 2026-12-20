import { randomUUID } from "node:crypto";
import { parent } from "./aurora.mjs";
import { guest } from "./parties.mjs";
import { WebSocketServer } from "ws";
export function clubLive(server, db, same, valid) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 24576 });
  const groups = new Map();
  function active(ws) {
    if (ws.club?.startsWith("aurora:"))
      return valid(ws.login) && !!parent(db, ws.club, ws.uid);
    return (
      valid(ws.login) &&
      (!ws.club ||
        db.get("clubs:" + ws.uid)?.ids.includes(ws.club) ||
        guest(db, db.get("club:" + ws.club), ws.uid))
    );
  }
  const sweep = setInterval(() => {
    for (const ws of wss.clients) if (!active(ws)) ws.close();
  }, 1500).unref();
  server.httpServer.on("close", () => {
    clearInterval(sweep);
    wss.close();
  });
  server.httpServer.on("upgrade", (req, raw, head) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/local/club-live") return;
    if (!same(req)) return raw.destroy();
    const t = db.take("clubTicket:" + url.searchParams.get("ticket"));
    if (!t || t.ttl <= Date.now() / 1000 || !active(t)) return raw.destroy();
    wss.handleUpgrade(req, raw, head, (ws) => {
      const { club, uid } = t;
      Object.assign(ws, t);
      ws.photoId = randomUUID();
      if (!club) {
        ws.on("error", () => ws.terminate());
        ws.on("message", () => ws.close());
        return;
      }
      const group = groups.get(club) || new Map();
      groups.set(club, group);
      group.get(uid)?.close();
      group.set(uid, ws);
      function broadcast(data, to, include = false) {
        const msg = JSON.stringify(data);
        for (const [id, peer] of group)
          if (
            (include || peer !== ws) &&
            (!to || id === to) &&
            peer.readyState === 1 &&
            peer.bufferedAmount < 65536 &&
            active(peer)
          )
            peer.send(msg);
      }
      function roster() {
        broadcast(
          {
            online: [...group.keys()],
            calling: [...group.values()]
              .filter((p) => p.calling)
              .map((p) => p.uid),
          },
          null,
          true,
        );
      }
      roster();
      let start = Date.now(),
        count = 0;
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        if (group.get(uid) !== ws) return;
        group.delete(uid);
        if (!group.size) groups.delete(club);
        roster();
        broadcast({ call: true, from: uid, kind: "bye" });
      });
      ws.on("message", (buf) => {
        if (Date.now() - start > 1000) {
          count = 0;
          start = Date.now();
        }
        if (++count > 36 || !active(ws) || group.get(uid) !== ws)
          return ws.close();
        try {
          const { type, x, z, heading, action, kind, to, sdp, joints, crop } =
            JSON.parse(buf.toString());
          if (type === "instantOpt" && club.startsWith("aurora:")) {
            ws.instant = action === true;
            broadcast({ photos: true }, null, true);
          }
          const actions = [
            "Idle",
            "Run",
            "Walk",
            "Sit",
            "Sway",
            "Bounce",
            "Twirl",
            "Freestyle",
            "Disco",
            "Hip-hop",
            "Christmas dance",
            "Hands up",
            "Side-to-side sway",
            "Clap dance",
            "Robot dance",
            "Party jump",
          ];
          if (type === "emote" && ["✨", "❤️", "👏", "🔥"].includes(action))
            broadcast({ emote: action, uid }, null, true);
          if (type === "call" && !club.startsWith("aurora:")) {
            if (kind === "join" || kind === "bye") {
              ws.calling = kind === "join";
              roster();
              broadcast({ call: true, from: uid, kind });
            } else if (
              ws.calling &&
              group.get(to)?.calling &&
              ["offer", "answer"].includes(kind) &&
              typeof sdp === "string"
            )
              broadcast({ call: true, from: uid, kind, sdp }, to);
          }
          if (
            type === "pose" &&
            [x, z, heading].every(Number.isFinite) &&
            Math.abs(x) <= 10 &&
            Math.abs(z) <= 9 &&
            actions.includes(action)
          )
            broadcast({
              pose: {
                x,
                z,
                heading,
                action,
                id: uid,
                crop:
                  club.startsWith("aurora:") &&
                  Array.isArray(crop) &&
                  crop.length === 4 &&
                  crop.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
                    ? crop
                    : undefined,
                joints:
                  Array.isArray(joints) &&
                  joints.length === 24 &&
                  joints.every(
                    (n) => Number.isFinite(n) && Math.abs(n) <= Math.PI,
                  )
                    ? joints
                    : undefined,
              },
            });
          if (type === "group" && actions.slice(4).includes(action))
            broadcast({ group: action }, null, true);
        } catch {
          ws.close();
        }
      });
    });
  });
  return {
    photographers(club) {
      return [...(groups.get(club)?.values() || [])]
        .filter((w) => w.readyState === 1 && active(w))
        .map((w) => ({ id: w.uid, instant: w.instant, connection: w.photoId }));
    },
    photoChanged(club, flash = false) {
      for (const peer of groups.get(club)?.values() || [])
        if (peer.readyState === 1 && active(peer))
          peer.send(JSON.stringify({ photos: true, flash }));
    },
    changed(club) {
      for (const peer of groups.get(club)?.values() || [])
        if (active(peer) && peer.readyState === 1)
          peer.send('{"playlist":true}');
    },
    online: (id) =>
      [...wss.clients].some(
        (w) => !w.club && w.uid === id && w.readyState === 1 && active(w),
      ),
    attending: (club) =>
      [...(groups.get(club)?.values() || [])].filter(active).map((w) => w.uid),
    invalidate(recipients) {
      const ids = recipients && new Set(recipients);
      for (const w of wss.clients) {
        if (!active(w)) w.close();
        else if (!w.club && w.readyState === 1 && (!ids || ids.has(w.uid)))
          w.send('{"invitations":true}');
      }
    },
  };
}
