import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { FleetState, StateRobot } from "@/api/live";
import FleetMap from "@/map/FleetMap";
import { LEGACY_DIMS, robotDims, robotGeometry } from "@/map/dims";
import { loadMapMeta, MapLoadError, parseMapMeta } from "@/map/mapMeta";
import { liveState, renderUi } from "@/test/helpers";

const PUBLIC = path.resolve(import.meta.dirname, "../../public");
const META = { origin: [-4.5, -5.5], resolution: 0.05, width: 1160, height: 760 };

type Reply = { status?: number; text?: string };
/** fetch yerine: URL'ye gore cevap (text ham dondurulur: bozuk JSON da verilebilir). */
function stubFetch(handler: (url: string) => Reply | Promise<Reply>) {
  const fn = vi.fn(async (url: string) => {
    const { status = 200, text = "" } = await handler(url);
    return { ok: status >= 200 && status < 300, status, text: async () => text };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
const json = (v: unknown): Reply => ({ text: JSON.stringify(v) });
const mapCalls = (fn: ReturnType<typeof stubFetch>) => fn.mock.calls.map(([u]) => u).filter((u) => u.endsWith(".json"));

// Test, canli state'i disaridan degistirir (WebSocket'ten yeni fleet.state gelmesi gibi)
const control: { set: (s: FleetState | null) => void } = { set: () => {} };
const setState = (s: FleetState | null) => control.set(s);
function Harness({ initial }: { initial: FleetState | null }) {
  const [s, set] = useState<FleetState | null>(initial);
  useEffect(() => { control.set = set; }, []);
  return <FleetMap state={s} />;
}
const show = (state: FleetState | null, lang: "tr" | "en" = "tr") => renderUi(<Harness initial={state} />, { lang });
const svg = () => screen.findByRole("img", { name: /Filo haritası|Fleet map/ });
// cizilen dikdortgenin [genislik, yukseklik] (metre, 1 um'ye yuvarli: kayan nokta toplami)
const um = (v: string | null) => Math.round(Number(v) * 1e6) / 1e6;
const rects = (c: HTMLElement, sel: string) => [...c.querySelectorAll(sel)].map((e) => [um(e.getAttribute("width")), um(e.getAttribute("height"))]);
const bodies = (c: HTMLElement) => rects(c, ".robot-body");

const robot = (over: Partial<StateRobot>): StateRobot => ({ name: "robot1", state: "idle", x: 2, y: 2, yaw: 0, loaded: false, ...over });
const CART = { robot_length: 2.4, robot_width: 1.4, load_length: 2.8, load_width: 2.0 };
const SMALL = { robot_length: 0.8, robot_width: 0.38, load_length: 1.2, load_width: 0.8 };

describe("harita meta dogrulamasi", () => {
  it("iki ve uc elemanli origin kabul edilir, donuk origin reddedilir", () => {
    expect(parseMapMeta(META).origin).toEqual([-4.5, -5.5]);
    expect(parseMapMeta({ ...META, origin: [-1, -2, 0] }).origin).toEqual([-1, -2]);
    expect(() => parseMapMeta({ ...META, origin: [-1, -2, 0.5] })).toThrow(/origin/);
  });
  it("eksik / bozuk alanlar ayri ayri yakalanir", () => {
    const noOrigin = { resolution: META.resolution, width: META.width, height: META.height };
    const cases: [unknown, string][] = [
      [noOrigin, "origin"], [{ ...META, origin: [1] }, "origin"], [{ ...META, origin: [1, "x"] }, "origin"],
      [{ ...META, resolution: 0 }, "resolution"], [{ ...META, resolution: -0.05 }, "resolution"],
      [{ ...META, resolution: "0.05" }, "resolution"], [{ ...META, width: 0 }, "width"], [{ ...META, height: 1.5 }, "height"],
      [null, "root"], [[1, 2], "root"],
    ];
    for (const [raw, field] of cases) {
      const err = (() => { try { parseMapMeta(raw); } catch (e) { return e; } return null; })();
      expect(err, JSON.stringify(raw)).toBeInstanceOf(MapLoadError);
      expect((err as MapLoadError).kind).toBe("invalid");
      expect((err as MapLoadError).detail).toBe(field);
    }
  });
  it("HTTP hatasi, bozuk JSON ve guvensiz ad", async () => {
    stubFetch(() => ({ status: 404 }));
    await expect(loadMapMeta("akis")).rejects.toMatchObject({ kind: "http", detail: "404" });
    stubFetch(() => ({ text: "{origin: bozuk" }));
    await expect(loadMapMeta("akis")).rejects.toMatchObject({ kind: "parse" });
    const fn = stubFetch(() => json(META));
    await expect(loadMapMeta("../secret")).rejects.toMatchObject({ kind: "invalid", detail: "name" });
    expect(fn).not.toHaveBeenCalled();
  });
  it("zaman asimi (fetch hic donmese de)", async () => {
    stubFetch(() => new Promise<Reply>(() => {}));
    await expect(loadMapMeta("akis", { timeoutMs: 20 })).rejects.toMatchObject({ kind: "timeout" });
  });
  it("cagiran iptal ederse zaman asimi degil iptal hatasi doner", async () => {
    stubFetch(() => new Promise<Reply>(() => {}));
    const ctl = new AbortController();
    const p = loadMapMeta("akis", { signal: ctl.signal, timeoutMs: 5000 });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("FleetMap hata yonetimi", () => {
  it("JSON 404: anlasilir hata, yeniden deneme haritayi yukler", async () => {
    let fail = true;
    const fn = stubFetch(() => (fail ? { status: 404 } : json(META)));
    const { container } = await show(liveState({ map: "akis" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("akis haritası sunucudan alınamadı (HTTP 404)");
    expect(container.querySelector(".robot-g")).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" }));
    expect(await svg()).toHaveAttribute("viewBox", "-4.5 0 58 38");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mapCalls(fn)).toEqual(["akis.json", "akis.json"]);
  });
  it("bozuk JSON ve eksik origin: uygulama cokmez, robot cizilmez (Ingilizce)", async () => {
    stubFetch(() => ({ text: "<html>404</html>" }));
    const a = await show(liveState({ map: "akis" }), "en");
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read map akis (malformed JSON)");
    expect(a.container.querySelector(".robot-g")).toBeNull();
    a.unmount();
    stubFetch(() => json({ resolution: 0.05, width: 10, height: 10 }));
    const b = await show(liveState({ map: "akis" }));
    expect((await screen.findByRole("alert")).textContent).toContain("harita bilgisi geçersiz");
    expect(b.container.querySelector(".robot-g")).toBeNull();
  });
  it("gecersiz resolution reddedilir", async () => {
    stubFetch(() => json({ ...META, resolution: 0 }));
    await show(liveState({ map: "akis" }));
    expect((await screen.findByRole("alert")).textContent).toContain("geçersiz");
  });
  it("PNG 404: konumlar cizilir, uyari ve yeniden deneme gorseli tekrar ister", async () => {
    stubFetch(() => json(META));
    const { container } = await show(liveState({ map: "akis" }));
    await svg();
    const img = container.querySelector("image")!;
    expect(img.getAttribute("href")).toBe("akis.png");
    fireEvent.error(img);
    expect((await screen.findByRole("alert")).textContent).toContain("akis harita görseli yüklenemedi");
    expect(container.querySelector("image")).toBeNull();
    expect(container.querySelectorAll(".robot-g")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" }));
    await waitFor(() => expect(container.querySelector("image")?.getAttribute("href")).toBe("akis.png?r=1"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("harita degisimi: eski veri temizlenir, geciken eski istek yeni haritayi ezmez", async () => {
    const pending: Record<string, (r: Reply) => void> = {};
    stubFetch((url) => new Promise<Reply>((res) => { pending[url] = res; }));
    await show(liveState({ map: "akis" }));
    await waitFor(() => expect(pending["akis.json"]).toBeDefined());
    act(() => setState(liveState({ map: "mixed_site" })));
    await waitFor(() => expect(pending["mixed_site.json"]).toBeDefined());
    await act(async () => pending["mixed_site.json"](json({ origin: [-2, -12], resolution: 0.05, width: 920, height: 480 })));
    expect(await svg()).toHaveAttribute("viewBox", "-2 0 46 24");
    await act(async () => pending["akis.json"](json(META)));        // gec gelen eski cevap
    expect(screen.getByRole("img", { name: "Filo haritası" })).toHaveAttribute("viewBox", "-2 0 46 24");
    expect(document.querySelector("image")?.getAttribute("href")).toBe("mixed_site.png");
    // A haritasina geri donus: B'nin verisi kullanilmaz, yukleniyor gorunur
    act(() => setState(liveState({ map: "akis" })));
    expect(screen.getByText("Harita yükleniyor")).toBeInTheDocument();
  });
  it("zaman asimi hata olarak gosterilir ve yeniden denenebilir", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let hang = true;
      stubFetch(() => (hang ? new Promise<Reply>(() => {}) : json(META)));
      await show(liveState({ map: "akis" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(10_500); });
      expect((await screen.findByRole("alert")).textContent).toContain("zaman aşımına uğradı");
      hang = false;
      fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" }));
      expect(await svg()).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
  it("backend baglantisi kesilip geri gelince harita korunur, tekrar indirilmez", async () => {
    const fn = stubFetch(() => json(META));
    await show(liveState({ map: "akis_v3" }));
    await svg();
    act(() => setState(null));                     // kopma: state yok
    expect(screen.getByRole("img", { name: "Filo haritası" })).toBeInTheDocument();
    expect(document.querySelectorAll(".robot-g")).toHaveLength(0);
    act(() => setState(liveState({ map: "akis_v3" })));
    expect(document.querySelectorAll(".robot-g")).toHaveLength(2);
    expect(mapCalls(fn)).toEqual(["akis_v3.json"]);  // varsayilan map.json'a dusmez
  });
  it("ilk state gelmeden varsayilan harita istenmez", async () => {
    const fn = stubFetch(() => json(META));
    await show(null);
    expect(screen.getByText("Harita yükleniyor")).toBeInTheDocument();
    expect(fn).not.toHaveBeenCalled();
  });
  it("konumu bilinmeyen robot (0, 0)'a cizilmez", async () => {
    stubFetch(() => json(META));
    const { container } = await show(liveState({ map: "akis", robots: [robot({}), robot({ name: "robot2", x: undefined })] }));
    await svg();
    expect(container.querySelectorAll(".robot-g")).toHaveLength(1);
  });
});

describe("robot olculeri ve olcek", () => {
  it("small profil: govde gercek olcude (gorsel pay govdeye eklenmez)", async () => {
    stubFetch(() => json(META));
    const { container } = await show(liveState({ map: "akis", profile: "small", dims: SMALL, robots: [robot({})] }));
    await svg();
    expect(bodies(container)).toEqual([[0.8, 0.38]]);
  });
  it("MOVERA Cart: backend olculeri kullanilir (2.40 x 1.40)", async () => {
    stubFetch(() => json(META));
    const { container } = await show(liveState({ map: "akis", profile: "movera_cart", dims: CART, robots: [robot({ name: "cart1" })] }));
    await svg();
    expect(bodies(container)).toEqual([[2.4, 1.4]]);
  });
  it("karma filo: her robot kendi olcusunu kullanir (robot dims > profiles > state.dims)", async () => {
    stubFetch(() => json(META));
    const state = liveState({
      map: "mixed_site", dims: SMALL, profiles: { movera_cart: CART, port_large: { robot_length: 1.6, robot_width: 0.9 } },
      robots: [robot({ name: "robot1", profile: "small" }), robot({ name: "cart1", profile: "movera_cart", x: 8 }),
               robot({ name: "big1", profile: "port_large", x: 14 }), robot({ name: "x1", x: 20, dims: { robot_length: 1.1 } })],
    });
    const { container } = await show(state);
    await svg();
    expect(bodies(container)).toEqual([[0.8, 0.38], [2.4, 1.4], [1.6, 0.9], [1.1, 0.38]]);
  });
  it("yuklu robot: yuk robotun kendi yuk olcusuyle, govdeden ayri cizilir", async () => {
    stubFetch(() => json(META));
    const state = liveState({
      map: "mixed_site", dims: SMALL, profiles: { movera_cart: CART },
      robots: [robot({ name: "robot1", loaded: true, pallet: "p1" }), robot({ name: "cart1", profile: "movera_cart", loaded: true, x: 9 }),
               robot({ name: "cart2", profile: "movera_cart", loaded: false, x: 15 })],
    });
    const { container } = await show(state);
    await svg();
    expect(rects(container, ".robot-load")).toEqual([[1.24, 0.84], [2.84, 2.04]]);
    expect(bodies(container)).toEqual([[0.8, 0.38], [2.4, 1.4], [2.4, 1.4]]);
    const rings = [...container.querySelectorAll(".robot-ring")].map((e) => Number(e.getAttribute("r")));
    expect(rings[1]).toBeGreaterThan(Math.hypot(2.84, 2.04) / 2);   // halka yuku de kapsar
    expect(rings[2]).toBeGreaterThan(Math.hypot(2.4, 1.4) / 2);
    expect(rings[1]).toBeGreaterThan(rings[2]);
  });
  it("backend robot dims / profile null gonderirse filo geneline duser", () => {
    const state = liveState({ dims: SMALL, profiles: { movera_cart: CART } });
    expect(robotDims(robot({ profile: null, dims: null }), state)).toEqual(SMALL);
    expect(robotDims(robot({ profile: "movera_cart", dims: null }), state)).toEqual(CART);
    expect(robotDims(robot({ profile: "bilinmeyen", dims: null }), state)).toEqual(SMALL);
  });
  it("olcu kaynagi yoksa eski backend varsayilani; gecersiz deger atlanir", () => {
    expect(robotDims(robot({}), null)).toEqual(LEGACY_DIMS);
    expect(robotDims(robot({ dims: { robot_length: -1, robot_width: 0 } }), liveState({ dims: CART }))).toEqual(CART);
    const g = robotGeometry(SMALL, false);
    expect(g.body).toEqual({ l: 0.8, w: 0.38 });
    expect(g.ring).toBe(0.8);
  });
});

describe("dort fabrika duzeni", () => {
  const png = (name: string) => {
    const b = readFileSync(path.join(PUBLIC, `${name}.png`));
    expect(b.subarray(1, 4).toString(), `${name}.png PNG degil`).toBe("PNG");
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  };
  const LAYOUTS: [string, string][] = [
    ["akis", "-4.5 0 58 38"], ["akis_v3", "-4.5 0 58 38"],
    ["indoor_warehouse", "-4.5 0 38 24"], ["mixed_site", "-2 0 46 24"],
  ];
  for (const [name, viewBox] of LAYOUTS) {
    it(`${name}: JSON gecerli, PNG boyutu ayni, panel ayri yukler`, async () => {
      const raw = readFileSync(path.join(PUBLIC, `${name}.json`), "utf8");
      const meta = parseMapMeta(JSON.parse(raw));
      expect(png(name)).toEqual({ width: meta.width, height: meta.height });
      const fn = stubFetch((url) => (url === `${name}.json` ? { text: raw } : { status: 404 }));
      const { container } = await show(liveState({ map: name }));
      expect(await svg()).toHaveAttribute("viewBox", viewBox);
      expect(container.querySelector("image")?.getAttribute("href")).toBe(`${name}.png`);
      expect(mapCalls(fn)).toEqual([`${name}.json`]);
    });
  }
  it("kapali depo haritasi SLAM 'map' cercevesinde (orijin = dunya orijini - home (3.5, 3.0))", () => {
    const meta = parseMapMeta(JSON.parse(readFileSync(path.join(PUBLIC, "indoor_warehouse.json"), "utf8")));
    expect(meta.origin).toEqual([-4.5, -4.0]);
  });
});

describe("bolgeler", () => {
  it("sabit fabrika bolgeleri yalniz fabrika haritasinda; diger sahalarda state.zones ya da hic", async () => {
    stubFetch(() => json(META));
    const a = await show(liveState({ map: "map" }));
    await svg();
    expect(a.container.querySelectorAll(".zone").length).toBeGreaterThan(0);
    a.unmount();
    const b = await show(liveState({ map: "mixed_site" }));
    await svg();
    expect(b.container.querySelectorAll(".zone")).toHaveLength(0);
    b.unmount();
    const c = await show(liveState({ map: "port", zones: { yard: { label: "Saha", rect: [1, 1, 4, 4] } } }));
    await svg();
    expect([...c.container.querySelectorAll(".zone")].map((e) => e.getAttribute("class"))).toEqual(["zone zone-yard"]);
  });
});
