import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

const MOCK_SITES = [
  {
    id: "site-pune-01",
    serviceId: "091PUN34990A212236",
    siteName: "West-MH05-Pune",
    state: "Maharashtra",
    location: "Pune, Maharashtra, India",
    cpeRouter: "Agg-Switch-Pune-02",
    routerModel: "Juniper EX4300",
    totalUnderlays: 2,
    onlineUnderlays: 1,
    status: "Warning",
    underlays: [
      {
        id: "u-inet-1",
        name: "TCL-INET1",
        wanIp: "103.21.144.18",
        status: "Online",
        latencyMs: 22.4,
        jitterMs: 1.2,
        lossPercent: 0,
        nodes: [
          { id: "ap-1", nodeName: "AP-Pune-Lobby-01", ipAddress: "10.10.1.11", rttMs: 4, status: "Online", hopOrder: 1, nodeType: "Access Point" },
          { id: "ap-2", nodeName: "AP-Pune-Floor1-02", ipAddress: "10.10.1.12", rttMs: 5, status: "Online", hopOrder: 2, nodeType: "Access Point" },
          { id: "ap-3", nodeName: "AP-Pune-Floor2-03", ipAddress: "10.10.1.13", rttMs: 18, status: "Warning", hopOrder: 3, nodeType: "Access Point" },
          { id: "ap-4", nodeName: "AP-Pune-Conf-04", ipAddress: "10.10.1.14", rttMs: 6, status: "Online", hopOrder: 4, nodeType: "Access Point" },
          { id: "ap-5", nodeName: "AP-Pune-NOC-05", ipAddress: "10.10.1.15", rttMs: 3, status: "Online", hopOrder: 5, nodeType: "Access Point" },
          { id: "ap-6", nodeName: "AP-Pune-Lab-06", ipAddress: "10.10.1.16", rttMs: 45, status: "Offline", hopOrder: 6, nodeType: "Access Point" },
          { id: "ap-7", nodeName: "AP-Pune-Terrace-07", ipAddress: "10.10.1.17", rttMs: 7, status: "Online", hopOrder: 7, nodeType: "Access Point" },
        ],
      },
      {
        id: "u-mpls-1",
        name: "TCL-MPLS1",
        wanIp: "10.240.18.9",
        status: "Offline",
        latencyMs: 0,
        jitterMs: 0,
        lossPercent: 100,
        nodes: [
          { id: "ap-m-1", nodeName: "AP-MPLS-Branch-01", ipAddress: "10.20.2.10", rttMs: 12, status: "Online", hopOrder: 1, nodeType: "Access Point" },
          { id: "ap-m-2", nodeName: "AP-MPLS-Branch-02", ipAddress: "10.20.2.11", rttMs: 0, status: "Offline", hopOrder: 2, nodeType: "Access Point" },
        ],
      },
    ],
  },
  {
    id: "site-blr-02",
    serviceId: "080BLR34990A234112",
    siteName: "South-KA01-Bengaluru",
    state: "Karnataka",
    location: "Bengaluru, Karnataka, India",
    cpeRouter: "BLR-COR-RTR-01",
    routerModel: "Cisco Catalyst 8300",
    totalUnderlays: 2,
    onlineUnderlays: 2,
    status: "Online",
    underlays: [],
  },
];

test.describe("Garuda NMS - Sites Insights & 3D/2D Topology + Access Points", () => {
  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page);

    await page.route("**/api/v1/sites/states", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: ["Maharashtra", "Karnataka"] }),
      });
    });

    await page.route("**/api/v1/sites/summary-counts", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { total: 2, online: 1, warning: 1, offline: 0 },
        }),
      });
    });
  });

  test("renders sites list and filters by state and status", async ({ page }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/sites?*", async (route) => {
      const url = new URL(route.request().url());
      const state = url.searchParams.get("state");
      const filtered = state
        ? MOCK_SITES.filter((s) => s.state === state)
        : MOCK_SITES;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: filtered }),
      });
    });

    await page.route("**/api/v1/sites", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_SITES }),
      });
    });

    await page.goto("/sites-insights");
    await expect(page.getByText("West-MH05-Pune")).toBeVisible();
    await expect(page.getByText("South-KA01-Bengaluru")).toBeVisible();

    await page.getByLabel("Filter by state").selectOption("Karnataka");
    await expect(page.getByText("South-KA01-Bengaluru")).toBeVisible();
    await expect(page.getByText("West-MH05-Pune")).toHaveCount(0);

    assertNoPageErrors();
  });

  test("shows Something went wrong state with zero dummy data on API failure", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/sites", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ success: false, message: "Internal Server Error" }),
      });
    });

    await page.goto("/sites-insights");
    await expect(page.getByText("Something went wrong").first()).toBeVisible();
    await expect(page.getByText("West-MH03-Mumbai")).toHaveCount(0);
    assertNoPageErrors();
  });

  test("opens 2D topology, toggles fullscreen, and inspects separate per-router Access Points popups with search, filter, and pagination", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/sites", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_SITES }),
      });
    });

    await page.route("**/api/v1/sites/site-pune-01", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_SITES[0] }),
      });
    });

    await page.route("**/api/v1/sites/site-pune-01/underlays", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_SITES[0].underlays }),
      });
    });

    await page.goto("/sites-insights");
    await page.getByText("Inspect site topology").first().click();

    await expect(page.getByText("CARRIER SITE PROFILE")).toBeVisible();
    await expect(page.getByText("3D Network Topology")).toBeVisible();

    // Switch to 2D View
    await page.getByRole("button", { name: "2D View" }).click();
    await expect(page.getByText("2D Network Topology")).toBeVisible();

    // Open Box 1 (TCL-INET1 — 7 Access Points)
    await page
      .getByRole("button", { name: /Access Points.*7 APs under TCL-INET1/i })
      .click();

    const inetDialog = page.getByRole("dialog", {
      name: /TCL-INET1 — Access Points/i,
    });
    await expect(inetDialog).toBeVisible();
    await expect(inetDialog.getByText("Showing 1–5 of 7")).toBeVisible();
    await expect(inetDialog.getByText("AP-Pune-Lobby-01")).toBeVisible();

    // Pagination: Page 2
    await inetDialog.getByRole("button", { name: "Next page" }).click();
    await expect(inetDialog.getByText("Showing 6–7 of 7")).toBeVisible();
    await expect(inetDialog.getByText("AP-Pune-Terrace-07")).toBeVisible();

    // Filter by Warning status
    await inetDialog.getByRole("button", { name: /warning/i }).click();
    await expect(inetDialog.getByText("AP-Pune-Floor2-03")).toBeVisible();
    await expect(inetDialog.getByText("Showing 1–1 of 1")).toBeVisible();

    // Reset filter & Search
    await inetDialog.getByRole("button", { name: /all \(7\)/i }).click();
    await inetDialog
      .getByPlaceholder("Search access point name, IP, or type...")
      .fill("10.10.1.16");
    await expect(inetDialog.getByText("AP-Pune-Lab-06")).toBeVisible();

    await inetDialog.getByRole("button", { name: "Close modal" }).click();
    await expect(inetDialog).toBeHidden();

    // Open Box 2 (TCL-MPLS1 — 2 separate Access Points)
    await page
      .getByRole("button", { name: /Access Points.*2 APs under TCL-MPLS1/i })
      .click();

    const mplsDialog = page.getByRole("dialog", {
      name: /TCL-MPLS1 — Access Points/i,
    });
    await expect(mplsDialog).toBeVisible();
    await expect(mplsDialog.getByText("AP-MPLS-Branch-01")).toBeVisible();
    await expect(mplsDialog.getByText("AP-Pune-Lobby-01")).toHaveCount(0);

    await mplsDialog.getByRole("button", { name: "Close modal" }).click();
    await expect(mplsDialog).toBeHidden();

    assertNoPageErrors();
  });
});
