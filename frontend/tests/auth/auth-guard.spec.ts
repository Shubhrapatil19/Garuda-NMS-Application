import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - Auth Route Guard & Session Hydration", () => {
  test("redirects unauthenticated user from /dashboard to /login with callbackUrl", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fdashboard/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    assertNoPageErrors();
  });

  test("redirects unauthenticated user from /sites-insights to /login", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/sites-insights");

    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fsites-insights/);
    assertNoPageErrors();
  });

  test("allows authenticated session into /dashboard and renders user profile", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await injectAuthSession(page, {
      name: "agrclasses45",
      username: "agrclasses45@gmail.com",
      role: "Network Engineer",
      organization: "Garuda Internal Engineers",
    });

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole("heading", { name: "Operations Dashboard" })
    ).toBeVisible();
    await expect(page.getByText("agrclasses45").first()).toBeVisible();
    assertNoPageErrors();
  });
});
