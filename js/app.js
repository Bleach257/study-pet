/* Main controller: wires together pet, timer, tasks, reminders, and UI */
(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const nowSec = () => Math.floor(Date.now() / 1000);

  /* ---------- Global state ---------- */
  const data = Storage.load();

  /* ---------- Toast ---------- */
  let toastTimer = null;
  function toast(msg, ms = 2600) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
  }

  /* ---------- Pet rendering ---------- */
  const petCanvas = $("pet-canvas");
  const petCtx = petCanvas.getContext("2d");
  const SCALE = 10;   // 16px sprite scaled 10x = 160px canvas

  // food particles (drift beside the pet while studying)
  const foods = [];   // { x, y, vy, life }

  function spawnFood() {
    foods.push({
      x: 8 + Math.random() * (petCanvas.width - 24),
      y: -8,
      vy: 0.6 + Math.random() * 0.5,
      life: 1,
    });
  }

  function drawFoods() {
    for (const f of foods) {
      Sprites.drawFood(petCtx, data.pet.type, 3, f.x, f.y);
    }
  }

  function updateFoods() {
    for (let i = foods.length - 1; i >= 0; i--) {
      const f = foods[i];
      f.y += f.vy;
      f.life -= 0.008;
      if (f.y > petCanvas.height - 14) { f.life -= 0.05; }
      if (f.life <= 0) foods.splice(i, 1);
    }
  }

  let eatAnimTimer = null;

  function renderPet() {
    if (!data.pet.type) return;
    petCtx.clearRect(0, 0, petCanvas.width, petCanvas.height);
    // ground shadow
    petCtx.fillStyle = "rgba(0,0,0,0.25)";
    petCtx.fillRect(20, petCanvas.height - 16, petCanvas.width - 40, 8);
    Sprites.drawPet(petCtx, data.pet.type, Pet.spriteFor(data.pet.fullness), SCALE);
    drawFoods();
  }

  function petAnimLoop() {
    if (!data.pet.type) return;
    updateFoods();
    if (foods.length > 0) {
      renderPet();
      petCanvas.classList.add("eating");
    } else {
      petCanvas.classList.remove("eating");
    }
    requestAnimationFrame(petAnimLoop);
  }

  /* ---------- Tiny pet in the top bar ---------- */
  const brandCanvas = $("brand-pet");
  function renderBrandPet() {
    if (!data.pet.type || !brandCanvas) return;
    const ctx = brandCanvas.getContext("2d");
    ctx.clearRect(0, 0, 32, 32);
    // 16px sprite on a 32px canvas: scale 2
    Sprites.drawPet(ctx, data.pet.type, Pet.spriteFor(data.pet.fullness), 2);
  }

  /* ---------- Fullness UI ---------- */
  function renderFullness() {
    const v = Math.round(data.pet.fullness);
    $("fullness-num").textContent = v;
    const fill = $("fullness-fill");
    fill.style.width = v + "%";
    fill.className = "fullness-fill" + (v < 30 ? " hungry" : v < 70 ? " warn" : "");
    $("pet-mood").textContent = Pet.moodLabel(data.pet.fullness);
  }

  /* ---------- Stats UI ---------- */
  function renderStats() {
    const mins = s => `${Math.round(s / 60)} min`;
    $("stat-today").textContent = mins(Timer.todaySeconds(data.sessions));
    $("stat-week").textContent = mins(Timer.weekSeconds(data.sessions));
    $("stat-streak").textContent = `${Timer.streakDays(data.sessions, data.activeSession)} ${Timer.streakDays(data.sessions, data.activeSession) === 1 ? "day" : "days"}`;
  }

  /* ---------- Timer UI ---------- */
  function renderTimer(seconds) {
    $("timer-display").textContent = Timer.fmt(seconds);
  }

  function setStudyButtonState(running) {
    const btn = $("btn-study");
    btn.textContent = running ? "■ Stop Studying" : "▶ Start Studying";
    btn.classList.toggle("btn-stop", running);
    btn.classList.toggle("btn-start", !running);
    document.body.classList.toggle("studying", running);
  }

  /* ---------- Task UI ---------- */
  function taskLi(t) {
    const li = document.createElement("li");
    li.className = `task-item prio-${t.prio}${t.done ? " done-item" : ""}`;
    li.dataset.id = t.id;

    const check = document.createElement("button");
    check.className = "check";
    check.textContent = t.done ? "✔" : "";
    check.title = t.done ? "Mark as not done" : "Complete";
    check.addEventListener("click", () => onToggleTask(t.id));

    const title = document.createElement("div");
    title.className = "title";
    title.textContent = t.title;

    const meta = document.createElement("div");
    meta.className = "meta";
    const left = Tasks.secondsLeft(t);
    const urgency = Tasks.urgency(t);
    const cd = document.createElement("span");
    cd.className = `countdown ${urgency === "urgent" ? "urgent" : urgency === "warn" ? "warn" : ""}`;
    cd.textContent = t.done ? "Done" : `⏱ ${Tasks.fmtCountdown(left)}`;
    const due = document.createElement("span");
    due.textContent = `📅 ${Tasks.fmtDueDisplay(t.due)}`;
    const prio = document.createElement("span");
    prio.textContent = { high: "🔴 High", med: "🟡 Med", low: "🟢 Low" }[t.prio] || "🟡 Med";
    meta.append(cd, due, prio);

    li.append(check, title, meta);

    if (t.note) {
      const note = document.createElement("div");
      note.className = "note";
      note.textContent = `📝 ${t.note}`;
      li.append(note);
    }

    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "✕ Delete";
    del.addEventListener("click", () => onDelTask(t.id));
    li.append(del);

    return li;
  }

  function renderTasks() {
    const open = Tasks.sortOpen(data.tasks);
    const done = data.tasks.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    const list = $("task-list");
    list.replaceChildren(...open.map(taskLi));
    $("done-list").replaceChildren(...done.map(taskLi));
    $("done-count").textContent = done.length;

    // 'studying for' dropdown
    const sel = $("session-task-select");
    const cur = sel.value;
    sel.replaceChildren(new Option("— No linked task —", ""));
    for (const t of open) {
      sel.append(new Option(t.title.length > 24 ? t.title.slice(0, 24) + "…" : t.title, t.id));
    }
    if ([...sel.options].some(o => o.value === cur)) sel.value = cur;

    Notify.scheduleSW(data);
  }

  function onToggleTask(id) {
    const t = Tasks.toggleDone(data, id);
    if (t && t.done) toast(`🎉 Done: "${t.title}"! ${data.pet.name} is proud of you`);
    renderTasks();
  }

  function onDelTask(id) {
    const t = data.tasks.find(x => x.id === id);
    if (t && confirm(`Delete task "${t.title}"?`)) {
      Tasks.remove(data, id);
      renderTasks();
    }
  }

  $("task-form").addEventListener("submit", e => {
    e.preventDefault();
    const title = $("task-title").value;
    const due = $("task-due").value;
    if (!title || !due) return;
    if (Tasks.parseDue(due) < nowSec()) {
      toast("⚠️ This deadline is in the past — saving anyway");
    }
    Tasks.add(data, { title, due, prio: $("task-priority").value, note: $("task-note").value });
    $("task-form").reset();
    $("task-priority").value = "med";
    renderTasks();
    toast("✅ Task added");
  });

  /* ---------- Study toggle ---------- */
  const timer = Timer.create(data, {
    onTick(sec) { renderTimer(sec); },
    onStart() {
      setStudyButtonState(true);
      $("session-task-select").disabled = true;
      startEatingAnim();
      renderStats();
    },
    onStop(session) {
      setStudyButtonState(false);
      $("session-task-select").disabled = false;
      renderTimer(0);
      const mins = Math.round((session.end - session.start) / 60);
      const gained = Pet.feedOnSessionEnd(data, session.end - session.start);
      toast(`🍖 Studied ${mins} min — ${data.pet.name}'s fullness +${Math.round(gained)}`);
      renderFullness();
      renderStats();
      renderStatsChart();
      renderBrandPet();
      renderPet();
    },
  });

  function startEatingAnim() {
    if (eatAnimTimer) return;
    eatAnimTimer = setInterval(() => {
      if (foods.length < 6) spawnFood();
    }, 900);
  }
  function stopEatingAnim() { clearInterval(eatAnimTimer); eatAnimTimer = null; }

  $("btn-study").addEventListener("click", () => {
    if (timer.isRunning()) {
      timer.stop();
      stopEatingAnim();
    } else {
      timer.start($("session-task-select").value || null);
      toast(`${data.pet.name} is eating — keep it up!`);
    }
  });

  /* ---------- Notification button ---------- */
  function renderNotifyBtn() {
    const btn = $("btn-notify");
    const p = Notify.permission();
    const txt = p === "granted" ? "🔔 Reminders: on" : p === "denied" ? "🔕 Reminders: blocked" : "🔔 Reminders: off";
    btn.textContent = txt;
  }

  $("btn-notify").addEventListener("click", async () => {
    const p = await Notify.request();
    renderNotifyBtn();
    if (p === "granted") {
      Notify.fire("🔔 Reminders enabled", "You'll be notified 48/24 hours before each deadline", "welcome");
      Notify.checkTasks(data, { petName: data.pet.name || "your pet" });
      Notify.startPolling(data, () => data.pet.name || "your pet");
    } else if (p === "denied") {
      toast("Reminders were blocked by the browser — re-enable them via the padlock icon in the address bar");
    }
  });

  /* ---------- Study stats chart ---------- */
  let statsGran = "day";
  const statsChart = $("stats-chart");

  function renderStatsChart() {
    if (!data.pet.type || !window.Stats) return;
    Stats.render(statsChart, data.sessions, data.activeSession, statsGran);
    // restore the table's expanded state
    if (statsTableOpen) {
      const t = statsChart.querySelector(".stats-table");
      if (t) t.classList.remove("hidden");
    }
  }

  let statsTableOpen = false;

  document.querySelectorAll(".btn-gran").forEach(btn => {
    btn.addEventListener("click", () => {
      statsGran = btn.dataset.g;
      document.querySelectorAll(".btn-gran").forEach(b => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      renderStatsChart();
    });
  });

  $("btn-stats-table").addEventListener("click", () => {
    statsTableOpen = !statsTableOpen;
    if (statsChart._toggleTable) statsChart._toggleTable();
  });

  /* ---------- Pet selection ---------- */
  function renderPicker() {
    const grid = $("picker-grid");
    grid.replaceChildren();
    for (const key of Sprites.PETS) {
      const pet = Sprites.SPRITES[key];
      const cell = document.createElement("button");
      cell.className = "picker-cell";
      cell.type = "button";
      const cv = document.createElement("canvas");
      cv.width = 64; cv.height = 64;
      const ctx = cv.getContext("2d");
      Sprites.drawPet(ctx, key, "normal", 4);
      const name = document.createElement("div");
      name.className = "pname";
      name.textContent = `${pet.name} · ${pet.desc}`;
      cell.append(cv, name);
      cell.addEventListener("click", () => choosePet(key));
      grid.append(cell);
    }
  }

  function choosePet(key) {
    data.pet.type = key;
    data.pet.name = Sprites.SPRITES[key].name;
    data.pet.fullness = 100;
    data.pet.lastTick = nowSec();
    Storage.save(data);
    $("pet-picker").classList.add("hidden");
    renderPet();
    renderBrandPet();
    renderFullness();
    renderStatsChart();
    toast(`🎉 Welcome home, ${data.pet.name}!`);
  }

  /* ---------- Main loop ---------- */
  function idleLoop() {
    // settle decay and refresh the UI every 30 seconds
    Pet.settle(data, nowSec());
    renderFullness();
    renderStats();
    Storage.save(data);
    setTimeout(idleLoop, 30000);
  }

  /* ---------- Init ---------- */
  function init() {
    // sprite data self-check
    const problems = Sprites.validate();
    if (problems.length) console.warn("sprite problems:", problems);

    renderPicker();

    if (!data.pet.type) {
      $("pet-picker").classList.remove("hidden");
    } else {
      Pet.settle(data, nowSec());
      renderPet();
      renderBrandPet();
      renderFullness();
    }

    // default due date: tomorrow, same time
    $("task-due").value = Tasks.fmtDueLocal(new Date(Date.now() + 86400000));

    renderStats();
    renderStatsChart();
    renderTasks();
    renderNotifyBtn();

    // restore the study session
    if (data.activeSession) {
      timer.resume();
      renderTimer(nowSec() - data.activeSession.start);
      toast("⏱ Restored your in-progress study session");
    }

    // start reminder polling (if permission granted)
    if (Notify.permission() === "granted") {
      Notify.checkTasks(data, { petName: data.pet.name || "your pet" });
      Notify.startPolling(data, () => data.pet.name || "your pet");
    }

    // register the Service Worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(e => console.warn("SW register failed:", e));
    }

    petAnimLoop();
    idleLoop();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
