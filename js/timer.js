/* Study timer: toggle, restore, session log */
(function () {
  "use strict";

  const TICK_MS = 1000;

  function nowSec() { return Math.floor(Date.now() / 1000); }

  function fmt(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(sec).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  /* ---------- Session aggregates ---------- */
  function sessionsOfDay(sessions, dayStart) {
    return sessions.filter(s => s.start >= dayStart && s.start < dayStart + 86400);
  }

  function totalSeconds(sessions) {
    return sessions.reduce((acc, s) => acc + (s.end - s.start), 0);
  }

  function startOfDay(d = new Date()) {
    return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000);
  }

  /* This week starts Monday */
  function startOfWeek(d = new Date()) {
    const day = (d.getDay() + 6) % 7;  // Monday=0
    return startOfDay(d) - day * 86400;
  }

  function todaySeconds(sessions) {
    return totalSeconds(sessionsOfDay(sessions, startOfDay()));
  }

  function weekSeconds(sessions) {
    return totalSeconds(sessions.filter(s => s.start >= startOfWeek()));
  }

  /* Consecutive study days (local day boundary): count today if it has a session or one is running, then walk backwards */
  function dayIndex(sec) {
    // integer index of the local date: epoch seconds of local midnight
    const d = new Date(sec * 1000);
    return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000 / 86400);
  }
  function streakDays(sessions, activeSession) {
    const days = new Set(sessions.map(s => dayIndex(s.start)));
    if (activeSession) days.add(dayIndex(nowSec()));
    let streak = 0;
    let day = dayIndex(nowSec());
    if (!days.has(day)) {
      day -= 1; // a day without study doesn't break the streak; count from yesterday
    }
    while (days.has(day)) { streak++; day -= 1; }
    return streak;
  }

  /* ---------- Timer state machine ---------- */
  function create(data, { onTick, onStart, onStop }) {
    let interval = null;

    function isRunning() { return !!data.activeSession; }

    function start(taskId = null) {
      if (data.activeSession) return;
      data.activeSession = { start: nowSec(), taskId };
      Storage.save(data);
      if (onStart) onStart();
      interval = setInterval(tick, TICK_MS);
    }

    function stop() {
      const session = data.activeSession;
      if (!session) return null;
      clearInterval(interval);
      interval = null;
      const end = nowSec();
      const completed = { ...session, end: Math.max(end, session.start + 1) };
      data.sessions.push(completed);
      data.activeSession = null;
      Storage.save(data);
      if (onStop) onStop(completed);
      return completed;
    }

    /* Restore after a page refresh: bring back the UI and interval */
    function resume() {
      if (!data.activeSession) return false;
      interval = setInterval(tick, TICK_MS);
      if (onStart) onStart();
      return true;
        }

    function tick() {
      if (data.activeSession && onTick) {
        onTick(nowSec() - data.activeSession.start);
      }
    }

    return { start, stop, resume, tick, isRunning, fmt };
  }

  window.Timer = {
    create, fmt, todaySeconds, weekSeconds, streakDays, nowSec, startOfDay,
  };
})();
