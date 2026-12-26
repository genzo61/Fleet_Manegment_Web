// Panel haritasi meta verisi (public/<ad>.json): Nav2 harita yaml'inin panel karsiligi.
// Uretim: otonom repodaki panel_map.py / generate_*.py (bkz. scripts/panel_maps.py).
// Bicim: {"origin": [x, y] | [x, y, yaw], "resolution": m/piksel, "width": piksel, "height": piksel}

export interface MapMeta { width: number; height: number; resolution: number; origin: [number, number] }

/** http: sunucu hata kodu; parse: JSON degil; invalid: alan eksik/bozuk; timeout; network: baglanti */
export type MapErrorKind = "http" | "parse" | "invalid" | "timeout" | "network" | "image";

export class MapLoadError extends Error {
  readonly kind: MapErrorKind;
  readonly detail?: string;
  constructor(kind: MapErrorKind, detail?: string) {
    super(detail ? `${kind}: ${detail}` : kind);
    this.name = "MapLoadError";
    this.kind = kind;
    this.detail = detail;
  }
}

export const MAP_TIMEOUT_MS = 10_000;
// Harita adi backend'den (state.map) gelir ve URL'ye girer: yalniz dosya adi karakterleri.
const MAP_NAME = /^[A-Za-z0-9_-]+$/;

export const isMapName = (name: string) => MAP_NAME.test(name);

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const posInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

/** Ham JSON'u dogrular. Iki elemanli (mevcut) ve uc elemanli (Nav2: x, y, yaw) origin desteklenir;
 *  panel yalniz oteleme cizer, donuk orijin (yaw != 0) robotlari yanlis yere koyacagi icin reddedilir. */
export function parseMapMeta(raw: unknown): MapMeta {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new MapLoadError("invalid", "root");
  const m = raw as Record<string, unknown>;
  const o = m.origin;
  if (!Array.isArray(o) || (o.length !== 2 && o.length !== 3) || !o.every(finite)) throw new MapLoadError("invalid", "origin");
  if (o.length === 3 && Math.abs(o[2]) > 1e-6) throw new MapLoadError("invalid", "origin");
  if (!finite(m.resolution) || m.resolution <= 0) throw new MapLoadError("invalid", "resolution");
  if (!posInt(m.width)) throw new MapLoadError("invalid", "width");
  if (!posInt(m.height)) throw new MapLoadError("invalid", "height");
  return { origin: [o[0], o[1]], resolution: m.resolution, width: m.width, height: m.height };
}

/** <ad>.json'u indirir ve dogrular. `signal` iptal edilirse (harita degisti / bilesen kalkti) asil
 *  AbortError firlatilir; cagiran bunu yok sayar. Zaman asimi MapLoadError("timeout") olur. */
export async function loadMapMeta(name: string, { signal, timeoutMs = MAP_TIMEOUT_MS }:
  { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<MapMeta> {
  if (!isMapName(name)) throw new MapLoadError("invalid", "name");
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
  const onAbort = () => ctl.abort();
  signal?.addEventListener("abort", onAbort);
  // signal'i dinlemeyen fetch uygulamalarinda da zaman asimi / iptal beklemeyi bitirsin
  const aborted = new Promise<never>((_, reject) => {
    ctl.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  });
  const fail = (e: unknown): never => {
    if (timedOut) throw new MapLoadError("timeout");
    if (signal?.aborted) throw e;
    throw new MapLoadError("network", e instanceof Error ? e.message : String(e));
  };
  try {
    if (signal?.aborted) ctl.abort();
    const r = await Promise.race([fetch(`${name}.json`, { signal: ctl.signal }), aborted]).catch(fail);
    if (!r.ok) throw new MapLoadError("http", String(r.status));
    const text = await Promise.race([r.text(), aborted]).catch(fail);
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw new MapLoadError("parse"); }
    return parseMapMeta(raw);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
