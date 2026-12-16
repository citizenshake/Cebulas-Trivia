/* Host control screen. */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = Store.esc;
  let S = Store.load();

  function commit() { Store.save(S); Remote.broadcast(); }

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  /* ---------------- tabs ---------------- */
  const tabs = [...document.querySelectorAll("#tabs button")];
  function showTab(name) {
    tabs.forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("active", s.id === "tab-" + name));
    sessionStorage.setItem("cebulas-host-tab", name);
    renderTab(name);
  }
  tabs.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  function activeTab() { return (tabs.find((b) => b.classList.contains("active")) || {}).dataset?.tab; }
  function renderTab(name) {
    ({ setup: renderSetup, rounds: renderRounds, play: renderPlay, scores: renderScores, custom: renderCustom }[name] || (() => {}))();
  }

  /* ---------------- TV window ---------------- */
  $("openTv").addEventListener("click", () => {
    const w = window.open("tv.html", "cebulas-tv", "popup,width=1280,height=720");
    if (!w) toast("Your browser blocked the pop-up. Allow pop-ups for this site and try again.");
    else toast("TV screen opened. Drag it onto the TV and press F for full screen.");
  });

  /* ---------------- separate TV device (room code) ---------------- */
  const STATUS = {
    starting: ["Starting…", ""],
    waiting: ["Waiting for the TV to connect", "warn"],
    connected: ["✓ TV connected", "ok"],
    problem: ["Connection problem. Retrying…", "warn"],
  };
  let remoteRunning = null;
  function applyRemote() {
    const want = S.settings.tvMode === "remote";
    if (want && !S.settings.roomCode) { S.settings.roomCode = Remote.newCode(); Store.save(S); }
    $("setTvMode").value = want ? "remote" : "local";
    $("remoteBox").classList.toggle("hidden", !want);
    $("tvModeHelp").classList.toggle("hidden", want);
    $("roomCode").textContent = S.settings.roomCode || "";
    $("tvUrl").textContent = location.href.replace(/[?#].*$/, "").replace(/index\.html$/, "") + "tv.html";
    $("tvLink").classList.toggle("hidden", !want);
    if (want && remoteRunning !== S.settings.roomCode) {
      Remote.stopHost();
      remoteRunning = S.settings.roomCode;
      Remote.startHost(remoteRunning, () => S, (st, n) => {
        const [text, cls] = STATUS[st] || STATUS.starting;
        $("remoteStatus").textContent = text + (n > 1 ? ` (${n} screens)` : "");
        $("remoteStatus").className = "badge " + cls;
        $("tvLink").textContent = "📺 Room " + remoteRunning + (st === "connected" ? " ✓" : " …");
        $("tvLink").className = "net " + (st === "connected" ? "on" : "off");
      });
    } else if (!want && remoteRunning) {
      Remote.stopHost();
      remoteRunning = null;
    }
  }
  $("setTvMode").addEventListener("change", () => {
    S.settings.tvMode = $("setTvMode").value;
    commit();
    applyRemote();
  });
  $("newRoom").addEventListener("click", () => {
    if (!confirm("Get a new room code? The TV will need to connect again with the new code.")) return;
    S.settings.roomCode = Remote.newCode();
    commit();
    applyRemote();
  });

  /* ---------------- printing ---------------- */
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-print]");
    if (!b) return;
    const url = "print.html?mode=" + b.dataset.print;
    const w = window.open(url, "_blank");
    if (!w) location.href = url;
  });

  /* ---------------- network status ---------------- */
  function renderNet() {
    const on = navigator.onLine;
    $("netStatus").textContent = on ? "● Online" : "● Offline: using built-in questions";
    $("netStatus").className = "net " + (on ? "on" : "off");
  }
  window.addEventListener("online", renderNet);
  window.addEventListener("offline", renderNet);

  /* ================= SETUP ================= */
  $("teamForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("teamName").value.trim();
    if (!name) return;
    if (S.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) { toast(`There's already a team called "${name}".`); return; }
    S.teams.push({ id: Store.uid(), name, scores: Array(S.settings.rounds).fill(null) });
    commit();
    $("teamName").value = "";
    renderSetup();
  });

  function renderSetup() {
    $("teamList").innerHTML = S.teams.map((t, i) => `
      <li><span class="team-num">${i + 1}</span>
        <input type="text" value="${esc(t.name)}" data-team="${t.id}" maxlength="40" aria-label="Team name">
        <button class="btn btn-sm btn-ghost" data-remove="${t.id}" title="Remove team">✕</button></li>`).join("");
    $("teamCount").textContent = S.teams.length ? `${S.teams.length} team${S.teams.length === 1 ? "" : "s"}` : "No teams yet. Add them as people arrive.";
    $("setRounds").value = S.settings.rounds;
    $("setQpr").value = S.settings.questionsPerRound;
    $("setTimer").value = S.settings.timerSeconds;
    $("setSound").checked = S.settings.sound;
    $("setUseTimer").value = S.settings.useTimer ? "on" : "off";
    $("setReveal").value = S.settings.revealMode;
    $("setTimerWrap").classList.toggle("hidden", !S.settings.useTimer);
    applyRemote();
  }
  $("teamList").addEventListener("input", (e) => {
    const id = e.target.dataset.team;
    if (!id) return;
    const t = S.teams.find((x) => x.id === id);
    t.name = e.target.value.trim() || t.name;
    commit();
  });
  $("teamList").addEventListener("click", (e) => {
    const id = e.target.dataset.remove;
    if (!id) return;
    const t = S.teams.find((x) => x.id === id);
    if (!confirm(`Remove team "${t.name}" and its scores?`)) return;
    S.teams = S.teams.filter((x) => x.id !== id);
    commit();
    renderSetup();
  });
  function onSetting(id, key, min, max) {
    $(id).addEventListener("change", () => {
      S.settings[key] = Store.clampInt($(id).value, min, max, S.settings[key]);
      Store.fixShape(S);
      if (key === "timerSeconds" && !S.timer.running && S.screen !== "question") Store.stopTimer(S);
      commit();
      renderSetup();
    });
  }
  onSetting("setRounds", "rounds", 1, 20);
  onSetting("setQpr", "questionsPerRound", 1, 50);
  onSetting("setTimer", "timerSeconds", 5, 600);
  $("setSound").addEventListener("change", () => { S.settings.sound = $("setSound").checked; commit(); });
  $("setUseTimer").addEventListener("change", () => {
    S.settings.useTimer = $("setUseTimer").value === "on";
    if (S.screen === "question") Store.startTimer(S); else Store.stopTimer(S);
    commit();
    renderSetup();
  });
  $("setReveal").addEventListener("change", () => { S.settings.revealMode = $("setReveal").value; commit(); renderSetup(); });

  $("newGameKeep").addEventListener("click", () => {
    if (!confirm("Start a new game? Scores and this game's questions will be cleared. Team names stay.")) return;
    const fresh = Store.defaultState();
    fresh.settings = S.settings;
    fresh.plan = S.plan;
    fresh.teams = S.teams.map((t) => ({ ...t, scores: [] }));
    S = Store.fixShape(fresh);
    Store.stopTimer(S);
    commit();
    renderAll();
    toast("New game ready. Go to Rounds and press “Get questions”.");
  });
  $("clearAll").addEventListener("click", () => {
    if (!confirm("Clear everything (teams, scores, rounds, settings)? Your own questions are kept.")) return;
    S = Store.defaultState();
    commit();
    renderAll();
    toast("Everything cleared.");
  });

  /* ================= ROUNDS ================= */
  const DIFFS = [["any", "Any difficulty"], ["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]];
  const SOURCES = [["online", "Online trivia (Open Trivia DB)"], ["backup", "Built-in pack (works offline)"], ["custom", "My questions"]];

  function planKey(i) {
    const p = S.plan[i];
    return JSON.stringify([p.source, p.category, p.difficulty, p.customSet, p.source === "custom" ? 0 : S.settings.questionsPerRound]);
  }
  function roundIsStale(i) { return S.rounds[i] && S.rounds[i].planKey !== planKey(i); }

  function categoryOptions(p) {
    if (p.source === "custom") {
      const sets = Questions.customSets();
      if (!sets.length) return `<option value="">(add questions on “My questions” first)</option>`;
      return sets.map((s) => `<option value="${esc(s)}" ${s === p.customSet ? "selected" : ""}>${esc(s)}</option>`).join("");
    }
    const list = p.source === "backup"
      ? Object.entries(window.BACKUP_PACK).map(([k, v]) => [k, v.name])
      : Questions.OTDB_CATEGORIES;
    return [["any", "Any category (mixed)"], ...list]
      .map(([v, n]) => `<option value="${v}" ${String(v) === String(p.category) ? "selected" : ""}>${esc(n)}</option>`).join("");
  }

  function renderRounds() {
    $("roundPlan").innerHTML = S.plan.map((p, i) => {
      const r = S.rounds[i];
      const stale = roundIsStale(i);
      let status = `<span class="badge">Not loaded yet</span>`;
      if (r && stale) status = `<span class="badge warn">Changed: press Get</span>`;
      else if (r) status = `<span class="badge ok">✓ ${esc(r.note)}</span>`;
      const qs = r ? `<details class="q-peek"><summary>See the ${r.questions.length} questions &amp; answers</summary><ol>${r.questions.map((q) =>
        `<li>${esc(q.text)} <b class="ans">→ ${esc(q.answer)}</b></li>`).join("")}</ol></details>` : "";
      return `<div class="plan-row" data-i="${i}">
        <div class="plan-num heading">${i + 1}</div>
        <div class="plan-fields">
          <input type="text" data-f="name" value="${esc(p.name)}" placeholder="${esc(Questions.roundName({ ...p, name: "" }))}" maxlength="40" aria-label="Round name">
          <select data-f="source">${SOURCES.map(([v, n]) => `<option value="${v}" ${v === p.source ? "selected" : ""}>${n}</option>`).join("")}</select>
          <select data-f="${p.source === "custom" ? "customSet" : "category"}">${categoryOptions(p)}</select>
          <select data-f="difficulty" ${p.source === "custom" ? "disabled" : ""}>${DIFFS.map(([v, n]) => `<option value="${v}" ${v === p.difficulty ? "selected" : ""}>${n}</option>`).join("")}</select>
          <button class="btn btn-sm" data-prep="${i}" type="button">${r ? "↻ New questions" : "⬇ Get"}</button>
        </div>
        <div class="plan-status">${status}${qs}</div>
      </div>`;
    }).join("");
  }

  $("roundPlan").addEventListener("change", (e) => {
    const row = e.target.closest(".plan-row");
    const f = e.target.dataset.f;
    if (!row || !f) return;
    const i = +row.dataset.i;
    const p = S.plan[i];
    p[f] = e.target.value;
    if (f === "source") {
      p.category = "any";
      p.customSet = p.source === "custom" ? Questions.customSets()[0] || "" : "";
    }
    if (f === "name" && S.rounds[i]) S.rounds[i].name = Questions.roundName(p);
    commit();
    renderRounds();
  });
  $("roundPlan").addEventListener("click", (e) => {
    const i = e.target.dataset.prep;
    if (i != null) prepare([+i]);
  });
  $("prepAll").addEventListener("click", () => prepare(S.plan.map((_, i) => i)));

  let preparing = false;
  async function prepare(indexes) {
    if (preparing) return;
    preparing = true;
    const box = $("prepStatus");
    box.classList.remove("hidden");
    $("prepAll").disabled = true;
    let skipOnline = !navigator.onLine;
    let failures = 0;
    let usedBackup = false;
    try {
      for (let k = 0; k < indexes.length; k++) {
        const i = indexes[k];
        box.innerHTML = `<span class="spinner"></span> Getting questions for round ${i + 1} (${k + 1} of ${indexes.length})… <span class="muted">Online questions take about 5 seconds per round.</span>`;
        let failed = false;
        await buildInto(i, { skipOnline, onOffline: () => { failed = true; } });
        // Only give up on the internet after two rounds in a row fail.
        failures = failed ? failures + 1 : 0;
        if (failures >= 2) skipOnline = true;
        if (failed) usedBackup = true;
        renderRounds();
      }
      box.innerHTML = skipOnline || usedBackup
        ? "✓ Done. Couldn't reach Open Trivia DB for some rounds, so the built-in pack was used there. Press ↻ New questions on a round to try again."
        : "✓ All set! Questions are saved and ready.";
    } finally {
      preparing = false;
      $("prepAll").disabled = false;
      renderPlay();
    }
  }

  async function buildInto(i, opts) {
    const exclude = [];
    S.rounds.forEach((r, j) => { if (r && j !== i) r.questions.forEach((q) => exclude.push(q.id, q.text)); });
    const round = await Questions.buildRound(S.plan[i], S.settings.questionsPerRound, exclude, opts || {});
    S = Store.load(); // pick up anything that changed while we waited
    round.planKey = planKey(i);
    while (S.rounds.length < i) S.rounds.push(null);
    S.rounds[i] = round;
    if (S.pos.round === i && S.pos.q >= round.questions.length) S.pos.q = 0;
    commit();
    return round;
  }

  /* ================= PLAY ================= */
  const cur = () => S.rounds[S.pos.round];
  const curQ = () => cur() && cur().questions[S.pos.q];
  const lastRound = () => S.pos.round >= S.settings.rounds - 1;

  function showQuestion(r, q) {
    S.pos = { round: r, q };
    S.screen = "question";
    S.overlayReturn = null;
    S.review = false;
    Store.startTimer(S);
  }

  async function ensureRound(r) {
    if (S.rounds[r] && S.rounds[r].questions.length) return true;
    toast(`Getting questions for round ${r + 1}…`);
    $("nextBtn").disabled = true;
    try { await buildInto(r, { skipOnline: !navigator.onLine }); }
    finally { $("nextBtn").disabled = false; }
    return !!(S.rounds[r] && S.rounds[r].questions.length);
  }

  function closeOverlay() {
    const back = S.overlayReturn;
    S.screen = back.screen;
    S.overlayReturn = null;
    // the countdown was running when the overlay opened: carry on where it stopped
    if (back.resume && S.screen === "question" && S.timer.remainingMs > 0) { S.timer.endsAt = Date.now() + S.timer.remainingMs; S.timer.running = true; }
    done();
  }

  async function advance() {
    if (S.overlayReturn) return closeOverlay();
    const r = S.pos.round, q = S.pos.q;
    switch (S.screen) {
      case "welcome":
        if (!(await ensureRound(r))) return toast("This round has no questions. Check the Rounds tab.");
        S.pos = { round: r, q: 0 }; S.screen = "roundIntro"; Store.stopTimer(S); break;
      case "roundIntro":
        showQuestion(r, 0); break;
      case "question":
        if (S.review) { S.screen = "answer"; Store.stopTimer(S, 0); break; } // swapped in during the answer review
        if (S.settings.revealMode === "never") {
          if (q + 1 < cur().questions.length) showQuestion(r, q + 1);
          else { S.screen = "roundEnd"; Store.stopTimer(S); }
        } else if (S.settings.revealMode === "end") {
          if (q + 1 < cur().questions.length) showQuestion(r, q + 1);
          else { S.pos.q = 0; S.review = true; S.screen = "answer"; Store.stopTimer(S, 0); } // go over the answers
        } else { S.screen = "answer"; Store.stopTimer(S, 0); }
        break;
      case "answer":
        if (S.review) {
          if (q + 1 < cur().questions.length) S.pos.q = q + 1;
          else { S.screen = "roundEnd"; S.review = false; Store.stopTimer(S); }
        } else if (q + 1 < cur().questions.length) showQuestion(r, q + 1);
        else { S.screen = "roundEnd"; Store.stopTimer(S); }
        break;
      case "roundEnd":
        S.screen = "scoreboard"; break;
      case "scoreboard":
        if (lastRound()) { S.screen = "final"; break; }
        if (!(await ensureRound(r + 1))) return toast("The next round has no questions. Check the Rounds tab.");
        S.pos = { round: r + 1, q: 0 }; S.screen = "roundIntro"; Store.stopTimer(S); break;
      default:
        return;
    }
    done();
  }

  function goBack() {
    if (S.overlayReturn) return closeOverlay();
    const r = S.pos.round, q = S.pos.q;
    switch (S.screen) {
      case "question":
        if (S.review) { // swapped in during the answer review
          if (q > 0) { S.pos.q = q - 1; S.screen = "answer"; } else { S.review = false; S.pos.q = cur().questions.length - 1; }
          Store.stopTimer(S); break;
        }
        if (q > 0) { S.pos.q = q - 1; S.screen = S.settings.revealMode === "each" ? "answer" : "question"; } else S.screen = "roundIntro";
        Store.stopTimer(S); break;
      case "answer":
        if (S.review && q > 0) S.pos.q = q - 1;
        else if (S.review) { S.review = false; S.pos.q = cur().questions.length - 1; S.screen = "question"; }
        else S.screen = "question";
        Store.stopTimer(S); break;
      case "roundIntro":
        if (r > 0 && S.rounds[r - 1]) { S.pos = { round: r - 1, q: S.rounds[r - 1].questions.length - 1 }; S.screen = "scoreboard"; }
        else S.screen = "welcome";
        break;
      case "roundEnd":
        S.pos.q = cur().questions.length - 1;
        S.screen = S.settings.revealMode === "never" ? "question" : "answer";
        S.review = S.settings.revealMode === "end";
        Store.stopTimer(S); break;
      case "scoreboard": S.screen = "roundEnd"; break;
      case "final": S.screen = "scoreboard"; break;
      default: return;
    }
    done();
  }

  function showOverlay(target) {
    if (S.screen === target) return;
    if (S.screen === "roundEnd" && target === "scoreboard") { S.screen = "scoreboard"; return done(); }
    if (!S.overlayReturn && S.screen !== "welcome") S.overlayReturn = { screen: S.screen, resume: S.timer.running };
    if (S.timer.running) { S.timer.remainingMs = Store.timerRemaining(S); S.timer.running = false; }
    S.screen = target;
    done();
  }

  function done() { commit(); renderPlay(); }

  $("nextBtn").addEventListener("click", () => advance());
  $("backBtn").addEventListener("click", goBack);
  $("showScoresBtn").addEventListener("click", () => showOverlay("scoreboard"));
  $("showWelcomeBtn").addEventListener("click", () => showOverlay("welcome"));
  $("scoresToTv").addEventListener("click", () => { showOverlay("scoreboard"); toast("Scoreboard is on the TV. Go to Play and press the big button to return to the game."); });

  $("replaceBtn").addEventListener("click", () => {
    const q = curQ();
    if (!q || !["question", "answer", "roundIntro"].includes(S.screen)) return toast("Swap works while a question is showing.");
    if (!confirm(`Swap this question for a different one?\n\n“${q.text}”`)) return;
    const exclude = [];
    S.rounds.forEach((r) => r && r.questions.forEach((x) => exclude.push(x.id)));
    const key = (() => {
      const p = S.plan[S.pos.round];
      if (p.source === "backup") return p.category;
      if (p.source === "online" && p.category !== "any") return Questions.OTDB_TO_BACKUP[p.category];
      return "any";
    })();
    const [nq] = Questions.pickBackup(1, key, S.plan[S.pos.round].difficulty, exclude);
    if (!nq) return toast("No spare questions left.");
    cur().questions[S.pos.q] = nq;
    if (S.screen !== "roundIntro") { S.screen = "question"; Store.startTimer(S); }
    done();
    toast("Swapped in a new question.");
  });

  // timer buttons
  $("tPause").addEventListener("click", togglePause);
  function togglePause() {
    if (S.screen !== "question") return;
    if (S.timer.running) { S.timer.remainingMs = Store.timerRemaining(S); S.timer.running = false; }
    else if (S.timer.remainingMs > 0) { S.timer.endsAt = Date.now() + S.timer.remainingMs; S.timer.running = true; }
    else Store.startTimer(S);
    done();
  }
  $("tAdd").addEventListener("click", () => {
    if (S.screen !== "question") return;
    if (S.timer.running) S.timer.endsAt += 10000;
    else S.timer.remainingMs += 10000;
    S.timer.expired = false;
    done();
  });
  $("tRestart").addEventListener("click", () => { if (S.screen === "question") { Store.startTimer(S); done(); } });

  // jump
  function fillJump() {
    $("jumpRound").innerHTML = S.plan.map((_, i) => `<option value="${i}" ${i === S.pos.round ? "selected" : ""}>${i + 1}${S.rounds[i] ? "" : " (not loaded)"}</option>`).join("");
    fillJumpQ();
  }
  function fillJumpQ() {
    const r = S.rounds[+$("jumpRound").value];
    $("jumpQ").innerHTML = r ? r.questions.map((_, i) => `<option value="${i}">${i + 1}</option>`).join("") : "";
  }
  $("jumpRound").addEventListener("change", fillJumpQ);
  $("jumpGo").addEventListener("click", () => {
    const r = +$("jumpRound").value, q = +$("jumpQ").value;
    if (!S.rounds[r] || isNaN(q)) return toast("That round isn't loaded yet.");
    showQuestion(r, q);
    done();
  });

  function nextLabel() {
    if (S.overlayReturn) return "▶ Back to the game";
    const r = S.pos.round, q = S.pos.q;
    switch (S.screen) {
      case "welcome": return `▶ Start Round ${r + 1}`;
      case "roundIntro": return "▶ Show Question 1";
      case "question":
        if (S.review) return "👀 Reveal the answer";
        if (S.settings.revealMode === "never") return q + 1 < cur().questions.length ? `▶ Question ${q + 2}` : "🏁 End the round";
        if (S.settings.revealMode === "end") return q + 1 < cur().questions.length ? `▶ Question ${q + 2}` : "📝 Go over the answers";
        return "👀 Reveal the answer";
      case "answer":
        if (S.review) return q + 1 < cur().questions.length ? `▶ Answer ${q + 2}` : "🏁 End the round";
        return q + 1 < cur().questions.length ? `▶ Question ${q + 2}` : "🏁 End the round";
      case "roundEnd": return "🏆 Show the scoreboard";
      case "scoreboard": return lastRound() ? "🎉 Show the winners" : `▶ Start Round ${r + 2}`;
      case "final": return "🎉 Game over!";
    }
    return "Next";
  }

  const SCREEN_NAMES = { welcome: "Welcome screen", roundIntro: "Round intro", question: "Question", answer: "Answer", roundEnd: "End of round", scoreboard: "Scoreboard", final: "Winners" };

  function renderPlay() {
    if (activeTab() !== "play") return;
    const r = cur(), q = curQ();
    const loaded = S.rounds.filter((x) => x && x.questions.length).length;
    $("playStatus").innerHTML = `
      <span><b>Round ${S.pos.round + 1}</b> of ${S.settings.rounds}${r ? ` · ${esc(r.name)}` : ""}</span>
      ${r && ["question", "answer"].includes(S.screen) ? `<span><b>Question ${S.pos.q + 1}</b> of ${r.questions.length}</span>` : ""}
      <span class="tv-now">TV: <b>${SCREEN_NAMES[S.screen]}</b></span>`;

    if (!loaded) {
      $("hostQ").innerHTML = `<div class="empty">No questions loaded yet. Go to <a href="#" data-goto="rounds">2 · Rounds</a> and press <b>Get questions</b>, or just press Start and they'll be fetched for you.</div>`;
    } else if (q && ["question", "answer", "roundIntro"].includes(S.screen)) {
      const upcoming = S.screen === "roundIntro";
      const choices = q.choices
        ? `<ol class="host-choices">${q.choices.map((c, i) => `<li class="${c === q.answer ? "right" : ""}"><b>${q.type === "boolean" ? "" : "ABCD"[i] + "."}</b> ${esc(c)}</li>`).join("")}</ol>` : "";
      $("hostQ").innerHTML = `
        ${upcoming ? `<div class="muted small">First question of this round:</div>` : ""}
        <div class="host-q-meta">${[q.category, q.difficulty, q.source === "online" ? "Open Trivia DB" : q.source === "backup" ? "Built-in pack" : "Your question"].filter(Boolean).map((m) => `<span class="badge">${esc(m)}</span>`).join("")}</div>
        <div class="host-q-text">${esc(q.text)}</div>
        ${choices}
        <div class="host-answer">Answer: <b>${esc(q.answer)}</b></div>`;
    } else {
      const hints = {
        welcome: "The welcome screen is on the TV. Press the big button when you're ready to start.",
        roundEnd: "Collect the answer sheets and mark them. Type each team's points below, then show the scoreboard.",
        scoreboard: "The scoreboard is on the TV.",
        final: "The winners are on the TV. 🎉 Use “New game” on tab 1 for another game.",
      };
      $("hostQ").innerHTML = `<div class="empty">${hints[S.screen] || ""}</div>`;
    }

    $("nextBtn").textContent = nextLabel();
    $("nextBtn").disabled = S.screen === "final" && !S.overlayReturn;
    $("backBtn").disabled = S.screen === "welcome" && !S.overlayReturn;
    $("hostTimerBox").classList.toggle("hidden", S.screen !== "question" || !S.settings.useTimer);
    $("showScoresBtn").textContent = S.screen === "scoreboard" && S.overlayReturn ? "🏆 Scoreboard is showing" : "🏆 Show scoreboard";

    // up next list
    $("upNext").innerHTML = r ? r.questions.map((x, i) =>
      `<li class="${i === S.pos.q && ["question", "answer"].includes(S.screen) ? "current" : ""}"><span>${esc(x.text)}</span><small>${esc(x.answer)}</small></li>`).join("") : "<li class='muted'>Not loaded yet.</li>";

    // round scores
    $("roundScoresTitle").textContent = `Round ${S.pos.round + 1} scores`;
    $("roundScores").innerHTML = S.teams.length ? S.teams.map((t) => `
      <label class="rs-item"><span>${esc(t.name)}</span>
      <input type="number" step="0.5" inputmode="decimal" data-score="${t.id}" data-round="${S.pos.round}" value="${t.scores[S.pos.round] ?? ""}" placeholder="0">
      <small>Total: <b data-total="${t.id}">${Store.total(t)}</b></small></label>`).join("")
      : `<p class="muted">Add teams on tab 1 first.</p>`;

    fillJump();
    tickHost();
  }
  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-goto]");
    if (g) { e.preventDefault(); showTab(g.dataset.goto); }
  });

  // keyboard shortcuts on the play tab
  document.addEventListener("keydown", (e) => {
    if (activeTab() !== "play" || e.target.matches("input, textarea, select")) return;
    if (e.key === " " || e.key === "ArrowRight") { e.preventDefault(); if (!$("nextBtn").disabled) advance(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); goBack(); }
    else if (e.key === "p" || e.key === "P") togglePause();
  });

  /* ---------------- scores (shared by Play + Scores tabs) ---------------- */
  function onScoreInput(e) {
    const id = e.target.dataset.score;
    if (!id) return;
    const t = S.teams.find((x) => x.id === id);
    const v = e.target.value.trim();
    t.scores[+e.target.dataset.round] = v === "" ? null : Number(v);
    commit();
    document.querySelectorAll(`[data-total="${id}"]`).forEach((el) => (el.textContent = Store.total(t)));
  }
  $("roundScores").addEventListener("input", onScoreInput);
  $("scoreTable").addEventListener("input", onScoreInput);

  function renderScores() {
    const n = S.settings.rounds;
    if (!S.teams.length) { $("scoreTable").innerHTML = `<tr><td class="muted">Add teams on tab 1 first.</td></tr>`; return; }
    const ranked = Store.ranked(S);
    const rankOf = Object.fromEntries(ranked.map((t) => [t.id, t.rank]));
    $("scoreTable").innerHTML = `
      <thead><tr><th>Team</th>${Array.from({ length: n }, (_, i) => `<th>R${i + 1}</th>`).join("")}<th>Total</th><th>Place</th></tr></thead>
      <tbody>${S.teams.map((t) => `<tr><td class="team-cell">${esc(t.name)}</td>${t.scores.map((s, i) =>
        `<td><input type="number" step="0.5" inputmode="decimal" data-score="${t.id}" data-round="${i}" value="${s ?? ""}" placeholder="–"></td>`).join("")}
        <td class="total-cell"><b data-total="${t.id}">${Store.total(t)}</b></td><td>${rankOf[t.id]}</td></tr>`).join("")}</tbody>`;
  }

  /* ---------------- timer tick + buzzer ---------------- */
  let audioCtx;
  document.addEventListener("pointerdown", () => {
    if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  }, { once: false });
  function buzz() {
    if (!S.settings.sound || !audioCtx) return;
    const now = audioCtx.currentTime;
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "square";
      o.frequency.value = i === 2 ? 440 : 660;
      g.gain.setValueAtTime(0.0001, now + t);
      g.gain.exponentialRampToValueAtTime(0.25, now + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + t + (i === 2 ? 0.6 : 0.18));
      o.connect(g).connect(audioCtx.destination);
      o.start(now + t);
      o.stop(now + t + 0.7);
    });
  }
  function fmt(ms) {
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function tickHost() {
    const left = Store.timerRemaining(S);
    if (S.screen === "question" && S.timer.running && left <= 0) {
      S.timer = { running: false, endsAt: 0, remainingMs: 0, expired: true };
      commit();
      buzz();
    }
    $("hostTimer").textContent = fmt(left);
    $("hostTimer").classList.toggle("low", left <= 10000);
    $("tPause").textContent = S.timer.running ? "⏸ Pause" : left > 0 ? "▶ Resume" : "▶ Start again";
  }
  setInterval(() => { if (activeTab() === "play" || S.timer.running) tickHost(); }, 200);

  /* ---------------- TV preview scaling ---------------- */
  const wrap = $("previewWrap");
  new ResizeObserver(() => { wrap.style.setProperty("--s", wrap.clientWidth / 1920); }).observe(wrap);

  /* ================= MY QUESTIONS ================= */
  let editingId = null;
  function wrongInputs() { return [...document.querySelectorAll(".cWrong")]; }

  $("customForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const item = {
      id: editingId || Store.uid(),
      set: $("cSet").value.trim() || "My questions",
      text: $("cText").value.trim(),
      answer: $("cAnswer").value.trim(),
      wrong: wrongInputs().map((i) => i.value.trim()).filter(Boolean),
    };
    if (!item.text || !item.answer) return;
    const list = Store.loadCustom();
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx >= 0) list[idx] = item; else list.push(item);
    Store.saveCustom(list);
    toast(editingId ? "Question updated." : `Added to “${item.set}”.`);
    resetCustomForm(item.set);
    renderCustom();
  });
  function resetCustomForm(keepSet) {
    editingId = null;
    $("customForm").reset();
    if (keepSet) $("cSet").value = keepSet;
    $("cSubmit").textContent = "Add question";
    $("cCancel").classList.add("hidden");
  }
  $("cCancel").addEventListener("click", () => resetCustomForm());

  $("bulkAdd").addEventListener("click", () => {
    const set = $("cSet").value.trim();
    if (!set) { $("cSet").focus(); return toast("Type a group name first."); }
    const lines = $("bulkText").value.split("\n").map((l) => l.trim()).filter(Boolean);
    const list = Store.loadCustom();
    let added = 0, skipped = 0;
    lines.forEach((l) => {
      const [text, answer, ...wrong] = l.split("|").map((x) => x.trim());
      if (!text || !answer) { skipped++; return; }
      list.push({ id: Store.uid(), set, text, answer, wrong: wrong.filter(Boolean) });
      added++;
    });
    Store.saveCustom(list);
    $("bulkText").value = "";
    toast(`Added ${added} question${added === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} line(s) without a “|”` : ""}.`);
    renderCustom();
  });

  function renderCustom() {
    const list = Store.loadCustom();
    const sets = Questions.customSets();
    $("setList").innerHTML = sets.map((s) => `<option value="${esc(s)}">`).join("");
    if (!list.length) {
      $("customList").innerHTML = `<div class="empty">No questions yet. Add some local or bar-themed questions, then pick “My questions” for a round on the Rounds tab.</div>`;
      return;
    }
    $("customList").innerHTML = sets.map((set) => {
      const qs = list.filter((q) => (q.set || "My questions") === set);
      return `<div class="set-block">
        <div class="row space"><h3>${esc(set)} <span class="muted small">(${qs.length})</span></h3>
          <button class="btn btn-sm btn-ghost" data-delset="${esc(set)}">Delete group</button></div>
        <ol class="custom-items">${qs.map((q) => `<li>
          <div><div>${esc(q.text)}</div><div class="small"><b class="ans">${esc(q.answer)}</b>${q.wrong && q.wrong.length ? ` <span class="muted">· ${q.wrong.length} wrong choice${q.wrong.length > 1 ? "s" : ""}</span>` : ""}</div></div>
          <div class="row"><button class="btn btn-sm btn-ghost" data-edit="${q.id}">Edit</button><button class="btn btn-sm btn-ghost" data-del="${q.id}">✕</button></div>
        </li>`).join("")}</ol></div>`;
    }).join("");
  }
  $("customList").addEventListener("click", (e) => {
    const d = e.target.dataset;
    let list = Store.loadCustom();
    if (d.del) {
      if (!confirm("Delete this question?")) return;
      Store.saveCustom(list.filter((q) => q.id !== d.del));
    } else if (d.delset) {
      if (!confirm(`Delete all questions in “${d.delset}”?`)) return;
      Store.saveCustom(list.filter((q) => (q.set || "My questions") !== d.delset));
    } else if (d.edit) {
      const q = list.find((x) => x.id === d.edit);
      editingId = q.id;
      $("cSet").value = q.set; $("cText").value = q.text; $("cAnswer").value = q.answer;
      wrongInputs().forEach((inp, i) => (inp.value = (q.wrong || [])[i] || ""));
      $("cSubmit").textContent = "Save changes";
      $("cCancel").classList.remove("hidden");
      $("cText").focus();
      return;
    } else return;
    renderCustom();
  });

  $("exportCustom").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "cebulas-trivia", questions: Store.loadCustom() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "my-trivia-questions.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("importCustom").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const incoming = (Array.isArray(data) ? data : data.questions || []).filter((q) => q && q.text && q.answer);
      const list = Store.loadCustom();
      const have = new Set(list.map((q) => q.set + "|" + q.text));
      let added = 0;
      incoming.forEach((q) => {
        if (have.has(q.set + "|" + q.text)) return;
        list.push({ id: Store.uid(), set: String(q.set || "My questions"), text: String(q.text), answer: String(q.answer), wrong: (q.wrong || []).map(String) });
        added++;
      });
      Store.saveCustom(list);
      toast(`Loaded ${added} new question${added === 1 ? "" : "s"}.`);
      renderCustom();
    } catch (err) {
      toast("That file couldn't be read. Pick a file made with “Save to file”.");
    }
    e.target.value = "";
  });

  /* ---------------- boot ---------------- */
  function renderAll() { renderSetup(); renderRounds(); renderPlay(); renderScores(); renderCustom(); }
  // If another window changes the game (e.g. a second host tab), stay in sync.
  Store.subscribe(() => {
    S = Store.load();
    const a = document.activeElement;
    if (a && a.matches("input, textarea, select")) return; // don't disturb typing
    renderTab(activeTab());
  });
  if (!localStorage.getItem(Store.KEYS.game)) Store.save(S); // mark this browser as the host's
  renderNet();
  showTab(sessionStorage.getItem("cebulas-host-tab") || "setup");
  renderAll();
})();
