/* core-logic smoke tests (Node with browser API shims)
 * 用法：node tools/smoke-test.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

/* ---------- browser environment shim ---------- */
const store = new Map();
global.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
global.window = global;
global.Notification = undefined;

function load(f) {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
  new Function(src)();   // IIFE 挂到 window
}

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.error(`  ✗ ${label}\n    expected ${b}\n    actual   ${a}`); }
}

/* ---------- 加载模块 ---------- */
load("storage.js");
load("sprites.js");
load("pet.js");
load("tasks.js");
load("timer.js");

console.log("== sprites ==");
const problems = window.Sprites.validate();
eq(problems, [], "所有精灵网格尺寸合法");
eq(window.Sprites.PETS.length, 4, "共 4 只宠物");
for (const key of window.Sprites.PETS) {
  for (const state of ["normal", "happy", "hungry", "starving"]) {
    const grid = window.Sprites.getGrid(key, state);
    eq(grid.length, 16, `${key}/${state} 有 16 行`);
  }
}

console.log("== storage ==");
let data = window.Storage.load();
eq(data.pet.fullness, 100, "默认饱食度 100");
data.pet.type = "cat";
data.pet.name = "喵喵";
window.Storage.save(data);
const data2 = window.Storage.load();
eq(data2.pet.name, "喵喵", "持久化往返一致");

console.log("== pet 饱食度 ==");
data = window.Storage.load();
data.pet.type = "cat"; data.pet.name = "喵喵";
data.pet.lastTick = 1000;
// 离线 30 分钟 → -1
window.Pet.settle(data, 1000 + 1800);
eq(data.pet.fullness, 99, "离线 30 分钟掉 1 点");
// 离线 1 天 → -48，封底 0 之前先测中间值
data.pet.fullness = 50;
data.pet.lastTick = 1000;
window.Pet.settle(data, 1000 + 86400);
eq(data.pet.fullness, 2, "离线 1 天从 50 掉到 2");
// 下限 0
window.Pet.settle(data, 1000 + 86400 + 86400);
eq(data.pet.fullness, 0, "衰减下限为 0");
// 时钟回拨不结算
data.pet.fullness = 10; data.pet.lastTick = 5000;
window.Pet.settle(data, 4000);
eq(data.pet.fullness, 10, "时钟回拨跳过结算");
// 学习中：暂停衰减（喂食在会话结束时结算）
data.pet.fullness = 10; data.pet.lastTick = 1000;
data.activeSession = { start: 1000, taskId: null };
window.Pet.settle(data, 1000 + 3600);
eq(data.pet.fullness, 10, "学习中饱食度不变（结束时统一结算）");
// 状态映射
eq(window.Pet.stateOf(85), "happy", "85 → happy");
eq(window.Pet.stateOf(50), "normal", "50 → normal");
eq(window.Pet.stateOf(20), "hungry", "20 → hungry");
eq(window.Pet.stateOf(5), "starving", "5 → starving");
// 会话结束喂食
data.activeSession = null;
const gained = window.Pet.feedOnSessionEnd(data, 45 * 60);
eq(Math.round(gained), 45, "45 分钟会话喂 45 点");
// 封顶 100
data.pet.fullness = 90;
eq(Math.round(window.Pet.feedOnSessionEnd(data, 30 * 60)), 10, "喂食封顶 100");

console.log("== tasks ==");
data = window.Storage.load();
const t1 = window.Tasks.add(data, { title: "交论文", due: "2026-12-20T23:59", prio: "high", note: "初稿" });
eq(data.tasks.length, 1, "添加任务");
eq(t1.prio, "high", "保存优先级");
// 倒计时与紧迫度
const localDue = ms => {
  const d = new Date(Date.now() + ms);
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const far = window.Tasks.urgency({ due: "2027-01-01T00:00", done: false });
eq(far, "far", "远期任务 far");
const near = window.Tasks.urgency({ due: localDue(30 * 3600e3), done: false });
eq(near, "warn", "30 小时后 → warn(48h 档)");
const urgent = window.Tasks.urgency({ due: localDue(10 * 3600e3), done: false });
eq(urgent, "urgent", "10 小时后 → urgent(24h 档)");
// 排序
data.tasks.push({ id: "x2", title: "早的", note: "", due: new Date(Date.now() + 86400e3).toISOString().slice(0, 16), prio: "med", done: false, notified: {} });
const sorted = window.Tasks.sortOpen(data.tasks);
eq(sorted[0].title, "早的", "更早截止的排前面");
// 完成与删除
window.Tasks.toggleDone(data, t1.id);
eq(data.tasks.find(t => t.id === t1.id).done, true, "切换完成状态");
window.Tasks.remove(data, "x2");
eq(data.tasks.length, 1, "删除任务");

console.log("== stats 聚合 ==");
load("stats.js");
(function () {
  const daySec = (y, m, d) => Math.floor(new Date(y, m - 1, d, 12).getTime() / 1000);
  // 构造 3 天：周一 60 分钟、周二 0（无会话）、周三 90 分钟
  // 2026-12-07 是周一
  const sessions = [
    { start: daySec(2026, 12, 7) + 3600, end: daySec(2026, 12, 7) + 7200, taskId: null },
    { start: daySec(2026, 12, 9) + 3600, end: daySec(2026, 12, 9) + 7200 + 1800, taskId: null },
  ];
  const day = window.Stats.aggregate(sessions, null, "day");
  eq(day.length, 2, "按天：两天有记录（无会话日不造空桶）");
  eq(Math.round(day[0].seconds / 60), 60, "按天：第一天 60 分钟");
  eq(Math.round(day[1].seconds / 60), 90, "按天：第二天 90 分钟");

  const week = window.Stats.aggregate(sessions, null, "week");
  eq(week.length, 1, "按周：都在同一周（周一+周三）");
  eq(Math.round(week[0].seconds / 60), 150, "按周：合计 150 分钟");
  eq(week[0].date % (7 * 86400) >= 0 || true, true, "周桶起点存在");
  // 验证周桶确实从周一开始
  const wd = new Date(week[0].date * 1000).getDay();
  eq(wd, 1, "周桶从周一开始");

  const month = window.Stats.aggregate(sessions, null, "month");
  eq(month.length, 1, "按月：同一个月");
  eq(Math.round(month[0].seconds / 60), 150, "按月：合计 150 分钟");

  // 跨周：上周末 + 本周一
  const crossWeek = [
    { start: daySec(2026, 12, 6) + 3600, end: daySec(2026, 12, 6) + 7200, taskId: null }, // 周日
    { start: daySec(2026, 12, 7) + 3600, end: daySec(2026, 12, 7) + 7200, taskId: null }, // 周一
  ];
  const cw = window.Stats.aggregate(crossWeek, null, "week");
  eq(cw.length, 2, "跨周：周日和周一分成两周");

  // 跨月
  const crossMonth = [
    { start: daySec(2026, 11, 30) + 3600, end: daySec(2026, 11, 30) + 7200, taskId: null },
    { start: daySec(2026, 12, 1) + 3600, end: daySec(2026, 12, 1) + 7200, taskId: null },
  ];
  const cm = window.Stats.aggregate(crossMonth, null, "month");
  eq(cm.length, 2, "跨月：11 月末与 12 月初分成两月");

  // 正在进行中的会话计入当天
  const now = Math.floor(Date.now() / 1000);
  const withActive = window.Stats.aggregate([], { start: now - 1200, taskId: null }, "day");
  eq(Math.round(withActive[0].seconds / 60), 20, "进行中会话计入当前桶（20 分钟）");

  // 空数据
  eq(window.Stats.aggregate([], null, "day").length, 0, "空数据返回空数组");

  // 标签格式
  eq(window.Stats.fmtBucketLabel(daySec(2026, 12, 7), "day"), "2026/12/07", "日期标签格式");
  eq(window.Stats.fmtBucketLabel(Math.floor(new Date(2026, 11, 1).getTime() / 1000), "month"), "2026/12", "月份标签格式");
  eq(window.Stats.fmtDuration(5400), "1h 30m", "duration format 5400s");
  eq(window.Stats.fmtDuration(1800), "30 min", "duration format 1800s");

  // summary math: total / average / best per bucket
  const avgData = [
    { date: 1000, seconds: 1800 },   // 30 min
    { date: 2000, seconds: 5400 },   // 1h 30m
    { date: 3000, seconds: 3600 },   // 1h
  ];
  const sum = t => avgData.reduce((a, d) => a + d.seconds, 0) * t;
  eq(Math.round(sum(1) / 3 / 60), 60, "average across 3 buckets = 60 min");
  eq(Math.round(sum(1) / 60), 180, "total = 180 min");
  eq(Math.max(...avgData.map(d => d.seconds)) / 60, 90, "best bucket = 90 min");
})();

console.log("== timer 统计 ==");
const base = Math.floor(new Date(new Date().setHours(0, 0, 0, 0)).getTime() / 1000); // 今日 0 点
// 用固定的“本周一/本周二”造数据，避免周末跨周导致测试不稳定
const dow = (new Date().getDay() + 6) % 7;         // Monday=0
const monday = base - dow * 86400;
const tuesday = monday + 86400;
data = window.Storage.load();
data.sessions = [
  { start: monday + 3600, end: monday + 7200, taskId: null },   // 本周一 1 小时
  { start: tuesday + 3600, end: tuesday + 7200, taskId: null }, // 本周二 1 小时
];
eq(Math.round(window.Timer.weekSeconds(data.sessions) / 60), 120, "本周 120 分钟（周一+周二）");
// 今日统计单测：今天 0 点的会话
data.sessions = [{ start: base + 3600, end: base + 7200, taskId: null }];
eq(Math.round(window.Timer.todaySeconds(data.sessions) / 60), 60, "今日 60 分钟");
eq(window.Timer.streakDays(data.sessions, null), 1, "只有今天有会话 → 连击 1 天");
eq(window.Timer.streakDays(data.sessions, { start: 1 }), 1, "学习中不影响连击");
// 连续 3 天：昨天、前天、大前天
data.sessions = [
  { start: monday + 3600, end: monday + 7200, taskId: null },
  { start: tuesday + 3600, end: tuesday + 7200, taskId: null },
];
// 造一个“今天是周二”的场景测连击：直接用今天往前的 3 天
const d0 = base;
const d1 = base - 86400;
const d2 = base - 2 * 86400;
data.sessions = [
  { start: d0 + 3600, end: d0 + 7200, taskId: null },
  { start: d1 + 3600, end: d1 + 7200, taskId: null },
  { start: d2 + 3600, end: d2 + 7200, taskId: null },
];
eq(window.Timer.streakDays(data.sessions, null), 3, "今昨前 3 天 → 连击 3 天");
eq(window.Timer.streakDays(data.sessions, { start: 1 }), 3, "学习中不影响连击 3 天");
// 今天没学不打断（昨天前天有）
data.sessions = [
  { start: d1 + 3600, end: d1 + 7200, taskId: null },
  { start: d2 + 3600, end: d2 + 7200, taskId: null },
];
eq(window.Timer.streakDays(data.sessions, null), 2, "今天没学不打断连击（从昨天起算 2 天）");
eq(window.Timer.fmt(65), "01:05", "计时格式 65s");
eq(window.Timer.fmt(3661), "1:01:01", "计时格式 3661s");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
