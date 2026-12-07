/* localStorage wrapper: one data object + version number, easy to migrate */
(function () {
  "use strict";

  const KEY = "studypet-data-v1";

  const DEFAULTS = {
    version: 1,
    pet: { type: null, name: null, fullness: 100, lastTick: null, lastStudyEnd: null },
    activeSession: null,          // { start: epoch seconds, taskId: id|null }
    sessions: [],                 // [{ start, end, taskId }]
    tasks: [],                    // [{ id, title, note, due: "YYYY-MM-DDTHH:mm", prio, done, doneAt, lastNotifiedLevel }]
    settings: { notify48: true, notify24: true, notified: {} },
  };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return structuredClone(DEFAULTS);
      const data = JSON.parse(raw);
      return Object.assign(structuredClone(DEFAULTS), data, {
        pet: Object.assign({}, DEFAULTS.pet, data.pet || {}),
        settings: Object.assign({}, DEFAULTS.settings, data.settings || {}),
      });
    } catch (e) {
      console.warn("storage load failed, resetting:", e);
      return structuredClone(DEFAULTS);
    }
  }

  function save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      console.warn("storage save failed:", e);
    }
  }

  window.Storage = { KEY, DEFAULTS, load, save };
})();
