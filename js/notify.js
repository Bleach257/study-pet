/* 提醒调度：
 * 1. 页面加载即请求权限（在用户手势里请求更稳，故绑定在“提醒”按钮上）
 * 2. 每 60 秒轮询一次任务，跨过 48h / 24h 阈值时弹系统通知（每任务每档只弹一次）
 * 3. 打开页面时补发“打开期间错过”的提醒（简单版：只弹当前处于 48h/24h 窗口的任务）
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
    cat: "喵喵饿了，也在等你",
    dog: "旺财摇着尾巴等你",
    hungry: "宠物饿了",
  };

  /* 检查所有未完成任务，跨过阈值就通知。返回本轮新弹的通知数。 */
  function checkTasks(data, { petName }) {
    if (permission() !== "granted") return 0;
    let fired = 0;
    for (const t of data.tasks) {
      if (t.done) continue;
      const left = Tasks.secondsLeft(t);
      // 48h 档
      if (data.settings.notify48 && !t.notified.h48 && left <= 48 * 3600 && left > 24 * 3600) {
        t.notified.h48 = true;
        if (fire(`⏰ 还有不到 48 小时：${t.title}`, `${petName}提醒你：${Tasks.fmtCountdown(left)}后截止`, `t-${t.id}-48`)) fired++;
      }
      // 24h 档
      if (data.settings.notify24 && !t.notified.h24 && left <= 24 * 3600 && left > 0) {
        t.notified.h24 = true;
        if (fire(`🚨 只剩 24 小时了：${t.title}`, `${petName}着急了：${Tasks.fmtCountdown(left)}后截止！`, `t-${t.id}-24`)) fired++;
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

  /* ---------- Service Worker 定时通知（页面关闭后浏览器仍开） ---------- */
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
      const msg = { type: "schedule", tasks: upcoming, petName: (data.pet.name || "宠物") };
      reg.active?.postMessage(msg);
      const sw = reg.active || navigator.serviceWorker.controller;
      sw.postMessage(msg);
    } catch (e) {
      console.warn("SW schedule failed:", e);
    }
  }

  window.Notify = { supported, permission, request, fire, checkTasks, startPolling, stopPolling, scheduleSW };
})();
