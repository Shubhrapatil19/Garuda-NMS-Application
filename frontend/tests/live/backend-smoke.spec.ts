import { test, expect } from "@playwright/test";
import { trackPageErrors } from "../helpers/auth";

const LIVE_EMAIL = process.env.E2E_EMAIL?.trim() || "";
const LIVE_PASSWORD = process.env.E2E_PASSWORD || "";
const LIVE_ORG = process.env.E2E_ORG?.trim() || "Garuda Internal Engineers";

test.describe("Garuda NMS - Live Backend E2E Smoke (Opt-In)", () => {
  test.skip(
    !LIVE_EMAIL || !LIVE_PASSWORD,
    "Set E2E_EMAIL and E2E_PASSWORD env vars to run live backend E2E smoke tests."
  );

  test("logs in against real backend and traverses core pages without runtime errors", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.goto("/login");

    // Wait for real organizations list from backend
    const orgButton = page.locator("#org-select-button");
    await expect(orgButton).not.toContainText("Loading organizations...", {
      timeout: 15000,
    });

    // Select the target organization if it isn't already selected
    const currentOrgLabel = (await orgButton.textContent()) || "";
    if (!currentOrgLabel.toLowerCase().includes(LIVE_ORG.toLowerCase())) {
      await orgButton.click();
      const orgSearch = page.getByPlaceholder(
        "Search organization by name, code or domain..."
      );
      await orgSearch.fill(LIVE_ORG);
      const matchingOrg = page.getByRole("button", {
        name: new RegExp(LIVE_ORG, "i"),
      });
      await expect(matchingOrg.first()).toBeVisible({ timeout: 5000 });
      await matchingOrg.first().click();
    }

    await page.locator("#login-username").fill(LIVE_EMAIL);
    await page.locator("#login-password").fill(LIVE_PASSWORD);
    await page.getByRole("button", { name: "Sign in to console" }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
    await expect(
      page.getByRole("heading", { name: "Operations Dashboard" })
    ).toBeVisible();

    const sidebar = page.getByLabel("Main Sidebar Navigation");
    await sidebar
      .getByRole("button", { name: "Sites insights", exact: true })
      .click();
    await expect(page).toHaveURL(/\/sites-insights/);

    await sidebar
      .getByRole("button", { name: "Alert engine", exact: true })
      .click();
    await expect(page).toHaveURL(/\/alert-engine/);

    assertNoPageErrors();
  });
});
