import { useState, useEffect, useRef } from "react";
import { post, type Member } from "../rooms/useRooms";
import type { Social } from "../rooms/Activities";
import { coats } from "../world/outfit";
import { availableGames, games, type Game, type Tournament } from "./model";

type Send = (data: object) => Promise<void>;
export function Setup({
  game,
  close,
  send,
  error,
}: {
  game: Game;
  close: () => void;
  send: Send;
  error: string;
}) {
  const [selected, select] = useState(game);
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, pick] = useState("Friendly Stakes"),
    [amount, set] = useState("5");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="frostSetup"
      ref={dialog}
      onCancel={close}
      aria-label="Challenge Mode"
    >
      <small>CHALLENGE MODE · 90 SECONDS</small>
      <h2>Choose a challenge</h2>
      <p>
        <label>
          Game{" "}
          <select
            value={selected}
            onChange={(e) => select(e.target.value as Game)}
          >
            {availableGames.map((g) => (
              <option key={g} value={g}>
                {games[g].name}
              </option>
            ))}
          </select>
        </label>
      </p>
      {["Friendly Stakes", "Truth or Dare"].map((x) => (
        <button key={x} aria-pressed={mode === x} onClick={() => pick(x)}>
          {x}
        </button>
      ))}
      {mode === "Friendly Stakes" ? (
        <>
          <p>
            One winner earns virtual Snow Coins. No deductions or cash value.
          </p>
          <label>
            Virtual Snow Coins{" "}
            <input
              type="number"
              min="1"
              max="100"
              value={amount}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        </>
      ) : (
        <p>
          Each player chooses Truth or Dare. The winner sends individual prompts
          in the call. Anyone can skip.
        </p>
      )}
      <p>
        Everyone in the room is invited. Only players who agree will compete.
      </p>
      {error && <p role="alert">{error}</p>}
      <button
        className="icePrimary"
        disabled={
          mode === "Friendly Stakes" &&
          (!Number.isInteger(+amount) || +amount < 1 || +amount > 100)
        }
        onClick={() =>
          send({
            game: selected,
            action: "invite",
            challenge: mode,
            amount: +amount,
          })
        }
      >
        Invite everyone
      </button>
      <button onClick={close}>Cancel</button>
    </dialog>
  );
}

function promptStatus(t: Tournament, id: string) {
  const prompt = t.prompts[id],
    response = t.responses[id];
  return prompt
    ? prompt + " · " + (response || "Pending")
    : response || "Awaiting prompt";
}

type Identity = { username: string; picture: string };
function Face({ m, profile }: { m: Member; profile?: Identity }) {
  return profile?.picture ? (
    <img
      className="frostFace"
      alt={m.name + " profile picture"}
      referrerPolicy="no-referrer"
      src={profile.picture}
    />
  ) : (
    <i className="frostFace" style={{ background: coats[m.coat] }}>
      {m.name[0]}
    </i>
  );
}
export function Standings({
  s,
  t,
  send,
}: {
  s: Social;
  t: Tournament;
  send: Send;
}) {
  const room = s.room!,
    id = s.id!;
  const [profiles, set] = useState<Record<string, Identity>>({});
  const ids = room.members.map((m) => m.id).join(",");
  useEffect(() => {
    let live = true;
    for (const m of room.members)
      void post("arenaProfile", { code: room.code, target: m.id })
        .then((p) => {
          if (live) set((old) => ({ ...old, [m.id]: p }));
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [ids, room.code]);
  const rows = room.members
    .map((m) => {
      const run = t.runs[m.id],
        previous =
          !t.start && !t.done && t.eligible?.includes(m.id)
            ? undefined
            : t.prior?.[m.id];
      const score = run?.score ?? previous?.score ?? -1;
      const round = run ? t.round : (previous?.round ?? 0);
      return { ...m, run, score, round, result: run ?? previous };
    })
    .sort((a, b) => b.round - a.round || b.score - a.score);
  const solo = t.winners?.length === 1 ? t.winners[0] : undefined;
  const winner = rows.find((m) => m.id === solo);
  const social = t.challenge === "Truth or Dare";
  return (
    <div className="iceRanks">
      {winner && (
        <section className="frostWinner">
          <Face m={winner} profile={profiles[winner.id]} />
          <h2>🏆 {winner.name}</h2>
          <span>
            {profiles[winner.id]?.username &&
              "@" + profiles[winner.id].username}{" "}
            · {winner.score}
            {" points"}
          </span>
        </section>
      )}
      <b>{t.start ? "Official standings" : "Room members"}</b>
      {rows.map((m) => {
        const rank =
          rows.findIndex((x) => x.round === m.round && x.score === m.score) + 1;
        const accepted = t.votes[m.id];
        const status =
          m.run?.status ||
          (m.round
            ? "Completed"
            : accepted === false
              ? "Declined · Spectating"
              : t.start || t.done || (t.eligible && !t.eligible.includes(m.id))
                ? "Spectating"
                : accepted
                  ? "Accepted"
                  : "Awaiting reply");
        const task =
          solo &&
          social &&
          m.score >= 0 &&
          m.id !== solo &&
          !(t.eligible?.includes(m.id) && !m.run);
        return (
          <div key={m.id}>
            <span>{m.score >= 0 ? rank : "–"}</span>
            <Face m={m} profile={profiles[m.id]} />
            <span>
              {m.name}
              {id === m.id ? " · You" : ""}
              <small>
                {profiles[m.id] && "@" + profiles[m.id].username + " · "}
                {status}
                {m.online ? "" : " · Offline"}
                {m.round && t.round > 1 ? " · R" + m.round : ""}
                {t.choices?.[m.id] && " · " + t.choices[m.id]}
              </small>
            </span>
            <strong>
              {m.score >= 0 ? m.score : "–"}

              <small>
                Best {room.party?.frost?.[t.game]?.[m.id]?.best || 0}
              </small>
            </strong>
            {m.result?.original !== undefined && (
              <small className="scoreParts">
                Original {m.result.original}
                {t.game === "racers" ? " m" : ""} · Treasure bonus +
                {m.result.bonus} · Final {m.score} pts
              </small>
            )}
            {task && (
              <section className="frostPrompt">
                {promptStatus(t, m.id)}
                {id === solo && !t.prompts[m.id] && !t.responses[m.id] && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send({
                        action: "prompt",
                        target: m.id,
                        text: new FormData(e.currentTarget).get("prompt"),
                      });
                    }}
                  >
                    <input
                      aria-label={t.choices[m.id] + " for " + m.name}
                      name="prompt"
                      maxLength={100}
                      required
                      placeholder={"Friendly " + t.choices[m.id]}
                    />
                    <button>Share prompt</button>
                  </form>
                )}
                {id === m.id && !t.responses[id] && (
                  <Answer send={send} prompt={t.prompts[id]} />
                )}
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Answer({ send, prompt }: { send: Send; prompt?: string }) {
  return (
    <>
      {prompt && (
        <button onClick={() => send({ action: "complete" })}>
          Mark complete
        </button>
      )}
      <button onClick={() => send({ action: "skip" })}>Skip challenge</button>
    </>
  );
}
export function CallChallenges({ s }: { s: Social }) {
  const t = s.room?.party?.frost?.event;
  const [error, warn] = useState("");
  if (!t?.done || t.challenge !== "Truth or Dare" || t.winners?.length !== 1)
    return null;
  const send = async (data: object) => {
    try {
      await s.act("frost", { event: t.id, round: t.round, ...data });
      warn("");
    } catch (e) {
      warn((e as Error).message);
    }
  };
  return (
    <aside className="callChallenges">
      <b>Truth or Dare</b>
      {s
        .room!.members.filter(
          (m) =>
            m.id !== t.winners![0] &&
            (t.runs[m.id] || (t.prior[m.id] && !t.eligible?.includes(m.id))),
        )
        .map((m) => (
          <p key={m.id}>
            {m.name} · {t.choices[m.id]} · {promptStatus(t, m.id)}
            {s.id === m.id && !t.responses[m.id] && (
              <Answer send={send} prompt={t.prompts[m.id]} />
            )}
          </p>
        ))}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
