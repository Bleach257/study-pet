/* StudyPet Service Worker
 * - cache-first strategy (opens offline)
 * - receive the task list from the page and fire notifications at the 48h / 24h thresholds (works with the page closed, while the browser runs)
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

/* ---------- Timed reminders ---------- */
let scheduled = [];   // [{ id, title, due, notified48, notified24 }]
let petName = "your pet";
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
      fire(`⏰ Under 48 hours left: ${t.title}`, `${petName} reminds you: plan your time`, `t-${t.id}-48`);
    }
    if (!t.notified24 && left <= H24 && left > 0) {
      t.notified24 = true;
      fire(`🚨 Only 24 hours left: ${t.title}`, `${petName} is anxious: get it done!`, `t-${t.id}-24`);
    }
    if (left <= 0) {
      fire(`‼️ Deadline reached: ${t.title}`, `${petName} watched this one expire…`, `t-${t.id}-over`);
      t.notified48 = true; t.notified24 = true;
    }
  }
  // drop tasks that are past due from the queue
  scheduled = scheduled.filter(t => t.due - Math.floor(Date.now() / 1000) > -3600);
  // stop the interval when the queue empties, to save resources
  if (scheduled.length === 0 && alarmTimer) {
    clearInterval(alarmTimer);
    alarmTimer = null;
  }
}

self.addEventListener("message", e => {
  const msg = e.data;
  if (!msg || msg.type !== "schedule") return;
  petName = msg.petName || petName;
  // merge: keep existing progress (tiers already notified don't re-fire)
  for (const t of msg.tasks) {
    const existing = scheduled.find(s => s.id === t.id);
    if (existing) {
      existing.title = t.title;
      existing.due = t.due;
      // sync tiers the page already fired to avoid duplicates
      existing.notified48 = existing.notified48 || t.notified48;
      existing.notified24 = existing.notified24 || t.notified24;
    } else {
      scheduled.push({ ...t });
    }
  }
  // remove tasks no longer scheduled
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
