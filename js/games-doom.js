// Pixel Classic DOOM 1 & DOOM 2 Engine (320x200 Native Pixel Framebuffer · Zero External Assets)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

let doomAudioCtx = null;
function playDoomSfx(ctx, kind) {
  if (!ctx?.sfx?.isEnabled?.()) return;
  try {
    if (!doomAudioCtx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      doomAudioCtx = new Ctor();
    }
    if (doomAudioCtx.state === "suspended") doomAudioCtx.resume().catch(() => {});
    const ac = doomAudioCtx;
    const t0 = ac.currentTime;

    const noise = (dur, filterFreq, gainVal) => {
      const len = Math.max(1, Math.floor(ac.sampleRate * dur));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource();
      src.buffer = buf;
      const flt = ac.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(filterFreq, t0);
      const g = ac.createGain();
      g.gain.setValueAtTime(gainVal, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(ac.destination);
      src.start(t0);
    };

    const osc = (type, f1, f2, dur, gainVal, delay = 0) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f1, t0 + delay);
      o.frequency.exponentialRampToValueAtTime(Math.max(25, f2), t0 + delay + dur);
      g.gain.setValueAtTime(gainVal, t0 + delay);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + delay + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t0 + delay);
      o.stop(t0 + delay + dur + 0.01);
    };

    switch (kind) {
      case "pistol": noise(0.11, 1400, 0.16); osc("square", 210, 65, 0.09, 0.09); break;
      case "shotgun": noise(0.24, 1900, 0.24); osc("sawtooth", 150, 45, 0.16, 0.11); break;
      case "ssg": noise(0.36, 2200, 0.3); osc("sawtooth", 125, 34, 0.25, 0.15); osc("triangle", 320, 90, 0.08, 0.07, 0.22); break;
      case "chaingun": noise(0.08, 1700, 0.13); osc("square", 250, 85, 0.06, 0.07); break;
      case "rocket": noise(0.28, 900, 0.2); osc("sawtooth", 190, 52, 0.22, 0.1); break;
      case "plasma": osc("sawtooth", 920, 220, 0.11, 0.08); osc("sine", 620, 180, 0.1, 0.06); break;
      case "boom": noise(0.45, 650, 0.34); osc("sawtooth", 90, 26, 0.38, 0.16); break;
      case "door": osc("sawtooth", 120, 88, 0.26, 0.08); break;
      case "pickup": osc("square", 520, 880, 0.1, 0.07); break;
      case "key": osc("triangle", 660, 1320, 0.18, 0.09); break;
      case "hurt": osc("sawtooth", 180, 75, 0.16, 0.12); break;
      case "demon": osc("sawtooth", 145, 58, 0.22, 0.09); break;
      case "chainsaw": osc("sawtooth", 95, 115, 0.09, 0.11); break;
      default: ctx.sfx.play(kind); break;
    }
  } catch (_e) {}
}

// Pack RGBA into little-endian Uint32 (fallback detected once)
const IS_LE = (() => {
  const b = new ArrayBuffer(4);
  new Uint32Array(b)[0] = 0x0a0b0c0d;
  return new Uint8Array(b)[0] === 0x0d;
})();

function packRgba(r, g, b, a = 255) {
  return IS_LE
    ? ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)
    : ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255);
}

function shadePacked(col, factor) {
  const f = Math.max(0.12, Math.min(1.35, factor));
  const r = IS_LE ? (col & 255) : ((col >>> 24) & 255);
  const g = IS_LE ? ((col >>> 8) & 255) : ((col >>> 16) & 255);
  const b = IS_LE ? ((col >>> 16) & 255) : ((col >>> 8) & 255);
  return packRgba(
    Math.min(255, (r * f) | 0),
    Math.min(255, (g * f) | 0),
    Math.min(255, (b * f) | 0),
    255
  );
}

// 11 Procedural 32x32 Pixel Wall Textures (id Tech 1 palette vibe)
const TEX_SIZE = 32;
function buildWallTextures() {
  const tex = {};
  const make = (id, fn) => {
    const arr = new Uint32Array(TEX_SIZE * TEX_SIZE);
    for (let y = 0; y < TEX_SIZE; y++) {
      for (let x = 0; x < TEX_SIZE; x++) {
        const [r, g, b] = fn(x, y);
        arr[y * TEX_SIZE + x] = packRgba(r, g, b, 255);
      }
    }
    tex[id] = arr;
  };
  const h = (x, y) => ((x * 73856093) ^ (y * 19349663)) & 31;

  // 1: UAC Riveted Steel Plate
  make(1, (x, y) => {
    const border = x === 0 || y === 0 || x === 31 || y === 31 || x === 16;
    const rivet = (x === 3 || x === 13 || x === 19 || x === 28) && (y === 3 || y === 28);
    if (rivet) return [185, 198, 212];
    if (border) return [54, 64, 78];
    const n = h(x, y) - 16;
    return [98 + n, 108 + n, 122 + n];
  });
  // 2: Weathered Stone/Cement Brick
  make(2, (x, y) => {
    const mortar = y % 8 === 0 || ((x + (Math.floor(y / 8) % 2) * 8) % 16 === 0);
    if (mortar) return [52, 48, 44];
    const n = h(x, y) - 16;
    return [124 + n, 114 + n, 98 + n];
  });
  // 3: UAC Glowing Green Tech Console
  make(3, (x, y) => {
    if (x >= 5 && x <= 26 && y >= 5 && y <= 18) {
      if (x === 5 || x === 26 || y === 5 || y === 18) return [36, 52, 44];
      const wave = ((x * 3 + y * 5) % 11) < 3;
      return wave ? [74, 240, 128] : [18, 92, 54];
    }
    if (y >= 22 && y <= 26 && x >= 6 && x <= 25 && x % 4 === 0) return [245, 158, 11];
    const n = h(x, y) - 16;
    return [68 + n, 76 + n, 92 + n];
  });
  // 4: Nukage Hazard Stripe Wall
  make(4, (x, y) => {
    if (y >= 11 && y <= 20) {
      return ((x + y) % 8 < 4) ? [234, 179, 8] : [28, 28, 34];
    }
    const n = h(x, y) - 16;
    return [84 + n, 92 + n, 76 + n];
  });
  // 5: Hell Red Stone Masonry
  make(5, (x, y) => {
    const mortar = y % 8 === 0 || ((x + (Math.floor(y / 8) % 2) * 8) % 16 === 0);
    if (mortar) return [38, 10, 12];
    const n = h(x, y) - 16;
    return [142 + n, 38 + (n >> 1), 38 + (n >> 1)];
  });
  // 6: Obsidian & Glowing Lava Veins (DOOM 2)
  make(6, (x, y) => {
    const vein = ((x * 2 + y * 3 + ((x ^ y) & 3)) % 17) <= 1;
    if (vein) return y % 2 === 0 ? [250, 204, 21] : [249, 115, 22];
    const n = h(x, y) - 16;
    return [44 + n, 36 + n, 38 + n];
  });
  // 7: Dark Iron Bars / Grate
  make(7, (x, y) => {
    if (y < 4 || y > 27) return [64, 68, 76];
    if (x % 6 <= 1) return [136, 146, 160];
    return [20, 24, 30];
  });
  // 8: Glowing EXIT Switch Wall
  make(8, (x, y) => {
    if (x >= 8 && x <= 23 && y >= 7 && y <= 14) {
      return (x === 8 || x === 23 || y === 7 || y === 14) ? [239, 68, 68] : [250, 204, 21];
    }
    if (x >= 11 && x <= 20 && y >= 18 && y <= 26) {
      return (x >= 13 && x <= 18 && y >= 20 && y <= 24) ? [34, 211, 100] : [24, 34, 48];
    }
    return [82, 42, 46];
  });
  // 9: Silver Tech Sliding Door
  make(9, (x, y) => {
    if (x === 15 || x === 16) return [30, 41, 59];
    if (y >= 13 && y <= 17 && (x >= 4 && x <= 27)) return [56, 189, 248];
    if (x <= 1 || x >= 30 || y <= 1 || y >= 30) return [71, 85, 105];
    const n = h(x, y) - 16;
    return [148 + n, 158 + n, 172 + n];
  });
  // 10: Blue Keycard Locked Door
  make(10, (x, y) => {
    if (x <= 3 || x >= 28) return [37, 99, 235];
    if (x >= 11 && x <= 20 && y >= 10 && y <= 21) return [56, 189, 248];
    return [52, 66, 92];
  });
  // 11: Red Keycard / Skull Locked Door
  make(11, (x, y) => {
    if (x <= 3 || x >= 28) return [220, 38, 38];
    if (x >= 11 && x <= 20 && y >= 10 && y <= 21) return [248, 113, 113];
    return [76, 36, 40];
  });
  return tex;
}
const WALL_TEXTURES = buildWallTextures();

// 16x16 Pixel Art Sprites
const SPRITE_PAL = {
  ".": null,
  "K": [16, 18, 22],
  "W": [248, 250, 252],
  "R": [220, 38, 38],
  "r": [153, 27, 27],
  "O": [249, 115, 22],
  "Y": [250, 204, 21],
  "G": [34, 197, 94],
  "g": [21, 128, 61],
  "B": [56, 189, 248],
  "b": [29, 78, 216],
  "P": [244, 114, 182],
  "p": [190, 24, 93],
  "H": [168, 85, 247],
  "S": [148, 163, 184],
  "s": [71, 85, 105],
  "T": [217, 174, 134],
  "M": [120, 53, 15],
  "L": [163, 230, 53]
};

const RAW_SPRITES = {
  zombie: [
    "......KKKK......",
    ".....KgGGgK.....",
    ".....KTTTTK.....",
    ".....KTRRTK.....",
    "....KgGGGGgK....",
    "...KgGGSSGGgK...",
    "..KTTgSSSSgTTK..",
    "..KTTgSSSSgKKK..",
    "....KgGGGGgK....",
    "....KssssssK....",
    "....KssKKssK....",
    "....Kss..ssK....",
    "....KMM..MMK....",
    "....KMM..MMK....",
    "...KKKK..KKKK...",
    "................"
  ],
  imp: [
    ".....KK..KK.....",
    "....KMMKKMMK....",
    "....KMYRRYMK....",
    "....KMMKKMMK....",
    "...KMMMMMMMMK...",
    "..KMMMOYYOMMMK..",
    ".KTTKMMMMMMKTTK.",
    ".KYKKMMMMMMKKYK.",
    "....KMMMMMMK....",
    "...KMMKKKKMMK...",
    "...KMK....KMK...",
    "...KMK....KMK...",
    "..KMMK....KMMK..",
    "..KKKK....KKKK..",
    "................",
    "................"
  ],
  pinky: [
    "....KK....KK....",
    "...KPPKKKKPPK...",
    "..KPPPPPPPPPPK..",
    "..KPYWPPPPWYPK..",
    "..KPPWWWWWWPPK..",
    "..KPPKWWKWKPPK..",
    ".KPPPPPPPPPPPPK.",
    ".KppPPPPPPPPppK.",
    ".KppKPPPPPPKppK.",
    "..KKKPPPPPPKKK..",
    "....Kpp..ppK....",
    "...KppK..KppK...",
    "...KppK..KppK...",
    "..KKKK....KKKK..",
    "................",
    "................"
  ],
  caco: [
    "....KKKKKKKK....",
    "..KKrrrrrrrrKK..",
    ".KrrRRRRRRRRrrK.",
    ".KrRrrrrrrrrRrK.",
    "KrrRKKWWWWKKRrrK",
    "KrRRKWGLLGWKRRrK",
    "KrRRKKWWWWKKRRrK",
    "KrrRRRRRRRRRRrrK",
    "KrrKRRRRRRRRKrrK",
    ".KrKWWKKKKWWKrK.",
    ".KrrKKKKKKKKrrK.",
    "..KrrrrrrrrrrK..",
    "...KKrKrrKrKK...",
    ".....KKKKKK.....",
    "................",
    "................"
  ],
  revenant: [
    ".....KKKKKK.....",
    "....KWWWWWWK....",
    "....KWKWKWKK....",
    "....KWWWWWWK....",
    "...KSKWWWWKSK...",
    "..KSSKRRRRKSSK..",
    "..KSsSSSSSSsSK..",
    "...KSSWWWWSSK...",
    "....KSSWWSSK....",
    "....KWS..SWK....",
    "....KWK..KWK....",
    "....KSK..KSK....",
    "....KWK..KWK....",
    "...KKKK..KKKK...",
    "................",
    "................"
  ],
  mancubus: [
    "...KKKKKKKKKK...",
    "..KMMTTTTTTMMK..",
    "..KMTYYTTYYTMK..",
    ".KMMMTTTTTTMMMK.",
    "KSSMMRRRRRRMMSSK",
    "KSsMMRRRRRRMMsSK",
    "KSSMMMMMMMMMMSSK",
    ".KKMMMMMMMMMMKK.",
    "..KMMMMMMMMMMK..",
    "..KMMKKKKKKMMK..",
    "..KMMK....KMMK..",
    "..KMMK....KMMK..",
    ".KKKKK....KKKKK.",
    "................",
    "................",
    "................"
  ],
  cyber: [
    ".KK..........KK.",
    ".KYKK.KKKK.KKYK.",
    "..KYKMMRRMMKYK..",
    "...KKMRWWWRMKK..",
    "..KSSMMMMMMSSK..",
    ".KSSsMRRRRMSSSK.",
    "KSSsSMRRRRMMssSK",
    "KSsK.KMMMMK.KssK",
    "....KSSSSSSK....",
    "...KSSKKKKSSK...",
    "...KSSK..KMMK...",
    "...KSSK..KMMK...",
    "..KSSSK..KMMMK..",
    "..KKKKK..KKKKK..",
    "................",
    "................"
  ],
  corpse: [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "....KKKK........",
    "..KKrrrrKK......",
    ".KrrRRRRrrKKK...",
    "KrrRRRRRRrrrrKK.",
    "KKrrrrrrrrrrrrrK",
    ".KKKKKKKKKKKKKK.",
    "................",
    "................",
    "................"
  ],
  barrel: [
    "....KKKKKKKK....",
    "...KSSSSSSSSK...",
    "...KsGGGGGGsK...",
    "...KgLLLLLLgK...",
    "...KgGGGGGGgK...",
    "...KSSSSSSSSK...",
    "...KgGGGGGGgK...",
    "...KgLLYYLLgK...",
    "...KgGGGGGGgK...",
    "...KSSSSSSSSK...",
    "...KgGGGGGGgK...",
    "...KgGGGGGGgK...",
    "...KKKKKKKKKK...",
    "................",
    "................",
    "................"
  ],
  medkit: [
    "................",
    "................",
    "..KKKKKKKKKKKK..",
    "..KWWWWWWWWWWK..",
    "..KWWWWRRWWWWK..",
    "..KWWRRRRRRWWK..",
    "..KWWWWRRWWWWK..",
    "..KWWWWWWWWWWK..",
    "..KSSSSSSSSSSK..",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  armor: [
    "................",
    "....KKKKKKKK....",
    "...KGGGGGGGGK...",
    "..KGGLLLLLLGGK..",
    "..KGGgGGGGgGGK..",
    "..KGGGGGGGGGGK..",
    "...KGGgGGgGGK...",
    "...KGGGGGGGGK...",
    "....KKKKKKKK....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  ammo: [
    "................",
    "................",
    "...KKKKKKKKKK...",
    "..KYYYYYYYYYYK..",
    "..KYYMMYYMMYYK..",
    "..KMMYYYYYYMMK..",
    "..KMMMMMMMMMMK..",
    "..KssssssssssK..",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  key_blue: [
    "................",
    ".....KKKKKK.....",
    "....KBBBBBBK....",
    "...KBWWBBBBBK...",
    "...KBBBBBBBBK...",
    "....KKKKKKKK....",
    "......KBBK......",
    "......KBBBK.....",
    "......KBBK......",
    "......KBBBK.....",
    "......KKKK......",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  key_red: [
    "................",
    ".....KKKKKK.....",
    "....KRRRRRRK....",
    "...KRWWRRRRRK...",
    "...KRRRRRRRRK...",
    "....KKKKKKKK....",
    "......KRRK......",
    "......KRRRK.....",
    "......KRRK......",
    "......KRRRK.....",
    "......KKKK......",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  weapon: [
    "................",
    "................",
    ".......KKKKKK...",
    "..KKKKKSSSSSSK..",
    ".KSSSSSSYYYYsK..",
    "KMMMMMKKKKKKK...",
    ".KKKKK..........",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  fireball: [
    "................",
    "......KKKK......",
    "....KKOOOOOK....",
    "...KOOYYYYOOK...",
    "..KOYWWWWWWYOK..",
    "..KOYWWWWWWYOK..",
    "...KOOYYYYOOK...",
    "....KKOOOOOK....",
    "......KKKK......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  plasma_orb: [
    "................",
    "......KKKK......",
    "....KKBBBBBK....",
    "...KBBWWWWBBK...",
    "..KBWWWWWWWWBK..",
    "..KBBWWWWWWBBK..",
    "...KKBBBBBBKK...",
    ".....KKKKKK.....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................"
  ]
};

const SPRITES = {};
for (const [k, rows] of Object.entries(RAW_SPRITES)) {
  const arr = new Uint32Array(16 * 16);
  for (let y = 0; y < 16; y++) {
    const row = rows[y] || "";
    for (let x = 0; x < 16; x++) {
      const rgb = SPRITE_PAL[row[x]];
      arr[y * 16 + x] = rgb ? packRgba(rgb[0], rgb[1], rgb[2], 255) : 0;
    }
  }
  SPRITES[k] = arr;
}

const ENEMY_DEF = {
  zombie: { hp: 32, spd: 0.018, r: 0.34, pts: 100, shootCd: 95, dmg: 6, hitscan: true, name: "僵尸枪兵" },
  imp: { hp: 50, spd: 0.022, r: 0.35, pts: 150, shootCd: 85, dmg: 10, proj: "fireball", name: "地狱小恶魔" },
  pinky: { hp: 85, spd: 0.036, r: 0.4, pts: 200, shootCd: 999, dmg: 12, melee: true, name: "粉红冲锋魔" },
  caco: { hp: 130, spd: 0.02, r: 0.42, pts: 300, shootCd: 72, dmg: 14, proj: "fireball", name: "独眼巨魔" },
  revenant: { hp: 140, spd: 0.028, r: 0.38, pts: 350, shootCd: 64, dmg: 16, proj: "fireball", name: "骷髅导弹兵" },
  mancubus: { hp: 200, spd: 0.015, r: 0.45, pts: 450, shootCd: 78, dmg: 18, proj: "fireball", name: "双炮肥魔" },
  cyber: { hp: 520, spd: 0.022, r: 0.52, pts: 1500, shootCd: 52, dmg: 22, proj: "fireball", boss: true, name: "机械恶魔王 BOSS" }
};

// ===== Dual Campaigns (DOOM 1 Mars UAC vs DOOM 2 Hell on Earth) =====
// Every spawn has clear open corridor directly ahead (pa = 0 -> col+ direction).
const CAMPAIGNS = {
  doom1: {
    id: "doom1_px",
    title: "DOOM 1 · 火星基地像素版",
    skyTop: [12, 20, 44],
    skyBot: [42, 62, 102],
    floorTop: [36, 40, 48],
    floorBot: [64, 70, 82],
    startWeapons: [1, 2, 3], // Fist, Pistol, Classic Shotgun
    levels: [
      {
        name: "E1M1 · 火星机库入口",
        spawn: { x: 1.5, y: 1.5, a: 0 },
        map: [
          [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
          [1,0,0,0,0,0,9,0,0,0,0,3,0,0,0,1],
          [1,0,0,0,0,0,1,0,0,0,0,1,0,0,0,1],
          [1,0,0,3,1,0,1,0,0,1,0,1,0,1,0,1],
          [1,0,0,0,1,0,9,0,0,1,0,0,0,1,0,1],
          [1,1,9,1,1,0,1,1,9,1,1,1,9,1,1,1],
          [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
          [1,0,0,2,2,0,0,0,0,0,0,2,2,0,0,1],
          [1,0,0,2,2,0,0,0,0,0,0,2,2,0,0,1],
          [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
          [1,2,2,9,2,2,1,1,10,1,2,2,9,2,2,1],
          [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,1],
          [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,1],
          [1,0,0,0,0,0,9,0,0,0,0,0,9,0,0,1],
          [1,0,0,0,0,0,1,0,0,0,0,0,1,0,8,1],
          [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
        ],
        entities: [
          { type: "ammo", x: 3.5, y: 2.2 },
          { type: "barrel", x: 5.2, y: 2.3 },
          { type: "zombie", x: 5.5, y: 1.5 },
          { type: "zombie", x: 9.5, y: 1.8 },
          { type: "imp", x: 13.5, y: 2.0 },
          { type: "weapon", weaponId: 4, x: 13.8, y: 4.2, label: "加特林机枪" },
          { type: "barrel", x: 6.2, y: 7.5 },
          { type: "zombie", x: 4.5, y: 6.5 },
          { type: "imp", x: 8.5, y: 7.5 },
          { type: "pinky", x: 10.5, y: 8.5 },
          { type: "medkit", x: 2.5, y: 9.2 },
          { type: "key_blue", x: 2.5, y: 13.5 },
          { type: "imp", x: 4.5, y: 12.5 },
          { type: "armor", x: 8.5, y: 12.2 },
          { type: "caco", x: 10.5, y: 13.5 },
          { type: "medkit", x: 13.5, y: 12.0 }
        ]
      },
      {
        name: "E1M2 · 核电站反应区",
        spawn: { x: 1.5, y: 1.5, a: 0 },
        map: [
          [4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4],
          [4,0,0,0,0,0,0,9,0,0,0,0,0,0,0,4],
          [4,0,0,0,3,3,0,4,0,0,3,3,0,0,0,4],
          [4,0,0,0,3,3,0,4,0,0,3,3,0,0,0,4],
          [4,0,0,0,0,0,0,9,0,0,0,0,0,0,0,4],
          [4,4,9,4,4,4,4,4,4,10,4,4,4,9,4,4],
          [4,0,0,0,0,0,0,0,0,0,0,0,0,0,0,4],
          [4,0,7,0,0,1,1,0,0,1,1,0,0,7,0,4],
          [4,0,7,0,0,1,1,0,0,1,1,0,0,7,0,4],
          [4,0,0,0,0,0,0,0,0,0,0,0,0,0,0,4],
          [4,1,1,9,1,1,4,11,4,1,1,9,1,1,4,4],
          [4,0,0,0,0,0,4,0,0,0,0,0,0,0,0,4],
          [4,0,0,0,0,0,9,0,0,0,0,0,0,0,0,4],
          [4,0,0,0,0,0,4,0,0,0,0,0,0,0,0,4],
          [4,0,0,0,0,0,4,0,0,0,0,0,0,0,8,4],
          [4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4]
        ],
        entities: [
          { type: "barrel", x: 5.5, y: 1.5 },
          { type: "zombie", x: 6.2, y: 3.5 },
          { type: "imp", x: 9.5, y: 1.5 },
          { type: "key_blue", x: 14.2, y: 1.8 },
          { type: "ammo", x: 2.0, y: 4.2 },
          { type: "pinky", x: 4.5, y: 6.5 },
          { type: "caco", x: 8.0, y: 7.5 },
          { type: "barrel", x: 11.5, y: 6.5 },
          { type: "medkit", x: 14.0, y: 8.5 },
          { type: "key_red", x: 2.2, y: 13.5 },
          { type: "imp", x: 4.5, y: 12.2 },
          { type: "caco", x: 10.5, y: 12.5 },
          { type: "armor", x: 8.0, y: 14.0 },
          { type: "pinky", x: 13.0, y: 13.5 }
        ]
      },
      {
        name: "E1M3 · 火卫一恶魔巢穴",
        spawn: { x: 1.5, y: 1.5, a: 0 },
        map: [
          [5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5],
          [5,0,0,0,0,0,9,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,5,0,5,0,0,5,0,0,5,0,0,5],
          [5,0,0,0,5,0,9,0,0,5,0,0,5,0,0,5],
          [5,5,9,5,5,0,5,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,5,5,10,5,5,5,9,5,5,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,6,0,0,0,0,0,0,0,6,0,0,0,5],
          [5,0,0,6,0,0,0,0,0,0,0,6,0,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,5,5,9,5,5,5,11,5,5,5,9,5,5,5,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,8,5],
          [5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5]
        ],
        entities: [
          { type: "ammo", x: 3.0, y: 2.0 },
          { type: "imp", x: 5.5, y: 1.5 },
          { type: "key_blue", x: 14.0, y: 1.8 },
          { type: "caco", x: 11.2, y: 2.5 },
          { type: "medkit", x: 2.0, y: 6.5 },
          { type: "pinky", x: 5.5, y: 7.5 },
          { type: "caco", x: 8.5, y: 8.0 },
          { type: "key_red", x: 14.2, y: 8.5 },
          { type: "barrel", x: 7.5, y: 12.2 },
          { type: "armor", x: 2.2, y: 13.5 },
          { type: "caco", x: 9.5, y: 12.5 },
          { type: "caco", x: 12.5, y: 13.0 }
        ]
      }
    ]
  },
  doom2: {
    id: "doom2_px",
    title: "DOOM 2 · 地球地狱像素版",
    skyTop: [36, 4, 8],
    skyBot: [128, 22, 18],
    floorTop: [46, 22, 22],
    floorBot: [86, 36, 28],
    startWeapons: [1, 2, 3], // Fist, Pistol, Super Shotgun!
    levels: [
      {
        name: "MAP01 · 地球地狱通道",
        spawn: { x: 1.5, y: 1.5, a: 0 },
        map: [
          [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
          [2,0,0,0,0,0,9,0,0,0,0,0,0,0,0,2],
          [2,0,0,0,2,0,2,0,0,6,0,0,6,0,0,2],
          [2,0,0,0,2,0,9,0,0,6,0,0,6,0,0,2],
          [2,0,0,0,0,0,2,0,0,0,0,0,0,0,0,2],
          [2,2,9,2,2,2,2,2,9,2,2,2,10,2,2,2],
          [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
          [2,0,0,5,5,0,0,0,0,0,0,5,5,0,0,2],
          [2,0,0,5,5,0,0,0,0,0,0,5,5,0,0,2],
          [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
          [2,5,5,9,5,5,2,9,2,5,5,9,5,5,2,2],
          [2,0,0,0,0,0,2,0,0,0,0,0,2,0,0,2],
          [2,0,0,0,0,0,9,0,0,0,0,0,9,0,0,2],
          [2,0,0,0,0,0,2,0,0,0,0,0,2,0,0,2],
          [2,0,0,0,0,0,2,0,0,0,0,0,2,0,8,2],
          [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2]
        ],
        entities: [
          { type: "ammo", x: 3.0, y: 2.2 },
          { type: "zombie", x: 5.4, y: 1.5 },
          { type: "barrel", x: 5.5, y: 3.5 },
          { type: "imp", x: 9.2, y: 1.8 },
          { type: "weapon", weaponId: 5, x: 14.0, y: 1.8, label: "火箭筒" },
          { type: "revenant", x: 11.8, y: 4.0 },
          { type: "key_blue", x: 2.0, y: 8.5 },
          { type: "pinky", x: 6.8, y: 7.5 },
          { type: "mancubus", x: 9.8, y: 7.5 },
          { type: "medkit", x: 14.2, y: 6.5 },
          { type: "weapon", weaponId: 4, x: 4.5, y: 13.2, label: "重机枪" },
          { type: "imp", x: 3.5, y: 11.8 },
          { type: "armor", x: 8.5, y: 12.0 },
          { type: "revenant", x: 10.5, y: 13.5 },
          { type: "caco", x: 13.5, y: 12.2 }
        ]
      },
      {
        name: "MAP02 · 熔岩地下暗河",
        spawn: { x: 1.5, y: 1.5, a: 0 },
        map: [
          [6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6],
          [6,0,0,0,0,0,0,9,0,0,0,0,0,0,0,6],
          [6,0,0,0,5,5,0,6,0,0,5,5,0,0,0,6],
          [6,0,0,0,5,5,0,6,0,0,5,5,0,0,0,6],
          [6,0,0,0,0,0,0,9,0,0,0,0,0,0,0,6],
          [6,6,9,6,6,6,6,6,6,11,6,6,6,9,6,6],
          [6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6],
          [6,0,7,0,0,6,0,0,0,0,6,0,0,7,0,6],
          [6,0,7,0,0,6,0,0,0,0,6,0,0,7,0,6],
          [6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6],
          [6,5,5,9,5,5,6,10,6,5,5,9,5,5,6,6],
          [6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6],
          [6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6],
          [6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6],
          [6,0,0,0,0,0,0,0,0,0,0,0,0,0,8,6],
          [6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6]
        ],
        entities: [
          { type: "weapon", weaponId: 6, x: 3.2, y: 1.5, label: "等离子步枪" },
          { type: "barrel", x: 5.2, y: 2.2 },
          { type: "revenant", x: 9.5, y: 1.8 },
          { type: "key_red", x: 14.2, y: 2.0 },
          { type: "ammo", x: 1.8, y: 4.2 },
          { type: "mancubus", x: 7.8, y: 7.5 },
          { type: "pinky", x: 4.2, y: 6.5 },
          { type: "caco", x: 12.2, y: 7.5 },
          { type: "key_blue", x: 14.2, y: 8.5 },
          { type: "medkit", x: 2.2, y: 13.0 },
          { type: "armor", x: 8.0, y: 11.8 },
          { type: "mancubus", x: 10.5, y: 13.2 },
          { type: "revenant", x: 13.0, y: 12.5 }
        ]
      },
      {
        name: "MAP03 · 炼狱核心 · 魔王殿",
        spawn: { x: 1.5, y: 1.5, a: 0 },
        map: [
          [5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5],
          [5,0,0,0,0,0,0,9,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,0,5,0,0,0,0,0,0,0,5],
          [5,5,9,5,5,5,5,5,5,9,5,5,5,9,5,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,6,0,0,0,0,0,0,0,0,6,0,0,5],
          [5,0,0,6,0,0,0,0,0,0,0,0,6,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,6,0,0,0,0,0,0,0,0,6,0,0,5],
          [5,0,0,6,0,0,0,0,0,0,0,0,6,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,5,5,9,5,5,5,5,5,5,5,9,5,5,5,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5],
          [5,0,0,0,0,0,0,0,0,0,0,0,0,0,8,5],
          [5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5]
        ],
        entities: [
          { type: "weapon", weaponId: 5, x: 4.5, y: 1.5, label: "火箭筒" },
          { type: "weapon", weaponId: 6, x: 9.5, y: 1.5, label: "等离子步枪" },
          { type: "ammo", x: 2.2, y: 2.2 },
          { type: "armor", x: 14.0, y: 1.8 },
          { type: "barrel", x: 5.5, y: 6.5 },
          { type: "barrel", x: 10.5, y: 6.5 },
          { type: "imp", x: 4.0, y: 5.0 },
          { type: "revenant", x: 11.5, y: 5.0 },
          { type: "cyber", x: 8.0, y: 8.2 },
          { type: "medkit", x: 2.0, y: 8.0 },
          { type: "medkit", x: 14.0, y: 8.0 },
          { type: "ammo", x: 8.0, y: 11.2 },
          { type: "caco", x: 6.5, y: 13.8 },
          { type: "pinky", x: 12.2, y: 13.8 }
        ]
      }
    ]
  }
};

const WEAPONS = {
  1: { id: 1, name: "电锯/铁拳", ammoType: null, rate: 16, pellets: 1, spread: 0.08, dmg: 28, melee: true, sfx: "chainsaw" },
  2: { id: 2, name: "手枪", ammoType: "bullets", cost: 1, rate: 13, pellets: 1, spread: 0.025, dmg: 18, sfx: "pistol" },
  3: { id: 3, name: "霰弹枪", ammoType: "shells", cost: 1, rate: 28, pellets: 7, spread: 0.14, dmg: 10, sfx: "shotgun" },
  4: { id: 4, name: "加特林机枪", ammoType: "bullets", cost: 1, rate: 5, pellets: 1, spread: 0.055, dmg: 15, sfx: "chaingun" },
  5: { id: 5, name: "火箭筒", ammoType: "rockets", cost: 1, rate: 30, proj: "player_rocket", dmg: 95, sfx: "rocket" },
  6: { id: 6, name: "等离子步枪", ammoType: "cells", cost: 1, rate: 7, proj: "player_plasma", dmg: 32, sfx: "plasma" }
};

function createDoomEngine(container, ctx, campaignKey) {
  const camp = CAMPAIGNS[campaignKey] || CAMPAIGNS.doom1;
  const W = 320;
  const VIEW_H = 164;
  const HUD_H = 36;
  const H = VIEW_H + HUD_H; // Classic 320x200!
  const FOV = Math.PI / 3;

  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";
  const infoSpan = document.createElement("span");
  const mapBtn = document.createElement("button");
  mapBtn.type = "button";
  mapBtn.textContent = "🗺️ 地图 (Tab)";
  topBar.append(infoSpan, mapBtn);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas pixel-canvas";
  canvas.style.width = "640px";
  canvas.style.maxWidth = "100%";
  canvas.style.height = "auto";
  wrap.append(topBar, canvas);
  container.innerHTML = "";
  container.appendChild(wrap);

  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  const viewImg = g.createImageData(W, VIEW_H);
  const viewBuf32 = new Uint32Array(viewImg.data.buffer);
  const zBuf = new Float32Array(W);

  let levelIdx = 0;
  let grid = [];
  let doors = new Map(); // "r,c" -> { open: 0..1, state: 'closed'|'opening'|'open'|'closing', hold: 0, lock: 0|10|11 }
  let entities = [];
  let projectiles = [];
  let blasts = [];
  let px = 1.5, py = 1.5, pa = 0;
  let hp = 100, armor = 25;
  let ammo = { bullets: 50, shells: 18, rockets: 6, cells: 30 };
  let ownedWeapons = new Set(camp.startWeapons);
  let curWeapon = 3;
  let keysHeld = new Set();
  let hasBlue = false, hasRed = false;
  let kills = 0, totalEnemies = 0, score = 0, oppScore = null;
  let over = false, victory = false, showMap = false;
  let frame = 0, walkBob = 0, fireCd = 0, recoil = 0, flashTimer = 0, hurtFlash = 0, pickupFlash = 0;
  let bannerText = "", bannerUntil = 0;
  let rafId = 0;

  function showBanner(txt, ms = 2000) {
    bannerText = txt;
    bannerUntil = performance.now() + ms;
  }

  function loadLevel(idx, keepInventory = false) {
    levelIdx = idx;
    const lv = camp.levels[idx];
    grid = lv.map.map((row) => [...row]);
    doors = new Map();
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < grid[r].length; c++) {
        const v = grid[r][c];
        if (v === 9 || v === 10 || v === 11) {
          doors.set(`${r},${c}`, { open: 0, state: "closed", hold: 0, lock: v });
        }
      }
    }
    px = lv.spawn.x;
    py = lv.spawn.y;
    pa = lv.spawn.a || 0;
    hasBlue = false;
    hasRed = false;
    projectiles = [];
    blasts = [];
    entities = lv.entities.map((e, i) => {
      if (ENEMY_DEF[e.type]) {
        const def = ENEMY_DEF[e.type];
        return {
          id: i + 1,
          kind: "enemy",
          type: e.type,
          x: e.x,
          y: e.y,
          hp: def.hp,
          maxHp: def.hp,
          alive: true,
          hitFlash: 0,
          cd: 35 + (i % 5) * 14
        };
      }
      return { id: i + 1, kind: e.type, taken: false, ...e };
    });
    totalEnemies = entities.filter((e) => e.kind === "enemy").length;
    if (!keepInventory) {
      hp = 100;
      armor = 25;
      ammo = { bullets: 50, shells: campaignKey === "doom2" ? 24 : 16, rockets: 6, cells: 35 };
      ownedWeapons = new Set(camp.startWeapons);
      curWeapon = 3;
      kills = 0;
      score = 0;
    }
    showBanner(`${lv.name}`, 2400);
    updateTopHint();
  }

  function resetGame() {
    over = false;
    victory = false;
    fireCd = 0;
    recoil = 0;
    flashTimer = 0;
    hurtFlash = 0;
    pickupFlash = 0;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    loadLevel(0, false);
  }

  function updateTopHint() {
    const wName = campaignKey === "doom2" && curWeapon === 3 ? "双管超级霰弹" : WEAPONS[curWeapon].name;
    infoSpan.textContent = `${camp.levels[levelIdx].name} · 武器[${curWeapon}] ${wName}`;
    ctx.setHint("WASD移动 · ←→/QE或鼠标点控瞄准 · 空格/左键开火 · E开门/过关 · 1~6切枪 · Tab小地图");
    if (over) {
      ctx.setStatus(victory ? `🏆 战役全通！总分 ${score}` : `阵亡 · 击杀 ${kills} · 得分 ${score}`);
    } else {
      ctx.setStatus(oppScore !== null
        ? `${camp.levels[levelIdx].name.split("·")[0]} · 我 ${score} : ${oppScore} 对手`
        : `HP ${Math.ceil(hp)} · 击杀 ${kills} · 得分 ${score}`);
    }
  }

  function isSolidForMove(rx, ry) {
    const r = Math.floor(ry), c = Math.floor(rx);
    if (r < 0 || r >= grid.length || c < 0 || c >= grid[0].length) return true;
    const v = grid[r][c];
    if (v === 0) return false;
    if (v === 9 || v === 10 || v === 11) {
      const d = doors.get(`${r},${c}`);
      return !(d && d.open >= 0.78);
    }
    return true;
  }

  function tryInteract() {
    if (ctx.isPaused?.() || over) return;
    // Check point 0.85..1.5 ahead and also adjacent cell
    for (const dist of [0.85, 1.35]) {
      const tx = px + Math.cos(pa) * dist;
      const ty = py + Math.sin(pa) * dist;
      const r = Math.floor(ty), c = Math.floor(tx);
      const cell = grid[r]?.[c] || 0;
      if (cell === 8) {
        playDoomSfx(ctx, "key");
        score += 500;
        ctx.onScore(score, camp.id);
        if (levelIdx + 1 < camp.levels.length) {
          loadLevel(levelIdx + 1, true);
        } else {
          over = true;
          victory = true;
          ctx.sfx.play("win");
          ctx.reportPkState?.({ score, over: true }, true);
          updateTopHint();
        }
        return;
      }
      if (cell === 9 || cell === 10 || cell === 11) {
        const d = doors.get(`${r},${c}`);
        if (!d) return;
        if (d.lock === 10 && !hasBlue) { showBanner("🔒 需要蓝色钥匙卡！", 1500); ctx.sfx.play("alarm"); return; }
        if (d.lock === 11 && !hasRed) { showBanner("🔒 需要红色钥匙卡！", 1500); ctx.sfx.play("alarm"); return; }
        if (d.state === "closed" || d.state === "closing") {
          d.state = "opening";
          playDoomSfx(ctx, "door");
        }
        return;
      }
    }
  }

  function damagePlayer(amt) {
    if (over) return;
    const absorb = armor > 0 ? Math.min(armor, Math.ceil(amt * 0.45)) : 0;
    armor -= absorb;
    hp -= (amt - absorb);
    hurtFlash = 10;
    playDoomSfx(ctx, "hurt");
    if (hp <= 0) {
      hp = 0;
      over = true;
      victory = false;
      ctx.sfx.play("lose");
      ctx.reportPkState?.({ score, over: true }, true);
    }
    updateTopHint();
  }

  function triggerExplosion(ex, ey, radius, maxDmg) {
    playDoomSfx(ctx, "boom");
    blasts.push({ x: ex, y: ey, life: 12 });
    recoil = Math.max(recoil, 6);
    const pd = Math.hypot(px - ex, py - ey);
    if (pd < radius) damagePlayer(Math.round(maxDmg * 0.35 * (1 - pd / radius)));
    for (const ent of entities) {
      if (ent.kind === "enemy" && ent.alive) {
        const d = Math.hypot(ent.x - ex, ent.y - ey);
        if (d < radius) damageEntity(ent, Math.round(maxDmg * (1 - d / radius)));
      } else if (ent.kind === "barrel" && !ent.taken && (Math.abs(ent.x - ex) > 0.05 || Math.abs(ent.y - ey) > 0.05)) {
        if (Math.hypot(ent.x - ex, ent.y - ey) < radius) {
          ent.taken = true;
          triggerExplosion(ent.x, ent.y, 2.4, 95);
        }
      }
    }
  }

  function damageEntity(ent, dmg) {
    if (ent.kind === "barrel" && !ent.taken) {
      ent.taken = true;
      triggerExplosion(ent.x, ent.y, 2.6, 110);
      return;
    }
    if (ent.kind !== "enemy" || !ent.alive) return;
    ent.hp -= dmg;
    ent.hitFlash = 7;
    if (ent.hp <= 0) {
      ent.alive = false;
      kills++;
      const def = ENEMY_DEF[ent.type];
      score += def.pts;
      playDoomSfx(ctx, "demon");
      ctx.onScore(score, camp.id);
      if (def.boss) showBanner("💀 机械恶魔王被轰杀！快进入 EXIT 门通关！", 2600);
      updateTopHint();
    }
  }

  function castHitscanRay(angle, maxDist, dmg) {
    const dirX = Math.cos(angle), dirY = Math.sin(angle);
    // Find nearest enemy/barrel hit along ray
    let hitTarget = null;
    let bestT = maxDist;
    for (const ent of entities) {
      if (ent.kind === "enemy" && !ent.alive) continue;
      if (ent.kind === "barrel" && ent.taken) continue;
      if (ent.kind !== "enemy" && ent.kind !== "barrel") continue;
      const rad = ent.kind === "barrel" ? 0.32 : ENEMY_DEF[ent.type].r;
      const vx = ent.x - px, vy = ent.y - py;
      const proj = vx * dirX + vy * dirY;
      if (proj <= 0.1 || proj >= bestT) continue;
      const perp = Math.abs(vx * -dirY + vy * dirX);
      if (perp <= rad) {
        // Wall occlusion check
        let blocked = false;
        const steps = Math.ceil(proj * 6);
        for (let s = 1; s < steps; s++) {
          if (isSolidForMove(px + (vx * s) / steps, py + (vy * s) / steps)) { blocked = true; break; }
        }
        if (!blocked) { bestT = proj; hitTarget = ent; }
      }
    }
    if (hitTarget) damageEntity(hitTarget, dmg);
  }

  function shoot() {
    if (ctx.isPaused?.()) return;
    if (over) { resetGame(); return; }
    if (fireCd > 0) return;

    const w = WEAPONS[curWeapon];
    if (w.ammoType && ammo[w.ammoType] < (w.cost || 1)) {
      curWeapon = 1;
      showBanner("⚠️ 弹药耗尽！切回近战", 1200);
      updateTopHint();
      return;
    }
    if (w.ammoType) ammo[w.ammoType] -= (w.cost || 1);

    const isD2Ssg = campaignKey === "doom2" && curWeapon === 3;
    fireCd = isD2Ssg ? 34 : w.rate;
    recoil = isD2Ssg ? 11 : (curWeapon === 5 ? 9 : 6);
    flashTimer = 6;
    playDoomSfx(ctx, isD2Ssg ? "ssg" : w.sfx);

    if (w.proj) {
      const spd = w.proj === "player_rocket" ? 0.24 : 0.32;
      projectiles.push({
        type: w.proj,
        fromPlayer: true,
        x: px + Math.cos(pa) * 0.45,
        y: py + Math.sin(pa) * 0.45,
        vx: Math.cos(pa) * spd,
        vy: Math.sin(pa) * spd,
        dmg: w.dmg
      });
    } else {
      const count = isD2Ssg ? 12 : w.pellets;
      const spr = isD2Ssg ? 0.2 : w.spread;
      const maxD = w.melee ? 1.55 : 16;
      for (let i = 0; i < count; i++) {
        const ang = pa + (Math.random() - 0.5) * spr;
        castHitscanRay(ang, maxD, w.dmg);
      }
    }
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    frame++;
    if (fireCd > 0) fireCd--;
    if (flashTimer > 0) flashTimer--;
    if (hurtFlash > 0) hurtFlash--;
    if (pickupFlash > 0) pickupFlash--;
    if (recoil > 0) recoil = Math.max(0, recoil - 0.8);

    // Doors animation + auto close
    for (const [key, d] of doors.entries()) {
      if (d.state === "opening") {
        d.open = Math.min(1, d.open + 0.055);
        if (d.open >= 1) { d.state = "open"; d.hold = 150; }
      } else if (d.state === "open") {
        const [dr, dc] = key.split(",").map(Number);
        const near = Math.hypot(px - (dc + 0.5), py - (dr + 0.5)) < 1.1;
        if (!near) d.hold--;
        if (d.hold <= 0) d.state = "closing";
      } else if (d.state === "closing") {
        d.open = Math.max(0, d.open - 0.045);
        if (d.open <= 0) d.state = "closed";
      }
    }

    // Player movement + auto-open unlocked doors when bumping close
    const rotSpd = 0.052;
    const movSpd = 0.072;
    if (keysHeld.has("ArrowLeft") || keysHeld.has("q") || keysHeld.has("Q")) pa -= rotSpd;
    if (keysHeld.has("ArrowRight")) pa += rotSpd;

    let mx = 0, my = 0;
    if (keysHeld.has("w") || keysHeld.has("W") || keysHeld.has("ArrowUp")) { mx += Math.cos(pa) * movSpd; my += Math.sin(pa) * movSpd; }
    if (keysHeld.has("s") || keysHeld.has("S") || keysHeld.has("ArrowDown")) { mx -= Math.cos(pa) * movSpd; my -= Math.sin(pa) * movSpd; }
    if (keysHeld.has("a") || keysHeld.has("A")) { mx += Math.sin(pa) * movSpd; my -= Math.cos(pa) * movSpd; }
    if (keysHeld.has("d") || keysHeld.has("D")) { mx -= Math.sin(pa) * movSpd; my += Math.cos(pa) * movSpd; }

    if (mx || my) {
      walkBob += 0.24;
      const pad = 0.28;
      const nx = px + mx, ny = py + my;
      // Auto-trigger unlocked door when walking up to it
      const frontR = Math.floor(py + Math.sin(pa) * 0.9), frontC = Math.floor(px + Math.cos(pa) * 0.9);
      const fd = doors.get(`${frontR},${frontC}`);
      if (fd && fd.state === "closed" && fd.lock === 9) { fd.state = "opening"; playDoomSfx(ctx, "door"); }

      if (!isSolidForMove(nx + (mx >= 0 ? pad : -pad), py) && !isSolidForMove(nx + (mx >= 0 ? pad : -pad), py + 0.16) && !isSolidForMove(nx + (mx >= 0 ? pad : -pad), py - 0.16)) px = nx;
      if (!isSolidForMove(px, ny + (my >= 0 ? pad : -pad)) && !isSolidForMove(px + 0.16, ny + (my >= 0 ? pad : -pad)) && !isSolidForMove(px - 0.16, ny + (my >= 0 ? pad : -pad))) py = ny;
    }

    if (keysHeld.has(" ")) shoot();

    // Auto-check EXIT proximity
    const cellUnder = grid[Math.floor(py + Math.sin(pa) * 0.7)]?.[Math.floor(px + Math.cos(pa) * 0.7)];
    if (cellUnder === 8 && keysHeld.has("f")) tryInteract();

    // Pickups & Enemies AI
    for (const ent of entities) {
      if (ent.kind === "enemy") {
        if (!ent.alive) continue;
        if (ent.hitFlash > 0) ent.hitFlash--;
        const def = ENEMY_DEF[ent.type];
        const dx = px - ent.x, dy = py - ent.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 9.5) continue;

        // Line of sight check
        let sightOk = true;
        const steps = Math.ceil(dist * 5);
        for (let s = 1; s < steps; s++) {
          if (isSolidForMove(ent.x + (dx * s) / steps, ent.y + (dy * s) / steps)) { sightOk = false; break; }
        }
        if (!sightOk) continue;

        if (dist > (def.melee ? 0.62 : 1.45)) {
          const vx = (dx / dist) * def.spd;
          const vy = (dy / dist) * def.spd;
          if (!isSolidForMove(ent.x + vx * 4, ent.y)) ent.x += vx;
          if (!isSolidForMove(ent.x, ent.y + vy * 4)) ent.y += vy;
        }
        if (ent.cd > 0) ent.cd--;
        if (ent.cd <= 0) {
          ent.cd = def.shootCd;
          if (def.melee && dist <= 0.85) damagePlayer(def.dmg);
          else if (def.hitscan && dist < 8) damagePlayer(Math.random() < 0.65 ? def.dmg : 2);
          else if (def.proj) {
            const pSpd = 0.09;
            projectiles.push({
              type: "enemy_fire",
              fromPlayer: false,
              x: ent.x,
              y: ent.y,
              vx: (dx / dist) * pSpd,
              vy: (dy / dist) * pSpd,
              dmg: def.dmg
            });
          }
        }
      } else if (!ent.taken && ent.kind !== "barrel") {
        if (Math.hypot(px - ent.x, py - ent.y) < 0.65) {
          ent.taken = true;
          pickupFlash = 5;
          if (ent.kind === "medkit") { hp = Math.min(100, hp + 28); playDoomSfx(ctx, "pickup"); showBanner("➕ 医疗包 +28 HP", 1200); }
          else if (ent.kind === "armor") { armor = Math.min(100, armor + 35); playDoomSfx(ctx, "pickup"); showBanner("🛡️ 战斗护甲 +35", 1200); }
          else if (ent.kind === "ammo") {
            ammo.bullets += 24; ammo.shells += 8; ammo.rockets += 3; ammo.cells += 15;
            playDoomSfx(ctx, "pickup"); showBanner("📦 弹药补给包", 1200);
          } else if (ent.kind === "key_blue") { hasBlue = true; score += 200; playDoomSfx(ctx, "key"); showBanner("🔑 获得蓝色钥匙卡！", 1600); }
          else if (ent.kind === "key_red") { hasRed = true; score += 200; playDoomSfx(ctx, "key"); showBanner("🔑 获得红色钥匙卡！", 1600); }
          else if (ent.kind === "weapon" && ent.weaponId) {
            ownedWeapons.add(ent.weaponId);
            curWeapon = ent.weaponId;
            ammo.bullets += 20; ammo.rockets += 4; ammo.cells += 25;
            score += 250;
            playDoomSfx(ctx, "key");
            showBanner(`🔫 拾取重武器：${ent.label || WEAPONS[ent.weaponId].name}！`, 1800);
          }
          ctx.onScore(score, camp.id);
          updateTopHint();
        }
      }
    }

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.x += pr.vx;
      pr.y += pr.vy;
      if (isSolidForMove(pr.x, pr.y)) {
        if (pr.type === "player_rocket") triggerExplosion(pr.x - pr.vx, pr.y - pr.vy, 2.5, pr.dmg);
        projectiles.splice(i, 1);
        continue;
      }
      if (pr.fromPlayer) {
        let hit = false;
        for (const ent of entities) {
          if ((ent.kind === "enemy" && ent.alive) || (ent.kind === "barrel" && !ent.taken)) {
            if (Math.hypot(pr.x - ent.x, pr.y - ent.y) < 0.45) {
              if (pr.type === "player_rocket") triggerExplosion(pr.x, pr.y, 2.6, pr.dmg);
              else damageEntity(ent, pr.dmg);
              hit = true;
              break;
            }
          }
        }
        if (hit) { projectiles.splice(i, 1); }
      } else if (Math.hypot(pr.x - px, pr.y - py) < 0.42) {
        damagePlayer(pr.dmg);
        projectiles.splice(i, 1);
      }
    }

    blasts.forEach((b) => b.life--);
    blasts = blasts.filter((b) => b.life > 0);
  }

  function renderWorld() {
    // 1. Sky & Floor gradients
    const half = VIEW_H >> 1;
    for (let y = 0; y < VIEW_H; y++) {
      let col;
      if (y < half) {
        const t = y / half;
        col = packRgba(
          (camp.skyTop[0] + (camp.skyBot[0] - camp.skyTop[0]) * t) | 0,
          (camp.skyTop[1] + (camp.skyBot[1] - camp.skyTop[1]) * t) | 0,
          (camp.skyTop[2] + (camp.skyBot[2] - camp.skyTop[2]) * t) | 0
        );
      } else {
        const t = (y - half) / half;
        col = packRgba(
          (camp.floorTop[0] + (camp.floorBot[0] - camp.floorTop[0]) * t) | 0,
          (camp.floorTop[1] + (camp.floorBot[1] - camp.floorTop[1]) * t) | 0,
          (camp.floorTop[2] + (camp.floorBot[2] - camp.floorTop[2]) * t) | 0
        );
      }
      viewBuf32.fill(col, y * W, (y + 1) * W);
    }

    // 2. 320-column Textured DDA Raycasting with Sliding Doors
    for (let col = 0; col < W; col++) {
      const camX = (2 * col) / W - 1;
      const rayA = pa + Math.atan(camX * Math.tan(FOV / 2));
      const dirX = Math.cos(rayA);
      const dirY = Math.sin(rayA);

      let mapX = Math.floor(px);
      let mapY = Math.floor(py);
      const dDistX = Math.abs(1 / (dirX || 1e-6));
      const dDistY = Math.abs(1 / (dirY || 1e-6));
      let stepX, stepY, sideDistX, sideDistY;
      if (dirX < 0) { stepX = -1; sideDistX = (px - mapX) * dDistX; }
      else { stepX = 1; sideDistX = (mapX + 1 - px) * dDistX; }
      if (dirY < 0) { stepY = -1; sideDistY = (py - mapY) * dDistY; }
      else { stepY = 1; sideDistY = (mapY + 1 - py) * dDistY; }

      let hitWall = 1, side = 0, rawDist = 16, hitTexX = 0;
      for (let i = 0; i < 42; i++) {
        if (sideDistX < sideDistY) { sideDistX += dDistX; mapX += stepX; side = 0; }
        else { sideDistY += dDistY; mapY += stepY; side = 1; }
        const cell = grid[mapY]?.[mapX];
        if (cell === undefined) { hitWall = 1; break; }
        if (cell > 0) {
          const d = (side === 0) ? (sideDistX - dDistX) : (sideDistY - dDistY);
          let wallX = side === 0 ? (py + d * dirY) : (px + d * dirX);
          wallX -= Math.floor(wallX);

          // Check sliding door clearance
          if (cell === 9 || cell === 10 || cell === 11) {
            const door = doors.get(`${mapY},${mapX}`);
            const openAmt = door ? door.open : 0;
            if (wallX < openAmt) continue;
            wallX = (wallX - openAmt);
          }
          hitWall = cell;
          rawDist = d;
          hitTexX = (wallX * TEX_SIZE) | 0;
          if (hitTexX < 0) hitTexX = 0;
          if (hitTexX >= TEX_SIZE) hitTexX = TEX_SIZE - 1;
          break;
        }
      }

      const perpDist = Math.max(0.22, rawDist * Math.cos(rayA - pa));
      zBuf[col] = perpDist;

      const lineH = Math.min(VIEW_H * 4, Math.floor(VIEW_H / perpDist));
      const y0 = Math.max(0, (half - (lineH >> 1)) | 0);
      const y1 = Math.min(VIEW_H - 1, (half + (lineH >> 1)) | 0);
      const texArr = WALL_TEXTURES[hitWall] || WALL_TEXTURES[1];
      const fog = Math.max(0.18, 1 - perpDist / 12.5) * (side === 1 ? 0.78 : 1);
      const topStart = half - (lineH >> 1);

      for (let y = y0; y <= y1; y++) {
        const ty = (((y - topStart) * TEX_SIZE) / lineH) & 31;
        const rawCol = texArr[ty * TEX_SIZE + hitTexX];
        viewBuf32[y * W + col] = shadePacked(rawCol, fog);
      }
    }

    // 3. Z-Buffered Pixel Sprites (Monsters + Corpses + Pickups + Barrels + Projectiles)
    const drawList = [];
    for (const ent of entities) {
      if (ent.kind === "barrel" && ent.taken) continue;
      if (ent.kind !== "enemy" && ent.kind !== "barrel" && ent.taken) continue;
      drawList.push({
        x: ent.x,
        y: ent.y,
        sprKey: ent.kind === "enemy" ? (ent.alive ? ent.type : "corpse") : ent.kind,
        scale: ent.kind === "enemy" && !ent.alive ? 0.65 : (ent.type === "cyber" ? 1.25 : 0.85),
        flash: !!ent.hitFlash,
        dist: Math.hypot(ent.x - px, ent.y - py)
      });
    }
    for (const pr of projectiles) {
      drawList.push({
        x: pr.x,
        y: pr.y,
        sprKey: pr.type === "player_plasma" ? "plasma_orb" : "fireball",
        scale: pr.type === "player_rocket" ? 0.55 : 0.42,
        flash: true,
        dist: Math.hypot(pr.x - px, pr.y - py)
      });
    }
    for (const bl of blasts) {
      drawList.push({
        x: bl.x,
        y: bl.y,
        sprKey: "fireball",
        scale: 1.35 * (bl.life / 12),
        flash: true,
        dist: Math.hypot(bl.x - px, bl.y - py)
      });
    }

    drawList.sort((a, b) => b.dist - a.dist);
    for (const sp of drawList) {
      if (sp.dist < 0.25) continue;
      const dx = sp.x - px, dy = sp.y - py;
      let relA = Math.atan2(dy, dx) - pa;
      while (relA > Math.PI) relA -= Math.PI * 2;
      while (relA < -Math.PI) relA += Math.PI * 2;
      if (Math.abs(relA) > FOV * 0.72) continue;

      const scrX = Math.floor((0.5 + relA / FOV) * W);
      const size = Math.min(VIEW_H, Math.floor((VIEW_H / sp.dist) * sp.scale));
      const sx0 = scrX - (size >> 1);
      const sy0 = Math.floor(half - size * 0.46) + (sp.sprKey === "corpse" ? (size >> 2) : 0);
      const sprArr = SPRITES[sp.sprKey];
      if (!sprArr || size <= 1) continue;
      const fog = Math.max(0.24, 1 - sp.dist / 12);

      for (let x = sx0; x < sx0 + size; x++) {
        if (x < 0 || x >= W || sp.dist >= zBuf[x]) continue;
        const tx = (((x - sx0) * 16) / size) | 0;
        for (let y = sy0; y < sy0 + size; y++) {
          if (y < 0 || y >= VIEW_H) continue;
          const ty = (((y - sy0) * 16) / size) | 0;
          const c = sprArr[ty * 16 + tx];
          if (!c) continue;
          viewBuf32[y * W + x] = sp.flash ? packRgba(255, 255, 210) : shadePacked(c, fog);
        }
      }
    }

    g.putImageData(viewImg, 0, 0);
  }

  function renderWeaponOverlay() {
    if (over) return;
    const bobX = Math.sin(walkBob) * 4;
    const bobY = Math.abs(Math.cos(walkBob)) * 3 + recoil * 1.4;
    const cx = (W >> 1) + bobX;
    const baseY = VIEW_H + bobY;
    const isD2Ssg = campaignKey === "doom2" && curWeapon === 3;

    if (flashTimer > 0) {
      g.fillStyle = curWeapon === 6 ? "#38bdf8" : "#fde047";
      g.fillRect(cx - 12, baseY - 56, 24, 16);
      g.fillStyle = "#fff";
      g.fillRect(cx - 6, baseY - 52, 12, 9);
    }

    if (curWeapon === 1) {
      // Chainsaw/gauntlet
      g.fillStyle = "#94a3b8";
      g.fillRect(cx - 8, baseY - 38, 16, 26);
      g.fillStyle = "#dc2626";
      g.fillRect(cx - 10, baseY - 18, 20, 18);
    } else if (curWeapon === 2) {
      // Pistol
      g.fillStyle = "#475569"; g.fillRect(cx - 6, baseY - 34, 12, 22);
      g.fillStyle = "#94a3b8"; g.fillRect(cx - 4, baseY - 36, 8, 12);
      g.fillStyle = "#d9ae86"; g.fillRect(cx - 7, baseY - 14, 14, 14);
    } else if (curWeapon === 3) {
      // Shotgun / DOOM 2 Super Shotgun!
      if (isD2Ssg) {
        g.fillStyle = "#1e293b"; g.fillRect(cx - 13, baseY - 40, 26, 28);
        g.fillStyle = "#64748b"; g.fillRect(cx - 10, baseY - 42, 8, 22); g.fillRect(cx + 2, baseY - 42, 8, 22);
        g.fillStyle = "#78350f"; g.fillRect(cx - 11, baseY - 16, 22, 16);
      } else {
        g.fillStyle = "#334155"; g.fillRect(cx - 6, baseY - 44, 12, 32);
        g.fillStyle = "#94a3b8"; g.fillRect(cx - 3, baseY - 46, 6, 26);
        g.fillStyle = "#78350f"; g.fillRect(cx - 7, baseY - 18, 14, 18);
      }
    } else if (curWeapon === 4) {
      // Chaingun
      g.fillStyle = "#334155"; g.fillRect(cx - 14, baseY - 36, 28, 36);
      const rot = (frame % 4) * 2;
      g.fillStyle = "#cbd5e1";
      g.fillRect(cx - 10 + rot, baseY - 44, 4, 24);
      g.fillRect(cx - 2, baseY - 46, 4, 26);
      g.fillRect(cx + 6 - rot, baseY - 44, 4, 24);
    } else if (curWeapon === 5) {
      // Rocket launcher
      g.fillStyle = "#475569"; g.fillRect(cx - 12, baseY - 44, 24, 44);
      g.fillStyle = "#1e293b"; g.fillRect(cx - 7, baseY - 46, 14, 10);
      g.fillStyle = "#dc2626"; g.fillRect(cx - 12, baseY - 22, 24, 6);
    } else {
      // Plasma rifle
      g.fillStyle = "#1e293b"; g.fillRect(cx - 11, baseY - 40, 22, 40);
      g.fillStyle = "#38bdf8"; g.fillRect(cx - 4, baseY - 42, 8, 20);
    }

    // Center crosshair
    g.fillStyle = "rgba(255,255,255,0.65)";
    g.fillRect((W >> 1) - 3, (VIEW_H >> 1), 2, 1);
    g.fillRect((W >> 1) + 2, (VIEW_H >> 1), 2, 1);
    g.fillRect((W >> 1), (VIEW_H >> 1) - 3, 1, 2);
    g.fillRect((W >> 1), (VIEW_H >> 1) + 2, 1, 2);
  }

  function renderClassicHud() {
    const y0 = VIEW_H;
    // Metallic stone bar
    g.fillStyle = "#3b3f46";
    g.fillRect(0, y0, W, HUD_H);
    g.fillStyle = "#525864";
    g.fillRect(0, y0, W, 2);
    g.fillStyle = "#1e2228";
    g.fillRect(0, H - 2, W, 2);

    const drawBox = (x, w) => {
      g.fillStyle = "#262930";
      g.fillRect(x, y0 + 3, w, HUD_H - 6);
      g.strokeStyle = "#14161a";
      g.strokeRect(x, y0 + 3, w, HUD_H - 6);
    };

    drawBox(3, 52);     // AMMO
    drawBox(58, 58);    // HEALTH
    drawBox(119, 28);   // ARMS
    drawBox(150, 30);   // FACE
    drawBox(183, 56);   // ARMOR
    drawBox(242, 22);   // KEYS
    drawBox(267, 50);   // KILLS / MAP

    const curAmmo = WEAPONS[curWeapon].ammoType ? ammo[WEAPONS[curWeapon].ammoType] : "--";
    g.textAlign = "center";
    g.fillStyle = "#e2e8f0";
    g.font = "bold 7px monospace";
    g.fillText("AMMO", 29, y0 + 11);
    g.fillText("HEALTH", 87, y0 + 11);
    g.fillText("ARMOR", 211, y0 + 11);
    g.fillText("KILLS", 292, y0 + 11);

    g.font = "bold 14px monospace";
    g.fillStyle = "#ef4444";
    g.fillText(String(curAmmo), 29, y0 + 27);
    g.fillText(`${Math.ceil(hp)}%`, 87, y0 + 27);
    g.fillStyle = "#38bdf8";
    g.fillText(`${Math.ceil(armor)}%`, 211, y0 + 27);
    g.fillStyle = "#facc15";
    g.fillText(`${kills}/${totalEnemies}`, 292, y0 + 27);

    // Arms 1-6 indicators
    g.font = "bold 7px monospace";
    for (let i = 1; i <= 6; i++) {
      const col = (i - 1) % 2;
      const row = Math.floor((i - 1) / 2);
      const ax = 126 + col * 13;
      const ay = y0 + 12 + row * 9;
      g.fillStyle = curWeapon === i ? "#facc15" : (ownedWeapons.has(i) ? "#cbd5e1" : "#475569");
      g.fillText(String(i), ax, ay);
    }

    // Doomguy pixel mugshot in center!
    const fx = 155, fy = y0 + 6;
    g.fillStyle = "#18181b";
    g.fillRect(fx, fy, 20, 24);
    g.fillStyle = "#d9ae86"; // skin
    g.fillRect(fx + 3, fy + 4, 14, 16);
    g.fillStyle = "#451a03"; // crew-cut hair
    g.fillRect(fx + 3, fy + 2, 14, 4);
    const look = Math.floor(frame / 45) % 3 - 1; // -1, 0, 1
    g.fillStyle = hurtFlash > 0 ? "#ef4444" : "#fff";
    g.fillRect(fx + 5 + look, fy + 9, 3, 2);
    g.fillRect(fx + 12 + look, fy + 9, 3, 2);
    g.fillStyle = "#090d16";
    g.fillRect(fx + 6 + look, fy + 9, 1, 2);
    g.fillRect(fx + 13 + look, fy + 9, 1, 2);
    // Mouth / blood grimace
    g.fillStyle = hp > 50 ? "#78350f" : "#dc2626";
    g.fillRect(fx + 6, fy + 16, 8, hp < 35 ? 3 : 2);

    // Keycard slots
    g.fillStyle = hasBlue ? "#38bdf8" : "#1e293b";
    g.fillRect(247, y0 + 8, 12, 8);
    g.fillStyle = hasRed ? "#ef4444" : "#1e293b";
    g.fillRect(247, y0 + 20, 12, 8);
    g.textAlign = "left";
  }

  function renderBossAndMap() {
    // Boss bar if alive in view
    const boss = entities.find((e) => e.kind === "enemy" && e.type === "cyber" && e.alive);
    if (boss) {
      g.fillStyle = "rgba(0,0,0,0.65)";
      g.fillRect(70, 6, 180, 9);
      g.fillStyle = "#ef4444";
      g.fillRect(71, 7, Math.max(2, Math.floor((boss.hp / boss.maxHp) * 178)), 7);
      g.fillStyle = "#fff";
      g.font = "bold 7px monospace";
      g.textAlign = "center";
      g.fillText("CYBERDEMON", 160, 13);
      g.textAlign = "left";
    }

    // Hurt / pickup screen tint
    if (hurtFlash > 0) {
      g.fillStyle = `rgba(220, 38, 38, ${hurtFlash * 0.045})`;
      g.fillRect(0, 0, W, VIEW_H);
    } else if (pickupFlash > 0) {
      g.fillStyle = `rgba(250, 204, 21, ${pickupFlash * 0.04})`;
      g.fillRect(0, 0, W, VIEW_H);
    }

    // Banner toast inside pixel viewport
    if (bannerUntil > performance.now() && !over) {
      g.fillStyle = "rgba(5, 8, 15, 0.72)";
      g.fillRect(20, 18, W - 40, 16);
      g.fillStyle = "#fde047";
      g.font = "bold 9px monospace";
      g.textAlign = "center";
      g.fillText(bannerText, W / 2, 29);
      g.textAlign = "left";
    }

    // Classic green Automap overlay
    if (showMap) {
      const sz = 4;
      const ox = W - grid[0].length * sz - 6;
      const oy = 6;
      g.fillStyle = "rgba(2, 6, 14, 0.8)";
      g.fillRect(ox - 2, oy - 2, grid[0].length * sz + 4, grid.length * sz + 4);
      for (let r = 0; r < grid.length; r++) {
        for (let c = 0; c < grid[r].length; c++) {
          const v = grid[r][c];
          if (!v) continue;
          g.fillStyle = v === 8 ? "#facc15" : (v >= 9 ? "#38bdf8" : "#22c55e");
          g.fillRect(ox + c * sz, oy + r * sz, sz - 1, sz - 1);
        }
      }
      g.fillStyle = "#fff";
      g.fillRect(ox + px * sz - 1, oy + py * sz - 1, 3, 3);
    }

    if (over) {
      g.fillStyle = "rgba(6, 4, 10, 0.78)";
      g.fillRect(0, 0, W, VIEW_H);
      g.fillStyle = victory ? "#4ade80" : "#f87171";
      g.font = "bold 16px monospace";
      g.textAlign = "center";
      g.fillText(victory ? "CAMPAIGN CLEAR!" : "YOU DIED", W / 2, 70);
      g.fillStyle = "#facc15";
      g.font = "bold 10px monospace";
      g.fillText(`SCORE ${score} · KILLS ${kills}`, W / 2, 92);
      g.fillStyle = "#38bdf8";
      g.fillText("CLICK OR SPACE TO RESTART", W / 2, 114);
      g.textAlign = "left";
    }
  }

  function render() {
    step();
    renderWorld();
    renderWeaponOverlay();
    renderClassicHud();
    renderBossAndMap();
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Tab"].includes(e.key)) e.preventDefault();
    keysHeld.add(e.key);
    if (e.key === " ") shoot();
    else if (e.key === "f" || e.key === "F" || e.key === "Enter") tryInteract();
    else if (e.key === "e" || e.key === "E") tryInteract();
    else if (e.key === "Tab") showMap = !showMap;
    else if (e.key >= "1" && e.key <= "6") {
      const wid = Number(e.key);
      if (ownedWeapons.has(wid)) { curWeapon = wid; updateTopHint(); }
    }
  };
  const onKU = (e) => { keysHeld.delete(e.key); };
  const onDown = () => {
    if (ctx.isPaused?.()) return;
    if (over) { resetGame(); return; }
    canvas.requestPointerLock?.();
    shoot();
  };
  const onMouseMove = (e) => {
    if (document.pointerLockElement === canvas && !ctx.isPaused?.() && !over) {
      pa += e.movementX * 0.0045;
    }
  };
  mapBtn.onclick = () => { showMap = !showMap; };

  canvas.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    onNetAction(msg) {
      if (msg.payload?.type === "pk_score") oppScore = msg.payload.score;
    },
    destroy() {
      cancelAnimationFrame(rafId);
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

function mountDoom1Px(container, ctx) {
  return createDoomEngine(container, ctx, "doom1");
}

function mountDoom2Px(container, ctx) {
  return createDoomEngine(container, ctx, "doom2");
}

export const GAMES_DOOM = {
  doom1_px: mountDoom1Px,
  doom2_px: mountDoom2Px
};
