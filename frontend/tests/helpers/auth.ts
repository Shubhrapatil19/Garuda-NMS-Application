import { Page, expect } from "@playwright/test";

export type TestUserRole = "Network Engineer" | "Administrator";

export interface MockUserSessionOptions {
  id?: string;
  username?: string;
  name?: string;
  initials?: string;
  role?: TestUserRole | string;
  organization?: string;
  token?: string;
}

function createMockJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url"
  );
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.mock-signature`;
}

/**
 * Injects an authenticated tab-isolated session into sessionStorage
 * matching Garuda NMS's authService storage contract.
 */
export async function injectAuthSession(
  page: Page,
  options: MockUserSessionOptions = {}
): Promise<void> {
  const role = options.role || "Network Engineer";
  const username = options.username || "agrclasses45@gmail.com";
  const name = options.name || "agrclasses45";
  const organization = options.organization || "Garuda Internal Engineers";

  const token =
    options.token ||
    createMockJwt({
      sub: options.id || "usr-e2e-01",
      email: username,
      organization,
      roles: [role],
    });

  const userSession = {
    id: options.id || "usr-e2e-01",
    username,
    name,
    initials: options.initials || name.slice(0, 2).toUpperCase(),
    role,
    organization,
    status: "online",
    token,
  };

  await page.addInitScript(
    ({ sessionJson, authToken }) => {
      sessionStorage.setItem("garuda_auth_user", sessionJson);
      sessionStorage.setItem("garuda_auth_token", authToken);
    },
    {
      sessionJson: JSON.stringify(userSession),
      authToken: token,
    }
  );
}

/**
 * Attaches an uncaught pageerror listener to catch runtime crashes on any route.
 */
export function trackPageErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on("pageerror", (err) => {
    errors.push(err.message || String(err));
  });

  return () => {
    expect(
      errors,
      `Unexpected runtime page errors: ${errors.join(" | ")}`
    ).toEqual([]);
  };
}
