import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Audit from "@/screens/Audit";
import License from "@/screens/License";
import Profile from "@/screens/Profile";
import Users, { generatePassword } from "@/screens/Users";
import { AccountBand } from "@/shell/Bands";
import { calls, demoLicense, mockFetch, renderUi } from "@/test/helpers";

const USERS = {
  items: [
    { id: 1, username: "admin-user", display_name: "Ali", email: "", role: "admin", active: true,
      must_change_password: false, created_at: 1, last_login_at: null },
    { id: 2, username: "ops", display_name: "", email: "ops@ornek.com", role: "operator", active: true,
      must_change_password: true, created_at: 1, last_login_at: null },
  ],
  max_users: 10, active_users: 2,
};

describe("kullanicilar", () => {
  it("liste, koltuk sayaci; admin kendi rolunu degistiremez", async () => {
    mockFetch(() => ({ body: USERS }));
    await renderUi(<Users />, { role: "admin" });
    expect(await screen.findByText("@ops · ops@ornek.com")).toBeInTheDocument();
    expect(screen.getByText("2 / 10 aktif kullanıcı")).toBeInTheDocument();
    expect(screen.getByLabelText("Rol: admin-user")).toBeDisabled();
    expect(screen.getByLabelText("Rol: ops")).not.toBeDisabled();
  });

  it("rol degisikligi PATCH ile gider", async () => {
    const fetch = mockFetch((url) => ({ body: url.endsWith("/users") ? USERS : USERS.items[1] }));
    await renderUi(<Users />, { role: "admin" });
    fireEvent.change(await screen.findByLabelText("Rol: ops"), { target: { value: "technician" } });
    await waitFor(() => expect(calls(fetch).some(([u, o]) => u === "/api/v2/users/2" && o.method === "PATCH")).toBe(true));
    const [, opts] = calls(fetch).find(([u]) => u === "/api/v2/users/2")!;
    expect(JSON.parse(opts.body)).toEqual({ role: "technician" });
  });

  it("kullanici ekleme: istemci dogrulamasi ve dogru govde", async () => {
    const fetch = mockFetch((_url, o) => ({ status: o.method === "POST" ? 201 : 200,
      body: o.method === "POST" ? USERS.items[1] : USERS }));
    await renderUi(<Users />, { role: "admin" });
    fireEvent.click(await screen.findByRole("button", { name: "Kullanıcı ekle" }));
    const dlg = screen.getByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText(/Kullanıcı adı/), { target: { value: "A B" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Kullanıcı ekle" }));
    expect(await within(dlg).findByRole("alert")).toHaveTextContent("küçük harf");
    expect(calls(fetch).some(([, o]) => o.method === "POST")).toBe(false);
    fireEvent.change(within(dlg).getByLabelText(/Kullanıcı adı/), { target: { value: "Sap.User" } });
    fireEvent.change(within(dlg).getByLabelText(/^Rol/), { target: { value: "erp" } });
    fireEvent.change(within(dlg).getByLabelText(/^Parola/), { target: { value: "erp-parola-123" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Kullanıcı ekle" }));
    await waitFor(() => expect(calls(fetch).some(([, o]) => o.method === "POST")).toBe(true));
    const [url, opts] = calls(fetch).find(([, o]) => o.method === "POST")!;
    expect(url).toBe("/api/v2/users");
    expect(JSON.parse(opts.body)).toMatchObject({ username: "sap.user", role: "erp", password: "erp-parola-123",
                                                  must_change_password: true });
  });

  it("lisans dolunca ekleme kapali", async () => {
    mockFetch(() => ({ body: { ...USERS, max_users: 2 } }));
    await renderUi(<Users />, { role: "admin" });
    expect(await screen.findByRole("button", { name: "Kullanıcı ekle" })).toBeDisabled();
  });

  it("uretilen parola 14 karakter ve her seferinde farkli", () => {
    const a = generatePassword();
    expect(a).toHaveLength(14);
    expect(a).not.toBe(generatePassword());
  });
});

describe("profil", () => {
  it("izinler listelenir; parola tekrar uyusmazsa gonderilmez, uyusunca gider", async () => {
    const fetch = mockFetch(() => ({ body: { ok: true } }));
    await renderUi(<Profile />, { role: "erp" });
    expect(screen.getByText("Sipariş oluşturma ve iptal")).toBeInTheDocument();
    expect(screen.queryByText(/Filo kontrolü/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Mevcut parola"), { target: { value: "eski-parola-1" } });
    fireEvent.change(screen.getByLabelText("Yeni parola"), { target: { value: "yeni-parola-12" } });
    fireEvent.change(screen.getByLabelText(/tekrar/), { target: { value: "yeni-parola-13" } });
    fireEvent.click(screen.getByRole("button", { name: "Parola değiştir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Parolalar aynı değil");
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/tekrar/), { target: { value: "yeni-parola-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Parola değiştir" }));
    await waitFor(() => expect(calls(fetch)[0][0]).toBe("/api/v2/auth/password"));
    expect(JSON.parse(calls(fetch)[0][1].body)).toEqual({ old_password: "eski-parola-1", new_password: "yeni-parola-12" });
  });

  it("yonetim kisayollari yalniz yetkiliye", async () => {
    const { unmount } = await renderUi(<Profile />, { role: "operator" });
    expect(screen.queryByRole("link", { name: /Kullanıcılar/ })).toBeNull();
    unmount();
    await renderUi(<Profile />, { role: "admin" });
    expect(screen.getByRole("link", { name: /Kullanıcılar/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Denetim kaydı/ })).toBeInTheDocument();
  });
});

describe("lisans", () => {
  it("ozet, kapali modul ve yukleme", async () => {
    const fetch = mockFetch(() => ({ body: demoLicense({ status: "valid" }) }));
    const lic = demoLicense({ status: "valid", customer: "Yektemak", expires: "2028-01-01", days_left: 12,
                              modules: ["analytics"], license_id: "MOV-1" });
    await renderUi(<License />, { role: "admin", license: lic });
    expect(screen.getByText("Yektemak")).toBeInTheDocument();
    expect(screen.getByText("(12 gün kaldı)")).toBeInTheDocument();
    expect(screen.getByText("Geçerli")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/lisans metnini/), { target: { value: "  abc.defghijklmn  " } });
    fireEvent.click(screen.getByRole("button", { name: "Lisans yükle" }));
    await waitFor(() => expect(calls(fetch).some(([u, o]) => u === "/api/v2/license" && o.method === "PUT")).toBe(true));
    expect(JSON.parse(calls(fetch).find(([, o]) => o.method === "PUT")![1].body)).toEqual({ text: "abc.defghijklmn" });
  });

  it("yetkisiz kullanici yukleme alanini gormez", async () => {
    await renderUi(<License />, { role: "operator" });
    expect(screen.queryByRole("button", { name: "Lisans yükle" })).toBeNull();
  });

  it("bantlar: demo, bitti (salt okunur), parola degistir", async () => {
    let r = await renderUi(<AccountBand />, { role: "operator" });
    expect(screen.getByText(/Demo modu/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Lisansı yönet" })).toBeNull();
    r.unmount();
    r = await renderUi(<AccountBand />, { role: "admin", license: demoLicense({ status: "expired", read_only: true }) });
    expect(screen.getByText(/salt okunur/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lisansı yönet" })).toBeInTheDocument();
    r.unmount();
    await renderUi(<AccountBand />, { role: "admin", license: demoLicense({ status: "valid" }) });
    expect(screen.queryByText(/Demo modu|salt okunur/)).toBeNull();
  });
});

describe("denetim kaydi", () => {
  it("kayitlar cevrilir ve filtre sorguya gider", async () => {
    const fetch = mockFetch(() => ({ body: { items: [
      { id: 2, at: 1_800_000_000, actor: "boss", role: "admin", action: "user.update", target: "ops",
        detail: { role: ["operator", "viewer"] }, ip: "10.0.0.5" },
      { id: 1, at: 1_800_000_000, actor: "-", role: "", action: "auth.login_failed", target: "kimse", detail: {}, ip: "" },
    ], next: null } }));
    await renderUi(<Audit />, { role: "admin" });
    expect(await screen.findByText("Kullanıcıyı güncelledi")).toBeInTheDocument();
    expect(screen.getByText("role: operator → viewer")).toBeInTheDocument();
    expect(screen.getAllByText("Başarısız giriş").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Eylem"), { target: { value: "estop" } });
    await waitFor(() => expect(calls(fetch).some(([u]) => u.includes("action=estop"))).toBe(true));
  });
});
