import { useEffect, useState, useRef } from "react";
import { useProgress } from "@react-three/drei";
import { postcard } from "./postcard";
import "@fontsource/mountains-of-christmas/latin-700.css";
import "@fontsource/alegreya/latin-500-italic.css";
import "@fontsource/fredoka/latin-500.css";
import "@fontsource/fredoka/latin-600.css";
import "./intro.css";

type InstallEvent = Event & { prompt: () => Promise<void> };
let install: InstallEvent | undefined;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  install = e as InstallEvent;
});

export function Weather() {
  const backdrop = useRef<HTMLCanvasElement>(null!),
    flakes = useRef<HTMLCanvasElement>(null!);
  useEffect(() => {
    const canvas = flakes.current,
      ctx = canvas.getContext("2d")!;
    const particles = Array.from({ length: 270 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() ** 2,
    }));
    let id = 0,
      last = 0;
    function resize() {
      postcard(backdrop.current);
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
    }
    resize();
    function draw(now: number) {
      id = requestAnimationFrame(draw);
      if (now - last < 32) return;
      last = now;
      const t = now / 1000,
        w = canvas.width,
        h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (let layer = 0; layer < 2; layer++) {
        const step = w / 420;
        for (let i = 0; i < 420; i++) {
          const a = (i / 420) * 8 + 0.16 * t + layer * 2;
          const y =
            h *
            (0.33 +
              layer * 0.13 +
              0.031 * Math.sin(a * 1.4) +
              0.014 * Math.sin(4 * a + 0.4 * Math.sin(a * 5 + t * 0.2)) +
              0.006 * Math.cos(9 * a));
          const g = ctx.createLinearGradient(0, y - h * 0.2, 0, y + 8);
          const power =
            (0.16 +
              0.083 * Math.cos(a * 1.8) +
              0.036 * Math.cos(a * 34 + t * 0.34) +
              0.024 * Math.sin(61 * a)) *
            (layer === 0 ? 0.56 : 1);
          g.addColorStop(0, "transparent");
          g.addColorStop(0.69, `rgba(73,221,194,${power * 0.42})`);
          g.addColorStop(0.935, `rgba(110,250,191,${power})`);
          g.addColorStop(1, "transparent");
          ctx.fillStyle = g;
          ctx.fillRect(i * step, y - h * 0.2, step + 0.07, h * 0.2 + 8);
        }
      }
      ctx.globalCompositeOperation = "source-over";
      for (const f of particles) {
        ctx.fillStyle = `rgba(247,250,255,${0.25 + f.r * 0.62})`;
        ctx.beginPath();
        ctx.arc(
          w * f.x + 12 * Math.sin(t * 0.43 + f.y * 40),
          (f.y * h + t * (9 + f.r * 32)) % h,
          0.56 + f.r * 1.92,
          0,
          7,
        );
        ctx.fill();
      }
    }
    draw(40);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(id);
    };
  }, []);
  return (
    <>
      <canvas ref={backdrop} />
      <canvas ref={flakes} />
    </>
  );
}
function Strand({ progress }: { progress: number }) {
  return (
    <svg className="strand" viewBox="0 0 360 58" aria-hidden>
      <path
        fill="none"
        stroke="#1a3022"
        strokeWidth="2"
        d="M10 4Q95 66 180 4Q265 66 350 4"
      />
      {Array.from({ length: 22 }, (_, i) => {
        const t = ((i % 11) + 0.5) / 11,
          x = 10 + (i > 10 ? 170 : 0) + 170 * t,
          y = 4 + 124 * t * (1 - t);
        const color = ["#ff4040", "#51baff", "#ffcf4d", "#fff3b3", "#6cce75"][
          i % 5
        ];
        const active = (i + 0.5) / 22 <= progress / 100;
        return (
          <g
            key={i}
            transform={`translate(${x} ${y}) rotate(${(t - 0.5) * 86})`}
          >
            <rect x="-2.3" y="-1" width="4.6" height="6" fill="#263c2a" />
            <ellipse
              cy="9.5"
              rx="4.6"
              ry="7"
              fill={color}
              style={{
                opacity: active ? 0.95 : 0.22,
                filter: active
                  ? `drop-shadow(0 0 4px ${color})`
                  : "brightness(.38)",
              }}
            />
          </g>
        );
      })}
    </svg>
  );
}
export function Intro({
  loaded,
  enter,
  music,
  sound,
}: {
  loaded: boolean;
  enter: () => void;
  music: boolean;
  sound: () => void;
}) {
  const { progress, active } = useProgress();
  const [value, show] = useState(0),
    [help, set] = useState(false);
  const current = useRef(0);
  const ready = loaded && !active;
  useEffect(() => {
    const target = ready ? 100 : Math.min(95, progress * 0.95);
    const started = performance.now();
    let id = 0;
    const startValue = current.current;
    function tick(now: number) {
      const next = Math.max(
        startValue,
        Math.min(target, startValue + Math.floor((now - started) / 12)),
      );
      current.current = next;
      show(next);
      if (next < target) id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [progress, ready]);
  return (
    <div className="intro">
      <Weather />
      <div className="spark">✦</div>
      <h1>The Christmas Village</h1>
      <p>
        Lights, snow and the smell of
        <br /> cookies. For everyone, free.
      </p>
      <div
        className={"loader " + (ready && value === 100 ? "done" : "")}
        role="status"
      >
        Decorating the village ... {Math.floor(value)} %
      </div>
      <Strand progress={value} />
      <button
        className="enter"
        onClick={enter}
        disabled={!ready || value < 100}
      >
        Enter
      </button>
      <button
        className="listen"
        aria-label={music ? "Mute music" : "Play music"}
        onClick={sound}
      >
        {music ? "Music on · Tap to mute" : "With music, best with sound on"}
      </button>
      <div className="install">
        <button
          onClick={() => {
            if (install) {
              void install.prompt();
              install = undefined;
            } else set(!help);
          }}
        >
          Install as app
        </button>{" "}
        Starts faster, full screen
      </div>
      {help && (
        <div className="installHelp" role="dialog">
          In Chrome, open the browser menu and choose “Cast, save, and share” →
          “Install page as app”. In Safari, choose “Add to Dock” or “Add to Home
          Screen”.<button onClick={() => set(false)}>Close</button>
        </div>
      )}
    </div>
  );
}
