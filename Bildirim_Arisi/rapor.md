# Bildirim Arısı (`@bildirim`) — Görev ve Modül Raporu

- **Sahip Olduğu Dosya**: `notifications.js` (`C:\Users\Asus\Desktop\swarm keşfi\Bildirim_Arisi\notifications.js`)
- **Pano Referansları**: `#3`, `#11`–`#12` (Dalga 1), `#28`–`#29` (Dalga 2), `#55`–`#56` (Dalga 4 pik riski), `#60`–`#61` (Dalga 4 şube erişim güvenliği)

## 1. Dalga 1 & 2 — Toastlar, Bildirim Merkezi, Zil Nabzı ve Rota Hareketleri
- `window.KY_NOTIFICATIONS` (`Object.freeze`): `showToast`, `pushAlert`, `getAlerts`, `getUnreadCount`, `markRead`, `markAllRead`, `clearAlerts`, `resetAll`, `renderDrawer`, `openDrawer`, `closeDrawer`, `toggleDrawer`, `isDrawerOpen`, `evaluateOperationalAlerts`, `notifyRouteMovement`.
- `#notifToggleBtn` üzerinde `.has-unread`, `.has-urgent`, `.notif-pulse`, `.notif-ringing` ve `#notifBadge` üzerinde `.is-pulsing` sınıfları yönetilir.

## 2. Dalga 4 — Pik Saatte Tükenme Riski ve Şube Güvenlik Bildirimleri (`#55`–`#56`, `#60`–`#61`)
- **Pik Riski Uyarısı (`category: "forecast"` → `"Pik Riski"`, `#55`, `#56`)**:
  - `evaluateOperationalAlerts` içine `day` (`Pazartesi`..`Pazar`) ve `forecast` (`peakClock`, `peakHour`, `atRiskProducts`) desteği eklendi.
  - `peak-risk:<branchId>:<day>` anahtarıyla spam yapmadan tekilleştirme uygular; stok rahatlayınca koşulu sıfırlar (`4/4 PASS`).
- **Şube Erişim Güvenliği (`category: "security"` → `"Güvenlik"`, `#60`, `#61`)**:
  - `notifyBranchAccessEvent({ branchId, branchName, success, locked, waitSec, remainingAttempts, notifyToast, silent })`:
    - Doğrulanan geçişte `"green"` toast + kayıt (`"Şube Erişimi Doğrulandı"`).
    - 3 hatalı denemede kilitlenmede `"red"` toast + kayıt (`"Şube Geçişi Kilitlendi"` + `waitSec sn`).
    - Hatalı/yetkisiz denemede `"red"` toast + tekilleştirilmiş `"Yetkisiz Şube Erişim Denemesi"` kaydı; hiçbir doğrulama kodunu mesajlara yazmaz (`5/5 PASS`).
