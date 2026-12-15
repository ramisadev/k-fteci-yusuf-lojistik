(function (global) {
  "use strict";

  const data = global.KY_DATA || {};
  const TRAFFIC_PROFILES = data.TRAFFIC_PROFILES || {};
  const CARRIER_PROFILES = data.CARRIER_PROFILES || {};
  const MOBILITY_CURVES = data.MOBILITY_CURVES || {};
  const DAY_PROFILES = data.DAY_PROFILES || {};
  const DISTRICT_DAY_MULTIPLIERS = data.DISTRICT_DAY_MULTIPLIERS || {};

  function toFiniteNumber(val, fallback) {
    const num = Number(val);
    return Number.isFinite(num) ? num : fallback;
  }

  function formatHour(hourVal) {
    const clamped = Math.max(8, Math.min(23, toFiniteNumber(hourVal, 13)));
    const h = Math.floor(clamped);
    const m = Math.round((clamped - h) * 60) >= 30 ? 30 : 0;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  function addMinutesToHour(hourVal, addMin) {
    const clamped = Math.max(8, Math.min(23, toFiniteNumber(hourVal, 13)));
    const totalMinutes = Math.round(clamped * 60 + toFiniteNumber(addMin, 0));
    const hh = ((Math.floor(totalMinutes / 60) % 24) + 24) % 24;
    const mm = ((totalMinutes % 60) + 60) % 60;
    return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
  }

  function getPeakPeriodLabel(hourVal) {
    const h = toFiniteNumber(hourVal, 13);
    if (h < 11) return "Sabah Sakin Saat (" + formatHour(h) + ")";
    if (h >= 11.5 && h <= 14.5) return "Öğle Yoğunluğu (" + formatHour(h) + ")";
    if (h >= 18 && h <= 21) return "Akşam Yoğunluğu (" + formatHour(h) + ")";
    return "Gün İçi Akış (" + formatHour(h) + ")";
  }

  function getMobilityMultiplier(districtType, hourVal) {
    const curve = MOBILITY_CURVES[districtType] || MOBILITY_CURVES["İş/Ofis"] || {};
    const h = Math.max(8, Math.min(23, toFiniteNumber(hourVal, 13)));
    const low = Math.floor(h);
    const high = Math.min(23, low + 1);
    const frac = h - low;
    const vLow = curve[low] != null ? curve[low] : 1.0;
    const vHigh = curve[high] != null ? curve[high] : vLow;
    return vLow * (1 - frac) + vHigh * frac;
  }

  function getTrafficProfile(trafficKey) {
    return TRAFFIC_PROFILES[trafficKey] || TRAFFIC_PROFILES["Akıcı"] || {
      label: "Akıcı",
      delayMin: 0,
      demandMultiplier: 1.0,
      description: "Yollar açık"
    };
  }

  function getCarrierProfile(carrierKey) {
    return CARRIER_PROFILES[carrierKey] || CARRIER_PROFILES["Köfteci Yusuf Aracı"] || {
      key: "Köfteci Yusuf Aracı",
      hubName: "Ankara Ana Soğuk Depo",
      prepOffset: 0,
      roadOffset: 0,
      handlingOffset: 0,
      note: ""
    };
  }

  function getDayProfile(dayKey) {
    return DAY_PROFILES[dayKey] || DAY_PROFILES["Cuma"] || {
      label: dayKey || "Cuma",
      baseMultiplier: 1.0,
      note: "Geçmiş gün yoğunluk verisi"
    };
  }

  function getDayMultiplier(districtType, dayKey) {
    if (!dayKey) return 1.0;
    const distMap = DISTRICT_DAY_MULTIPLIERS[districtType];
    if (distMap && distMap[dayKey] != null) {
      return toFiniteNumber(distMap[dayKey], 1.0);
    }
    const profile = DAY_PROFILES[dayKey];
    return profile ? toFiniteNumber(profile.baseMultiplier, 1.0) : 1.0;
  }

  function calculateProductMetrics(branch, product, hourVal, trafficKey, carrierKey, dayKey) {
    const safeBranch = branch || { districtType: "İş/Ofis", roadMin: 15, storeHandlingMin: 11, maxStoreMinutes: 15, inventory: {} };
    const safeProduct = product || { id: "", name: "Ürün", unit: "adet", baseHourlyVelocity: 15, prepMin: 6 };

    const traffic = getTrafficProfile(trafficKey);
    const carrier = getCarrierProfile(carrierKey);
    const mHour = getMobilityMultiplier(safeBranch.districtType, hourVal);
    const mDay = getDayMultiplier(safeBranch.districtType, dayKey);

    const currentStock = Math.max(0, toFiniteNumber(safeBranch.inventory && safeBranch.inventory[safeProduct.id], 0));
    const baseVelocity = Math.max(0.1, toFiniteNumber(safeProduct.baseHourlyVelocity, 15));
    const hourlyNeed = baseVelocity * mHour * mDay * toFiniteNumber(traffic.demandMultiplier, 1);
    const twoHourNeed = hourlyNeed * 2;
    const minutesLeft = currentStock <= 0 ? 0 : (currentStock / Math.max(hourlyNeed, 0.1)) * 60;

    const prepMin = Math.max(2, toFiniteNumber(safeProduct.prepMin, 6) + toFiniteNumber(carrier.prepOffset, 0));
    const roadMin = Math.max(4, toFiniteNumber(safeBranch.roadMin, 15) + toFiniteNumber(traffic.delayMin, 0) + toFiniteNumber(carrier.roadOffset, 0));
    const storeHandlingMin = Math.max(4, toFiniteNumber(safeBranch.storeHandlingMin, 11) + toFiniteNumber(carrier.handlingOffset, 0));
    const totalDeliveryMin = prepMin + roadMin + storeHandlingMin;

    const maxStoreMinutes = Math.max(5, toFiniteNumber(safeBranch.maxStoreMinutes, 15));
    const dwellExcess = Math.max(0, storeHandlingMin - maxStoreMinutes);
    const dwellBreach = dwellExcess > 0;

    const marginMin = minutesLeft - totalDeliveryMin;

    let urgencyTone = "green";
    let statusText = "Stok normal";
    if (currentStock <= 0 || marginMin <= 10) {
      urgencyTone = "red";
      statusText = "Acil sipariş gerekli";
    } else if (marginMin <= 35) {
      urgencyTone = "amber";
      statusText = "Azalıyor, sipariş önerilir";
    }

    // Ürün Talep Tavsiyesi
    const targetBuffer = twoHourNeed * 1.4;
    const rawRec = Math.max(0, targetBuffer - currentStock);
    const recommendedOrderQty =
      urgencyTone === "green" && rawRec < 10
        ? 0
        : Math.max(15, Math.ceil(Math.max(rawRec, twoHourNeed) / 5) * 5);

    const etaLabel =
      currentStock <= 0
        ? "Stok tükendi"
        : minutesLeft >= 180
        ? "3 saatten fazla"
        : "Tahmini bitiş: ~" + Math.round(minutesLeft) + " dk";

    const timeLimitNote =
      "Maks. " + maxStoreMinutes + " dk yükleme süresi • Hazırlık " + prepMin + " dk + Yol " + roadMin + " dk + Mağaza " + storeHandlingMin + " dk";

    return {
      branchId: safeBranch.id,
      branchName: safeBranch.name,
      productId: safeProduct.id,
      productName: safeProduct.name,
      category: safeProduct.category,
      unit: safeProduct.unit,
      currentStock: currentStock,
      hourlyNeed: hourlyNeed,
      twoHourNeed: twoHourNeed,
      minutesLeft: minutesLeft,
      etaLabel: etaLabel,
      prepMin: prepMin,
      roadMin: roadMin,
      storeHandlingMin: storeHandlingMin,
      totalDeliveryMin: totalDeliveryMin,
      maxStoreMinutes: maxStoreMinutes,
      dwellBreach: dwellBreach,
      dwellExcess: dwellExcess,
      marginMin: marginMin,
      urgencyTone: urgencyTone,
      statusText: statusText,
      recommendedOrderQty: recommendedOrderQty,
      orderButtonQty: recommendedOrderQty > 0 ? recommendedOrderQty : Math.max(15, Math.ceil(hourlyNeed / 5) * 5),
      timeLimitNote: timeLimitNote,
      carrierKey: carrier.key
    };
  }

  /**
   * Lojistik Ekranı için Sürekli Güncellenen Canlı Rota Oluşturucu
   */
  function buildLiveRoute(orders, branches, products, hourVal, trafficKey, globalCarrierKey, maxStoreLimitOverride, dayKey) {
    const activeOrders = (orders || []).filter(function (o) {
      return o.status !== "Teslim Edildi";
    });

    const traffic = getTrafficProfile(trafficKey);
    const activeCarrier = getCarrierProfile(globalCarrierKey);

    // Siparişleri şube bazında grupla (aynı şubeye giden ürünler tek durakta toplanır)
    const grouped = {};
    activeOrders.forEach(function (ord) {
      const branch = (branches || []).find(function (b) { return b.id === ord.branchId; });
      const product = (products || []).find(function (p) { return p.id === ord.productId; });
      if (!branch || !product) return;

      const branchForRoute = Object.assign({}, branch);
      if (maxStoreLimitOverride != null && Number.isFinite(Number(maxStoreLimitOverride))) {
        branchForRoute.maxStoreMinutes = Math.max(5, Math.min(45, Math.round(Number(maxStoreLimitOverride))));
      }

      const effectiveCarrier = ord.carrier || activeCarrier.key;
      const m = calculateProductMetrics(branchForRoute, product, hourVal, trafficKey, effectiveCarrier, dayKey);

      if (!grouped[branch.id]) {
        grouped[branch.id] = {
          branchId: branch.id,
          branchName: branch.name,
          location: branch.location,
          carrier: effectiveCarrier,
          carriers: [effectiveCarrier],
          roadMin: m.roadMin,
          storeHandlingMin: m.storeHandlingMin,
          maxStoreMinutes: m.maxStoreMinutes,
          dwellBreach: m.dwellBreach,
          dwellExcess: m.dwellExcess,
          minMarginMin: m.marginMin,
          hasUrgent: m.urgencyTone === "red",
          items: [],
          orders: []
        };
      }

      const stop = grouped[branch.id];
      const safeQty = Math.max(0, Math.round(toFiniteNumber(ord.quantity, 0)));
      stop.items.push(product.name + " (+" + safeQty + " " + product.unit + ")");
      stop.orders.push(ord);
      if (stop.carriers.indexOf(effectiveCarrier) === -1) {
        stop.carriers.push(effectiveCarrier);
        stop.carrier = stop.carriers.join(" + ");
      }
      if (m.roadMin > stop.roadMin) stop.roadMin = m.roadMin;
      if (m.storeHandlingMin > stop.storeHandlingMin) stop.storeHandlingMin = m.storeHandlingMin;
      if (m.dwellBreach) stop.dwellBreach = true;
      if (m.dwellExcess > stop.dwellExcess) stop.dwellExcess = m.dwellExcess;
      if (m.marginMin < stop.minMarginMin) stop.minMarginMin = m.marginMin;
      if (m.urgencyTone === "red") stop.hasUrgent = true;
    });

    const stops = Object.keys(grouped).map(function (k) { return grouped[k]; });

    // Öncelik sırası: En acil / en düşük güvenlik marjı önce, sonra daha kısa yol
    stops.sort(function (a, b) {
      if (a.hasUrgent !== b.hasUrgent) return a.hasUrgent ? -1 : 1;
      if (a.minMarginMin !== b.minMarginMin) return a.minMarginMin - b.minMarginMin;
      return a.roadMin - b.roadMin;
    });

    // Kümülatif tahmini varış süresi hesapla
    let elapsedMin = 6; // depo çıkış hazırlığı
    stops.forEach(function (stop, idx) {
      const legRoadMin = idx === 0 ? stop.roadMin : Math.max(6, Math.round(stop.roadMin * 0.55) + traffic.delayMin);
      elapsedMin += legRoadMin;
      stop.stopNumber = idx + 1;
      stop.legRoadMin = legRoadMin;
      stop.etaMinFromNow = elapsedMin;
      stop.etaClock = addMinutesToHour(hourVal, elapsedMin);
      elapsedMin += stop.storeHandlingMin; // şubedeki yükleme/indirme süresi sonraki durağa eklenir
    });

    return {
      hubName: activeCarrier.hubName,
      carrierKey: activeCarrier.key,
      carrierNote: activeCarrier.note,
      trafficLabel: traffic.label,
      trafficDelayMin: traffic.delayMin,
      totalStops: stops.length,
      totalRouteMin: stops.length > 0 ? elapsedMin : 0,
      stops: stops
    };
  }

  function buildDailyForecastCurve(branch, products, dayKey, trafficKey, selectedHour, carrierKey) {
    const safeBranch = branch || { id: "", name: "Şube", districtType: "İş/Ofis", inventory: {} };
    const prodList = Array.isArray(products) ? products : [];
    const resolvedDay = DAY_PROFILES[dayKey] ? dayKey : "Cuma";
    const dayProfile = getDayProfile(resolvedDay);
    const mDay = getDayMultiplier(safeBranch.districtType, resolvedDay);
    const traffic = getTrafficProfile(trafficKey);
    const demandMult = toFiniteNumber(traffic.demandMultiplier, 1.0);
    const safeHour = Math.max(9, Math.min(22, toFiniteNumber(selectedHour, 13)));
    const startHour = Math.floor(safeHour);

    const slots = [];
    const slotMap = {};
    let totalDailySales = 0;

    for (let h = 9; h <= 22; h++) {
      const mHour = getMobilityMultiplier(safeBranch.districtType, h);
      let hourlyUnits = 0;
      prodList.forEach(function (p) {
        const baseVel = Math.max(0.1, toFiniteNumber(p.baseHourlyVelocity, 15));
        hourlyUnits += baseVel * mHour * mDay * demandMult;
      });
      const roundedUnits = Math.round(hourlyUnits);
      totalDailySales += roundedUnits;

      const slot = {
        hour: h,
        hourLabel: formatHour(h),
        demandUnits: roundedUnits,
        intensityPct: 0,
        isPeak: false,
        isSelected: Math.abs(h - safeHour) < 0.51,
        runningOutProducts: []
      };
      slots.push(slot);
      slotMap[h] = slot;
    }

    let peakSlot = slots[0] || { hour: 13, hourLabel: "13:00", demandUnits: 0 };
    slots.forEach(function (s) {
      if (s.demandUnits > peakSlot.demandUnits) peakSlot = s;
    });
    const maxUnits = Math.max(1, peakSlot.demandUnits);
    slots.forEach(function (s) {
      s.isPeak = s.hour === peakSlot.hour;
      s.intensityPct = Math.max(14, Math.round((s.demandUnits / maxUnits) * 100));
    });

    const riskProducts = [];
    prodList.forEach(function (p) {
      const currentStock = Math.max(0, toFiniteNumber(safeBranch.inventory && safeBranch.inventory[p.id], 0));
      const baseVel = Math.max(0.1, toFiniteNumber(p.baseHourlyVelocity, 15));
      let remaining = currentStock;
      let stockoutHour = null;

      if (remaining <= 0) {
        stockoutHour = startHour;
      } else {
        for (let h = startHour; h <= 22; h++) {
          const mHour = getMobilityMultiplier(safeBranch.districtType, h);
          const need = baseVel * mHour * mDay * demandMult;
          remaining -= need;
          if (remaining <= 0) {
            stockoutHour = h;
            break;
          }
        }
      }

      if (stockoutHour !== null) {
        const peakMetrics = calculateProductMetrics(safeBranch, p, peakSlot.hour, trafficKey, carrierKey, resolvedDay);
        const targetQty = Math.max(15, peakMetrics.orderButtonQty);
        const beforePeak = stockoutHour <= peakSlot.hour;
        const entry = {
          productId: p.id,
          productName: p.name,
          unit: p.unit,
          currentStock: Math.round(currentStock),
          stockoutHour: stockoutHour,
          stockoutClock: currentStock <= 0 ? "Tükendi (" + formatHour(startHour) + ")" : formatHour(stockoutHour),
          beforePeak: beforePeak,
          urgencyTone: currentStock <= 0 || beforePeak ? "red" : "amber",
          recommendedPrePeakQty: targetQty
        };
        riskProducts.push(entry);
        if (slotMap[stockoutHour]) {
          slotMap[stockoutHour].runningOutProducts.push({
            productId: p.id,
            productName: p.name,
            unit: p.unit
          });
        }
      }
    });

    riskProducts.sort(function (a, b) {
      if (a.stockoutHour !== b.stockoutHour) return a.stockoutHour - b.stockoutHour;
      return a.currentStock - b.currentStock;
    });

    const selectedSlot = slotMap[startHour] || peakSlot;

    return {
      branchId: safeBranch.id,
      branchName: safeBranch.name,
      dayKey: resolvedDay,
      dayNote: dayProfile.note,
      dayMultiplier: mDay,
      trafficLabel: traffic.label,
      selectedHour: safeHour,
      peakHour: peakSlot.hour,
      peakClock: peakSlot.hourLabel,
      peakPeriodLabel: getPeakPeriodLabel(peakSlot.hour),
      peakUnits: peakSlot.demandUnits,
      currentHourSales: selectedSlot.demandUnits,
      totalDailySales: totalDailySales,
      slots: slots,
      riskProducts: riskProducts,
      atRiskCount: riskProducts.length
    };
  }

  function calculateBranchScore(branch, products, hourVal, trafficKey, orders, dayKey) {
    const items = (products || []).map(function (p) {
      return calculateProductMetrics(branch, p, hourVal, trafficKey, "Köfteci Yusuf Aracı", dayKey);
    });

    let healthyPoints = 0;
    items.forEach(function (it) {
      if (it.marginMin > 35) healthyPoints += 1.0;
      else if (it.marginMin > 10) healthyPoints += 0.72;
      else if (it.currentStock > 0) healthyPoints += 0.35;
    });
    const stockScore = items.length > 0 ? (healthyPoints / items.length) * 50 : 40;

    const dwellExcess = Math.max(0, toFiniteNumber(branch.storeHandlingMin, 11) - toFiniteNumber(branch.maxStoreMinutes, 15));
    const dwellScore = dwellExcess === 0 ? 30 : Math.max(0, 30 - dwellExcess * 6);

    const branchOrders = (orders || []).filter(function (o) { return o.branchId === branch.id; });
    const delivered = branchOrders.filter(function (o) { return o.status === "Teslim Edildi"; }).length;
    const waiting = branchOrders.filter(function (o) { return o.status !== "Teslim Edildi"; }).length;
    const serviceScore = Math.max(0, Math.min(20, 16 + delivered * 2 - waiting * 2));

    const opsScore = Math.round(Math.max(0, Math.min(100, stockScore + dwellScore + serviceScore)));
    const googleRating = Math.max(1, Math.min(5, toFiniteNumber(branch.googleRating, 4.3)));
    const combinedScore = Math.round(opsScore * 0.65 + (googleRating / 5) * 100 * 0.35);
    const criticalCount = items.filter(function (i) { return i.urgencyTone === "red"; }).length;

    return {
      branchId: branch.id,
      branchName: branch.name,
      location: branch.location,
      districtType: branch.districtType,
      googleRating: googleRating,
      opsScore: opsScore,
      combinedScore: combinedScore,
      criticalCount: criticalCount,
      dwellBreach: dwellExcess > 0,
      dwellExcess: dwellExcess
    };
  }

  function rankBranches(branches, products, hourVal, trafficKey, orders, dayKey) {
    const list = (branches || []).map(function (b) {
      return calculateBranchScore(b, products, hourVal, trafficKey, orders, dayKey);
    });

    list.sort(function (a, b) {
      if (b.combinedScore !== a.combinedScore) return b.combinedScore - a.combinedScore;
      if (b.googleRating !== a.googleRating) return b.googleRating - a.googleRating;
      if (b.opsScore !== a.opsScore) return b.opsScore - a.opsScore;
      return a.branchName.localeCompare(b.branchName, "tr");
    });

    const total = list.length;
    const byId = {};
    list.forEach(function (entry, i) {
      entry.rank = i + 1;
      entry.total = total;
      byId[entry.branchId] = entry;
    });

    return {
      rankedList: list,
      byId: byId
    };
  }

  function formatNumber(val, decimals) {
    const d = decimals == null ? 0 : decimals;
    const num = Number(val);
    if (!Number.isFinite(num)) return "0";
    return num.toLocaleString("tr-TR", {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    });
  }

  global.KY_ENGINE = {
    formatHour: formatHour,
    getPeakPeriodLabel: getPeakPeriodLabel,
    getDayProfile: getDayProfile,
    getDayMultiplier: getDayMultiplier,
    getTrafficProfile: getTrafficProfile,
    getCarrierProfile: getCarrierProfile,
    calculateProductMetrics: calculateProductMetrics,
    buildLiveRoute: buildLiveRoute,
    buildDailyForecastCurve: buildDailyForecastCurve,
    rankBranches: rankBranches,
    formatNumber: formatNumber
  };
})(window);
