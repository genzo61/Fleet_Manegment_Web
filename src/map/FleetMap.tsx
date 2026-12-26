import { memo, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FleetState, Plan, StateRobot, StateStation } from "@/api/live";
import { useT } from "@/app/i18n";
import { useLive } from "@/app/live";
import Icon from "@/components/Icon";
import { robotColor, robotLabel } from "@/components/Status";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/card";
import { fleetDims, robotDims, robotGeometry, VISUAL } from "@/map/dims";
import { loadMapMeta, MapLoadError, type MapMeta } from "@/map/mapMeta";

type View = { x: number; y: number; w: number; h: number };
export type Selection = { pick?: string; drop?: string };

// Fabrika bolgeleri (dunyadaki zeminlerle ayni; cx, cy, sx, sy metre) yalniz 'map' (fabrika) haritasinda.
// Liman bolgeleri state.zones'tan gelir; bolgesi tanimsiz sahalarda (akis, kapali depo, karma) bolge cizilmez.
const FACTORY_ZONES = [
  { key: "inbound", cx: 7.5, cy: -8.6, sx: 11, sy: 6.4 }, { key: "storage", cx: 21.5, cy: -8.6, sx: 13, sy: 6.4 },
  { key: "production", cx: 20.5, cy: 6.0, sx: 15, sy: 3.8 }, { key: "outbound", cx: 31.3, cy: 0, sx: 5, sy: 9 },
  { key: "charge", cx: 0.6, cy: 0, sx: 2.6, sy: 5.4 },
];

const placed = (r: StateRobot) => Number.isFinite(r.x) && Number.isFinite(r.y);

type MapLoad = { name: string; attempt: number; meta?: MapMeta; error?: MapLoadError };

/** Harita meta verisi. Sonuc (name, attempt) ile etiketlenir: harita degisince onceki haritanin verisi
 *  hic kullanilmaz, geciken eski istek iptal edilir ve sonucu yok sayilir. */
function useMapMeta(name: string | null, attempt: number): MapLoad | null {
  const [res, setRes] = useState<MapLoad | null>(null);
  useEffect(() => {
    if (!name) return undefined;
    const ctl = new AbortController();
    loadMapMeta(name, { signal: ctl.signal }).then(
      (meta) => { if (!ctl.signal.aborted) setRes({ name, attempt, meta }); },
      (e: unknown) => {
        if (ctl.signal.aborted) return;
        setRes({ name, attempt, error: e instanceof MapLoadError ? e : new MapLoadError("network", String(e)) });
      });
    return () => ctl.abort();
  }, [name, attempt]);
  return res && res.name === name && res.attempt === attempt ? res : null;
}

// Durum gifi (robot donse de dik kalir): gorevde ucgen, bosta daire, sarj simsek, e-stop kare, cevrimdisi carpi
function Glyph({ s, r }: { s: string; r: number }) {
  const k = r * 0.42;
  if (s === "busy") return <path d={`M ${-k * 0.6} ${-k} L ${k} 0 L ${-k * 0.6} ${k} Z`} fill="#fff" />;
  if (s === "charging") return <path d={`M ${k * 0.2} ${-k} L ${-k * 0.6} ${k * 0.15} L 0 ${k * 0.15} L ${-k * 0.2} ${k} L ${k * 0.6} ${-k * 0.15} L 0 ${-k * 0.15} Z`} fill="#fff" />;
  if (s === "estop") return <rect x={-k * 0.75} y={-k * 0.75} width={k * 1.5} height={k * 1.5} fill="#fff" />;
  if (s === "offline" || s === "error") return <path d={`M ${-k} ${-k} L ${k} ${k} M ${k} ${-k} L ${-k} ${k}`} stroke="#fff" strokeWidth={k * 0.35} />;
  if (s === "reserve") return <path d={`M ${-k * 0.6} ${-k} v ${2 * k} M ${k * 0.6} ${-k} v ${2 * k}`} stroke="#fff" strokeWidth={k * 0.4} />;
  return <circle r={k * 0.55} fill="#fff" />;
}

const Stations = memo(function Stations({ stations, Y, deg, LL, LW, selection, highlight, onStation }: {
  stations: StateStation[]; Y: (y: number) => number; deg: (yaw: number) => number; LL: number; LW: number;
  selection?: Selection; highlight?: Set<string>; onStation?: ((s: StateStation) => void) | null }) {
  return (
    <g>
      {stations.map((s) => {
        const sel = selection?.pick === s.name ? "pick" : selection?.drop === s.name ? "drop" : "";
        const hl = highlight?.has?.(s.name) ? "highlight" : "";
        const clickable = onStation && s.type !== "charge";
        return (
          <g key={s.name} transform={`translate(${s.x} ${Y(s.y ?? 0)}) rotate(${deg(s.yaw ?? 0)})`}
             className={`station st-${s.type} ${s.pallet ? "full" : "empty"} ${s.reserved_by ? "reserved" : ""} ${sel} ${hl}${clickable ? " clickable" : ""}`}
             onClick={clickable ? (e) => { e.stopPropagation(); onStation(s); } : undefined}>
            <title>{`${s.name}${s.pallet ? ` · ${s.pallet}` : ""}${s.reserved_by ? ` · ${s.reserved_by}` : ""}`}</title>
            <rect x={-(LL / 2 + VISUAL.stationPad)} y={-(LW / 2 + VISUAL.stationPad)} width={LL + 2 * VISUAL.stationPad}
                  height={LW + 2 * VISUAL.stationPad} className="st-frame" />
            {s.pallet && <rect x={-LL / 2} y={-LW / 2} width={LL} height={LW} className="st-pallet" />}
          </g>
        );
      })}
      {stations.map((s) => (
        <text key={`${s.name}l`} x={s.x} y={Y(s.y ?? 0) + (s.type === "charge" ? 1.05 : LL / 2 + 0.65)} className="st-label">{s.name}</text>
      ))}
    </g>
  );
});

export default function FleetMap({ state, plans = {}, selection, onStation, selectedRobot, onRobot, highlight, height }: {
  state: FleetState | null; plans?: Record<string, Plan>; selection?: Selection;
  onStation?: ((s: StateStation) => void) | null; selectedRobot?: string | null; onRobot?: (name: string) => void;
  highlight?: Set<string>; height?: number }) {
  const t = useT();
  const { now } = useLive();
  // Baglanti koparken (state null) son harita korunur; ilk state gelmeden varsayilan harita yuklenmez
  const current = state ? state.map || "map" : null;
  const [lastMap, setLastMap] = useState(current);
  if (current && current !== lastMap) setLastMap(current);
  const mapName = current ?? lastMap;
  const [attempt, setAttempt] = useState(0);
  const loaded = useMapMeta(mapName, attempt);
  const meta = loaded?.meta ?? null;
  const imgKey = `${mapName}#${attempt}`;
  const [imgFailed, setImgFailed] = useState<string | null>(null);
  const retry = () => setAttempt((a) => a + 1);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View | null>(null);           // SVG birimleri
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; dist: number | null } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const base = useMemo(() => {
    if (!meta) return null;
    const w = meta.width * meta.resolution, h = meta.height * meta.resolution;
    return { x: meta.origin[0], y: 0, w, h, top: meta.origin[1] + h };
  }, [meta]);
  useEffect(() => {
    setView(base ? { x: base.x, y: base.y, w: base.w, h: base.h } : null);
  }, [base]);

  const zoom = useCallback((factor: number, cx?: number, cy?: number) => {
    setView((v) => {
      if (!v || !base) return v;
      const w = Math.min(base.w * 1.5, Math.max(base.w / 12, v.w * factor));
      const h = w * (base.h / base.w);
      const px = cx ?? v.x + v.w / 2, py = cy ?? v.y + v.h / 2;
      return { x: px - (px - v.x) * (w / v.w), y: py - (py - v.y) * (h / v.h), w, h };
    });
  }, [base]);

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const m = svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
  };
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const p = toSvg(e); zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y); };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [zoom, view !== null]);   // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!view) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false, dist: null };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current.dist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const svg = svgRef.current!;
    const scale = drag.current.view.w / svg.clientWidth;
    if (pointers.current.size === 2 && drag.current.dist) {          // iki parmakla yakinlastirma
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0) { zoom(drag.current.dist / d); drag.current.dist = d; }
      return;
    }
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      drag.current.moved = true;
      svg.setPointerCapture?.(e.pointerId);
    }
    if (drag.current.moved) {
      const v = drag.current.view;
      setView({ ...v, x: v.x - dx * scale, y: v.y - dy * scale });
    }
  };
  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setTimeout(() => { drag.current = null; }, 0);
  };
  const guardClick = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { if (!drag.current?.moved) fn(...a); };

  if (loaded?.error) {
    return (
      <Empty role="alert" className="flex flex-col items-center gap-3 rounded-b-md bg-[var(--map-floor)]" style={height ? { height } : undefined}>
        <span><Icon name="warn" size={18} className="mr-1.5 inline align-[-3px]" />{t(`map.error.${loaded.error.kind}`, { map: mapName ?? "", status: loaded.error.detail ?? "" })}</span>
        <Button size="sm" onClick={retry}><Icon name="refresh" size={16} />{t("map.retry")}</Button>
      </Empty>
    );
  }
  if (!meta || !view || !base) return <Empty>{t("map.loading")}</Empty>;

  const Y = (y: number) => base.top - y;
  const deg = (yaw: number) => (-yaw * 180) / Math.PI;
  const locks = state?.locks || {};
  const fd = fleetDims(state);
  const LL = fd.load_length, LW = fd.load_width;   // istasyon yuk olcusu (filo geneli)
  const zones: { key: string; label: string; cx: number; cy: number; sx: number; sy: number }[] = state?.zones
    ? Object.entries(state.zones).map(([key, z]) => ({ key, label: z.label, cx: z.rect[0], cy: z.rect[1], sx: z.rect[2], sy: z.rect[3] }))
    : mapName === "map" ? FACTORY_ZONES.map((z) => ({ ...z, label: t(`zone.${z.key}`) })) : [];  // sabit bolgeler yalniz fabrika haritasinda
  const robots = state?.robots || [];
  const holds = state?.holds || {};
  const geo = new Map(robots.map((r) => [r.name, robotGeometry(robotDims(r, state), !!r.loaded)]));

  return (
    <div className="relative rounded-b-md bg-[var(--map-floor)]" style={height ? { height } : undefined}>
      <div className="absolute right-2.5 top-2.5 z-[2] flex flex-col gap-1.5">
        <Button size="map" onClick={() => zoom(1 / 1.3)} aria-label={t("overview.zoom_in")} title={t("overview.zoom_in")}><Icon name="plus" /></Button>
        <Button size="map" onClick={() => zoom(1.3)} aria-label={t("overview.zoom_out")} title={t("overview.zoom_out")}><Icon name="minus" /></Button>
        <Button size="map" onClick={() => setView({ x: base.x, y: base.y, w: base.w, h: base.h })} aria-label={t("overview.fit")} title={t("overview.fit")}><Icon name="fit" /></Button>
      </div>
      <svg ref={svgRef} className={`map-svg${drag.current?.moved ? " dragging" : ""}`} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
           role="img" aria-label={t("map.aria")} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
           onPointerUp={onPointerUp} onPointerCancel={onPointerUp} preserveAspectRatio="xMidYMid meet">
        <rect x={base.x - base.w} y={-base.h} width={base.w * 3} height={base.h * 3} className="map-floor" />
        {zones.map((z) => {
          const owner = locks[z.key];
          return (
            <g key={z.key} className={`zone zone-${z.key}${owner ? " locked" : ""}`}>
              <rect x={z.cx - z.sx / 2} y={Y(z.cy + z.sy / 2)} width={z.sx} height={z.sy} rx={0.25} />
              {z.key !== "charge" && (
                <text x={z.cx - z.sx / 2 + 0.3} y={Y(z.cy + z.sy / 2) + 0.75} className="zone-label">
                  {z.label}{owner ? `  ·  ${t("map.zone_busy", { robot: robotLabel(owner) })}` : ""}
                </text>
              )}
            </g>
          );
        })}
        {imgFailed !== imgKey && (
          <image key={imgKey} href={`${mapName}.png${attempt ? `?r=${attempt}` : ""}`} x={base.x} y={0} width={base.w} height={base.h}
                 preserveAspectRatio="none" className="map-img" onError={() => setImgFailed(imgKey)} />
        )}
        <Stations stations={state?.stations || []} Y={Y} deg={deg} LL={LL} LW={LW} selection={selection}
                  highlight={highlight} onStation={onStation ? guardClick(onStation) : null} />
        {robots.map((r, i) => {
          const p = plans[r.name];
          if (!p || r.state !== "busy" || now - p.t > 30000) return null;
          return <polyline key={`${r.name}p`} className="plan" stroke={robotColor(r.name, i)}
                           points={p.pts.map(([x, y]) => `${x},${Y(y)}`).join(" ")} />;
        })}
        {robots.map((r, i) => {
          if (!placed(r)) return null;   // konumu bilinmeyen robot (0, 0)'a cizilmez
          const s = r.estop ? "estop" : r.state;
          const g = geo.get(r.name)!;
          const BL = g.body.l, BW = g.body.w;
          return (
            <g key={r.name} className={`robot-g ${s}${selectedRobot === r.name ? " selected" : ""}`}
               onClick={onRobot ? guardClick(() => onRobot(r.name)) : undefined}>
              <title>{`${robotLabel(r.name)} · ${t(`state.${s}`)}${r.loaded ? ` · ${r.pallet || t("robot.pallet")}` : ""}`}</title>
              <g transform={`translate(${r.x ?? 0} ${Y(r.y ?? 0)}) rotate(${deg(r.yaw ?? 0)})`}>
                {holds[r.name] && <circle r={g.hold} className="robot-hold" />}
                <circle r={g.ring} className="robot-ring" />
                {r.loaded && <rect x={-g.load.l / 2} y={-g.load.w / 2} width={g.load.l} height={g.load.w} className="robot-load" />}
                <rect x={-BL / 2} y={-BW / 2} width={BL} height={BW} rx={0.08} fill={robotColor(r.name, i)} className="robot-body" />
                <path d={`M ${BL / 2 + 0.14} 0 L ${BL / 2 - 0.18} ${-BW * 0.42} L ${BL / 2 - 0.18} ${BW * 0.42} Z`} className="robot-nose" />
              </g>
              <g transform={`translate(${r.x ?? 0} ${Y(r.y ?? 0)})`}><circle r={g.glyph} fill="rgba(0,0,0,0.45)" /><Glyph s={s} r={g.glyph} /></g>
            </g>
          );
        })}
        {robots.filter(placed).map((r) => (
          <text key={`${r.name}t`} x={r.x} y={Y(r.y ?? 0) - (geo.get(r.name)!.ring + 0.05)} className="robot-tag">{robotLabel(r.name)}</text>
        ))}
      </svg>
      {imgFailed === imgKey && (
        <div role="alert" className="absolute left-2.5 top-2.5 z-[2] flex items-center gap-2 rounded-md border bg-surface px-3 py-1.5 text-[0.85rem]">
          <Icon name="warn" size={16} />{t("map.error.image", { map: mapName ?? "" })}
          <Button size="sm" onClick={retry}><Icon name="refresh" size={14} />{t("map.retry")}</Button>
        </div>
      )}
    </div>
  );
}

export function MapLegend() {
  const t = useT();
  return (
    <ul className="map-legend m-0 flex list-none flex-wrap gap-3.5 border-t px-3.5 py-2 text-[0.8rem] text-muted-foreground" aria-label="Lejant">
      <li><i className="lg-pallet" />{t("legend.pallet")}</li>
      <li><i className="lg-reserved" />{t("legend.reserved")}</li>
      <li><i className="lg-pick" />{t("legend.pick")}</li>
      <li><i className="lg-drop" />{t("legend.drop")}</li>
      <li><i className="lg-hold" />{t("legend.hold")}</li>
    </ul>
  );
}
