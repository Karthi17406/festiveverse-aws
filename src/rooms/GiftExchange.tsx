import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Gift, Moon, Sun, X } from "lucide-react";
import type { Social } from "./Activities";
import { Card, currencies, PickedGifts, useWonder, Wonder } from "./Wonder";

const tabs = ["Free Gift Exchange", "Secret Santa", "Picked Gifts"] as const;
export function GiftExchange({
  s,
  target,
  select,
}: {
  s: Social;
  target: string;
  select: (id: string) => void;
}) {
  const store = useWonder(s, false, !!target);
  const { data, busy, error, run } = store;
  const [tab, setTab] = useState<number>(0),
    [day, light] = useState(false);
  const [budget, amount] = useState(""),
    [currency, unit] = useState("INR");
  const room = s.room!,
    event = data?.santa,
    host = room.host === s.id;
  const dialog = useRef<HTMLDialogElement>(null);
  const mine = target === s.id;
  const person = room.members.find((m) => m.id === target);
  const list = data?.lists.find(
    (f) => f.id === (tab === 1 ? event?.assigned : person?.id),
  );
  const accepted = event?.accepted.includes(s.id!);
  const money = (n: number) => event?.currency + " " + (n / 100).toFixed(2);
  const open = (i: number) => {
    setTab(i);
    select(i === 1 ? "exchange" : s.id!);
  };
  useEffect(() => {
    if (!target) {
      setTab(0);
      return;
    }
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [!!target]);
  return (
    <>
      <button
        className="giftDock"
        title="Gift exchange"
        aria-label="Gift exchange"
        onClick={() => open(event ? 1 : 0)}
      >
        <Gift size={17} />
        {event && !event.drawn && !accepted
          ? "Secret Santa invite"
          : "WonderGift"}
      </button>
      {target &&
        createPortal(
          <dialog
            ref={dialog}
            className={"giftDrawer hud" + (day ? " daylight" : "")}
            aria-label="WonderGift"
            onCancel={() => select("")}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="exchangeHead">
              <Gift size={22} />
              <h2>WonderGift</h2>
              <button
                aria-label="Change gift theme"
                onClick={() => light(!day)}
              >
                {day ? <Moon /> : <Sun />}
              </button>
              <button aria-label="Close wishlist" onClick={() => select("")}>
                <X />
              </button>
            </div>
            <div className="exchangeTabs">
              {tabs.map((name, i) => (
                <button
                  key={name}
                  aria-pressed={tab === i}
                  onClick={() => open(i)}
                >
                  {name}
                </button>
              ))}
            </div>
            {!data && !error && <p>Loading gifts…</p>}
            {error && !(mine && tab === 0) && <p role="alert">{error}</p>}
            {tab === 0 && (
              <>
                <label>
                  Browse a wishlist
                  <select
                    value={person?.id || ""}
                    onChange={(e) => select(e.target.value)}
                  >
                    {room.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}'s Wishlist
                      </option>
                    ))}
                  </select>
                </label>
                {mine ? (
                  <Wonder store={store} initial="My Wishlist" mail={false} />
                ) : (
                  data &&
                  !list?.eligible && (
                    <p>
                      This wishlist is private. Only people with permission can
                      view it.
                    </p>
                  )
                )}
              </>
            )}
            {tab === 2 && <PickedGifts store={store} />}
            {tab === 1 &&
              data &&
              (!event ? (
                host ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run("createSanta", { budget, currency });
                    }}
                  >
                    <h3>Set a shared budget</h3>
                    <p>
                      Each giver can spend up to this amount across all their
                      picks.
                    </p>
                    <label>
                      Gift budget
                      <input
                        type="number"
                        min=".01"
                        max="99999999.99"
                        step=".01"
                        value={budget}
                        required
                        onChange={(e) => amount(e.target.value)}
                      />
                    </label>
                    <label>
                      Budget currency
                      <select
                        value={currency}
                        onChange={(e) => unit(e.target.value)}
                      >
                        {currencies.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <button className="pickAction" disabled={busy}>
                      Invite room
                    </button>
                  </form>
                ) : (
                  <p>The room host can start a Secret Santa exchange.</p>
                )
              ) : (
                <>
                  <h3>{money(event.budget)} per giver</h3>
                  {!event.drawn ? (
                    <>
                      <p>
                        Accept to share your private wishlist with one randomly
                        assigned giver until this exchange closes. Your
                        recipient is visible only to you.
                      </p>
                      <p>
                        {event.accepted.length} accepted ·{" "}
                        {room.members
                          .filter((m) => event.accepted.includes(m.id))
                          .map((m) => m.name)
                          .join(", ")}
                      </p>
                      <button
                        disabled={busy}
                        onClick={() =>
                          run("joinSanta", {
                            event: event.id,
                            accept: !accepted,
                          })
                        }
                      >
                        {accepted ? "Withdraw" : "Accept invitation"}
                      </button>
                      {host && (
                        <button
                          className="pickAction"
                          disabled={busy || event.accepted.length < 2}
                          onClick={() => run("drawSanta", { event: event.id })}
                        >
                          Draw recipients
                        </button>
                      )}
                    </>
                  ) : event.assigned ? (
                    <p>
                      Your private match · {money(event.remaining)} remaining
                    </p>
                  ) : (
                    <p>The draw is closed. You did not enter this exchange.</p>
                  )}
                  {host && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            "Close this exchange for everyone? Existing picks will stay in Picked Gifts.",
                          )
                        )
                          void run("closeSanta", { event: event.id });
                      }}
                    >
                      End exchange
                    </button>
                  )}
                </>
              ))}
            {list &&
              ((tab === 0 && list.eligible) ||
                (tab === 1 && event?.assigned === list.id)) && (
                <>
                  <div className="recipientLine">
                    {list.picture ? (
                      <img
                        src={list.picture}
                        alt={list.name + " profile picture"}
                      />
                    ) : (
                      <Gift />
                    )}
                    <h3>{list.name}'s Wishlist</h3>
                  </div>
                  {!list.items.length && <p>No wishes yet.</p>}
                  {list.items.map((w) => {
                    const cost = Math.round(
                      Number(w.price.replace(/^[₹$€£]\s*/, "")) * 100,
                    );
                    const fits =
                      tab !== 1 ||
                      (!!event &&
                        w.currency === event.currency &&
                        cost > 0 &&
                        cost <= event.remaining);
                    return (
                      <article key={w.id}>
                        <Card wish={w} />
                        {w.status !== "Available" ? (
                          <small>
                            {w.status === "Yours"
                              ? "Picked by you"
                              : "Unavailable"}
                          </small>
                        ) : !fits ? (
                          <small>
                            Outside the remaining budget or missing a price in{" "}
                            {event?.currency}
                          </small>
                        ) : (
                          <button
                            className="pickAction"
                            disabled={busy}
                            onClick={() => {
                              if (
                                confirm(
                                  "Pick " + w.name + " for " + list.name + "?",
                                )
                              )
                                void run("reserve", {
                                  to: list.id,
                                  item: w.id,
                                  version: list.version,
                                  event: tab === 1 ? event?.id : undefined,
                                });
                            }}
                          >
                            Pick Gift
                          </button>
                        )}
                      </article>
                    );
                  })}
                </>
              )}
          </dialog>,
          document.body,
        )}
    </>
  );
}
