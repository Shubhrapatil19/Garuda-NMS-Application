import { test, expect } from "@playwright/test";

const MOCK_ORGANIZATIONS = {
  success: true,
  data: [
    {
      id: "org-garuda-01",
      orgName: "Garuda Internal Engineers",
      orgCode: "GIE",
      domainName: "garuda-nms.io",
    },
    {
      id: "org-noc-02",
      orgName: "Garuda Enterprise NOC",
      orgCode: "GEN",
      domainName: "enterprise.garuda-nms.io",
    },
  ],
};

test.describe("Garuda NMS - Login", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/auth/organizations", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_ORGANIZATIONS),
      });
    });

    await page.goto("/login");
    await expect(page).toHaveURL(/\/login/);
  });

  test("renders login form, organization selector, inputs, and auth actions", async ({
    page,
  }) => {
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.locator("#org-select-button")).toBeVisible();
    await expect(page.locator("#org-select-button")).toContainText(
      "Garuda Internal Engineers"
    );
    await expect(page.locator("#login-username")).toBeVisible();
    await expect(page.locator("#login-password")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in to console" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with GitHub" })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign up" })).toBeVisible();
  });

  test("allows searching and selecting an organization", async ({ page }) => {
    await page.locator("#org-select-button").click();

    const searchInput = page.getByPlaceholder(
      "Search organization by name, code or domain..."
    );
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Enterprise");

    await page.getByRole("button", { name: /Garuda Enterprise NOC/i }).click();

    await expect(page.locator("#org-select-button")).toContainText(
      "Garuda Enterprise NOC"
    );
  });

  test("toggles password visibility on eye button click", async ({ page }) => {
    const passwordInput = page.locator("#login-password");
    const toggleBtn = page.getByRole("button", {
      name: "Toggle password visibility",
    });

    await passwordInput.fill("GarudaNms@2026");
    await expect(passwordInput).toHaveAttribute("type", "password");

    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "text");

    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "password");
  });

  test("switches cleanly between Password and One-time code modes", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "One-time code" }).click();
    await expect(page.locator("#login-otp")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send code" })).toBeVisible();
    await expect(page.locator("#login-password")).toBeHidden();

    await page.getByRole("button", { name: "Password", exact: true }).click();
    await expect(page.locator("#login-password")).toBeVisible();
    await expect(page.locator("#login-otp")).toBeHidden();
  });

  test("opens and closes Forgot Password modal", async ({ page }) => {
    await page.locator("#login-username").fill("agrclasses45@gmail.com");
    await page.getByRole("button", { name: "Forgot password?" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Forgot Password" })
    ).toBeVisible();
    await expect(dialog.locator("#forgot-password-email")).toHaveValue(
      "agrclasses45@gmail.com"
    );

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  test("displays error message when credentials are rejected", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/signin/password", async (route) => {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Invalid organization, username/email, or password.",
        }),
      });
    });

    await page.locator("#login-username").fill("wrong.user@gmail.com");
    await page.locator("#login-password").fill("WrongPass@123");
    await page.getByRole("button", { name: "Sign in to console" }).click();

    await expect(
      page.getByText("Invalid organization, username/email, or password.").first()
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("authenticates valid user, stores tab session, and redirects to dashboard", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/signin/password", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          token: "mock.jwt.token",
          user: {
            id: "usr-test-01",
            username: "agrclasses45@gmail.com",
            name: "agrclasses45",
            role: "Network Engineer",
            organization: "Garuda Internal Engineers",
          },
        }),
      });
    });

    await page.locator("#login-username").fill("agrclasses45@gmail.com");
    await page.locator("#login-password").fill("GarudaNms@2026");
    await page.getByRole("button", { name: "Sign in to console" }).click();

    await expect(page).toHaveURL(/\/dashboard/);

    const storedToken = await page.evaluate(() =>
      sessionStorage.getItem("garuda_auth_token")
    );
    const storedUser = await page.evaluate(() =>
      sessionStorage.getItem("garuda_auth_user")
    );

    expect(storedToken).toBe("mock.jwt.token");
    expect(storedUser).toContain("agrclasses45@gmail.com");
  });

  test("navigates to signup page when clicking Sign up link", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "Sign up" }).click();
    await expect(page).toHaveURL(/\/signup/);
  });
});
