export type Profile = import("./cognito").Profile & {
  username?: string;
  needsProfile?: boolean;
  picture?: string;
  avatar?: import("../world/outfit").Coat;
  bio?: string;
  private?: boolean;
  created?: number;
  coat?: import("../world/outfit").Coat;
};
const cloud = import.meta.env.VITE_BACKEND === "aws";
const remote = () => import("./cognito");
let access = "",
  expires = 0,
  owner = "";
let pending: Promise<Profile | null> | undefined;
let generation = 0;
function accept(
  data: {
    user: Profile;
    access: string;
    expires: number;
    serverTime: number;
  } | null,
) {
  if (!data || (owner && data.user.id !== owner)) {
    access = "";
    expires = 0;
    if (owner) window.dispatchEvent(new Event("session-ended"));
    return null;
  }
  owner = data.user.id;
  access = data.access;
  expires = Date.now() + (data.expires - data.serverTime) * 1000;
  return data.user;
}
export const configured =
  !cloud ||
  !!(
    import.meta.env.VITE_COGNITO_USER_POOL_ID &&
    import.meta.env.VITE_COGNITO_CLIENT_ID
  );
async function call(op: string, fields: Record<string, unknown> = {}) {
  const response = await fetch("/local/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: access,
    },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ op, ...fields }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
export async function session(): Promise<Profile | null> {
  if (cloud) return (await remote()).session();
  const current = generation;
  return (pending ??= call("session")
    .then((data) => (current === generation ? accept(data) : null))
    .finally(() => {
      if (current === generation) pending = undefined;
    }));
}
export async function identityToken() {
  if (cloud) return (await remote()).identityToken();
  if (!owner) throw Error("Sign in first.");
  if (Date.now() + 5000 >= expires) await session();
  if (!access) throw Error("Session expired.");
  return access;
}
export async function login(
  email: string,
  password: string,
): Promise<Profile | null> {
  if (cloud) return (await remote()).login(email, password);
  const data = await call("login", { email, password });
  generation++;
  pending = undefined;
  return accept(data);
}
export const availability = (username: string) =>
  call("availability", { username });
export const completeProfile = (username: string): Promise<Profile> =>
  identityToken().then(() => call("completeProfile", { username }));
export async function register(
  email: string,
  password: string,
  name: string,
  username: string,
  fields: { avatar: string; bio: string; picture: string; private: boolean },
) {
  return cloud
    ? (await remote()).register(email, password, name)
    : call("register", { email, password, name, username, ...fields });
}
export async function logout() {
  if (cloud) return (await remote()).logout();
  generation++;
  pending = undefined;
  await call("logout", { id: owner });
  access = owner = "";
  expires = 0;
}
export async function requestReset(email: string) {
  return cloud
    ? (await remote()).requestReset(email)
    : call("forgot", { email });
}
export async function reset(email: string, code: string, password: string) {
  return cloud
    ? (await remote()).reset(email, code, password)
    : call("reset", { email, password, code });
}
export async function verify(email: string, code: string) {
  if (cloud) return (await remote()).verify(email, code);
}
export async function resend(email: string) {
  if (cloud) return (await remote()).resend(email);
}
