# Köfteci Yusuf — Mağaza & Lojistik Takibi: GitHub ve Vercel Yayın Rehberi

Bu proje herhangi bir derleme (`build`) adımı gerektirmeyen saf statik (HTML / CSS / Vanilla JS) bir web uygulamasıdır. Güvenlik başlıkları (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`) hem `index.html` içinde meta etiketleriyle hem de `vercel.json` içinde HTTP yanıt başlıklarıyla yapılandırılmıştır.

## 1. Yayın Öncesi Dosya Kontrolü

Proje kök klasöründe (`talep-lojistik-ops/`) aşağıdaki dosya ve klasörlerin eksiksiz bulunduğundan emin olun:

- `index.html`
- `styles.css`
- `data.js`
- `security.js`
- `notifications.js`
- `engine.js`
- `app.js`
- `vercel.json`
- `robots.txt`
- `sitemap.xml`
- `assets/ky-kamyonet.jpg`
- `assets/ky-personel.jpg`

> **Not:** `assets/*.jpg` görselleri `index.html` ve `vercel.json` içindeki `img-src 'self' data:` CSP kuralı ile tam uyumludur; ek harici alan adı izni gerekmez.

---

## 2. GitHub Deposuna Yükleme

Bilgisayarınızda Git kurulu olduğunda proje klasörü içinde sırasıyla şu komutları çalıştırın:

```powershell
cd C:\Users\Asus\.gemini\antigravity\scratch\talep-lojistik-ops

git init
git branch -M main
git add .
git commit -m "Köfteci Yusuf Mağaza ve Lojistik Takibi - Vercel yayına hazır"
```

Ardından GitHub üzerinde yeni bir boş depo oluşturun (README veya `.gitignore` eklemeden) ve uzak depoyu bağlayıp gönderin:

```powershell
git remote add origin https://github.com/<KULLANICI_ADINIZ>/<DEPO_ADINIZ>.git
git push -u origin main
```

---

## 3. Vercel Üzerinden Yayınlama (Seçenek A: Web Paneli — Önerilen)

1. [vercel.com](https://vercel.com) adresine GitHub hesabınızla giriş yapın.
2. **Add New... → Project** butonuna tıklayın.
3. GitHub deponuzu (`<DEPO_ADINIZ>`) listeden seçip **Import** deyin.
4. **Configure Project** ekranında ayarların şu şekilde kaldığını doğrulayın:
   - **Framework Preset:** `Other`
   - **Root Directory:** `./`
   - **Build Command:** *(Boş bırakın / Override kapalı)*
   - **Output Directory:** *(Boş bırakın / Varsayılan `.`)*
5. **Deploy** butonuna tıklayın. ~15–30 saniye içinde canlı `https://<proje>.vercel.app` adresi oluşacaktır.

---

## 4. Vercel CLI ile Yayınlama (Seçenek B)

Vercel CLI kuruluysa doğrudan terminalden de yayınlayabilirsiniz:

```powershell
npm install -g vercel
cd C:\Users\Asus\.gemini\antigravity\scratch\talep-lojistik-ops
vercel
# İlk kurulum sorularında:
# - Set up and deploy? Yes
# - Which scope? Hesabınızı seçin
# - Link to existing project? No
# - In which directory is your code located? ./
# - Want to modify these settings? No

# Üretim (production) ortamına almak için:
vercel --prod
```

---

## 5. Yayın Sonrası Güvenlik ve Sağlık Doğrulaması

Yayın tamamlandıktan sonra canlı URL üzerinde aşağıdakileri kontrol edin:

1. **HTTP Güvenlik Başlıkları:** Tarayıcı DevTools → Network sekmesinde ana sayfa yanıtında şu başlıkların geldiğini doğrulayın:
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
   - `X-Frame-Options: DENY`
   - `Content-Security-Policy: default-src 'self'; ... img-src 'self' data:; ...`
2. **Görsel ve Kaynak Kontrolü:** `assets/ky-personel.jpg` ve `assets/ky-kamyonet.jpg` dosyalarının `200 OK` (`image/jpeg`) ile yüklendiğini, Console sekmesinde sıfır CSP/JS/404 hatası olduğunu doğrulayın.
3. **Kalıcı Depolama & Sıfırlama:** Stok değiştirip sayfayı yeniledikten sonra verilerin `localStorage` üzerinden korunduğunu, üst çubuktaki sıfırlama butonuyla güvenli şekilde başlangıç durumuna döndüğünü test edin.

---

## 6. Yönetici Referans Tablosu: Şube Geçiş Doğrulama Kodları

Şubeler arası yetkisiz geçişi engellemek için her Ankara şubesine özel 4 haneli doğrulama kodu tanımlanmıştır (3 hatalı denemede 15 saniye geçici kilit uygulanır; arayüzde kod ipucu gösterilmez).

| # | Şube ID | Şube Adı | Doğrulama Kodu |
|---|---|---|---|
| 1 | `maltepe` | Maltepe | `4101` |
| 2 | `celal-bayar` | Celal Bayar | `4102` |
| 3 | `sogutozu` | Söğütözü | `4103` |
| 4 | `oran` | Oran | `4104` |
| 5 | `birlik-365` | Birlik (365 AVM) | `4105` |
| 6 | `podium-avm` | Podium AVM | `4106` |
| 7 | `gimart-avm` | Gimart AVM | `4107` |
| 8 | `inonu-batikent` | İnönü (Batıkent) | `4108` |
| 9 | `iskitler-altindag` | İskitler (Altındağ) | `4109` |
| 10 | `nata-vega` | Nata Vega (Mamak) | `4110` |
| 11 | `harman-mamak` | Harman (Mamak) | `4111` |
| 12 | `mamak-samsun-yolu` | Mamak (Samsun Yolu) | `4112` |
| 13 | `ortakoy-ankara` | Ortaköy Ankara | `4113` |
| 14 | `eryaman-ata-yildiz` | Eryaman (Ata Yıldız) | `4114` |
| 15 | `eskisehir-yolu-turkuaz-bp` | Eskişehir Yolu Turkuaz BP | `4115` |
| 16 | `kecioren-yayla` | Keçiören Yayla | `4116` |
| 17 | `pursaklar-esenboga` | Pursaklar (Esenboğa Yolu) | `4117` |
| 18 | `kahramankazan-istanbul` | Kahramankazan (İstanbul Yolu) | `4118` |
| 19 | `golbasi-nigde` | Gölbaşı Ankara Niğde Yolu | `4119` |
