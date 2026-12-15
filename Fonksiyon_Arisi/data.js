(function (global) {
  "use strict";

  const DAY_NAMES = [
    "Pazartesi",
    "Salı",
    "Çarşamba",
    "Perşembe",
    "Cuma",
    "Cumartesi",
    "Pazar"
  ];

  const DAY_PROFILES = {
    "Pazartesi": { label: "Pazartesi", baseMultiplier: 0.94, note: "Hafta başı dengeli talep akışı" },
    "Salı": { label: "Salı", baseMultiplier: 0.96, note: "Öğle servisi ağırlıklı olağan gün" },
    "Çarşamba": { label: "Çarşamba", baseMultiplier: 1.02, note: "Hafta ortası istikrarlı artış" },
    "Perşembe": { label: "Perşembe", baseMultiplier: 1.06, note: "Hafta sonu öncesi yükselen tempo" },
    "Cuma": { label: "Cuma", baseMultiplier: 1.18, note: "Geçmiş verilere göre öğle ve akşam pik yoğunluğu" },
    "Cumartesi": { label: "Cumartesi", baseMultiplier: 1.24, note: "Hafta sonu aile & AVM ziyaretçi piki" },
    "Pazar": { label: "Pazar", baseMultiplier: 1.16, note: "Akşam üstü ve akşam yüksek masa sirkülasyonu" }
  };

  const DISTRICT_DAY_MULTIPLIERS = {
    "İş/Ofis": {
      "Pazartesi": 1.04, "Salı": 1.08, "Çarşamba": 1.12, "Perşembe": 1.14,
      "Cuma": 1.20, "Cumartesi": 0.76, "Pazar": 0.68
    },
    "Öğrenci/Kampüs": {
      "Pazartesi": 0.98, "Salı": 1.04, "Çarşamba": 1.12, "Perşembe": 1.16,
      "Cuma": 1.22, "Cumartesi": 1.06, "Pazar": 0.88
    },
    "Konut/Cadde": {
      "Pazartesi": 0.90, "Salı": 0.92, "Çarşamba": 0.98, "Perşembe": 1.04,
      "Cuma": 1.18, "Cumartesi": 1.28, "Pazar": 1.24
    },
    "AVM": {
      "Pazartesi": 0.86, "Salı": 0.88, "Çarşamba": 0.94, "Perşembe": 1.00,
      "Cuma": 1.20, "Cumartesi": 1.38, "Pazar": 1.32
    }
  };

  const CATEGORIES = [
    "Kasap & Köfte",
    "Ekmek & Unlu",
    "Sos & Salça",
    "Tatlı & İçecek"
  ];

  const TRAFFIC_PROFILES = {
    "Akıcı": {
      label: "Akıcı",
      delayMin: 0,
      demandMultiplier: 1.00,
      description: "Yollar açık, ek gecikme yok"
    },
    "Yoğun": {
      label: "Yoğun",
      delayMin: 7,
      demandMultiplier: 1.08,
      description: "Şehir içi yoğunluk (+7 dk yol)"
    },
    "Çok Yoğun": {
      label: "Çok Yoğun",
      delayMin: 15,
      demandMultiplier: 1.15,
      description: "Yüksek trafik (+15 dk yol)"
    }
  };

  const CARRIER_PROFILES = {
    "Köfteci Yusuf Aracı": {
      key: "Köfteci Yusuf Aracı",
      hubName: "Köfteci Yusuf Ankara Ana Soğuk Depo",
      prepOffset: 0,
      roadOffset: 0,
      handlingOffset: -1,
      note: "Kendi frigorifik aracımız — şube kapısında öncelikli indirme"
    },
    "Dış Nakliye / Tedarikçi": {
      key: "Dış Nakliye / Tedarikçi",
      hubName: "Anlaşmalı Tedarikçi & Dış Nakliye Merkezi",
      prepOffset: 2,
      roadOffset: 4,
      handlingOffset: 4,
      note: "Dış nakliye aracı — şube teslim kontrolü +4 dk sürer"
    }
  };

  const MOBILITY_CURVES = {
    "İş/Ofis": {
      8: 0.70, 9: 0.85, 10: 0.95, 11: 1.15, 12: 1.65, 13: 1.75,
      14: 1.35, 15: 1.10, 16: 1.05, 17: 1.15, 18: 1.10, 19: 0.85,
      20: 0.65, 21: 0.50, 22: 0.35, 23: 0.25
    },
    "Öğrenci/Kampüs": {
      8: 0.55, 9: 0.75, 10: 0.95, 11: 1.20, 12: 1.50, 13: 1.60,
      14: 1.45, 15: 1.35, 16: 1.40, 17: 1.55, 18: 1.65, 19: 1.70,
      20: 1.60, 21: 1.40, 22: 1.05, 23: 0.70
    },
    "Konut/Cadde": {
      8: 0.50, 9: 0.70, 10: 0.85, 11: 1.00, 12: 1.25, 13: 1.35,
      14: 1.20, 15: 1.15, 16: 1.25, 17: 1.45, 18: 1.75, 19: 1.85,
      20: 1.75, 21: 1.45, 22: 1.05, 23: 0.60
    },
    "AVM": {
      8: 0.35, 9: 0.50, 10: 0.80, 11: 1.10, 12: 1.45, 13: 1.55,
      14: 1.45, 15: 1.45, 16: 1.55, 17: 1.65, 18: 1.80, 19: 1.85,
      20: 1.75, 21: 1.45, 22: 0.85, 23: 0.40
    }
  };

  const PRODUCTS = [
    {
      id: "kasap-kofte",
      name: "Kasap Köfte",
      category: "Kasap & Köfte",
      unit: "porsiyon",
      baseHourlyVelocity: 34,
      prepMin: 8,
      defaultStock: 70
    },
    {
      id: "dana-sucuk",
      name: "Dana Sucuk",
      category: "Kasap & Köfte",
      unit: "paket",
      baseHourlyVelocity: 12,
      prepMin: 7,
      defaultStock: 28
    },
    {
      id: "hamburger-ekmegi",
      name: "Hamburger Ekmeği",
      category: "Ekmek & Unlu",
      unit: "adet",
      baseHourlyVelocity: 28,
      prepMin: 6,
      defaultStock: 60
    },
    {
      id: "tirnak-pide",
      name: "Tırnak Pide / Lavaş",
      category: "Ekmek & Unlu",
      unit: "adet",
      baseHourlyVelocity: 24,
      prepMin: 6,
      defaultStock: 55
    },
    {
      id: "aci-sos",
      name: "Acı Sos",
      category: "Sos & Salça",
      unit: "adet",
      baseHourlyVelocity: 12,
      prepMin: 5,
      defaultStock: 26
    },
    {
      id: "acili-ezme",
      name: "Acılı Ezme",
      category: "Sos & Salça",
      unit: "adet",
      baseHourlyVelocity: 18,
      prepMin: 6,
      defaultStock: 36
    },
    {
      id: "domates-salcasi",
      name: "Domates Salçası",
      category: "Sos & Salça",
      unit: "adet",
      baseHourlyVelocity: 8,
      prepMin: 5,
      defaultStock: 22
    },
    {
      id: "biber-salcasi",
      name: "Biber Salçası",
      category: "Sos & Salça",
      unit: "adet",
      baseHourlyVelocity: 7,
      prepMin: 5,
      defaultStock: 20
    },
    {
      id: "ayran",
      name: "Ayran",
      category: "Tatlı & İçecek",
      unit: "adet",
      baseHourlyVelocity: 36,
      prepMin: 5,
      defaultStock: 75
    },
    {
      id: "ekmek-kadayifi",
      name: "Kaymaklı Ekmek Kadayıfı",
      category: "Tatlı & İçecek",
      unit: "porsiyon",
      baseHourlyVelocity: 14,
      prepMin: 7,
      defaultStock: 34
    },
    {
      id: "salgam",
      name: "Şalgam Suyu",
      category: "Tatlı & İçecek",
      unit: "adet",
      baseHourlyVelocity: 16,
      prepMin: 5,
      defaultStock: 38
    }
  ];

  function makeInventory(scale, overrides) {
    const inv = {};
    PRODUCTS.forEach(function (p) {
      inv[p.id] = Math.max(4, Math.round(p.defaultStock * scale));
    });
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        inv[k] = overrides[k];
      });
    }
    return inv;
  }

  const INITIAL_BRANCHES = [
    {
      id: "maltepe",
      name: "Maltepe",
      location: "Çankaya / Maltepe GMK Blv.",
      districtType: "Öğrenci/Kampüs",
      googleRating: 4.4,
      roadMin: 14,
      storeHandlingMin: 11,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.0, { "kasap-kofte": 64, "aci-sos": 22 })
    },
    {
      id: "celal-bayar",
      name: "Celal Bayar",
      location: "Çankaya / Celal Bayar Blv.",
      districtType: "İş/Ofis",
      googleRating: 4.3,
      roadMin: 16,
      storeHandlingMin: 17,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.75, { "kasap-kofte": 44, "hamburger-ekmegi": 38, "aci-sos": 14 })
    },
    {
      id: "sogutozu",
      name: "Söğütözü",
      location: "Çankaya / Söğütözü Cad.",
      districtType: "İş/Ofis",
      googleRating: 4.5,
      roadMin: 18,
      storeHandlingMin: 11,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.85, { "kasap-kofte": 34, "hamburger-ekmegi": 42, "aci-sos": 12, "ayran": 40 })
    },
    {
      id: "oran",
      name: "Oran",
      location: "Çankaya / Turan Güneş Blv.",
      districtType: "Konut/Cadde",
      googleRating: 4.7,
      roadMin: 17,
      storeHandlingMin: 10,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.35)
    },
    {
      id: "birlik-365",
      name: "Birlik (365 AVM)",
      location: "Çankaya / 365 AVM",
      districtType: "AVM",
      googleRating: 4.4,
      roadMin: 16,
      storeHandlingMin: 13,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.95)
    },
    {
      id: "podium-avm",
      name: "Podium AVM",
      location: "Yenimahalle / Macunköy",
      districtType: "AVM",
      googleRating: 4.2,
      roadMin: 15,
      storeHandlingMin: 16,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.80, { "acili-ezme": 22 })
    },
    {
      id: "gimart-avm",
      name: "Gimart AVM",
      location: "Yenimahalle / Anadolu Blv.",
      districtType: "AVM",
      googleRating: 4.1,
      roadMin: 16,
      storeHandlingMin: 18,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.60, { "ayran": 32, "domates-salcasi": 10 })
    },
    {
      id: "inonu-batikent",
      name: "İnönü (Batıkent)",
      location: "Yenimahalle / Batıkent İnönü Mah.",
      districtType: "Konut/Cadde",
      googleRating: 4.6,
      roadMin: 14,
      storeHandlingMin: 10,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.25)
    },
    {
      id: "iskitler-altindag",
      name: "İskitler (Altındağ)",
      location: "Altındağ / Turgut Özal Blv.",
      districtType: "İş/Ofis",
      googleRating: 4.2,
      roadMin: 13,
      storeHandlingMin: 14,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.85)
    },
    {
      id: "nata-vega",
      name: "Nata Vega (Mamak)",
      location: "Mamak / Nata Vega AVM",
      districtType: "AVM",
      googleRating: 4.3,
      roadMin: 19,
      storeHandlingMin: 17,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.70, { "biber-salcasi": 10 })
    },
    {
      id: "harman-mamak",
      name: "Harman (Mamak)",
      location: "Mamak / Harman Mah.",
      districtType: "Konut/Cadde",
      googleRating: 4.1,
      roadMin: 18,
      storeHandlingMin: 13,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.75)
    },
    {
      id: "mamak-samsun-yolu",
      name: "Mamak (Samsun Yolu)",
      location: "Mamak / Samsun Yolu",
      districtType: "Konut/Cadde",
      googleRating: 4.3,
      roadMin: 18,
      storeHandlingMin: 12,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.0)
    },
    {
      id: "ortakoy-ankara",
      name: "Ortaköy Ankara",
      location: "Mamak / Ortaköy",
      districtType: "Konut/Cadde",
      googleRating: 4.4,
      roadMin: 21,
      storeHandlingMin: 11,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.05)
    },
    {
      id: "eryaman-ata-yildiz",
      name: "Eryaman (Ata Yıldız)",
      location: "Etimesgut / Eryaman Ata Yıldız",
      districtType: "Konut/Cadde",
      googleRating: 4.7,
      roadMin: 15,
      storeHandlingMin: 10,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.40)
    },
    {
      id: "eskisehir-yolu-turkuaz-bp",
      name: "Eskişehir Yolu Turkuaz BP",
      location: "Etimesgut / Eskişehir Yolu 24. km",
      districtType: "İş/Ofis",
      googleRating: 4.8,
      roadMin: 12,
      storeHandlingMin: 9,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.55)
    },
    {
      id: "kecioren-yayla",
      name: "Keçiören Yayla",
      location: "Keçiören / Yayla Mah.",
      districtType: "Konut/Cadde",
      googleRating: 4.5,
      roadMin: 15,
      storeHandlingMin: 11,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.15)
    },
    {
      id: "pursaklar-esenboga",
      name: "Pursaklar (Esenboğa Yolu)",
      location: "Pursaklar / Esenboğa Yolu",
      districtType: "İş/Ofis",
      googleRating: 4.3,
      roadMin: 20,
      storeHandlingMin: 12,
      maxStoreMinutes: 15,
      inventory: makeInventory(0.95)
    },
    {
      id: "kahramankazan-istanbul",
      name: "Kahramankazan (İstanbul Yolu)",
      location: "Kahramankazan / İstanbul Yolu",
      districtType: "İş/Ofis",
      googleRating: 4.6,
      roadMin: 14,
      storeHandlingMin: 10,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.30)
    },
    {
      id: "golbasi-nigde",
      name: "Gölbaşı Ankara Niğde Yolu",
      location: "Gölbaşı / Ankara-Niğde Yolu",
      districtType: "Konut/Cadde",
      googleRating: 4.5,
      roadMin: 16,
      storeHandlingMin: 11,
      maxStoreMinutes: 15,
      inventory: makeInventory(1.20)
    }
  ];

  const INITIAL_ORDERS = [
    {
      id: "sip-101",
      branchId: "sogutozu",
      productId: "kasap-kofte",
      quantity: 105,
      carrier: "Köfteci Yusuf Aracı",
      status: "Yolda / Hazırlanıyor",
      createdAtHour: 13
    },
    {
      id: "sip-102",
      branchId: "gimart-avm",
      productId: "ayran",
      quantity: 95,
      carrier: "Köfteci Yusuf Aracı",
      status: "Sıraya Alındı",
      createdAtHour: 13
    },
    {
      id: "sip-103",
      branchId: "celal-bayar",
      productId: "aci-sos",
      quantity: 35,
      carrier: "Dış Nakliye / Tedarikçi",
      status: "Sıraya Alındı",
      createdAtHour: 13
    }
  ];

  global.KY_DATA = {
    DAY_NAMES: DAY_NAMES,
    DAY_PROFILES: DAY_PROFILES,
    DISTRICT_DAY_MULTIPLIERS: DISTRICT_DAY_MULTIPLIERS,
    CATEGORIES: CATEGORIES,
    TRAFFIC_PROFILES: TRAFFIC_PROFILES,
    CARRIER_PROFILES: CARRIER_PROFILES,
    MOBILITY_CURVES: MOBILITY_CURVES,
    PRODUCTS: PRODUCTS,
    INITIAL_BRANCHES: INITIAL_BRANCHES,
    INITIAL_ORDERS: INITIAL_ORDERS
  };
})(window);
