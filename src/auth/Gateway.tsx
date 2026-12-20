import { openClubs } from "./../clubs/Clubs";
import { FinishProfile } from "./ProfileFields";
import { Rooms } from "../rooms/Rooms";
import { DoorOpen, Snowflake } from "lucide-react";
import { Weather } from "../intro/Intro";
import { Account } from "./Account";
import { Wardrobe } from "./Wardrobe";
import type { useEntry } from "./useEntry";
import "./gateway.css";

export function Gateway({ entry }: { entry: ReturnType<typeof useEntry> }) {
  const { page, show, profile, coat, change, login, leave, open, message } =
    entry;
  return (
    <>
      <div className="intro" aria-hidden>
        <Weather />
      </div>
      <section className="gateway">
        <div className="glass" key={page}>
          <div className="lights" aria-hidden>
            {Array.from({ length: 13 }, (_, i) => (
              <i
                key={i}
                style={{ marginTop: Math.sin((Math.PI * i) / 12) * 21 }}
              />
            ))}
          </div>
          <div className="brand">
            <Snowflake size={17} /> FestiveVerse
          </div>
          {page === "checking" ? (
            <div role="status" className="restoring">
              <Snowflake size={40} aria-hidden />
              <h2>Opening the village</h2>
              <p>Checking your session…</p>
            </div>
          ) : !profile ? (
            <Account
              onLogin={login}
              visit={() => show("guest")}
              back={() => show("title")}
              message={message}
            />
          ) : profile.needsProfile ? (
            <FinishProfile name={profile.name} login={login} leave={leave} />
          ) : (
            <>
              <h2>
                {page === "avatar" ? "Choose your look" : "Celebration lobby"}
              </h2>
              {profile.username ? (
                <button
                  className="profileLink"
                  aria-label="Open my profile"
                  onClick={() => entry.viewProfile(profile.id)}
                >
                  {profile.picture && (
                    <img alt="" width="32" height="32" src={profile.picture} />
                  )}
                  {profile.name} · @{profile.username}
                </button>
              ) : (
                <strong>{profile.name}</strong>
              )}
              {page === "avatar" ? (
                <>
                  <Wardrobe coat={coat} change={change} />
                  {message && <p role="alert">{message}</p>}
                  <button
                    className="primary"
                    disabled={entry.saving}
                    onClick={entry.continueToLobby}
                  >
                    Continue
                  </button>
                </>
              ) : (
                <>
                  <button
                    disabled={!!entry.rooms.room}
                    onClick={() => show("avatar")}
                  >
                    {coat} coat · Change outfit
                  </button>
                  <button className="primary" onClick={() => open("game")}>
                    <DoorOpen />
                    Enter Village
                  </button>
                  {import.meta.env.VITE_BACKEND !== "aws" && (
                    <button onClick={() => openClubs()}>My Clubs</button>
                  )}
                  <Rooms state={entry.rooms} />
                </>
              )}
              <button onClick={leave}>Sign out</button>
            </>
          )}
        </div>
      </section>
    </>
  );
}
