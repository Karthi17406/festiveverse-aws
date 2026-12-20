import { randomUUID } from "node:crypto";

const online = (m, now) => m.until * 1000 > now && m.seen * 1000 > now - 45000;
function launch(m, game, session, started, official = false) {
  m.live = { game, session, started, official };
}

// Mark the actual foreground attempt, not every unfinished practice save.
export function track(r, id, b) {
  const m = r.members.find((x) => x.id === id);
  const f = r.party.frost;
  if (b.kind === "start" || b.kind === "hit") {
    const round = r.party.round;
    if (
      b.kind === "start" ||
      m.live?.game !== "sprint" ||
      m.live.end !== round.end
    ) {
      launch(m, "sprint", randomUUID(), Date.now());
      m.live.end = round.end;
    }
  }
  if (b.kind !== "frost") return;
  if (b.action === "launch") {
    const t = f.event;
    for (const player of r.members) {
      const a = t.runs[player.id];
      if (a) launch(player, t.game, a.id, t.start, true);
    }
  } else if (!b.event && ["play", "move", "resume"].includes(b.action)) {
    const a = f[b.game][id].run;
    if (a.id !== m.live?.session) launch(m, b.game, a.id, a.started ?? a.at);
  }
}
function current(r, m, now) {
  const l = m.live;
  if (!l || l.hidden || m.privateGame || !online(m, now)) return;
  if (l.game === "sprint") {
    const round = r.party.round;
    if (round.end === l.end && now < l.end) return round.scores[m.id] || 0;
    return;
  }
  const f = r.party.frost;
  const a = l.official ? f.event?.runs[m.id] : f[l.game]?.[m.id]?.run;
  if (a?.id === l.session && a.status === "Playing") return a.score;
}
export function streams(r, now = Date.now()) {
  return r.members.flatMap((m) => {
    const score = current(r, m, now);
    if (score === undefined) return [];
    return [
      {
        ...m.live,
        player: m.id,
        score,
        viewers: r.members.filter(
          (x) => x.watching === m.live.session && online(x, now),
        ).length,
      },
    ];
  });
}

export function liveCommand(r, m, b) {
  const active = streams(r);
  switch (b.action) {
    case "watch": {
      const l = active.find(
        (x) =>
          x.player === b.player && x.session === b.session && x.game === b.game,
      );
      if (l && l.player !== m.id) m.watching = l.session;
      break;
    }
    case "close":
      if (m.watching === b.session) delete m.watching;
      break;
    case "privacy":
      if (typeof b.privateGame === "boolean") m.privateGame = b.privateGame;
      break;
    case "mute":
      if (typeof b.muted === "boolean") m.muted = b.muted;
      break;
    case "surface": {
      // Returning to an existing practice save must select that exact run.
      const a =
        typeof b.game === "string" && r.party?.frost?.[b.game]?.[m.id]?.run;
      if (
        b.hidden === false &&
        a?.status === "Playing" &&
        a.id === b.session &&
        m.live?.session !== a.id
      )
        launch(m, b.game, a.id, a.started ?? a.at);
      if (
        m.live &&
        m.live.session === b.session &&
        typeof b.hidden === "boolean"
      )
        m.live.hidden = b.hidden;
      break;
    }
  }
  const sessions = new Set(streams(r).map((l) => l.session));
  for (const other of r.members) {
    if (other.watching && !sessions.has(other.watching)) delete other.watching;
  }
}

// Only the owner and a subscribed room member receive renderable state.
// Keep public scores for the existing leaderboards and tournament results.
export function liveView(r, viewer) {
  const self = r.members.find((m) => m.id === viewer);
  const active = streams(r);
  const watching = active.find((l) => l.session === self?.watching);
  const party = r.party ? { ...r.party } : null;
  const f = party?.frost;
  if (f) {
    const project = (id, a) => {
      if (id === viewer) return a;
      if (watching?.session === a.id) {
        const frame = { ...a };
        delete frame.xp;
        return frame;
      }
      const {
        id: session,
        status,
        score,
        original,
        bonus,
        distance,
        paused,
        at,
        steps,
        reason,
      } = a;
      return {
        id: session,
        status,
        score,
        original,
        bonus,
        distance,
        paused,
        at,
        steps,
        reason,
      };
    };
    const copy = (party.frost = { ...f });
    for (const [game, rows] of Object.entries(f)) {
      if (game === "event") {
        copy.event = {
          ...rows,
          runs: Object.fromEntries(
            Object.entries(rows.runs).map(([id, a]) => [id, project(id, a)]),
          ),
        };
      } else {
        copy[game] = Object.fromEntries(
          Object.entries(rows).map(([id, row]) => [
            id,
            row.run ? { ...row, run: project(id, row.run) } : row,
          ]),
        );
      }
    }
  }
  if (party?.round) {
    const round = party.round;
    party.round = {
      ...round,
      targets: Object.fromEntries(
        Object.entries(round.targets).filter(
          ([id]) =>
            id === viewer ||
            (watching?.game === "sprint" && watching.player === id),
        ),
      ),
    };
  }
  return {
    party,
    live: active,
    watching: watching?.session,
    privateGame: !!self?.privateGame,
    muted: !!self?.muted,
  };
}
