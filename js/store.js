/* Shared game state: saved in the browser (localStorage) and synced
   between the host window and the TV window. */
(function () {
  const KEYS = {
    game: "cebulas-trivia:game:v1",
    custom: "cebulas-trivia:custom:v1",
    token: "cebulas-trivia:otdb-token",
    used: "cebulas-trivia:used-backup:v1",
  };
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("cebulas-trivia") : null;

  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const clampInt = (v, min, max, def) => {
    v = parseInt(v, 10);
    return isNaN(v) ? def : Math.min(max, Math.max(min, v));
  };
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function defaultPlanRound() {
    return { source: "online", category: "any", difficulty: window.GAME_DEFAULTS.difficulty || "any", customSet: "", name: "" };
  }

  function defaultState() {
    const d = window.GAME_DEFAULTS;
    return {
      v: 1,
      settings: {
        rounds: d.rounds,
        questionsPerRound: d.questionsPerRound,
        timerSeconds: d.timerSeconds,
        sound: d.sound !== false,
        useTimer: d.useTimer !== false,
        revealMode: ["each", "end"].includes(d.revealMode) ? d.revealMode : "never",
        revealV: 2,
      },
      teams: [],
      plan: Array.from({ length: d.rounds }, defaultPlanRound),
      rounds: [],
      screen: "welcome",
      pos: { round: 0, q: 0 },
      overlayReturn: null,
      review: false,
      timer: { running: false, endsAt: 0, remainingMs: d.timerSeconds * 1000, expired: false },
      updatedAt: Date.now(),
    };
  }

  function fixShape(st) {
    const s = st.settings;
    s.rounds = clampInt(s.rounds, 1, 20, 5);
    s.questionsPerRound = clampInt(s.questionsPerRound, 1, 50, 10);
    s.timerSeconds = clampInt(s.timerSeconds, 5, 600, 30);
    s.useTimer = s.useTimer !== false;
    s.revealMode = ["each", "end", "never"].includes(s.revealMode) ? s.revealMode : "never";
    const n = s.rounds;
    while (st.plan.length < n) st.plan.push(defaultPlanRound());
    st.plan.length = n;
    if (st.rounds.length > n) st.rounds.length = n;
    st.teams.forEach((t) => {
      t.scores = Array.isArray(t.scores) ? t.scores : [];
      while (t.scores.length < n) t.scores.push(null);
      t.scores.length = n;
    });
    if (st.pos.round >= n) st.pos = { round: n - 1, q: 0 };
    return st;
  }

  function normalize(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    const st = Object.assign(base, raw);
    st.settings = Object.assign(defaultState().settings, raw.settings || {});
    if (raw.settings && raw.settings.revealV !== 2) { st.settings.revealMode = "never"; st.settings.revealV = 2; } // new default for older saved games
    st.timer = Object.assign(defaultState().timer, raw.timer || {});
    st.pos = Object.assign({ round: 0, q: 0 }, raw.pos || {});
    st.teams = Array.isArray(raw.teams) ? raw.teams : [];
    st.plan = Array.isArray(raw.plan) ? raw.plan : [];
    st.rounds = Array.isArray(raw.rounds) ? raw.rounds : [];
    return fixShape(st);
  }

  function readJSON(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  const Store = {
    KEYS, uid, clampInt, shuffle, esc, fixShape, defaultState, defaultPlanRound,

    load() { return normalize(readJSON(KEYS.game, null)); },
    save(st) {
      st.updatedAt = Date.now();
      localStorage.setItem(KEYS.game, JSON.stringify(st));
      if (channel) channel.postMessage({ type: "state" });
    },
    subscribe(cb) {
      if (channel) channel.onmessage = () => cb();
      window.addEventListener("storage", (e) => { if (e.key === KEYS.game) cb(); });
    },

    // ---- timer ----
    timerRemaining(st) {
      const t = st.timer;
      return t.running ? Math.max(0, t.endsAt - Date.now()) : Math.max(0, t.remainingMs);
    },
    startTimer(st, seconds) {
      if (!st.settings.useTimer) { st.timer = { running: false, endsAt: 0, remainingMs: 0, expired: false, off: true }; return; }
      const ms = (seconds ?? st.settings.timerSeconds) * 1000;
      st.timer = { running: true, endsAt: Date.now() + ms, remainingMs: ms, expired: false };
    },
    stopTimer(st, ms) {
      st.timer = { running: false, endsAt: 0, remainingMs: ms ?? st.settings.timerSeconds * 1000, expired: false };
    },

    // ---- scores ----
    total(team) { return (team.scores || []).reduce((a, b) => a + (Number(b) || 0), 0); },
    ranked(st) {
      const list = st.teams.map((t) => ({ ...t, total: Store.total(t) })).sort((a, b) => b.total - a.total);
      let rank = 0, prev = null;
      list.forEach((t, i) => { if (t.total !== prev) { rank = i + 1; prev = t.total; } t.rank = rank; });
      return list;
    },

    // ---- custom questions (kept separately, so a new game never deletes them) ----
    loadCustom() { return readJSON(KEYS.custom, []); },
    saveCustom(list) { localStorage.setItem(KEYS.custom, JSON.stringify(list)); },

    // ---- backup questions already used (so the pack doesn't repeat) ----
    usedBackup() { return new Set(readJSON(KEYS.used, [])); },
    markBackupUsed(ids) {
      const s = Store.usedBackup();
      ids.forEach((id) => s.add(id));
      localStorage.setItem(KEYS.used, JSON.stringify([...s]));
    },
    resetBackupUsed() { localStorage.removeItem(KEYS.used); },

    readJSON,
  };

  /* Build a question in the shape the game uses. */
  Store.makeQuestion = function ({ id, text, answer, wrong = [], category = "", difficulty = "", source = "" }) {
    wrong = wrong.map((w) => String(w).trim()).filter(Boolean);
    let type = "open", choices = null;
    const isTF = wrong.length === 1 && ["true", "false"].includes(String(answer).toLowerCase());
    if (isTF) { type = "boolean"; choices = ["True", "False"]; }
    else if (wrong.length) { type = "multiple"; choices = shuffle([answer, ...wrong]); }
    return { id: id || uid(), text, answer, choices, type, category, difficulty, source };
  };

  window.Store = Store;
})();
