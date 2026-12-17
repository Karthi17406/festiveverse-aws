import { Intro } from "./intro/Intro";
import { toggleSound } from "./world/audio";
import { Hud } from "./Hud";
import { createRoot } from "react-dom/client";
import { Canvas } from "@react-three/fiber";
import { create } from "zustand";
import { Maximize, Minimize, VolumeX, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-800.css";
import "./style.css";
import { Scene } from "./world/Scene";
const useWorld = create(() => ({ loaded: false, entered: false }));
const ready = () => useWorld.setState({ loaded: true });
function App() {
  const { loaded, entered } = useWorld();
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
        frameloop={entered ? "always" : "demand"}
        shadows
        camera={{ fov: 50, far: 9500, near: 0.12 }}
        dpr={[1, 1.4]}
        gl={{ antialias: true }}
      >
        <Scene entered={entered} ready={ready} />
      </Canvas>
      {entered && (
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
      {entered ? (
        <Hud exit={() => useWorld.setState({ entered: false })} />
      ) : (
        <Intro
          loaded={loaded}
          music={music}
          sound={sound}
          enter={() => useWorld.setState({ entered: true })}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
