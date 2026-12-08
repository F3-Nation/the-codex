"use server";

import { AuthClient, type AuthClientConfig } from "f3-nation-auth-sdk";
import {
  currentAdminEmail,
  endAdminSession,
  startAdminSession,
} from "@/lib/adminSession";
import { recordAdminSignIn } from "@/lib/admins";
import { isAdminEmail } from "@/lib/api";

interface OauthClient {
  CLIENT_ID: string;
  REDIRECT_URI: string;
  AUTH_SERVER_URL: string;
}

export type AdminSignInResult =
  | { ok: true; user: { sub: string; name?: string; email: string } }
  | { ok: false; error: string };

// Create AuthClient configuration from environment variables
// This client only knows about itself - no other client secrets needed
const authConfig: AuthClientConfig = {
  client: {
    CLIENT_ID: process.env.OAUTH_CLIENT_ID || "",
    CLIENT_SECRET: process.env.OAUTH_CLIENT_SECRET || "",
    REDIRECT_URI: process.env.OAUTH_REDIRECT_URI || "",
    AUTH_SERVER_URL: process.env.AUTH_PROVIDER_URL || "",
  },
};

// Create AuthClient instance
const authClient = new AuthClient(authConfig);

export async function getOAuthConfig(): Promise<OauthClient> {
  return authClient.getOAuthConfig();
}

async function getUserInfo(accessToken: string) {
  const authServerUrl = authConfig.client.AUTH_SERVER_URL;
  if (!authServerUrl) {
    throw new Error("Auth server URL is not configured");
  }

  const response = await fetch(`${authServerUrl}/api/oauth/userinfo`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let errorDetail = "Failed to fetch user info";
    try {
      const body = await response.json();
      errorDetail =
        body.error_description ||
        body.error ||
        body.message ||
        `${response.status} ${response.statusText}`;
    } catch {
      // Ignore JSON parsing error and use the default message
    }

    throw new Error(errorDetail);
  }

  return response.json();
}

// The email comes from the auth server for the code being exchanged, never
// from the browser.
export async function signInAdmin(code: string): Promise<AdminSignInResult> {
  const tokenData = await authClient.exchangeCodeForToken({ code });
  const user = await getUserInfo(tokenData.access_token as string);

  if (!user?.email) {
    return {
      ok: false,
      error:
        "Unable to determine the authenticated email address. Please log in again.",
    };
  }
  if (!(await isAdminEmail(user.email))) {
    return {
      ok: false,
      error:
        "You do not have admin access. Please contact the Codex team if you believe this is a mistake.",
    };
  }

  await startAdminSession(user.email);
  await recordAdminSignIn(user.email, user.name);
  return {
    ok: true,
    user: { sub: user.sub, name: user.name, email: user.email },
  };
}

export async function getSignedInAdminEmail(): Promise<string | null> {
  return currentAdminEmail();
}

export async function signOutAdmin(): Promise<void> {
  await endAdminSession();
}
