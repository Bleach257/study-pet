/* StudyPet Service Worker
 * - 简单缓存优先策略（离线可打开）
 * - 接收页面发来的任务列表，在 48h / 24h 阈值时刻弹通知（页面关闭后仍有效，只要浏览器在运行）
 */
const CACHE = "studypet-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./js/storage.js",
  "./js/sprites.js",
  "./js/pet.js",
  "./js/timer.js",
  "./js/tasks.js",
  "./js/notify.js",
  "./js/app.js",
  "./manifest.json",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match("./index.html")))
  );
});

/* ---------- 定时提醒 ---------- */
let scheduled = [];   // [{ id, title, due, notified48, notified24 }]
let petName = "宠物";
let alarmTimer = null;

const H48 = 48 * 3600;
const H24 = 24 * 3600;

function fire(title, body, tag) {
  return self.registration.showNotification(title, {
    body, tag, icon: "./assets/icons/icon-192.png", renotify: true,
  });
}

function alarmTick() {
  const now = Math.floor(Date.now() / 1000);
  for (const t of scheduled) {
    const left = t.due - now;
    if (!t.notified48 && left <= H48 && left > H24) {
      t.notified48 = true;
      fire(`⏰ 还有不到 48 小时：${t.title}`, `${petName}提醒你：抓紧安排时间`, `t-${t.id}-48`);
    }
    if (!t.notified24 && left <= H24 && left > 0) {
      t.notified24 = true;
      fire(`🚨 只剩 24 小时了：${t.title}`, `${petName}着急了：快去完成！`, `t-${t.id}-24`);
    }
    if (left <= 0) {
      fire(`‼️ 已到截止：${t.title}`, `${petName}看着这个任务过期了…`, `t-${t.id}-over`);
      t.notified48 = true; t.notified24 = true;
    }
  }
  // 已过期的任务移出队列
  scheduled = scheduled.filter(t => t.due - Math.floor(Date.now() / 1000) > -3600);
  // 队列空了就停表，省资源
  if (scheduled.length === 0 && alarmTimer) {
    clearInterval(alarmTimer);
    alarmTimer = null;
  }
}

self.addEventListener("message", e => {
  const msg = e.data;
  if (!msg || msg.type !== "schedule") return;
  petName = msg.petName || petName;
  // 合并：保留已有进度（已通知的档位不重弹）
  for (const t of msg.tasks) {
    const existing = scheduled.find(s => s.id === t.id);
    if (existing) {
      existing.title = t.title;
      existing.due = t.due;
      // 页面端已经弹过的档位，同步进来避免重复
      existing.notified48 = existing.notified48 || t.notified48;
      existing.notified24 = existing.notified24 || t.notified24;
    } else {
      scheduled.push({ ...t });
    }
  }
  // 移除不再需要的
  const ids = new Set(msg.tasks.map(t => t.id));
  scheduled = scheduled.filter(s => ids.has(s.id) || s.due - Math.floor(Date.now() / 1000) <= 0);
  if (scheduled.length > 0 && !alarmTimer) {
    alarmTimer = setInterval(alarmTick, 60 * 1000);
    alarmTick();
  }
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ("focus" in c) return c.focus();
      }
      return self.clients.openWindow("./index.html");
    })
  );
});
