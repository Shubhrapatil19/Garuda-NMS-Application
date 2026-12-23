import { test, expect } from "@playwright/test";
import { injectAuthSession, trackPageErrors } from "../helpers/auth";

const MOCK_ALERTS = [
  {
    id: "alt-101",
    eventId: "EVT-101",
    timestamp: "2026-12-22T09:00:00Z",
    componentType: "INTERFACE",
    severity: "Critical",
    sourceDevice: "Agg-Switch-Pune-02",
    ruleTriggerSource: "High Packet Loss > 5%",
    lifecycleStatus: "OPEN",
  },
  {
    id: "alt-102",
    eventId: "EVT-102",
    timestamp: "2026-12-22T09:05:00Z",
    componentType: "UNDERLAY",
    severity: "Warning",
    sourceDevice: "BLR-COR-RTR-01",
    ruleTriggerSource: "Latency Threshold > 40ms",
    lifecycleStatus: "ACKNOWLEDGED",
  },
];

const MOCK_KPI = {
  success: true,
  data: {
    activeAlerts: 1,
    criticalAlarms: 1,
    openTickets: 1,
    suppressedCount: 0,
  },
};

const MOCK_RULES = [
  {
    id: "rule-01",
    ruleName: "BGP Flap Detection",
    metricName: "bgp_state_changes",
    triggerCondition: "> 3 transitions / 5m",
    escalationThreshold: "Critical",
    actionAutomation: "ServiceNow Webhook",
    status: "ACTIVE",
  },
];

test.describe("Garuda NMS - Alert Engine & Incident Triage", () => {
  test.beforeEach(async ({ page }) => {
    await injectAuthSession(page);
  });

  test("lazy-loads rules API only when Active Alert Rules tab is opened, and handles Ack & Resolve confirmation modals", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);
    let rulesApiCalls = 0;

    await page.route("**/api/v1/alerts/kpi", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_KPI),
      });
    });

    await page.route("**/api/v1/alerts/rules", async (route) => {
      rulesApiCalls++;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_RULES }),
      });
    });

    await page.route("**/api/v1/alerts/alt-101/acknowledge", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, message: "Acknowledged" }),
      });
    });

    await page.route("**/api/v1/alerts/alt-101/resolve", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, message: "Resolved" }),
      });
    });

    await page.route("**/api/v1/alerts", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_ALERTS }),
      });
    });

    await page.goto("/alert-engine");
    await expect(page.getByText("Agg-Switch-Pune-02")).toBeVisible();

    // Rules API MUST NOT have been called yet on Event Triage Grid tab
    expect(rulesApiCalls).toBe(0);

    // Acknowledge modal flow
    await page.getByRole("button", { name: "Ack", exact: true }).first().click();
    const ackDialog = page.getByRole("dialog", {
      name: "Acknowledge Alert Event",
    });
    await expect(ackDialog).toBeVisible();
    await ackDialog.getByRole("button", { name: "Yes, Acknowledge" }).click();
    await expect(ackDialog).toBeHidden();

    // Resolve modal flow
    await page.getByRole("button", { name: "Resolve", exact: true }).first().click();
    const resolveDialog = page.getByRole("dialog", {
      name: "Resolve Alert Event",
    });
    await expect(resolveDialog).toBeVisible();
    await resolveDialog.getByRole("button", { name: "Yes, Resolve" }).click();
    await expect(resolveDialog).toBeHidden();

    // Click Active Alert Rules tab -> now rules API should be called
    await page.getByRole("button", { name: /Active Alert Rules/i }).click();
    await expect.poll(() => rulesApiCalls).toBe(1);
    await expect(page.getByText("BGP Flap Detection")).toBeVisible();

    assertNoPageErrors();
  });

  test("shows Something went wrong with zero dummy alerts when API fails", async ({
    page,
  }) => {
    const assertNoPageErrors = trackPageErrors(page);

    await page.route("**/api/v1/alerts/kpi", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ success: false, message: "KPI fetch failed" }),
      });
    });

    await page.route("**/api/v1/alerts", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ success: false, message: "Alerts service down" }),
      });
    });

    await page.goto("/alert-engine");
    await expect(page.getByText("Something went wrong").first()).toBeVisible();
    assertNoPageErrors();
  });
});
