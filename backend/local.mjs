import { exchange } from "./hostedAuth.mjs";
import { photos } from "./photos.mjs";
import { aurora } from "./auroraMusic.mjs";
import { browserSessions } from "./sessions.mjs";
import { parties } from "./parties.mjs";
import { clubLive } from "./clubLive.mjs";
import { initMedia, save, download, collectAuroraFiles } from "./clubMedia.mjs";
import { clubs, ensure } from "./clubs.mjs";
import { wonder } from "./wonder.mjs";
import { livekit } from "./livekit.mjs";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { rooms, Rejection, view } from "./rooms.mjs";
import { sqlite } from "./storage.mjs";
import { validRegistration } from "./profiles.mjs";
import { accounts, hash } from "./accounts.mjs";

export function local(server, env, hosted) {
  const db = sqlite();
  const sessions = browserSessions(db, env);
  initMedia(db);
  const media = livekit(db, env);
  const { auth, session } = accounts(
    db,
    (email, code) => console.info("Local password recovery", email, code),
    sessions.lifetime,
  );
  const sockets = new Map(),
    attempts = new Map();
  function valid(owner) {
    const login = db.get(owner);
    return (
      login &&
      login.ttl > Date.now() / 1000 &&
      validRegistration(db.get(login.account)) &&
      db.get(login.account)?.rev === login.version
    );
  }
  const api = rooms(db, (id, data) => {
    const ws = sockets.get(id);
    if (ws?.readyState === 1) {
      if (!valid(ws.owner)) ws.close();
      else ws.send(JSON.stringify(data));
    }
  });
  // A personal list can be visible in several rooms. Send only an invalidation.
  function notifyGifts(affected, owner, changedRooms = []) {
    for (const room of changedRooms)
      void api.refreshRoster(room).catch(() => {});
    for (const [key, ws] of sockets) {
      if (ws.readyState !== 1 || !valid(ws.owner)) continue;
      const link = db.get("socket:" + key);
      if (!link || link.ttl <= Date.now() / 1000) continue;
      const room = db.get("room:" + link.code);
      if (!room?.members.some((m) => m.id === link.id)) continue;
      if (
        affected.has(link.id) ||
        (owner && room.members.some((m) => m.id === owner))
      )
        ws.send(JSON.stringify({ wonder: true }));
    }
  }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768 });
  const same = (req) =>
    hosted
      ? req.headers.origin === hosted.origin
      : req.headers.origin ===
        (req.socket.encrypted ? "https" : "http") + "://" + req.headers.host;
  const presence = clubLive(server, db, same, valid);
  const gallery = photos(db, presence);
  const photoSweep = setInterval(gallery.sweep, 30000).unref();
  const cleanup = setInterval(() => collectAuroraFiles(db), 60000).unref();
  const review = setInterval(
    () => void media.sweep(valid).catch(() => {}),
    10000,
  ).unref();
  const timer = setInterval(() => attempts.clear(), 60000).unref();
  server.httpServer.on("close", () => {
    clearInterval(timer);
    clearInterval(review);
    clearInterval(cleanup);
    clearInterval(photoSweep);
    gallery.close();
    wss.close();
    db.close();
  });
  server.httpServer.on("upgrade", (req, raw, head) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/local/socket") return;
    if (!same(req)) return raw.destroy();
    const id = randomUUID(),
      ticket = url.searchParams.get("ticket");
    const owner = db.get("ticket:" + ticket)?.login;
    if (!owner || !valid(owner)) return raw.destroy();
    wss.handleUpgrade(req, raw, head, (ws) => {
      ws.owner = owner;
      sockets.set(id, ws);
      let chain = api
        .socket("$connect", id, { ticket })
        .catch(() => ws.close());
      ws.on("error", () => ws.terminate());
      ws.on("message", (buf) => {
        chain = chain
          .then(() => {
            const login = db.get(owner);
            if (
              !login ||
              !validRegistration(db.get(login.account)) ||
              login.ttl <= Date.now() / 1000 ||
              db.get(login.account)?.rev !== login.version
            )
              return ws.close();
            return api.socket("$default", id, JSON.parse(buf.toString()));
          })
          .catch(() => ws.close());
      });
      ws.on("close", () => {
        sockets.delete(id);
        chain.then(() => api.socket("$disconnect", id, {})).catch(() => {});
      });
    });
  });
  server.middlewares.use("/local", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      if (
        same(req) &&
        req.method === "POST" &&
        (req.url === "/photo" ||
          req.url === "/upload" ||
          req.url.startsWith("/file/"))
      ) {
        const token = sessions.read(req);
        sessions.requireAccess(req, token);
        const u = session(token);
        ensure(u && !u.needsProfile);
        if (req.url === "/upload" || req.url === "/photo") {
          const key = "upload:" + u.id;
          attempts.set(key, (attempts.get(key) || 0) + 1);
          ensure(
            attempts.get(key) <= 25,
            "Please wait a minute before uploading again.",
          );
          const parts = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            ensure(size <= 33600000, "32 MB maximum");
            parts.push(chunk);
          }
          ensure(session(token)?.id === u.id);
          const buf = Buffer.concat(parts),
            end = buf.indexOf(10);
          ensure(end > 0 && end <= 40000);
          const meta = JSON.parse(buf.subarray(0, end));
          if (req.url === "/photo")
            return res.end(
              JSON.stringify(
                gallery.handle(
                  u,
                  { ...meta, action: "save" },
                  buf.subarray(end + 1),
                ),
              ),
            );
          const saved = save(db, u, meta, buf.subarray(end + 1));
          if (meta.aurora) presence.changed(meta.aurora);
          return res.end(JSON.stringify(saved));
        }
        const f = download(db, u.id, req.url.slice(6));
        res.setHeader("Content-Type", f.type);
        res.setHeader("X-Content-Type-Options", "nosniff");
        return res.end(f.bytes);
      }
      if (
        !same(req) ||
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        throw new Rejection("Invalid request");
      let text = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        text += part;
        if (text.length > 40000) throw new Rejection("Request too large");
      }
      const body = JSON.parse(text),
        token = sessions.read(req);
      if (!hosted && req.url === "/test-storage")
        return res.end(
          JSON.stringify({ disposable: db.sql.location() === null }),
        );
      if (req.url === "/auth") {
        if (
          !["session", "logout"].includes(body.op) &&
          !(hosted && body.op === "exchange" && session(token))
        ) {
          const ip = hosted
            ? req.headers["x-real-ip"] || req.socket.remoteAddress
            : req.socket.remoteAddress;
          attempts.set(ip, (attempts.get(ip) || 0) + 1);
          if (attempts.get(ip) > 40)
            throw new Rejection("Please wait a minute.");
        }
        if (body.op === "completeProfile") sessions.requireAccess(req, token);
        if (body.op === "logout") {
          const current = session(token);
          if (current && current.id !== body.id)
            throw new Rejection("Account changed");
        }
        if (
          hosted &&
          !["exchange", "availability", "logout", "completeProfile"].includes(
            body.op,
          )
        )
          throw new Rejection("Use Cognito to sign in.");
        const federated = hosted && body.op === "exchange";
        let result = federated
          ? exchange(db, await hosted.verify(body.jwt), body.profile, token)
          : await auth(body, token);
        if (body.op === "login" || federated) {
          const user = session(result.token);
          if (!user) throw new Rejection("Account changed");
          if (token && token !== result.token) db.take("login:" + hash(token));
          sessions.cookie(res, result.token);
          result = sessions.restore(req, result.token, user);
        } else if (body.op === "session") {
          result = sessions.restore(req, token, result);
        } else if (body.op === "logout") sessions.cookie(res, "");
        if (["login", "logout", "reset"].includes(body.op)) {
          for (const ws of sockets.values()) if (!valid(ws.owner)) ws.close();
          presence.invalidate([]);
          void media.sweep(valid).catch(() => {});
        }
        return res.end(JSON.stringify(result));
      }
      sessions.requireAccess(req, token);
      const user = session(token);
      if (!user || user.needsProfile || req.url !== "/rooms")
        throw new Rejection("Sign in to access rooms.");
      if (body.op === "photo") {
        const key = "photo:" + user.id;
        attempts.set(key, (attempts.get(key) || 0) + 1);
        ensure(attempts.get(key) <= 350, "Too many photo requests");
        const result = gallery.handle(user, body);
        if (body.action === "file") {
          res.setHeader("Content-Type", "image/png");
          res.setHeader("X-Content-Type-Options", "nosniff");
          return res.end(result);
        }
        return res.end(JSON.stringify(result));
      }
      if (body.op === "memberships") {
        const memberships = db.sql
          .prepare(
            `
          SELECT json_extract(data,'$.code') AS code, json_extract(data,'$.name') AS name
          FROM records WHERE pk GLOB 'room:*' AND ttl > unixepoch()
          AND EXISTS (SELECT 1 FROM json_each(data,'$.members') WHERE json_extract(value,'$.id') = ?)
        `,
          )
          .all(user.id);
        return res.end(JSON.stringify(memberships));
      }
      if (body.op === "resume") {
        const room = db.get("room:" + body.code);
        ensure(
          room?.ttl > Date.now() / 1000 &&
            room.members.some((m) => m.id === user.id),
          "Membership required",
        );
        return res.end(JSON.stringify(view(room, user.id)));
      }
      if (body.op === "party") {
        const key = "party:" + user.id;
        attempts.set(key, (attempts.get(key) || 0) + 1);
        ensure(attempts.get(key) <= 240, "Try again in a minute");
        if (body.action === "subscribe") {
          const ticket = randomUUID();
          db.put({
            pk: "clubTicket:" + ticket,
            uid: user.id,
            club: "",
            login: "login:" + hash(token),
            ttl: Date.now() / 1000 + 20,
          });
          return res.end(JSON.stringify({ ticket }));
        }
        const result = parties(db, user, body, presence);
        if (result.village)
          await api.refreshRoster(db.get("room:" + result.village.code));
        if (result.recipients) {
          presence.invalidate(result.recipients);
          delete result.recipients;
        } else if (!["inbox", "people", "manage", "seen"].includes(body.action))
          presence.invalidate();
        return res.end(JSON.stringify(result));
      }
      if (body.op === "club") {
        const key = "club:" + user.id;
        attempts.set(key, (attempts.get(key) || 0) + 1);
        ensure(attempts.get(key) <= 1200, "Too many requests");
        const linked =
          typeof body.club === "string" &&
          body.club.startsWith("aurora:") &&
          body.action !== "ticket";
        const result = linked ? aurora(db, user, body) : clubs(db, user, body);
        if (linked && !["read", "connect"].includes(body.action))
          presence.changed(body.club);
        if (
          [
            "remove",
            "delete",
            "rotate",
            "revoke",
            "leave",
            "join",
            "approve",
          ].includes(body.action)
        )
          presence.invalidate();
        if (body.action === "connect") {
          const ticket = randomUUID();
          db.put({
            pk: "clubTicket:" + ticket,
            uid: user.id,
            club: body.club,
            login: "login:" + hash(token),
            ttl: Date.now() / 1000 + 20,
          });
          return res.end(JSON.stringify({ ticket }));
        }
        return res.end(JSON.stringify(result));
      }
      if (body.op === "wonder")
        return res.end(JSON.stringify(wonder(db, user.id, body, notifyGifts)));
      if (
        body.op === "endMeeting" ||
        body.op === "media" ||
        body.op === "mute" ||
        body.op === "muteAll"
      )
        return res.end(
          JSON.stringify(await media(user, body, "login:" + hash(token))),
        );
      const data = await api.request(
        {
          sub: user.id,
          name: user.name,
          exp: user.exp,
          token_use: "id",
          email_verified: true,
        },
        body,
      );
      if (["remove", "leave", "join", "admit"].includes(body.op)) {
        presence.invalidate([]);
        await media.sweep(valid);
      }
      if (data.ticket) {
        const k = "ticket:" + data.ticket;
        db.put({ ...db.get(k), login: "login:" + hash(token) });
      }
      res.end(JSON.stringify(data));
    } catch (e) {
      res.statusCode = e instanceof Rejection ? 403 : 400;
      res.end(
        JSON.stringify({
          error: e instanceof Rejection ? e.message : "Request failed",
        }),
      );
    }
  });
}
