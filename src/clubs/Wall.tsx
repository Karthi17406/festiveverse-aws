import { useState } from "react";
import { Player, Upload, useFile, type Track } from "./Music";
import type { Club, Run } from "./Clubs";
type Props = { c: Club; id: string; run: Run };
function Memory({ m, c, id, run }: Props & { m: Track }) {
  const src = useFile(m.id, c.id),
    video = m.type.startsWith("video/");
  return (
    <article>
      {src === "error"
        ? "Unavailable"
        : src &&
          (video ? (
            <video controls playsInline src={src} />
          ) : (
            <img loading="lazy" src={src} alt={m.name} />
          ))}
      <p>{m.name}</p>
      <small>
        @{m.by} · {new Date(m.at).toLocaleDateString()}
      </small>
      <div className="clubLine">
        {["❤️", "🎉", "😂"].map((emoji) => (
          <button
            key={emoji}
            onClick={() => run("react", { key: m.id, emoji })}
          >
            {emoji}{" "}
            {Object.values(m.reactions || {}).filter((r) => r === emoji)
              .length || ""}
          </button>
        ))}
        {video && (
          <button
            onClick={() =>
              run("watch", {
                key: m.id,
                rev: c.watch?.rev || 0,
                position: 0,
                playing: true,
              })
            }
          >
            Watch together
          </button>
        )}
        {m.owner === id && (
          <button
            onClick={() =>
              confirm("Delete memory?") && run("erase", { key: m.id })
            }
          >
            Delete
          </button>
        )}
      </div>
    </article>
  );
}
export function Wall({
  c,
  id,
  run,
  snapshot,
  clear,
}: Props & { snapshot?: File; clear: () => void }) {
  const [count, more] = useState(5);
  return (
    <>
      <Player c={c} id={id} run={run} video />
      <details open={!!snapshot}>
        <summary>
          {snapshot ? "Share screenshot" : "Share photo or video"}
        </summary>
        <Upload room={c.id} snapshot={snapshot} done={clear} />
        {snapshot && <button onClick={clear}>Discard</button>}
      </details>
      <h3>Memory Wall</h3>
      {c.wall?.slice(0, count).map((m) => (
        <Memory key={m.id} m={m} c={c} id={id} run={run} />
      ))}
      {(c.wall?.length || 0) > count && (
        <button onClick={() => more(count + 5)}>Older memories</button>
      )}
    </>
  );
}
export function Chat({ c, run }: Props) {
  return (
    <>
      <form
        className="clubLine"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          void run("chat", { text: new FormData(f).get("text") });
          f.reset();
        }}
      >
        <input
          name="text"
          placeholder="Message club"
          required
          maxLength={500}
        />
        <button>Send</button>
      </form>
      {c.feed.map((m, i) => (
        <div key={m.at + "-" + i} className="clubEvent">
          {m.text}
          <small>{new Date(m.at).toLocaleString()}</small>
        </div>
      ))}
    </>
  );
}
