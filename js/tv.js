/* The TV / player screen. It only displays; the host window controls it. */
(function () {
  const esc = Store.esc;
  const stage = document.getElementById("stage");
  const barRound = document.getElementById("barRound");
  const preview = new URLSearchParams(location.search).has("preview");
  if (preview) document.body.classList.add("preview");
  const B = window.BRAND;
  const welcomeLine = B.welcomeLines[Math.floor(Math.random() * B.welcomeLines.length)];
  // Remote mode: this TV gets the game from a host on another device (room code).
  const ROOM_KEY = "cebulas-trivia:tv-room";
  let remoteCode = null;
  let remoteState = null;
  let remoteStatus = "";
  const getState = () => (remoteCode ? remoteState : Store.load());
  let S = Store.load();
  let lastKey = "";

  const LETTERS = ["A", "B", "C", "D", "E", "F"];
  const RING = 2 * Math.PI * 54;

  function sizeClass(text, steps) {
    const n = String(text).length;
    for (const [max, cls] of steps) if (n <= max) return cls;
    return steps[steps.length - 1][1];
  }

  function currentQuestion() {
    const r = S.rounds[S.pos.round];
    return r && r.questions[S.pos.q];
  }

  function viewKey() {
    const q = currentQuestion();
    const base = { s: S.screen, p: S.pos, q: q && q.id + q.text, t0: S.settings.useTimer, rv: S.review };
    if (S.screen === "scoreboard" || S.screen === "final" || S.screen === "welcome")
      base.t = S.teams.map((t) => t.name + ":" + Store.total(t));
    if (S.screen === "roundIntro") base.r = S.rounds[S.pos.round] && S.rounds[S.pos.round].name + S.plan[S.pos.round].difficulty;
    return JSON.stringify(base);
  }

  function render(force) {
    if (remoteCode && !remoteState) {
      const key = "waiting:" + remoteStatus;
      if (!force && key === lastKey) return;
      lastKey = key;
      document.body.classList.remove("bar-on");
      stage.className = "screen-welcome";
      stage.innerHTML = VIEWS.waiting();
      return;
    }
    S = getState();
    const key = viewKey();
    if (!force && key === lastKey) { tick(); return; }
    lastKey = key;
    const round = S.rounds[S.pos.round];
    let screen = S.screen;
    if (["roundIntro", "question", "answer", "roundEnd"].includes(screen) && !round) screen = "welcome";
    if ((screen === "question" || screen === "answer") && !currentQuestion()) screen = "welcome";

    const showBar = screen !== "welcome" && screen !== "final";
    document.body.classList.toggle("bar-on", showBar);
    barRound.textContent = round && showBar ? `Round ${S.pos.round + 1} of ${S.settings.rounds}` : "";
    document.getElementById("confetti").innerHTML = "";

    stage.className = "screen-" + screen;
    stage.innerHTML = (VIEWS[screen] || VIEWS.welcome)();
    if (screen === "final") confetti();
    tick();
  }

  const STATUS_TEXT = {
    connecting: "Connecting to the host…",
    "no-host": "Can't find the host yet. Make sure the host screen is open with “Separate TV device” turned on.",
    problem: "Connection problem. Retrying…",
    connected: "Connected! Waiting for the game…",
  };
  const VIEWS = {
    waiting() {
      return `<section class="welcome">
        <img class="welcome-logo" src="${esc(B.logo)}" alt="">
        <h1 class="welcome-title">${esc(B.title)}</h1>
        <p class="welcome-line">📡 Room ${esc(remoteCode)}<br><small>${esc(STATUS_TEXT[remoteStatus] || STATUS_TEXT.connecting)}</small></p>
      </section>`;
    },
    welcome() {
      const teams = S.teams.length
        ? `<div class="welcome-teams">${S.teams.map((t, i) => `<span class="chip" style="animation-delay:${0.6 + i * 0.08}s">${esc(t.name)}</span>`).join("")}</div>`
        : "";
      return `<section class="welcome">
        <img class="welcome-logo" src="${esc(B.logo)}" alt="">
        <h1 class="welcome-title">${esc(B.title)}</h1>
        <p class="welcome-tagline">${esc(B.tagline)}</p>
        <p class="welcome-line">${esc(welcomeLine)}</p>
        ${teams}
      </section>`;
    },
    roundIntro() {
      const r = S.rounds[S.pos.round];
      const plan = S.plan[S.pos.round] || {};
      const diff = plan.difficulty && plan.difficulty !== "any" && plan.source !== "custom" ? `<span class="chip diff-${plan.difficulty}">${esc(plan.difficulty)}</span>` : "";
      return `<section class="round-intro">
        <div class="round-kicker">Round</div>
        <div class="round-number heading">${S.pos.round + 1}</div>
        <h1 class="round-name">${esc(r.name)}</h1>
        <div class="round-meta">${diff}<span>${r.questions.length} questions</span>${S.settings.useTimer ? `<span>·</span><span>${S.settings.timerSeconds} seconds each</span>` : ""}</div>
        <p class="round-hint">Write your answers on your sheet ✏️${S.settings.revealMode === "end" ? "<br>Answers at the end of the round." : ""}</p>
      </section>`;
    },
    question() { return questionView(false); },
    answer() { return questionView(true); },
    roundEnd() {
      return `<section class="round-end">
        <div class="big-emoji">🍕</div>
        <h1>That's the end of Round ${S.pos.round + 1}!</h1>
        <p>Pass your answer sheets to the host.<br>Scores coming up soon.</p>
      </section>`;
    },
    scoreboard() {
      const list = Store.ranked(S);
      const lastRound = S.pos.round;
      const cols = list.length > 8 ? "two-col" : "";
      const rows = list.map((t, i) => `
        <li class="sb-row ${t.rank === 1 && t.total > 0 ? "leader" : ""}" style="animation-delay:${0.15 + i * 0.09}s">
          <span class="sb-rank">${t.rank === 1 && t.total > 0 ? "👑" : t.rank}</span>
          <span class="sb-name">${esc(t.name)}</span>
          <span class="sb-round">${t.scores[lastRound] != null && t.scores[lastRound] !== "" ? "+" + esc(t.scores[lastRound]) : ""}</span>
          <span class="sb-total">${t.total}</span>
        </li>`).join("");
      return `<section class="scoreboard">
        <h1>Scoreboard</h1>
        <p class="sb-sub">After Round ${S.pos.round + 1} of ${S.settings.rounds}</p>
        ${list.length ? `<ol class="sb-list ${cols}">${rows}</ol>` : `<p class="sb-sub">No teams yet.</p>`}
      </section>`;
    },
    final() {
      const list = Store.ranked(S);
      const winners = list.filter((t) => t.rank === 1);
      const others = list.filter((t) => t.rank !== 1).slice(0, 8);
      const names = winners.map((t) => esc(t.name)).join(" &amp; ");
      return `<section class="final">
        <div class="final-kicker">${winners.length > 1 ? "It's a tie! Tonight's champions" : "Tonight's champions"}</div>
        <div class="trophy">🏆</div>
        <h1 class="final-winner">${names || "Thanks for playing!"}</h1>
        ${winners.length ? `<div class="final-score">${winners[0].total} points</div>` : ""}
        ${others.length ? `<ol class="final-list">${others.map((t, i) => `<li style="animation-delay:${1.2 + i * 0.1}s"><b>${t.rank}.</b> ${esc(t.name)} <span>${t.total}</span></li>`).join("")}</ol>` : ""}
        <p class="final-thanks">Thanks for playing at ${esc(B.name)}!</p>
      </section>`;
    },
  };

  function questionView(reveal) {
    const r = S.rounds[S.pos.round];
    const q = currentQuestion();
    const qSize = sizeClass(q.text, [[70, "q-xl"], [130, "q-l"], [200, "q-m"], [9999, "q-s"]]);
    let body = "";
    if (q.choices) {
      const longest = Math.max(...q.choices.map((c) => c.length));
      const cSize = sizeClass("x".repeat(longest), [[18, "c-l"], [40, "c-m"], [9999, "c-s"]]);
      body = `<ol class="choices ${q.type === "boolean" ? "tf" : ""} ${cSize}">${q.choices.map((c, i) => {
        const right = c === q.answer;
        const cls = reveal ? (right ? "right" : "wrong") : "";
        return `<li class="choice ${cls}" style="animation-delay:${0.25 + i * 0.1}s"><span class="letter">${q.type === "boolean" ? "" : LETTERS[i]}</span><span class="choice-text">${esc(c)}</span>${reveal && right ? '<span class="tick">✔</span>' : ""}</li>`;
      }).join("")}</ol>`;
    } else if (reveal) {
      body = `<div class="open-answer"><span class="open-label">Answer</span><span class="open-text">${esc(q.answer)}</span></div>`;
    } else {
      body = `<div class="open-hint">✏️ Write your answer on your sheet</div>`;
    }
    const meta = [q.category, q.difficulty].filter(Boolean).map((m, i) => `<span class="chip ${i ? "diff-" + m : ""}">${esc(m)}</span>`).join("");
    return `<section class="question ${reveal ? "revealed" : ""}">
      <div class="q-top">
        <div class="q-number"><span class="heading">Q${S.pos.q + 1}</span><small>of ${r.questions.length}</small></div>
        <div class="q-meta">${meta}</div>
        ${reveal ? `<div class="reveal-badge">${S.review ? "Answers" : "Answer"}</div>` : !S.settings.useTimer ? "" : `<div class="timer" id="timer">
          <svg viewBox="0 0 120 120"><circle class="ring-bg" cx="60" cy="60" r="54"/><circle class="ring" id="ring" cx="60" cy="60" r="54" stroke-dasharray="${RING}" stroke-dashoffset="0"/></svg>
          <span id="timerText"></span></div>
        <div class="times-up hidden" id="timesUp">Time's up! ✋ Pencils down</div>`}
      </div>
      <h1 class="q-text ${qSize}">${esc(q.text)}</h1>
      ${body}
    </section>`;
  }

  function tick() {
    const ring = document.getElementById("ring");
    if (!ring) return;
    const total = S.settings.timerSeconds * 1000;
    const left = Store.timerRemaining(S);
    const secs = Math.ceil(left / 1000);
    const frac = Math.max(0, Math.min(1, left / total));
    ring.style.strokeDashoffset = RING * (1 - frac);
    document.getElementById("timerText").textContent = secs;
    const timer = document.getElementById("timer");
    timer.classList.toggle("low", secs <= 10 && secs > 0);
    timer.classList.toggle("paused", !S.timer.running && left > 0);
    timer.classList.toggle("done", left <= 0);
    // When time is up the banner takes the timer's place, so it never covers a choice.
    timer.classList.toggle("hidden", left <= 0);
    document.getElementById("timesUp").classList.toggle("hidden", left > 0);
  }

  function confetti() {
    const box = document.getElementById("confetti");
    const c = B.colors;
    const colors = [c.primary, c.secondary, c.accent, c.text, c.correct];
    let html = "";
    for (let i = 0; i < 90; i++) {
      html += `<i style="left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 4}s;animation-duration:${3 + Math.random() * 3}s"></i>`;
    }
    box.innerHTML = html;
  }

  // Rising beer bubbles in the background.
  (function bubbles() {
    let html = "";
    for (let i = 0; i < 26; i++) {
      const size = 6 + Math.random() * 18;
      html += `<i style="left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-delay:${Math.random() * 14}s;animation-duration:${10 + Math.random() * 10}s"></i>`;
    }
    document.getElementById("bubbles").innerHTML = html;
  })();

  // Full screen + hide the mouse when idle.
  const fsBtn = document.getElementById("fsBtn");
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  fsBtn.addEventListener("click", toggleFs);
  document.addEventListener("keydown", (e) => { if (e.key === "f" || e.key === "F") toggleFs(); });
  let idle;
  const wake = () => {
    document.body.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.add("idle"), 2500);
  };
  document.addEventListener("mousemove", wake);
  wake();

  Store.subscribe(() => { if (!remoteCode) render(false); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(false); });
  setInterval(() => { S && S.timer && tick(); }, 200);
  // Safety net: re-check saved state every couple of seconds (in case a sync message was missed).
  setInterval(() => render(false), 2000);
  /* ---------- connect to a host on another device ---------- */
  const joinBox = document.getElementById("joinBox");
  const joinCode = document.getElementById("joinCode");
  const remoteBtn = document.getElementById("remoteBtn");
  function startRemote(code) {
    remoteCode = code;
    remoteState = null;
    localStorage.setItem(ROOM_KEY, code);
    remoteBtn.textContent = "📡 Room " + code;
    Remote.join(code, (d) => { remoteState = d; render(false); }, (st) => {
      remoteStatus = st;
      document.body.classList.toggle("remote-lost", st !== "connected");
      if (!remoteState) render(false);
    });
    render(true);
  }
  function stopRemote() {
    Remote.leave();
    remoteCode = null;
    remoteState = null;
    localStorage.removeItem(ROOM_KEY);
    document.body.classList.remove("remote-lost");
    remoteBtn.textContent = "📡 Connect to host";
    render(true);
  }
  remoteBtn.addEventListener("click", () => {
    joinBox.classList.remove("hidden");
    document.getElementById("joinLeave").classList.toggle("hidden", !remoteCode);
    joinCode.value = remoteCode || "";
    joinCode.focus();
  });
  document.getElementById("joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = joinCode.value.replace(/\D/g, "");
    if (code.length !== 6) { joinCode.focus(); return; }
    joinBox.classList.add("hidden");
    startRemote(code);
  });
  document.getElementById("joinCancel").addEventListener("click", () => joinBox.classList.add("hidden"));
  document.getElementById("joinLeave").addEventListener("click", () => { joinBox.classList.add("hidden"); stopRemote(); });
  if (preview) remoteBtn.classList.add("hidden");

  const urlRoom = new URLSearchParams(location.search).get("room");
  const savedRoom = urlRoom || (!preview && localStorage.getItem(ROOM_KEY));
  if (savedRoom && /^\d{6}$/.test(savedRoom)) startRemote(savedRoom);
  else {
    render(true);
    // A device that has never run the host screen (e.g. a smart TV) is probably here to join a room.
    if (!preview && !localStorage.getItem(Store.KEYS.game)) remoteBtn.click();
  }
})();
