import { useRooms, post } from "../rooms/useRooms";
import { useEffect, useState } from "react";
import { session, logout, type Profile } from "./service";
import type { Coat } from "../world/outfit";
type Page =
  | "profileSetup"
  | "title"
  | "checking"
  | "account"
  | "avatar"
  | "lobby"
  | "game"
  | "guest";
export function useEntry() {
  const [viewing, viewProfile] = useState<string>();
  const [page, show] = useState<Page>("checking"),
    [profile, set] = useState<Profile | null>(null),
    [coat, change] = useState<Coat>("Evergreen"),
    [message, warn] = useState("");
  useEffect(() => {
    const ended = () => location.replace(location.pathname + "?signed-out");
    const sync = (e: StorageEvent) => {
      if (e.key === "fv-signout") ended();
      if (e.key === "fv-signin") location.reload();
    };
    const resume = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", resume);
    window.addEventListener("storage", sync);
    window.addEventListener("session-ended", ended);
    const signedOut = location.search === "?signed-out";
    if (signedOut) history.replaceState(null, "", location.pathname);
    try {
      sessionStorage.removeItem("festiveverse-local");
    } catch {
      /* Storage disabled */
    }
    void open(signedOut ? "avatar" : "startup");
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("session-ended", ended);
      window.removeEventListener("pageshow", resume);
    };
  }, []);
  function login(user: Profile) {
    change(user.coat ?? "Evergreen");
    set(user);
    warn("");
    show(user.needsProfile ? "profileSetup" : "avatar");
  }
  function clear(text = "") {
    viewProfile(undefined);
    set(null);
    change("Evergreen");
    warn(text);
    show("account");
  }
  async function open(destination: "startup" | "avatar" | "game") {
    show("checking");
    try {
      const user = await session();
      if (!user && destination === "startup") return show("title");
      if (!user) return clear(profile ? "Session expired. Sign in again." : "");
      if (
        !user.needsProfile &&
        destination === "game" &&
        user.id === profile?.id
      ) {
        set(user);
        show("game");
      } else login(user);
    } catch {
      if (profile) {
        warn("Unable to connect. Try again.");
        show("avatar");
        return;
      }
      clear(
        "Could not restore your session. Check your connection and retry from the title.",
      );
    }
  }
  const [saving, save] = useState(false);
  async function continueToLobby() {
    save(true);
    try {
      if (import.meta.env.VITE_BACKEND !== "aws")
        await post("profile", { coat });
      warn("");
      show("lobby");
    } catch {
      warn("Could not save your outfit. Try again.");
    } finally {
      save(false);
    }
  }
  async function leave() {
    show("checking");
    try {
      await logout();
      try {
        localStorage.setItem("fv-signout", String(Date.now()));
      } catch {
        /* Other tabs revalidate on focus */
      }
      location.replace(location.pathname + "?signed-out");
    } catch {
      warn("Could not sign out. Check your connection and retry.");
      show("avatar");
    }
  }
  useEffect(() => {
    if (!profile || page === "checking") return;
    let active = true;
    async function validate() {
      try {
        const user = await session();
        if (user && user.id === profile?.id) {
          if (active) set(user);
          return;
        }
      } catch {
        return; // A transport failure does not prove revocation.
      }
      if (active) location.replace(location.pathname + "?signed-out");
    }
    const timer = setInterval(validate, 30000);
    window.addEventListener("focus", validate);
    window.addEventListener("profile-updated", validate);
    return () => {
      window.removeEventListener("profile-updated", validate);
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", validate);
    };
  }, [profile, page]);
  const rooms = useRooms(
    page === "title" || profile?.needsProfile ? undefined : profile?.id,
    page === "game",
    coat,
  );
  return {
    rooms: {
      ...rooms,
      viewProfile: profile?.username ? viewProfile : undefined,
    },
    viewing,
    viewProfile,
    continueToLobby,
    saving,
    page,
    show,
    profile,
    coat,
    change,
    login,
    open,
    leave,
    message,
  };
}
