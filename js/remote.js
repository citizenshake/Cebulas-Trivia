/* OPTIONAL "separate TV device" mode.
   The host (e.g. a phone) and the TV (smart TV browser, Fire Stick, Chromebook…)
   talk directly to each other using PeerJS (free, no account needed).
   Only what the TV needs to display is sent. Answers are sent only while the
   TV is actually showing an answer, so in "never show answers" mode they never
   leave the host. */
window.Remote = (function () {
  const PREFIX = "cebulas-trivia-v1-";
  const peerOpts = () => Object.assign({ debug: 1 }, window.PEER_OVERRIDE || {});
  const available = () => typeof window.Peer === "function";

  /* What the TV is allowed to see. */
  function sanitize(S) {
    const showingAnswer = S.screen === "answer";
    const rounds = S.rounds.map((r, i) => {
      if (!r) return null;
      const qs = new Array(r.questions.length).fill(null);
      if (i === S.pos.round) {
        const q = r.questions[S.pos.q];
        if (q) {
          qs[S.pos.q] = {
            id: q.id, text: q.text, choices: q.choices, type: q.type,
            category: q.category, difficulty: q.difficulty,
            answer: showingAnswer ? q.answer : null,
          };
        }
      }
      return { name: r.name, questions: qs };
    });
    return {
      type: "state",
      settings: { rounds: S.settings.rounds, timerSeconds: S.settings.timerSeconds, useTimer: S.settings.useTimer, revealMode: S.settings.revealMode },
      plan: S.plan.map((p) => ({ source: p.source, difficulty: p.difficulty })),
      teams: S.teams.map((t) => ({ id: t.id, name: t.name, scores: t.scores })),
      rounds,
      screen: S.screen,
      pos: S.pos,
      review: S.review,
      overlayReturn: null,
      // send time left (not a clock time) so the TV's clock doesn't need to match
      timer: { running: S.timer.running, remainingMs: Store.timerRemaining(S) },
      updatedAt: S.updatedAt,
    };
  }

  /* ---------------- host side ---------------- */
  const host = { peer: null, conns: [], code: null, onStatus: null, retry: null, wake: null, active: false };

  function hostStatus() {
    if (!host.onStatus) return;
    const n = host.conns.filter((c) => c.open).length;
    if (!host.peer || host.peer.destroyed || host.peer.disconnected) host.onStatus(host.lastErr ? "problem" : "starting", n, host.lastErr);
    else host.onStatus(n ? "connected" : "waiting", n);
  }

  function hostOpen() {
    clearTimeout(host.retry);
    if (host.peer) { try { host.peer.destroy(); } catch (e) {} }
    host.conns = [];
    const peer = new Peer(PREFIX + host.code, peerOpts());
    host.peer = peer;
    peer.on("open", () => { host.lastErr = null; hostStatus(); });
    peer.on("connection", (c) => {
      c.on("open", () => { host.conns.push(c); hostStatus(); host.sendTo(c); });
      c.on("close", () => { host.conns = host.conns.filter((x) => x !== c); hostStatus(); });
      c.on("error", () => { host.conns = host.conns.filter((x) => x !== c); hostStatus(); });
    });
    peer.on("disconnected", () => {
      hostStatus();
      host.retry = setTimeout(() => { if (host.active && !peer.destroyed) peer.reconnect(); }, 1500);
    });
    peer.on("error", (e) => {
      host.lastErr = e.type;
      hostStatus();
      // e.g. no internet, or the code is still held from before the phone went to sleep: try again shortly
      if (host.active && e.type !== "peer-unavailable") host.retry = setTimeout(hostOpen, e.type === "unavailable-id" ? 5000 : 3000);
    });
    hostStatus();
  }

  host.sendTo = function (c) {
    if (!host.getState) return;
    try { c.send(sanitize(host.getState())); } catch (e) {}
  };

  async function keepAwake() {
    try {
      if (host.active && "wakeLock" in navigator && document.visibilityState === "visible") host.wake = await navigator.wakeLock.request("screen");
    } catch (e) {}
  }

  function startHost(code, getState, onStatus) {
    if (!available()) { onStatus("problem", 0, "PeerJS didn't load"); return; }
    host.active = true;
    host.code = code;
    host.getState = getState;
    host.onStatus = onStatus;
    hostOpen();
    keepAwake();
  }
  function stopHost() {
    host.active = false;
    clearTimeout(host.retry);
    if (host.peer) { try { host.peer.destroy(); } catch (e) {} }
    host.peer = null;
    host.conns = [];
    if (host.wake) { host.wake.release().catch(() => {}); host.wake = null; }
  }
  function broadcast() {
    if (!host.active) return;
    host.conns.forEach((c) => c.open && host.sendTo(c));
  }
  document.addEventListener("visibilitychange", () => {
    if (!host.active || document.visibilityState !== "visible") return;
    keepAwake();
    if (!host.peer || host.peer.destroyed) hostOpen();
    else if (host.peer.disconnected) host.peer.reconnect();
  });
  setInterval(broadcast, 2000); // heartbeat keeps the TV in sync

  /* ---------------- TV side ---------------- */
  const tv = { peer: null, conn: null, code: null, lastData: 0, timer: null, active: false };

  function join(code, onState, onStatus) {
    if (!available()) { onStatus("problem", "PeerJS didn't load"); return; }
    leave();
    tv.active = true;
    tv.code = code;
    tv.onState = onState;
    tv.onStatus = onStatus;
    openTvPeer();
    tv.timer = setInterval(() => {
      // nothing heard from the host for a while: reconnect
      if (tv.active && tv.peer && tv.peer.open && Date.now() - tv.lastData > 7000) connectToHost();
    }, 3500);
  }
  function openTvPeer() {
    if (tv.peer) { try { tv.peer.destroy(); } catch (e) {} }
    const peer = new Peer(peerOpts());
    tv.peer = peer;
    tv.onStatus("connecting");
    peer.on("open", connectToHost);
    peer.on("disconnected", () => setTimeout(() => { if (tv.active && !peer.destroyed) peer.reconnect(); }, 1500));
    peer.on("error", (e) => {
      tv.onStatus(e.type === "peer-unavailable" ? "no-host" : "problem", e.type);
      if (tv.active && e.type !== "peer-unavailable") setTimeout(() => { if (tv.active) openTvPeer(); }, 3000);
    });
  }
  function connectToHost() {
    if (!tv.active || !tv.peer || !tv.peer.open) return;
    if (tv.conn) { try { tv.conn.close(); } catch (e) {} }
    tv.lastData = Date.now();
    const c = tv.peer.connect(PREFIX + tv.code, { reliable: true });
    tv.conn = c;
    c.on("open", () => tv.onStatus("connected"));
    c.on("data", (d) => {
      if (!d || d.type !== "state") return;
      tv.lastData = Date.now();
      d.timer.endsAt = Date.now() + d.timer.remainingMs;
      tv.onStatus("connected");
      tv.onState(d);
    });
    c.on("close", () => { if (tv.conn === c && tv.active) tv.onStatus("connecting"); });
  }
  function leave() {
    tv.active = false;
    clearInterval(tv.timer);
    if (tv.peer) { try { tv.peer.destroy(); } catch (e) {} }
    tv.peer = null;
    tv.conn = null;
  }

  function newCode() { return String(Math.floor(100000 + Math.random() * 900000)); }

  return { available, sanitize, startHost, stopHost, broadcast, join, leave, newCode };
})();
