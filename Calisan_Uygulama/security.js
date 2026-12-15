(function (global) {
  "use strict";

  var HTML_ESCAPE_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
    "`": "&#96;",
    "/": "&#x2F;"
  };

  var HTML_ESCAPE_RE = /[&<>"'`/]/g;
  var DAY_NAMES = Object.freeze([
    "Pazartesi",
    "Salı",
    "Çarşamba",
    "Perşembe",
    "Cuma",
    "Cumartesi",
    "Pazar"
  ]);
  var DANGEROUS_KEYS = {
    "__proto__": true,
    "constructor": true,
    "prototype": true
  };
  var MAX_BRANCH_AUTH_ATTEMPTS = 3;
  var BRANCH_AUTH_LOCK_MS = 15000;
  var BRANCH_ACCESS_CODES = {
    "maltepe": "4101",
    "celal-bayar": "4102",
    "sogutozu": "4103",
    "oran": "4104",
    "birlik-365": "4105",
    "podium-avm": "4106",
    "gimart-avm": "4107",
    "inonu-batikent": "4108",
    "iskitler-altindag": "4109",
    "nata-vega": "4110",
    "harman-mamak": "4111",
    "mamak-samsun-yolu": "4112",
    "ortakoy-ankara": "4113",
    "eryaman-ata-yildiz": "4114",
    "eskisehir-yolu-turkuaz-bp": "4115",
    "kecioren-yayla": "4116",
    "pursaklar-esenboga": "4117",
    "kahramankazan-istanbul": "4118",
    "golbasi-nigde": "4119"
  };
  var branchAuthAttempts = {};

  /**
   * Escapes dynamic text for safe HTML / attribute interpolation.
   */
  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    var text;
    try {
      text = String(str);
    } catch (e) {
      return "";
    }
    return text.replace(HTML_ESCAPE_RE, function (ch) {
      return HTML_ESCAPE_MAP[ch] || ch;
    });
  }

  /**
   * Validates and clamps an integer within [min, max].
   * Rejects NaN, Infinity, booleans, empty strings, and non-numeric values.
   */
  function sanitizeInt(val, min, max, fallback) {
    var lo = typeof min === "number" && Number.isFinite(min) ? Math.ceil(min) : 0;
    var hi = typeof max === "number" && Number.isFinite(max) ? Math.floor(max) : Number.MAX_SAFE_INTEGER;
    if (lo > hi) {
      var tmp = lo;
      lo = hi;
      hi = tmp;
    }

    var fb = typeof fallback === "number" && Number.isFinite(fallback)
      ? Math.round(fallback)
      : lo;
    if (fb < lo) fb = lo;
    if (fb > hi) fb = hi;

    if (val === null || val === undefined || typeof val === "boolean" || typeof val === "object") {
      return fb;
    }

    var num;
    if (typeof val === "number") {
      num = val;
    } else if (typeof val === "string") {
      var trimmed = val.trim();
      if (!trimmed) return fb;
      num = Number(trimmed);
    } else {
      return fb;
    }

    if (!Number.isFinite(num)) return fb;

    var rounded = Math.round(num);
    if (rounded < lo) return lo;
    if (rounded > hi) return hi;
    return rounded;
  }

  /**
   * Validates and clamps a finite floating-point number within [min, max].
   */
  function sanitizeNumber(val, min, max, fallback) {
    var lo = typeof min === "number" && Number.isFinite(min) ? min : 0;
    var hi = typeof max === "number" && Number.isFinite(max) ? max : Number.MAX_SAFE_INTEGER;
    if (lo > hi) {
      var tmp = lo;
      lo = hi;
      hi = tmp;
    }

    var fb = typeof fallback === "number" && Number.isFinite(fallback) ? fallback : lo;
    if (fb < lo) fb = lo;
    if (fb > hi) fb = hi;

    if (val === null || val === undefined || typeof val === "boolean" || typeof val === "object") {
      return fb;
    }

    var num = typeof val === "number" ? val : (typeof val === "string" && val.trim() ? Number(val.trim()) : NaN);
    if (!Number.isFinite(num)) return fb;
    if (num < lo) return lo;
    if (num > hi) return hi;
    return num;
  }

  /**
   * Ensures a value belongs to an explicit whitelist.
   */
  function sanitizeChoice(val, allowedList, fallback) {
    if (!Array.isArray(allowedList) || allowedList.length === 0) {
      return fallback;
    }
    for (var i = 0; i < allowedList.length; i++) {
      if (val === allowedList[i]) {
        return val;
      }
    }
    if (fallback !== undefined) {
      return fallback;
    }
    return allowedList[0];
  }

  /**
   * Validates a Turkish day name against DAY_NAMES whitelist (Pazartesi..Pazar).
   */
  function sanitizeDay(val, fallback) {
    var safeFallback = sanitizeChoice(
      typeof fallback === "string" ? fallback.trim() : fallback,
      DAY_NAMES,
      "Pazartesi"
    );
    if (typeof val !== "string") {
      return safeFallback;
    }
    return sanitizeChoice(val.trim(), DAY_NAMES, safeFallback);
  }

  /**
   * Checks whether an identifier is safe for DOM data-* lookups.
   */
  function isSafeId(val) {
    return typeof val === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(val);
  }

  /**
   * Validates a local relative asset path under assets/ (compatible with CSP img-src 'self' data:).
   * Rejects path traversal (..), external URLs, and script/html schemes.
   */
  function sanitizeLocalAssetPath(path, fallback) {
    var fb = typeof fallback === "string" ? fallback : "";
    if (typeof path !== "string") return fb;
    var trimmed = path.trim();
    if (!trimmed || trimmed.indexOf("..") !== -1) return fb;
    if (/^assets\/[a-zA-Z0-9_.-]+\.(png|jpe?g|webp)$/i.test(trimmed)) {
      return trimmed;
    }
    return fb;
  }

  function getStorage() {
    try {
      if (typeof global.localStorage === "undefined" || global.localStorage === null) {
        return null;
      }
      var probeKey = "__ky_sec_probe__";
      global.localStorage.setItem(probeKey, "1");
      global.localStorage.removeItem(probeKey);
      return global.localStorage;
    } catch (e) {
      return null;
    }
  }

  function stripDangerousKeys(node, depth) {
    if (depth > 20) return null;
    if (node === null || typeof node !== "object") return node;

    if (Array.isArray(node)) {
      var arr = [];
      for (var i = 0; i < node.length; i++) {
        arr.push(stripDangerousKeys(node[i], depth + 1));
      }
      return arr;
    }

    var clean = {};
    var keys = Object.keys(node);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (DANGEROUS_KEYS[key]) continue;
      clean[key] = stripDangerousKeys(node[key], depth + 1);
    }
    return clean;
  }

  /**
   * Saves JSON-serializable state to localStorage with error protection.
   * Returns true on success, false on invalid key/payload or storage failure.
   */
  function saveState(key, payload) {
    if (typeof key !== "string" || !key.trim() || payload === undefined) {
      return false;
    }
    var storage = getStorage();
    if (!storage) return false;

    try {
      var envelope = {
        v: 1,
        savedAt: Date.now(),
        data: payload
      };
      var serialized = JSON.stringify(envelope);
      if (typeof serialized !== "string" || serialized.length > 2 * 1024 * 1024) {
        return false;
      }
      storage.setItem(key, serialized);
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Loads state from localStorage, strips prototype-pollution keys,
   * and validates via optional validator(data).
   * Validator may return boolean (true => returns data, false => null)
   * or a sanitized object/value (truthy => returns it, null/false/undefined => null).
   */
  function loadState(key, validator) {
    if (typeof key !== "string" || !key.trim()) {
      return null;
    }
    var storage = getStorage();
    if (!storage) return null;

    var raw;
    try {
      raw = storage.getItem(key);
    } catch (e) {
      return null;
    }
    if (typeof raw !== "string" || !raw) {
      return null;
    }

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      clearState(key);
      return null;
    }

    var safeParsed = stripDangerousKeys(parsed, 0);
    var payload =
      safeParsed &&
      typeof safeParsed === "object" &&
      !Array.isArray(safeParsed) &&
      safeParsed.v === 1 &&
      Object.prototype.hasOwnProperty.call(safeParsed, "data")
        ? safeParsed.data
        : safeParsed;

    if (typeof validator !== "function") {
      return payload;
    }

    try {
      var result = validator(payload);
      if (result === true) return payload;
      if (result === false || result === null || result === undefined) return null;
      return result;
    } catch (e) {
      return null;
    }
  }

  /**
   * Constant-time string comparison to avoid timing leaks on verification codes.
   */
  function constantTimeEqual(a, b) {
    var lenA = a.length;
    var lenB = b.length;
    var maxLen = Math.max(lenA, lenB, 4);
    var diff = lenA ^ lenB;
    for (var i = 0; i < maxLen; i++) {
      var ca = i < lenA ? a.charCodeAt(i) : 0;
      var cb = i < lenB ? b.charCodeAt(i) : 0;
      diff |= (ca ^ cb);
    }
    return diff === 0;
  }

  function isKnownBranchId(branchId) {
    return isSafeId(branchId) && Object.prototype.hasOwnProperty.call(BRANCH_ACCESS_CODES, branchId);
  }

  /**
   * Returns current lockout and remaining attempts info for a branch.
   */
  function getBranchLockStatus(branchId) {
    if (!isKnownBranchId(branchId)) {
      return { locked: false, waitSec: 0, remainingAttempts: 0 };
    }
    var rec = branchAuthAttempts[branchId];
    if (!rec) {
      return { locked: false, waitSec: 0, remainingAttempts: MAX_BRANCH_AUTH_ATTEMPTS };
    }
    var now = Date.now();
    if (rec.lockedUntil > now) {
      return {
        locked: true,
        waitSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
        remainingAttempts: 0
      };
    }
    if (rec.lockedUntil > 0 && rec.lockedUntil <= now) {
      rec.failures = 0;
      rec.lockedUntil = 0;
    }
    return {
      locked: false,
      waitSec: 0,
      remainingAttempts: Math.max(0, MAX_BRANCH_AUTH_ATTEMPTS - rec.failures)
    };
  }

  /**
   * Verifies a 4-digit access code for a branch using constant-time comparison
   * and enforces a 15s lockout after 3 failed attempts.
   * Returns { ok, locked, waitSec, remainingAttempts }.
   */
  function verifyBranchCode(branchId, code) {
    if (!isKnownBranchId(branchId)) {
      return { ok: false, locked: false, waitSec: 0, remainingAttempts: 0 };
    }

    var now = Date.now();
    var rec = branchAuthAttempts[branchId] || { failures: 0, lockedUntil: 0 };

    if (rec.lockedUntil > now) {
      return {
        ok: false,
        locked: true,
        waitSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
        remainingAttempts: 0
      };
    }

    if (rec.lockedUntil > 0 && rec.lockedUntil <= now) {
      rec.failures = 0;
      rec.lockedUntil = 0;
    }

    var normalized = "";
    if (typeof code === "string") {
      normalized = code.trim();
    } else if (typeof code === "number" && Number.isFinite(code)) {
      normalized = String(Math.trunc(code));
    }

    var expected = BRANCH_ACCESS_CODES[branchId];
    var isFourDigits = /^\d{4}$/.test(normalized);
    var isMatch = constantTimeEqual(normalized, expected) && isFourDigits;

    if (isMatch) {
      branchAuthAttempts[branchId] = { failures: 0, lockedUntil: 0 };
      return {
        ok: true,
        locked: false,
        waitSec: 0,
        remainingAttempts: MAX_BRANCH_AUTH_ATTEMPTS
      };
    }

    rec.failures += 1;
    if (rec.failures >= MAX_BRANCH_AUTH_ATTEMPTS) {
      rec.lockedUntil = now + BRANCH_AUTH_LOCK_MS;
      branchAuthAttempts[branchId] = rec;
      return {
        ok: false,
        locked: true,
        waitSec: Math.ceil(BRANCH_AUTH_LOCK_MS / 1000),
        remainingAttempts: 0
      };
    }

    branchAuthAttempts[branchId] = rec;
    return {
      ok: false,
      locked: false,
      waitSec: 0,
      remainingAttempts: Math.max(0, MAX_BRANCH_AUTH_ATTEMPTS - rec.failures)
    };
  }

  /**
   * Resets in-memory branch auth attempt counters (used on full state reset).
   */
  function resetBranchAuthLocks() {
    branchAuthAttempts = {};
    return true;
  }

  /**
   * Safely removes a persisted key from localStorage.
   */
  function clearState(key) {
    if (typeof key !== "string" || !key.trim()) {
      return false;
    }
    try {
      if (typeof global.localStorage !== "undefined" && global.localStorage !== null) {
        global.localStorage.removeItem(key);
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  global.KY_SECURITY = Object.freeze({
    DAY_NAMES: DAY_NAMES,
    escapeHtml: escapeHtml,
    sanitizeInt: sanitizeInt,
    sanitizeNumber: sanitizeNumber,
    sanitizeChoice: sanitizeChoice,
    sanitizeDay: sanitizeDay,
    isSafeId: isSafeId,
    sanitizeLocalAssetPath: sanitizeLocalAssetPath,
    isKnownBranchId: isKnownBranchId,
    getBranchLockStatus: getBranchLockStatus,
    verifyBranchCode: verifyBranchCode,
    resetBranchAuthLocks: resetBranchAuthLocks,
    saveState: saveState,
    loadState: loadState,
    clearState: clearState
  });
})(window);
