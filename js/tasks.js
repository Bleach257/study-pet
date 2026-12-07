/* Task board: CRUD, countdown, urgency sort */
(function () {
  "use strict";

  function nowSec() { return Math.floor(Date.now() / 1000); }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function parseDue(due) {
    // "YYYY-MM-DDTHH:mm" -> epoch seconds (local timezone)
    return Math.floor(new Date(due).getTime() / 1000);
  }

  function fmtDueLocal(d) {
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function add(data, { title, due, prio, note }) {
    const task = {
      id: newId(),
      title: title.trim(),
      note: (note || "").trim(),
      due,
      prio: prio || "med",
      done: false,
      doneAt: null,
      notified: { h48: false, h24: false },
    };
    data.tasks.push(task);
    Storage.save(data);
    return task;
  }

  function remove(data, id) {
    data.tasks = data.tasks.filter(t => t.id !== id);
    Storage.save(data);
  }

  function toggleDone(data, id) {
    const t = data.tasks.find(t => t.id === id);
    if (!t) return null;
    t.done = !t.done;
    t.doneAt = t.done ? nowSec() : null;
    Storage.save(data);
    return t;
  }

  /* Seconds left (negative once past due) */
  function secondsLeft(task) {
    return parseDue(task.due) - nowSec();
  }

  function fmtCountdown(sec) {
    if (sec < 0) return "Past due";
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  /* Urgency tiers: 2 = within 24h, 1 = within 48h, 0 = still far */
  function urgency(task) {
    const left = secondsLeft(task);
    if (left < 0) return "over";
    if (left <= 24 * 3600) return "urgent";
    if (left <= 48 * 3600) return "warn";
    return "far";
  }

  /* Sort: open first, most urgent first, ties by due time */
  function sortOpen(tasks) {
    return tasks
      .filter(t => !t.done)
      .sort((a, b) => parseDue(a.due) - parseDue(b.due));
  }

  function fmtDueDisplay(due) {
    const d = new Date(due);
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  window.Tasks = {
    add, remove, toggleDone, secondsLeft, fmtCountdown, urgency, sortOpen,
    parseDue, fmtDueLocal, fmtDueDisplay, newId,
  };
  window.TasksOpenSort = sortOpen;
})();
