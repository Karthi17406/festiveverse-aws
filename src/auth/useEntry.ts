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
  const [page, show] = useState<Page>("title"),
    [profile, set] = useState<Profile | null>(null),
    [coat, change] = useState<Coat>("Evergreen"),
    [message, warn] = useState("");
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
  async function open(destination: "avatar" | "game") {
    show("checking");
    try {
      const user = await session();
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
      clear();
    } catch {
      clear("Sign out failed. Close this tab to clear the local session.");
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
        /* Fail closed on refresh errors. */
      }
      if (active) clear("Session unavailable. Sign in again.");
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
