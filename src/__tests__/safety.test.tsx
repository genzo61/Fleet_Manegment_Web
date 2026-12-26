import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { StateRobot } from "@/api/live";
import { canRestart, chargeView, GRANT_WAIT_MS, grantState, grantStore, needsRestart } from "@/app/safety";
import RobotCard from "@/components/RobotCard";
import Bands from "@/shell/Bands";
import { call, calls, live, liveState, mockFetch, NOW, renderUi } from "@/test/helpers";

const R = (over: Partial<StateRobot> = {}): StateRobot =>
  ({ name: "robot1", state: "idle", estop: false, battery: 80, x: 1, y: 1, yaw: 0, home: "CH_1", ...over });
const stations = [{ name: "CH_1", type: "charge", x: 1, y: 1 }, { name: "ST_1", type: "storage", x: 10, y: 1 }];
const state = (robots: StateRobot[]) => liveState({ robots, stations });
const SIM = { docked: false, contact: false, charging: false, source: "simulated", fault: null };

beforeEach(() => grantStore.reset());

describe("guvenlik yardimcilari", () => {
  it("hareket izni: e-stop surerken yok, bagli olmayan ve bayat veride verilemez", () => {
    expect(needsRestart(R({ restart_required: true }))).toBe(true);
    expect(needsRestart(R({ restart_required: true, estop: true }))).toBe(false);
    expect(needsRestart(R())).toBe(false);
    expect(canRestart(R({ restart_required: true }), false)).toBe(true);
    expect(canRestart(R({ restart_required: true, state: "offline" }), false)).toBe(false);
    expect(canRestart(R({ restart_required: true }), true)).toBe(false);
  });
  it("sarj adimlari ayri ayri: ulasti, hizalandi, temas, sarj oluyor", () => {
    const s = state([]);
    expect(chargeView(R({ charge: null }), s)).toBeNull();                              // eski backend
    expect(chargeView(R({ x: 8, charge: SIM }), s)).toBeNull();                         // istasyondan uzak
    expect(chargeView(R({ x: 1.3, charge: SIM }), s)!.steps).toEqual({ arrived: true, docked: false, contact: false, charging: false });
    expect(chargeView(R({ x: 1.6, charge: SIM }), s)).toBeNull();                       // 0.5 m disi
    expect(chargeView(R({ charge: { ...SIM, docked: true } }), s)!.steps)
      .toEqual({ arrived: true, docked: true, contact: false, charging: false });
    expect(chargeView(R({ charge: { ...SIM, docked: true, contact: true } }), s)!.steps)
      .toEqual({ arrived: true, docked: true, contact: true, charging: false });
    const c = chargeView(R({ state: "charging", charge: { ...SIM, docked: true, contact: true, charging: true, source: "hardware" } }), s)!;
    expect(c.steps).toEqual({ arrived: true, docked: true, contact: true, charging: true });
    expect(c.estimated).toBe(false);
    const f = chargeView(R({ x: 8, charge: { ...SIM, fault: "DOCK_FAILED" } }), s)!;
    expect(f.fault).toBe("DOCK_FAILED");                                                 // uzakta da hata gorunur
    expect(f.estimated).toBe(true);
  });
});

describe("robot karti: hareket izni", () => {
  it("izin bekleyen robot: uyari, onayli izin, dogru govde", async () => {
    const fetch = mockFetch(() => ({ body: { authorized: ["robot1"], restart_required: { robot1: false } } }));
    const r = R({ restart_required: true });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    expect(screen.getByText("Hareket izni bekliyor")).toBeInTheDocument();
    // izin gelmeden robot hareket edemez: gorev dugmeleri pasif
    expect(screen.getByRole("button", { name: "Şarja gönder" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "İstasyona gönder" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Hareket izni ver" }));
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText("Robot 1 için hareket izni verilsin mi?")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(within(dlg).getByRole("button", { name: "Evet, izin ver" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [url, opts] = call(fetch, 0);
    expect(url).toBe("/api/v2/restart");
    expect(opts.method).toBe("POST");
    expect(JSON.parse(opts.body)).toEqual({ robot: "robot1" });
    expect(await screen.findByText("Hareket izni gönderildi: Robot 1")).toBeInTheDocument();
  });
  it("robot bagli degilse ya da veri bayatsa buton pasif", async () => {
    const off = R({ restart_required: true, state: "offline" });
    const a = await renderUi(<RobotCard r={off} />, { liveValue: live({ state: state([off]) }) });
    const b = screen.getByRole("button", { name: "Hareket izni ver" });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute("title", "Robot bağlı değil: izin iletilemez");
    a.unmount();
    const on = R({ restart_required: true });
    await renderUi(<RobotCard r={on} />, { liveValue: live({ state: state([on]), stale: true, status: "kopuk" }) });
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeDisabled();
  });
  it("acil durdurma surerken izin butonu yok; yetkisiz rol goremez", async () => {
    const r = R({ restart_required: true, estop: true });
    const a = await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    expect(screen.queryByRole("button", { name: "Hareket izni ver" })).toBeNull();
    expect(screen.getByRole("button", { name: "Durdurmayı kaldır" })).toBeInTheDocument();
    a.unmount();
    const w = R({ restart_required: true });
    await renderUi(<RobotCard r={w} />, { role: "erp", liveValue: live({ state: state([w]) }) });
    expect(screen.getByText("Hareket izni bekliyor")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hareket izni ver" })).toBeNull();
  });
  it("backend reddi (ESTOP_ACTIVE) anlasilir mesajla gosterilir", async () => {
    mockFetch(() => ({ status: 409, body: { error: { code: "ESTOP_ACTIVE", message: "robot1: once acil durdurma kaldirilmali" } } }));
    const r = R({ restart_required: true });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    fireEvent.click(screen.getByRole("button", { name: "Hareket izni ver" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Evet, izin ver" }));
    expect(await screen.findByText(/Önce acil durdurma kaldırılmalı/)).toBeInTheDocument();
  });
});

describe("gonderilen izin: robot onayi", () => {
  it("izin yolda (< 6 s) bekliyor, sure dolunca 'onaylanmadi', robot onaylayinca kayit yok", () => {
    const r = R({ restart_required: true });
    grantStore.mark(["robot1"], NOW);
    expect(grantState(r, NOW + 1000)).toBe("pending");
    expect(grantState(r, NOW + GRANT_WAIT_MS + 1)).toBe("unconfirmed");
    expect(grantState(r, NOW + 120_000)).toBeNull();
    expect(grantState(R({ restart_required: false }), NOW + 1000)).toBeNull();   // robot onayladi
    expect(grantState(R({ name: "robot2", restart_required: true }), NOW)).toBeNull();
  });
  it("izinden sonra kart onay bekliyor der ve tekrar izin istemez", async () => {
    mockFetch(() => ({ body: { authorized: ["robot1"], restart_required: { robot1: true } } }));
    const r = R({ restart_required: true });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    fireEvent.click(screen.getByRole("button", { name: "Hareket izni ver" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Evet, izin ver" }));
    expect(await screen.findByText("İzin gönderildi, robot onayı bekleniyor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeDisabled();
    expect(screen.queryByText("Hareket izni bekliyor")).toBeNull();
  });
  it("sure dolup robot hala bekliyorsa yeniden izin istenebilir", async () => {
    grantStore.mark(["robot1"], NOW - GRANT_WAIT_MS - 1000);
    const r = R({ restart_required: true });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    expect(screen.getByText("İzin robotta onaylanmadı, yeniden verin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeEnabled();
  });
  it("backend hicbir izni gondermezse yaniltici 'verildi' denmez", async () => {
    mockFetch(() => ({ body: { authorized: [], restart_required: { robot1: true } } }));
    const r = R({ restart_required: true });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    fireEvent.click(screen.getByRole("button", { name: "Hareket izni ver" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Evet, izin ver" }));
    expect(await screen.findByText(/Gönderilecek izin yok/)).toBeInTheDocument();
    expect(screen.queryByText(/Hareket izni gönderildi/)).toBeNull();
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeEnabled();
  });
  it("bant: onayi beklenen robot ayrica yazilir, izin yalniz digerleri icin acik", async () => {
    grantStore.mark(["robot1"], NOW);
    await renderUi(<Bands />, { liveValue: live({ state: state([R({ restart_required: true })]) }) });
    expect(screen.getByRole("alert").textContent).toContain("Robot onayı bekleniyor: Robot 1");
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeDisabled();
  });
  it("robot izni onaylayinca (restart_required false) kayit temizlenir", async () => {
    grantStore.mark(["robot1"], NOW);
    await renderUi(<Bands />, { liveValue: live({ state: state([R({ restart_required: false })]) }) });
    expect(grantState(R({ restart_required: true }), NOW)).toBeNull();
  });
});

describe("hareket izni bandi", () => {
  it("bekleyen robotlar listelenir, bagli olmayan belirtilir, tum filo icin izin", async () => {
    const fetch = mockFetch(() => ({ body: { authorized: ["robot1"], restart_required: { robot1: false, robot2: true } } }));
    const v = live({ state: state([R({ restart_required: true }), R({ name: "robot2", restart_required: true, state: "offline" }),
                                   R({ name: "robot3" })]) });
    await renderUi(<Bands />, { liveValue: v });
    const band = screen.getByRole("alert");
    expect(band.textContent).toContain("Acil durdurma kalktı, hareket izni bekleniyor: Robot 1, Robot 2");
    expect(band.textContent).toContain("Bağlı olmayan (izin verilemez): Robot 2");
    fireEvent.click(within(band).getByRole("button", { name: "Hareket izni ver" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Evet, izin ver" }));
    await waitFor(() => expect(calls(fetch).some(([u]) => u === "/api/v2/restart")).toBe(true));
    expect(JSON.parse(call(fetch, 0)[1].body)).toEqual({ robot: "all" });
    expect(await screen.findByText("Hareket izni gönderildi: Robot 1")).toBeInTheDocument();
  });
  it("hicbir bekleyen robot bagli degilse ya da veri bayatsa pasif; e-stop surerken bant yok", async () => {
    const a = await renderUi(<Bands />, { liveValue: live({ state: state([R({ restart_required: true, state: "offline" })]) }) });
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeDisabled();
    a.unmount();
    const b = await renderUi(<Bands />, { liveValue: live({ state: state([R({ restart_required: true })]), stale: true, status: "kopuk" }) });
    expect(screen.getByRole("button", { name: "Hareket izni ver" })).toBeDisabled();
    b.unmount();
    await renderUi(<Bands />, { liveValue: live({ state: state([R({ restart_required: true, estop: true })]) }) });
    expect(screen.queryByText(/hareket izni bekleniyor/)).toBeNull();
    expect(screen.getByText(/ACİL DURDURMA AKTİF/)).toBeInTheDocument();
  });
  it("e-stop kaldirma onayi hareketin ayrica izin istedigini soyler", async () => {
    await renderUi(<Bands />, { liveValue: live({ state: state([R({ estop: true })]) }) });
    fireEvent.click(screen.getByRole("button", { name: "Durdurmayı kaldır" }));
    expect(within(screen.getByRole("dialog")).getByText(/Kaldırmak robotları hareket ettirmez/)).toBeInTheDocument();
  });
});

describe("sarj durumu ve pil uyarilari", () => {
  it("sarj adimlari ve hata ayri gosterilir; simulasyon 'tahmini' etiketlenir", async () => {
    const r = R({ charge: { ...SIM, docked: true, fault: "CONTACT_LOST" } });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    const steps = screen.getByRole("list", { name: "Şarj adımları" });
    const done = [...steps.querySelectorAll("li[data-step]")].map((e) => [e.getAttribute("data-step"), e.hasAttribute("data-done")]);
    expect(done).toEqual([["arrived", true], ["docked", true], ["contact", false], ["charging", false]]);
    expect(within(steps).getByText("tahmini")).toBeInTheDocument();
    expect(screen.getByText("Şarj hatası: Şarj teması koptu")).toBeInTheDocument();
  });
  it("sarj oluyor (donanim olcumu): butun adimlar tamam, tahmini etiketi yok (Ingilizce)", async () => {
    const r = R({ state: "charging", charge: { docked: true, contact: true, charging: true, source: "hardware", fault: null } });
    await renderUi(<RobotCard r={r} />, { lang: "en", liveValue: live({ state: state([r]) }) });
    const steps = screen.getByRole("list", { name: "Charging steps" });
    expect(steps.querySelectorAll("li[data-done]")).toHaveLength(4);
    expect(within(steps).getByText("Charging")).toBeInTheDocument();
    expect(within(steps).queryByText("estimated")).toBeNull();
  });
  it("kritik pil kilidi uyarisi", async () => {
    const r = R({ battery: 9, charge_lock: true });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    expect(screen.getByText("Kritik pil: şarj olana kadar görev almaz")).toBeInTheDocument();
  });
  it("ENERGY_INSUFFICIENT: kartta hata, her ekranda bant (kilit uyarisi tekrarlanmaz)", async () => {
    const r = R({ x: 7, battery: 12, loaded: true, charge_lock: true, charge: { ...SIM, fault: "ENERGY_INSUFFICIENT" } });
    const a = await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    expect(screen.getByText("Enerji yetersiz: güvenli duruşta, operatör gerekli")).toBeInTheDocument();
    expect(screen.queryByText("Kritik pil: şarj olana kadar görev almaz")).toBeNull();
    expect(screen.getByText("Şarj hatası: Enerji yetersiz")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Şarj adımları" })).toBeNull();          // istasyondan uzak: yalniz hata
    a.unmount();
    await renderUi(<Bands />, { liveValue: live({ state: state([r]) }) });
    const band = screen.getByRole("alert");
    expect(band.textContent).toContain("ENERJİ YETERSİZ: Robot 1");
    expect(within(band).getByRole("link", { name: "Alarmlar" })).toHaveAttribute("href", "/alarms");
  });
  it("uyari yoksa ek bilgi gosterilmez", async () => {
    const r = R({ x: 8, charge: SIM });
    await renderUi(<RobotCard r={r} />, { liveValue: live({ state: state([r]) }) });
    expect(screen.queryByRole("list", { name: "Şarj adımları" })).toBeNull();
    expect(screen.queryByRole("status", { name: "Güvenlik uyarıları" })).toBeNull();
  });
});
