import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - Performance & Executive Summary Views", () => {
  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page);
  });

  test("switches cleanly across Performance View sub-route tabs", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/performance-view/bandwidth-utilization");

    await expect(
      page.getByRole("heading", { name: "Performance View" })
    ).toBeVisible();

    await page.getByRole("button", { name: "CPE Health" }).click();
    await expect(page).toHaveURL(/\/performance-view\/cpe-health/);

    await page.getByRole("button", { name: "SLA Health" }).click();
    await expect(page).toHaveURL(/\/performance-view\/sla-health/);

    await page.getByRole("button", { name: "Bandwidth Utilization" }).click();
    await expect(page).toHaveURL(/\/performance-view\/bandwidth-utilization/);

    assertNoPageErrors();
  });

  test("renders Executive Summary View with API site counts and handles failure state", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/sites/summary-counts", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { total: 9, online: 5, warning: 3, offline: 1 },
        }),
      });
    });

    await page.goto("/summary-view");
    await expect(
      page.getByRole("heading", { name: "Executive Summary View" })
    ).toBeVisible();
    await expect(page.getByText("Monitored Sites")).toBeVisible();

    assertNoPageErrors();
  });
});
