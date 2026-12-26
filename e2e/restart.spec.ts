import { expect, test, type Page } from "@playwright/test";

// Acil durdurma -> kaldirma -> hareket izni, gercek filo backend'i uzerinde (ROS koprusu yok: robotlar
// cevrimdisi). Kaldirmak hareketi baslatmaz; robotlar restart_required olur ve ayrica izin bekler.
// Not: backend bellek modunda ve testler ayni sunucuyu paylasir; bu dosya filoyu izin bekler durumda birakir.

async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Kullanıcı adı").fill("ops");
  await page.getByLabel("Parola").fill("e2e-ops-pass");
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/#\/overview$/);
}

/** Canli state'i backend'den aktarir; `online` true ise robotlari bagli gosterir (kopru varmis gibi). */
async function proxyLive(page: Page, online: () => boolean) {
  await page.routeWebSocket(/\/api\/v2\/ws/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((msg) => {
      if (typeof msg !== "string" || !online()) return ws.send(msg);
      const m = JSON.parse(msg) as { type?: string; data?: { robots?: { state: string }[] } };
      if (m.type === "fleet.state") for (const r of m.data?.robots || []) if (r.state === "offline") r.state = "idle";
      ws.send(JSON.stringify(m));
    });
  });
}

test("acil durdurma kaldirilinca hareket izni istenir; bagli olmayan robota izin verilemez", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let online = false;
  await proxyLive(page, () => online);
  await login(page);

  await page.getByRole("button", { name: "ACİL DURDUR" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Evet, filoyu durdur" }).click();
  const estop = page.getByRole("alert").filter({ hasText: "ACİL DURDURMA AKTİF" });
  await expect(estop).toBeVisible();
  // e-stop surerken izin istenmez
  await expect(page.getByRole("button", { name: "Hareket izni ver" })).toHaveCount(0);

  await estop.getByRole("button", { name: "Durdurmayı kaldır" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("Kaldırmak robotları hareket ettirmez");
  await dlg.getByRole("button", { name: "Evet, kaldır" }).click();

  const band = page.getByRole("alert").filter({ hasText: "hareket izni bekleniyor" });
  await expect(band).toContainText("Acil durdurma kalktı, hareket izni bekleniyor: Robot 1, Robot 2");
  await expect(band).toContainText("Bağlı olmayan (izin verilemez): Robot 1, Robot 2");
  await expect(band.getByRole("button", { name: "Hareket izni ver" })).toBeDisabled();

  // Robot bagli gorunse de backend'in ROS koprusu yok. Tum filo icin istek: backend bagli olmayanlari atlar,
  // 200 ve bos 'authorized' doner; panel yaniltici "gonderildi" demez.
  online = true;
  await expect(band).not.toContainText("Bağlı olmayan");
  const all = page.waitForResponse((r) => r.url().endsWith("/api/v2/restart"));
  await band.getByRole("button", { name: "Hareket izni ver" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Evet, izin ver" }).click();
  const allRes = await all;
  expect(allRes.status()).toBe(200);
  expect((await allRes.json()).authorized).toEqual([]);
  await expect(page.getByText(/Gönderilecek izin yok/)).toBeVisible();
  await expect(page.getByText(/Hareket izni gönderildi/)).toHaveCount(0);

  // Tek robot icin istek: backend 409 ROBOT_OFFLINE ile reddeder, panel anlasilir mesaj gosterir
  await page.getByRole("navigation").getByRole("link", { name: "Robotlar" }).click();
  const card = page.getByRole("region", { name: "Robot 1" });
  await expect(card).toContainText("Hareket izni bekliyor");
  const one = page.waitForResponse((r) => r.url().endsWith("/api/v2/restart"));
  await card.getByRole("button", { name: "Hareket izni ver" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Evet, izin ver" }).click();
  const oneRes = await one;
  expect(oneRes.status()).toBe(409);
  expect((await oneRes.json()).error.code).toBe("ROBOT_OFFLINE");
  await expect(page.getByText("Robot bağlı değil, izin iletilemez.")).toBeVisible();
  await expect(band).toBeVisible();                                    // robotlar hala izin bekliyor
  expect(errors).toEqual([]);
});
