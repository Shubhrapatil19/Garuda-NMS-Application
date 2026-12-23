import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

const MOCK_DEVICES = [
  {
    id: "dev-01",
    name: "MUM-CORE-RTR-01",
    hostname: "mum-core-rtr-01.garuda.io",
    ip: "10.40.10.1",
    port: 161,
    oem: "Cisco",
    model: "Catalyst 8300",
    type: "Core Router",
    location: "Mumbai DC",
    status: "Online",
    pollingMethod: "SNMPv3",
  },
];

test.describe("Garuda NMS - Device Onboarding & Inventory", () => {
  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page, { role: "Administrator" });
    await page.route("**/api/v1/auth/organizations", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    });
  });

  test("renders device inventory, opens Add Device and Import CSV modals", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/devices*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_DEVICES }),
      });
    });

    await page.goto("/device-onboarding");
    await expect(
      page.getByRole("heading", { name: "Network Devices & CPE Inventory" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "MUM-CORE-RTR-01" })
    ).toBeVisible();

    // Import CSV modal check
    await page.getByRole("button", { name: "Import CSV" }).click();
    const csvDialog = page.getByRole("dialog");
    await expect(
      csvDialog.getByRole("heading", { name: /Import Devices via CSV/i })
    ).toBeVisible();
    await csvDialog.locator("button").first().click();
    await expect(csvDialog).toBeHidden();

    // Add Device modal check
    await page.getByRole("button", { name: "Add Device" }).click();
    const addDeviceHeading = page.getByRole("heading", {
      name: "Add a new network device",
    });
    await expect(addDeviceHeading).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(addDeviceHeading).toBeHidden();

    assertNoPageErrors();
  });

  test("shows Something went wrong with zero dummy devices on API failure", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/devices*", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ success: false, message: "Inventory API down" }),
      });
    });

    await page.goto("/device-onboarding");
    await expect(page.getByText("Something went wrong").first()).toBeVisible();
    await expect(page.getByText("MUM-CORE-RTR-01")).toHaveCount(0);
    assertNoPageErrors();
  });
});
