/* Pixel sprite data & drawing
 * Each pet = a 16x16 character grid + a palette.
 * Mood differences are expressed as patches (full-row replacements by row number); the base rows are the normal state.
 * Characters: '.' transparent, 'd' shadow (semi-transparent black), anything else looks up the palette.
 */
(function () {
  "use strict";

  const OUTLINE = "#241f31";
  const INK = "#14141b";
  const WHITE = "#ffffff";
  const PINK = "#ef8aa0";

  const SPRITES = {
    cat: {
      key: "cat",
      name: "Mimi",
      desc: "Tsundere but food-motivated",
      palette: { o: OUTLINE, f: "#f5a25b", s: "#d9813f", p: PINK, w: WHITE, k: INK },
      rows: [
        ".oo..........oo.",
        ".opo........opo.",
        ".oppo......oppo.",
        "..offffffffffo..",
        "..offffffffffo..",
        "..ofwkffffkwfo..",
        "..offfpwwpfffo..",
        "..offffffffffo..",
        "..offffffffffo..",
        "....offffffo....",
        "....ofwwfffo....",
        "....ofwwfffo....",
        "...offo..offo...",
        "....dddddddd....",
        "................",
        "................",
      ],
      patches: {
        happy:    { 5: "..offkkffkkffo..", 6: "..offpwwwwpffo.." },
        hungry:   { 5: "..offffffffffo..", 6: "..ofkwffffwkfo..", 7: "..offfkwwkfffo.." },
        starving: { 5: "..offffffffffo..", 6: "..ofkkffffkkfo..", 7: "..offkppppkffo.." },
      },
      food: {
        palette: { o: OUTLINE, f: "#7ec8e3", k: INK },
        rows: [
          "........",
          "..oooo..",
          ".offffo.",
          "ofkwffoo",
          "offffffo",
          ".offffo.",
          "..oooo..",
          "........",
        ],
      },
    },

    dog: {
      key: "dog",
      name: "Barkley",
      desc: "Always wants to study with you",
      palette: { o: OUTLINE, f: "#c68a4b", s: "#8a5a2b", p: PINK, w: WHITE, k: INK },
      rows: [
        "................",
        "....oooooooo....",
        "...offffffffo...",
        "..osffffffffso..",
        "..osfwkffkwfso..",
        "..osffffffffso..",
        "...offkppkffo...",
        "...offffffffo...",
        "....offffffo....",
        "....offffffo....",
        "....ofwwfffo....",
        "...offo..offo...",
        "....dddddddd....",
        "................",
        "................",
        "................",
      ],
      patches: {
        happy:    { 4: "..osfkkffkkfso..", 7: "...offfppfffo..." },
        hungry:   { 4: "..osffffffffso..", 5: "..oskwffffkwso..", 6: "...offkwwkffo..." },
        starving: { 4: "..osffffffffso..", 5: "..oskkffffkkso..", 6: "...ofkppppkfo..." },
      },
      food: {
        palette: { o: OUTLINE, w: WHITE, s: "#d9d9d9" },
        rows: [
          "........",
          ".oo..oo.",
          "owwoowwo",
          ".owwwwo.",
          ".owwwwo.",
          "owwoowwo",
          ".oo..oo.",
          "........",
        ],
      },
    },

    hamster: {
      key: "hamster",
      name: "Dumpling",
      desc: "Cheeks full of knowledge",
      palette: { o: OUTLINE, f: "#f0d9a8", s: "#d9b978", p: PINK, w: WHITE, k: INK },
      rows: [
        "................",
        "....op....po....",
        "...oooooooooo...",
        "..offffffffffo..",
        "..ofwkffffkwfo..",
        "..opffppppffpo..",
        "..opffffffffpo..",
        "..offffffffffo..",
        "...offffffffo...",
        "...offffffffo...",
        "....offffffo....",
        "...offo..offo...",
        "....dddddddd....",
        "................",
        "................",
        "................",
      ],
      patches: {
        happy:    { 4: "..offkkffkkffo..", 5: "..opffpwwpffpo.." },
        hungry:   { 4: "..offffffffffo..", 5: "..opkwffffwkpo..", 6: "..opffkwwkffpo.." },
        starving: { 4: "..offffffffffo..", 5: "..opkkffffkkpo..", 6: "..offkppppkffo.." },
      },
      food: {
        palette: { p: "#e0637a", g: "#6bcb77", k: OUTLINE },
        rows: [
          "........",
          "...kg...",
          ".kppppk.",
          "kppppppk",
          "kppppppk",
          ".kppppk.",
          "..kkkk..",
          "........",
        ],
      },
    },

    dino: {
      key: "dino",
      name: "Bean",
      desc: "A 100-million-year study buddy",
      palette: { o: OUTLINE, f: "#7bc96f", s: "#4e9a51", p: PINK, w: WHITE, k: INK },
      rows: [
        ".....s..s..s....",
        "...oooooooooo...",
        "..offffffffffo..",
        "..offwkffkwffo..",
        "..offffffffffo..",
        "..offfkppkfffo..",
        "..offffffffffo..",
        "...offffffffo...",
        "...offffffffo...",
        "...offwwffffo...",
        "...offwwffffo...",
        "...offo..offo...",
        "....dddddddd....",
        "................",
        "................",
        "................",
      ],
      patches: {
        happy:    { 3: "..offkkffkkffo..", 5: "..offkpwwpkffo.." },
        hungry:   { 3: "..offffffffffo..", 4: "..ofkwffffkwfo..", 5: "..offfkwwkfffo.." },
        starving: { 3: "..offffffffffo..", 4: "..ofkkffffkkfo..", 5: "..offkppppkffo.." },
      },
      food: {
        palette: { g: "#6bcb77", s: "#4e9a51", k: OUTLINE },
        rows: [
          "........",
          "....k...",
          "...kk...",
          "..kgk...",
          ".kgggk..",
          ".gggs...",
          ".ggs....",
          "........",
        ],
      },
    },
  };

  const PETS = Object.keys(SPRITES);

  /* Compose the full 16-row grid for a given state */
  function getGrid(petKey, state) {
    const pet = SPRITES[petKey];
    if (!pet) throw new Error("unknown pet: " + petKey);
    const rows = pet.rows.slice();
    const patch = (state && pet.patches[state]) || null;
    if (patch) {
      for (const r of Object.keys(patch)) {
        rows[+r] = patch[r];
      }
    }
    return rows;
  }

  /* Draw a grid onto ctx (px = scale per pixel, (ox,oy) = top-left offset) */
  function drawGrid(ctx, rows, palette, px, ox, oy) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === ".") continue;
        let color;
        if (ch === "d") {
          ctx.save();
          ctx.fillStyle = "rgba(0,0,0,0.35)";
          ctx.fillRect(ox + x * px, oy + y * px, px, px);
          ctx.restore();
          continue;
        }
        color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(ox + x * px, oy + y * px, px, px);
      }
    }
  }

  /* Draw a pet (with state) */
  function drawPet(ctx, petKey, state, scale) {
    const pet = SPRITES[petKey];
    drawGrid(ctx, getGrid(petKey, state), pet.palette, scale, 0, 0);
  }

  /* Draw the pet's food sprite (8x8); returns the drawn width for layout */
  function drawFood(ctx, petKey, px, ox, oy) {
    const food = SPRITES[petKey].food;
    drawGrid(ctx, food.rows, food.palette, px, ox, oy);
    return food.rows[0].length * px;
  }

  function validate() {
    const problems = [];
    for (const key of PETS) {
      const pet = SPRITES[key];
      pet.rows.forEach((r, i) => {
        if (r.length !== 16) problems.push(`${key}.rows[${i}] len=${r.length}`);
      });
      for (const [state, patch] of Object.entries(pet.patches)) {
        for (const [ri, r] of Object.entries(patch)) {
          if (r.length !== 16) problems.push(`${key}.${state}[${ri}] len=${r.length}`);
        }
      }
      pet.food.rows.forEach((r, i) => {
        if (r.length !== 8) problems.push(`${key}.food[${i}] len=${r.length}`);
      });
    }
    return problems;
  }

  window.Sprites = { SPRITES, PETS, getGrid, drawGrid, drawPet, drawFood, validate };
})();
