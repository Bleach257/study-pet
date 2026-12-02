/* 核心逻辑冒烟测试（Node 环境模拟浏览器 API）
 * 用法：node tools/smoke-test.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

/* ---------- 浏览器环境 shim ---------- */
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

console.log("== timer 统计 ==");
const base = Math.floor(new Date(new Date().setHours(0, 0, 0, 0)).getTime() / 1000); // 今日 0 点
data = window.Storage.load();
data.sessions = [
  { start: base + 3600, end: base + 7200, taskId: null },     // 今天 1 小时
  { start: base - 86400 + 3600, end: base - 86400 + 7200, taskId: null }, // 昨天 1 小时
];
eq(Math.round(window.Timer.todaySeconds(data.sessions) / 60), 60, "今日 60 分钟");
eq(Math.round(window.Timer.weekSeconds(data.sessions) / 60), 120, "本周 120 分钟（今天+昨天）");
eq(window.Timer.streakDays(data.sessions, null), 2, "连续 2 天");
eq(window.Timer.streakDays(data.sessions, { start: 1 }), 2, "学习中不影响连击");
eq(window.Timer.fmt(65), "01:05", "计时格式 65s");
eq(window.Timer.fmt(3661), "1:01:01", "计时格式 3661s");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
