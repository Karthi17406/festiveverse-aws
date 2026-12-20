import catalog from "./starterTracks.json" with { type: "json" };
import { Rejection } from "./rooms.mjs";

export const starters = catalog.map((track) => ({
  ...track,
  owner: "system:aurora",
  by: "FestiveVerse",
  artist: "FestiveVerse",
  type: "audio/mp4",
  art: "",
  at: 0,
  starterUrl: "/music/" + track.id + ".m4a",
}));

// A club is a view of its parent room. Never copy its membership or invites.
export function parent(db, club, uid) {
  if (typeof club !== "string" || !/^aurora:[A-F0-9]{16}$/.test(club)) return;
  const r = db.get("room:" + club.slice(7));
  if (r?.ttl > Date.now() / 1000 && r.members.some((m) => m.id === uid))
    return r;
}
export function auroraState(db, club, uid) {
  const room = parent(db, club, uid);
  if (!room) throw new Rejection("Celebration membership required");
  const state = db.get(club) || { pk: club, ttl: room.ttl, songs: [] };
  // Seed once so host removals survive reconnects and existing uploads keep their order.
  if (!state.starterSeeded) {
    for (const { id } of starters) {
      if (state.songs.length >= 10) break;
      if (!state.songs.includes(id)) state.songs.push(id);
    }
    state.starterSeeded = true;
    db.put(state);
  }
  return { room, state };
}
