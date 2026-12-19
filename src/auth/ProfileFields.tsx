import { useState, useEffect } from "react";
import * as service from "./service";
import { coats } from "../world/outfit";
import { thumbnail } from "./thumbnail";

export function Username() {
  const [value, change] = useState(""),
    [hint, report] = useState("");
  useEffect(() => {
    report("");
    if (!value) return;
    if (!/^[a-z0-9_]{3,40}$/i.test(value)) {
      report("Use 3–40 letters, numbers or underscores.");
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        await service.availability(value);
        if (active) report("Username available");
      } catch (error) {
        if (active)
          report(
            error instanceof Error ? error.message : "Unable to check username",
          );
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value]);
  return (
    <label>
      Username
      <input
        name="username"
        autoComplete="username"
        placeholder="e.g. karthi_25"
        required
        autoCapitalize="none"
        spellCheck={false}
        maxLength={40}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      <small aria-live="polite">
        {hint || "3–40 letters, numbers or underscores"}
      </small>
    </label>
  );
}
export function ProfileFields({
  processing,
}: {
  processing: (v: boolean) => void;
}) {
  const [picture, set] = useState(""),
    [error, report] = useState("");
  return (
    <>
      <Username />
      <label>
        Avatar color
        <select name="avatar">
          {Object.keys(coats).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Profile photo (optional)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0];
            report("");
            set("");
            if (!file) return;
            processing(true);
            try {
              set(await thumbnail(file));
            } catch {
              report("Use a JPEG, PNG or WebP photo under 8 MB.");
            } finally {
              processing(false);
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {picture && (
        <img alt="Profile preview" width="60" height="60" src={picture} />
      )}
      <input type="hidden" name="picture" value={picture} />
      <label>
        Bio (optional)
        <textarea name="bio" maxLength={160} placeholder="A little about you" />
      </label>
      <label>
        Profile visibility
        <select name="visibility">
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
      </label>
    </>
  );
}
export function FinishProfile({
  login,
  leave,
  name,
}: {
  login: (p: service.Profile) => void;
  leave: () => void;
  name: string;
}) {
  const [busy, wait] = useState(false),
    [error, report] = useState("");
  return (
    <>
      <h2>Finish your FestiveVerse profile</h2>
      <p>
        Welcome back, {name}. Add a username to your existing account. Your
        wishes and gifts are saved.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const value = String(
            new FormData(e.currentTarget).get("username") || "",
          );
          wait(true);
          try {
            login(await service.completeProfile(value));
          } catch (e) {
            report((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <Username />
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          Save username
        </button>
      </form>
      <button onClick={leave} disabled={busy}>
        Sign out
      </button>
    </>
  );
}
