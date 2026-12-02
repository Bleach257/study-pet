/* 宠物饱食度状态机
 * 规则（计划书设定）：
 *  - 学习 1 分钟 → +1 饱食度（上限 100）
 *  - 真实时间每 30 分钟 → -1（离线也结算）
 *  - 状态：fullness >= 70 开心 / 30-69 普通 / 10-29 饿 / <10 挨饿
 */
(function () {
  "use strict";

  const MINUTES = 60;             // 秒
  const DECAY_PER_SEC = 1 / (30 * MINUTES);   // 每 30 分钟掉 1 点
  const FEED_PER_SEC = 1 / (1 * MINUTES);     // 每学习 1 分钟 +1 点

  const STATES = {
    happy:    { label: "开心地打滚", sprite: "happy" },
    normal:   { label: "精神满满",   sprite: "normal" },
    hungry:   { label: "肚子有点饿了…", sprite: "hungry" },
    starving: { label: "饿得没力气了！！", sprite: "starving" },
  };

  function clamp(v) { return Math.max(0, Math.min(100, v)); }

  /* 打开页面 / 定期调用：按真实流逝时间结算衰减。
   * now 为 epoch 秒。学习进行中不衰减（正在喂食）。 */
  function settle(data, now) {
    const pet = data.pet;
    const last = (pet.lastTick ?? now);
    if (last > now) return;       // 时钟回拨，跳过
    let elapsed = now - last;
    if (data.activeSession) {
      // 学习中：暂停衰减，同时也暂停饱食度增长（喂食在会话结束时一次性结算）
      pet.fullness = clamp(pet.fullness);
      pet.lastTick = now;
      return;
    }
    pet.fullness = clamp(pet.fullness - DECAY_PER_SEC * elapsed);
    pet.lastTick = now;
  }

  /* 结束一次学习会话时，把整段时长折算为喂食（可选上限封顶）。 */
  function feedOnSessionEnd(data, sessionSeconds) {
    const pet = data.pet;
    const gained = Math.min(100 - pet.fullness, sessionSeconds / MINUTES);
    pet.fullness = clamp(pet.fullness + gained);
    pet.lastStudyEnd = Math.floor(Date.now() / 1000);
    return gained;
  }

  function stateOf(fullness) {
    if (fullness >= 70) return "happy";
    if (fullness >= 30) return "normal";
    if (fullness >= 10) return "hungry";
    return "starving";
  }

  function spriteFor(fullness) {
    return STATES[stateOf(fullness)].sprite;
  }

  function moodLabel(fullness) {
    return STATES[stateOf(fullness)].label;
  }

  window.Pet = {
    settle, feedOnSessionEnd, stateOf, spriteFor, moodLabel,
    FEED_PER_SEC, DECAY_PER_SEC, STATES,
  };
})();
