(function (global) {
  "use strict";

  const data = global.KY_DATA || {};
  const engine = global.KY_ENGINE || {};
  const sec = global.KY_SECURITY || {};
  const notif = global.KY_NOTIFICATIONS || null;

  const STATE_STORAGE_KEY = "ky_talep_lojistik_state_v1";

  const CATEGORIES = Array.isArray(data.CATEGORIES) ? data.CATEGORIES : ["Kasap & Köfte", "Ekmek & Unlu", "Sos & Salça", "Tatlı & İçecek"];
  const DAY_NAMES = Array.isArray(data.DAY_NAMES) ? data.DAY_NAMES : ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  const TRAFFIC_PROFILES = data.TRAFFIC_PROFILES || {};
  const CARRIER_PROFILES = data.CARRIER_PROFILES || {};
  const PRODUCTS = Array.isArray(data.PRODUCTS) ? data.PRODUCTS : [];
  const INITIAL_BRANCHES = Array.isArray(data.INITIAL_BRANCHES) ? data.INITIAL_BRANCHES : [];
  const INITIAL_ORDERS = Array.isArray(data.INITIAL_ORDERS) ? data.INITIAL_ORDERS : [];

  const ALLOWED_VIEWS = ["store", "logistics"];
  const ALLOWED_CATEGORIES = CATEGORIES.concat(["Tümü"]);
  const ALLOWED_DAYS = Array.isArray(sec.DAY_NAMES) && sec.DAY_NAMES.length === 7 ? sec.DAY_NAMES : DAY_NAMES;
  const DEFAULT_DAY = "Cuma";
  const ALLOWED_TRAFFIC = Object.keys(TRAFFIC_PROFILES).length > 0 ? Object.keys(TRAFFIC_PROFILES) : ["Akıcı", "Yoğun", "Çok Yoğun"];
  const ALLOWED_CARRIERS = Object.keys(CARRIER_PROFILES).length > 0 ? Object.keys(CARRIER_PROFILES) : ["Köfteci Yusuf Aracı", "Dış Nakliye / Tedarikçi"];
  const ALLOWED_ORDER_STATUSES = ["Sıraya Alındı", "Yolda / Hazırlanıyor", "Teslim Edildi"];
  const ALLOWED_BRANCH_IDS = INITIAL_BRANCHES.map(function (b) { return b.id; });
  const ALLOWED_PRODUCT_IDS = PRODUCTS.map(function (p) { return p.id; });

  const formatHour = engine.formatHour || function (h) { return String(h) + ":00"; };
  const getPeakPeriodLabel = engine.getPeakPeriodLabel || function (h) { return formatHour(h); };
  const getTrafficProfile = engine.getTrafficProfile || function () { return { label: "Akıcı", delayMin: 0, demandMultiplier: 1, description: "" }; };
  const calculateProductMetrics = engine.calculateProductMetrics;
  const buildLiveRoute = engine.buildLiveRoute;
  const buildDailyForecastCurve = engine.buildDailyForecastCurve;
  const rankBranches = engine.rankBranches;
  const formatNumber = engine.formatNumber || function (v) { return String(v); };

  function deepClone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return obj;
    }
  }

  function escapeHtml(str) {
    if (typeof sec.escapeHtml === "function") {
      return sec.escapeHtml(str);
    }
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeInt(val, min, max, fallback) {
    if (typeof sec.sanitizeInt === "function") {
      return sec.sanitizeInt(val, min, max, fallback);
    }
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(min, Math.min(max, Math.round(num)));
  }

  function sanitizeNumber(val, min, max, fallback) {
    if (typeof sec.sanitizeNumber === "function") {
      return sec.sanitizeNumber(val, min, max, fallback);
    }
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(min, Math.min(max, num));
  }

  function sanitizeChoice(val, allowedList, fallback) {
    if (typeof sec.sanitizeChoice === "function") {
      return sec.sanitizeChoice(val, allowedList, fallback);
    }
    if (Array.isArray(allowedList) && allowedList.indexOf(val) !== -1) {
      return val;
    }
    return fallback;
  }

  function sanitizeDay(val, fallback) {
    if (typeof sec.sanitizeDay === "function") {
      return sec.sanitizeDay(val, fallback || DEFAULT_DAY);
    }
    return sanitizeChoice(typeof val === "string" ? val.trim() : val, ALLOWED_DAYS, fallback || DEFAULT_DAY);
  }

  function verifyBranchCodeSafe(branchId, code) {
    if (typeof sec.verifyBranchCode === "function") {
      return sec.verifyBranchCode(branchId, code);
    }
    return { ok: false, locked: false, waitSec: 0, remainingAttempts: 0 };
  }

  function getBranchLockStatusSafe(branchId) {
    if (typeof sec.getBranchLockStatus === "function") {
      return sec.getBranchLockStatus(branchId);
    }
    return { locked: false, waitSec: 0, remainingAttempts: 3 };
  }

  function isSafeId(val) {
    if (typeof sec.isSafeId === "function") {
      return sec.isSafeId(val);
    }
    return typeof val === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(val);
  }

  function sanitizeLocalAssetPath(path, fallback) {
    if (typeof sec.sanitizeLocalAssetPath === "function") {
      return sec.sanitizeLocalAssetPath(path, fallback);
    }
    if (typeof path === "string" && /^assets\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(path)) {
      return path;
    }
    return fallback;
  }

  const STAFF_IMAGE_SRC = sanitizeLocalAssetPath("assets/ky-personel.jpg", "assets/ky-personel.jpg");
  const TRUCK_IMAGE_SRC = sanitizeLocalAssetPath("assets/ky-kamyonet.jpg", "assets/ky-kamyonet.jpg");

  function savePersistedState(key, payload) {
    if (typeof sec.saveState === "function") {
      return sec.saveState(key, payload);
    }
    try {
      if (typeof global.localStorage !== "undefined") {
        global.localStorage.setItem(key, JSON.stringify(payload));
        return true;
      }
    } catch (e) {}
    return false;
  }

  function loadPersistedState(key, validator) {
    if (typeof sec.loadState === "function") {
      return sec.loadState(key, validator);
    }
    try {
      if (typeof global.localStorage === "undefined") return null;
      const raw = global.localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return typeof validator === "function" ? validator(parsed) : parsed;
    } catch (e) {
      return null;
    }
  }

  function clearPersistedState(key) {
    if (typeof sec.clearState === "function") {
      return sec.clearState(key);
    }
    try {
      if (typeof global.localStorage !== "undefined") {
        global.localStorage.removeItem(key);
        return true;
      }
    } catch (e) {}
    return false;
  }

  const DEFAULT_BRANCH_ID = INITIAL_BRANCHES[2]
    ? INITIAL_BRANCHES[2].id
    : (INITIAL_BRANCHES[0] ? INITIAL_BRANCHES[0].id : "");

  function createDefaultState() {
    return {
      branches: deepClone(INITIAL_BRANCHES),
      products: deepClone(PRODUCTS),
      orders: deepClone(INITIAL_ORDERS),
      activeBranchId: DEFAULT_BRANCH_ID,
      authorizedBranchIds: DEFAULT_BRANCH_ID ? [DEFAULT_BRANCH_ID] : [],
      activeCategory: CATEGORIES[0] || "Kasap & Köfte",
      activeView: "store",
      day: DEFAULT_DAY,
      hour: 13,
      traffic: "Akıcı",
      globalCarrier: "Köfteci Yusuf Aracı",
      maxStoreLimitOverride: null,
      showStoreRanking: false,
      nextOrderSeq: 104
    };
  }

  function validatePersistedPayload(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

    const hydrated = createDefaultState();

    const maxDwellOverride = raw.maxStoreLimitOverride != null
      ? sanitizeInt(raw.maxStoreLimitOverride, 5, 45, 15)
      : null;
    hydrated.maxStoreLimitOverride = maxDwellOverride;

    if (raw.inventories && typeof raw.inventories === "object" && !Array.isArray(raw.inventories)) {
      hydrated.branches.forEach(function (branch) {
        const savedInv = raw.inventories[branch.id];
        if (savedInv && typeof savedInv === "object" && !Array.isArray(savedInv)) {
          ALLOWED_PRODUCT_IDS.forEach(function (prodId) {
            if (Object.prototype.hasOwnProperty.call(savedInv, prodId)) {
              const fallbackStock = branch.inventory[prodId] != null ? branch.inventory[prodId] : 0;
              branch.inventory[prodId] = sanitizeInt(savedInv[prodId], 0, 99999, fallbackStock);
            }
          });
        }
        if (maxDwellOverride != null) {
          branch.maxStoreMinutes = maxDwellOverride;
        }
      });
    } else if (maxDwellOverride != null) {
      hydrated.branches.forEach(function (branch) {
        branch.maxStoreMinutes = maxDwellOverride;
      });
    }

    if (Array.isArray(raw.orders)) {
      const cleanOrders = [];
      let maxSeq = 103;
      for (let i = 0; i < raw.orders.length && cleanOrders.length < 200; i++) {
        const ord = raw.orders[i];
        if (!ord || typeof ord !== "object") continue;
        const branchId = sanitizeChoice(ord.branchId, ALLOWED_BRANCH_IDS, null);
        const productId = sanitizeChoice(ord.productId, ALLOWED_PRODUCT_IDS, null);
        if (!branchId || !productId) continue;

        const orderId = isSafeId(ord.id) ? ord.id : "sip-" + (104 + i);
        const seqMatch = /^sip-(\d+)$/.exec(orderId);
        if (seqMatch) {
          const parsedSeq = Number(seqMatch[1]);
          if (Number.isFinite(parsedSeq) && parsedSeq > maxSeq) maxSeq = parsedSeq;
        }

        cleanOrders.push({
          id: orderId,
          branchId: branchId,
          productId: productId,
          quantity: sanitizeInt(ord.quantity, 1, 99999, 15),
          carrier: sanitizeChoice(ord.carrier, ALLOWED_CARRIERS, "Köfteci Yusuf Aracı"),
          status: sanitizeChoice(ord.status, ALLOWED_ORDER_STATUSES, "Sıraya Alındı"),
          createdAtHour: sanitizeNumber(ord.createdAtHour, 8, 23, 13)
        });
      }
      hydrated.orders = cleanOrders;
      hydrated.nextOrderSeq = Math.max(
        maxSeq + 1,
        sanitizeInt(raw.nextOrderSeq, 104, 999999, 104)
      );
    }

    hydrated.activeBranchId = sanitizeChoice(raw.activeBranchId, ALLOWED_BRANCH_IDS, DEFAULT_BRANCH_ID);
    const authSet = {};
    if (Array.isArray(raw.authorizedBranchIds)) {
      raw.authorizedBranchIds.forEach(function (bid) {
        const validId = sanitizeChoice(bid, ALLOWED_BRANCH_IDS, null);
        if (validId) authSet[validId] = true;
      });
    }
    if (hydrated.activeBranchId) authSet[hydrated.activeBranchId] = true;
    hydrated.authorizedBranchIds = Object.keys(authSet);

    hydrated.activeCategory = sanitizeChoice(raw.activeCategory, ALLOWED_CATEGORIES, CATEGORIES[0] || "Kasap & Köfte");
    hydrated.activeView = sanitizeChoice(raw.activeView, ALLOWED_VIEWS, "store");
    hydrated.day = sanitizeDay(raw.day, DEFAULT_DAY);
    hydrated.hour = Math.round(sanitizeNumber(raw.hour, 8, 23, 13) * 2) / 2;
    hydrated.traffic = sanitizeChoice(raw.traffic, ALLOWED_TRAFFIC, "Akıcı");
    hydrated.globalCarrier = sanitizeChoice(raw.globalCarrier, ALLOWED_CARRIERS, "Köfteci Yusuf Aracı");
    hydrated.showStoreRanking = Boolean(raw.showStoreRanking);

    return hydrated;
  }

  const state = loadPersistedState(STATE_STORAGE_KEY, validatePersistedPayload) || createDefaultState();
  let isFirstRender = true;
  let forecastModalOpen = false;
  let pendingAuthBranchId = null;

  function persistAppState() {
    const inventories = {};
    state.branches.forEach(function (b) {
      inventories[b.id] = Object.assign({}, b.inventory);
    });
    savePersistedState(STATE_STORAGE_KEY, {
      inventories: inventories,
      orders: state.orders,
      activeBranchId: state.activeBranchId,
      authorizedBranchIds: state.authorizedBranchIds,
      activeCategory: state.activeCategory,
      activeView: state.activeView,
      day: state.day,
      hour: state.hour,
      traffic: state.traffic,
      globalCarrier: state.globalCarrier,
      maxStoreLimitOverride: state.maxStoreLimitOverride,
      showStoreRanking: state.showStoreRanking,
      nextOrderSeq: state.nextOrderSeq
    });
  }

  // DOM References
  const branchSelectEl = document.getElementById("branchSelect");
  const topBranchRankEl = document.getElementById("topBranchRank");
  const tabStoreBtn = document.getElementById("tabStoreBtn");
  const tabLogisticsBtn = document.getElementById("tabLogisticsBtn");
  const forecastPopupBtn = document.getElementById("forecastPopupBtn");
  const forecastBtnBadgeEl = document.getElementById("forecastBtnBadge");
  const forecastModalEl = document.getElementById("forecastModal");
  const branchAuthModalEl = document.getElementById("branchAuthModal");
  const branchAuthFormEl = document.getElementById("branchAuthForm");
  const branchAuthTargetNameEl = document.getElementById("branchAuthTargetName");
  const branchAuthCodeInputEl = document.getElementById("branchAuthCodeInput");
  const branchAuthErrorEl = document.getElementById("branchAuthError");
  const branchAuthCloseBtn = document.getElementById("branchAuthCloseBtn");
  const branchAuthCancelBtn = document.getElementById("branchAuthCancelBtn");
  const branchAuthSubmitBtn = document.getElementById("branchAuthSubmitBtn");
  const resetStateBtn = document.getElementById("resetStateBtn");
  const storeViewEl = document.getElementById("storeView");
  const logisticsViewEl = document.getElementById("logisticsView");
  const toastContainerEl = document.getElementById("toastContainer");

  function getBranchById(id) {
    return state.branches.find(function (b) { return b.id === id; }) || state.branches[0];
  }

  function getProductById(id) {
    return state.products.find(function (p) { return p.id === id; }) || state.products[0];
  }

  function showToast(title, message, variant, options) {
    if (notif && typeof notif.showToast === "function") {
      return notif.showToast(title, message, variant, options);
    }
    if (!toastContainerEl) return null;
    const toast = document.createElement("div");
    toast.className = "toast" + (variant ? " toast-" + variant : "");
    toast.innerHTML =
      "<div>" +
        '<div class="toast-title">' + escapeHtml(title) + "</div>" +
        (message ? '<div class="toast-msg">' + escapeHtml(message) + "</div>" : "") +
      "</div>" +
      '<button type="button" class="btn btn-sm" aria-label="Kapat">✕</button>';

    const closeBtn = toast.querySelector("button");
    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        toast.remove();
      });
    }

    toastContainerEl.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.remove();
    }, 3600);
    return toast;
  }

  function computeCurrentRoute() {
    if (typeof buildLiveRoute !== "function") return null;
    return buildLiveRoute(
      state.orders,
      state.branches,
      state.products,
      state.hour,
      state.traffic,
      state.globalCarrier,
      state.maxStoreLimitOverride,
      state.day
    );
  }

  function computeBranchForecast(branch) {
    if (!branch) return null;
    if (typeof buildDailyForecastCurve === "function") {
      return buildDailyForecastCurve(
        branch,
        state.products,
        state.day,
        state.traffic,
        state.hour,
        state.globalCarrier
      );
    }
    return {
      branchId: branch.id,
      branchName: branch.name,
      dayKey: state.day,
      dayNote: "",
      dayMultiplier: 1,
      trafficLabel: state.traffic,
      selectedHour: state.hour,
      peakHour: 13,
      peakClock: "13:00",
      peakPeriodLabel: getPeakPeriodLabel(13),
      peakUnits: 0,
      currentHourSales: 0,
      totalDailySales: 0,
      slots: [],
      riskProducts: [],
      atRiskCount: 0
    };
  }

  function isBranchAuthorized(branchId) {
    return state.authorizedBranchIds.indexOf(branchId) !== -1;
  }

  function notifyRouteUpdate(info, fallbackTitle, fallbackMsg) {
    const route = computeCurrentRoute();
    if (notif && typeof notif.notifyRouteMovement === "function" && route) {
      return notif.notifyRouteMovement(Object.assign({
        totalStops: route.totalStops,
        totalRouteMin: route.totalRouteMin,
        nextStop: route.stops[0] || null,
        notifyToast: true
      }, info));
    }
    showToast(fallbackTitle, fallbackMsg);
    return null;
  }

  function recordAlert(payload) {
    if (notif && typeof notif.pushAlert === "function") {
      return notif.pushAlert(payload);
    }
    if (payload && payload.notifyToast) {
      showToast(payload.title || "Bildirim", payload.message || "", payload.tone || "orange");
    }
    return null;
  }

  function pillHtml(tone, text) {
    const map = {
      orange: "pill-orange",
      red: "pill-red",
      amber: "pill-amber",
      green: "pill-green",
      gray: "pill-gray"
    };
    const cls = map[tone] || "pill-gray";
    return '<span class="pill ' + cls + '">' + escapeHtml(text) + "</span>";
  }

  function renderTopBar(ranking, forecast) {
    const branch = getBranchById(state.activeBranchId);
    if (!branch) return;
    const rankInfo = ranking.byId[branch.id] || { rank: 1, total: state.branches.length, googleRating: branch.googleRating || 4.4 };

    if (branchSelectEl) {
      branchSelectEl.innerHTML = ranking.rankedList
        .map(function (r) {
          const unlocked = isBranchAuthorized(r.branchId);
          return (
            '<option value="' + escapeHtml(r.branchId) + '"' + (r.branchId === branch.id ? " selected" : "") + ">" +
              "#" + r.rank + " · " + escapeHtml(r.branchName) + " (★ " + formatNumber(r.googleRating, 1) + ")" + (unlocked ? "" : " 🔒") +
            "</option>"
          );
        })
        .join("");
      branchSelectEl.value = branch.id;
    }

    if (topBranchRankEl) {
      topBranchRankEl.innerHTML =
        '<i class="star-icon">★</i> ' + formatNumber(rankInfo.googleRating, 1) +
        " · Sıra #" + rankInfo.rank + "/" + rankInfo.total;
    }

    if (forecastPopupBtn) {
      const hasRisk = Boolean(forecast && forecast.atRiskCount > 0);
      forecastPopupBtn.classList.toggle("active", forecastModalOpen);
      forecastPopupBtn.classList.toggle("has-risk", hasRisk);
      forecastPopupBtn.setAttribute("aria-expanded", forecastModalOpen ? "true" : "false");
      if (forecastBtnBadgeEl && forecast) {
        forecastBtnBadgeEl.classList.remove("hidden");
        forecastBtnBadgeEl.classList.toggle("is-risk", hasRisk);
        forecastBtnBadgeEl.textContent = hasRisk ? forecast.atRiskCount + " risk" : "Pik " + forecast.peakClock;
      }
    }

    const isStore = state.activeView === "store";
    if (tabStoreBtn) {
      tabStoreBtn.classList.toggle("active", isStore);
      tabStoreBtn.setAttribute("aria-selected", isStore ? "true" : "false");
    }
    if (tabLogisticsBtn) {
      tabLogisticsBtn.classList.toggle("active", !isStore);
      tabLogisticsBtn.setAttribute("aria-selected", !isStore ? "true" : "false");
    }

    if (storeViewEl) storeViewEl.classList.toggle("hidden", !isStore);
    if (logisticsViewEl) logisticsViewEl.classList.toggle("hidden", isStore);

    if (typeof document !== "undefined") {
      document.title = isStore
        ? branch.name + " Şubesi | Köfteci Yusuf Ankara Stok & Lojistik Takibi"
        : "Canlı Lojistik Rotası · " + branch.name + " | Köfteci Yusuf Ankara Stok & Lojistik Takibi";
    }
  }

  function renderRankingCardHtml(ranking, activeBranchId) {
    const rows = ranking.rankedList
      .map(function (r) {
        const isCurrent = r.branchId === activeBranchId;
        const unlocked = isBranchAuthorized(r.branchId);
        let statusPill = pillHtml("green", "Normal");
        if (r.dwellBreach) {
          statusPill = pillHtml("red", "Yükleme Süresi Aşımı (+" + r.dwellExcess + " dk)");
        } else if (r.criticalCount > 0) {
          statusPill = pillHtml("amber", r.criticalCount + " acil ürün");
        }

        const lockTagHtml = unlocked
          ? '<span class="branch-lock-tag is-unlocked">Yetkili</span>'
          : '<span class="branch-lock-tag is-locked">Kod Gerekli</span>';

        const actionBtnLabel = isCurrent ? "Aktif Şube" : (unlocked ? "Şubeye Geç" : "Kodla Geç");

        return (
          '<tr class="clickable-row' + (isCurrent ? " row-selected" : "") + '" data-action="select-branch" data-branch-id="' + escapeHtml(r.branchId) + '">' +
            '<td class="tabular" style="font-weight:800;color:var(--orange-bright);">#' + r.rank + "</td>" +
            "<td>" +
              '<div class="item-name">' + escapeHtml(r.branchName) + (isCurrent ? " (Seçili)" : "") + "</div>" +
              '<div class="item-sub">' + escapeHtml(r.location) + "</div>" +
            "</td>" +
            '<td class="tabular"><i class="star-icon">★</i> <strong>' + formatNumber(r.googleRating, 1) + "</strong></td>" +
            '<td class="tabular">' + r.opsScore + " / 100</td>" +
            '<td class="tabular" style="font-weight:800;">' + r.combinedScore + "</td>" +
            "<td>" + statusPill + "</td>" +
            '<td><div class="btn-group">' + lockTagHtml + '<button type="button" class="btn btn-sm" data-action="select-branch" data-branch-id="' + escapeHtml(r.branchId) + '"' + (isCurrent ? " disabled" : "") + ">" + actionBtnLabel + "</button></div></td>" +
          "</tr>"
        );
      })
      .join("");

    return (
      '<div class="card">' +
        '<div class="card-header">' +
          "<div>" +
            '<h2 class="card-title">Ankara Şube Sıralaması (' + ranking.rankedList.length + " Şube)</h2>" +
            '<p class="card-subtitle">Google yıldız puanı (★) ve stok/teslimat başarısı tüm şubelerce izlenebilir · Şube geçişi doğrulama koduyla korunur</p>' +
          "</div>" +
        "</div>" +
        '<div class="table-wrap">' +
          '<table class="ops-table">' +
            "<thead>" +
              "<tr>" +
                "<th>Sıra</th>" +
                "<th>Şube</th>" +
                "<th>Google Puanı</th>" +
                "<th>Hizmet Puanı</th>" +
                "<th>Genel Skor</th>" +
                "<th>Durum</th>" +
                "<th>Yetki &amp; Geçiş</th>" +
              "</tr>" +
            "</thead>" +
            "<tbody>" + rows + "</tbody>" +
          "</table>" +
        "</div>" +
      "</div>"
    );
  }

  function getFocusMetric(allMetrics) {
    if (!Array.isArray(allMetrics) || allMetrics.length === 0) return null;
    const toneWeight = { red: 0, amber: 1, green: 2 };
    const sorted = allMetrics.slice().sort(function (a, b) {
      const wa = toneWeight[a.urgencyTone] != null ? toneWeight[a.urgencyTone] : 2;
      const wb = toneWeight[b.urgencyTone] != null ? toneWeight[b.urgencyTone] : 2;
      if (wa !== wb) return wa - wb;
      if (a.marginMin !== b.marginMin) return a.marginMin - b.marginMin;
      return b.recommendedOrderQty - a.recommendedOrderQty;
    });
    return sorted[0];
  }

  function buildStaffSpotlightInner(branch, focusMetric) {
    if (!focusMetric) return "";
    const isRed = focusMetric.urgencyTone === "red";
    const isAmber = focusMetric.urgencyTone === "amber";
    const isUrgent = isRed || isAmber;
    const badgeHtml = isRed
      ? pillHtml("red", "Acil Odak")
      : isAmber
      ? pillHtml("amber", "Yakın Takip")
      : pillHtml("green", "Stok Dengeli");

    const titleText = isRed
      ? focusMetric.productName + " kritik seviyede"
      : isAmber
      ? focusMetric.productName + " azalıyor"
      : branch.name + " stokları dengede";

    let msgText;
    if (focusMetric.currentStock <= 0) {
      msgText =
        "Mevcut stok tükendi. Sağdaki listeden +" +
        formatNumber(focusMetric.orderButtonQty, 0) +
        " " +
        focusMetric.unit +
        " acil sipariş oluşturun.";
    } else if (isRed) {
      msgText =
        "Mevcut " +
        formatNumber(focusMetric.currentStock, 0) +
        " " +
        focusMetric.unit +
        " (~" +
        Math.max(1, Math.round(focusMetric.minutesLeft)) +
        " dk kaldı). Teslimat ~" +
        focusMetric.totalDeliveryMin +
        " dk sürüyor.";
    } else if (isAmber) {
      msgText =
        "Mevcut " +
        formatNumber(focusMetric.currentStock, 0) +
        " " +
        focusMetric.unit +
        " (~" +
        Math.round(focusMetric.minutesLeft) +
        " dk kaldı). Önerilen takviye sağda hazır.";
    } else {
      msgText =
        "Öncelikli ürün: " +
        focusMetric.productName +
        " (" +
        formatNumber(focusMetric.currentStock, 0) +
        " " +
        focusMetric.unit +
        "). İhtiyaç halinde sağdan hızlı sipariş verebilirsiniz.";
    }

    const focusText =
      "Sağdaki ürün: " +
      focusMetric.productName +
      " (+" +
      formatNumber(focusMetric.orderButtonQty, 0) +
      " " +
      focusMetric.unit +
      ")";

    return (
      '<div class="staff-spotlight-media">' +
        '<div class="staff-spotlight-badge">' + badgeHtml + "</div>" +
        '<img class="staff-spotlight-img" src="' + escapeHtml(STAFF_IMAGE_SRC) + '" alt="Köfteci Yusuf Şube Operasyon Personeli" />' +
      "</div>" +
      '<div class="staff-spotlight-body">' +
        '<div class="staff-spotlight-kicker">Şube Öncelik Rehberi</div>' +
        '<h2 class="staff-spotlight-title">' + escapeHtml(titleText) + "</h2>" +
        '<p class="staff-spotlight-msg">' + escapeHtml(msgText) + "</p>" +
        '<div class="staff-focus-pointer">' +
          '<span class="staff-focus-text">' + escapeHtml(focusText) + "</span>" +
          '<span class="staff-focus-arrow" aria-hidden="true">→</span>' +
        "</div>" +
        '<button type="button" class="btn btn-orange staff-spotlight-cta' + (isUrgent ? " btn-order-pulse" : "") + '" data-action="place-order" data-product-id="' + escapeHtml(focusMetric.productId) + '">' +
          "Hemen Sipariş Ver (+" + formatNumber(focusMetric.orderButtonQty, 0) + ")" +
        "</button>" +
      "</div>"
    );
  }

  function renderStoreView(ranking) {
    const branch = getBranchById(state.activeBranchId);
    if (!branch) return;

    const rankInfo = ranking.byId[branch.id] || { rank: 1, total: state.branches.length, googleRating: branch.googleRating || 4.4, combinedScore: 80 };
    const trafficProfile = getTrafficProfile(state.traffic);
    const peakLabel = getPeakPeriodLabel(state.hour);

    const allMetrics = state.products.map(function (p) {
      return calculateProductMetrics(branch, p, state.hour, state.traffic, state.globalCarrier, state.day);
    });
    const forecast = computeBranchForecast(branch);
    const focusMetric = getFocusMetric(allMetrics);
    const hasUrgentFocus = Boolean(focusMetric && (focusMetric.urgencyTone === "red" || focusMetric.urgencyTone === "amber"));

    const visibleMetrics =
      state.activeCategory === "Tümü"
        ? allMetrics
        : allMetrics.filter(function (m) { return m.category === state.activeCategory; });

    const categoryTabsHtml = CATEGORIES.concat(["Tümü"])
      .map(function (cat) {
        const count =
          cat === "Tümü"
            ? allMetrics.length
            : allMetrics.filter(function (m) { return m.category === cat; }).length;
        const isActive = state.activeCategory === cat;
        return (
          '<button type="button" class="category-tab' + (isActive ? " active" : "") + '" data-action="select-category" data-category="' + escapeHtml(cat) + '">' +
            "<span>" + escapeHtml(cat) + "</span>" +
            '<span class="cat-count">(' + count + ")</span>" +
          "</button>"
        );
      })
      .join("");

    const productRowsHtml = visibleMetrics
      .map(function (m) {
        const etaTone = m.urgencyTone === "red" ? "eta-red" : m.urgencyTone === "amber" ? "eta-amber" : "eta-green";
        const adviceText =
          m.recommendedOrderQty > 0
            ? "Önerilen sipariş: +" + formatNumber(m.recommendedOrderQty, 0) + " " + m.unit
            : "Stok yeterli (Takip et)";
        const adviceClass = m.recommendedOrderQty > 0 ? "advice-main" : "advice-main ok";
        const isFocusRow = Boolean(focusMetric && m.productId === focusMetric.productId && hasUrgentFocus);
        const shouldPulseOrder = m.urgencyTone === "red" || isFocusRow;

        const pendingOrdersForProduct = state.orders.filter(function (o) {
          return o.branchId === branch.id && o.productId === m.productId && o.status !== "Teslim Edildi";
        }).length;

        return (
          '<tr data-product-row="' + escapeHtml(m.productId) + '"' + (isFocusRow ? ' class="row-urgent-focus"' : "") + ">" +
            "<td>" +
              '<div class="item-name">' + escapeHtml(m.productName) + "</div>" +
              '<div class="item-sub' + (m.dwellBreach ? " warn" : "") + '">' + escapeHtml(m.timeLimitNote) + "</div>" +
            "</td>" +
            "<td>" +
              '<div class="stock-wrap">' +
                '<input type="number" min="0" step="1" class="stock-input" value="' + Math.round(m.currentStock) + '" data-action="stock-input" data-product-id="' + escapeHtml(m.productId) + '" aria-label="' + escapeHtml(m.productName) + ' mevcut adet" />' +
                '<span class="stock-unit">' + escapeHtml(m.unit) + "</span>" +
              "</div>" +
              '<div class="item-sub">Saatlik tüketim: ~' + formatNumber(m.hourlyNeed, 0) + " " + escapeHtml(m.unit) + "</div>" +
            "</td>" +
            "<td>" +
              '<div class="eta-text ' + etaTone + '" data-cell-eta="' + escapeHtml(m.productId) + '">' + escapeHtml(m.etaLabel) + "</div>" +
              '<div class="item-sub" data-cell-status="' + escapeHtml(m.productId) + '">' + pillHtml(m.urgencyTone, m.statusText) + "</div>" +
            "</td>" +
            "<td>" +
              '<div class="' + adviceClass + '" data-cell-advice="' + escapeHtml(m.productId) + '">' + escapeHtml(adviceText) + "</div>" +
              '<div class="item-sub">' +
                (pendingOrdersForProduct > 0 ? pendingOrdersForProduct + " aktif sipariş lojistikte" : "Teslimat süresi: ~" + m.totalDeliveryMin + " dk") +
              "</div>" +
            "</td>" +
            "<td>" +
              '<div class="btn-group">' +
                '<button type="button" class="btn btn-qty" data-action="adjust-stock" data-delta="-5" data-product-id="' + escapeHtml(m.productId) + '">-5</button>' +
                '<button type="button" class="btn btn-qty" data-action="adjust-stock" data-delta="10" data-product-id="' + escapeHtml(m.productId) + '">+10</button>' +
                '<button type="button" class="btn btn-orange' + (shouldPulseOrder ? " btn-order-pulse" : "") + '" data-action="place-order" data-product-id="' + escapeHtml(m.productId) + '">Sipariş Ver (+' + m.orderButtonQty + ")</button>" +
              "</div>" +
            "</td>" +
          "</tr>"
        );
      })
      .join("");

    const branchOrders = state.orders.filter(function (o) {
      return o.branchId === branch.id;
    });

    const branchOrdersHtml =
      branchOrders.length === 0
        ? '<div class="empty-state">Bu şubeden verilmiş aktif sipariş bulunmuyor. İhtiyaç duyduğunuz üründe "Sipariş Ver" butonuna basabilirsiniz.</div>'
        : '<div class="table-wrap"><table class="ops-table"><thead><tr><th>Ürün</th><th>Miktar</th><th>Taşıyıcı</th><th>Yükleme &amp; Yol Bilgisi</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>' +
            branchOrders
              .map(function (ord) {
                const prod = getProductById(ord.productId);
                const m = calculateProductMetrics(branch, prod, state.hour, state.traffic, ord.carrier, state.day);
                const isDelivered = ord.status === "Teslim Edildi";
                const statusPill = isDelivered ? pillHtml("green", ord.status) : pillHtml("orange", ord.status);

                return (
                  "<tr>" +
                    '<td><div class="item-name">' + escapeHtml(prod.name) + "</div></td>" +
                    '<td class="tabular" style="font-weight:700;">+' + formatNumber(ord.quantity, 0) + " " + escapeHtml(prod.unit) + "</td>" +
                    '<td><span class="pill pill-gray">' + escapeHtml(ord.carrier) + "</span></td>" +
                    '<td class="item-sub">' + escapeHtml(m.timeLimitNote) + "</td>" +
                    "<td>" + statusPill + "</td>" +
                    "<td>" +
                      (!isDelivered
                        ? '<button type="button" class="btn btn-danger btn-sm" data-action="cancel-order" data-order-id="' + escapeHtml(ord.id) + '">İptal</button>'
                        : '<span class="item-sub">Tamamlandı</span>') +
                    "</td>" +
                  "</tr>"
                );
              })
              .join("") +
          "</tbody></table></div>";

    const rankingSectionHtml = state.showStoreRanking
      ? renderRankingCardHtml(ranking, branch.id)
      : "";

    const spotlightCardHtml = focusMetric
      ? '<aside id="staffSpotlightCard" class="staff-spotlight-card' + (hasUrgentFocus ? " is-urgent" : "") + '" aria-label="Şube Öncelik Rehberi">' +
          buildStaffSpotlightInner(branch, focusMetric) +
        "</aside>"
      : "";

    storeViewEl.innerHTML =
      '<div class="branch-banner">' +
        "<div>" +
          '<h1 class="branch-title">' + escapeHtml(branch.name) + " Şubesi</h1>" +
          '<div class="branch-meta" id="storeBannerMeta">' +
            escapeHtml(branch.location) +
            ' · <i class="star-icon">★</i> ' + formatNumber(rankInfo.googleRating, 1) +
            " · Sıra #" + rankInfo.rank + "/" + rankInfo.total +
            " · Maks. " + branch.maxStoreMinutes + " dk yükleme süresi" +
          "</div>" +
        "</div>" +
        '<div class="btn-group">' +
          '<button type="button" id="toggleStoreRankingBtn" class="btn">' +
            (state.showStoreRanking ? "Sıralamayı Gizle" : "Ankara Şube Sıralaması (" + ranking.rankedList.length + ")") +
          "</button>" +
          '<button type="button" id="goToLogisticsBtn" class="btn btn-orange">Lojistik &amp; Canlı Rotaya Git →</button>' +
        "</div>" +
      "</div>" +

      '<div class="summary-grid">' +
        '<div class="summary-card">' +
          '<div class="summary-label">Ön Görülen Satış</div>' +
          '<div class="summary-value" id="summarySalesVal">' + formatNumber(forecast.totalDailySales, 0) + " birim</div>" +
          '<div class="summary-sub">' + escapeHtml(state.day) + " · Pik " + escapeHtml(forecast.peakClock) + " (~" + formatNumber(forecast.peakUnits, 0) + "/saat)</div>" +
        "</div>" +
        '<div class="summary-card">' +
          '<div class="summary-label">Ön Görülen Trafik</div>' +
          '<div class="summary-value">' + escapeHtml(trafficProfile.label) + "</div>" +
          '<div class="summary-sub">' + escapeHtml(trafficProfile.description) + " · Saat " + escapeHtml(formatHour(state.hour)) + "</div>" +
        "</div>" +
        '<div class="summary-card">' +
          '<div class="summary-label">Müşteri Yok Deme Riski</div>' +
          '<div class="summary-value" id="summaryCriticalVal">' + (forecast.atRiskCount > 0 ? forecast.atRiskCount + " ürün riskli" : "Risk yok") + "</div>" +
          '<div class="summary-sub" id="summaryCriticalSub">' +
            (forecast.atRiskCount > 0
              ? "İlk tükenme: " + escapeHtml(forecast.riskProducts[0].productName) + " (" + escapeHtml(forecast.riskProducts[0].stockoutClock) + ")"
              : "Pik saatlerde tüm ürünler yeterli") +
          "</div>" +
        "</div>" +
        '<div class="summary-card">' +
          '<div class="summary-label">Şube Sıralaması</div>' +
          '<div class="summary-value" id="summaryRankVal">#' + rankInfo.rank + " / " + rankInfo.total + "</div>" +
          '<div class="summary-sub"><i class="star-icon">★</i> ' + formatNumber(rankInfo.googleRating, 1) + " · Hizmet Puanı: " + rankInfo.combinedScore + "</div>" +
        "</div>" +
      "</div>" +

      rankingSectionHtml +

      '<div class="store-workspace-grid">' +
        spotlightCardHtml +
        '<div class="store-main-column">' +
          '<div class="category-bar" role="tablist" aria-label="Ürün Kategorileri">' +
            categoryTabsHtml +
          "</div>" +

          '<div class="card">' +
            '<div class="card-header">' +
              "<div>" +
                '<h2 class="card-title">' + escapeHtml(state.activeCategory) + " — Elle Sayım &amp; Ürün Talep Tavsiyesi</h2>" +
                '<p class="card-subtitle">Kutucuğa elinizdeki adedi yazın veya -5 / +10 ile güncelleyin; sistem sipariş tavsiyesini anında hesaplar</p>' +
              "</div>" +
            "</div>" +
            '<div class="table-wrap">' +
              '<table class="ops-table">' +
                "<thead>" +
                  "<tr>" +
                    "<th>Ürün &amp; Yükleme Limiti</th>" +
                    "<th>Mevcut Sayım</th>" +
                    "<th>Tahmini Bitiş &amp; Durum</th>" +
                    "<th>Ürün Talep Tavsiyesi</th>" +
                    "<th>Sipariş İşlemi</th>" +
                  "</tr>" +
                "</thead>" +
                "<tbody>" + productRowsHtml + "</tbody>" +
              "</table>" +
            "</div>" +
          "</div>" +

          '<div class="card">' +
            '<div class="card-header">' +
              "<div>" +
                '<h2 class="card-title">Bu Şubeden Verilen Siparişler</h2>' +
                '<p class="card-subtitle">Verilen siparişler doğrudan Lojistik ekranındaki canlı rotaya eklenir</p>' +
              "</div>" +
              pillHtml("orange", branchOrders.length + " kayıt") +
            "</div>" +
            branchOrdersHtml +
          "</div>" +
        "</div>" +
      "</div>";

    document.getElementById("toggleStoreRankingBtn").addEventListener("click", function () {
      state.showStoreRanking = !state.showStoreRanking;
      render();
    });

    document.getElementById("goToLogisticsBtn").addEventListener("click", function () {
      state.activeView = "logistics";
      render();
    });
  }

  function updateLiveProductInput(productId, rawValue) {
    if (!isSafeId(productId)) return;
    const branch = getBranchById(state.activeBranchId);
    const product = state.products.find(function (p) { return p.id === productId; });
    if (!branch || !product) return;

    const cleanStock = sanitizeInt(rawValue, 0, 99999, 0);
    branch.inventory[productId] = cleanStock;
    persistAppState();

    const m = calculateProductMetrics(branch, product, state.hour, state.traffic, state.globalCarrier, state.day);

    const etaEl = document.querySelector('[data-cell-eta="' + productId + '"]');
    const statusEl = document.querySelector('[data-cell-status="' + productId + '"]');
    const adviceEl = document.querySelector('[data-cell-advice="' + productId + '"]');
    const orderBtn = document.querySelector('[data-action="place-order"][data-product-id="' + productId + '"]');

    if (etaEl) {
      etaEl.textContent = m.etaLabel;
      etaEl.className = "eta-text " + (m.urgencyTone === "red" ? "eta-red" : m.urgencyTone === "amber" ? "eta-amber" : "eta-green");
    }
    if (statusEl) {
      statusEl.innerHTML = pillHtml(m.urgencyTone, m.statusText);
    }
    if (adviceEl) {
      const adviceText =
        m.recommendedOrderQty > 0
          ? "Önerilen sipariş: +" + formatNumber(m.recommendedOrderQty, 0) + " " + m.unit
          : "Stok yeterli (Takip et)";
      adviceEl.textContent = adviceText;
      adviceEl.className = m.recommendedOrderQty > 0 ? "advice-main" : "advice-main ok";
    }
    if (orderBtn) {
      orderBtn.textContent = "Sipariş Ver (+" + m.orderButtonQty + ")";
    }

    const allMetrics = state.products.map(function (p) {
      return calculateProductMetrics(branch, p, state.hour, state.traffic, state.globalCarrier, state.day);
    });
    const forecast = computeBranchForecast(branch);
    const critEl = document.getElementById("summaryCriticalVal");
    const critSubEl = document.getElementById("summaryCriticalSub");
    if (critEl && forecast) {
      critEl.textContent = forecast.atRiskCount > 0 ? forecast.atRiskCount + " ürün riskli" : "Risk yok";
    }
    if (critSubEl && forecast) {
      critSubEl.textContent =
        forecast.atRiskCount > 0
          ? "İlk tükenme: " + forecast.riskProducts[0].productName + " (" + forecast.riskProducts[0].stockoutClock + ")"
          : "Pik saatlerde tüm ürünler yeterli";
    }
    if (forecastPopupBtn && forecastBtnBadgeEl && forecast) {
      const hasRisk = forecast.atRiskCount > 0;
      forecastPopupBtn.classList.toggle("has-risk", hasRisk);
      forecastBtnBadgeEl.classList.remove("hidden");
      forecastBtnBadgeEl.classList.toggle("is-risk", hasRisk);
      forecastBtnBadgeEl.textContent = hasRisk ? forecast.atRiskCount + " risk" : "Pik " + forecast.peakClock;
    }

    const focusMetric = getFocusMetric(allMetrics);
    const hasUrgentFocus = Boolean(focusMetric && (focusMetric.urgencyTone === "red" || focusMetric.urgencyTone === "amber"));
    const spotlightEl = document.getElementById("staffSpotlightCard");
    if (spotlightEl && focusMetric) {
      spotlightEl.className = "staff-spotlight-card" + (hasUrgentFocus ? " is-urgent" : "");
      spotlightEl.innerHTML = buildStaffSpotlightInner(branch, focusMetric);
    }

    document.querySelectorAll("[data-product-row]").forEach(function (rowEl) {
      const rProdId = rowEl.getAttribute("data-product-row");
      const metric = allMetrics.find(function (item) { return item.productId === rProdId; });
      const isFocus = Boolean(focusMetric && rProdId === focusMetric.productId && hasUrgentFocus);
      rowEl.classList.toggle("row-urgent-focus", isFocus);
      const rowBtn = rowEl.querySelector('[data-action="place-order"]');
      if (rowBtn && metric) {
        rowBtn.classList.toggle("btn-order-pulse", metric.urgencyTone === "red" || isFocus);
      }
    });

    const ranking = rankBranches(state.branches, state.products, state.hour, state.traffic, state.orders, state.day);
    const rankInfo = ranking.byId[branch.id];
    if (rankInfo) {
      const rankSummaryEl = document.getElementById("summaryRankVal");
      const metaEl = document.getElementById("storeBannerMeta");
      if (rankSummaryEl) rankSummaryEl.textContent = "#" + rankInfo.rank + " / " + rankInfo.total;
      if (metaEl) {
        metaEl.innerHTML =
          escapeHtml(branch.location) +
          ' · <i class="star-icon">★</i> ' + formatNumber(rankInfo.googleRating, 1) +
          " · Sıra #" + rankInfo.rank + "/" + rankInfo.total +
          " · Maks. " + branch.maxStoreMinutes + " dk yükleme süresi";
      }
      topBranchRankEl.innerHTML =
        '<i class="star-icon">★</i> ' + formatNumber(rankInfo.googleRating, 1) +
        " · Sıra #" + rankInfo.rank + "/" + rankInfo.total;
    }
  }

  function renderLogisticsView(ranking) {
    const trafficProfile = getTrafficProfile(state.traffic);
    const activeOrders = state.orders.filter(function (o) { return o.status !== "Teslim Edildi"; });
    const route = computeCurrentRoute() || { hubName: "", carrierKey: state.globalCarrier, totalStops: 0, totalRouteMin: 0, stops: [] };

    const activeBranch = getBranchById(state.activeBranchId);
    const effectiveMaxLimit = state.maxStoreLimitOverride != null
      ? state.maxStoreLimitOverride
      : (activeBranch ? activeBranch.maxStoreMinutes : 15);

    const urgentStopCount = route.stops.filter(function (s) { return s.hasUrgent; }).length;
    const dwellBreachCount = route.stops.filter(function (s) { return s.dwellBreach; }).length;
    const deliveredOrdersCount = state.orders.filter(function (o) { return o.status === "Teslim Edildi"; }).length;
    const totalOrdersCount = state.orders.length;
    const isRoutePaused = route.stops.length === 0;
    const nextStop = route.stops[0] || null;
    const routeProgressPct = isRoutePaused
      ? (totalOrdersCount > 0 ? 100 : 0)
      : deliveredOrdersCount > 0 && totalOrdersCount > 0
      ? Math.max(18, Math.min(88, Math.round((deliveredOrdersCount / totalOrdersCount) * 100)))
      : Math.max(18, Math.min(42, Math.round(100 / (route.stops.length + 1))));

    const routeLiveStageHtml =
      '<div class="route-live-stage">' +
        '<div class="route-stage-meta">' +
          '<div class="route-stage-title">' +
            (isRoutePaused ? "" : '<span class="stop-pulse-dot" aria-hidden="true"></span>') +
            "Canlı Sevkiyat Konvoyu · " + escapeHtml(route.carrierKey) +
          "</div>" +
          '<div class="route-stage-stat">' +
            (isRoutePaused
              ? "Bekleyen durak yok · Araç merkez depoda hazır"
              : "Sıradaki durak: " + escapeHtml(nextStop.branchName) + " (~" + nextStop.etaMinFromNow + " dk · " + escapeHtml(nextStop.etaClock) + ")") +
          "</div>" +
        "</div>" +
        '<div class="route-road-lane' + (isRoutePaused ? " is-paused" : "") + '">' +
          '<div class="route-road-progress" style="--route-progress: ' + routeProgressPct + '%;"></div>' +
          '<div class="route-road-dashes" aria-hidden="true"></div>' +
          '<div class="route-truck-runner' + (isRoutePaused ? " is-paused" : "") + '">' +
            '<img class="route-truck-img" src="' + escapeHtml(TRUCK_IMAGE_SRC) + '" alt="Köfteci Yusuf Soğuk Zincir Kamyoneti" />' +
            '<span class="route-truck-label">' +
              escapeHtml(isRoutePaused ? "Depoda Hazır" : "Yolda → " + nextStop.branchName + " (" + route.totalStops + " durak)") +
            "</span>" +
          "</div>" +
        "</div>" +
      "</div>";

    const routeTrackHtml =
      route.stops.length === 0
        ? '<div class="empty-state">Aktif bekleyen sevkiyat yok. Mağaza ekranından "Sipariş Ver" dediğinizde canlı rota otomatik oluşur.</div>'
        : '<div class="route-track">' +
            '<div class="route-hub-node">' +
              '<div class="route-hub-tag">ÇIKIŞ MERKEZİ</div>' +
              '<div class="item-name">' + escapeHtml(route.hubName) + "</div>" +
              '<div class="item-sub">Kalkış: ' + escapeHtml(formatHour(state.hour)) + " · " + escapeHtml(route.carrierKey) + "</div>" +
            "</div>" +
            route.stops
              .map(function (stop, idx) {
                const stopClass = stop.hasUrgent ? " urgent" : stop.dwellBreach ? " breach" : "";
                const timeCheckClass = stop.dwellBreach ? "stop-timecheck warn" : "stop-timecheck";
                const timeCheckText = stop.dwellBreach
                  ? "Maks. " + stop.maxStoreMinutes + " dk aşıldı (+" + stop.dwellExcess + " dk)"
                  : "Maks. " + stop.maxStoreMinutes + " dk limitine uygun (" + stop.storeHandlingMin + " dk)";

                return (
                  '<div class="route-connector' + (idx === 0 ? " is-active" : "") + '">' +
                    '<div class="route-connector-time">+' + stop.legRoadMin + " dk yol</div>" +
                    '<div class="route-connector-line"></div>' +
                  "</div>" +
                  '<div class="route-stop-node' + stopClass + '">' +
                    '<div class="route-stop-top">' +
                      '<span class="stop-number"><span class="stop-pulse-dot" aria-hidden="true"></span> DURAK ' + stop.stopNumber + "</span>" +
                      '<span class="stop-eta">Varış ~' + stop.etaMinFromNow + " dk (" + escapeHtml(stop.etaClock) + ")</span>" +
                    "</div>" +
                    '<div class="stop-branch">' + escapeHtml(stop.branchName) + "</div>" +
                    '<div class="stop-items">' + escapeHtml(stop.items.join(" • ")) + "</div>" +
                    '<div class="' + timeCheckClass + '">' + escapeHtml(timeCheckText) + "</div>" +
                    '<div class="item-sub">Araç: ' + escapeHtml(stop.carrier) + "</div>" +
                  "</div>"
                );
              })
              .join("") +
          "</div>";

    const orderRowsHtml =
      state.orders.length === 0
        ? '<tr><td colspan="6" class="empty-state">Henüz lojistik kuyruğunda sipariş bulunmuyor.</td></tr>'
        : state.orders
            .map(function (ord) {
              const branch = getBranchById(ord.branchId);
              const prod = getProductById(ord.productId);
              const branchCopy = Object.assign({}, branch);
              if (state.maxStoreLimitOverride != null) {
                branchCopy.maxStoreMinutes = state.maxStoreLimitOverride;
              }
              const m = calculateProductMetrics(branchCopy, prod, state.hour, state.traffic, ord.carrier, state.day);
              const isDelivered = ord.status === "Teslim Edildi";
              const statusPill = isDelivered
                ? pillHtml("green", ord.status)
                : m.urgencyTone === "red"
                ? pillHtml("red", "Acil • " + ord.status)
                : pillHtml("orange", ord.status);

              return (
                "<tr>" +
                  "<td>" +
                    '<div class="item-name">' + escapeHtml(branch.name) + "</div>" +
                    '<div class="item-sub"><i class="star-icon">★</i> ' + formatNumber(branch.googleRating, 1) + " · " + escapeHtml(branch.location) + "</div>" +
                  "</td>" +
                  "<td>" +
                    '<div class="item-name">' + escapeHtml(prod.name) + "</div>" +
                    '<div class="item-sub">Miktar: +' + formatNumber(ord.quantity, 0) + " " + escapeHtml(prod.unit) + " · Şube stok: " + formatNumber(m.currentStock, 0) + "</div>" +
                  "</td>" +
                  "<td>" +
                    '<div style="font-weight:700;">' + escapeHtml(ord.carrier) + "</div>" +
                    '<div class="item-sub' + (m.dwellBreach ? " warn" : "") + '">' + escapeHtml(m.timeLimitNote) + "</div>" +
                  "</td>" +
                  '<td class="tabular" style="font-weight:700;">~' + m.totalDeliveryMin + " dk</td>" +
                  "<td>" + statusPill + "</td>" +
                  "<td>" +
                    '<div class="btn-group">' +
                      '<button type="button" class="btn btn-green btn-sm" data-action="deliver-order" data-order-id="' + escapeHtml(ord.id) + '"' + (isDelivered ? " disabled" : "") + ">Teslim Edildi</button>" +
                      '<button type="button" class="btn btn-sm" data-action="toggle-order-carrier" data-order-id="' + escapeHtml(ord.id) + '"' + (isDelivered ? " disabled" : "") + ">Araç Değiştir</button>" +
                      '<button type="button" class="btn btn-danger btn-sm" data-action="cancel-order" data-order-id="' + escapeHtml(ord.id) + '"' + (isDelivered ? " disabled" : "") + ">İptal</button>" +
                    "</div>" +
                  "</td>" +
                "</tr>"
              );
            })
            .join("");

    const activeBranchForecast = computeBranchForecast(activeBranch || state.branches[0]);

    const dayOptionsHtml = ALLOWED_DAYS.map(function (d) {
      return '<option value="' + escapeHtml(d) + '"' + (d === state.day ? " selected" : "") + ">" + escapeHtml(d) + "</option>";
    }).join("");

    const hourOptionsHtml = [];
    for (let h = 9; h <= 22; h += 0.5) {
      const hVal = Math.round(h * 2) / 2;
      hourOptionsHtml.push(
        '<option value="' + hVal + '"' + (Math.abs(hVal - state.hour) < 0.01 ? " selected" : "") + ">" + escapeHtml(formatHour(hVal)) + "</option>"
      );
    }

    const trafficOptionsHtml = ALLOWED_TRAFFIC.map(function (t) {
      const prof = getTrafficProfile(t);
      return '<option value="' + escapeHtml(t) + '"' + (t === state.traffic ? " selected" : "") + ">" + escapeHtml(t) + " (+" + (prof.delayMin || 0) + " dk)</option>";
    }).join("");

    logisticsViewEl.innerHTML =
      '<div class="summary-grid">' +
        '<div class="summary-card">' +
          '<div class="summary-label">Ön Görülen Satış &amp; Trafik</div>' +
          '<div class="summary-value">' + escapeHtml(trafficProfile.label) + " · " + formatNumber(activeBranchForecast ? activeBranchForecast.totalDailySales : 0, 0) + "</div>" +
          '<div class="summary-sub">' + escapeHtml(state.day) + " · " + escapeHtml(trafficProfile.description) + "</div>" +
        "</div>" +
        '<div class="summary-card">' +
          '<div class="summary-label">Yoğunluk Saati &amp; Toplam Rota</div>' +
          '<div class="summary-value">' + escapeHtml(formatHour(state.hour)) + " · " + route.totalRouteMin + " dk</div>" +
          '<div class="summary-sub">' + escapeHtml(getPeakPeriodLabel(state.hour)) + (activeBranchForecast ? " · Pik " + escapeHtml(activeBranchForecast.peakClock) : "") + "</div>" +
        "</div>" +
        '<div class="summary-card">' +
          '<div class="summary-label">Aktif Durak / Acil Sipariş</div>' +
          '<div class="summary-value">' + route.totalStops + " durak · " + urgentStopCount + " acil</div>" +
          '<div class="summary-sub">' + activeOrders.length + " açık sipariş sırada</div>" +
        "</div>" +
        '<div class="summary-card">' +
          '<div class="summary-label">Mağaza Yükleme Süresi Limiti</div>' +
          '<div class="summary-value">Maks. ' + effectiveMaxLimit + " dk</div>" +
          '<div class="summary-sub">' + (dwellBreachCount > 0 ? dwellBreachCount + " durakta süre aşımı uyarısı" : "Tüm duraklar limit içinde") + "</div>" +
        "</div>" +
      "</div>" +

      '<div class="route-controls-bar">' +
        '<div class="control-group">' +
          '<span class="control-label">Varsayılan Taşıyıcı:</span>' +
          '<div class="carrier-toggle" role="group" aria-label="Taşıyıcı Seçimi">' +
            '<button type="button" class="carrier-btn' + (state.globalCarrier === "Köfteci Yusuf Aracı" ? " active" : "") + '" data-action="set-global-carrier" data-carrier="Köfteci Yusuf Aracı">Köfteci Yusuf Aracı</button>' +
            '<button type="button" class="carrier-btn' + (state.globalCarrier === "Dış Nakliye / Tedarikçi" ? " active" : "") + '" data-action="set-global-carrier" data-carrier="Dış Nakliye / Tedarikçi">Dış Nakliye / Tedarikçi</button>' +
          "</div>" +
        "</div>" +
        '<div class="logistics-scenario-controls">' +
          '<label for="logisticsDaySelect" class="control-label">Gün:</label>' +
          '<select id="logisticsDaySelect" class="control-select" aria-label="Lojistik Günü">' + dayOptionsHtml + "</select>" +
          '<label for="logisticsHourSelect" class="control-label">Saat:</label>' +
          '<select id="logisticsHourSelect" class="control-select" aria-label="Lojistik Saati">' + hourOptionsHtml.join("") + "</select>" +
          '<label for="logisticsTrafficSelect" class="control-label">Trafik:</label>' +
          '<select id="logisticsTrafficSelect" class="control-select" aria-label="Lojistik Trafiği">' + trafficOptionsHtml + "</select>" +
        "</div>" +
        '<div class="dwell-limit-box">' +
          '<label for="logisticsMaxDwellInput" class="control-label">Maks. Mağaza Yükleme Limiti (dk):</label>' +
          '<input id="logisticsMaxDwellInput" type="number" min="5" max="45" value="' + effectiveMaxLimit + '" class="dwell-input" />' +
          '<button type="button" id="applyAllOrdersCarrierBtn" class="btn btn-sm">Tüm Siparişlere Bu Aracı Ata</button>' +
        "</div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="card-header">' +
          "<div>" +
            '<h2 class="card-title">Sürekli Güncellenen Canlı Sevkiyat Rotası</h2>' +
            '<p class="card-subtitle">Yeni sipariş verildiğinde, stok değiştiğinde veya trafik/saat değiştiğinde durak sırası otomatik yenilenir</p>' +
          "</div>" +
          pillHtml("orange", route.totalStops + " Durak · " + route.totalRouteMin + " dk") +
        "</div>" +
        routeLiveStageHtml +
        routeTrackHtml +
      "</div>" +

      '<div class="card">' +
        '<div class="card-header">' +
          "<div>" +
            '<h2 class="card-title">Sipariş &amp; Araç Atama Listesi</h2>' +
            '<p class="card-subtitle">Teslim edildi dediğinizde miktar şube stokuna otomatik eklenir ve rota güncellenir</p>' +
          "</div>" +
        "</div>" +
        '<div class="table-wrap">' +
          '<table class="ops-table">' +
            "<thead>" +
              "<tr>" +
                "<th>Şube</th>" +
                "<th>Ürün &amp; Miktar</th>" +
                "<th>Taşıyıcı &amp; Süre Kısıtı</th>" +
                "<th>Tahmini Teslim</th>" +
                "<th>Durum</th>" +
                "<th>İşlem</th>" +
              "</tr>" +
            "</thead>" +
            "<tbody>" + orderRowsHtml + "</tbody>" +
          "</table>" +
        "</div>" +
      "</div>" +

      renderRankingCardHtml(ranking, state.activeBranchId);

    const maxDwellInput = document.getElementById("logisticsMaxDwellInput");
    if (maxDwellInput) {
      maxDwellInput.addEventListener("change", function (e) {
        const val = sanitizeInt(e.target.value, 5, 45, 15);
        e.target.value = String(val);
        state.maxStoreLimitOverride = val;
        state.branches.forEach(function (b) { b.maxStoreMinutes = val; });
        persistAppState();
        showToast("Yükleme Limiti Güncellendi", "Tüm şubeler için maks. yükleme süresi: " + val + " dk");
        render();
      });
    }

    const logisticsDaySelect = document.getElementById("logisticsDaySelect");
    if (logisticsDaySelect) {
      logisticsDaySelect.addEventListener("change", function (e) {
        setDay(e.target.value);
      });
    }

    const logisticsHourSelect = document.getElementById("logisticsHourSelect");
    if (logisticsHourSelect) {
      logisticsHourSelect.addEventListener("change", function (e) {
        setHour(e.target.value);
      });
    }

    const logisticsTrafficSelect = document.getElementById("logisticsTrafficSelect");
    if (logisticsTrafficSelect) {
      logisticsTrafficSelect.addEventListener("change", function (e) {
        setTraffic(e.target.value);
      });
    }

    const applyAllCarrierBtn = document.getElementById("applyAllOrdersCarrierBtn");
    if (applyAllCarrierBtn) {
      applyAllCarrierBtn.addEventListener("click", function () {
        state.orders.forEach(function (o) {
          if (o.status !== "Teslim Edildi") o.carrier = state.globalCarrier;
        });
        persistAppState();
        notifyRouteUpdate(
          { eventType: "carrier-changed", carrier: state.globalCarrier },
          "Rota Aracı Güncellendi",
          "Açık siparişlerin tamamı: " + state.globalCarrier
        );
        render();
      });
    }
  }

  function renderForecastModal(forecast) {
    if (!forecastModalEl) return;
    if (!forecastModalOpen || !forecast) {
      forecastModalEl.classList.add("hidden");
      forecastModalEl.innerHTML = "";
      return;
    }

    forecastModalEl.classList.remove("hidden");

    const dayTabsHtml = ALLOWED_DAYS.map(function (d) {
      const isActive = d === state.day;
      return (
        '<button type="button" class="forecast-day-btn' + (isActive ? " active" : "") + '" data-forecast-action="set-day" data-day="' + escapeHtml(d) + '">' +
          escapeHtml(d) +
        "</button>"
      );
    }).join("");

    const trafficOptionsHtml = ALLOWED_TRAFFIC.map(function (t) {
      const prof = getTrafficProfile(t);
      return (
        '<option value="' + escapeHtml(t) + '"' + (t === state.traffic ? " selected" : "") + ">" +
          escapeHtml(t) + " (+" + (prof.delayMin || 0) + " dk)" +
        "</option>"
      );
    }).join("");

    const barsHtml = forecast.slots
      .map(function (slot) {
        const hasRisk = slot.runningOutProducts && slot.runningOutProducts.length > 0;
        const colClass =
          "forecast-bar-col" +
          (slot.isPeak ? " is-peak" : "") +
          (slot.isSelected ? " is-selected" : "") +
          (hasRisk ? " has-risk" : "");
        const tagText = hasRisk ? "RİSK" : (slot.isPeak ? "PİK" : "");
        const titleHint =
          slot.hourLabel + " · ~" + slot.demandUnits + " birim/saat" +
          (hasRisk ? " · Tükenme riski: " + slot.runningOutProducts.map(function (r) { return r.productName; }).join(", ") : "");

        return (
          '<button type="button" class="' + colClass + '" data-forecast-action="set-hour" data-hour="' + slot.hour + '" title="' + escapeHtml(titleHint) + '">' +
            '<span class="forecast-bar-val">' + slot.demandUnits + "</span>" +
            '<span class="forecast-bar-track"><span class="forecast-bar-fill" style="--bar-h: ' + slot.intensityPct + '%;"></span></span>' +
            '<span class="forecast-bar-hour">' + escapeHtml(slot.hourLabel) + "</span>" +
            '<span class="forecast-bar-tag">' + escapeHtml(tagText) + "</span>" +
          "</button>"
        );
      })
      .join("");

    const riskListHtml =
      forecast.riskProducts.length === 0
        ? '<div class="empty-state">Seçili gün ve trafikte 22:00\'a kadar tükenmesi beklenen ürün yok. Tüm stoklar pik saatleri karşılıyor.</div>'
        : '<div class="forecast-risk-list">' +
            forecast.riskProducts
              .map(function (rp) {
                const subNote =
                  "Mevcut anlık stok: " +
                  formatNumber(rp.currentStock, 0) +
                  " " +
                  rp.unit +
                  (rp.beforePeak
                    ? " · Pik saat (" + forecast.peakClock + ") öncesi veya sırasında tükenebilir"
                    : " · Akşam saatlerinde tükenme riski");

                return (
                  '<div class="forecast-risk-row">' +
                    '<div class="forecast-risk-info">' +
                      '<div class="btn-group">' +
                        '<strong class="item-name">' + escapeHtml(rp.productName) + "</strong>" +
                        pillHtml(rp.urgencyTone, "Tahmini tükenme: " + rp.stockoutClock) +
                      "</div>" +
                      '<div class="item-sub">' + escapeHtml(subNote) + "</div>" +
                    "</div>" +
                    '<div class="forecast-risk-actions">' +
                      '<button type="button" class="btn btn-orange btn-sm" data-forecast-action="pre-peak-order" data-product-id="' + escapeHtml(rp.productId) + '" data-qty="' + rp.recommendedPrePeakQty + '">' +
                        "Pik Öncesi Sipariş Ver (+" + formatNumber(rp.recommendedPrePeakQty, 0) + ")" +
                      "</button>" +
                    "</div>" +
                  "</div>"
                );
              })
              .join("") +
          "</div>";

    forecastModalEl.innerHTML =
      '<div class="forecast-modal-panel">' +
        '<div class="forecast-modal-header">' +
          "<div>" +
            '<h2 id="forecastModalTitle" class="forecast-modal-title">' + escapeHtml(forecast.branchName) + " — Tahmini Sipariş &amp; Lojistik Planı</h2>" +
            '<p class="forecast-modal-subtitle">Geçmiş ' + escapeHtml(state.day) + " yoğunluk verisiyle Sabah (09:00) → Akşam (22:00) pik saat ve tükenme riski analizi</p>" +
          "</div>" +
          '<button type="button" class="btn btn-sm" data-forecast-action="close" aria-label="Kapat">✕</button>' +
        "</div>" +

        '<div class="forecast-modal-body">' +
          '<div class="forecast-controls-row">' +
            '<div class="forecast-day-tabs" role="group" aria-label="Gün Seçimi">' + dayTabsHtml + "</div>" +
            '<div class="forecast-meta-controls">' +
              '<div class="time-box">' +
                '<span class="control-label">Saat</span>' +
                '<div class="time-stepper">' +
                  '<button type="button" class="btn-circle" data-forecast-action="dec-hour" title="30 dakika geri" aria-label="30 dakika geri">−</button>' +
                  '<span class="time-readout tabular">' + escapeHtml(formatHour(state.hour)) + "</span>" +
                  '<button type="button" class="btn-circle" data-forecast-action="inc-hour" title="30 dakika ileri" aria-label="30 dakika ileri">+</button>' +
                "</div>" +
                '<input type="range" id="modalHourSlider" class="time-slider" min="9" max="22" step="0.5" value="' + state.hour + '" aria-label="Tahmin Saati" />' +
                '<div class="preset-group">' +
                  '<button type="button" class="preset-btn' + (Math.abs(state.hour - 9) < 0.01 ? " active" : "") + '" data-forecast-action="set-hour" data-hour="9">Sabah 09:00</button>' +
                  '<button type="button" class="preset-btn' + (Math.abs(state.hour - 13) < 0.01 ? " active" : "") + '" data-forecast-action="set-hour" data-hour="13">Öğle 13:00</button>' +
                  '<button type="button" class="preset-btn' + (Math.abs(state.hour - 19.5) < 0.01 ? " active" : "") + '" data-forecast-action="set-hour" data-hour="19.5">Akşam 19:30</button>' +
                "</div>" +
              "</div>" +
              '<div class="control-group">' +
                '<label for="modalTrafficSelect" class="control-label">Trafik</label>' +
                '<select id="modalTrafficSelect" class="control-select" aria-label="Ön Görülen Trafik">' + trafficOptionsHtml + "</select>" +
              "</div>" +
            "</div>" +
          "</div>" +

          '<div class="forecast-kpi-grid">' +
            '<div class="forecast-kpi-card">' +
              '<div class="forecast-kpi-label">Tahmini Pik (Peek) Saati</div>' +
              '<div class="forecast-kpi-value">' + escapeHtml(forecast.peakClock) + "</div>" +
              '<div class="forecast-kpi-sub">' + escapeHtml(forecast.peakPeriodLabel) + " · ~" + formatNumber(forecast.peakUnits, 0) + " birim/saat</div>" +
            "</div>" +
            '<div class="forecast-kpi-card">' +
              '<div class="forecast-kpi-label">Günlük Ön Görülen Satış</div>' +
              '<div class="forecast-kpi-value">' + formatNumber(forecast.totalDailySales, 0) + " birim</div>" +
              '<div class="forecast-kpi-sub">' + escapeHtml(state.day) + " · " + escapeHtml(forecast.dayNote) + "</div>" +
            "</div>" +
            '<div class="forecast-kpi-card' + (forecast.atRiskCount > 0 ? " is-warn" : "") + '">' +
              '<div class="forecast-kpi-label">Müşteri Yok Deme Riski</div>' +
              '<div class="forecast-kpi-value">' + (forecast.atRiskCount > 0 ? forecast.atRiskCount + " ürün tükenebilir" : "Risk yok") + "</div>" +
              '<div class="forecast-kpi-sub">' + (forecast.atRiskCount > 0 ? "Müşteri geldiğinde ürün bitmemesi için pik öncesi sipariş verin" : "22:00'a kadar tüm ürünler stokta") + "</div>" +
            "</div>" +
          "</div>" +

          '<div class="forecast-chart-card">' +
            '<div class="forecast-chart-head">' +
              '<div class="item-name">Sabah (09:00) → Akşam (22:00) Saatlik Satış &amp; Stok Tahmin Çizelgesi</div>' +
              '<div class="forecast-chart-legend">' +
                '<span class="forecast-legend-item"><span class="forecast-legend-dot is-peak"></span>Pik Saat</span>' +
                '<span class="forecast-legend-item"><span class="forecast-legend-dot is-selected"></span>Seçili Saat</span>' +
                '<span class="forecast-legend-item"><span class="forecast-legend-dot is-risk"></span>Tükenme Riski</span>' +
              "</div>" +
            "</div>" +
            '<div class="forecast-bars-grid">' + barsHtml + "</div>" +
          "</div>" +

          '<div class="forecast-risk-card">' +
            '<div class="card-header">' +
              "<div>" +
                '<h3 class="card-title">Pik Öncesi Tükenme Riski Taşıyan Ürünler</h3>' +
                '<p class="card-subtitle">Anlık stok sayımına göre gün içinde sıfıra inebilecek ürünler için tek tıkla sipariş oluşturun</p>' +
              "</div>" +
              pillHtml(forecast.atRiskCount > 0 ? "red" : "green", forecast.atRiskCount + " ürün") +
            "</div>" +
            riskListHtml +
          "</div>" +
        "</div>" +

        '<div class="forecast-modal-footer">' +
          '<div class="item-sub tabular">Senaryo: ' + escapeHtml(state.day) + " · " + escapeHtml(formatHour(state.hour)) + " · " + escapeHtml(state.traffic) + " Trafik</div>" +
          '<div class="btn-group">' +
            '<button type="button" class="btn" data-forecast-action="go-logistics">Lojistik Rotasını Aç →</button>' +
            '<button type="button" class="btn btn-orange" data-forecast-action="close">Kapat</button>' +
          "</div>" +
        "</div>" +
      "</div>";

    const modalSlider = document.getElementById("modalHourSlider");
    if (modalSlider) {
      modalSlider.addEventListener("input", function (e) {
        setHour(e.target.value);
      });
    }
    const modalTraffic = document.getElementById("modalTrafficSelect");
    if (modalTraffic) {
      modalTraffic.addEventListener("change", function (e) {
        setTraffic(e.target.value);
      });
    }
  }

  function evaluateAlertsSafe(ranking, suppressToast, forecastObj) {
    if (!notif || typeof notif.evaluateOperationalAlerts !== "function") return;
    const branch = getBranchById(state.activeBranchId);
    if (!branch || typeof calculateProductMetrics !== "function") return;

    const allMetrics = state.products.map(function (p) {
      return calculateProductMetrics(branch, p, state.hour, state.traffic, state.globalCarrier, state.day);
    });
    const route = computeCurrentRoute();
    const forecast = forecastObj || computeBranchForecast(branch);

    notif.evaluateOperationalAlerts({
      branch: branch,
      metrics: allMetrics,
      traffic: state.traffic,
      day: state.day,
      forecast: forecast
        ? {
            day: forecast.dayKey,
            peakClock: forecast.peakClock,
            peakHour: forecast.peakHour,
            atRiskProducts: forecast.riskProducts
          }
        : null,
      route: route,
      ranking: ranking,
      branches: state.branches,
      maxStoreLimitOverride: state.maxStoreLimitOverride,
      suppressToast: Boolean(suppressToast)
    });
  }

  function render(options) {
    const opts = options && typeof options === "object" ? options : {};
    try {
      const ranking = rankBranches(state.branches, state.products, state.hour, state.traffic, state.orders, state.day);
      const activeBranch = getBranchById(state.activeBranchId);
      const forecast = computeBranchForecast(activeBranch);
      renderTopBar(ranking, forecast);
      if (state.activeView === "store") {
        renderStoreView(ranking);
      } else {
        renderLogisticsView(ranking);
      }
      renderForecastModal(forecast);
      evaluateAlertsSafe(ranking, isFirstRender || opts.suppressEvalToast, forecast);
      isFirstRender = false;
    } catch (err) {
      // Crash-proof fallback UI (CSP-compliant, no inline handlers)
      if (storeViewEl) {
        storeViewEl.classList.remove("hidden");
        storeViewEl.innerHTML =
          '<div class="card"><div class="card-body">Görünüm yenilenirken güvenli moda geçildi. <button type="button" id="fallbackReloadBtn" class="btn btn-orange">Yenile</button></div></div>';
        const reloadBtn = document.getElementById("fallbackReloadBtn");
        if (reloadBtn) {
          reloadBtn.addEventListener("click", function () {
            global.location.reload();
          });
        }
      }
      if (typeof console !== "undefined" && console.error) {
        console.error(err);
      }
    }
  }

  function openForecastModal() {
    forecastModalOpen = true;
    render({ suppressEvalToast: true });
  }

  function closeForecastModal() {
    if (!forecastModalOpen) return;
    forecastModalOpen = false;
    render({ suppressEvalToast: true });
  }

  function setAuthErrorMessage(msg, isLocked) {
    if (!branchAuthErrorEl) return;
    if (!msg) {
      branchAuthErrorEl.textContent = "";
      branchAuthErrorEl.classList.add("hidden");
      branchAuthErrorEl.classList.remove("is-locked");
      return;
    }
    branchAuthErrorEl.textContent = msg;
    branchAuthErrorEl.classList.remove("hidden");
    branchAuthErrorEl.classList.toggle("is-locked", Boolean(isLocked));
  }

  function openBranchAuthModal(branchId) {
    if (!branchAuthModalEl) return;
    const targetBranch = getBranchById(branchId);
    if (!targetBranch) return;
    pendingAuthBranchId = targetBranch.id;
    if (branchAuthTargetNameEl) {
      branchAuthTargetNameEl.textContent = targetBranch.name + " (" + targetBranch.location + ")";
    }
    if (branchAuthCodeInputEl) {
      branchAuthCodeInputEl.value = "";
    }
    const lockInfo = getBranchLockStatusSafe(targetBranch.id);
    if (lockInfo.locked) {
      setAuthErrorMessage("Çok fazla hatalı deneme. Lütfen " + lockInfo.waitSec + " sn sonra tekrar deneyin.", true);
      if (branchAuthSubmitBtn) branchAuthSubmitBtn.disabled = true;
    } else {
      setAuthErrorMessage("", false);
      if (branchAuthSubmitBtn) branchAuthSubmitBtn.disabled = false;
    }
    branchAuthModalEl.classList.remove("hidden");
    if (branchAuthCodeInputEl) {
      branchAuthCodeInputEl.focus();
    }
  }

  function closeBranchAuthModal() {
    pendingAuthBranchId = null;
    if (branchAuthModalEl) {
      branchAuthModalEl.classList.add("hidden");
    }
    if (branchAuthCodeInputEl) {
      branchAuthCodeInputEl.value = "";
    }
    setAuthErrorMessage("", false);
    if (branchSelectEl) {
      branchSelectEl.value = state.activeBranchId;
    }
  }

  function requestBranchSwitch(targetBranchId, switchToStoreView) {
    const cleanId = sanitizeChoice(targetBranchId, ALLOWED_BRANCH_IDS, null);
    if (!cleanId) return;
    if (cleanId === state.activeBranchId) {
      if (switchToStoreView && state.activeView !== "store") {
        state.activeView = "store";
        persistAppState();
        render({ suppressEvalToast: true });
      }
      return;
    }
    if (isBranchAuthorized(cleanId)) {
      state.activeBranchId = cleanId;
      if (switchToStoreView) state.activeView = "store";
      persistAppState();
      render({ suppressEvalToast: true });
      return;
    }
    if (branchSelectEl) {
      branchSelectEl.value = state.activeBranchId;
    }
    openBranchAuthModal(cleanId);
  }

  function setHour(newHour) {
    const clamped = sanitizeNumber(newHour, 8, 23, 13);
    state.hour = Math.round(clamped * 2) / 2;
    persistAppState();
    render();
  }

  function setDay(newDay) {
    const cleanDay = sanitizeDay(newDay, DEFAULT_DAY);
    if (cleanDay === state.day) return;
    state.day = cleanDay;
    persistAppState();
    showToast("Gün Tahmini Güncellendi", cleanDay + " geçmiş yoğunluk verisi uygulandı.");
    render();
  }

  function setTraffic(newTraffic) {
    state.traffic = sanitizeChoice(newTraffic, ALLOWED_TRAFFIC, "Akıcı");
    persistAppState();
    if (state.traffic !== "Çok Yoğun") {
      showToast("Trafik Durumu Güncellendi", "Ön görülen trafik: " + state.traffic + " — rota süreleri yeniden hesaplandı.");
    }
    render();
  }

  function createBranchOrder(productId, explicitQty) {
    if (!isSafeId(productId)) return false;
    const branch = getBranchById(state.activeBranchId);
    const product = state.products.find(function (p) { return p.id === productId; });
    if (!branch || !product) return false;

    const m = calculateProductMetrics(branch, product, state.hour, state.traffic, state.globalCarrier, state.day);
    const qty = sanitizeInt(explicitQty != null ? explicitQty : m.orderButtonQty, 1, 99999, 15);
    const orderId = "sip-" + state.nextOrderSeq++;

    state.orders.unshift({
      id: orderId,
      branchId: branch.id,
      productId: product.id,
      quantity: qty,
      carrier: state.globalCarrier,
      status: "Sıraya Alındı",
      createdAtHour: state.hour
    });
    persistAppState();

    recordAlert({
      title: "Sipariş Lojistik Rotasına Eklendi",
      message: branch.name + " · " + product.name + " (+" + qty + " " + product.unit + ") · " + m.timeLimitNote,
      tone: "orange",
      category: "order",
      branchId: branch.id,
      branchName: branch.name,
      productId: product.id,
      dedupeKey: "order-placed:" + orderId,
      notifyToast: true
    });
    render();
    return true;
  }

  // Global Top Bar & Modal Events
  if (branchSelectEl) {
    branchSelectEl.addEventListener("change", function (e) {
      requestBranchSwitch(e.target.value, false);
    });
  }

  if (forecastPopupBtn) {
    forecastPopupBtn.addEventListener("click", function () {
      if (forecastModalOpen) {
        closeForecastModal();
      } else {
        openForecastModal();
      }
    });
  }

  if (forecastModalEl) {
    forecastModalEl.addEventListener("click", function (e) {
      if (e.target === forecastModalEl) {
        closeForecastModal();
        return;
      }
      const actionEl = e.target.closest("[data-forecast-action]");
      if (!actionEl) return;
      const act = actionEl.getAttribute("data-forecast-action");
      if (act === "close") {
        closeForecastModal();
      } else if (act === "go-logistics") {
        forecastModalOpen = false;
        state.activeView = "logistics";
        persistAppState();
        render({ suppressEvalToast: true });
      } else if (act === "set-day") {
        setDay(actionEl.getAttribute("data-day"));
      } else if (act === "set-hour") {
        setHour(actionEl.getAttribute("data-hour"));
      } else if (act === "dec-hour") {
        setHour(Math.max(9, state.hour - 0.5));
      } else if (act === "inc-hour") {
        setHour(Math.min(22, state.hour + 0.5));
      } else if (act === "pre-peak-order") {
        createBranchOrder(
          actionEl.getAttribute("data-product-id"),
          actionEl.getAttribute("data-qty")
        );
      }
    });
  }

  if (branchAuthCodeInputEl) {
    branchAuthCodeInputEl.addEventListener("input", function (e) {
      const digitsOnly = String(e.target.value || "").replace(/\D+/g, "").slice(0, 4);
      if (e.target.value !== digitsOnly) e.target.value = digitsOnly;
    });
  }

  if (branchAuthCloseBtn) {
    branchAuthCloseBtn.addEventListener("click", closeBranchAuthModal);
  }
  if (branchAuthCancelBtn) {
    branchAuthCancelBtn.addEventListener("click", closeBranchAuthModal);
  }
  if (branchAuthModalEl) {
    branchAuthModalEl.addEventListener("click", function (e) {
      if (e.target === branchAuthModalEl) {
        closeBranchAuthModal();
      }
    });
  }

  if (branchAuthFormEl) {
    branchAuthFormEl.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!pendingAuthBranchId) return;
      const targetBranch = getBranchById(pendingAuthBranchId);
      if (!targetBranch) return;

      const rawCode = branchAuthCodeInputEl ? branchAuthCodeInputEl.value : "";
      const res = verifyBranchCodeSafe(targetBranch.id, rawCode);

      if (res.ok) {
        if (!isBranchAuthorized(targetBranch.id)) {
          state.authorizedBranchIds.push(targetBranch.id);
        }
        state.activeBranchId = targetBranch.id;
        persistAppState();
        closeBranchAuthModal();

        if (notif && typeof notif.notifyBranchAccessEvent === "function") {
          notif.notifyBranchAccessEvent({
            branchId: targetBranch.id,
            branchName: targetBranch.name,
            success: true,
            notifyToast: true
          });
        } else {
          showToast("Şube Erişimi Doğrulandı", targetBranch.name + " şubesine geçiş yapıldı.", "green");
        }
        render({ suppressEvalToast: true });
        return;
      }

      if (branchAuthCodeInputEl) {
        branchAuthCodeInputEl.value = "";
        branchAuthCodeInputEl.focus();
      }
      if (res.locked) {
        setAuthErrorMessage("Çok fazla hatalı deneme. Güvenlik kilidi: " + res.waitSec + " sn bekleyin.", true);
        if (branchAuthSubmitBtn) branchAuthSubmitBtn.disabled = true;
      } else {
        setAuthErrorMessage("Hatalı doğrulama kodu. Kalan deneme hakkı: " + res.remainingAttempts, false);
        if (branchAuthSubmitBtn) branchAuthSubmitBtn.disabled = false;
      }

      if (notif && typeof notif.notifyBranchAccessEvent === "function") {
        notif.notifyBranchAccessEvent({
          branchId: targetBranch.id,
          branchName: targetBranch.name,
          success: false,
          locked: res.locked,
          waitSec: res.waitSec,
          remainingAttempts: res.remainingAttempts,
          notifyToast: true
        });
      } else {
        showToast(
          res.locked ? "Şube Geçişi Kilitlendi" : "Yetkisiz Şube Erişim Denemesi",
          targetBranch.name + (res.locked ? " (" + res.waitSec + " sn)" : " · Kalan hak: " + res.remainingAttempts),
          "red"
        );
      }
    });
  }

  if (typeof document !== "undefined") {
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (pendingAuthBranchId) {
          closeBranchAuthModal();
        } else if (forecastModalOpen) {
          closeForecastModal();
        }
      }
    });
  }

  if (tabStoreBtn) {
    tabStoreBtn.addEventListener("click", function () {
      state.activeView = "store";
      persistAppState();
      render({ suppressEvalToast: true });
    });
  }

  if (tabLogisticsBtn) {
    tabLogisticsBtn.addEventListener("click", function () {
      state.activeView = "logistics";
      persistAppState();
      render({ suppressEvalToast: true });
    });
  }

  if (resetStateBtn) {
    resetStateBtn.addEventListener("click", function () {
      clearPersistedState(STATE_STORAGE_KEY);
      if (typeof sec.resetBranchAuthLocks === "function") {
        sec.resetBranchAuthLocks();
      }
      const fresh = createDefaultState();
      state.branches = fresh.branches;
      state.products = fresh.products;
      state.orders = fresh.orders;
      state.activeBranchId = fresh.activeBranchId;
      state.authorizedBranchIds = fresh.authorizedBranchIds;
      state.activeCategory = fresh.activeCategory;
      state.activeView = fresh.activeView;
      state.day = fresh.day;
      state.hour = fresh.hour;
      state.traffic = fresh.traffic;
      state.globalCarrier = fresh.globalCarrier;
      state.maxStoreLimitOverride = fresh.maxStoreLimitOverride;
      state.showStoreRanking = fresh.showStoreRanking;
      state.nextOrderSeq = fresh.nextOrderSeq;
      forecastModalOpen = false;
      closeBranchAuthModal();

      if (notif && typeof notif.resetAll === "function") {
        notif.resetAll();
      }
      render({ suppressEvalToast: true });
      showToast(
        "Veriler Sıfırlandı",
        "Tüm stok sayımları, siparişler, şube yetkileri ve bildirimler başlangıç durumuna döndürüldü.",
        "orange"
      );
    });
  }

  // Main Content Delegated Events
  const mainContentEl = document.getElementById("mainContent");

  if (mainContentEl) {
    mainContentEl.addEventListener("input", function (e) {
      const target = e.target;
      if (target && target.getAttribute("data-action") === "stock-input") {
        updateLiveProductInput(target.getAttribute("data-product-id"), target.value);
      }
    });

    mainContentEl.addEventListener("change", function (e) {
      const target = e.target;
      if (target && target.getAttribute("data-action") === "stock-input") {
        const productId = target.getAttribute("data-product-id");
        if (!isSafeId(productId)) return;
        const branch = getBranchById(state.activeBranchId);
        const product = state.products.find(function (p) { return p.id === productId; });
        if (!branch || !product) return;
        const val = sanitizeInt(target.value, 0, 99999, 0);
        target.value = String(val);
        branch.inventory[productId] = val;
        persistAppState();
        showToast("Sayım Kaydedildi", product.name + ": " + val + " " + product.unit);
        render();
      }
    });

    mainContentEl.addEventListener("click", function (e) {
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;

      const action = actionEl.getAttribute("data-action");

      if (action === "stock-input") {
        e.stopPropagation();
        return;
      }

      if (action === "select-category") {
        state.activeCategory = sanitizeChoice(
          actionEl.getAttribute("data-category"),
          ALLOWED_CATEGORIES,
          CATEGORIES[0] || "Kasap & Köfte"
        );
        persistAppState();
        render({ suppressEvalToast: true });
        return;
      }

      if (action === "adjust-stock") {
        e.stopPropagation();
        const productId = actionEl.getAttribute("data-product-id");
        if (!isSafeId(productId)) return;
        const delta = sanitizeInt(actionEl.getAttribute("data-delta"), -1000, 1000, 0);
        const branch = getBranchById(state.activeBranchId);
        const product = state.products.find(function (p) { return p.id === productId; });
        if (!branch || !product) return;

        const prev = sanitizeInt(branch.inventory[productId], 0, 99999, 0);
        const next = sanitizeInt(prev + delta, 0, 99999, 0);
        branch.inventory[productId] = next;
        persistAppState();
        showToast("Stok Güncellendi", product.name + ": " + prev + " → " + next + " " + product.unit);
        render();
        return;
      }

      if (action === "place-order") {
        e.stopPropagation();
        createBranchOrder(actionEl.getAttribute("data-product-id"), null);
        return;
      }

      if (action === "deliver-order") {
        e.stopPropagation();
        const orderId = actionEl.getAttribute("data-order-id");
        const ord = state.orders.find(function (o) { return o.id === orderId; });
        if (!ord || ord.status === "Teslim Edildi") return;

        const branch = getBranchById(ord.branchId);
        const product = getProductById(ord.productId);
        if (!branch || !product) return;

        ord.status = "Teslim Edildi";
        const currentStock = sanitizeInt(branch.inventory[product.id], 0, 99999, 0);
        const deliveredQty = sanitizeInt(ord.quantity, 1, 99999, 0);
        branch.inventory[product.id] = sanitizeInt(currentStock + deliveredQty, 0, 99999, currentStock);
        persistAppState();

        if (notif && typeof notif.notifyRouteMovement === "function") {
          notifyRouteUpdate(
            {
              eventType: "delivered",
              carrier: ord.carrier,
              branchId: branch.id,
              branchName: branch.name,
              productName: product.name,
              quantity: deliveredQty,
              unit: product.unit
            },
            "Teslimat Tamamlandı",
            branch.name + " · " + product.name + " +" + deliveredQty + " " + product.unit + " stoğa eklendi."
          );
        } else {
          recordAlert({
            title: "Teslimat Tamamlandı",
            message: branch.name + " · " + product.name + " +" + deliveredQty + " " + product.unit + " stoğa eklendi.",
            tone: "green",
            category: "order",
            branchId: branch.id,
            branchName: branch.name,
            productId: product.id,
            dedupeKey: "order-delivered:" + orderId,
            notifyToast: true
          });
        }
        render();
        return;
      }

      if (action === "toggle-order-carrier") {
        e.stopPropagation();
        const orderId = actionEl.getAttribute("data-order-id");
        const ord = state.orders.find(function (o) { return o.id === orderId; });
        if (!ord || ord.status === "Teslim Edildi") return;

        ord.carrier =
          ord.carrier === "Köfteci Yusuf Aracı"
            ? "Dış Nakliye / Tedarikçi"
            : "Köfteci Yusuf Aracı";
        persistAppState();

        notifyRouteUpdate(
          { eventType: "carrier-changed", carrier: ord.carrier, branchId: ord.branchId },
          "Taşıyıcı Güncellendi",
          "Yeni araç: " + ord.carrier + " — rota süresi yeniden hesaplandı."
        );
        render();
        return;
      }

      if (action === "cancel-order") {
        e.stopPropagation();
        const orderId = actionEl.getAttribute("data-order-id");
        const idx = state.orders.findIndex(function (o) { return o.id === orderId; });
        if (idx === -1) return;

        const removed = state.orders[idx];
        state.orders.splice(idx, 1);
        persistAppState();
        const branch = getBranchById(removed.branchId);
        const product = getProductById(removed.productId);

        recordAlert({
          title: "Sipariş İptal Edildi",
          message: (branch ? branch.name + " · " : "") + (product ? product.name : "") + " sevkiyat sırasından çıkarıldı.",
          tone: "red",
          category: "order",
          branchId: branch ? branch.id : null,
          branchName: branch ? branch.name : null,
          productId: product ? product.id : null,
          dedupeKey: "order-cancelled:" + orderId,
          notifyToast: true
        });
        render();
        return;
      }

      if (action === "set-global-carrier") {
        state.globalCarrier = sanitizeChoice(
          actionEl.getAttribute("data-carrier"),
          ALLOWED_CARRIERS,
          "Köfteci Yusuf Aracı"
        );
        persistAppState();
        showToast("Taşıyıcı Seçildi", state.globalCarrier + " aktif rota için seçildi.");
        render();
        return;
      }

      if (action === "select-branch") {
        e.stopPropagation();
        requestBranchSwitch(actionEl.getAttribute("data-branch-id"), true);
      }
    });
  }

  render();
})(window);
