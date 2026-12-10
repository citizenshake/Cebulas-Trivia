/* Where questions come from: the Open Trivia Database (online),
   the built-in backup pack (offline), and the host's own questions. */
(function () {
  const OTDB_CATEGORIES = [
    [9, "General Knowledge"], [10, "Books"], [11, "Film"], [12, "Music"], [13, "Musicals & Theatre"],
    [14, "Television"], [15, "Video Games"], [16, "Board Games"], [17, "Science & Nature"], [18, "Computers"],
    [19, "Mathematics"], [20, "Mythology"], [21, "Sports"], [22, "Geography"], [23, "History"],
    [24, "Politics"], [25, "Art"], [26, "Celebrities"], [27, "Animals"], [28, "Vehicles"],
    [29, "Comics"], [30, "Gadgets"], [31, "Anime & Manga"], [32, "Cartoons & Animation"],
  ];
  // Which backup-pack section to use when an online category can't be reached.
  const OTDB_TO_BACKUP = {
    9: "general", 10: "general", 11: "film", 12: "music", 13: "music", 14: "tv", 15: "general", 16: "general",
    17: "science", 18: "science", 19: "science", 20: "history", 21: "sports", 22: "geography", 23: "history",
    24: "history", 25: "general", 26: "film", 27: "animals", 28: "general", 29: "film", 30: "science", 31: "tv", 32: "tv",
  };
  const DIFF = { e: "easy", m: "medium", h: "hard" };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------- Open Trivia Database ---------------- */
  const OTDB = {
    base: "https://opentdb.com/",
    lastCall: 0,
    async getJSON(url) {
      // The API allows one request every 5 seconds per internet connection.
      // Network hiccups and "too many requests" answers are retried a few times.
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt++) {
        const wait = 6000 - (Date.now() - OTDB.lastCall);
        if (wait > 0) await sleep(wait);
        OTDB.lastCall = Date.now();
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 15000);
        try {
          const r = await fetch(url, { signal: ctrl.signal });
          if (r.status === 429) { lastErr = new Error("too many requests (429)"); continue; }
          if (!r.ok) throw new Error("HTTP " + r.status);
          return await r.json();
        } catch (e) {
          lastErr = e.name === "AbortError" ? new Error("timed out") : e;
          console.warn("[Open Trivia DB] attempt " + (attempt + 1) + " failed:", lastErr.message, url);
          if (attempt >= 1) break; // network problems: try twice, then use the backup pack
        } finally {
          clearTimeout(t);
        }
      }
      throw lastErr || new Error("no answer");
    },
    async token(forceNew) {
      const saved = Store.readJSON(Store.KEYS.token, null);
      // Tokens expire after 6 hours without use.
      if (!forceNew && saved && saved.token && Date.now() - saved.lastUsed < 5.5 * 3600 * 1000) return saved.token;
      const data = await OTDB.getJSON(OTDB.base + "api_token.php?command=request");
      if (data.response_code !== 0 || !data.token) return null;
      localStorage.setItem(Store.KEYS.token, JSON.stringify({ token: data.token, lastUsed: Date.now() }));
      return data.token;
    },
    touchToken(token) {
      if (token) localStorage.setItem(Store.KEYS.token, JSON.stringify({ token, lastUsed: Date.now() }));
    },
    async resetToken(token) {
      await OTDB.getJSON(OTDB.base + "api_token.php?command=reset&token=" + encodeURIComponent(token));
    },
    decode(s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    },
    async fetch(amount, category, difficulty) {
      let token = await OTDB.token(false); // if the internet is down this throws, and we fall back right away
      let diff = difficulty;
      for (let attempt = 0; attempt < 6; attempt++) {
        let url = OTDB.base + "api.php?encode=url3986&amount=" + Math.min(50, amount);
        if (category && category !== "any") url += "&category=" + category;
        if (diff && diff !== "any") url += "&difficulty=" + diff;
        if (token) url += "&token=" + token;
        const data = await OTDB.getJSON(url);
        switch (data.response_code) {
          case 0:
            OTDB.touchToken(token);
            return data.results.map((r) =>
              Store.makeQuestion({
                text: OTDB.decode(r.question),
                answer: OTDB.decode(r.correct_answer),
                wrong: r.incorrect_answers.map(OTDB.decode),
                category: OTDB.decode(r.category).replace(/^(Entertainment|Science): /, ""),
                difficulty: r.difficulty,
                source: "online",
              })
            );
          case 1: // not enough questions at that difficulty
            if (diff !== "any") { diff = "any"; continue; }
            return [];
          case 3: // token not found
            token = await OTDB.token(true);
            continue;
          case 4: // every question in this category has been used: start over
            if (token) await OTDB.resetToken(token);
            continue;
          case 5: // too many requests: wait and retry
            OTDB.lastCall = Date.now();
            continue;
          default:
            throw new Error("Open Trivia DB error " + data.response_code);
        }
      }
      throw new Error("Open Trivia DB did not answer");
    },
  };

  /* ---------------- Built-in backup pack ---------------- */
  function allBackup() {
    const out = [];
    for (const [key, sec] of Object.entries(window.BACKUP_PACK)) {
      sec.q.forEach((row, i) => {
        const [d, text, answer, ...wrong] = row;
        out.push({ id: "bk-" + key + "-" + i, key, catName: sec.name, d, text, answer, wrong });
      });
    }
    return out;
  }

  /* Pick n backup questions, preferring the requested section and difficulty,
     and skipping ones already used (this game or earlier nights). */
  function pickBackup(n, key, difficulty, excludeIds) {
    const exclude = new Set(excludeIds || []);
    let used = Store.usedBackup();
    let pool = allBackup().filter((q) => !exclude.has(q.id));
    let fresh = pool.filter((q) => !used.has(q.id));
    if (fresh.length < n) { Store.resetBackupUsed(); used = new Set(); fresh = pool; } // pack used up: start over
    const want = difficulty && difficulty !== "any" ? difficulty[0] : null;
    const tiers = [
      (q) => (!key || key === "any" || q.key === key) && (!want || q.d === want),
      (q) => !key || key === "any" || q.key === key,
      (q) => q.key !== "pa" || key === "pa",
      () => true,
    ];
    const picked = [];
    const ids = new Set();
    for (const test of tiers) {
      const cand = Store.shuffle(fresh.filter((q) => test(q) && !ids.has(q.id)));
      for (const q of cand) {
        if (picked.length >= n) break;
        picked.push(q); ids.add(q.id);
      }
      if (picked.length >= n) break;
    }
    Store.markBackupUsed(picked.map((q) => q.id));
    return picked.map((q) =>
      Store.makeQuestion({ id: q.id, text: q.text, answer: q.answer, wrong: q.wrong, category: q.catName, difficulty: DIFF[q.d], source: "backup" })
    );
  }

  function customSets() {
    const names = new Set(Store.loadCustom().map((q) => q.set || "My questions"));
    return [...names];
  }

  function roundName(plan) {
    if (plan.name) return plan.name;
    if (plan.source === "custom") return plan.customSet || "Our Questions";
    if (plan.source === "backup") return plan.category === "any" ? "Mixed Bag" : (window.BACKUP_PACK[plan.category] || {}).name || "Mixed Bag";
    if (plan.category === "any") return "Mixed Bag";
    const c = OTDB_CATEGORIES.find(([id]) => String(id) === String(plan.category));
    return c ? c[1] : "Mixed Bag";
  }

  /* Get questions for one round. Never fails: falls back to the backup pack. */
  async function buildRound(plan, count, excludeIds, opts = {}) {
    let questions = [];
    let note = "";
    if (plan.source === "custom") {
      const set = plan.customSet || "My questions";
      const mine = Store.loadCustom().filter((q) => (q.set || "My questions") === set);
      questions = mine.slice(0, count).map((q) =>
        Store.makeQuestion({ text: q.text, answer: q.answer, wrong: q.wrong || [], category: set, difficulty: "", source: "custom" })
      );
      note = `${questions.length} of your own questions`;
      if (questions.length < count) note += ` (only ${questions.length} in "${set}", so this round is shorter)`;
    } else if (plan.source === "backup") {
      questions = pickBackup(count, plan.category, plan.difficulty, excludeIds);
      note = `${questions.length} from the built-in pack`;
    } else {
      let online = [];
      let reached = false;
      let failReason = opts.skipOnline ? "offline" : "";
      if (!opts.skipOnline) {
        try {
          online = await OTDB.fetch(count, plan.category, plan.difficulty);
          reached = true;
        } catch (e) {
          failReason = e && e.message ? e.message : String(e);
          console.warn("[Open Trivia DB] round fell back to built-in pack:", failReason);
          opts.onOffline && opts.onOffline(e);
        }
      }
      const seen = new Set(excludeIds || []);
      online = online.filter((q) => !seen.has(q.text)).slice(0, count);
      const key = plan.category === "any" ? "any" : OTDB_TO_BACKUP[plan.category] || "general";
      const backup = online.length < count ? pickBackup(count - online.length, key, plan.difficulty, excludeIds) : [];
      questions = online.concat(backup);
      if (!backup.length) note = `${online.length} from Open Trivia DB`;
      else if (!online.length) note = `${backup.length} from the built-in pack` + (reached ? "" : ` (couldn't reach Open Trivia DB${failReason ? ": " + failReason : ""})`);
      else note = `${online.length} online + ${backup.length} from the built-in pack`;
    }
    return { name: roundName(plan), questions, note, preparedAt: Date.now() };
  }

  window.Questions = { OTDB, OTDB_CATEGORIES, OTDB_TO_BACKUP, pickBackup, buildRound, roundName, customSets, allBackup };
})();
