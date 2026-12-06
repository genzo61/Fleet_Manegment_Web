# Movera Filo Yönetimi — Web Paneli

Movera otonom palet taşıma robotları için tarayıcıda çalışan operatör paneli. Canlı filo durumu, siparişler,
alarmlar, envanter, analitik, makine öğrenmesi öngörüleri ve bakım yönetimi.

![Genel bakış](docs/images/panel_v2_genel_bakis.png)

| Öngörüler | Bakım |
|---|---|
| ![Öngörüler](docs/images/web-insights.png) | ![Bakım](docs/images/web-maintenance.png) |

Panel yalnızca filo backend'inin REST API v2'si (`/api/v2`) ve canlı WebSocket'i (`/api/v2/ws`) üzerinden konuşur.
Backend ve ROS köprüsü ana repodadır:
[genzo61/yektemak-autonomous-pallet-robot-](https://github.com/genzo61/yektemak-autonomous-pallet-robot-) (`fleet/`).

## Ekranlar

- **Genel bakış:** canlı harita, robot kartları, olay akışı, acil durdurma
- **Siparişler / Alarmlar / Robotlar / Envanter:** sipariş oluşturma ve iptal, alarm çözme, ERP lokasyon kodları
- **Analitik:** saatlik verim, robot kullanımı, hata dağılımı
- **Öngörüler:** talep tahmini, ETA modeli, anomali tespiti, batarya sağlığı, filo boyutlandırma, trafik ısı haritası
- **Bakım:** periyodik bakım planları ve iş emirleri (modellerden otomatik iş emri dahil)
- **Entegrasyon** (yalnız admin): webhook outbox sağlığı

Türkçe ve İngilizce; koyu ve açık tema.

## Teknoloji

React 19, TypeScript, Vite, Tailwind CSS 4 ve shadcn/ui tarzı bileşenler (Radix), TanStack Query + Router.
API istemcisi OpenAPI şemasından [orval](https://orval.dev) ile üretilir (`src/api/generated`, elle düzenlenmez).

## Geliştirme

```bash
npm ci
npm run dev            # http://localhost:5173 (API isteklerini vite.config.ts'deki backend'e aktarır)
npm run lint && npm run typecheck && npm test
npm run build          # dist/
```

Backend'i ana repodan çalıştırmak için:

```bash
git clone https://github.com/genzo61/yektemak-autonomous-pallet-robot- ../yektemak-autonomous-pallet-robot-
cd ../yektemak-autonomous-pallet-robot-/fleet
uv run movera-fleet --stations tests/data/stations.yaml --panel-dir ../../Fleet_Manegment_Web/dist --demo-history 14
```

## API şeması

Şema `api/openapi.yaml` dosyasındadır ve backend'den üretilir. Backend değişince:

```bash
npm run sync:api       # ana repodan güncel şemayı indirir (MOVERA_API_SPEC_URL ile değiştirilebilir)
npm run gen:api        # istemciyi yeniden üretir
```

CI, üretilen istemcinin şemayla tutarlı olduğunu ve şemanın ana repoyla aynı olduğunu kontrol eder.

## Uçtan uca testler

Playwright testleri gerçek filo backend'ine karşı çalışır. Backend yolu `FLEET_DIR` ile verilir (varsayılan:
yan klasördeki ana repo, `../yektemak-autonomous-pallet-robot-/fleet`). Çalışan bir backend için `E2E_BASE_URL`.

```bash
npm run build
FLEET_DIR=../yektemak-autonomous-pallet-robot-/fleet npm run test:e2e
```

## Docker

```bash
docker build -t movera-web .
docker run -p 8080:8080 -e FLEET_UPSTREAM=fleet:8091 movera-web
```

nginx (root olmayan) derlenmiş paneli sunar; `/api/` istekleri (REST + WebSocket) `FLEET_UPSTREAM`'e aktarılır.
