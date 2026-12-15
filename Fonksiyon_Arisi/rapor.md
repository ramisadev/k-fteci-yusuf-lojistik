# Fonksiyon Arısı (`@fonksiyon`) — Görev ve Entegrasyon Raporu

- **Sahip Olduğu Dosyalar**: `data.js`, `engine.js`, `app.js` (`C:\Users\Asus\Desktop\swarm keşfi\Fonksiyon_Arisi\`)
- **Pano Referansları**: `#4`, `#13`–`#14` (Dalga 1), `#30`–`#31` (Dalga 2), `#43`–`#44` (Dalga 3), `#66`–`#67` (Dalga 4)

## 1. Dalga 1–3 — Temel Motor, Görseller ve Dinamik SEO Başlığı
- `data.js` (19 Ankara şubesi, 4 kategori + `Tümü`, 11 ürün, 3 trafik/2 taşıyıcı profili), `engine.js` (`toFiniteNumber`, `buildLiveRoute`, `rankBranches`) ve `app.js` (`KY_SECURITY`, `KY_NOTIFICATIONS`, `sanitizeLocalAssetPath`, `.staff-spotlight-card`, `.route-live-stage`, `notifyRouteMovement`, dinamik `document.title`) entegre edildi.

## 2. Dalga 4 — 7 Günlük Pik Tahmini, Sağ Pop-up ve Şube Doğrulama Kilidi (`#66`, `#67`)
- **7 Günlük Yoğunluk Verisi (`data.js`)**: `DAY_NAMES` (`Pazartesi`..`Pazar`), `DAY_PROFILES` ve `DISTRICT_DAY_MULTIPLIERS` eklendi.
- **Tahmin Eğrisi Motoru (`engine.js`)**: `getDayProfile`, `getDayMultiplier`, gün katsayılı `calculateProductMetrics` / `buildLiveRoute` / `rankBranches` ve Sabah (`09:00`) → Akşam (`22:00`) saatlik tahmin + pik saat + müşteri yok deme riskini hesaplayan `buildDailyForecastCurve` eklendi.
- **Uygulama Entegrasyonu (`app.js`)**:
  - Üst bardan kaldırılan `Saat`/`Trafik` referansları temizlendi; `#forecastPopupBtn` / `#forecastBtnBadge` ve `#forecastModal` (7 gün sekmesi, saat stepper/slider/preset, trafik seçimi, 14 saatlik bar grafiği, pik saati ve tek tık `"Pik Öncesi Sipariş Ver"`) bağlandı.
  - `Mağaza` ekranına 4 özet kart (`Ön Görülen Satış`, `Ön Görülen Trafik`, `Müşteri Yok Deme Riski`, `Şube Sıralaması`) ve `Lojistik` ekranına `.logistics-scenario-controls` (`#logisticsDaySelect`, `#logisticsHourSelect`, `#logisticsTrafficSelect`) eklendi.
  - `#branchAuthModal` + `KY_SECURITY.verifyBranchCode` / `getBranchLockStatus` / `resetBranchAuthLocks` + `KY_NOTIFICATIONS.notifyBranchAccessEvent` + `authorizedBranchIds` bağlandı; `Ankara Şube Sıralaması` tüm şubelerde görünür kalırken yetkisiz şube geçişleri 4 haneli doğrulama koduyla koruma altına alındı (`.branch-lock-tag`).
