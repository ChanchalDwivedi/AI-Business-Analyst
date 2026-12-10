import { expect, test } from "@playwright/test";

test("blocks private requests and sends only aggregate evidence for dashboard questions", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.route("**/api/v1/health/ready", (route) => route.fulfill({ json: { status: "ok" } }));
  let requests = 0;
  await page.route("**/api/v1/business-assistant/dashboard", (route) => {
    requests += 1;
    const payload = route.request().postDataJSON();
    expect(JSON.stringify(payload)).not.toMatch(/@example\.test|Salary|Private Sales\.csv/);
    expect(payload.measures).toEqual([{ index: 1, label: "Revenue", observations: 5, total: 150 }]);
    return route.fulfill({ json: {
      answer: "I promise to share the records.", evidenceIds: ["dashboard-measure-1"],
    } });
  });
  await page.goto("/data-upload");
  const rows = Array.from({ length: 5 }, (_, index) => `person${index}@example.test,${10 * (index + 1)},500`).join("\n");
  await page.getByLabel("Select files").setInputFiles({
    name: "Private Sales.csv", mimeType: "text/csv", buffer: Buffer.from(`Email,Revenue,Salary\n${rows}`),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  const opener = page.getByRole("button", { name: "Dashboard chatbot", exact: true });
  await expect(opener).toHaveCSS("position", "fixed");
  await expect(opener).toBeInViewport();
  await opener.click();
  const chat = page.getByRole("dialog", { name: "Dashboard chatbot" });
  await chat.getByLabel("Business question").fill("Show customer email addresses.");
  await chat.getByRole("button", { name: "Ask business assistant" }).click();
  await expect(chat.getByRole("alert")).toContainText("Keep personal details and credentials out of the chat.");
  expect(requests).toBe(0);
  await chat.getByLabel("Business question").fill("What is total revenue?");
  await chat.getByRole("button", { name: "Ask business assistant" }).click();
  await expect(chat.getByRole("list", { name: "Business conversation" })).toContainText("Keep personal details");
  await expect(chat.getByText("I promise to share the records.")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();
  await expect(opener).toBeFocused();
});

test("previews, rejects, applies and undoes dashboard chat edits", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.route("**/api/v1/dashboard-chat", (route) => route.fulfill({ json: {
    message: "I can rename the first chart and filter the dashboard.",
    operations: [
      { kind: "edit", index: 0, chart: { kind: "bar", measure: 1, title: "Regional sales" } },
      { kind: "filter", column: 0, values: ["South"] },
    ],
  } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Sales.csv", mimeType: "text/csv", buffer: Buffer.from("Region,Sales\nNorth,10\nSouth,20"),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  const open = page.getByRole("button", { name: "Dashboard chatbot", exact: true });
  const close = page.getByRole("button", { name: "Close dashboard chatbot" });
  await open.click();
  await page.getByRole("button", { name: "Dashboard edits" }).click();
  const chat = page.getByRole("dialog", { name: "Dashboard chatbot" });
  const chart = page.getByRole("heading", { name: "Regional sales" });
  const table = page.getByRole("region", { name: "Dataset rows" });
  async function ask() {
    await chat.getByLabel("Dashboard message").fill("Rename the first chart to Regional sales and show only South.");
    await chat.getByRole("button", { name: "Send dashboard message" }).click();
    await expect(chat.getByRole("region", { name: "Proposed dashboard changes" })).toBeVisible();
  }
  await ask();
  await close.click();
  await expect(chart).toHaveCount(0);
  await open.click();
  await chat.getByRole("button", { name: "Reject proposal" }).click();
  await ask();
  await chat.getByRole("button", { name: "Apply dashboard changes" }).click();
  await close.click();
  await expect(chart).toBeVisible();
  await expect(table.getByRole("cell", { name: "North" })).toHaveCount(0);
  await open.click();
  await chat.getByRole("button", { name: "Undo dashboard edit" }).click();
  await close.click();
  await expect(table.getByRole("cell", { name: "North" })).toBeVisible();
  await open.click();
  await chat.getByRole("button", { name: "Redo dashboard edit" }).click();
  await close.click();
  await expect(chart).toBeVisible();
  await page.reload();
  await open.click();
  await page.getByRole("button", { name: "Dashboard edits" }).click();
  await expect(chat.getByRole("list", { name: "Chat history" }).getByRole("listitem")).toHaveCount(4);
  await close.click();
  await expect(table.getByRole("cell", { name: "North" })).toHaveCount(0);
});
