import { test, expect } from "@playwright/test";
import { setDefaultDate } from "../utils";
import { installFakeElectronHost } from "../fakeElectronHost";

test.describe("Settings view", () => {
  test("should look fine - light", async ({ page }) => {
    await setDefaultDate(page); // needs to be added before page.goto
    await page.goto("/", { "waitUntil": "networkidle" });
    await page.waitForSelector("img[alt='NENO logo']");
    await page.keyboard.press("Control+.");
    await page.waitForSelector("#browser-storage-load-button");
    await page.click("#browser-storage-load-button");
    await page.getByText("No notes found").waitFor();
    await page.getByAltText("No notes found").waitFor();
    await page.getByLabel("Settings").click();
    // Off the rail, so its tooltip does not cover the page.
    await page.mouse.move(1000, 700);

    await expect(page).toHaveScreenshot("settings-view-light.png", {
      maxDiffPixels: 200,
    });
  });

  test.describe("desktop app", () => {
    // A fixed zone for "last synced".
    test.use({ timezoneId: "UTC" });

    test("should look fine - light", async ({ page }) => {
      await setDefaultDate(page); // needs to be added before page.goto
      // Offline with a reason and commits waiting: every part of auto-sync.
      await installFakeElectronHost(page, {
        repo: true,
        remote: { name: "origin", branch: "main" },
        enabled: true,
        state: "offline",
        unpushedCommits: 2,
        lastSyncedAt: Date.UTC(2030, 0, 2, 13, 45),
        error: null,
        offlineReason:
          "ssh: connect to host nas.local port 22: No route to host",
      });
      // The desktop app opens the folder it had open last.
      await page.goto("/");
      await page.getByText("No notes found").waitFor();
      await page.getByAltText("No notes found").waitFor();
      await page.getByLabel("Settings").click();
      await page.getByRole("button", { name: "Sync now" }).waitFor();
      await page.mouse.move(1000, 700);

      await expect(page).toHaveScreenshot("settings-view-desktop-light.png", {
        maxDiffPixels: 200,
      });
    });
  });
});
