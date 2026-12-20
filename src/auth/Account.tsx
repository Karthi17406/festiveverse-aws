import { ProfileFields } from "./ProfileFields";
import { useState } from "react";
import * as auth from "./service";
const local =
  import.meta.env.VITE_BACKEND !== "aws" &&
  import.meta.env.VITE_BACKEND !== "hosted";
const titles = {
  login: "Sign in",
  register: "Create account",
  verify: "Verify email",
  forgot: "Forgot password",
  reset: "Reset password",
};
type Mode = keyof typeof titles;
export function Account({
  visit,
  onLogin,
  back,
  message,
}: {
  visit: () => void;
  onLogin: (user: auth.Profile) => void;
  back: () => void;
  message: string;
}) {
  const [processing, process] = useState(false);
  const [mode, setMode] = useState<Mode>("login"),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(message),
    [note, setNote] = useState("");
  const code = mode === "verify" || mode === "reset",
    newPassword = mode === "register" || mode === "reset";
  function go(next: Mode, text = "") {
    setMode(next);
    setError("");
    setNote(text);
  }
  async function run(action: () => Promise<void>) {
    if (busy || processing || !auth.configured) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await action();
    } catch (e) {
      if (e instanceof Error && e.name === "UserNotConfirmedException")
        go("verify");
      else
        setError(
          e instanceof Error ? e.message : "Connection failed. Try again.",
        );
    } finally {
      setBusy(false);
    }
  }
  function authenticated(user: auth.Profile) {
    try {
      localStorage.setItem("fv-signin", String(Date.now()));
    } catch {
      /* Storage disabled */
    }
    onLogin(user);
  }
  async function submit(data: FormData) {
    const value = (key: string) => String(data.get(key) || "");
    const username = email.trim(),
      password = value("password"),
      pin = value("code").trim();
    switch (mode) {
      case "login": {
        const user = await auth.login(username, password);
        if (user) authenticated(user);
        else go("verify");
        break;
      }
      case "register": {
        const name = value("name").trim();
        if (!name) throw Error("Enter a display name.");
        if (
          await auth.register(
            username,
            password,
            name,
            value("username").trim(),
            {
              avatar: value("avatar"),
              picture: value("picture"),
              bio: value("bio"),
              private: value("visibility") === "private",
            },
          )
        ) {
          try {
            const user = await auth.login(username, password);
            if (user) authenticated(user);
            else go("verify", "Check your email for the verification code.");
          } catch {
            go("login", "Account created. Sign in to continue.");
          }
        } else go("verify", "Check your email for the verification code.");
        break;
      }
      case "verify":
        const verified = await auth.verify(username, pin);
        if (verified) authenticated(verified);
        else go("login", "Email verified. Sign in to continue.");
        break;
      case "forgot":
        await auth.requestReset(username);
        go(
          "reset",
          local
            ? "Read the reset code in the local server terminal."
            : "Check your email for a reset code.",
        );
        break;
      case "reset":
        await auth.reset(username, pin, password);
        go("login", "Password updated. Sign in to continue.");
    }
  }
  return (
    <>
      <h2>{titles[mode]}</h2>
      {mode === "login" && <p>Celebrate together, no matter where you are.</p>}
      {local && mode === "register" && (
        <small>Local test account · Use a unique test password.</small>
      )}
      {!auth.configured && (
        <p role="status">
          Sign-in is offline. Connect a Cognito user pool to enable accounts.
        </p>
      )}
      <form
        key={mode}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void run(() => submit(data));
        }}
      >
        <fieldset disabled={busy}>
          {mode === "register" && (
            <label>
              Display name
              <input
                name="name"
                autoComplete="nickname"
                required
                maxLength={28}
              />
            </label>
          )}
          {import.meta.env.VITE_BACKEND !== "aws" && mode === "register" && (
            <ProfileFields processing={process} />
          )}
          <label>
            Email address
            <input
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              required
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {code && (
            <label>
              Email code
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                required
              />
            </label>
          )}
          {(newPassword || mode === "login") && (
            <label>
              {newPassword ? "New password" : "Password"}
              <input
                name="password"
                type="password"
                required
                minLength={newPassword ? 12 : 1}
                autoComplete={newPassword ? "new-password" : "current-password"}
              />
              {newPassword && (
                <small>
                  12+ characters with uppercase, lowercase, number and symbol.
                </small>
              )}
            </label>
          )}
          {note && <p role="status">{note}</p>}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={!auth.configured || processing}>
            {busy
              ? "Please wait…"
              : mode === "forgot"
                ? "Send reset code"
                : titles[mode]}
          </button>
          {mode === "verify" && (
            <button
              type="button"
              disabled={!auth.configured}
              onClick={() =>
                run(async () => {
                  await auth.resend(email.trim());
                  setNote("New code sent.");
                })
              }
            >
              Resend code
            </button>
          )}
          {mode === "login" ? (
            <>
              <button type="button" onClick={() => go("register")}>
                Create account
              </button>
              <button className="visit" type="button" onClick={visit}>
                Look around as guest
              </button>
              <div className="links">
                <button type="button" onClick={() => go("forgot")}>
                  Forgot password?
                </button>
                {!local && (
                  <button type="button" onClick={() => go("verify")}>
                    Verify email
                  </button>
                )}
              </div>
              <button type="button" onClick={back}>
                Back to title
              </button>
            </>
          ) : (
            <button type="button" onClick={() => go("login")}>
              Back to sign in
            </button>
          )}
        </fieldset>
      </form>
    </>
  );
}
