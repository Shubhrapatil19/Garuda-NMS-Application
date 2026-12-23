import { test, expect } from "@playwright/test";
import { trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - Signup & Reset Password Flows", () => {
  test("validates required fields on signup form submission", async ({ page }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/signup");

    await expect(
      page.getByRole("button", { name: "Create Enterprise Account" })
    ).toBeVisible();

    await page.getByRole("button", { name: "Create Enterprise Account" }).click();

    await expect(page.locator("#signup-fullname")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
    assertNoPageErrors();
  });

  test("sends signup verification code and registers new user", async ({ page }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/auth/send-signup-otp", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          message: "Verification code sent to aditi@garuda-nms.io",
        }),
      });
    });

    await page.route("**/api/v1/auth/signup", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          message: "Account created successfully",
          user: {
            id: "usr-signup-1",
            username: "aditi@garuda-nms.io",
            fullName: "Aditi Sharma",
          },
        }),
      });
    });

    await page.goto("/signup");

    await page.locator("#signup-fullname").fill("Aditi Sharma");
    await page.locator("#signup-email").fill("aditi@garuda-nms.io");
    await page.locator("#signup-password").fill("GarudaNms@2026");
    await page.locator("#signup-confirm-password").fill("GarudaNms@2026");
    await page.locator("#signup-confirm-password").blur();
    await expect(page.getByText("Passwords match")).toBeVisible();

    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("Code sent to email")).toBeVisible();

    await page.locator("#signup-verification-code").fill("123456");
    await page.locator("#terms").check();
    await page.getByRole("button", { name: "Create Enterprise Account" }).click();

    await expect(page).toHaveURL(/\/login\?email=aditi%40garuda-nms\.io/);
    assertNoPageErrors();
  });

  test("shows invalid link card when reset-password has no token", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await page.goto("/reset-password");

    await expect(
      page.getByRole("heading", { name: "Invalid Reset Link" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Return to Sign In" })
    ).toBeVisible();
    assertNoPageErrors();
  });

  test("validates password mismatch and resets password with valid token", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/auth/reset-password", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          message: "Your password has been successfully reset.",
        }),
      });
    });

    await page.goto("/reset-password?token=valid-e2e-token");

    await expect(
      page.getByRole("heading", { name: "Reset your password" })
    ).toBeVisible();

    await page.locator("#reset-new-password").fill("BrandNew@2026");
    await page.locator("#reset-confirm-password").fill("Different@2026");
    await page.getByRole("button", { name: "Save New Password" }).click();
    await expect(page.getByText("Passwords do not match.").first()).toBeVisible();

    await page.locator("#reset-confirm-password").fill("BrandNew@2026");
    await page.getByRole("button", { name: "Save New Password" }).click();

    await expect(
      page.getByRole("heading", { name: "Password Reset Successful" })
    ).toBeVisible();
    assertNoPageErrors();
  });
});
