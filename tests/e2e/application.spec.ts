import { expect, test, type Page } from "@playwright/test";

async function openNavigation(page: Page) {
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible() && (await menu.getAttribute("aria-expanded")) === "false") {
    await menu.click();
  }
  return page.getByRole("navigation", { name: "Main navigation" });
}

test("opens all four pages and keeps the selected navigation in sync", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard workspace" })).toBeVisible();
  const nav = await openNavigation(page);
  await expect(nav.getByRole("link", { name: "Workspace", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Go to data upload" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Data upload" })).toBeVisible();
  await openNavigation(page);
  await expect(nav.getByRole("link", { name: "Data upload" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByLabel("Select files")).toBeVisible();
  await nav.getByRole("link", { name: "Dashboard library" }).click();
  await expect(page.getByRole("heading", { name: "No saved dashboards yet" })).toBeVisible();
  await page.getByRole("link", { name: "Open workspace" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await openNavigation(page);
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  expect(await page.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
});

test("opens and dismisses mobile navigation and follows the selected route", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/workspace");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(nav).toBeHidden();

  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await nav.getByRole("link", { name: "Data upload" }).focus();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(menu).toBeFocused();

  await menu.click();
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  expect(await page.locator("html").evaluate((html) => html.scrollWidth)).toBe(320);
});

test("persists the selected theme when the page reloads", async ({ page }) => {
  await page.goto("/settings");
  const toggle = page.getByRole("button", { name: "Dark mode", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
});

test("applies the system theme and keeps the global switcher in sync across pages", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/workspace");
  const toggle = page.getByRole("button", { name: "Dark mode", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(5, 6, 25)");
  await expect(page.getByRole("main")).toHaveCSS("background-color", "rgb(16, 17, 22)");
  await expect(page.getByRole("region", { name: "Start with a dataset" })).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(page.getByRole("link", { name: "Go to data upload" })).toHaveCSS("background-color", "rgb(8, 120, 249)");

  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(233, 234, 238)");
  await expect(page.locator("body")).toHaveCSS("transition-duration", "0s");
  await expect(page.getByRole("main")).toHaveCSS("background-color", "rgb(247, 248, 250)");
  await expect(page.getByRole("region", { name: "Start with a dataset" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.getByRole("link", { name: "Go to data upload" })).toHaveCSS("background-color", "rgb(52, 120, 246)");
  const nav = await openNavigation(page);
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Appearance", exact: true })).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});

test("restores a saved theme before page scripts hydrate", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ai-business-analyst.appearance", "dark"));
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.goto("/workspace");
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(5, 6, 25)");
});

test("keeps the supplied palette values available in both themes", async ({ page }) => {
  const palette = {
    light: ["#E9EAEE", "#F7F8FA", "#FFFFFF", "#F7F8FA", "#3478F6", "#2563EB", "#202124",
      "#858B96", "#858B96", "#ECEEF2", "#36B982", "#E8F7F0", "#E66B82", "#FCEEF1"],
    dark: ["#050619", "#101116", "#000000", "#17181D", "#0878F9", "#0066E8", "#F5F7FA",
      "#9297A3", "#626875", "#252832", "#35C98A", "#102B24", "#F06478", "#301B23"],
  };
  const tokens = ["background", "content", "card", "card-secondary", "primary", "primary-hover",
    "foreground", "secondary-foreground", "muted-foreground", "border", "success",
    "success-background", "error", "error-background"];
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/workspace");
  const readPalette = () => page.locator("html").evaluate((root, propertyNames) => {
    const styles = getComputedStyle(root);
    return propertyNames.map((name) => {
      const value = styles.getPropertyValue(`--${name}`).trim().toUpperCase();
      return /^#[0-9A-F]{3}$/.test(value) ? value.replace(/[0-9A-F]/g, "$&$&") : value;
    });
  }, tokens);
  expect(await readPalette()).toEqual(palette.light);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.getByRole("button", { name: "Dark mode", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await readPalette()).toEqual(palette.dark);
});

test("recovers from an unavailable API when retried", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  let ready = false;
  await page.route("**/api/v1/health/ready", async (route) => {
    if (ready) {
      await route.fulfill({ json: { status: "ok" } });
      return;
    }
    await route.fulfill({
      status: 503,
      json: { error: { code: "DATABASE_UNAVAILABLE", message: "Try again later.", request_id: "test-request" } },
    });
  });
  await page.goto("/workspace");
  await expect(page.getByRole("status")).toHaveText("Service unavailable");
  const headerFits = await page.locator(".brand-label").evaluate((brand) => {
    const status = document.querySelector(".status-label");
    return status !== null && brand.getBoundingClientRect().right <= status.getBoundingClientRect().left
      && document.documentElement.scrollWidth === document.documentElement.clientWidth;
  });
  expect(headerFits).toBe(true);
  ready = true;
  await page.getByRole("button", { name: "Check service again" }).click();
  await expect(page.getByRole("status")).toHaveText("Service live");
});

test("reads the live API through the same-origin gateway", async ({ page, request }) => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Requires the running application and database.");
  const response = await request.get("/api/v1/health/live");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ status: "ok" });
  await page.goto("/workspace");
  await expect(page.getByRole("status")).toHaveText("Service live");
});
