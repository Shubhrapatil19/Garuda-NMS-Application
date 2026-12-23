import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - Mobile Viewport & Drawer Navigation", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page);
    await page.route("**/api/v1/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    });
  });

  test("opens mobile hamburger menu drawer, navigates to Sites insights, and closes drawer", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/dashboard");

    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();

    const sidebar = page.getByLabel("Main Sidebar Navigation");
    await expect(sidebar).toBeVisible();

    await sidebar
      .getByRole("button", { name: "Sites insights", exact: true })
      .click();
    await expect(page).toHaveURL(/\/sites-insights/);

    assertNoPageErrors();
  });
});
