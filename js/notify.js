/* Reminder scheduling:
 * 1. request permission on load (safer inside a user gesture, hence the Reminders button)
 * 2. poll tasks every 60s; fire a system notification when a task crosses 48h / 24h (once per task per tier)
 * 3. On page open, re-fire reminders missed while away (simple version: only tasks currently inside the 48h/24h window)
 */
(function () {
  "use strict";

  const POLL_MS = 60 * 1000;
  let pollTimer = null;

  function supported() {
    return "Notification" in window;
  }

  function permission() {
    return supported() ? Notification.permission : "unsupported";
  }

  async function request() {
    if (!supported()) return "unsupported";
    try {
      return await Notification.requestPermission();
    } catch {
      return "denied";
    }
  }

  function fire(title, body, tag) {
    if (!supported() || Notification.permission !== "granted") return false;
    try {
      const n = new Notification(title, {
        body, tag, icon: "assets/icons/icon-192.png", renotify: true,
      });
      n.onclick = () => { window.focus(); n.close(); };
      return true;
    } catch (e) {
      console.warn("notification failed:", e);
      return false;
    }
  }

  const PET_TITLES = {
    cat: "Mimi is hungry and waiting for you",
    dog: "Barkley is wagging his tail for you",
    hungry: "Your pet is hungry",
  };

  /* Check all open tasks; notify on threshold crossing. Returns notifications fired this round. */
  function checkTasks(data, { petName }) {
    if (permission() !== "granted") return 0;
    let fired = 0;
    for (const t of data.tasks) {
      if (t.done) continue;
      const left = Tasks.secondsLeft(t);
      // 48h tier
      if (data.settings.notify48 && !t.notified.h48 && left <= 48 * 3600 && left > 24 * 3600) {
        t.notified.h48 = true;
        if (fire(`⏰ Under 48 hours left: ${t.title}`, `${petName} reminds you: due in ${Tasks.fmtCountdown(left)}`, `t-${t.id}-48`)) fired++;
      }
      // 24h tier
      if (data.settings.notify24 && !t.notified.h24 && left <= 24 * 3600 && left > 0) {
        t.notified.h24 = true;
        if (fire(`🚨 Only 24 hours left: ${t.title}`, `${petName} is anxious: due in ${Tasks.fmtCountdown(left)}!`, `t-${t.id}-24`)) fired++;
      }
    }
    if (fired > 0) Storage.save(data);
    return fired;
  }

  function startPolling(data, getPetName) {
    stopPolling();
    pollTimer = setInterval(() => checkTasks(data, { petName: getPetName() }), POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  /* ---------- Service Worker timed notifications (page closed, browser still running) ---------- */
  async function scheduleSW(data) {
    if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return;
    const upcoming = Tasks.sortOpen(data.tasks).filter(t => {
      const left = Tasks.secondsLeft(t);
      return left > 0 && left <= 48 * 3600;
    }).slice(0, 20).map(t => ({
      id: t.id,
      title: t.title,
      due: Tasks.parseDue(t.due),
      notified48: t.notified.h48,
      notified24: t.notified.h24,
    }));
    try {
      const reg = await navigator.serviceWorker.ready;
      const msg = { type: "schedule", tasks: upcoming, petName: (data.pet.name || "your pet") };
      reg.active?.postMessage(msg);
      const sw = reg.active || navigator.serviceWorker.controller;
      sw.postMessage(msg);
    } catch (e) {
      console.warn("SW schedule failed:", e);
    }
  }

  window.Notify = { supported, permission, request, fire, checkTasks, startPolling, stopPolling, scheduleSW };
})();
