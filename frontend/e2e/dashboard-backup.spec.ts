import { expect, test } from "@playwright/test";

const PASSPHRASE = "correct horse battery staple";
const DEVICE_ID = "browser-device-e2e";
const USER_ID = "user-e2e";

test("browser quick backup encrypts, stores, and restores a file", async ({ page }) => {
  let deviceExists = false;
  let storedCiphertext: Buffer | null = null;
  let restoreObjectFetched = false;
  let backupMetadata: { snapshot: string; key: string; files: Array<{ name: string; sha256: string; iv: number[] }> } | null = null;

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
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }

    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.route("http://127.0.0.1:3001/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postDataJSON?.() ?? {};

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

    if (url.pathname === "/api/storage/presign") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ signedUrl: "https://storage.test/upload/browser-backup" }),
      });
      return;
    }

    if (url.pathname === "/api/quick-backup") {
      backupMetadata = body as typeof backupMetadata;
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

    if (url.pathname === "/api/storage/presign-get") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ signedUrl: "https://storage.test/upload/browser-backup" }),
      });
      return;
    }

    throw new Error(`Unhandled API request: ${request.method()} ${request.url()}`);
  });

  await page.route("https://storage.test/**", async (route) => {
    if (route.request().method() === "PUT") {
      storedCiphertext = route.request().postDataBuffer();
      await route.fulfill({ status: 200, body: "ok" });
      return;
    }

    if (route.request().method() === "GET") {
      if (!storedCiphertext) throw new Error("No encrypted object was uploaded");
      restoreObjectFetched = true;
      await route.fulfill({ status: 200, body: storedCiphertext });
      return;
    }

    await route.fulfill({ status: 405, body: "method not allowed" });
  });

  await page.goto("/dashboard");
  await expect(page.getByText("No computers enrolled yet.")).toBeVisible();

  await page.getByRole("button", { name: "Protect a computer" }).click();
  await expect(page.getByText("VK-E2E1-0001")).toBeVisible();
  await page.getByRole("tab", { name: "Browser Backup" }).click();
  await expect(page.getByRole("button", { name: "Quick Backup Now" })).toBeEnabled();

  const fileChooserPromise = page.waitForEvent("filechooser");
  const passphrasePromise = page.waitForEvent("dialog").then((dialog) => {
    expect(dialog.type()).toBe("prompt");
    expect(dialog.message()).toContain("Create a passphrase");
    return dialog.accept(PASSPHRASE);
  });
  await page.getByRole("button", { name: "Quick Backup Now" }).click();
  await (await fileChooserPromise).setFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("encrypted browser backup test payload"),
  });
  await passphrasePromise;
  await expect(page.getByText("Quick Backup Completed")).toBeVisible({ timeout: 30_000 });

  expect(storedCiphertext).not.toBeNull();
  expect(backupMetadata).not.toBeNull();
  expect(backupMetadata?.key).toContain('"kdf":"PBKDF2-SHA-256"');
  expect(backupMetadata?.key).not.toContain("encrypted browser backup test payload");
  await page.getByRole("button", { name: "Done" }).click();

  let promptCount = 0;
  page.on("dialog", async (dialog) => {
    expect(dialog.type()).toBe("prompt");
    promptCount += 1;
    if (promptCount === 1) await dialog.accept(backupMetadata?.snapshot ?? "");
    else await dialog.accept(PASSPHRASE);
  });
  await page.getByRole("button", { name: "Quick Restore", exact: true }).click();
  await expect(page.getByText("Quick Restore Completed")).toBeVisible({ timeout: 30_000 });
  expect(restoreObjectFetched).toBe(true);
  expect(promptCount).toBe(2);
});
