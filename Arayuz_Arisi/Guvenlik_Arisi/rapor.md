# Güvenlik Arısı (`@guvenlik`) — Görev ve Bulgu Raporu

- **Sahip Olduğu Dosyalar**: `security.js`, `vercel.json`, `DEPLOY_VERCEL.md`, `robots.txt`, `sitemap.xml` (`C:\Users\Asus\Desktop\swarm keşfi\Guvenlik_Arisi\`)
- **Pano Referansları**: `#1`, `#7`–`#8` (Dalga 1), `#23`–`#25` (Dalga 2), `#41`–`#42` (Dalga 3), `#53`–`#54`, `#64`–`#65` (Dalga 4)

## 1. Dalga 1 & 2 — `window.KY_SECURITY` ve Vercel Hazırlığı (`#7`, `#8`, `#23`–`#25`)
- `security.js` (`Object.freeze`): `escapeHtml`, `sanitizeInt`, `sanitizeNumber`, `sanitizeChoice`, `isSafeId`, `sanitizeLocalAssetPath` (`assets/*.png|jpg|webp`, `../` ve harici URL engeli), `saveState`, `loadState` (`__proto__`/`constructor`/`prototype` temizliği), `clearState`.
- `vercel.json`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy`, `Content-Security-Policy` (`img-src 'self' data:` dahil) ve `/assets/(.*)` cache başlıkları.
- `DEPLOY_VERCEL.md`: GitHub + Vercel Dashboard/CLI yayın rehberi.

## 2. Dalga 3 — Google SEO Arama Motoru Dosyaları (`#41`, `#42`)
- `robots.txt` (`Allow: /`, `Sitemap: https://talep-lojistik-ops.vercel.app/sitemap.xml`) ve geçerli `sitemap.xml` oluşturuldu; `serve.ps1` içine `.txt` ve `.xml` MIME tipleri eklendi.

## 3. Dalga 4 — Gün Beyaz Listesi ve 19 Şube Geçiş Doğrulama Kilidi (`#53`–`#54`, `#64`–`#65`)
- **Gün Doğrulaması (`#53`, `#54`)**: `DAY_NAMES` (`Object.freeze(["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"])`) ve `sanitizeDay(val, fallback)` eklendi.
- **Şube Doğrulama Kilidi (`#64`, `#65`)**:
  - `verifyBranchCode(branchId, code)`: 19 Ankara şubesi için 4 haneli doğrulama kodunu sabit zamanlı (`constantTimeEqual`) karşılaştırır; 3 hatalı denemede 15 sn geçici kilit uygular (`{ ok, locked, waitSec, remainingAttempts }`).
  - `getBranchLockStatus(branchId)`: Mevcut kilit ve kalan deneme durumunu döner.
  - `isKnownBranchId(branchId)` ve `resetBranchAuthLocks()`: `#resetStateBtn` sırasında bellek içi kilit sayaçlarını sıfırlar.
  - Kod haritası closure içinde gizlidir; yönetici referans kod tablosu (`4101`–`4119`) `DEPLOY_VERCEL.md` Bölüm 6'ya eklendi.
