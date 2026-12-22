import { LiveHub } from "./arena/Live";
import { Snowballs } from "./world/Snowballs";
import { useExpedition } from "./hunt/state";
import { FrostDoor } from "./arena/Arena";
import { Aurora } from "./clubs/Aurora";
import { panel, usePlayer } from "./world/player";
import { Clubs } from "./clubs/Clubs";
import { ProfileDialog } from "./auth/ProfileDialog";
import { Call } from "./rooms/Call";
import { Requests } from "./rooms/Rooms";
import { Peers } from "./rooms/Peers";
import { Gateway } from "./auth/Gateway";
import { useEntry } from "./auth/useEntry";
import { Intro } from "./intro/Intro";
import { toggleSound } from "./world/audio";
import { Hud } from "./Hud";
import { createRoot } from "react-dom/client";
import { Canvas } from "@react-three/fiber";
import { create } from "zustand";
import { Maximize, Minimize, VolumeX, Volume2 } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-800.css";
import "./style.css";
import "./dashboards.css";
import { Scene } from "./world/Scene";
const Celebration = lazy(() => import("./rooms/Celebration"));
const useWorld = create(() => ({ loaded: false }));
const ready = () => useWorld.setState({ loaded: true });
function App() {
  const { loaded } = useWorld();
  const entry = useEntry();
  const inArena = usePlayer((p) => p.panel === "Frost Arena");
  useEffect(() => {
    function onEnter(e: Event) {
      entry.viewProfile(undefined);
      const r = (e as CustomEvent).detail;
      if (r.village) {
        panel("");
        entry.rooms.enterParty(r.village);
        entry.show("game");
      }
    }
    window.addEventListener("partyEnter", onEnter);
    return () => window.removeEventListener("partyEnter", onEnter);
  }, [entry]);
  const guest = entry.page === "guest";
  const entered = guest || (entry.page === "game" && !!entry.profile);
  const floor =
    entry.rooms.aurora &&
    !!entry.profile &&
    (entered || entry.page === "lobby");
  useExpedition(
    guest ? undefined : entry.profile?.id,
    entry.profile?.username || entry.profile?.name,
    entered && !floor && !guest,
  );
  const sfu =
    entry.rooms.room &&
    entry.profile &&
    !guest &&
    (entry.rooms.room.waiting ||
      import.meta.env.VITE_MEDIA_PROVIDER !== "mesh") &&
    import.meta.env.VITE_BACKEND !== "aws" &&
    (entered || entry.page === "lobby");
  const [music, setMusic] = useState(false),
    [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const sound = async () => setMusic(await toggleSound());
  return (
    <main className={entered ? "inside" : ""}>
      <Canvas
        frameloop={entered && !floor && !inArena ? "always" : "demand"}
        shadows
        camera={{ fov: 50, far: 9500, near: 0.12 }}
        dpr={[1, 1.4]}
        gl={{ antialias: true }}
      >
        <Scene
          dancer={entry.rooms.room?.members.find(
            (m) => m.id === entry.profile?.id,
          )}
          coat={entry.coat}
          entered={entered && !floor}
          ready={ready}
        />
        {entered && !guest && entry.profile && entry.rooms.room && (
          <>
            {!floor && (
              <Snowballs key={entry.rooms.room.code} id={entry.profile.id} />
            )}
            <Peers
              viewProfile={entry.rooms.viewProfile}
              members={entry.rooms.room.members}
              id={entry.profile.id}
            />
          </>
        )}
      </Canvas>
      {(entry.page === "lobby" || entry.page === "game") &&
        entry.profile?.username &&
        import.meta.env.VITE_BACKEND !== "aws" && (
          <Clubs key={"clubs-" + entry.profile.id} id={entry.profile.id} />
        )}
      {entry.viewing && entry.profile?.username && (
        <ProfileDialog
          entry={entry}
          visit={entry.viewing}
          key={entry.viewing}
        />
      )}
      {entered && !floor && (
        <header>
          <button
            aria-label={music ? "Mute music" : "Play music"}
            onClick={async () => {
              setMusic(await toggleSound());
            }}
          >
            {music ? <Volume2 /> : <VolumeX />}
          </button>
          {document.fullscreenEnabled && (
            <button
              aria-label="Toggle fullscreen"
              onClick={() =>
                full
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
              }
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
        </header>
      )}
      {floor && !sfu && <Aurora social={entry.rooms} />}
      {entered &&
        !sfu &&
        !guest &&
        entry.rooms.room?.host === entry.rooms.id &&
        !!entry.rooms.room?.pending?.length && (
          <div className="village-requests">
            <Requests state={entry.rooms} />
          </div>
        )}
      {(entered || floor) &&
        !guest &&
        entry.rooms.room &&
        !entry.rooms.room.waiting &&
        !sfu &&
        (import.meta.env.VITE_BACKEND !== "aws" ||
          import.meta.env.VITE_MEDIA_PROVIDER === "mesh") && (
          <Call social={entry.rooms} />
        )}
      {sfu && (
        <Suspense fallback={<p>Preparing celebration…</p>}>
          <Celebration
            key={entry.profile?.id + "-" + entry.rooms.room?.code}
            entry={entry}
            village={entered}
          />
        </Suspense>
      )}
      {!guest && entry.rooms.room && !entry.rooms.room.waiting && (
        <>
          <LiveHub key={entry.rooms.room.code} s={entry.rooms} />
          <FrostDoor
            s={entry.rooms}
            enter={() => {
              entry.rooms.exitAurora();
              entry.show("game");
            }}
          />
        </>
      )}
      {floor ? null : entered ? (
        <Hud
          social={entry.rooms}
          profile={entry.profile}
          guest={guest}
          lobby={() => entry.show(guest ? "account" : "lobby")}
          exit={() => entry.show("title")}
        />
      ) : sfu ? null : entry.page !== "title" ? (
        <Gateway entry={entry} />
      ) : (
        <Intro
          loaded={loaded}
          music={music}
          sound={sound}
          enter={() => entry.open("avatar")}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
