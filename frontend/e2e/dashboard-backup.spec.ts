import { expect, test } from "@playwright/test";

const DEVICE_ID = "1e994a12-2d63-44c8-8d5e-4a79c3ef93bb";
const USER_ID = "user-e2e";
type BackupMetadata = { snapshot: string; key: string; files: Array<{ name: string; sha256: string; iv: number[] }> };

async function expectDialogWithinViewport(page: import("@playwright/test").Page, name: string) {
  const bounds = await page.getByRole("dialog", { name }).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, viewportWidth: window.innerWidth };
  });
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(bounds.viewportWidth);
}

test("browser quick backup encrypts, stores, and restores a file", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let deviceExists = false;
  let storedCiphertext: Buffer | null = null;
  let uploadedObjectKey = "";
  let restoreObjectFetched = false;
  let backupMetadata: BackupMetadata | null = null;
  let historyRun: Record<string, unknown> | null = null;

  await page.addInitScript(({ userId }) => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem(
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "e2e-access-token",
        refresh_token: "e2e-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: expiresAt,
        user: { id: userId, email: "e2e@example.com" },
      }),
    );
  }, { userId: USER_ID });

  await page.route("https://example.supabase.co/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/auth/v1/user") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ id: USER_ID, email: "e2e@example.com" }),
      });
      return;
    }

    if (url.pathname === "/rest/v1/profiles") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ id: USER_ID, org: "E2E Workspace", admin: false }),
      });
      return;
    }

    if (url.pathname === "/rest/v1/devices") {
      const device = {
        id: DEVICE_ID,
        user_id: USER_ID,
        name: "Browser Backup",
        os: "browser",
        folder: "",
        local: "",
        repo: "",
        interval_hours: 0,
        suspended: false,
        seen: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(deviceExists ? [device] : []),
      });
      return;
    }

    if (url.pathname === "/rest/v1/runs") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(historyRun ? [historyRun] : []) });
      return;
    }

    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.route("http://127.0.0.1:3001/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.headers()["content-type"]?.includes("application/json")
      ? request.postDataJSON?.() ?? {}
      : {};

    if (url.pathname === "/api/code") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ code: "VK-E2E1-0001", base: "http://127.0.0.1:3001" }),
      });
      return;
    }

    if (url.pathname === "/api/binaries") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ vaultkeep: [], restic: [] }),
      });
      return;
    }

    if (url.pathname === "/api/device/create") {
      deviceExists = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          device: {
            id: DEVICE_ID,
            user_id: USER_ID,
            name: "Browser Backup",
            os: "browser",
            folder: "",
            local: "",
            repo: "",
            interval_hours: 0,
            suspended: false,
            seen: new Date().toISOString(),
          },
        }),
      });
      return;
    }

    if (url.pathname === "/api/storage/upload") {
      uploadedObjectKey = url.searchParams.get("key") || "";
      storedCiphertext = request.postDataBuffer();
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      return;
    }

    if (url.pathname === "/api/quick-backup") {
      backupMetadata = body as typeof backupMetadata;
      historyRun = {
        id: 1,
        device_id: DEVICE_ID,
        at: new Date().toISOString(),
        kind: "backup",
        ok: true,
        snapshot: backupMetadata?.snapshot,
        ms: 0,
        detail: JSON.stringify({ key: backupMetadata?.key, files: backupMetadata?.files }),
      };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      return;
    }

    if (url.pathname === "/api/quick-restore") {
      if (!backupMetadata) {
        await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "Snapshot not found" }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ run: { key: backupMetadata.key, files: backupMetadata.files } }),
      });
      return;
    }

    if (url.pathname === "/api/storage/download") {
      if (!storedCiphertext) throw new Error("No encrypted object was uploaded");
      restoreObjectFetched = true;
      await route.fulfill({ status: 200, body: storedCiphertext });
      return;
    }

    throw new Error(`Unhandled API request: ${request.method()} ${request.url()}`);
  });

  await page.goto("/dashboard");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(page.url()).origin,
  });
  await expect(page.getByText("No computers enrolled yet.")).toBeVisible();

  await page.getByRole("button", { name: "Protect a computer" }).click();
  await expect(page.getByText("VK-E2E1-0001")).toBeVisible();
  await page.getByRole("tab", { name: "Browser Backup" }).click();
  await expect(page.getByRole("button", { name: "Quick Backup Now" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Quick Backup Now" }).click();
  await (await fileChooserPromise).setFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("encrypted browser backup test payload"),
  });
  await expect(page.getByRole("heading", { name: "Create backup passphrase" })).toBeVisible();
  await expectDialogWithinViewport(page, "Create backup passphrase");
  await expect(page.locator("[aria-labelledby='action-modal-title']")).toHaveAttribute("aria-hidden", "true");
  expect(await page.locator("main").evaluate((element) => Boolean(element.closest("[inert]")))).toBe(true);
  await page.getByRole("button", { name: "Use passphrase" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Cancel passphrase entry" })).toBeFocused();
  await page.getByRole("button", { name: "Suggest a secure passphrase" }).click();
  const passphraseInput = page.locator("#backup-passphrase");
  const passphrase = await passphraseInput.inputValue();
  expect(passphrase).toMatch(/^[a-f0-9]{64}$/);
  await page.getByRole("button", { name: "Copy passphrase" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(passphrase);
  await page.getByRole("button", { name: "Use passphrase" }).click();
  await expect(page.getByText("Quick Backup Completed")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("1 file: notes.txt")).toBeVisible();
  await expect(page.getByText("Copy this snapshot ID now. It will only be shown here once.")).toBeVisible();
  await page.getByRole("button", { name: "Copy snapshot ID" }).click();
  await expect(page.getByRole("button", { name: "Snapshot ID copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe((backupMetadata as BackupMetadata | null)?.snapshot);

  expect(storedCiphertext).not.toBeNull();
  expect(uploadedObjectKey).toContain(`${DEVICE_ID}/`);
  expect(backupMetadata).not.toBeNull();
  const savedMetadata = backupMetadata as unknown as BackupMetadata;
  expect(savedMetadata.key).toContain('"kdf":"PBKDF2-SHA-256"');
  expect(savedMetadata.key).not.toContain("encrypted browser backup test payload");
  await page.getByRole("button", { name: "Done" }).click();
  const agentBackupButton = page.getByRole("button", { name: /Back up now \(Agent\).*Coming soon/ });
  await expect(agentBackupButton).toBeDisabled();
  await expect(agentBackupButton).toContainText("Coming soon");
  await expect(page.getByText(savedMetadata.snapshot, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy snapshot ID from history" })).toHaveCount(0);

  const quickRestoreButton = page.getByRole("button", { name: "Quick Restore", exact: true }).first();
  await quickRestoreButton.click();
  await expectDialogWithinViewport(page, "Quick Restore");
  await page.keyboard.press("Escape");
  await expect(quickRestoreButton).toBeFocused();
  await quickRestoreButton.click();
  await expectDialogWithinViewport(page, "Quick Restore");
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#restore-snapshot-id")).toBeFocused();
  await page.locator("#restore-snapshot-id").fill(savedMetadata.snapshot);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Enter restore passphrase" })).toBeVisible();
  await expectDialogWithinViewport(page, "Enter restore passphrase");
  await page.locator("#backup-passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Unlock backup" }).click();
  await expect(page.getByText("Quick Restore Completed")).toBeVisible({ timeout: 30_000 });
  expect(restoreObjectFetched).toBe(true);
  const layout = await page.evaluate(() => {
    const elements = Array.from(document.querySelectorAll("body *"))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return { tag: element.tagName, className: element.className, right: rect.right, width: rect.width };
      })
      .filter((element) => element.width > 0 && element.right > window.innerWidth + 1)
      .slice(0, 8);
    return { pageWidth: document.documentElement.scrollWidth, viewportWidth: window.innerWidth, elements };
  });
  expect(layout.pageWidth, JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewportWidth);
});
