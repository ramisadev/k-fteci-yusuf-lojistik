(function (global) {
  "use strict";

  var STORAGE_KEY = "ky_talep_lojistik_alerts_v1";
  var MAX_ALERTS = 60;
  var MAX_VISIBLE_TOASTS = 4;
  var DEFAULT_DEDUPE_WINDOW_MS = 300000; // 5 dakika
  var DEFAULT_TOAST_DEDUPE_MS = 1600;

  var TONE_MAP = {
    orange: "orange",
    info: "orange",
    green: "green",
    success: "green",
    red: "red",
    danger: "red",
    error: "red",
    amber: "amber",
    warning: "amber",
    gray: "gray",
    neutral: "gray"
  };

  var CATEGORY_LABELS = {
    stock: "Stok",
    dwell: "Süre Limiti",
    traffic: "Trafik",
    forecast: "Pik Riski",
    security: "Güvenlik",
    order: "Sipariş",
    route: "Rota",
    logistics: "Lojistik",
    system: "Sistem"
  };

  var alerts = [];
  var drawerOpen = false;
  var initialized = false;
  var activeConditions = Object.create(null); // key -> signature
  var recentToasts = Object.create(null); // key -> { el, time, timer }
  var bellRingTimer = null;

  function escapeHtml(str) {
    if (global.KY_SECURITY && typeof global.KY_SECURITY.escapeHtml === "function") {
      return global.KY_SECURITY.escapeHtml(str);
    }
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeTone(tone) {
    if (!tone) return "orange";
    var key = String(tone).toLowerCase().trim();
    return TONE_MAP[key] || "orange";
  }

  function normalizeText(val, maxLen) {
    var text = String(val == null ? "" : val).trim();
    if (maxLen && text.length > maxLen) {
      return text.slice(0, maxLen - 1) + "…";
    }
    return text;
  }

  function formatAlertTime(ts) {
    var num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return "";
    var diffSec = Math.max(0, Math.floor((Date.now() - num) / 1000));
    if (diffSec < 45) return "Az önce";
    if (diffSec < 3600) return Math.floor(diffSec / 60) + " dk önce";
    try {
      return new Date(num).toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (e) {
      return "";
    }
  }

  function isValidAlertRecord(item) {
    return (
      item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.title === "string" &&
      item.title.length > 0
    );
  }

  function validateAlertsPayload(raw) {
    if (!Array.isArray(raw)) return null;
    var cleaned = [];
    for (var i = 0; i < raw.length && cleaned.length < MAX_ALERTS; i++) {
      var it = raw[i];
      if (!isValidAlertRecord(it)) continue;
      cleaned.push({
        id: normalizeText(it.id, 64),
        dedupeKey: normalizeText(it.dedupeKey || it.title, 140),
        title: normalizeText(it.title, 120),
        message: normalizeText(it.message || "", 260),
        tone: normalizeTone(it.tone),
        category: CATEGORY_LABELS[it.category] ? it.category : "system",
        branchId: it.branchId ? normalizeText(it.branchId, 64) : null,
        branchName: it.branchName ? normalizeText(it.branchName, 80) : null,
        productId: it.productId ? normalizeText(it.productId, 64) : null,
        read: Boolean(it.read),
        count: Number.isFinite(Number(it.count)) && Number(it.count) >= 1 ? Math.round(Number(it.count)) : 1,
        createdAt: Number.isFinite(Number(it.createdAt)) ? Number(it.createdAt) : Date.now(),
        updatedAt: Number.isFinite(Number(it.updatedAt)) ? Number(it.updatedAt) : Date.now()
      });
    }
    return cleaned;
  }

  function loadPersistedAlerts() {
    try {
      if (global.KY_SECURITY && typeof global.KY_SECURITY.loadState === "function") {
        var secData = global.KY_SECURITY.loadState(STORAGE_KEY, validateAlertsPayload);
        if (Array.isArray(secData)) {
          alerts = secData;
          return;
        }
      }
      if (typeof localStorage === "undefined") return;
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      var validated = validateAlertsPayload(parsed);
      if (validated) alerts = validated;
    } catch (e) {
      alerts = [];
    }
  }

  function persistAlerts() {
    try {
      var trimmed = alerts.slice(0, MAX_ALERTS);
      if (global.KY_SECURITY && typeof global.KY_SECURITY.saveState === "function") {
        global.KY_SECURITY.saveState(STORAGE_KEY, trimmed);
        return;
      }
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      }
    } catch (e) {
      // Depolama dolu veya kısıtlı ise sessizce bellekten devam et
    }
  }

  function getEl(id) {
    if (typeof document === "undefined") return null;
    return document.getElementById(id);
  }

  function getUnreadCount() {
    var count = 0;
    for (var i = 0; i < alerts.length; i++) {
      if (!alerts[i].read) count++;
    }
    return count;
  }

  function hasUnreadUrgent() {
    for (var i = 0; i < alerts.length; i++) {
      if (!alerts[i].read && alerts[i].tone === "red") return true;
    }
    return false;
  }

  function triggerBellRing() {
    var toggleBtn = getEl("notifToggleBtn");
    if (!toggleBtn) return;
    if (bellRingTimer) {
      clearTimeout(bellRingTimer);
      bellRingTimer = null;
    }
    toggleBtn.classList.remove("notif-ringing");
    void toggleBtn.offsetWidth;
    toggleBtn.classList.add("notif-ringing");
    bellRingTimer = setTimeout(function () {
      var btn = getEl("notifToggleBtn");
      if (btn) btn.classList.remove("notif-ringing");
      bellRingTimer = null;
    }, 950);
  }

  function updateBadge() {
    var unread = getUnreadCount();
    var urgent = hasUnreadUrgent();
    var badgeEl = getEl("notifBadge");
    var toggleBtn = getEl("notifToggleBtn");

    if (badgeEl) {
      badgeEl.textContent = unread > 99 ? "99+" : String(unread);
      badgeEl.classList.toggle("hidden", unread === 0);
      badgeEl.classList.toggle("is-pulsing", unread > 0 && !drawerOpen);
      badgeEl.classList.toggle("has-urgent", urgent);
      badgeEl.setAttribute("data-count", String(unread));
    }
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", drawerOpen ? "true" : "false");
      toggleBtn.classList.toggle("active", drawerOpen);
      toggleBtn.classList.toggle("has-unread", unread > 0);
      toggleBtn.classList.toggle("notif-pulse", unread > 0 && !drawerOpen);
      toggleBtn.classList.toggle("has-urgent", urgent);
    }
  }

  function showToast(title, message, tone, options) {
    var container = getEl("toastContainer");
    if (!container) return null;

    var opts = options && typeof options === "object" ? options : {};
    var cleanTitle = normalizeText(title, 120);
    var cleanMsg = normalizeText(message || "", 260);
    var safeTone = normalizeTone(tone);
    var duration = Number.isFinite(Number(opts.duration))
      ? Math.max(1200, Number(opts.duration))
      : safeTone === "red"
      ? 5200
      : 3800;

    var toastKey = normalizeText(opts.dedupeKey || (safeTone + "|" + cleanTitle + "|" + cleanMsg), 220);
    var now = Date.now();
    var existingRec = recentToasts[toastKey];

    if (!opts.allowDuplicate && existingRec && existingRec.el && existingRec.el.parentNode) {
      var age = now - existingRec.time;
      if (age < DEFAULT_TOAST_DEDUPE_MS || opts.dedupeKey) {
        clearTimeout(existingRec.timer);
        var msgNode = existingRec.el.querySelector(".toast-msg");
        if (msgNode && cleanMsg) {
          msgNode.textContent = cleanMsg;
        }
        existingRec.time = now;
        existingRec.timer = setTimeout(function () {
          if (existingRec.el && existingRec.el.parentNode) existingRec.el.remove();
          delete recentToasts[toastKey];
        }, duration);
        return existingRec.el;
      }
    }

    while (container.children.length >= MAX_VISIBLE_TOASTS) {
      container.firstElementChild.remove();
    }

    var toast = document.createElement("div");
    toast.className = "toast" + (safeTone ? " toast-" + safeTone : "");
    toast.setAttribute("role", safeTone === "red" ? "alert" : "status");
    toast.setAttribute("data-tone", safeTone);
    toast.innerHTML =
      "<div>" +
        '<div class="toast-title">' + escapeHtml(cleanTitle) + "</div>" +
        (cleanMsg ? '<div class="toast-msg">' + escapeHtml(cleanMsg) + "</div>" : "") +
      "</div>" +
      '<button type="button" class="btn btn-sm" aria-label="Bildirimi kapat">✕</button>';

    var removeToast = function () {
      if (recentToasts[toastKey] && recentToasts[toastKey].el === toast) {
        clearTimeout(recentToasts[toastKey].timer);
        delete recentToasts[toastKey];
      }
      if (toast.parentNode) toast.remove();
    };

    var closeBtn = toast.querySelector("button");
    if (closeBtn) {
      closeBtn.addEventListener("click", removeToast);
    }

    var timer = setTimeout(removeToast, duration);
    toast.addEventListener("mouseenter", function () {
      if (recentToasts[toastKey] && recentToasts[toastKey].el === toast) {
        clearTimeout(recentToasts[toastKey].timer);
      }
    });
    toast.addEventListener("mouseleave", function () {
      if (recentToasts[toastKey] && recentToasts[toastKey].el === toast) {
        recentToasts[toastKey].timer = setTimeout(removeToast, 1800);
      }
    });

    recentToasts[toastKey] = { el: toast, time: now, timer: timer };
    container.appendChild(toast);
    return toast;
  }

  function pushAlert(inputOrTitle, messageArg, toneArg, dedupeKeyArg) {
    var input =
      inputOrTitle && typeof inputOrTitle === "object"
        ? inputOrTitle
        : {
            title: inputOrTitle,
            message: messageArg,
            tone: toneArg,
            dedupeKey: dedupeKeyArg
          };

    var cleanTitle = normalizeText(input.title || "Sistem Bildirimi", 120);
    var cleanMsg = normalizeText(input.message || "", 260);
    var safeTone = normalizeTone(input.tone);
    var category = CATEGORY_LABELS[input.category] ? input.category : "system";
    var branchId = input.branchId ? normalizeText(input.branchId, 64) : null;
    var branchName = input.branchName ? normalizeText(input.branchName, 80) : null;
    var productId = input.productId ? normalizeText(input.productId, 64) : null;
    var dedupeKey = normalizeText(
      input.dedupeKey || [category, branchId || "", productId || "", cleanTitle].join("|"),
      140
    );
    var dedupeWindowMs = Number.isFinite(Number(input.dedupeWindowMs))
      ? Math.max(0, Number(input.dedupeWindowMs))
      : DEFAULT_DEDUPE_WINDOW_MS;

    var now = Date.now();
    var existing = null;
    var existingIdx = -1;
    for (var i = 0; i < alerts.length; i++) {
      if (alerts[i].dedupeKey === dedupeKey) {
        existing = alerts[i];
        existingIdx = i;
        break;
      }
    }

    if (existing && !input.forceNew && (!existing.read || now - existing.updatedAt < dedupeWindowMs)) {
      var toneEscalated = safeTone === "red" && existing.tone !== "red";
      var msgChanged = existing.message !== cleanMsg;
      existing.title = cleanTitle;
      existing.message = cleanMsg;
      existing.tone = safeTone;
      existing.updatedAt = now;
      existing.count = (existing.count || 1) + 1;
      if (toneEscalated) existing.read = false;

      if (existingIdx > 0 && (toneEscalated || msgChanged)) {
        alerts.splice(existingIdx, 1);
        alerts.unshift(existing);
      }

      persistAlerts();
      updateBadge();
      if (toneEscalated && !input.silent) triggerBellRing();
      if (drawerOpen) renderDrawer();

      if (input.notifyToast && !input.silent && toneEscalated) {
        showToast(cleanTitle, cleanMsg, safeTone, { dedupeKey: dedupeKey });
      }
      return { added: false, deduplicated: true, alert: existing };
    }

    var record = {
      id: "alt-" + now + "-" + Math.random().toString(36).slice(2, 7),
      dedupeKey: dedupeKey,
      title: cleanTitle,
      message: cleanMsg,
      tone: safeTone,
      category: category,
      branchId: branchId,
      branchName: branchName,
      productId: productId,
      read: false,
      count: 1,
      createdAt: now,
      updatedAt: now
    };

    alerts.unshift(record);
    if (alerts.length > MAX_ALERTS) {
      alerts.length = MAX_ALERTS;
    }

    persistAlerts();
    updateBadge();
    if (!input.silent) triggerBellRing();
    if (drawerOpen) renderDrawer();

    if (input.notifyToast && !input.silent) {
      showToast(cleanTitle, cleanMsg, safeTone, { dedupeKey: dedupeKey });
    }

    return { added: true, deduplicated: false, alert: record };
  }

  function getAlerts(filter) {
    var list = alerts.slice();
    if (!filter || typeof filter !== "object") return list;
    return list.filter(function (a) {
      if (filter.unreadOnly && a.read) return false;
      if (filter.category && a.category !== filter.category) return false;
      if (filter.tone && a.tone !== normalizeTone(filter.tone)) return false;
      return true;
    });
  }

  function markRead(alertId) {
    var changed = false;
    for (var i = 0; i < alerts.length; i++) {
      if (alerts[i].id === alertId && !alerts[i].read) {
        alerts[i].read = true;
        changed = true;
        break;
      }
    }
    if (changed) {
      persistAlerts();
      updateBadge();
      if (drawerOpen) renderDrawer();
    }
    return changed;
  }

  function markAllRead() {
    var changed = false;
    for (var i = 0; i < alerts.length; i++) {
      if (!alerts[i].read) {
        alerts[i].read = true;
        changed = true;
      }
    }
    if (changed) {
      persistAlerts();
      updateBadge();
      if (drawerOpen) renderDrawer();
    }
    return changed;
  }

  function clearAlerts() {
    alerts = [];
    persistAlerts();
    updateBadge();
    if (drawerOpen) renderDrawer();
  }

  function resetAll() {
    alerts = [];
    activeConditions = Object.create(null);
    if (global.KY_SECURITY && typeof global.KY_SECURITY.clearState === "function") {
      global.KY_SECURITY.clearState(STORAGE_KEY);
    } else {
      try {
        if (typeof localStorage !== "undefined") localStorage.removeItem(STORAGE_KEY);
      } catch (e) {}
    }
    updateBadge();
    if (drawerOpen) renderDrawer();
  }

  function renderDrawer(forceState) {
    if (typeof forceState === "boolean") {
      drawerOpen = forceState;
    }

    updateBadge();
    var host = getEl("notifDrawerHost");
    if (!host) return;

    if (!drawerOpen) {
      host.classList.add("hidden");
      host.classList.remove("is-open", "open");
      host.setAttribute("aria-hidden", "true");
      host.innerHTML = "";
      return;
    }

    host.classList.remove("hidden");
    host.classList.add("is-open", "open");
    host.setAttribute("aria-hidden", "false");

    var unread = getUnreadCount();
    var listHtml =
      alerts.length === 0
        ? '<div class="notif-empty">Henüz bildirim kaydı bulunmuyor. Kritik stok, yükleme süresi aşımı, yoğun trafik ve sipariş hareketleri burada listelenir.</div>'
        : alerts
            .map(function (item) {
              var catLabel = CATEGORY_LABELS[item.category] || "Sistem";
              var timeText = formatAlertTime(item.updatedAt || item.createdAt);
              var repeatSuffix = item.count > 1 ? " · ×" + item.count : "";
              var metaParts = [catLabel];
              if (timeText) metaParts.push(timeText);

              return (
                '<div class="notif-item tone-' + escapeHtml(item.tone) + (item.read ? "" : " unread") + '" data-notif-action="mark-read" data-alert-id="' + escapeHtml(item.id) + '" role="button" tabindex="0">' +
                  '<div class="notif-item-top">' +
                    '<span class="notif-item-title">' + escapeHtml(item.title) + "</span>" +
                    '<span class="notif-item-time tabular">' + escapeHtml(metaParts.join(" · ") + repeatSuffix) + "</span>" +
                  "</div>" +
                  (item.message ? '<div class="notif-item-msg">' + escapeHtml(item.message) + "</div>" : "") +
                "</div>"
              );
            })
            .join("");

    host.innerHTML =
      '<div class="notif-drawer" role="dialog" aria-label="Bildirim Merkezi">' +
        '<div class="notif-drawer-header">' +
          '<h2 class="notif-drawer-title">' +
            "Bildirim Merkezi" +
            (unread > 0 ? " (" + unread + " yeni)" : "") +
          "</h2>" +
          '<div class="notif-drawer-actions">' +
            '<button type="button" class="btn btn-sm" data-notif-action="mark-all-read"' + (unread === 0 ? " disabled" : "") + ">Tümünü Okundu</button>" +
            '<button type="button" class="btn btn-sm" data-notif-action="clear-all"' + (alerts.length === 0 ? " disabled" : "") + ">Temizle</button>" +
            '<button type="button" class="btn btn-sm" data-notif-action="close-drawer" aria-label="Çekmeceyi kapat">✕</button>' +
          "</div>" +
        "</div>" +
        '<div class="notif-drawer-list">' + listHtml + "</div>" +
      "</div>";
  }

  function openDrawer() {
    drawerOpen = true;
    renderDrawer(true);
  }

  function closeDrawer() {
    if (!drawerOpen) return;
    drawerOpen = false;
    renderDrawer(false);
  }

  function toggleDrawer() {
    drawerOpen = !drawerOpen;
    renderDrawer(drawerOpen);
    return drawerOpen;
  }

  function isDrawerOpen() {
    return drawerOpen;
  }

  function syncCondition(condKey, isActive, signature, alertPayload) {
    if (!isActive) {
      delete activeConditions[condKey];
      return false;
    }
    if (activeConditions[condKey] === signature) {
      return false;
    }
    var wasActive = Object.prototype.hasOwnProperty.call(activeConditions, condKey);
    activeConditions[condKey] = signature;
    if (alertPayload) {
      var payload = Object.assign({}, alertPayload);
      if (wasActive) {
        payload.notifyToast = false;
      }
      var res = pushAlert(payload);
      return Boolean(res && res.added);
    }
    return false;
  }

  /**
   * Mevcut operasyon durumunu tarayıp kritik stok, süre aşımı (+X dk) ve Çok Yoğun trafik
   * uyarılarını spam yapmadan otomatik kaydeder.
   */
  function evaluateOperationalAlerts(context) {
    if (!context || typeof context !== "object") return { triggered: 0 };

    var branch = context.branch || null;
    var metrics = Array.isArray(context.metrics) ? context.metrics : [];
    var route = context.route || null;
    var ranking = context.ranking || null;
    var traffic = context.traffic || "";
    var suppressToast = Boolean(context.suppressToast);
    var triggered = 0;

    // 1. Aktif şubedeki kritik veya tükenmiş stoklar
    if (branch && metrics.length > 0) {
      for (var i = 0; i < metrics.length; i++) {
        var m = metrics[i];
        var emptyKey = "stock-empty:" + branch.id + ":" + m.productId;
        var critKey = "stock-critical:" + branch.id + ":" + m.productId;

        if (m.currentStock <= 0) {
          delete activeConditions[critKey];
          if (
            syncCondition(emptyKey, true, "0", {
              title: "Stok Tükendi",
              message: branch.name + " · " + m.productName + " stoğu tükendi (0 " + m.unit + ").",
              tone: "red",
              category: "stock",
              branchId: branch.id,
              branchName: branch.name,
              productId: m.productId,
              dedupeKey: emptyKey,
              notifyToast: !suppressToast
            })
          ) {
            triggered++;
          }
        } else if (m.urgencyTone === "red") {
          delete activeConditions[emptyKey];
          var minsText = Math.max(1, Math.round(m.minutesLeft || 0));
          if (
            syncCondition(critKey, true, String(Math.round(m.currentStock)), {
              title: "Kritik Stok Eşiği",
              message:
                branch.name +
                " · " +
                m.productName +
                " kritik seviyede (" +
                Math.round(m.currentStock) +
                " " +
                m.unit +
                ", ~" +
                minsText +
                " dk).",
              tone: "red",
              category: "stock",
              branchId: branch.id,
              branchName: branch.name,
              productId: m.productId,
              dedupeKey: critKey,
              notifyToast: !suppressToast
            })
          ) {
            triggered++;
          }
        } else {
          delete activeConditions[emptyKey];
          delete activeConditions[critKey];
        }
      }
    }

    // 2. Maks. yükleme süresi aşımı (+X dk) kontrolü
    var branchMaxMap = Object.create(null);
    if (Array.isArray(context.branches)) {
      for (var bIdx = 0; bIdx < context.branches.length; bIdx++) {
        var br = context.branches[bIdx];
        if (br && br.id) {
          branchMaxMap[br.id] = br.maxStoreMinutes || 15;
        }
      }
    }
    var overrideMax =
      context.maxStoreLimitOverride != null && Number.isFinite(Number(context.maxStoreLimitOverride))
        ? Math.max(5, Math.round(Number(context.maxStoreLimitOverride)))
        : null;

    var dwellTargets = [];
    if (ranking && Array.isArray(ranking.rankedList)) {
      for (var rIdx = 0; rIdx < ranking.rankedList.length; rIdx++) {
        var r = ranking.rankedList[rIdx];
        var resolvedMax =
          overrideMax != null
            ? overrideMax
            : branch && branch.id === r.branchId
            ? branch.maxStoreMinutes
            : branchMaxMap[r.branchId] || 15;
        dwellTargets.push({
          branchId: r.branchId,
          branchName: r.branchName,
          dwellBreach: Boolean(r.dwellBreach),
          dwellExcess: Number(r.dwellExcess) || 0,
          maxStoreMinutes: resolvedMax
        });
      }
    } else if (route && Array.isArray(route.stops)) {
      for (var sIdx = 0; sIdx < route.stops.length; sIdx++) {
        var stop = route.stops[sIdx];
        dwellTargets.push({
          branchId: stop.branchId,
          branchName: stop.branchName,
          dwellBreach: Boolean(stop.dwellBreach),
          dwellExcess: Number(stop.dwellExcess) || 0,
          maxStoreMinutes: overrideMax != null ? overrideMax : stop.maxStoreMinutes || 15
        });
      }
    } else if (branch && metrics.length > 0) {
      var sample = metrics[0];
      dwellTargets.push({
        branchId: branch.id,
        branchName: branch.name,
        dwellBreach: Boolean(sample.dwellBreach),
        dwellExcess: Number(sample.dwellExcess) || 0,
        maxStoreMinutes: overrideMax != null ? overrideMax : sample.maxStoreMinutes || branch.maxStoreMinutes || 15
      });
    }

    for (var dIdx = 0; dIdx < dwellTargets.length; dIdx++) {
      var dt = dwellTargets[dIdx];
      var dwellKey = "dwell-breach:" + dt.branchId;
      if (dt.dwellBreach && dt.dwellExcess > 0) {
        if (
          syncCondition(dwellKey, true, String(dt.dwellExcess) + "/" + String(dt.maxStoreMinutes), {
            title: "Yükleme Süresi Aşımı",
            message:
              dt.branchName +
              " · Maks. " +
              dt.maxStoreMinutes +
              " dk yükleme limiti +" +
              dt.dwellExcess +
              " dk aşıldı.",
            tone: "amber",
            category: "dwell",
            branchId: dt.branchId,
            branchName: dt.branchName,
            dedupeKey: dwellKey,
            notifyToast: !suppressToast && Boolean(branch && branch.id === dt.branchId)
          })
        ) {
          triggered++;
        }
      } else {
        delete activeConditions[dwellKey];
      }
    }

    // 3. Çok Yoğun trafik uyarısı
    var isHeavyTraffic = traffic === "Çok Yoğun";
    if (
      syncCondition("traffic-heavy", isHeavyTraffic, "Çok Yoğun", {
        title: "Çok Yoğun Trafik",
        message: "Çok Yoğun trafik (+15 dk yol) · Sevkiyat rotası ve tahmini varış saatleri güncellendi.",
        tone: "amber",
        category: "traffic",
        dedupeKey: "traffic-heavy",
        notifyToast: !suppressToast
      })
    ) {
      triggered++;
    }

    // 4. Gün / pik saat bazlı müşteri yok deme & tükenme riski uyarısı
    if (branch) {
      var forecast = context.forecast || context.peakRisk || null;
      var dayName = normalizeText(
        context.day || context.dayName || (forecast && (forecast.day || forecast.dayName)) || "",
        32
      );
      var rawRiskItems = [];
      if (forecast && typeof forecast === "object") {
        if (Array.isArray(forecast.atRiskProducts)) rawRiskItems = forecast.atRiskProducts;
        else if (Array.isArray(forecast.riskItems)) rawRiskItems = forecast.riskItems;
        else if (Array.isArray(forecast.items)) rawRiskItems = forecast.items;
      } else if (Array.isArray(context.atRiskProducts)) {
        rawRiskItems = context.atRiskProducts;
      } else if (metrics.length > 0) {
        for (var mIdx = 0; mIdx < metrics.length; mIdx++) {
          if (metrics[mIdx] && metrics[mIdx].willRunOutAtPeak) {
            rawRiskItems.push(metrics[mIdx]);
          }
        }
      }

      var riskItems = [];
      for (var k = 0; k < rawRiskItems.length; k++) {
        var rk = rawRiskItems[k];
        if (!rk || typeof rk !== "object") continue;
        riskItems.push({
          id: normalizeText(rk.productId || rk.id || rk.productName || rk.name || String(k), 64),
          name: normalizeText(rk.productName || rk.name || "Ürün", 60),
          clock: normalizeText(rk.stockoutClock || rk.peakStockoutClock || "", 16),
          stock: Number(rk.currentStock)
        });
      }

      var peakKey = "peak-risk:" + branch.id + ":" + (dayName || "gunluk");
      if (riskItems.length > 0) {
        var peakClock = normalizeText(
          (forecast && (forecast.peakClock || forecast.peakHourLabel)) ||
            (forecast && Number.isFinite(Number(forecast.peakHour))
              ? String(Math.floor(Number(forecast.peakHour))).padStart(2, "0") + ":00"
              : ""),
          16
        );
        var previewParts = [];
        var sigIds = [];
        var hasZeroStock = false;
        for (var pIdx = 0; pIdx < riskItems.length; pIdx++) {
          var ri = riskItems[pIdx];
          sigIds.push(ri.id + "@" + (ri.clock || "-"));
          if (Number.isFinite(ri.stock) && ri.stock <= 0) hasZeroStock = true;
          if (pIdx < 2) {
            previewParts.push(ri.name + (ri.clock ? " (" + ri.clock + ")" : ""));
          }
        }
        var extraCount = riskItems.length > 2 ? " +" + (riskItems.length - 2) + " ürün" : "";
        var dayPrefix = dayName ? dayName + " · " : "";
        var peakText = peakClock ? "Pik (" + peakClock + ") öncesi " : "Pik saat öncesi ";
        var riskTone = riskItems.length >= 2 || hasZeroStock ? "red" : "amber";
        var riskSig = (dayName || "gunluk") + "|" + peakClock + "|" + sigIds.join(",");

        if (
          syncCondition(peakKey, true, riskSig, {
            title: "Müşteri Yok Deme Riski",
            message:
              branch.name +
              " (" +
              dayPrefix +
              peakText.trim() +
              "): " +
              previewParts.join(", ") +
              extraCount +
              " tükenme riskinde.",
            tone: riskTone,
            category: "forecast",
            branchId: branch.id,
            branchName: branch.name,
            dedupeKey: peakKey,
            notifyToast: !suppressToast
          })
        ) {
          triggered++;
        }
      } else {
        delete activeConditions[peakKey];
      }
    }

    return { triggered: triggered };
  }

  /**
   * Lojistik rota ve araç hareketleri için sade, tekilleştirilmiş bildirim kaydı oluşturur.
   */
  function notifyRouteMovement(info, options) {
    if (!info || typeof info !== "object") return null;
    var opts = options && typeof options === "object" ? options : {};
    var eventType = String(info.eventType || opts.eventType || "route-updated");
    var carrier = normalizeText(info.carrier || info.carrierKey || "Köfteci Yusuf Aracı", 60);
    var stops = Array.isArray(info.stops) ? info.stops : [];
    var totalStops = Number.isFinite(Number(info.totalStops)) ? Number(info.totalStops) : stops.length;
    var totalMin = Number.isFinite(Number(info.totalRouteMin)) ? Math.round(Number(info.totalRouteMin)) : 0;
    var nextStop = info.nextStop || (stops.length > 0 ? stops[0] : null);
    var notifyToast = opts.notifyToast !== undefined ? Boolean(opts.notifyToast) : Boolean(info.notifyToast !== false);
    var silent = Boolean(opts.silent || info.silent);

    var title = "Canlı Rota Güncellendi";
    var message = "";
    var tone = "orange";

    if (eventType === "carrier-changed") {
      title = "Rota Aracı Güncellendi";
      message =
        carrier +
        " aktif edildi" +
        (totalStops > 0 ? " · " + totalStops + " durak için varış saatleri yenilendi." : ".");
    } else if (eventType === "delivered") {
      title = "Teslimat Tamamlandı · Araç İlerledi";
      tone = "green";
      var bName = normalizeText(info.branchName || (nextStop && nextStop.branchName) || "Şube", 60);
      var pName = normalizeText(info.productName || "Ürün", 60);
      var qtyText = info.quantity ? " (+" + info.quantity + (info.unit ? " " + info.unit : "") + ")" : "";
      var tailText =
        totalStops > 0 && nextStop
          ? "Sıradaki durak: " + nextStop.branchName + " (~" + nextStop.etaMinFromNow + " dk)."
          : "Açık sevkiyat durağı kalmadı.";
      message = bName + " · " + pName + qtyText + " stoğa işlendi. " + tailText;
    } else {
      if (totalStops === 0) {
        title = "Sevkiyat Rotası Tamamlandı";
        tone = "green";
        message = carrier + " için bekleyen durak kalmadı.";
      } else {
        title = eventType === "dispatch" ? "Araç Rotaya Çıktı" : "Canlı Rota Güncellendi";
        var firstInfo = nextStop
          ? "İlk durak: " + nextStop.branchName + (nextStop.etaClock ? " (" + nextStop.etaClock + ")" : "")
          : "";
        message =
          carrier +
          " · " +
          totalStops +
          " durak, toplam ~" +
          totalMin +
          " dk" +
          (firstInfo ? " · " + firstInfo : ".");
      }
    }

    return pushAlert({
      title: title,
      message: message,
      tone: tone,
      category: "route",
      branchId: info.branchId || (nextStop ? nextStop.branchId : null),
      branchName: info.branchName || (nextStop ? nextStop.branchName : null),
      dedupeKey: "route:" + eventType + ":" + carrier + ":" + totalStops + ":" + (info.branchId || ""),
      dedupeWindowMs: 15000,
      notifyToast: notifyToast,
      silent: silent
    });
  }

  /**
   * Şubeler arası geçiş doğrulama / yetkisiz erişim olaylarını toast ve Bildirim Merkezi'ne kaydeder.
   */
  function notifyBranchAccessEvent(info) {
    if (!info || typeof info !== "object") return null;
    var branchId = info.branchId ? normalizeText(info.branchId, 64) : null;
    var branchName = normalizeText(info.branchName || "Şube", 64);
    var success = Boolean(info.success);
    var locked = Boolean(info.locked);
    var waitSec = Number.isFinite(Number(info.waitSec)) ? Math.max(1, Math.ceil(Number(info.waitSec))) : 15;
    var remaining = Number.isFinite(Number(info.remainingAttempts))
      ? Math.max(0, Math.round(Number(info.remainingAttempts)))
      : null;
    var notifyToast = info.notifyToast !== undefined ? Boolean(info.notifyToast) : true;
    var silent = Boolean(info.silent);

    var title;
    var message;
    var tone;
    var dedupeKey;
    var dedupeWindowMs;

    if (success) {
      title = "Şube Erişimi Doğrulandı";
      message = branchName + " şubesi için yetki doğrulandı, geçiş tamamlandı.";
      tone = "green";
      dedupeKey = "branch-auth-ok:" + (branchId || branchName);
      dedupeWindowMs = 15000;
    } else if (locked) {
      title = "Şube Geçişi Kilitlendi";
      message =
        branchName +
        " şubesinde art arda hatalı deneme nedeniyle geçiş " +
        waitSec +
        " sn süreyle kilitlendi.";
      tone = "red";
      dedupeKey = "branch-auth-locked:" + (branchId || branchName);
      dedupeWindowMs = 10000;
    } else {
      title = "Yetkisiz Şube Erişim Denemesi";
      message =
        branchName +
        " şubesi doğrulama kodu hatalı." +
        (remaining !== null ? " Kalan deneme: " + remaining + "." : "");
      tone = "red";
      dedupeKey = "branch-auth-fail:" + (branchId || branchName);
      dedupeWindowMs = 5000;
    }

    var res = pushAlert({
      title: title,
      message: message,
      tone: tone,
      category: "security",
      branchId: branchId,
      branchName: branchName,
      dedupeKey: dedupeKey,
      dedupeWindowMs: dedupeWindowMs,
      notifyToast: notifyToast,
      silent: silent
    });

    if (res && !res.added && notifyToast && !silent) {
      showToast(title, message, tone, { dedupeKey: dedupeKey });
    }
    return res;
  }

  function bindGlobalEvents() {
    if (typeof document === "undefined") return;

    document.addEventListener("click", function (e) {
      var target = e.target;
      if (!target || typeof target.closest !== "function") return;

      var toggleBtn = target.closest("#notifToggleBtn");
      if (toggleBtn) {
        e.preventDefault();
        e.stopPropagation();
        toggleDrawer();
        return;
      }

      var actionEl = target.closest("[data-notif-action]");
      if (actionEl) {
        e.stopPropagation();
        var act = actionEl.getAttribute("data-notif-action");
        if (act === "mark-all-read") {
          markAllRead();
        } else if (act === "clear-all") {
          clearAlerts();
        } else if (act === "close-drawer") {
          closeDrawer();
        } else if (act === "mark-read") {
          markRead(actionEl.getAttribute("data-alert-id"));
        }
        return;
      }

      if (drawerOpen && !target.closest("#notifDrawerHost")) {
        closeDrawer();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drawerOpen) {
        closeDrawer();
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && e.target && e.target.getAttribute) {
        if (e.target.getAttribute("data-notif-action") === "mark-read") {
          e.preventDefault();
          markRead(e.target.getAttribute("data-alert-id"));
        }
      }
    });
  }

  function init(options) {
    if (options && typeof options.storageKey === "string" && options.storageKey.trim()) {
      STORAGE_KEY = options.storageKey.trim();
    }
    if (!initialized) {
      initialized = true;
      loadPersistedAlerts();
      bindGlobalEvents();
    }
    updateBadge();
    if (drawerOpen) renderDrawer(true);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        init();
      });
    } else {
      init();
    }
  }

  global.KY_NOTIFICATIONS = Object.freeze({
    init: init,
    showToast: showToast,
    pushAlert: pushAlert,
    getAlerts: getAlerts,
    getUnreadCount: getUnreadCount,
    markRead: markRead,
    markAllRead: markAllRead,
    clearAlerts: clearAlerts,
    resetAll: resetAll,
    renderDrawer: renderDrawer,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    toggleDrawer: toggleDrawer,
    isDrawerOpen: isDrawerOpen,
    evaluateOperationalAlerts: evaluateOperationalAlerts,
    notifyRouteMovement: notifyRouteMovement,
    notifyBranchAccessEvent: notifyBranchAccessEvent
  });
})(window);
