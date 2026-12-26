#!/usr/bin/env python3
"""Fabrika panel haritalarini (public/<ad>.png + <ad>.json) otonom repodaki gercek Nav2 haritalarindan uretir.

  python3 scripts/panel_maps.py                       # varsayilan: indoor_warehouse, mixed_site
  python3 scripts/panel_maps.py akis_v3 mixed_site    # belirli sahalar
  python3 scripts/panel_maps.py --check               # public/ kaynaklarla ayni mi (dosya yazmaz)

Otonom repo yolu: MOVERA_AUTONOMY_DIR (varsayilan: ../yektemak-autonomous-pallet-robot-).
Donusturme otonom repodaki src/movera_site_akis/tools/panel_map.py ile yapilir (ayni gorunum, ayni
cozunurluk). Bu betik yalniz hangi kaynagin hangi panel adina gittigini ve cerceve otelemesini tanimlar:

* Panel adi, saha filo duzenindeki 'map:' alanidir (filo state.map ile panele bildirir); betik bunu denetler.
* Filo ve robot pozlari 'map' cercevesindedir. Kapali depoda map = SLAM baslangic pozu (route home),
  gercek (truth) harita ise dunya cercevesindedir: JSON orijini home kadar otelenir
  (generate_warehouse.write_panel_map ile ayni). Karma sahada map = dunya; Akis truth haritalari
  zaten 'map' cercevesinde yazilmistir (check_akis.py: origin = -1 - home).

Not: public/akis.png truth haritasindan degil, daha once ayrica uretilmistir; varsayilan listede yoktur.
Port haritasi (port.png) movera_fleet_bridge/tools/generate_port.py ile uretilir, burada yoktur.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import sys
import tempfile

import yaml

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(WEB, "public")

# ad: (truth harita yaml, filo duzeni yaml, rota yaml [home otelemesi] ya da None)
SITES = {
    "akis": ("src/movera_site_akis/maps/akis_truth.yaml", "src/movera_site_akis/config/akis_fleet.yaml", None),
    "akis_v3": ("src/movera_site_akis/maps/akis_v3_truth.yaml", "src/movera_site_akis/config/akis_v3_fleet.yaml", None),
    "indoor_warehouse": ("src/movera_site_indoor/maps/indoor_warehouse_truth.yaml",
                         "src/movera_site_indoor/config/indoor_warehouse_fleet.yaml",
                         "src/movera_site_indoor/config/indoor_warehouse_route.yaml"),
    "mixed_site": ("src/movera_site_mixed/maps/mixed_site.yaml", "src/movera_site_mixed/config/mixed_site_fleet.yaml", None),
}
DEFAULT = ["indoor_warehouse", "mixed_site"]


def autonomy_dir() -> str:
    d = os.environ.get("MOVERA_AUTONOMY_DIR") or os.path.join(WEB, "..", "yektemak-autonomous-pallet-robot-")
    d = os.path.abspath(os.path.expanduser(d))
    if not os.path.isfile(os.path.join(d, "src", "movera_site_akis", "tools", "panel_map.py")):
        raise SystemExit(f"otonom repo bulunamadi: {d}\n  MOVERA_AUTONOMY_DIR=<yektemak-autonomous-pallet-robot- yolu> verin")
    return d


def load_panel_map(root: str):
    path = os.path.join(root, "src", "movera_site_akis", "tools", "panel_map.py")
    spec = importlib.util.spec_from_file_location("movera_panel_map", path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def read_yaml(path: str):
    with open(path) as f:
        return yaml.safe_load(f)


def build(name: str, root: str, pm, out: str) -> None:
    map_yaml, fleet_yaml, route_yaml = (os.path.join(root, p) if p else None for p in SITES[name])
    fleet_map = read_yaml(fleet_yaml).get("map")
    if fleet_map != name:
        raise SystemExit(f"{name}: filo duzeni 'map: {fleet_map}' ({fleet_yaml}); panel adi eslesmiyor")
    pm.convert(map_yaml, name, out)
    meta_path = os.path.join(out, f"{name}.json")
    with open(meta_path) as f:
        meta = json.load(f)
    if route_yaml:
        hx, hy, hyaw = (float(v) for v in read_yaml(route_yaml)["home"])
        if abs(hyaw) > 1e-9:
            raise SystemExit(f"{name}: home yonu {hyaw} (panel yalniz oteleme destekler)")
        meta["origin"] = [round(meta["origin"][0] - hx, 4), round(meta["origin"][1] - hy, 4)]
        with open(meta_path, "w") as f:
            json.dump(meta, f)
        print(f"  {name}: 'map' cercevesi = route home ({hx}, {hy}) -> orijin {meta['origin']}")
    ok = (isinstance(meta.get("width"), int) and meta["width"] > 0 and isinstance(meta.get("height"), int)
          and meta["height"] > 0 and meta.get("resolution", 0) > 0 and len(meta.get("origin", [])) >= 2)
    if not ok:
        raise SystemExit(f"{name}: gecersiz harita meta verisi {meta}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sites", nargs="*", help=f"{', '.join(SITES)} (varsayilan: {' '.join(DEFAULT)})")
    ap.add_argument("--check", action="store_true", help="uretip public/ ile karsilastir, yazma")
    a = ap.parse_args()
    bad = [s for s in a.sites if s not in SITES]
    if bad:
        ap.error(f"bilinmeyen saha: {' '.join(bad)}")
    root = autonomy_dir()
    pm = load_panel_map(root)
    sites = a.sites or DEFAULT
    with tempfile.TemporaryDirectory() as tmp:
        stale = []
        for name in sites:
            build(name, root, pm, tmp)
            for ext in ("png", "json"):
                src, dst = os.path.join(tmp, f"{name}.{ext}"), os.path.join(PUBLIC, f"{name}.{ext}")
                with open(src, "rb") as f:
                    new = f.read()
                old = open(dst, "rb").read() if os.path.exists(dst) else None
                if a.check:
                    if old != new:
                        stale.append(f"public/{name}.{ext}")
                elif old != new:
                    with open(dst, "wb") as f:
                        f.write(new)
                    print(f"yazildi: public/{name}.{ext}")
        if stale:
            print("guncel degil:", " ".join(stale), "\n  python3 scripts/panel_maps.py", *sites)
            return 1
    if a.check:
        print("panel haritalari guncel:", " ".join(sites))
    return 0


if __name__ == "__main__":
    sys.exit(main())
