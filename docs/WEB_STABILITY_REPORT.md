# Web Kararlılık ve Harita Entegrasyonu — Teknik Çalışma Raporu

- **Branch:** `fix/web-stability-and-map-integration`
- **Tarih:** 2026-12-26
- **Kapsam:** Yalnızca web reposu (Fleet_Manegment_Web). Otonom repo yalnızca okundu; harita kaynakları ve `panel_map.py` oradan kullanıldı, orada hiçbir dosya değiştirilmedi.
- **Commit / push:** Yapılmadı. Bütün değişiklikler çalışma ağacında duruyor.

## 1. Özet

| Konu | Durum |
|---|---|
| `npm ci` ERESOLVE / ESLint çalışmıyor | Düzeltildi: TypeScript 6.0.3'e sabitlendi, Dependabot kuralı eklendi |
| Kapalı depo ve karma saha haritaları (404) | Düzeltildi: gerçek Nav2 haritalarından tekrarlanabilir şekilde üretildi |
| FleetMap hata yönetimi | Düzeltildi: HTTP / JSON / alan doğrulaması, zaman aşımı, yeniden deneme, geciken isteklerin yok sayılması |
| Cart'ın 0.80 × 0.38 m çizilmesi | Panel tarafı düzeltildi (robot bazlı ölçü desteği). Kök neden backend'de, bkz. §6 |
| Testler | 59 → 84 birim testi, 5 → 11 Playwright testi; hepsi geçiyor |

## 2. Bulunan problemler ve kök nedenleri

### 2.1 TypeScript / typescript-eslint uyuşmazlığı
- Dependabot `typescript`'i 6.0.3 → 7.0.2 → 7.1.2'ye yükseltmiş (PR #1 ve #5).
- `typescript-eslint`'in hiçbir sürümü (latest 8.77.0 ve canary 8.77.1-alpha dahil) TS 7'yi desteklemiyor: peer aralığı `typescript >=4.8.4 <6.1.0`.
- Bu yüzden `npm ci` ERESOLVE ile duruyor, ESLint kurulamıyordu. Yerelde testlerin geçmesinin tek sebebi, `node_modules`'ün önceki TS 6.0.3 denemesinden kalmış olmasıydı. Lock dosyası ile uyumlu değildi.

### 2.2 Üretilmiş API istemcisi güncel değildi
- Aynı Dependabot PR'ı `orval`'ı 8.52 → 8.54'e yükseltmiş, ama `src/api/generated/movera.ts` yeniden üretilmemiş. CI'daki "Üretilmiş API istemcisi güncel mi" adımı bu yüzden kırılırdı.
- Yeni üretim, sorgu anahtarlarını tipli yapıyor (`DataTag`). Bu da `src/app/auth.tsx`'te `Me` önbelleğine `User` tipinin yazıldığı gizli bir tip uyuşmazlığını ortaya çıkardı.

### 2.3 Eksik fabrika haritaları
- `public/` içinde `indoor_warehouse.*` ve `mixed_site.*` yoktu. Filo `state.map` ile bu adları bildirince istek 404 dönüyordu.
- Eski `useMapMeta` 404 gövdesini `r.json()` ile ayrıştırmaya çalışıyor, hatayı sessizce yutuyordu. Sonuç: harita sonsuza kadar "Harita yükleniyor" durumunda kalıyordu. Bozuk meta verisi geldiğinde de `meta.origin[0]` okunurken "Cannot read properties of undefined" hatası alınıyordu.
- **Koordinat çerçevesi tuzağı:** kapalı depo truth haritası (`indoor_warehouse_truth.yaml`, orijin `[-1, -1]`) **dünya** çerçevesinde. Filo ise istasyonları launch sırasında SLAM `map` çerçevesine çeviriyor (`map` = route home = (3.5, 3.0)). `panel_map.py` doğrudan çalıştırılırsa robotlar ve istasyonlar haritaya göre 3.5 m / 3.0 m kaymış görünürdü. Otonom repodaki `generate_warehouse.write_panel_map` de aynı ötelemeyi yapıyor; doğru panel orijini `[-4.5, -4.0]`.
- Karma sahada `map` = dünya = GNSS datumu, yani öteleme yok (`[-2, -12]`). Akış truth haritaları zaten `map` çerçevesinde yazılmış (`check_akis.py`: origin = −1 − home).

### 2.4 Sabit fabrika bölgeleri diğer sahalarda yanlış yerde
- `state.zones` gelmeyen her haritada `FACTORY_ZONES` (Mal kabul, Depo, Üretim hattı, Sevkiyat) çiziliyordu. Bu bölgeler yalnızca fabrika (`map`) haritasının koordinatları. Karma sahada gerçek backend ile alınan ekran görüntüsünde yanlış yerde göründükleri doğrulandı.

### 2.5 Robot ölçüleri
- Panel, filo genelindeki tek `state.dims` alanını kullanıyordu; yoksa sabit small ölçüsüne (0.80 × 0.38) düşüyordu. Gövde genişliğine görsel pay olarak +0.12 m ekleniyordu, yani small robot gerçekte 0.50 m genişliğinde çiziliyordu.
- **Asıl kök neden backend'de:** Akış (`movera_site_akis`), kapalı depo (`movera_site_indoor`) ve karma saha (`movera_site_mixed`) launch dosyaları filo ayarlarına `dims` ve `profile` geçirmiyor. Bu durumda backend `movera_fleet.settings.Dims` varsayılanını gönderiyor: 0.80 × 0.38, profil `small`. Yalnızca `movera_fleet_bridge/launch/fleet.launch.py` (fabrika ve liman) profili `dims`'e çeviriyor. Gerçek backend ile karma sahada `cart1`'in 0.8 × 0.38 çizildiği doğrulandı.
- Karma filoda (palet robotu + Cart) tek bir filo geneli `dims` iki robotu aynı anda doğru gösteremez. Robot bazlı alan gerekiyor.

### 2.6 Bağlantı kopması
- WebSocket koptuğunda `state` `null` olursa harita adı varsayılan `map`'e düşüyordu. Bu da gereksiz bir `map.json` isteğine ve yanlış (fabrika) haritaya anlık geçişe yol açabiliyordu.

## 3. Değiştirilen ve eklenen dosyalar

| Dosya | Değişiklik |
|---|---|
| `package.json`, `package-lock.json` | `typescript` 7.1.2 → **6.0.3** (exact). Başka paket değişmedi |
| `.github/dependabot.yml` | `typescript >=6.1.0` için ignore kuralı (gerekçesiyle) |
| `src/api/generated/movera.ts` | `npm run gen:api` ile yeniden üretildi (orval 8.54); elle düzenlenmedi |
| `src/app/auth.tsx` | Girişte `getMe()` sonucu kendi tipiyle (`Me`) önbelleğe yazılıyor (3 satır) |
| `src/map/mapMeta.ts` (yeni) | Harita meta verisini indiren ve doğrulayan, hata türlerini ayıran modül |
| `src/map/dims.ts` (yeni) | Robot bazlı ölçü çözümleme ve görsel paylar |
| `src/map/FleetMap.tsx` | Yükleme ve hata durumu, harita değişimi, PNG hatası, robot bazlı ölçüler, bölge düzeltmesi |
| `src/api/live.ts` | `StateRobot.profile`, `StateRobot.dims`, `FleetState.profiles` (isteğe bağlı) |
| `src/i18n/tr.ts`, `src/i18n/en.ts` | `map.retry` ve `map.error.*` metinleri (TR ve EN) |
| `public/indoor_warehouse.{png,json}`, `public/mixed_site.{png,json}` (yeni) | Gerçek Nav2 haritalarından üretildi |
| `scripts/panel_maps.py` (yeni) | Tekrarlanabilir harita üretimi ve `--check` doğrulaması |
| `src/__tests__/map.test.tsx` (yeni) | 25 birim testi |
| `e2e/maps.spec.ts` (yeni) | 6 Playwright testi (gerçek backend) |
| `docs/WEB_STABILITY_REPORT.md` (yeni) | Bu rapor |

GitHub Actions (`ci.yml`) ve `Dockerfile` için değişiklik gerekmedi; uyumlulukları doğrulandı (§5).

## 4. Yapılan düzeltmeler

### 4.1 Bağımlılıklar
- `typescript@6.0.3` exact olarak sabitlendi; `typescript-eslint@8.76.0` ile peer aralığı tutarlı. `--legacy-peer-deps` veya `--force` kullanılmadı; `.npmrc` eklenmedi. ESLint kuralları değiştirilmedi.
- Dependabot'un TS ≥ 6.1'i tekrar önermesi engellendi. typescript-eslint TS 7'yi desteklediğinde bu kural kaldırılmalı.

### 4.2 Harita üretimi (`scripts/panel_maps.py`)
- Dönüştürmeyi otonom repodaki **`src/movera_site_akis/tools/panel_map.py`** yapıyor; modül içe aktarılıyor ve `convert()` doğrudan çağrılıyor. Aynı görünüm, aynı çözünürlük, sahte veya rastgele veri yok.
- Betik her saha için şunları tanımlıyor:
  - Kaynak harita yaml'ı.
  - Filo yaml'ı. İçindeki `map:` alanının panel adıyla eşleştiği doğrulanıyor: `indoor_warehouse` ↔ `indoor_warehouse_fleet.yaml`, `mixed_site` ↔ `mixed_site_fleet.yaml`.
  - Çerçeve ötelemesi. Kapalı depoda `indoor_warehouse_route.yaml` içindeki `home` değerinden okunuyor; home yönü 0 değilse betik reddediyor.
- `--check` kipi dosya yazmadan public/ ile karşılaştırıyor. Üretim bayt bazında tekrarlanabilir: `akis_v3` mevcut dosyayla birebir aynı çıktı.
- `public/akis.png` truth haritasından üretilmemiş (bayt farkı var). Bu yüzden varsayılan listede yok ve **değiştirilmedi**. Port haritası (`generate_port.py`) kapsam dışı ve dokunulmadı.
- Otonom repo yolu `MOVERA_AUTONOMY_DIR` ile verilir. Varsayılan `../yektemak-autonomous-pallet-robot-`; bulunamazsa betik gereken yolu söyleyerek çıkar.

| Harita | Kaynak | Boyut | Çözünürlük | Panel orijini |
|---|---|---|---|---|
| indoor_warehouse | `movera_site_indoor/maps/indoor_warehouse_truth.{yaml,pgm}` | 760 × 480 | 0.05 | [-4.5, -4.0] (dünya [-1, -1] − home (3.5, 3.0)) |
| mixed_site | `movera_site_mixed/maps/mixed_site.{yaml,pgm}` | 920 × 480 | 0.05 | [-2.0, -12.0] |

### 4.3 FleetMap hata yönetimi
- `loadMapMeta()` şunları yapıyor:
  - `response.ok` kontrolü; hata durumunda `MapLoadError("http", status)`.
  - Gövde metin olarak okunup `JSON.parse` ile ayrıştırılıyor; bozuksa `parse` hatası.
  - Alan doğrulaması (`parseMapMeta`): `origin` 2 veya 3 elemanlı sonlu sayılar olmalı (mevcut iki elemanlı biçim desteklenir; dönük orijin reddedilir, çünkü panel yalnızca öteleme çizer ve robotlar yanlış yere düşerdi). `resolution` > 0 olmalı; `width` ve `height` pozitif tam sayı olmalı.
  - Varsayılan 10 sn zaman aşımı. `signal`'i dinlemeyen `fetch` uygulamalarında da çalışıyor (`Promise.race`).
  - Harita adı yalnızca `[A-Za-z0-9_-]` karakterlerinden oluşabiliyor. Ad URL'ye girdiği için yol enjeksiyonu önleniyor.
- Hata türleri: `http`, `parse`, `invalid`, `timeout`, `network`, `image`. Her biri TR/EN anlaşılır mesajla gösteriliyor ve bir **Yeniden dene** düğmesi sunuluyor. Uygulamanın geri kalanı çalışmaya devam ediyor.
- JSON hatasında harita, robotlar ve istasyonlar **çizilmiyor**; yanlış koordinatla robot gösterilmiyor.
- PNG yüklenemezse koordinatlar zaten geçerli olduğu için robotlar ve istasyonlar çizilmeye devam ediyor. Üstte bir uyarı ve yeniden deneme düğmesi çıkıyor; yeniden denemede `?r=<n>` eklenerek önbellek atlanıyor.
- Sonuçlar `(harita adı, deneme no)` ile etiketleniyor. Harita değişince önceki haritanın verisi hiç kullanılmıyor, görünüm (viewBox) sıfırlanıyor, eski istek `AbortController` ile iptal ediliyor ve geç gelen cevabı yok sayılıyor.
- Bağlantı koptuğunda (`state = null`) son harita korunuyor. İlk `state` gelmeden varsayılan `map.json` istenmiyor.
- Konumu bilinmeyen robot (x/y sonlu değil) artık (0, 0)'a çizilmiyor.
- Sabit fabrika bölgeleri yalnızca `map` haritasında çiziliyor; diğer sahalarda `state.zones` varsa o, yoksa bölge yok.
- Görsel tasarımda değişiklik yok: yeni yalnızca hata kutusu ve PNG uyarısı var, ikisi de mevcut `Empty`, `Button` ve `Icon` bileşenleriyle yapıldı.

### 4.4 Robot ölçüleri (`src/map/dims.ts`)
- Her alan için ayrı ayrı uygulanan öncelik sırası:
  `state.robots[i].dims` > `state.profiles[robot.profile]` > `state.dims` > `LEGACY_DIMS`.
- `LEGACY_DIMS`, backend `Dims` varsayılanının birebir aynısı ve yalnızca `dims` göndermeyen eski backend'ler için. Frontend'de **Cart ölçüsü gömülü değil**; 2.40 × 1.40 yalnızca backend'den gelirse çiziliyor.
- Geçersiz değerler (≤ 0, NaN, sayı değil) atlanıyor ve sıradaki kaynağa geçiliyor.
- Gövde, yük ve görsel paylar ayrıldı:
  - **Gövde** artık gerçek ölçüde çiziliyor. Eski +0.12 m genişlik payı kaldırıldı.
  - **Yük**, robotun kendi `load_*` ölçüsü + `VISUAL.loadPad` (0.02 m) ile çiziliyor.
  - **Görsel paylar** tek yerde (`VISUAL`) toplandı: istasyon çerçevesi payı, seçim halkası, bekletme halkası, durum glifi.
  - Seçim halkası gövdeyi (yüklüyken yükü de) kapsayacak şekilde köşegenden hesaplanıyor; Cart ve stand için halka artık gövdenin içinde kalmıyor.
- Small, Cart ve port_large profilleri ve karma filolar destekleniyor; her robot kendi ölçüsüyle çiziliyor.
- İstasyon yük ölçüsü filo genelindeki `state.dims` değerinden geliyor (önceki davranış).

## 5. Test sonuçları

### Önce (değişiklikten önce, lock dosyasıyla)
| Komut | Sonuç |
|---|---|
| `npm ci` | **Başarısız** (ERESOLVE: `typescript-eslint@8.76.0` peer `typescript <6.1.0`, kurulu 7.1.2) |
| `npm run lint` / `typecheck` / `test` | Yalnızca eski `node_modules` (TS 6.0.3) ile geçiyordu: 59/59 |
| `npm run test:e2e` | Kurulu Chromium derlemesi (1259) Playwright 1.66.1'in beklediği 1260 değildi; `npx playwright install chromium` sonrası 5/5 |
| Uygulama | Kapalı depo ve karma saha haritaları 404 → harita sonsuza kadar "yükleniyor" |

### Sonra (`rm -rf node_modules && npm ci` ile temiz kurulum)
| Komut | Sonuç |
|---|---|
| `npm ci` | Başarılı, 352 paket, uyarısız peer çözümü |
| `npm run lint` | Hatasız |
| `npm run typecheck` | Hatasız |
| `npm test` | **84/84** (eski 59 + yeni 25), 3 ardışık koşuda kararlı |
| `npm run build` | Başarılı; `dist/` dört fabrika haritasını içeriyor |
| `npm run test:e2e` | **11/11** (eski 5 + yeni 6), gerçek filo backend'i, Chromium |
| `npm run gen:api` | Kararlı: tekrar üretimde fark yok (CI adımı commit sonrası geçer) |
| `docker build` | Başarılı (node:22.23.5-alpine, `npm ci`); imajda dört harita var. Test imajı silindi |
| `python3 scripts/panel_maps.py --check` (+ `akis_v3`) | Güncel |

### Eklenen testler
- **Birim** (`src/__tests__/map.test.tsx`):
  - Harita JSON 404 ve yeniden deneme.
  - PNG 404 (uyarı, konumlar korunuyor, `?r=1` ile tekrar istek).
  - Bozuk JSON (İngilizce mesaj).
  - Eksik origin.
  - Geçersiz resolution (0, negatif, metin).
  - 2 ve 3 elemanlı origin, dönük origin reddi.
  - Güvensiz harita adı.
  - Zaman aşımı (fetch hiç dönmese de) ve arayüzde zaman aşımı → yeniden deneme.
  - İptal ile zaman aşımının ayrımı.
  - Harita değişimi ve geciken eski cevabın yeni haritayı ezmemesi.
  - Bağlantı kopup gelince haritanın korunması ve tekrar indirilmemesi.
  - İlk `state` gelmeden istek atılmaması.
  - Konumsuz robot.
  - Small ölçeği, Cart ölçeği, karma filo (robot dims > profiles > state.dims).
  - Yüklü robot (yük ve halka).
  - Ölçü geri dönüşü.
  - Bölge düzeltmesi.
  - **Dört fabrika düzeni** (akis, akis_v3, indoor_warehouse, mixed_site): diskteki JSON geçerli, PNG boyutu JSON ile aynı, panel her birini ayrı yüklüyor. Kapalı depo orijininin `map` çerçevesinde olduğu da test ediliyor.
- **E2E** (`e2e/maps.spec.ts`, gerçek backend):
  - Dört harita ayrı ayrı: `json` ve `png` 200 dönüyor, viewBox doğru, robot çiziliyor, uyarı yok, sayfa hatası yok. Backend'in canlı `fleet.state` mesajında yalnızca `map` alanı değiştiriliyor.
  - Olmayan harita: uygulama çökmüyor, hata ve yeniden deneme görünüyor.
  - WebSocket kopup yeniden bağlanınca harita korunuyor ve tekrar indirilmiyor.

### Ek manuel doğrulama (gerçek saha düzeni)
- Backend, otonom repodaki `mixed_site_fleet.yaml` istasyon düzeniyle ayrı bir portta (18191) çalıştırıldı. Chromium ekran görüntüsünde istasyonların (DEPO_A/B, P_IN, AVLU_1/2, CH_*) harita duvarları ve rampalarla hizalı olduğu görüldü.
- Aynı backend `dims: 2.4 × 1.4 / 2.8 × 2.0` ile başlatıldığında panel Cart gövdesini 2.4 × 1.4 çizdi. Bu, backend'den gelen ölçünün uçtan uca kullanıldığını doğruluyor.

## 6. Çalıştırılamayan testler ve sınırlar
- Kapalı depo ve Akış düzenleri gerçek backend ile istasyon yerleşimi açısından **çalıştırılmadı**. Bu sahalarda istasyonlar launch sırasında (`stations_to_frame`) `map` çerçevesine çevriliyor; ROS/launch olmadan backend'e dünya çerçevesindeki yaml verilirse yanlış hizalanır. Harita yüklemesi e2e'de doğrulandı. Hizalamanın matematiği (orijin = dünya orijini − home) birim testinde ve üretim betiğinde sabitlendi.
- Fiziksel robot ve ROS köprüsüyle (Gazebo, gerçek konumlar) test yapılmadı.
- CI ortamında (GitHub Actions) çalıştırılmadı; yerelde aynı komutlar ve Docker ile doğrulandı.

## 7. Kalan riskler
1. **Cart ölçüsü backend düzeltilene kadar yanlış kalır.** Panel hazır, ama Akış, kapalı depo ve karma saha backend'i hâlâ 0.80 × 0.38 gönderiyor (§8).
2. **Karma sahada istasyon çerçeveleri** filo genelindeki tek yük ölçüsüyle çiziliyor. Palet (1.2 × 0.8) ve stand (2.8 × 2.0) istasyonları aynı boyutta görünür; istasyon bazlı `load` tipi ya da ölçüsü backend'den gelmeli.
3. `public/akis.png` truth haritasından farklı bir kaynaktan üretilmiş. Hangi kaynaktan geldiği bilinmiyor; yeniden üretilmeden önce doğrulanmalı.
4. Köprü bağlı değilken backend robotları yer tutucu konumda (0, 0 civarı) gönderiyor ve panel bunu gerçek konum gibi çiziyor. Panel yalnızca x/y'si hiç olmayan robotları gizliyor. Backend "konum bilinmiyor" bilgisini açıkça göndermeli (ör. `x: null` ya da `pose_valid: false`).
5. TypeScript 6.0.3'e sabit. TS 7 geçişi typescript-eslint desteğine bağlı.
6. PNG'nin gerçek piksel boyutu JSON ile çalışma anında karşılaştırılmıyor; bu kontrol birim testinde ve üretim betiğinde yapılıyor.

## 8. Backend tarafında gereken değişiklikler (otonom repo)
Bunlar bu branch kapsamında **yapılmadı**; panel geriye uyumlu biçimde hazır.

1. **Cart sahalarında `dims` ve `profile` gönderilmeli** (asıl hata). `movera_site_akis`, `movera_site_indoor` ve `movera_site_mixed` içindeki `launch/site.launch.py` dosyalarında `settings` içine `movera_cart.yaml`'dan şunlar eklenmeli:
   - `dims`: `robot_length` = `body.length` (2.40), `robot_width` = `body.width` (1.40), `load_*` = stand ölçüsü (2.8 × 2.0).
   - `profile`: `"movera_cart"`.
2. **Robot bazlı ölçü** (karma filo için). Önerilen, geriye uyumlu ve isteğe bağlı alanlar:
   - `fleet.state.robots[i].profile: string`
   - `fleet.state.robots[i].dims: {robot_length, robot_width, load_length, load_width}`
   - Alternatif olarak `fleet.state.profiles: {<profil>: Dims}` + `robots[i].profile`.
   - Panel üç biçimi de okuyor. `docs/api/events.schema.json` (`StateRobot`) ve `asyncapi.yaml` güncellenmeli. REST `Robot` şeması (`openapi.yaml`) da aynı alanları almalı ve ardından web tarafında `npm run sync:api && npm run gen:api` çalıştırılmalı. `api/openapi.yaml` web tarafında elle değiştirilmedi, çünkü ana repoyla eşleşmesi CI'da denetleniyor.
3. **İstasyon yük tipi.** `fleet.state.stations[i].load` (`pallet` | `stand`) gönderilmeli; panel istasyon çerçevesini buna göre çizebilir.
4. **Konum geçerliliği.** Köprüden hiç poz gelmemiş robot için `x`/`y` `null` olmalı ya da `pose_valid: false` gönderilmeli.
5. İsteğe bağlı olarak `generate_warehouse.py` ve `generate_mixed_site.py` panel haritasını zaten yazıyor. Panel deposunun yolu `MOVERA_WEB_DIR` ile verilebilir; web tarafındaki `scripts/panel_maps.py` ile aynı sonucu üretir.

## 9. Manuel doğrulama komutları

```bash
# Bağımlılıklar ve statik kontroller
rm -rf node_modules && npm ci
npm run lint
npm run typecheck
npm test
npm run build

# API istemcisi CI ile aynı mı
npm run gen:api && git diff --exit-code -- src/api/generated

# Uçtan uca (gerçek filo backend'i; ROS ortamı yüklüyse PYTHONPATH'i temizleyin)
npx playwright install chromium          # Playwright 1.66.1 -> chromium 1260
env -u PYTHONPATH -u AMENT_PREFIX_PATH npm run test:e2e
env -u PYTHONPATH -u AMENT_PREFIX_PATH npx playwright test e2e/maps.spec.ts

# Haritalar: yeniden üret / güncel mi
MOVERA_AUTONOMY_DIR=../yektemak-autonomous-pallet-robot- python3 scripts/panel_maps.py
python3 scripts/panel_maps.py --check
python3 scripts/panel_maps.py --check akis_v3

# Docker
docker build -t movera-web:test . && docker run --rm --entrypoint ls movera-web:test /usr/share/nginx/html

# Karma saha düzeniyle gerçek backend (elle tarayıcıda: http://127.0.0.1:18191, ops / e2e-ops-pass)
cat > /tmp/mixed.yaml <<EOF
stations_file: ../yektemak-autonomous-pallet-robot-/src/movera_site_mixed/config/mixed_site_fleet.yaml
robots: [robot1, cart1]
homes: [CH_1, CH_CART]
load_types: {robot1: [pallet], cart1: [stand]}
db_path: ""
users_file: e2e/fixtures/users.yaml
panel_dir: dist
clock: wall
insights: false
EOF
env -u PYTHONPATH -u AMENT_PREFIX_PATH uv run --project ../yektemak-autonomous-pallet-robot-/fleet --frozen \
  movera-fleet --config /tmp/mixed.yaml --port 18191
```

## 10. Güncelleme — otonom taraftaki çalışmayla uyum (2026-12-26)
Otonom repodaki commit edilmemiş değişiklikler yalnızca **okunarak** incelendi; orada hiçbir komut çalıştırılmadı.

- §8.1 ve §8.2 otonom tarafta uygulanıyor. `settings.robot_dims` / `robot_profiles` var; üç Cart sahasının launch dosyası `cart_dims(cart)` ve `CART_PROFILE` geçiriyor. `fleet.state` şunları gönderiyor:
  - `robots[i].profile` ve `robots[i].dims` (`null` olabilir),
  - `profiles` (profil → ölçü),
  - filo geneli `dims` (robotların zarfı) ve `profile` (birden fazla model varsa `"mixed"`).
- Panelin okuduğu biçim bununla birebir aynı. Tek gereken değişiklik `StateRobot.profile` ve `StateRobot.dims` tiplerinin `null` kabul etmesiydi. `null` gelince filo geneline düşüldüğünü doğrulayan birim testi eklendi; toplam 85 birim testi geçiyor.
- **Bekleyen web işleri** (backend main'e birleşince):
  - `npm run sync:api && npm run gen:api`. `api/openapi.yaml` şu an otonom HEAD ile aynı; yeni şema henüz commit edilmediği için senkronlanmadı.
  - Yeni özelliklerin paneldeki karşılığı: acil durdurma kalkınca robot hareket etmiyor, `restart_required` oluyor ve `POST /api/v2/restart` bekliyor. Ayrıca `charge_lock` ve `charge` (şarj durumu) eklendi. Panelde bunlar henüz gösterilmiyor; e-stop kaldırıldıktan sonra operatörün robotu yeniden başlatabileceği bir arayüz gerekecek.
  - Backend değişiklikleriyle e2e (`npm run test:e2e`) tekrar çalıştırılmalı.

## 11. Hareket izni, şarj durumu ve pil uyarıları (2026-12-27)

Anlamlar otonom repodan yalnızca okunarak alındı: `fleet_core.py`, `fleet_service.py`, `movera_tasks/charging.py`, `robot_agent.py`, `docs/CART_RESILIENCE.md`.

| Madde | Durum |
|---|---|
| 1. API senkronizasyonu | Yapıldı: otonom `fix/autonomy-safety-and-fleet-reliability` @ `12f20b9` (commit edilmiş hali) |
| 2. Hareket izni butonu | Yapıldı |
| 3. Şarj durumu | Yapıldı |
| 4. Pil ve güvenlik uyarıları | Yapıldı |

### 11.1 API senkronizasyonu
- Şema `MOVERA_API_SPEC_URL=file://… npm run sync:api` ile otonom reponun commit edilmiş halinden (`git show 12f20b9:docs/api/openapi.yaml`) alındı, ardından `npm run gen:api` çalıştırıldı.
- Yeni modeller: `RestartRequest`, `RestartState`, `ChargeStatus`, `RobotDims`. Yeni hata kodları: `ESTOP_ACTIVE`, `ROBOT_OFFLINE`, `BATTERY_CRITICAL`, `ENERGY_INSUFFICIENT`, `CHARGE_TARGET_UNAUTHORIZED`, `DOCK_FAILED`, `CHARGE_NOT_CONFIRMED`. Hepsinin TR/EN çevirisi var.
- Geçici elle yazılmış istemci kaldırıldı; üretilmiş `authorizeRestart` kullanılıyor.
- **Dikkat:** otonom branch henüz `main`'e birleşmedi. CI'daki `api-drift` işi (`main` ile karşılaştırır) birleşene kadar **uyarı** verir. Bu yalnızca bir uyarı, CI'yı kırmaz. Birleşmeden sonra `npm run sync:api` (varsayılan `main`) fark üretmemeli.

### 11.2 Hareket izni
- Robot kartında, `restart_required` ve e-stop kalkmışsa "Hareket izni ver" düğmesi çıkıyor, onay istiyor (`robot: <ad>`). Her ekranda bir şerit tüm filo için izin veriyor (`robot: "all"`).
- Düğme şu durumlarda pasif:
  - robot bağlı değil (`offline`); şerit bağlı olmayanları ayrıca listeliyor,
  - canlı veri bayat,
  - izin zaten yolda.
- E-stop sürerken izin düğmesi gösterilmiyor. Yetki `fleet.control`.
- İzin gelene kadar "Şarja gönder" ve "İstasyona gönder" pasif, çünkü robot izin almadan hareket edemez.
- **Onay bekleme:**
  - Backend izni gönderiyor; kilit, robot onaylayınca (genelde < 1 sn) kalkıyor. 5 sn içinde onay gelmezse izin düşüyor.
  - Panel gönderdiği izinleri 6 sn boyunca "İzin gönderildi, robot onayı bekleniyor" olarak gösteriyor ve bu sürede tekrar izin istemiyor.
  - Süre dolduğu halde robot hâlâ bekliyorsa "İzin robotta onaylanmadı, yeniden verin" uyarısı çıkıyor ve düğme yeniden açılıyor.
  - Kayıt panel tarafında tutuluyor (`src/app/safety.ts`, `grantStore`) ve robot onaylayınca siliniyor.
- **Ret ve boş cevap:**
  - Tek robot için `409 ESTOP_ACTIVE` / `ROBOT_OFFLINE` anlaşılır mesajla gösteriliyor.
  - `all` isteğine boş `authorized` dönerse panel "Gönderilecek izin yok" diyor, yanıltıcı "gönderildi" demiyor.
- **E-stop kaldırma metni düzeltildi:** "Kaldırmak robotları hareket ettirmez: her robot ayrıca hareket izni bekler."

### 11.3 Şarj durumu
- Adımlar ayrı ayrı gösteriliyor: İstasyona ulaştı → Hizalandı (`docked`) → Temas var (`contact`) → Şarj oluyor (`charging`). Bayraklar ajanın bildirdiği gibi gösteriliyor.
- Şarj hatası (`fault`) ayrıca gösteriliyor. Robot istasyondan uzaktaysa yalnızca hata görünüyor, adımlar listelenmiyor.
- `source: simulated` "tahmini" olarak etiketleniyor; donanım ölçümünde etiket yok.
- "İstasyona ulaştı" bilgisini backend göndermiyor. Panel bunu robotun kendi şarj istasyonuna ≤ 0.5 m yakınlığından türetiyor (`robot_agent.dock_charger` ile aynı eşik). Backend'e açık bir `arrived` alanı eklenmesi önerilir.

### 11.4 Pil ve güvenlik uyarıları
- `charge_lock` için kartta "Kritik pil: şarj olana kadar görev almaz".
- `ENERGY_INSUFFICIENT` için kartta hata ve her ekranda kırmızı bir şerit (Alarmlar bağlantısıyla). Kilit uyarısı bu durumda tekrarlanmıyor.
- Yeni alarm türleri TR/EN çevrildi: `charge_failed`, `charger_blocked`, `battery_loaded`.

### 11.5 Testler
- Birim: `src/__tests__/safety.test.tsx`, 20 test; toplam **105**, karıştırılmış sırada da geçiyor. Kasıtlı bozma denemesiyle testlerin "bağlı olmayan robota izin" hatasını yakaladığı doğrulandı.
- E2E: `e2e/restart.spec.ts`, gerçek backend ile:
  - acil durdurma → kaldırma onay metni → izin şeridi → bağlı olmayan robotlar → pasif düğme,
  - `all` isteği için `200` ve boş `authorized` → "Gönderilecek izin yok",
  - tek robot isteği için `409 ROBOT_OFFLINE` → anlaşılır mesaj.
  - Toplam e2e **12/12**.
- Temiz `npm ci`, lint, typecheck, build ve `gen:api` kararlılığı doğrulandı. Robotlar ekranı ekran görüntüsüyle gözden geçirildi.
- **Çalıştırılmayan:** gerçek ROS köprüsü ile robotun izni onaylaması (onay bekleme → kilit kalkması). Köprüsüz e2e ortamında robotlar çevrimdışı. Bu akış birim testleriyle kapsandı; simülasyon veya fiziksel robotla denenmeli.
