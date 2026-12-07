/* Study stats: daily/weekly/monthly aggregation + SVG line chart + crosshair tooltip + table view */
(function () {
  "use strict";

  /* ---------- Aggregate: sessions -> [{ date, seconds }] ---------- */

  function dayKey(sec) {
    const d = new Date(sec * 1000);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }

  function startOfDaySec(d = new Date()) {
    return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000);
  }

  /* Bucket = day:bucket each session's duration into its start day (aligned to local midnight; the last day includes the in-progress session) */
  function byDay(sessions, activeSession) {
    const buckets = new Map();
    const add = (sec, dur) => {
      const k = dayKey(sec);
      const b = buckets.get(k) || { date: startOfDaySec(new Date(sec * 1000)), seconds: 0 };
      b.seconds += dur;
      buckets.set(k, b);
    };
    for (const s of sessions) add(s.start, s.end - s.start);
    if (activeSession) {
      add(activeSession.start, Math.max(0, Math.floor(Date.now() / 1000) - activeSession.start));
    }
    return [...buckets.values()].sort((a, b) => a.date - b.date);
  }

  /* Bucket = week (weeks start Monday) */
  function byWeek(sessions, activeSession) {
    const dayBuckets = byDay(sessions, activeSession);
    const weeks = new Map();
    for (const b of dayBuckets) {
      const d = new Date(b.date * 1000);
      const offset = (d.getDay() + 6) % 7;   // Monday=0
      const weekStart = b.date - offset * 86400;
      const w = weeks.get(weekStart) || { date: weekStart, seconds: 0 };
      w.seconds += b.seconds;
      weeks.set(weekStart, w);
    }
    return [...weeks.values()].sort((a, b) => a.date - b.date);
  }

  /* Bucket = month */
  function byMonth(sessions, activeSession) {
    const dayBuckets = byDay(sessions, activeSession);
    const months = new Map();
    for (const b of dayBuckets) {
      const d = new Date(b.date * 1000);
      const monthStart = Math.floor(new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000);
      const m = months.get(monthStart) || { date: monthStart, seconds: 0 };
      m.seconds += b.seconds;
      months.set(monthStart, m);
    }
    return [...months.values()].sort((a, b) => a.date - b.date);
  }

  /* Aggregate entry point */
  function aggregate(sessions, activeSession, granularity) {
    if (granularity === "week") return byWeek(sessions, activeSession);
    if (granularity === "month") return byMonth(sessions, activeSession);
    return byDay(sessions, activeSession);
  }

  /* ---------- Formatting ---------- */
  const pad = n => String(n).padStart(2, "0");

  function fmtBucketLabel(dateSec, granularity) {
    const d = new Date(dateSec * 1000);
    if (granularity === "month") return `${d.getFullYear()}/${pad(d.getMonth() + 1)}`;
    if (granularity === "week") {
      const end = new Date((dateSec + 6 * 86400) * 1000);
      return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}–${pad(end.getMonth() + 1)}/${pad(end.getDate())}`;
    }
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  }

  function fmtMinutes(sec) {
    return Math.round(sec / 60);
  }

  function fmtMinutesCompact(sec) {
    const m = Math.round(sec / 60);
    if (m < 100) return String(m);
    return m >= 1000 ? `${Math.round(m / 100) / 10}K` : String(m);
  }

  function fmtDuration(sec) {
    const m = Math.round(sec / 60);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  /* ---------- SVG line chart rendering ---------- */
  /* Spec highlights: 2px line, 8px+ point markers with a 2px surface ring, ~10% area wash,
     1px solid grid, crosshair + tooltip, table view fallback. No legend for a single series. */

  const COLOR_LINE = "#4ea8de";
  const W = 640, H = 260;
  const PAD = { top: 16, right: 18, bottom: 34, left: 44 };

  function niceTicks(max, count = 4) {
    if (max <= 0) return [0];
    const raw = max / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
    const ticks = [];
    for (let v = 0; v <= max + step * 0.01; v += step) ticks.push(v);
    return ticks;
  }

  function el(name, attrs, textContent) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (textContent != null) n.textContent = textContent;
    return n;
  }

  /* ---------- Summary tiles (stat tiles per dataviz spec) ---------- */
  const GRAN_LABEL = { day: "day", week: "week", month: "month" };

  function buildSummary(container, data, granularity) {
    const total = data.reduce((a, d) => a + d.seconds, 0);
    const avg = total / data.length;
    const best = data.reduce((a, d) => Math.max(a, d.seconds), 0);
    const unit = GRAN_LABEL[granularity] || "period";

    const wrap = document.createElement("div");
    wrap.className = "stats-summary";

    const tiles = [
      { label: "Total", value: fmtDuration(total), sub: `${data.length} ${unit}${data.length === 1 ? "" : "s"} tracked` },
      { label: "Average per " + unit, value: fmtDuration(avg), sub: "across tracked periods" },
      { label: "Best " + unit, value: fmtDuration(best), sub: "your record" },
    ];
    for (const t of tiles) {
      const tile = document.createElement("div");
      tile.className = "stat-tile";
      const l = document.createElement("span");
      l.className = "tile-label";
      l.textContent = t.label;
      const v = document.createElement("span");
      v.className = "tile-value";
      v.textContent = t.value;
      const s = document.createElement("span");
      s.className = "tile-sub";
      s.textContent = t.sub;
      tile.append(l, v, s);
      wrap.append(tile);
    }
    container.append(wrap);
  }

  /* Main render entry: container is the host div, granularity is day|week|month */
  function render(container, sessions, activeSession, granularity) {
    const data = aggregate(sessions, activeSession, granularity);

    container.replaceChildren();

    // empty-data placeholder
    if (data.length === 0) {
      const empty = document.createElement("p");
      empty.className = "stats-empty";
      empty.textContent = "No study sessions yet — your curve will grow here after your first session.";
      container.append(empty);
      return;
    }

    buildSummary(container, data, granularity);

    const mins = data.map(d => fmtMinutes(d.seconds));
    const yMax = Math.max(...mins, 1);
    const ticks = niceTicks(yMax);
    const top = ticks[ticks.length - 1];

    const x = i => PAD.left + (data.length === 1
      ? (W - PAD.left - PAD.right) / 2
      : (i / (data.length - 1)) * (W - PAD.left - PAD.right));
    const y = v => H - PAD.bottom - (v / top) * (H - PAD.top - PAD.bottom);

    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`, class: "stats-svg",
      role: "img", "aria-label": "Study duration line chart",
    });

    // gridlines + y-axis ticks
    for (const t of ticks) {
      svg.append(el("line", {
        x1: PAD.left, x2: W - PAD.right, y1: y(t), y2: y(t),
        class: "stats-grid",
      }));
      svg.append(el("text", {
        x: PAD.left - 8, y: y(t) + 4, class: "stats-tick", "text-anchor": "end",
      }, t >= 100 ? fmtMinutesCompact(t * 60) : String(t)));
    }

    // x-axis labels (thinned out when there are many points)
    const labelEvery = Math.max(1, Math.ceil(data.length / 8));
    data.forEach((d, i) => {
      if (i % labelEvery !== 0 && i !== data.length - 1) return;
      svg.append(el("text", {
        x: x(i), y: H - PAD.bottom + 16, class: "stats-tick",
        "text-anchor": i === data.length - 1 && data.length > labelEvery ? "end" : "middle",
      }, fmtBucketLabel(d.date, granularity)));
    });

    // the line
    const pathD = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(mins[i]).toFixed(1)}`).join(" ");
    svg.append(el("path", { d: pathD, class: "stats-line" }));

    // faint area fill (emphasizes the trend for a single series)
    const areaD = data.length === 1
      ? pathD
      : `${pathD} L${x(data.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
    svg.append(el("path", { d: areaD, class: "stats-area" }));
    // keep the area beneath the line: insert it before the line element
    // (the two were appended line-first above; this swaps them)
    svg.insertBefore(svg.lastChild, svg.querySelector(".stats-line"));

    // point markers (8px with a 2px surface ring)
    data.forEach((d, i) => {
      svg.append(el("circle", { cx: x(i), cy: y(mins[i]), r: 7, class: "stats-dot-ring" }));
      svg.append(el("circle", { cx: x(i), cy: y(mins[i]), r: 4, class: "stats-dot" }));
    });

    // crosshair + hover layer (transparent rect over the plot, snapping to the nearest point)
    const crossX = el("line", { y1: PAD.top, y2: H - PAD.bottom, class: "stats-crosshair hidden" });
    const crossDot = el("circle", { r: 5, class: "stats-crossdot hidden" });
    svg.append(crossX, crossDot);

    container.append(svg);

    /* tooltip: an HTML div over the chart (value primary, label secondary) */
    const tip = document.createElement("div");
    tip.className = "stats-tip hidden";
    container.append(tip);

    const hit = el("rect", {
      x: PAD.left, y: PAD.top,
      width: W - PAD.left - PAD.right, height: H - PAD.top - PAD.bottom,
      fill: "transparent",
    });
    svg.append(hit);

    function showAt(i, px, py) {
      const d = data[i];
      crossX.setAttribute("x1", px); crossX.setAttribute("x2", px);
      crossX.classList.remove("hidden");
      crossDot.setAttribute("cx", px); crossDot.setAttribute("cy", y(mins[i]));
      crossDot.classList.remove("hidden");
      const b = document.createElement("b");
      b.textContent = fmtDuration(d.seconds);
      const span = document.createElement("span");
      span.textContent = fmtBucketLabel(d.date, granularity);
      tip.replaceChildren(b, span);
      tip.classList.remove("hidden");
      // position: follow the pointer, flip near edges
      const cw = container.getBoundingClientRect();
      const rel = svg.getBoundingClientRect();
      const scale = rel.width / W;
      let left = (px + 12) * scale, top = (py - 40) * scale;
      if (px > W * 0.65) left -= (tip.offsetWidth + 24) / scale * scale - 12 * scale - tip.offsetWidth;
      tip.style.left = `${Math.min(left, cw.width - tip.offsetWidth - 4)}px`;
      tip.style.top = `${Math.max(4, top)}px`;
    }

    function hide() {
      crossX.classList.add("hidden");
      crossDot.classList.add("hidden");
      tip.classList.add("hidden");
    }

    function nearest(evt) {
      const rel = svg.getBoundingClientRect();
      const scale = rel.width / W;
      const mx = (evt.clientX - rel.left) / scale;
      let best = 0, bestD = Infinity;
      data.forEach((d, i) => {
        const dist = Math.abs(x(i) - mx);
        if (dist < bestD) { bestD = dist; best = i; }
      });
      return { i: best, px: x(best), py: y(mins[best]) };
    }

    hit.addEventListener("pointermove", evt => {
      const { i, px, py } = nearest(evt);
      showAt(i, px, py);
    });
    hit.addEventListener("pointerleave", hide);

    /* Keyboard access: the svg is focusable; arrow keys move */
    let focusIdx = data.length - 1;
    svg.setAttribute("tabindex", "0");
    svg.addEventListener("keydown", evt => {
      if (evt.key === "ArrowLeft" || evt.key === "ArrowRight") {
        evt.preventDefault();
        focusIdx = Math.max(0, Math.min(data.length - 1, focusIdx + (evt.key === "ArrowRight" ? 1 : -1)));
        showAt(focusIdx, x(focusIdx), y(mins[focusIdx]));
      } else if (evt.key === "Escape") {
        hide();
      }
    });

    /* Table view (toggled from the app layer; built here) */
    let table = null;
    function buildTable() {
      table = document.createElement("table");
      table.className = "stats-table hidden";
      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      for (const h of ["Period", "Study time"]) {
        const th = document.createElement("th");
        th.textContent = h;
        hr.append(th);
      }
      thead.append(hr);
      const tbody = document.createElement("tbody");
      for (const d of [...data].reverse()) {
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.textContent = fmtBucketLabel(d.date, granularity);
        const td2 = document.createElement("td");
        td2.textContent = fmtDuration(d.seconds);
        tr.append(td1, td2);
        tbody.append(tr);
      }
      table.append(thead, tbody);
      container.append(table);
    }
    buildTable();

    container._toggleTable = () => {
      if (table) table.classList.toggle("hidden");
    };
  }

  window.Stats = { aggregate, render, fmtBucketLabel, fmtDuration, fmtMinutes };
})();
