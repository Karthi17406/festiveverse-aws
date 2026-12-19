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
const key = "festiveverse-local";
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
      Authorization: sessionStorage.getItem(key) || "",
    },
    body: JSON.stringify({ op, ...fields }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
export async function session(): Promise<Profile | null> {
  return cloud
    ? (await remote()).session()
    : sessionStorage.getItem(key)
      ? call("session")
      : null;
}
export async function identityToken() {
  return cloud
    ? (await remote()).identityToken()
    : sessionStorage.getItem(key) || "";
}
export async function login(
  email: string,
  password: string,
): Promise<Profile | null> {
  if (cloud) return (await remote()).login(email, password);
  const { user, token } = await call("login", { email, password });
  sessionStorage.setItem(key, token);
  return user;
}
export const availability = (username: string) =>
  call("availability", { username });
export const completeProfile = (username: string): Promise<Profile> =>
  call("completeProfile", { username });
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
  try {
    await call("logout");
  } finally {
    sessionStorage.removeItem(key);
  }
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
