import { expect, test } from "@playwright/test";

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
  await page.getByText("Dashboard chatbot", { exact: true }).click();
  const chat = page.getByRole("region", { name: "Dashboard chatbot" });
  const chart = page.getByRole("heading", { name: "Regional sales" });
  const table = page.getByRole("region", { name: "Dataset rows" });
  async function ask() {
    await chat.getByLabel("Dashboard message").fill("Rename the first chart and show only South.");
    await chat.getByRole("button", { name: "Send dashboard message" }).click();
    await expect(chat.getByRole("region", { name: "Proposed dashboard changes" })).toBeVisible();
  }
  await ask();
  await expect(chart).toHaveCount(0);
  await chat.getByRole("button", { name: "Reject proposal" }).click();
  await expect(chart).toHaveCount(0);
  await ask();
  await chat.getByRole("button", { name: "Apply dashboard changes" }).click();
  await expect(chart).toBeVisible();
  await expect(table.getByRole("cell", { name: "North" })).toHaveCount(0);
  await chat.getByRole("button", { name: "Undo dashboard edit" }).click();
  await expect(table.getByRole("cell", { name: "North" })).toBeVisible();
  await chat.getByRole("button", { name: "Redo dashboard edit" }).click();
  await expect(chart).toBeVisible();
  await page.reload();
  await page.getByText("Dashboard chatbot", { exact: true }).click();
  await expect(chat.getByRole("list", { name: "Chat history" }).getByRole("listitem")).toHaveCount(4);
  await expect(table.getByRole("cell", { name: "North" })).toHaveCount(0);
});
