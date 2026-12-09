# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: application.spec.ts >> opens and dismisses mobile navigation and follows the selected route
- Location: ..\..\tests\e2e\application.spec.ts:31:1

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /\/settings$/
Received string:  "http://127.0.0.1:3302/workspace"
Timeout: 5000ms

Call log:
  - Expect "toHaveURL" with timeout 5000ms
    9 × locator resolved to <html lang="en" data-appearance="light">…</html>
      - unexpected value "http://127.0.0.1:3302/workspace"

```

```yaml
- link "Skip to content":
  - /url: "#main-content"
- link "AI Business Analyst workspace":
  - /url: /workspace
- banner:
  - status "Service unavailable"
  - button "Check service again"
  - text: Language
  - combobox "Language":
    - option "English" [selected]
    - option "हिन्दी"
  - button "Dark mode"
  - button "Menu"
- main:
  - heading "Dashboard workspace" [level=1]
  - paragraph: Build a dashboard around your data.
  - region "Start with a dataset":
    - heading "Start with a dataset" [level=2]
    - link "Go to data upload":
      - /url: /data-upload
- alert
```

# Test source

```ts
  1   | import { expect, test, type Page } from "@playwright/test";
  2   | 
  3   | async function openNavigation(page: Page) {
  4   |   const menu = page.getByRole("button", { name: "Menu", exact: true });
  5   |   if (await menu.isVisible() && (await menu.getAttribute("aria-expanded")) === "false") {
  6   |     await menu.click();
  7   |   }
  8   |   return page.getByRole("navigation", { name: "Main navigation" });
  9   | }
  10  | 
  11  | test("opens all four pages and keeps the selected navigation in sync", async ({ page }) => {
  12  |   await page.goto("/");
  13  |   await expect(page.getByRole("heading", { level: 1, name: "Dashboard workspace" })).toBeVisible();
  14  |   const nav = await openNavigation(page);
  15  |   await expect(nav.getByRole("link", { name: "Workspace", exact: true })).toHaveAttribute("aria-current", "page");
  16  |   await page.getByRole("link", { name: "Go to data upload" }).click();
  17  |   await expect(page.getByRole("heading", { level: 1, name: "Data upload" })).toBeVisible();
  18  |   await openNavigation(page);
  19  |   await expect(nav.getByRole("link", { name: "Data upload" })).toHaveAttribute("aria-current", "page");
  20  |   await expect(page.getByLabel("Select files")).toBeVisible();
  21  |   await nav.getByRole("link", { name: "Dashboard library" }).click();
  22  |   await expect(page.getByRole("heading", { name: "No saved dashboards yet" })).toBeVisible();
  23  |   await page.getByRole("link", { name: "Open workspace" }).click();
  24  |   await expect(page).toHaveURL(/\/workspace$/);
  25  |   await openNavigation(page);
  26  |   await nav.getByRole("link", { name: "Settings" }).click();
  27  |   await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  28  |   expect(await page.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
  29  | });
  30  | 
  31  | test("opens and dismisses mobile navigation and follows the selected route", async ({ page }) => {
  32  |   await page.setViewportSize({ width: 320, height: 740 });
  33  |   await page.goto("/workspace");
  34  |   const menu = page.getByRole("button", { name: "Menu", exact: true });
  35  |   const nav = page.getByRole("navigation", { name: "Main navigation" });
  36  |   await expect(menu).toHaveAttribute("aria-expanded", "false");
  37  |   await expect(nav).toBeHidden();
  38  | 
  39  |   await menu.click();
  40  |   await expect(menu).toHaveAttribute("aria-expanded", "true");
  41  |   await nav.getByRole("link", { name: "Data upload" }).focus();
  42  |   await page.keyboard.press("Escape");
  43  |   await expect(nav).toBeHidden();
  44  |   await expect(menu).toBeFocused();
  45  | 
  46  |   await menu.click();
  47  |   await nav.getByRole("link", { name: "Settings" }).click();
> 48  |   await expect(page).toHaveURL(/\/settings$/);
      |                      ^ Error: expect(page).toHaveURL(expected) failed
  49  |   await expect(menu).toHaveAttribute("aria-expanded", "false");
  50  |   await menu.click();
  51  |   await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  52  |   expect(await page.locator("html").evaluate((html) => html.scrollWidth)).toBe(320);
  53  | });
  54  | 
  55  | test("persists the selected theme when the page reloads", async ({ page }) => {
  56  |   await page.goto("/settings");
  57  |   await page.getByText("Dark", { exact: true }).click();
  58  |   await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  59  |   await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  60  |   await page.reload();
  61  |   await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  62  |   await page.getByText("Light", { exact: true }).click();
  63  |   await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
  64  | });
  65  | 
  66  | test("applies the system theme and keeps the global switcher in sync across pages", async ({ page }) => {
  67  |   await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  68  |   await page.goto("/workspace");
  69  |   const toggle = page.getByRole("button", { name: "Dark mode", exact: true });
  70  |   await expect(toggle).toHaveAttribute("aria-pressed", "true");
  71  |   await expect(page.locator("body")).toHaveCSS("background-color", "rgb(5, 6, 25)");
  72  |   await expect(page.getByRole("main")).toHaveCSS("background-color", "rgb(16, 17, 22)");
  73  |   await expect(page.getByRole("region", { name: "Start with a dataset" })).toHaveCSS("background-color", "rgb(0, 0, 0)");
  74  |   await expect(page.getByRole("link", { name: "Go to data upload" })).toHaveCSS("background-color", "rgb(8, 120, 249)");
  75  | 
  76  |   await toggle.focus();
  77  |   await page.keyboard.press("Space");
  78  |   await expect(toggle).toHaveAttribute("aria-pressed", "false");
  79  |   await expect(page.locator("body")).toHaveCSS("background-color", "rgb(233, 234, 238)");
  80  |   await expect(page.locator("body")).toHaveCSS("transition-duration", "0s");
  81  |   await expect(page.getByRole("main")).toHaveCSS("background-color", "rgb(247, 248, 250)");
  82  |   await expect(page.getByRole("region", { name: "Start with a dataset" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  83  |   await expect(page.getByRole("link", { name: "Go to data upload" })).toHaveCSS("background-color", "rgb(52, 120, 246)");
  84  |   const nav = await openNavigation(page);
  85  |   await nav.getByRole("link", { name: "Settings" }).click();
  86  |   await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  87  |   await page.reload();
  88  |   await expect(toggle).toHaveAttribute("aria-pressed", "false");
  89  | });
  90  | 
  91  | test("restores a saved theme before page scripts hydrate", async ({ page }) => {
  92  |   await page.addInitScript(() => localStorage.setItem("ai-business-analyst.appearance", "dark"));
  93  |   await page.route("**/_next/static/**/*.js", (route) => route.abort());
  94  |   await page.goto("/workspace");
  95  |   await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  96  |   await expect(page.locator("body")).toHaveCSS("background-color", "rgb(5, 6, 25)");
  97  | });
  98  | 
  99  | test("keeps the supplied palette values available in both themes", async ({ page }) => {
  100 |   const palette = {
  101 |     light: ["#E9EAEE", "#F7F8FA", "#FFFFFF", "#F7F8FA", "#3478F6", "#2563EB", "#202124",
  102 |       "#858B96", "#858B96", "#ECEEF2", "#36B982", "#E8F7F0", "#E66B82", "#FCEEF1"],
  103 |     dark: ["#050619", "#101116", "#000000", "#17181D", "#0878F9", "#0066E8", "#F5F7FA",
  104 |       "#9297A3", "#626875", "#252832", "#35C98A", "#102B24", "#F06478", "#301B23"],
  105 |   };
  106 |   const tokens = ["background", "content", "card", "card-secondary", "primary", "primary-hover",
  107 |     "foreground", "secondary-foreground", "muted-foreground", "border", "success",
  108 |     "success-background", "error", "error-background"];
  109 |   await page.emulateMedia({ colorScheme: "light" });
  110 |   await page.goto("/workspace");
  111 |   const readPalette = () => page.locator("html").evaluate((root, propertyNames) => {
  112 |     const styles = getComputedStyle(root);
  113 |     return propertyNames.map((name) => {
  114 |       const value = styles.getPropertyValue(`--${name}`).trim().toUpperCase();
  115 |       return /^#[0-9A-F]{3}$/.test(value) ? value.replace(/[0-9A-F]/g, "$&$&") : value;
  116 |     });
  117 |   }, tokens);
  118 |   expect(await readPalette()).toEqual(palette.light);
  119 |   await page.emulateMedia({ colorScheme: "dark" });
  120 |   await expect(page.getByRole("button", { name: "Dark mode", exact: true })).toHaveAttribute("aria-pressed", "true");
  121 |   expect(await readPalette()).toEqual(palette.dark);
  122 | });
  123 | 
  124 | test("recovers from an unavailable API when retried", async ({ page }) => {
  125 |   await page.setViewportSize({ width: 320, height: 740 });
  126 |   let ready = false;
  127 |   await page.route("**/api/v1/health/ready", async (route) => {
  128 |     if (ready) {
  129 |       await route.fulfill({ json: { status: "ok" } });
  130 |       return;
  131 |     }
  132 |     await route.fulfill({
  133 |       status: 503,
  134 |       json: { error: { code: "DATABASE_UNAVAILABLE", message: "Try again later.", request_id: "test-request" } },
  135 |     });
  136 |   });
  137 |   await page.goto("/workspace");
  138 |   await expect(page.getByRole("status")).toHaveText("Service unavailable");
  139 |   const headerFits = await page.locator(".brand-label").evaluate((brand) => {
  140 |     const status = document.querySelector(".status-label");
  141 |     return status !== null && brand.getBoundingClientRect().right <= status.getBoundingClientRect().left
  142 |       && document.documentElement.scrollWidth === document.documentElement.clientWidth;
  143 |   });
  144 |   expect(headerFits).toBe(true);
  145 |   ready = true;
  146 |   await page.getByRole("button", { name: "Check service again" }).click();
  147 |   await expect(page.getByRole("status")).toHaveText("Service live");
  148 | });
```