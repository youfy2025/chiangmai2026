// 두 사람이 함께 쓰는 상태(방문 체크, 쇼핑 리스트, 준비 체크 등) 저장소.
// Firebase 설정이 있으면 Realtime Database로 실시간 공유, 없으면 이 기기의 localStorage에 저장.
(function () {
  const LS_KEY = "cm2026-shared";
  const FB_VERSION = "10.12.2";
  const listeners = new Set();
  let state = {};
  let db = null;
  let rootRef = null;
  let status = "local"; // local | connecting | online | offline | error
  let statusMsg = "";

  function lsGet(k, fallback) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  }
  function lsSet(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  }

  state = lsGet(LS_KEY, {}) || {};

  function emit() {
    listeners.forEach((fn) => {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function splitPath(path) {
    return String(path).split("/").filter(Boolean);
  }

  function get(path, fallback) {
    let cur = state;
    for (const p of splitPath(path)) {
      if (cur == null || typeof cur !== "object") return fallback;
      cur = cur[p];
    }
    return cur === undefined || cur === null ? fallback : cur;
  }

  function setLocal(path, value) {
    const parts = splitPath(path);
    let cur = state;
    for (let i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] == null || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    const last = parts[parts.length - 1];
    if (value === null || value === undefined) delete cur[last];
    else cur[last] = value;
    lsSet(LS_KEY, state);
  }

  function set(path, value) {
    setLocal(path, value);
    if (rootRef) {
      rootRef.child(path).set(value === undefined ? null : value).catch((e) => {
        status = "error";
        statusMsg = e && e.message ? e.message : String(e);
        emit();
      });
    }
    emit();
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("스크립트를 불러오지 못했습니다: " + src));
      document.head.appendChild(s);
    });
  }

  async function init() {
    const cfg = (window.APP_CONFIG && window.APP_CONFIG.firebase) || {};
    if (!cfg.apiKey || !cfg.databaseURL) {
      status = "local";
      emit();
      return;
    }
    status = "connecting";
    emit();
    try {
      await loadScript(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app-compat.js`);
      await loadScript(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-database-compat.js`);
      const app = window.firebase.initializeApp(cfg);
      db = window.firebase.database(app);
      const room = String((window.APP_CONFIG && window.APP_CONFIG.roomId) || "chiangmai2026").replace(/[.#$\[\]\/]/g, "_");
      rootRef = db.ref("trips/" + room);

      db.ref(".info/connected").on("value", (snap) => {
        status = snap.val() ? "online" : "offline";
        emit();
      });

      let first = true;
      rootRef.on(
        "value",
        (snap) => {
          const remote = snap.val();
          if (first && remote == null && Object.keys(state).length) {
            // 처음 연결했는데 서버가 비어 있으면, 이 기기에 저장돼 있던 내용을 올린다.
            rootRef.set(state);
          } else {
            state = remote || {};
            lsSet(LS_KEY, state);
          }
          first = false;
          emit();
        },
        (err) => {
          status = "error";
          statusMsg = err && err.message ? err.message : String(err);
          emit();
        }
      );
    } catch (e) {
      status = "error";
      statusMsg = e.message || String(e);
      emit();
    }
  }

  window.Store = {
    get,
    set,
    newId,
    init,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    status() { return { status, message: statusMsg }; },
    // 기기별 설정(환율 등)은 공유하지 않는다
    local: {
      get(k, fb) { return lsGet("cm2026-local-" + k, fb); },
      set(k, v) { lsSet("cm2026-local-" + k, v); }
    }
  };
})();
