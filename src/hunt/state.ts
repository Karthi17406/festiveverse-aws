import { create } from "zustand";
import { useEffect } from "react";
import { post, enabled } from "../rooms/useRooms";
import { daily, reach } from "../../backend/huntSites.mjs";
import { usePlayer } from "../world/player";
import { chime } from "../world/audio";

export type Progress = {
  xp: number;
  count: number;
  level: number;
  title: string;
  next: number | null;
  eligible: number;
  found: Record<number, { id: string; at: number }>;
  day: number;
  reset: number;
  clockOffset: number;
};
export type Site = ReturnType<typeof daily>[number];
type Hunt = {
  id?: string;
  name?: string;
  data?: Progress;
  sites: Site[];
  busy: boolean;
  error?: string;
  win?: Site;
  collect?: (s: Site) => void;
  refresh?: () => void;
};
export const useHunt = create<Hunt>(() => ({ sites: [], busy: false }));
export function nearby(sites: Site[], x: number, z: number) {
  return sites.find((s) => Math.hypot(s.x - x, s.z - z) <= reach);
}

export function useExpedition(
  id: string | undefined,
  name: string | undefined,
  playing: boolean,
) {
  useEffect(() => {
    let live = true,
      timer = 0,
      toast = 0,
      session = "",
      seq = 0,
      x = 0,
      z = 76,
      moving: Promise<void> | undefined;
    const set = (patch: Partial<Hunt>) => {
      if (live) useHunt.setState(patch);
    };
    function update(data: Progress) {
      if (!live || !data?.reset) return;
      const old = useHunt.getState().data;
      if (old && (data.day < old.day || data.count < old.count)) return;
      set({
        data,
        sites: daily(data.day).filter((s) => !data.found[s.id]),
        error: undefined,
      });
      clearTimeout(timer);
      timer = window.setTimeout(
        refresh,
        Math.max(500, data.reset - Date.now() - data.clockOffset + 150),
      );
    }
    function fail(e: unknown) {
      set({
        error: e instanceof Error ? e.message : "Unable to sync progress.",
      });
    }
    async function refresh() {
      if (!id || !enabled) return;
      try {
        const start = playing && !session;
        const result = await post("hunt", { action: start ? "start" : "read" });
        if (start && result.session) session = result.session;
        update(result);
      } catch (e) {
        fail(e);
        clearTimeout(timer);
        if (live) timer = window.setTimeout(refresh, 15000);
      }
    }
    async function sync(force = false) {
      if (moving) await moving;
      if (!live || !session) return;
      const p = usePlayer.getState();
      if (!force && Math.hypot(p.x - x, p.z - z) < 0.5) return;
      const d = Math.hypot(p.x - x, p.z - z);
      // Recover missed checkpoints after the browser sleeps without teleporting.
      const scale = Math.min(1, 44 / (d || 1));
      const nx = x + (p.x - x) * scale,
        nz = z + (p.z - z) * scale;
      moving = post("hunt", {
        action: "walk",
        session,
        x: nx,
        z: nz,
        seq: seq + 1,
      }).then((r) => {
        seq = r.seq;
        x = r.x ?? nx;
        z = r.z ?? nz;
      });
      try {
        await moving;
      } finally {
        moving = undefined;
      }
    }
    async function collect(site: Site) {
      const h = useHunt.getState(),
        p = usePlayer.getState();
      if (
        !h.data ||
        h.busy ||
        !session ||
        p.panel ||
        nearby(h.sites, p.x, p.z) !== site
      )
        return;
      set({ busy: true, error: undefined });
      try {
        await sync(true);
        if (!live) return;
        const at = usePlayer.getState();
        if (Math.hypot(site.x - at.x, site.z - at.z) > reach) return;
        const result = await post("hunt", {
          action: "collect",
          day: h.data.day,
          item: site.id,
          session,
        });
        if (!live) return;
        update(result);
        set({ win: site });
        clearTimeout(toast);
        toast = window.setTimeout(() => set({ win: undefined }), 4200);
        chime();
      } catch (e) {
        fail(e);
        void refresh();
      } finally {
        set({ busy: false });
      }
    }
    useHunt.setState(
      { id, name, sites: [], busy: false, collect, refresh },
      true,
    );
    void refresh();
    const pulse =
      playing && id
        ? window.setInterval(() => {
            if (
              session &&
              !moving &&
              useHunt.getState().sites.length &&
              !useHunt.getState().busy
            )
              void sync().catch(fail);
          }, 4000)
        : 0;
    function visible() {
      if (document.visibilityState === "visible" && session) void refresh();
    }
    document.addEventListener("visibilitychange", visible);
    return () => {
      live = false;
      clearTimeout(timer);
      clearTimeout(toast);
      clearInterval(pulse);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [id, playing]);
  useEffect(() => useHunt.setState({ name }), [name]);
}
