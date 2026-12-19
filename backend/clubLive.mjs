import { WebSocketServer } from "ws";
export function clubLive(server, db, same, valid) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 24576 });
  const groups = new Map();
  function active(ws) {
    return valid(ws.login) && db.get("clubs:" + ws.uid)?.ids.includes(ws.club);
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
          const { type, x, z, heading, action, kind, to, sdp } = JSON.parse(
            buf.toString(),
          );
          const actions = [
            "Idle",
            "Run",
            "Walk",
            "Sit",
            "Sway",
            "Bounce",
            "Twirl",
          ];
          if (type === "call") {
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
            broadcast({ pose: { x, z, heading, action, id: uid } });
          if (type === "group" && actions.slice(4).includes(action))
            broadcast({ group: action }, null, true);
        } catch {
          ws.close();
        }
      });
    });
  });
}
