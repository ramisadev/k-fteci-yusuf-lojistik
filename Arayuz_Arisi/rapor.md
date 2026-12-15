# Arayüz Arısı (`@arayuz`) — Görev ve Tasarım Raporu

- **Sahip Olduğu Dosyalar**: `index.html`, `styles.css`, `assets/ky-personel.jpg`, `assets/ky-kamyonet.jpg` (`C:\Users\Asus\Desktop\swarm keşfi\Arayuz_Arisi\`)
- **Pano Referansları**: `#2`, `#9`–`#10`, `#17`, `#26`–`#27`, `#38`, `#46`–`#47`, `#58`–`#59`, `#62`–`#63`

## 1. Dalga 1–3 — Turuncu & Siyah Sistem, Görseller, Mobil ve SEO
- `--bg: #09090B`, `--surface: #121216`, `--surface-2: #18181D`, `--orange: #EA580C`, `--orange-bright: #F97316`, `1px solid #24262E`, `16px`/`12px` köşeler, `gap: 24px`, `tabular-nums`.
- `assets/ky-personel.jpg` (`1344x756`) ve `assets/ky-kamyonet.jpg` (`1344x756`), 7 `@keyframes` (`prefers-reduced-motion: reduce`), `390px` mobil taşma düzeltmesi (`#38`, `overflow=0px`).
- Google SEO: `<title>`, `description`, `keywords`, `robots` (`index, follow`), Open Graph (`tr_TR`), Twitter Card, JSON-LD (`SoftwareApplication` + `LocalBusiness`), `.site-footer` ve `text-wrap: balance`/`pretty`.

## 2. Dalga 4 — Tek Satır Üst Bar, `#forecastModal` ve `#branchAuthModal` (`#58`–`#59`, `#62`–`#63`)
- **Tek Satır Sade Üst Bar (`#58`, `#59`)**:
  - `.time-box` ve `#trafficSelect` üst bardan tamamen kaldırıldı (`>=1240px` tek satır `70px`, `<=640px` taşmasız sarma).
  - Sağdaki `#forecastPopupBtn` (`.forecast-popup-btn`, `#forecastBtnBadge`), `#notifToggleBtn` (`#notifBadge`) ve `#resetStateBtn` yerleştirildi.
- **Tahmin Pop-up Modalı (`#forecastModal`)**:
  - `.forecast-modal-panel`, `.forecast-day-tabs` (`Pazartesi`..`Pazar`), `.forecast-meta-controls` (saat & trafik), `.forecast-kpi-grid`, 14 saatlik (`09:00`–`22:00`) `.forecast-bars-grid` (`.is-peak`, `.is-selected`, `.has-risk`) ve `.forecast-risk-card` (tek tık `"Pik Öncesi Sipariş Ver"`).
  - Lojistik senaryo kontrolleri için `.logistics-scenario-controls` eklendi.
- **Şube Geçiş Doğrulama Modalı (`#branchAuthModal` — `#62`, `#63`)**:
  - Kod ipucu/otomatik doldurma içermeyen 4 haneli `type="password" inputmode="numeric" maxlength="4"` girişi (`#branchAuthCodeInput`), `#branchAuthTargetName`, `#branchAuthError` (`.is-locked`), `#branchAuthSubmitBtn` (`Doğrula ve Geç`), `#branchAuthCancelBtn` (`Vazgeç`).
  - Sıralama tablosu için `.branch-lock-tag` (`.is-unlocked` / `.is-locked`) stilleri eklendi.
