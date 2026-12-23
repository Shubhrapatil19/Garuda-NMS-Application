import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - Operations Dashboard", () => {
  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page);
    await page.route("**/api/v1/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: {} }),
      });
    });
  });

  test("renders dashboard overview cards, health widgets, and triggers manual sync", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/dashboard");

    await expect(
      page.getByRole("heading", { name: "Operations Dashboard" })
    ).toBeVisible();
    await expect(page.getByText("TOTAL DEVICES").first()).toBeVisible();
    await expect(page.getByText("ACTIVE ALERTS").first()).toBeVisible();

    const syncBtn = page.getByRole("button", { name: "Sync telemetry" });
    await expect(syncBtn).toBeVisible();
    await syncBtn.click();

    await expect(page.getByText("Synchronized").first()).toBeVisible();
    assertNoPageErrors();
  });
});
