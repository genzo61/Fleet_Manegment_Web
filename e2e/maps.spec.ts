import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

// Fabrika haritalari gercek filo backend'i uzerinde (dist/'i backend sunar). Backend'in canli
// fleet.state mesaji WebSocket'te araya girilerek yalniz 'map' alani degistirilir: her saha
// duzeni (filo yaml'indaki 'map:') panelde ayri ayri yuklenir.

const PUBLIC = path.resolve(import.meta.dirname, "..", "public");
const LAYOUTS = ["akis", "akis_v3", "indoor_warehouse", "mixed_site"] as const;

async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Kullanıcı adı").fill("ops");
  await page.getByLabel("Parola").fill("e2e-ops-pass");
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/#\/overview$/);
}

/** /api/v2/ws'i backend'e baglar; fleet.state'te map alanini `map()` ile degistirir. */
async function proxyLive(page: Page, map: () => string | null) {
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/api\/v2\/ws/, (ws) => {
    sockets.push(ws);
    const server = ws.connectToServer();
    server.onMessage((msg) => {
      const name = map();
      if (typeof msg !== "string" || !name) return ws.send(msg);
      const m = JSON.parse(msg) as { type?: string; data?: Record<string, unknown> };
      if (m.type === "fleet.state" && m.data) m.data.map = name;
      ws.send(JSON.stringify(m));
    });
  });
  return sockets;
}

const viewBox = (name: string) => {
  const m = JSON.parse(readFileSync(path.join(PUBLIC, `${name}.json`), "utf8")) as
    { origin: number[]; resolution: number; width: number; height: number };
  return `${m.origin[0]} 0 ${m.width * m.resolution} ${m.height * m.resolution}`;
};

for (const name of LAYOUTS) {
  test(`${name} haritasi backend'den yuklenir ve cizilir`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await proxyLive(page, () => name);
    const meta = page.waitForResponse((r) => r.url().endsWith(`/${name}.json`));
    const png = page.waitForResponse((r) => r.url().endsWith(`/${name}.png`));
    await login(page);
    expect((await meta).status()).toBe(200);
    expect((await png).status()).toBe(200);
    const map = page.getByRole("img", { name: "Filo haritası" });
    await expect(map).toHaveAttribute("viewBox", viewBox(name));
    await expect(map.locator("image")).toHaveAttribute("href", `${name}.png`);
    await expect(map).toContainText("Robot 1");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("olmayan harita: uygulama cokmez, hata ve yeniden deneme gorunur", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await proxyLive(page, () => "olmayan_harita");
  await login(page);
  const alert = page.getByRole("alert").filter({ hasText: "olmayan_harita haritası" });
  await expect(alert).toBeVisible();
  await expect(page.getByRole("button", { name: "Yeniden dene" })).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Siparişler" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("canli baglanti kopup geri gelince harita korunur", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sockets = await proxyLive(page, () => "mixed_site");
  const fetched: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith(".json")) fetched.push(path.basename(new URL(r.url()).pathname)); });
  await login(page);
  const map = page.getByRole("img", { name: "Filo haritası" });
  await expect(map).toHaveAttribute("viewBox", viewBox("mixed_site"));
  await sockets.at(-1)!.close();                                    // backend baglantisi koptu
  await expect(page.getByRole("status").filter({ hasText: "Canlı" })).toHaveCount(0);
  await expect(map).toHaveAttribute("viewBox", viewBox("mixed_site"));
  await expect(page.getByRole("status").filter({ hasText: "Canlı" })).toBeVisible({ timeout: 10_000 });  // yeniden baglandi
  expect(sockets.length).toBeGreaterThan(1);
  await expect(map).toContainText("Robot 1");
  expect(fetched).toEqual(["mixed_site.json"]);                       // tekrar indirilmedi, map.json'a dusmedi
  expect(errors).toEqual([]);
});
