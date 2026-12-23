import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - App Shell, Theme, Profile & Password Modals", () => {
  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page, {
      name: "agrclasses45",
      username: "agrclasses45@gmail.com",
      role: "Network Engineer",
      organization: "Garuda Internal Engineers",
    });

    // Lightweight baseline mocks for shell pages so navigation works cleanly
    await page.route("**/api/v1/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    });
  });

  test("navigates across core sidebar routes without runtime errors", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Operations Dashboard" })
    ).toBeVisible();

    const sidebar = page.getByLabel("Main Sidebar Navigation");

    await sidebar.getByRole("button", { name: "Sites insights", exact: true }).click();
    await expect(page).toHaveURL(/\/sites-insights/);

    await sidebar.getByRole("button", { name: "Alert engine", exact: true }).click();
    await expect(page).toHaveURL(/\/alert-engine/);

    await sidebar
      .getByRole("button", { name: "Device onboarding", exact: true })
      .click();
    await expect(page).toHaveURL(/\/device-onboarding/);

    await sidebar.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings/);

    assertNoPageErrors();
  });

  test("toggles dark and light mode smoothly from header", async ({ page }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/dashboard");

    const toggleBtn = page.getByRole("button", {
      name: /Switch to Dark Mode|Switch to Light Mode/i,
    });
    const initialHasDark = await page.evaluate(() =>
      document.documentElement.classList.contains("dark")
    );

    await toggleBtn.click();

    const afterFirstClick = await page.evaluate(() =>
      document.documentElement.classList.contains("dark")
    );
    expect(afterFirstClick).toBe(!initialHasDark);

    await toggleBtn.click();
    const afterSecondClick = await page.evaluate(() =>
      document.documentElement.classList.contains("dark")
    );
    expect(afterSecondClick).toBe(initialHasDark);

    assertNoPageErrors();
  });

  test("opens profile dropdown, changes password via modal, and opens forgot password", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.route("**/api/v1/auth/change-password", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/plain",
        body: "Password changed successfully",
      });
    });

    await page.goto("/dashboard");

    // Open profile dropdown and verify real organization/role (no dummy NOC Lead Engineer)
    await page.locator("header button[aria-haspopup='true']").click();
    await expect(page.getByText("NOC Lead Engineer")).toHaveCount(0);
    await expect(
      page.getByText("Garuda Internal Engineers").first()
    ).toBeVisible();

    // Open Change Password modal
    await page.getByRole("button", { name: "Change Password" }).click();
    const changeDialog = page.getByRole("dialog", { name: "Change Password" });
    await expect(changeDialog).toBeVisible();

    // Check Forgot password? link on bottom-left transitions to ForgotPasswordModal
    await changeDialog.getByRole("button", { name: "Forgot password?" }).click();
    const forgotDialog = page.getByRole("dialog", { name: "Forgot Password" });
    await expect(forgotDialog).toBeVisible();
    await expect(forgotDialog.locator("#forgot-password-email")).toHaveValue(
      "agrclasses45@gmail.com"
    );
    await forgotDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(forgotDialog).toBeHidden();

    // Re-open Change Password modal and submit valid change-password request
    await page.locator("header button[aria-haspopup='true']").click();
    await page.getByRole("button", { name: "Change Password" }).click();
    await expect(changeDialog).toBeVisible();

    await changeDialog.locator("#current-password-input").fill("GarudaNms@2026");
    await changeDialog.locator("#new-password-input").fill("BrandNew@2026");
    await changeDialog.locator("#confirm-password-input").fill("BrandNew@2026");
    await expect(changeDialog.getByText("Passwords match")).toBeVisible();

    await changeDialog.getByRole("button", { name: "Update Password" }).click();
    await expect(changeDialog).toBeHidden();

    assertNoPageErrors();
  });

  test("signs out cleanly via Logout confirmation modal", async ({ page }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/dashboard");

    await page.locator("header button[aria-haspopup='true']").click();
    await page
      .locator("header")
      .getByRole("button", { name: "Sign Out", exact: true })
      .click();

    await expect(
      page.getByRole("heading", { name: "Sign out of Garuda NMS?" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Yes, Sign Out" }).click();

    await expect(page).toHaveURL(/\/login/);
    const token = await page.evaluate(() =>
      sessionStorage.getItem("garuda_auth_token")
    );
    expect(token).toBeNull();
    assertNoPageErrors();
  });
});
