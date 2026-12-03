import { apiUrl } from "../../../lib/config";

type Credentials = {
  email: string;
  password: string;
};

function isAccessTokenResponse(
  value: unknown,
): value is { access_token: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "access_token" in value &&
    typeof value.access_token === "string"
  );
}

function throwAuthError(status: number, registering: boolean): never {
  if (status === 400) {
    throw new Error(
      registering
        ? "An account with this email may already exist."
        : "Email or password is incorrect.",
    );
  }
  if (status === 422) {
    throw new Error("Please check your email, username, and password.");
  }
  throw new Error("Authentication is temporarily unavailable. Please try again.");
}

export async function registerUser(
  username: string,
  credentials: Credentials,
): Promise<string> {
  const response = await fetch(apiUrl("/auth/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, ...credentials }),
  });
  if (!response.ok) throwAuthError(response.status, true);

  return loginUser(credentials);
}

export async function loginUser({
  email,
  password,
}: Credentials): Promise<string> {
  const response = await fetch(apiUrl("/auth/jwt/login"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: email, password }),
  });
  if (!response.ok) throwAuthError(response.status, false);

  const result: unknown = await response.json();
  if (!isAccessTokenResponse(result)) {
    throw new Error("The authentication server returned an invalid response.");
  }
  return result.access_token;
}
