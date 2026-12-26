// Robot ve yuk olculeri (metre). Kaynak backend'dir: robot profilinden (movera_description
// config/profiles/*.yaml, config/cart/movera_cart.yaml) gelir; panel profil olcusu gommez.
//
// Oncelik (her alan ayri): state.robots[i].dims  >  state.profiles[robot.profile]  >  state.dims  >  LEGACY_DIMS
//   - state.robots[i].dims / profile: karma filo icin robot bazli olcu (null olabilir: filo geneline duser).
//   - state.dims: filo geneli olcu (mevcut sozlesme).
//   - LEGACY_DIMS: backend'in dims gondermedigi eski surumler icin; movera_fleet.settings.Dims varsayilaniyla aynidir.
import type { Dims, FleetState, StateRobot } from "@/api/live";

export const LEGACY_DIMS: Dims = { robot_length: 0.8, robot_width: 0.38, load_length: 1.2, load_width: 0.8 };

// Yalniz gorsel paylar (olcuye eklenmez, ayri cizilir)
export const VISUAL = {
  loadPad: 0.02,      // yuk dikdortgeninin govdeye gore kenar payi
  stationPad: 0.12,   // istasyon cercevesinin yuke gore payi
  ringMin: 0.8,       // secim halkasinin en kucuk yaricapi
  ringPad: 0.1,       // secim halkasi ile robot/yuk kosesi arasi
  holdPad: 0.15,      // bekletme halkasi ile secim halkasi arasi
  glyphMin: 0.32,     // durum gifi en kucuk yaricapi
} as const;

const KEYS = ["robot_length", "robot_width", "load_length", "load_width"] as const;
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Eksik / gecersiz alanlari sonraki kaynaktan tamamlar. */
function merge(...sources: (Partial<Dims> | null | undefined)[]): Dims {
  const out = { ...LEGACY_DIMS };
  for (const k of KEYS) {
    for (const s of sources) {
      if (s && positive(s[k])) { out[k] = s[k] as number; break; }
    }
  }
  return out;
}

export function fleetDims(state: FleetState | null | undefined): Dims {
  return merge(state?.dims);
}

export function robotDims(robot: StateRobot, state: FleetState | null | undefined): Dims {
  const profile = robot.profile ? state?.profiles?.[robot.profile] : undefined;
  return merge(robot.dims, profile, state?.dims);
}

/** Cizim geometrisi: govde, yuk ve gorsel paylar ayri. */
export function robotGeometry(d: Dims, loaded: boolean) {
  const body = { l: d.robot_length, w: d.robot_width };
  const load = { l: d.load_length + 2 * VISUAL.loadPad, w: d.load_width + 2 * VISUAL.loadPad };
  const extent = loaded ? { l: Math.max(body.l, load.l), w: Math.max(body.w, load.w) } : body;
  const ring = Math.max(VISUAL.ringMin, Math.hypot(extent.l, extent.w) / 2 + VISUAL.ringPad);
  return { body, load, ring, hold: ring + VISUAL.holdPad, glyph: Math.max(VISUAL.glyphMin, body.w * 0.5) };
}
