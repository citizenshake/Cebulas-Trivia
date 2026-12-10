/* Printable answer sheets (one per team) and the host's answer key. */
(function () {
  const esc = Store.esc;
  const B = window.BRAND;
  const S = Store.load();
  const params = new URLSearchParams(location.search);
  const mode = params.get("mode") || "sheets"; // "sheets", "blank" or "key"
  const pages = document.getElementById("pages");
  const nRounds = S.settings.rounds;

  function header(sub) {
    return `<header class="p-head">
      <img src="${esc(B.logo)}" alt="">
      <div><div class="p-title">${esc(B.title)}</div><div class="p-sub">${esc(sub)}</div></div>
    </header>`;
  }

  function roundCount(i) {
    const r = S.rounds[i];
    return r && r.questions.length ? r.questions.length : S.settings.questionsPerRound;
  }

  function roundName(i) {
    const r = S.rounds[i];
    return r ? r.name : "";
  }

  function sheet(teamName) {
    const cols = nRounds <= 2 ? nRounds : nRounds === 4 ? 2 : 3;
    const boxes = Array.from({ length: nRounds }, (_, i) => `
      <section class="round-box">
        <h3>Round ${i + 1}${roundName(i) ? `<small>${esc(roundName(i))}</small>` : ""}</h3>
        <ol>${Array.from({ length: roundCount(i) }, () => "<li></li>").join("")}</ol>
        <div class="round-score">Score: <span></span></div>
      </section>`).join("");
    return `<article class="page sheet">
      ${header("Answer sheet")}
      <div class="team-line"><span>Team</span><strong>${teamName ? esc(teamName) : ""}</strong></div>
      <div class="rounds" style="--cols:${cols}">${boxes}</div>
      <div class="total-line">Total score: <span></span></div>
    </article>`;
  }

  function answerKey() {
    const loaded = S.rounds.filter((r) => r && r.questions.length);
    if (!loaded.length) {
      return `<article class="page"><p class="empty">No questions loaded yet. On the host screen, go to “2 · Rounds” and press “Get questions”, then print the answer key again.</p></article>`;
    }
    return `<article class="page key">
      ${header("Answer key · HOST ONLY")}
      ${S.rounds.map((r, i) => !r ? "" : `
        <section class="key-round">
          <h3>Round ${i + 1}: ${esc(r.name)}</h3>
          <ol>${r.questions.map((q) => `<li><span class="kq">${esc(q.text)}</span> <b class="ka">${esc(q.answer)}</b></li>`).join("")}</ol>
        </section>`).join("")}
    </article>`;
  }

  let html = "";
  let info = "";
  if (mode === "key") {
    html = answerKey();
    info = "Answer key for the host. Don't let the players see it!";
  } else if (mode === "blank" || !S.teams.length) {
    html = sheet("");
    info = S.teams.length ? "One blank sheet. Print several copies for teams that walk in." : "No teams added yet, so here's one blank sheet.";
  } else {
    html = S.teams.map((t) => sheet(t.name)).join("");
    info = `${S.teams.length} answer sheet${S.teams.length === 1 ? "" : "s"}, one per team.`;
  }
  pages.innerHTML = html;
  document.getElementById("info").textContent = info;

  document.getElementById("printBtn").addEventListener("click", () => window.print());
  document.getElementById("closeBtn").addEventListener("click", () => { window.close(); history.back(); });

  // Open the print dialog once the logo and fonts are ready.
  const imgs = [...document.images].map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; })));
  Promise.all([document.fonts ? document.fonts.ready : null, ...imgs]).then(() => {
    if (!params.has("noprint")) setTimeout(() => window.print(), 300);
  });
})();
