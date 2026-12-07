/* Pet fullness state machine
 * Rules (from the plan):
 *  - each minute studied -> +1 fullness (max 100)
 *  - each minute studied -> +1 fullness (max 100)
 *  - real time each 30 minutes -> -1 (settled while offline too)
 *  - states: fullness >= 70 happy / 30-69 normal / 10-29 hungry / <10 starving
 */
(function () {
  "use strict";

  const MINUTES = 60;             // seconds
  const DECAY_PER_SEC = 1 / (30 * MINUTES);   // -1 point per 30 minutes
  const FEED_PER_SEC = 1 / (1 * MINUTES);     // +1 point per minute studied

  const STATES = {
    happy:    { label: "Rolling around happily", sprite: "happy" },
    normal:   { label: "Feeling great",          sprite: "normal" },
    hungry:   { label: "Getting a bit hungry…",  sprite: "hungry" },
    starving: { label: "Too hungry to move!!",   sprite: "starving" },
  };

  function clamp(v) { return Math.max(0, Math.min(100, v)); }

  /* Called on page load / periodically: settle decay by real elapsed time.
   * now is epoch seconds. No decay while a session is running (feeding). */
  function settle(data, now) {
    const pet = data.pet;
    const last = (pet.lastTick ?? now);
    if (last > now) return;       // clock skew backwards; skip
    let elapsed = now - last;
    if (data.activeSession) {
      // session running: pause both decay and growth (feeding settles once at session end)
      pet.fullness = clamp(pet.fullness);
      pet.lastTick = now;
      return;
    }
    pet.fullness = clamp(pet.fullness - DECAY_PER_SEC * elapsed);
    pet.lastTick = now;
  }

  /* At session end, convert its duration into feeding (capped at 100). */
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
