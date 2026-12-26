// Robot guvenlik ve sarj durumlari (fleet.state.robots[i]): yeniden baslatma izni, pil kilidi, sarj adimlari.
// Anlamlar: ana repo docs/CART_RESILIENCE.md, fleet_core.py ve movera_tasks/charging.py.
import type { FleetState, StateRobot } from "@/api/live";

/** Robot_agent.dock_charger: hassas konumlama yoksa istasyona 0.5 m'den yakin = ulasti. Backend "ulasti"
 *  bilgisini ayrica gondermez; panel bunu robotun kendi sarj istasyonuna uzakligindan turetir. */
export const CHARGE_NEAR_M = 0.5;

export const CHARGE_STEPS = ["arrived", "docked", "contact", "charging"] as const;
export type ChargeStep = (typeof CHARGE_STEPS)[number];

/** Acil durdurma kalkti ama robot hareket izni bekliyor. E-stop surerken izin anlamsizdir (409 ESTOP_ACTIVE). */
export const needsRestart = (r: StateRobot) => !!r.restart_required && !r.estop;
/** Izin yalniz bagli robota iletilebilir (409 ROBOT_OFFLINE); veri bayatsa robotun durumu bilinmez. */
export const canRestart = (r: StateRobot, stale: boolean) => needsRestart(r) && r.state !== "offline" && !stale;

export const energyInsufficient = (r: StateRobot) => r.charge?.fault === "ENERGY_INSUFFICIENT";

function nearHome(r: StateRobot, state: FleetState | null | undefined) {
  const st = state?.stations?.find((s) => s.name === r.home && s.type === "charge");
  if (!st || !Number.isFinite(r.x) || !Number.isFinite(r.y) || !Number.isFinite(st.x) || !Number.isFinite(st.y)) return false;
  return Math.hypot(r.x! - st.x!, r.y! - st.y!) <= CHARGE_NEAR_M;
}

export interface ChargeView {
  steps: Record<ChargeStep, boolean>;
  /** sarj hata kodu (DOCK_FAILED, CONTACT_LOST, CHARGE_NOT_CONFIRMED, ENERGY_INSUFFICIENT ...) */
  fault: string | null;
  /** source = simulated: temas ve akim olculmuyor, tahmin */
  estimated: boolean;
}

/** Sarj adimlari; robot sarjla ilgili degilse (istasyondan uzak, hata yok) null. */
export function chargeView(r: StateRobot, state: FleetState | null | undefined): ChargeView | null {
  const c = r.charge;
  if (!c) return null;
  // Bayraklar ajanin bildirdigi gibi gosterilir (charging.py: sarj -> temas -> hizalanma sarti zaten ajanda)
  const charging = !!c.charging, contact = !!c.contact, docked = !!c.docked;
  const arrived = docked || nearHome(r, state);
  const fault = c.fault || null;
  if (!arrived && !fault && r.state !== "charging") return null;
  return { steps: { arrived, docked, contact, charging }, fault, estimated: c.source !== "hardware" };
}

// ------------------------------------------------------------------ verilen izinler (panel yerel)
// Backend izni gonderir; robot onaylayana kadar (genelde < 1 s) restart_required true kalir, 5 s icinde onay
// gelmezse izin duser (fleet_core restart_confirm_timeout). Panel bu arada tekrar izin istemesin ve durumu
// anlatsin diye gonderilen izinleri kisa sure hatirlar. Zaman: useLive().now (saniyede bir ilerler).
export const GRANT_WAIT_MS = 6_000;      // 5 s onay suresi + pay
const GRANT_FORGET_MS = 60_000;          // bundan eski kayit "onaylanmadi" sayilmaz
const grants = new Map<string, number>();
const listeners = new Set<() => void>();
let version = 0;
const notify = () => { version += 1; listeners.forEach((l) => l()); };

export const grantStore = {
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  snapshot: () => version,
  mark(names: string[], now: number) { names.forEach((n) => grants.set(n, now)); if (names.length) notify(); },
  clear(name: string) { if (grants.delete(name)) notify(); },
  reset() { grants.clear(); notify(); },
};

/** pending: izin yolda, robot onayi bekleniyor; unconfirmed: sure doldu, robot hala izin bekliyor. */
export function grantState(r: StateRobot, now: number): "pending" | "unconfirmed" | null {
  const t = grants.get(r.name);
  if (t == null || !needsRestart(r)) return null;
  const age = now - t;
  if (age < GRANT_WAIT_MS) return "pending";
  return age < GRANT_FORGET_MS ? "unconfirmed" : null;
}
