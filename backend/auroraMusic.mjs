import { auroraState } from "./aurora.mjs";
import { ensure } from "./clubs.mjs";
import { playlist, music, removeAuroraFile } from "./clubMedia.mjs";

// Advance on the server clock even when the DJ has closed their tab.
function advance(state, tracks, now) {
  const p = state.player;
  if (!p?.playing || !tracks.length) return false;
  const index = tracks.findIndex((m) => m.id === p.key);
  if (index < 0) return false;
  let elapsed = (now - p.at) / 1000 + p.position;
  if (elapsed < tracks[index].duration) return false;
  elapsed %= tracks.reduce((sum, m) => sum + m.duration, 0);
  let i = index;
  for (let n = 0; n < tracks.length && elapsed >= tracks[i].duration; n++) {
    elapsed -= tracks[i].duration;
    i = (i + 1) % tracks.length;
  }
  state.player = {
    ...p,
    rev: p.rev + 1,
    at: now,
    position: elapsed,
    key: tracks[i].id,
  };
  return true;
}

export function aurora(db, user, b) {
  return db.transaction(() => {
    const { state, room } = auroraState(db, b.club, user.id);
    const owner = room.members[0].id;
    const now = Date.now();
    const tracks = playlist(db, state);
    let changed = advance(state, tracks, now);
    if (state.delegate && !room.members.some((m) => m.id === state.delegate)) {
      delete state.delegate;
      changed = true;
    }
    const dj = state.delegate || owner;
    switch (b.action) {
      case "read":
      case "connect":
        break;
      case "dj":
        ensure(
          owner === user.id && room.members.some((m) => m.id === b.target),
          "Only the host can assign a DJ",
        );
        state.delegate = b.target === owner ? null : b.target;
        changed = true;
        break;
      case "play":
        ensure(
          user.id === owner || user.id === dj,
          "Only the host or DJ can play music",
        );
        music(db, state, user, { ...b, repeat: false, shuffle: false });
        changed = true;
        break;
      case "deleteTrack": {
        const track = tracks.find((t) => t.id === b.key);
        ensure(
          track && (owner === user.id || track.owner === user.id),
          "Only the uploader or host can remove this song",
        );
        removeAuroraFile(db, state, b.key);
        tracks.splice(tracks.indexOf(track), 1);
        changed = true;
        break;
      }
      default:
        ensure(false);
    }
    if (changed) db.put(state);
    if (b.action === "connect") return {};
    const picture = db.sql.prepare("SELECT picture FROM members WHERE id=?");
    return {
      id: b.club,
      name: room.name,
      owner,
      dj: state.delegate || owner,
      now,
      theme: "Neon Nightclub",
      members: room.members.map(({ id, name, coat }) => ({
        id,
        name,
        coat: coat || "Honey",
      })),
      player: state.player,
      tracks: tracks.map((t) => ({
        ...t,
        picture: picture.get(t.owner)?.picture || "",
      })),
    };
  });
}
