import { expect, test } from "@playwright/test";

test("uses evidence across datasets and keeps follow-up context", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  let calls = 0;
  await page.route("**/api/v1/business-assistant", async (route) => {
    const request = route.request().postDataJSON();
    expect(request.evidence.some(({ id }: { id: string }) => id.startsWith("S2-"))).toBe(true);
    if (calls++) expect(request.history).toHaveLength(2);
    await route.fulfill({ json: { answer: "The summaries explain the difference.", evidenceIds: [request.evidence[0].id] } });
  });
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles([
    { name: "Sales.csv", mimeType: "text/csv", buffer: Buffer.from("Amount\n10\n20") },
    { name: "Costs.csv", mimeType: "text/csv", buffer: Buffer.from("Cost\n5\n8") },
  ]);
  await page.getByText("Compare datasets with the assistant", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Costs.csv" }).check();
  const assistant = page.getByRole("region", { name: "Compare datasets with the assistant" });
  for (const question of ["Compare the datasets", "How did you calculate that?"]) {
    await assistant.getByLabel("Business question").fill(question);
    await assistant.getByRole("button", { name: "Ask business assistant" }).click();
    await expect(assistant.getByText(question, { exact: false })).toBeVisible();
  }
  await expect(assistant.getByText("Evidence (1)", { exact: true })).toHaveCount(2);
});
