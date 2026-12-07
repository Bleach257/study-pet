/* 主控制器：串联宠物、计时、任务、提醒、UI */
(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const nowSec = () => Math.floor(Date.now() / 1000);

  /* ---------- 全局状态 ---------- */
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

  /* ---------- 宠物渲染 ---------- */
  const petCanvas = $("pet-canvas");
  const petCtx = petCanvas.getContext("2d");
  const SCALE = 10;   // 16px 精灵放大 10 倍 = 160px 画布

  // 食物粒子（学习中在宠物旁边漂浮）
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
    // 地面阴影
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

  /* ---------- 顶栏小宠物 ---------- */
  const brandCanvas = $("brand-pet");
  function renderBrandPet() {
    if (!data.pet.type || !brandCanvas) return;
    const ctx = brandCanvas.getContext("2d");
    ctx.clearRect(0, 0, 32, 32);
    // 32px 画布画 16px 精灵：scale 2
    Sprites.drawPet(ctx, data.pet.type, Pet.spriteFor(data.pet.fullness), 2);
  }

  /* ---------- 饱食度 UI ---------- */
  function renderFullness() {
    const v = Math.round(data.pet.fullness);
    $("fullness-num").textContent = v;
    const fill = $("fullness-fill");
    fill.style.width = v + "%";
    fill.className = "fullness-fill" + (v < 30 ? " hungry" : v < 70 ? " warn" : "");
    $("pet-mood").textContent = Pet.moodLabel(data.pet.fullness);
  }

  /* ---------- 统计 UI ---------- */
  function renderStats() {
    const mins = s => `${Math.round(s / 60)} 分钟`;
    $("stat-today").textContent = mins(Timer.todaySeconds(data.sessions));
    $("stat-week").textContent = mins(Timer.weekSeconds(data.sessions));
    $("stat-streak").textContent = `${Timer.streakDays(data.sessions, data.activeSession)} 天`;
  }

  /* ---------- 计时器 UI ---------- */
  function renderTimer(seconds) {
    $("timer-display").textContent = Timer.fmt(seconds);
  }

  function setStudyButtonState(running) {
    const btn = $("btn-study");
    btn.textContent = running ? "■ 结束学习" : "▶ 开始学习";
    btn.classList.toggle("btn-stop", running);
    btn.classList.toggle("btn-start", !running);
    document.body.classList.toggle("studying", running);
  }

  /* ---------- 任务 UI ---------- */
  function taskLi(t) {
    const li = document.createElement("li");
    li.className = `task-item prio-${t.prio}${t.done ? " done-item" : ""}`;
    li.dataset.id = t.id;

    const check = document.createElement("button");
    check.className = "check";
    check.textContent = t.done ? "✔" : "";
    check.title = t.done ? "标记为未完成" : "完成";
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
    cd.textContent = t.done ? "已完成" : `⏱ ${Tasks.fmtCountdown(left)}`;
    const due = document.createElement("span");
    due.textContent = `📅 ${Tasks.fmtDueDisplay(t.due)}`;
    const prio = document.createElement("span");
    prio.textContent = { high: "🔴 高", med: "🟡 中", low: "🟢 低" }[t.prio] || "🟡 中";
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
    del.textContent = "✕ 删除";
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

    // “为这个任务学习”下拉
    const sel = $("session-task-select");
    const cur = sel.value;
    sel.replaceChildren(new Option("— 无关联任务 —", ""));
    for (const t of open) {
      sel.append(new Option(t.title.length > 24 ? t.title.slice(0, 24) + "…" : t.title, t.id));
    }
    if ([...sel.options].some(o => o.value === cur)) sel.value = cur;

    Notify.scheduleSW(data);
  }

  function onToggleTask(id) {
    const t = Tasks.toggleDone(data, id);
    if (t && t.done) toast(`🎉 完成「${t.title}」！${data.pet.name}替你开心`);
    renderTasks();
  }

  function onDelTask(id) {
    const t = data.tasks.find(x => x.id === id);
    if (t && confirm(`删除任务「${t.title}」？`)) {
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
      toast("⚠️ 截止时间已在过去，仍会保存");
    }
    Tasks.add(data, { title, due, prio: $("task-priority").value, note: $("task-note").value });
    $("task-form").reset();
    $("task-priority").value = "med";
    renderTasks();
    toast("✅ 任务已添加");
  });

  /* ---------- 学习开关 ---------- */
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
      toast(`🍖 学习 ${mins} 分钟，${data.pet.name}的饱食度 +${Math.round(gained)}`);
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
      toast(`${data.pet.name}开始吃饭啦，好好加油！`);
    }
  });

  /* ---------- 通知按钮 ---------- */
  function renderNotifyBtn() {
    const btn = $("btn-notify");
    const p = Notify.permission();
    const txt = p === "granted" ? "🔔 提醒：已开启" : p === "denied" ? "🔕 提醒：被拒绝" : "🔔 提醒：未开启";
    btn.textContent = txt;
  }

  $("btn-notify").addEventListener("click", async () => {
    const p = await Notify.request();
    renderNotifyBtn();
    if (p === "granted") {
      Notify.fire("🔔 提醒已开启", "任务截止前 48/24 小时会通知你", "welcome");
      Notify.checkTasks(data, { petName: data.pet.name || "宠物" });
      Notify.startPolling(data, () => data.pet.name || "宠物");
    } else if (p === "denied") {
      toast("提醒被浏览器拒绝了，可在地址栏权限设置里重新允许");
    }
  });

  /* ---------- 学习统计图表 ---------- */
  let statsGran = "day";
  const statsChart = $("stats-chart");

  function renderStatsChart() {
    if (!data.pet.type || !window.Stats) return;
    Stats.render(statsChart, data.sessions, data.activeSession, statsGran);
    // 恢复表格展开状态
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

  /* ---------- 宠物选择 ---------- */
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
    toast(`🎉 欢迎回家，${data.pet.name}！`);
  }

  /* ---------- 主循环 ---------- */
  function idleLoop() {
    // 每 30 秒结算一次衰减并刷新 UI
    Pet.settle(data, nowSec());
    renderFullness();
    renderStats();
    Storage.save(data);
    setTimeout(idleLoop, 30000);
  }

  /* ---------- 初始化 ---------- */
  function init() {
    // 精灵数据自检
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

    // 默认截止时间：明天此刻
    $("task-due").value = Tasks.fmtDueLocal(new Date(Date.now() + 86400000));

    renderStats();
    renderStatsChart();
    renderTasks();
    renderNotifyBtn();

    // 恢复学习会话
    if (data.activeSession) {
      timer.resume();
      renderTimer(nowSec() - data.activeSession.start);
      toast("⏱ 已恢复正在进行的计时");
    }

    // 启动提醒轮询（若已授权）
    if (Notify.permission() === "granted") {
      Notify.checkTasks(data, { petName: data.pet.name || "宠物" });
      Notify.startPolling(data, () => data.pet.name || "宠物");
    }

    // 注册 Service Worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(e => console.warn("SW register failed:", e));
    }

    petAnimLoop();
    idleLoop();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
