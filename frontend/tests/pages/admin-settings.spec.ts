import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

test.describe("Garuda NMS - Settings, RBAC User Directory & Audit Logs", () => {
  test("saves configuration cleanly in System & Poller Settings", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await injectAuthSession(page, { role: "Network Engineer" });

    await page.goto("/settings");
    await expect(
      page.getByRole("heading", { name: "System & Poller Settings", level: 1 })
    ).toBeVisible();

    await page.getByRole("button", { name: "Save Configuration" }).click();
    await expect(page.getByText("Configuration Saved").first()).toBeVisible();
    assertNoPageErrors();
  });

  test("blocks non-admin Network Engineer on /users and /audit-logs with RBAC gate", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await injectAuthSession(page, { role: "Network Engineer" });

    await page.goto("/users");
    await expect(
      page.getByRole("heading", { name: "Administrator Access Required" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Return to Operations Dashboard" })
    ).toBeVisible();

    await page.goto("/audit-logs");
    await expect(
      page.getByRole("heading", { name: "Administrator Access Required" })
    ).toBeVisible();

    assertNoPageErrors();
  });

  test("allows Administrator access to /users and /audit-logs", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    await injectAuthSession(page, {
      name: "Admin User",
      role: "Administrator",
    });

    await page.goto("/users");
    await expect(
      page.getByRole("heading", { name: "Administrator Access Required" })
    ).toHaveCount(0);

    await page.goto("/audit-logs");
    await expect(
      page.getByRole("heading", { name: "Administrator Access Required" })
    ).toHaveCount(0);

    assertNoPageErrors();
  });
});
