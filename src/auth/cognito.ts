import { Amplify } from "aws-amplify";
import {
  signUp,
  signIn,
  confirmSignUp,
  resendSignUpCode,
  resetPassword,
  confirmResetPassword,
  fetchAuthSession,
  signOut,
} from "aws-amplify/auth";
import { cognitoUserPoolsTokenProvider } from "aws-amplify/auth/cognito";
import { sessionStorage as tabStorage } from "aws-amplify/utils";

const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID?.trim();
const userPoolClientId = import.meta.env.VITE_COGNITO_CLIENT_ID?.trim();
export const configured = Boolean(
  /^[a-z0-9-]+-\d+_[\w]+$/.test(userPoolId || "") &&
  /^[a-z0-9]{1,128}$/i.test(userPoolClientId || ""),
);
if (configured) {
  Amplify.configure({
    Auth: {
      Cognito: { userPoolId, userPoolClientId, loginWith: { email: true } },
    },
  });
  cognitoUserPoolsTokenProvider.setKeyValueStorage(tabStorage);
}
export type Profile = { id: string; name: string; email: string };
export async function session(): Promise<Profile | null> {
  if (!configured) return null;
  const tokens = (await fetchAuthSession()).tokens;
  const claims = tokens?.idToken?.payload;
  if (
    !claims?.sub ||
    !tokens?.accessToken ||
    Number(tokens.accessToken.payload.exp) * 1000 <= Date.now()
  )
    return null;
  return {
    id: claims.sub,
    name: String(claims.name || "Explorer"),
    email: String(claims.email || ""),
  };
}
export async function register(
  username: string,
  password: string,
  name: string,
) {
  const result = await signUp({
    username,
    password,
    options: { userAttributes: { email: username, name } },
  });
  return result.isSignUpComplete;
}
export async function login(username: string, password: string) {
  const result = await signIn({
    username,
    password,
    options: { authFlowType: "USER_SRP_AUTH" },
  });
  if (result.nextStep.signInStep === "CONFIRM_SIGN_UP") return null;
  if (result.nextStep.signInStep === "RESET_PASSWORD")
    throw Error("Use Forgot password to reset your password first.");
  if (!result.isSignedIn)
    throw Error("This pool requires an unsupported sign-in challenge.");
  const user = await session();
  if (!user) throw Error("Unable to restore your session. Please try again.");
  return user;
}
export const verify = (username: string, confirmationCode: string) =>
  confirmSignUp({ username, confirmationCode });
export const resend = (username: string) => resendSignUpCode({ username });
export const requestReset = (username: string) => resetPassword({ username });
export const reset = (
  username: string,
  confirmationCode: string,
  newPassword: string,
) => confirmResetPassword({ username, confirmationCode, newPassword });
export const logout = () => signOut();

export async function identityToken() {
  const jwt = (await fetchAuthSession()).tokens?.idToken;
  if (!jwt) throw Error("Sign in again.");
  return jwt.toString();
}
