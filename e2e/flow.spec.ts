import { expect, test } from "@playwright/test";

/**
 * The user journey the product promises: register, create a story, land in the
 * workspace with scenes, edit and save, and reach the other modules.
 */
const unique = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

test.describe("core flow", () => {
  test("register, generate a story, edit and save", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Display name").fill("E2E Creator");
    await page.getByLabel("Email").fill(unique());
    await page.getByLabel("Password").fill("a-very-long-password-1");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /Welcome back/i })).toBeVisible();

    // Empty state is real, not decorative.
    await expect(page.getByText(/No projects yet/i)).toBeVisible();

    await page.goto("/studio");
    await page.getByLabel("Working title").fill("E2E: The Second Hour");
    await page.getByLabel("Setting").fill("a rented flat above a shuttered shop");
    await page.getByLabel("Characters").fill("Mira, Arun");
    await page.getByRole("button", { name: /Generate production/i }).click();

    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("E2E");

    // Story tab is the default and shows generated prose.
    const editor = page.getByLabel("Story body");
    await expect(editor).toBeVisible();
    const before = await editor.inputValue();
    expect(before.length).toBeGreaterThan(500);

    await editor.fill(`${before}\n\nAn edited line from the browser test.`);
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByText(/Saved as version 2/)).toBeVisible({ timeout: 20_000 });

    // Other modules render without crashing.
    for (const tab of ["Scenes", "Voice", "Video", "Shorts & thumbnails", "Activity"]) {
      await page.getByRole("button", { name: tab }).click();
      await expect(page.getByRole("tabpanel")).toBeVisible();
    }
  });

  test("rejects a weak password with a visible error", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Display name").fill("Weak");
    await page.getByLabel("Email").fill(unique());
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("unauthenticated dashboard redirects to login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });
});
