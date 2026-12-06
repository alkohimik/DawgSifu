(() => {
  'use strict';
  const C = window.CONFIG;
  const W = 1280, H = 720, GROUND = 625;
  const ARENA_L = 70, ARENA_R = W - 70;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');

  // ------------------------------------------------------------------ utils
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const isGone = (e) => e.state === 'dead' || e.state === 'finished' || e.state === 'fatal';
  const ease = (k) => k * k * (3 - 2 * k);
  const shuffle = (arr) => arr.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]);
  const mixColor = (c1, c2, t) => {
    const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    const r = Math.round(lerp(a >> 16, b >> 16, t));
    const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
    const bl = Math.round(lerp(a & 255, b & 255, t));
    return `rgb(${r},${g},${bl})`;
  };

  // ------------------------------------------------------------------ images
  const IMG = {};
  for (const [k, src] of Object.entries(C.assets)) {
    if (!src) continue;
    const im = new Image();
    im.src = src;
    IMG[k] = im;
  }
  const imgReady = (k) => IMG[k] && IMG[k].complete && IMG[k].naturalWidth > 0;

  // ------------------------------------------------------------------ input
  const keys = new Set();
  const pressed = new Set();
  const GAME_KEYS = ['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  addEventListener('keydown', (e) => {
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    audio();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const isDown = (...ks) => ks.some((k) => keys.has(k));
  const was = (...ks) => ks.some((k) => pressed.has(k));
  const K = {
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    light: ['KeyJ', 'KeyZ'],
    heavy: ['KeyK', 'KeyX'],
    block: ['KeyL', 'KeyC'],
    dodge: ['Space', 'ShiftLeft', 'ShiftRight'],
    confirm: ['Enter', 'NumpadEnter'],
  };

  // ------------------------------------------------------------------ audio
  let actx = null;
  function audio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; }
    }
    return actx;
  }
  function noise(dur, freq, vol, q = 1) {
    const a = actx; if (!a) return;
    const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = a.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(a.destination); src.start();
  }
  function tone(f0, f1, dur, type, vol) {
    const a = actx; if (!a) return;
    const o = a.createOscillator(); o.type = type;
    const g = a.createGain();
    const t = a.currentTime;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
  }
  const SFX = {
    hit: () => { noise(0.12, 900, 0.9, 0.8); tone(160, 60, 0.12, 'sine', 0.5); },
    heavy: () => { noise(0.2, 500, 1, 0.6); tone(120, 40, 0.25, 'sine', 0.8); },
    block: () => { noise(0.08, 2200, 0.5, 3); tone(300, 200, 0.06, 'square', 0.08); },
    parry: () => { tone(1400, 2200, 0.25, 'triangle', 0.35); noise(0.1, 4000, 0.4, 4); },
    whoosh: () => noise(0.15, 1500, 0.25, 0.4),
    hurt: () => { noise(0.18, 600, 0.9, 0.7); tone(220, 90, 0.2, 'sawtooth', 0.15); },
    finisher: () => { tone(90, 30, 0.6, 'sine', 1); noise(0.4, 300, 1, 0.5); tone(800, 1600, 0.4, 'triangle', 0.2); },
    death: () => { tone(300, 40, 1.4, 'sawtooth', 0.25); },
    bless: () => { tone(660, 990, 0.2, 'triangle', 0.25); setTimeout(() => tone(990, 1320, 0.3, 'triangle', 0.25), 120); },
    wave: () => { tone(110, 110, 0.5, 'square', 0.12); setTimeout(() => tone(165, 165, 0.6, 'square', 0.12), 250); },
    crunch: () => noise(0.09, 1800, 0.9, 1.2),
    burp: () => tone(150, 70, 0.45, 'sawtooth', 0.25),
    launch: () => { tone(180, 1600, 0.9, 'triangle', 0.3); noise(0.4, 700, 0.6, 0.5); },
    ding: () => tone(1800, 2600, 0.35, 'sine', 0.2),
    poof: () => noise(0.35, 900, 0.6, 0.4),
    fatal: () => { tone(70, 40, 1.2, 'sawtooth', 0.3); noise(0.5, 200, 0.8, 0.6); },
    stamp: () => { noise(0.1, 250, 1, 0.8); tone(90, 60, 0.12, 'sine', 0.5); },
    buzz: () => tone(120, 110, 0.25, 'square', 0.12),
    snore: () => noise(0.7, 160, 0.35, 2),
    marker: () => noise(0.12, 3500, 0.12, 8),
    giggle: () => { [0, 90, 180].forEach((d) => setTimeout(() => tone(900, 1200, 0.07, 'triangle', 0.12), d)); },
  };

  // ------------------------------------------------------------------ background (prerendered)
  const bg = document.createElement('canvas');
  bg.width = W; bg.height = H;
  (function drawBackground() {
    const b = bg.getContext('2d');
    const wall = b.createLinearGradient(0, 0, 0, GROUND);
    wall.addColorStop(0, '#1a0706'); wall.addColorStop(0.6, '#4a120d'); wall.addColorStop(1, '#2a0a08');
    b.fillStyle = wall; b.fillRect(0, 0, W, GROUND);
    // balcony rail
    b.fillStyle = '#120403'; b.fillRect(0, 150, W, 14);
    for (let x = 0; x < W; x += 36) { b.fillRect(x, 164, 6, 60); }
    b.fillRect(0, 222, W, 8);
    // pillars
    for (const x of [120, 470, 810, 1160]) {
      const pg = b.createLinearGradient(x - 28, 0, x + 28, 0);
      pg.addColorStop(0, '#1d0605'); pg.addColorStop(0.5, '#5a1a12'); pg.addColorStop(1, '#1d0605');
      b.fillStyle = pg; b.fillRect(x - 28, 0, 56, GROUND);
    }
    // banners
    const banners = [[295, '武'], [640, '熊'], [985, '道']];
    for (const [x, ch] of banners) {
      b.fillStyle = '#8f1d14'; b.fillRect(x - 55, 250, 110, 260);
      b.fillStyle = '#6b140e'; b.fillRect(x - 55, 250, 110, 12);
      b.beginPath(); b.moveTo(x - 55, 510); b.lineTo(x, 540); b.lineTo(x + 55, 510); b.fill();
      b.fillStyle = 'rgba(0,0,0,.55)'; b.font = 'bold 92px serif'; b.textAlign = 'center';
      b.fillText(ch, x, 420);
    }
    // candles glow
    for (const x of [200, 390, 560, 720, 890, 1080]) {
      const g = b.createRadialGradient(x, 560, 2, x, 560, 90);
      g.addColorStop(0, 'rgba(255,170,80,.55)'); g.addColorStop(1, 'rgba(255,120,40,0)');
      b.fillStyle = g; b.fillRect(x - 90, 470, 180, 180);
      b.fillStyle = '#f1dcc0'; b.fillRect(x - 3, 556, 6, 18);
      b.fillStyle = '#ffd27a'; b.beginPath(); b.ellipse(x, 550, 3, 6, 0, 0, Math.PI * 2); b.fill();
    }
    // floor
    const fl = b.createLinearGradient(0, GROUND, 0, H);
    fl.addColorStop(0, '#3b1a10'); fl.addColorStop(1, '#170905');
    b.fillStyle = fl; b.fillRect(0, GROUND, W, H - GROUND);
    b.strokeStyle = 'rgba(0,0,0,.35)'; b.lineWidth = 2;
    for (let i = -20; i <= 20; i++) {
      b.beginPath(); b.moveTo(W / 2 + i * 50, GROUND); b.lineTo(W / 2 + i * 140, H); b.stroke();
    }
    for (const y of [GROUND + 18, GROUND + 45, GROUND + 85]) {
      b.beginPath(); b.moveTo(0, y); b.lineTo(W, y); b.stroke();
    }
    // vignette
    const v = b.createRadialGradient(W / 2, H / 2, 250, W / 2, H / 2, 800);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.7)');
    b.fillStyle = v; b.fillRect(0, 0, W, H);
  })();

  // ------------------------------------------------------------------ game state
  const G = {
    scene: 'title',
    time: 0,
    age: C.startAge,
    deaths: 0,
    score: 0,
    mult: 1,
    streak: 0,
    waveIdx: -1,
    queue: [],
    enemies: [],
    particles: [],
    texts: [],
    tokens: 2,
    hitstop: 0,
    shake: 0,
    slowmo: 0,
    dmgBonus: 1,
    hpBonus: 0,
    stResist: 1,
    speedMul: 1,
    parryWin: 0.2,
    banner: null,
    player: null,
    startTime: 0,
    pendingAge: 0,
    // спячка
    idleT: 0, doodles: [], doodleCool: 0, doodler: null,
    // коала-юрист
    suit: null, denyT: -9,
    // давготалити
    finishers: 0, fatalities: 0, cine: null, fatalBag: [],
    pickups: [],
  };

  const maxHp = () => Math.round(100 - (G.age - C.startAge) * 0.8 + G.hpBonus);
  const dmgMul = () => (1 + (G.age - C.startAge) * 0.012) * G.dmgBonus;

  const PLAYER_SPEED = 300;
  const ATK = {
    light: { type: 'light', startup: 0.07, active: 0.07, recovery: 0.16, dmg: 7, sdmg: 9, range: 95, kb: 70, lunge: 140 },
    heavy: { type: 'heavy', startup: 0.26, active: 0.1, recovery: 0.3, dmg: 15, sdmg: 26, range: 115, kb: 320, lunge: 220 },
  };

  function makePlayer() {
    return {
      kind: 'bear', x: W / 2 - 200, vx: 0, facing: 1, scale: 1,
      hp: maxHp(), st: 0, maxSt: 100,
      state: 'idle', t: 0, atk: null, atkHit: false, combo: 0, comboTimer: 0, buffer: null,
      blockT: 0, invuln: 0, lastHurt: 9, walk: 0, flash: 0, dodgeDir: 1, target: null,
    };
  }

  function makeEnemy(type, side) {
    const T = C.enemyTypes[type];
    return {
      kind: type, def: T, name: T.name, boss: !!T.boss,
      x: side < 0 ? -80 : W + 80, vx: 0, facing: side < 0 ? 1 : -1, scale: T.scale,
      hp: T.hp, maxHp: T.hp, st: 0, maxSt: T.st,
      state: 'spawn', t: 0, atk: null, atkDone: false, comboLeft: 0,
      cool: T.ai ? rand(2, 4) : rand(0.6, 1.6), likes: 0, taxed: 0, fleeT: 0, hasToken: false, lastHurt: 9, hitCount: 0, flash: 0, walk: 0,
      waitDist: rand(190, 280), alpha: 1, phase2: false,
    };
  }

  // ------------------------------------------------------------------ fx helpers
  function floatText(x, y, text, color = '#fff', size = 28, life = 0.9) {
    G.texts.push({ x, y, text, color, size, t: 0, life });
  }
  function sparks(x, y, n, color, dir = 0) {
    for (let i = 0; i < n; i++) {
      const a = dir ? (dir > 0 ? 0 : Math.PI) + rand(-0.9, 0.9) : rand(0, Math.PI * 2);
      const s = rand(250, 650);
      G.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 100, t: 0, life: rand(0.2, 0.4), color });
    }
  }
  const leafColor = (e) => (e && e.def && e.def.lawyer ? '#f4f1ea' : '#5cb85c');
  function leaves(x, y, n, color = '#5cb85c') {
    for (let i = 0; i < n; i++) {
      G.particles.push({ kind: 'leaf', color, x, y, vx: rand(-220, 220), vy: rand(-380, -120), rot: rand(0, 6), vr: rand(-10, 10), t: 0, life: rand(0.8, 1.4) });
    }
  }
  function dust(x, n) {
    for (let i = 0; i < n; i++) {
      G.particles.push({ kind: 'dust', x: x + rand(-20, 20), y: GROUND - 4, vx: rand(-120, 120), vy: rand(-60, -10), t: 0, life: rand(0.3, 0.6), r: rand(6, 14) });
    }
  }
  function addScore(base) {
    G.score += Math.round(base * G.mult);
  }
  function bumpStreak() {
    G.streak++;
    const m = Math.min(5, 1 + Math.floor(G.streak / 6));
    if (m > G.mult) floatText(W - 140, 120, `x${m}!`, '#ffcc33', 34);
    G.mult = m;
  }

  // ------------------------------------------------------------------ waves
  function startWave(i) {
    G.waveIdx = i;
    const w = C.waves[i];
    G.queue = w.enemies.slice();
    G.banner = { title: w.boss ? 'БОСС' : `ВОЛНА ${i + 1}`, sub: w.name, t: 0 };
    G.spawnTimer = 1.2;
    G.side = 1;
    SFX.wave();
  }
  function updateWave(dt) {
    const alive = G.enemies.filter((e) => !isGone(e));
    G.spawnTimer -= dt;
    if (G.queue.length && alive.length < C.maxAliveEnemies && G.spawnTimer <= 0) {
      const type = G.queue.shift();
      G.side = -G.side;
      const e = makeEnemy(type, G.side);
      G.enemies.push(e);
      if (e.boss) floatText(W / 2, 260, e.name.toUpperCase(), '#c58bff', 54, 2);
      G.spawnTimer = 0.9;
    }
    if (!G.queue.length && !alive.length && !G.waveDone) {
      G.waveDone = true;
      setTimeout(() => {
        if (G.scene !== 'play') return;
        if (G.waveIdx >= C.waves.length - 1) showWin();
        else showShrine();
      }, 1400);
    }
  }

  // ------------------------------------------------------------------ player
  function nearestEnemy(maxDist = Infinity, filter) {
    const p = G.player;
    let best = null, bd = maxDist;
    for (const e of G.enemies) {
      if (isGone(e) || e.state === 'spawn') continue;
      if (filter && !filter(e)) continue;
      const d = Math.abs(e.x - p.x);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function setP(p, s) { p.state = s; p.t = 0; }

  function startAttack(p, type, dir) {
    const near = nearestEnemy(400);
    if (dir) p.facing = dir; else if (near) p.facing = Math.sign(near.x - p.x) || p.facing;
    let a = { ...ATK[type] };
    if (type === 'light') {
      p.combo = (p.combo % 3) + 1;
      p.comboTimer = 0.7;
      if (p.combo === 3) a = { ...a, dmg: a.dmg * 1.7, sdmg: a.sdmg * 1.6, kb: 220, recovery: 0.24, startup: 0.1 };
    } else {
      p.combo = 0;
    }
    p.atk = a; p.atkHit = false; p.buffer = null;
    setP(p, 'attack');
    SFX.whoosh();
  }

  function tryFinisher(p) {
    const e = nearestEnemy(130, (e) => e.state === 'stagger');
    if (!e) return false;
    p.facing = Math.sign(e.x - p.x) || p.facing;
    p.target = e;
    setE(e, 'finished');
    p.atkHit = false;
    p.invuln = 1;
    setP(p, 'finisher');
    G.slowmo = 0.55;
    return true;
  }

  function startDodge(p, dir) {
    p.dodgeDir = dir || -p.facing;
    p.invuln = 0.32;
    setP(p, 'dodge');
    dust(p.x, 6);
    SFX.whoosh();
  }

  function updatePlayer(p, dt) {
    p.t += dt;
    p.invuln = Math.max(0, p.invuln - dt);
    p.flash = Math.max(0, p.flash - dt);
    p.lastHurt += dt;
    if (keys.size || pressed.size) G.idleT = 0; else G.idleT += dt;
    G.doodleCool -= dt;
    if (G.suit && was(...K.light, ...K.heavy)) {
      for (const k of [...K.light, ...K.heavy]) pressed.delete(k);
      denyAttack(p);
    }
    p.comboTimer -= dt;
    if (p.comboTimer <= 0 && p.state !== 'attack') p.combo = 0;
    if (p.lastHurt > 1.3 && p.state !== 'block' && p.state !== 'stagger') p.st = Math.max(0, p.st - 25 * dt);

    const dir = (isDown(...K.right) ? 1 : 0) - (isDown(...K.left) ? 1 : 0);

    switch (p.state) {
      case 'idle':
      case 'walk': {
        if (p.state === 'idle' && G.idleT > C.sleepAfter) { goSleep(p); break; }
        if (was(...K.dodge)) { startDodge(p, dir); break; }
        if (was(...K.light)) { if (!tryFinisher(p)) startAttack(p, 'light', dir); break; }
        if (was(...K.heavy)) { if (!tryFinisher(p)) startAttack(p, 'heavy', dir); break; }
        if (isDown(...K.block)) {
          setP(p, 'block'); p.blockT = 0;
          const n = nearestEnemy(500); if (n) p.facing = Math.sign(n.x - p.x) || p.facing;
          break;
        }
        p.vx = dir * PLAYER_SPEED * G.speedMul;
        if (dir) { p.facing = dir; p.walk += dt * 10; p.state = 'walk'; }
        else {
          p.state = 'idle';
          const n = nearestEnemy(600); if (n) p.facing = Math.sign(n.x - p.x) || p.facing;
        }
        break;
      }
      case 'attack': {
        const a = p.atk;
        if (!p.atkHit && p.t >= a.startup) { p.atkHit = true; resolvePlayerAttack(p, a); }
        p.vx = p.t < a.startup + a.active ? p.facing * a.lunge * (1 - p.t / (a.startup + a.active)) : 0;
        if (was(...K.light)) p.buffer = 'light';
        if (was(...K.heavy)) p.buffer = 'heavy';
        const recStart = a.startup + a.active;
        if (p.t > recStart && was(...K.dodge)) { startDodge(p, dir); break; }
        const cancelAt = recStart + a.recovery * (a.type === 'light' ? 0.45 : 1);
        if (p.buffer && p.t >= cancelAt) {
          const b = p.buffer;
          if (!tryFinisher(p)) startAttack(p, b, dir);
          break;
        }
        if (p.t >= recStart + a.recovery) setP(p, 'idle');
        break;
      }
      case 'block': {
        p.blockT += dt; p.vx = 0;
        if (was(...K.dodge)) { startDodge(p, dir); break; }
        if (!isDown(...K.block)) setP(p, 'idle');
        break;
      }
      case 'dodge': {
        p.vx = p.dodgeDir * 640 * G.speedMul * Math.max(0, 1 - p.t / 0.32);
        if (p.t > 0.32) setP(p, 'idle');
        break;
      }
      case 'hurt': {
        p.vx *= Math.pow(0.01, dt);
        if (p.t > 0.3) setP(p, 'idle');
        break;
      }
      case 'stagger': {
        p.vx = 0;
        if (p.t > 1.1) { setP(p, 'idle'); p.st = p.maxSt * 0.4; }
        break;
      }
      case 'finisher': {
        p.vx = 0;
        const e = p.target;
        if (e && !p.atkHit && p.t > 0.28) {
          p.atkHit = true;
          G.finishers++;
          if (G.finishers % C.fatalityEvery === 0) { startFatality(e); break; }
          killEnemy(e, true);
          p.hp = Math.min(maxHp(), p.hp + 12);
          floatText(e.x, GROUND - 260 * e.scale, 'ДАВГО-ДОБИВАНИЕ!', '#ffcc33', 40, 1.3);
          SFX.finisher();
          G.shake = 18;
          G.hitstop = 0.12;
          sparks(e.x, GROUND - 120, 30, '#ffd36b');
          if (e.kind !== 'boss') leaves(e.x, GROUND - 130, 18, leafColor(e));
          addScore(150); bumpStreak();
        }
        if (p.t > 0.6) {
          if (e && e.state === 'finished') killEnemy(e, true);
          setP(p, 'idle'); p.atkHit = false; p.target = null;
        }
        break;
      }
      case 'sleep': {
        p.vx = 0;
        if (Math.floor(p.t / 1.8) !== Math.floor((p.t - dt) / 1.8)) SFX.snore();
        if (pressed.size) {
          const fresh = G.doodles.length - p.doodlesAtSleep;
          setP(p, 'wake');
          p.invuln = 0.6;
          G.doodler = null;
          floatText(p.x, GROUND - 250, 'А?! Я НЕ СПАЛ!', '#ffffff', 30, 1.2);
          if (fresh > 0) floatText(p.x, GROUND - 290, 'на морде что-то есть?..', '#cfcfcf', 20, 1.8);
          pressed.clear();
        }
        break;
      }
      case 'wake': {
        p.vx = 0;
        if (p.t > 0.45) setP(p, 'idle');
        break;
      }
      case 'dead': {
        p.vx *= Math.pow(0.05, dt);
        if (p.t > 1.6 && G.scene === 'play') showDeath();
        break;
      }
    }
    p.x = clamp(p.x + p.vx * dt, ARENA_L, ARENA_R);
  }

  function resolvePlayerAttack(p, a) {
    let any = false;
    for (const e of G.enemies) {
      if (isGone(e) || e.state === 'spawn') continue;
      const dx = (e.x - p.x) * p.facing;
      if (dx > -25 && dx < a.range + 20 * e.scale) { hitEnemy(e, a, p); any = true; }
    }
    if (any) G.hitstop = a.type === 'heavy' ? 0.09 : 0.045;
  }

  function hitEnemy(e, a, p) {
    const fx = e.x - p.facing * 25 * e.scale, fy = GROUND - 130 * e.scale;
    e.lastHurt = 0;
    const facingPlayer = Math.sign(p.x - e.x) === e.facing;
    if (e.state === 'stagger') {
      // free damage while dizzy
      e.hp -= a.dmg * dmgMul() * 1.3;
      e.flash = 0.12; SFX.hit(); sparks(fx, fy, 10, '#fff2b0', p.facing);
      addScore(20); bumpStreak();
      if (e.hp <= 0) killEnemy(e, false);
      return;
    }
    if (e.state === 'guard' && facingPlayer) {
      if (a.type === 'light') {
        e.st += a.sdmg * 0.75;
        if (e.st < e.maxSt && Math.random() < 0.4) counterAttack(e);
        SFX.block(); sparks(fx, fy, 6, '#9fd6ff', p.facing);
        floatText(e.x, fy - 70, 'БЛОК', '#9fd6ff', 22, 0.6);
      } else {
        e.st += a.sdmg * 1.4;
        e.vx = p.facing * a.kb;
        setE(e, 'hurt');
        SFX.heavy(); sparks(fx, fy, 14, '#ffd36b', p.facing);
        floatText(e.x, fy - 70, 'ЗАЩИТА ПРОБИТА', '#ffd36b', 26, 0.8);
        G.shake = 8;
      }
    } else {
      e.hp -= a.dmg * dmgMul();
      e.st += a.sdmg;
      e.flash = 0.12;
      e.hitCount++;
      // committed attacks can't be interrupted by jabs; boss can't be interrupted at all
      const attacking = e.state === 'windup' || e.state === 'active';
      const armored = attacking && (a.type === 'light' || e.boss);
      if (!armored) {
        e.vx = p.facing * a.kb;
        if (e.hitCount >= e.def.poise && e.st < e.maxSt) { e.hitCount = 0; counterAttack(e); }
        else setE(e, 'hurt');
      }
      if (a.type === 'heavy') { SFX.heavy(); G.shake = 10; } else SFX.hit();
      sparks(fx, fy, a.type === 'heavy' ? 16 : 8, '#fff2b0', p.facing);
      if (e.kind !== 'boss' && Math.random() < 0.6) leaves(fx, fy, 3, leafColor(e));
      addScore(a.type === 'heavy' ? 25 : 10); bumpStreak();
    }
    if (e.hp <= 0) { killEnemy(e, false); return; }
    if (e.st >= e.maxSt) {
      e.st = e.maxSt;
      setE(e, 'stagger');
      floatText(e.x, GROUND - 230 * e.scale, 'ОГЛУШЁН! жми удар', '#ffcc33', 26, 1.2);
    }
  }

  function damagePlayer(dmg, sdmg, fromX, kb = 200) {
    const p = G.player;
    p.hp -= dmg;
    p.st = Math.min(p.maxSt, p.st + sdmg * 0.4 * G.stResist);
    p.lastHurt = 0;
    p.flash = 0.18;
    p.combo = 0;
    p.vx = Math.sign(p.x - fromX) * kb;
    G.mult = 1; G.streak = 0;
    G.shake = 12;
    SFX.hurt();
    sparks(p.x, GROUND - 130, 12, '#ff6b5b');
    floatText(p.x, GROUND - 230, `-${Math.round(dmg)}`, '#ff6b5b', 30);
    if (p.hp <= 0) {
      p.hp = 0;
      setP(p, 'dead');
      SFX.death();
      G.deaths++;
      G.pendingAge = G.age + G.deaths;
      G.slowmo = 1.0;
      for (const e of G.enemies) releaseToken(e);
      if (G.suit) { endLawsuit(); floatText(p.x, GROUND - 290, 'иск аннулирован: ответчик всё', '#ffe7a0', 20, 1.6); }
    } else {
      setP(p, 'hurt');
    }
  }

  // ------------------------------------------------------------------ enemies
  function releaseToken(e) {
    if (e.hasToken) { e.hasToken = false; G.tokens++; }
  }
  function setE(e, s) {
    if (!['windup', 'active', 'recover'].includes(s)) releaseToken(e);
    e.state = s; e.t = 0;
  }

  function killEnemy(e, finisher) {
    releaseToken(e);
    enemyGone(e);
    e.hp = 0;
    e.state = 'dead'; e.t = 0;
    e.vx = (Math.sign(e.x - G.player.x) || 1) * (finisher ? 500 : 250);
    addScore(e.boss ? 1000 : 60);
    if (!finisher) { SFX.heavy(); leaves(e.x, GROUND - 120, 10, leafColor(e)); }
  }

  // enemy breaks out of a beating with an attack, ignoring the token queue
  function counterAttack(e) {
    e.facing = Math.sign(G.player.x - e.x) || e.facing;
    startEnemyAttack(e, 0.6);
    floatText(e.x, GROUND - 240 * e.scale, 'КОНТРАТАКА', '#ff9a5b', 20, 0.6);
  }

  function startEnemyAttack(e, speed = 1) {
    const T = e.def;
    const fast = (e.phase2 ? 0.75 : 1) * speed;
    const unblock = Math.random() < T.unblockChance;
    e.atk = unblock
      ? { unblockable: true, startup: 0.62 * fast, active: 0.14, recovery: 0.55, dmg: T.dmg * 1.6, sdmg: 0, range: 120 * e.scale, lunge: 520 }
      : { unblockable: false, startup: 0.42 * fast, active: 0.1, recovery: 0.38, dmg: T.dmg, sdmg: 24, range: 95 * e.scale, lunge: 160 };
    e.atkDone = false;
    setE(e, 'windup');
  }

  function updateEnemy(e, dt) {
    const p = G.player;
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.cool -= dt;
    e.lastHurt += dt;
    const dx = p.x - e.x;
    const dist = Math.abs(dx);
    const playerAlive = p.state !== 'dead';

    if (e.lastHurt > 2 && e.state !== 'stagger' && e.state !== 'dead')
      e.st = Math.max(0, e.st - (5 + 12 * (e.hp / e.maxHp)) * dt);

    if (e.boss && !e.phase2 && e.hp < e.maxHp / 2) {
      e.phase2 = true;
      floatText(e.x, GROUND - 300, 'МАСТЕР В ЯРОСТИ', '#c58bff', 34, 1.5);
    }

    switch (e.state) {
      case 'spawn': {
        e.facing = e.x < W / 2 ? 1 : -1; // walk into the arena, not towards the player

        e.vx = e.facing * e.def.speed;
        e.walk += dt * 9;
        if (e.x > ARENA_L + 30 && e.x < ARENA_R - 30) setE(e, 'approach');
        e.x += e.vx * dt;
        return;
      }
      case 'approach': {
        if (p.state === 'sleep' && e.def.ai !== 'tax') { sleepBehaviour(e, dt); break; }
        if (e.def.ai) { e.cower = false; AI[e.def.ai](e, dt, dx, dist, playerAlive); break; }
        e.facing = Math.sign(dx) || e.facing;
        const want = !playerAlive ? 300 : e.hasToken ? 70 * e.scale : e.waitDist;
        let mv = 0;
        if (dist > want + 15) mv = 1; else if (dist < want - 15) mv = -1;
        let sep = 0;
        for (const o of G.enemies) {
          if (o === e || isGone(o)) continue;
          const d = e.x - o.x;
          if (Math.abs(d) < 80) sep += (Math.sign(d) || 1) * (80 - Math.abs(d)) * 4;
        }
        e.vx = mv * Math.sign(dx) * e.def.speed * (e.phase2 ? 1.25 : 1) * (mv < 0 ? 0.6 : 1) + sep;
        if (Math.abs(e.vx) > 10) e.walk += dt * 9;
        if (playerAlive && !e.hasToken && e.cool <= 0 && G.tokens > 0) { e.hasToken = true; G.tokens--; }
        if (e.hasToken && playerAlive && dist <= 100 * e.scale + 10) startEnemyAttack(e);
        break;
      }
      case 'windup': {
        e.vx = 0;
        if (!e.atk.unblockable) e.facing = Math.sign(dx) || e.facing;
        if (e.t >= e.atk.startup) setE(e, 'active');
        break;
      }
      case 'active': {
        e.vx = e.facing * e.atk.lunge * Math.max(0, 1 - e.t / (e.atk.active + 0.05));
        if (!e.atkDone) { e.atkDone = true; resolveEnemyAttack(e); }
        if (e.t >= e.atk.active) setE(e, 'recover');
        break;
      }
      case 'recover': {
        e.vx *= Math.pow(0.001, dt);
        if (e.t >= e.atk.recovery * (e.phase2 ? 0.7 : 1)) {
          if (e.comboLeft > 0) { e.comboLeft--; startEnemyAttack(e); }
          else {
            releaseToken(e);
            e.cool = rand(e.def.coolMin, e.def.coolMax) * (e.phase2 ? 0.6 : 1);
            e.comboLeft = e.def.combo;
            setE(e, 'approach');
          }
        }
        break;
      }
      case 'hurt': {
        e.vx *= Math.pow(0.004, dt);
        if (e.t > 0.32) {
          if (e.hitCount >= 2 && Math.random() < e.def.guardChance) {
            e.hitCount = 0; e.guardDur = rand(0.7, 1.4);
            setE(e, 'guard');
          } else {
            if (!e.def.ai) e.cool = Math.min(e.cool, 0.4);
            setE(e, 'approach');
          }
        }
        break;
      }
      case 'guard': {
        e.facing = Math.sign(dx) || e.facing;
        e.vx = -Math.sign(dx) * 40;
        if (e.t > e.guardDur) { e.cool = 0.1; setE(e, 'approach'); }
        break;
      }
      case 'stagger': {
        e.vx *= Math.pow(0.01, dt);
        if (e.t > 2.6) { e.st = e.maxSt * 0.55; e.hitCount = 0; setE(e, 'approach'); }
        break;
      }
      case 'finished': {
        e.vx = 0;
        break;
      }
      case 'deliver': {
        e.vx = 0;
        const tg = e.healTarget;
        if (!tg || isGone(tg)) { e.cool = 1; setE(e, 'approach'); break; }
        e.facing = Math.sign(tg.x - e.x) || e.facing;
        if (e.t > 0.8) {
          const heal = Math.min(e.def.heal, tg.maxHp - tg.hp);
          tg.hp += heal; tg.st = Math.max(0, tg.st - 20);
          leaves(tg.x, GROUND - 140 * tg.scale, 10);
          floatText(tg.x, GROUND - 240 * tg.scale, `+${Math.round(heal)} 🌿 доставка!`, '#7dff9a', 22, 1.1);
          SFX.bless();
          e.cool = rand(e.def.coolMin, e.def.coolMax);
          e.healTarget = null;
          setE(e, 'approach');
        }
        break;
      }
      case 'doodle': {
        e.vx = 0;
        if (p.state !== 'sleep') { G.doodler = null; setE(e, 'approach'); break; }
        if (Math.floor(e.t / 0.3) !== Math.floor((e.t - dt) / 0.3)) SFX.marker();
        if (e.t > 1.3) {
          addDoodle(e);
          G.doodler = null; G.doodleCool = 1.5; e.cool = 1;
          setE(e, 'approach');
        }
        break;
      }
      case 'serve': {
        e.vx = 0;
        e.facing = Math.sign(dx) || e.facing;
        if (e.t > 1.1) {
          if (playerAlive && !G.suit) { startLawsuit(e); e.served = true; }
          e.cool = rand(e.def.coolMin, e.def.coolMax);
          setE(e, 'approach');
        }
        break;
      }
      case 'dead': {
        e.vx *= Math.pow(0.02, dt);
        if (e.t > 1.4) e.alpha = Math.max(0, 1 - (e.t - 1.4) / 0.8);
        break;
      }
    }
    e.x = clamp(e.x + e.vx * dt, ARENA_L - 20, ARENA_R + 20);
  }

  function resolveEnemyAttack(e) {
    const p = G.player;
    if (p.state === 'dead' || p.state === 'finisher' || p.state === 'sleep') return;
    const dx = (p.x - e.x) * e.facing;
    if (dx < -15 || dx > e.atk.range + 30) return;
    if (p.invuln > 0) {
      floatText(p.x, GROUND - 240, 'УКЛОН', '#9fffb0', 26, 0.6);
      addScore(15);
      return;
    }
    if (p.state === 'block' && !e.atk.unblockable) {
      if (p.blockT < G.parryWin) {
        // parry
        e.st += 40;
        e.lastHurt = 0;
        e.vx = -e.facing * 180;
        SFX.parry();
        sparks(lerp(p.x, e.x, 0.5), GROUND - 140, 18, '#ffffff');
        floatText(p.x, GROUND - 250, 'ПАРИРОВАНИЕ!', '#ffffff', 34, 0.9);
        G.hitstop = 0.1; G.shake = 6;
        addScore(40); bumpStreak();
        if (e.st >= e.maxSt) {
          e.st = e.maxSt; setE(e, 'stagger');
          floatText(e.x, GROUND - 230 * e.scale, 'ОГЛУШЁН! жми удар', '#ffcc33', 26, 1.2);
        } else {
          e.comboLeft = 0;
          setE(e, 'hurt');
        }
      } else {
        p.st += e.atk.sdmg * G.stResist;
        p.lastHurt = 0;
        p.vx = e.facing * 120;
        SFX.block();
        sparks(lerp(p.x, e.x, 0.4), GROUND - 140, 6, '#9fd6ff');
        if (p.st >= p.maxSt) {
          p.st = p.maxSt;
          setP(p, 'stagger');
          floatText(p.x, GROUND - 250, 'ЗАЩИТА СЛОМАНА', '#ff9a5b', 28, 1);
        }
      }
      return;
    }
    const bonus = p.state === 'stagger' ? 1.4 : 1;
    const cam = nearBlogger(e);
    damagePlayer(e.atk.dmg * bonus * (cam ? 1.4 : 1), e.atk.sdmg || 20, e.x, e.atk.unblockable ? 380 : 220);
    if (cam) {
      const add = Math.round(rand(200, 700));
      cam.likes += add;
      floatText(cam.x, GROUND - 270 * cam.scale, `+${add} ❤`, '#ff6b8a', 22, 1);
    }
  }

  // ================================================================== КОАЛЫ ПОДДЕРЖКИ
  const AI = {
    lawyer: (...a) => lawyerMove(...a),
    guru: guruMove,
    blogger: bloggerMove,
    courier: courierMove,
    tax: taxMove,
  };
  function say(e, lines, rate, dt, color = '#ffe7a0') {
    if (lines && Math.random() < dt * rate) floatText(e.x, GROUND - 230 * e.scale, pick(lines), color, 19, 1.1);
  }
  function keepDistance(e, dt, dx, dist, want, speedMul = 0.8) {
    e.facing = Math.sign(dx) || e.facing;
    const mv = dist > want + 40 ? 1 : dist < want - 40 ? -1 : 0;
    e.vx = mv * Math.sign(dx) * e.def.speed * speedMul;
    if (Math.abs(e.vx) > 10) e.walk += dt * 9;
  }
  // run from the bear; cornered → hands up and beg
  function fleeFrom(e, dt, dx, dist, cowerLines, runLines) {
    const away = -Math.sign(dx) || 1;
    const atWall = away < 0 ? e.x <= ARENA_L - 15 : e.x >= ARENA_R + 15;
    e.cower = atWall && dist < 230;
    if (e.cower) {
      e.vx = 0;
      e.facing = Math.sign(dx) || e.facing;
      say(e, cowerLines, 0.7, dt);
      return;
    }
    if (dist < 650) {
      e.facing = away;
      e.vx = away * e.def.speed * 1.35;
      e.walk += dt * 13;
      say(e, runLines, 0.3, dt);
    } else {
      e.vx = 0;
      e.facing = Math.sign(dx) || e.facing;
    }
  }
  const alive = (e) => !isGone(e) && e.state !== 'spawn';

  // --- инфоцыган: держит дистанцию, баннер вокруг медведя
  function guruMove(e, dt, dx, dist) {
    releaseToken(e);
    keepDistance(e, dt, dx, dist, 300);
    say(e, e.def.lines, 0.22, dt, '#ffd36b');
  }
  const guruAlive = () => G.enemies.some((e) => e.def.ai === 'guru' && alive(e));
  function drawAd() {
    const p = G.player;
    const a = G.time * 1.1;
    const x = clamp(p.x + Math.cos(a) * 170, 170, W - 170);
    const y = GROUND - 190 + Math.sin(a * 1.7) * 60;
    const w = 320, h = 118;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(G.time * 2.3) * 0.06);
    ctx.globalAlpha = 0.94;
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, '#ffde2e'); g.addColorStop(1, '#ff5a2e');
    ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = Math.sin(G.time * 12) > 0 ? '#fff' : '#d11a1a'; ctx.lineWidth = 5;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.fillStyle = '#1a0606';
    ctx.font = "15px 'Russo One', Impact, sans-serif";
    ctx.fillText('🔥 АВТОРСКИЙ КУРС 🔥', 0, -h / 2 + 24);
    ctx.font = "21px 'Russo One', Impact, sans-serif";
    ctx.fillText('«ПОБЕДИ МЕДВЕДЯ', 0, -4);
    ctx.fillText('ЗА 7 ДНЕЙ»', 0, 20);
    ctx.fillStyle = '#fff'; ctx.fillRect(-82, h / 2 - 28, 164, 20);
    ctx.fillStyle = '#d11a1a'; ctx.font = "14px 'Russo One', Impact, sans-serif";
    ctx.fillText('−90% ТОЛЬКО СЕГОДНЯ', 0, h / 2 - 13);
    ctx.fillStyle = '#1a0606'; ctx.font = '14px sans-serif'; ctx.fillText('✕', w / 2 - 12, -h / 2 + 16);
    ctx.restore();
  }
  function updatePickups() {
    const p = G.player;
    for (const pk of G.pickups) {
      if (!pk.taken && p.state !== 'dead' && Math.abs(pk.x - p.x) < 45) {
        pk.taken = true;
        SFX.ding();
        floatText(p.x, GROUND - 260, '🎓 Курс пройден!', '#ffd36b', 28, 1.4);
        floatText(p.x, GROUND - 225, 'ничего не изменилось', '#dddddd', 20, 1.8);
      }
    }
    G.pickups = G.pickups.filter((pk) => !pk.taken);
  }
  function drawPickups() {
    for (const pk of G.pickups) {
      const bob = Math.sin(G.time * 4 + pk.x) * 4;
      ctx.save();
      ctx.translate(pk.x, GROUND - 22 + bob);
      ctx.rotate(-0.12);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 50);
      g.addColorStop(0, 'rgba(255,220,80,.5)'); g.addColorStop(1, 'rgba(255,220,80,0)');
      ctx.fillStyle = g; ctx.fillRect(-50, -50, 100, 100);
      ctx.fillStyle = '#6b2fa6'; ctx.fillRect(-24, -16, 48, 32);
      ctx.fillStyle = '#ffd36b'; ctx.fillRect(-24, -16, 6, 32);
      ctx.fillStyle = '#fff'; ctx.font = "12px 'Russo One', sans-serif"; ctx.textAlign = 'center';
      ctx.fillText('КУРС', 3, 5);
      ctx.restore();
    }
  }

  // --- блогер: держится рядом с дракой, бафает коал рядом
  function bloggerMove(e, dt, dx, dist) {
    releaseToken(e);
    keepDistance(e, dt, dx, dist, 250);
    e.likes += dt * rand(5, 30);
    say(e, e.def.lines, 0.25, dt, '#ff9ab0');
  }
  function nearBlogger(e) {
    if (e.def.ai) return null;
    return G.enemies.find((b) => b !== e && b.def.ai === 'blogger' && alive(b) && Math.abs(b.x - e.x) < 320) || null;
  }
  const fmtLikes = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(Math.round(n)));

  // --- доставщик: лечит самую побитую коалу, от медведя удирает
  function courierMove(e, dt, dx, dist) {
    releaseToken(e);
    if (dist < 170) {
      fleeFrom(e, dt, dx, dist, ['я просто курьер!', 'посылка не моя!'], e.def.lines);
      return;
    }
    if (e.cool <= 0) {
      let target = null, worst = 0.85;
      for (const o of G.enemies) {
        if (o === e || o.def.ai === 'courier' || !alive(o)) continue;
        const f = o.hp / o.maxHp;
        if (f < worst) { worst = f; target = o; }
      }
      if (target) {
        const d = target.x - e.x;
        if (Math.abs(d) < 60) { e.healTarget = target; setE(e, 'deliver'); return; }
        e.facing = Math.sign(d) || e.facing;
        e.vx = Math.sign(d) * e.def.speed;
        e.walk += dt * 12;
        return;
      }
    }
    keepDistance(e, dt, dx, dist, 320);
    say(e, e.def.lines, 0.12, dt, '#7dff9a');
  }

  // --- налоговая: подкрадывается и снимает 20% опыта, потом убегает
  function taxMove(e, dt, dx, dist, playerAlive) {
    releaseToken(e);
    const p = G.player;
    if (e.fleeT > 0) {
      e.fleeT -= dt;
      fleeFrom(e, dt, dx, dist, e.def.cowerLines, e.def.fleeLines);
      return;
    }
    if (!playerAlive || G.score < 10) { keepDistance(e, dt, dx, dist, 300); return; }
    e.facing = Math.sign(dx) || e.facing;
    e.vx = Math.sign(dx) * e.def.speed * 0.85;
    e.walk += dt * 10;
    say(e, e.def.lines, 0.2, dt);
    const dodging = p.invuln > 0 || p.state === 'dodge';
    if (dist < 75 && !dodging) {
      const amount = Math.max(10, Math.round(G.score * e.def.taxRate));
      G.score -= amount;
      e.taxed += amount;
      e.fleeT = rand(e.def.coolMin, e.def.coolMax);
      SFX.stamp();
      G.shake = 5;
      floatText(p.x, GROUND - 270, `НДС ${Math.round(e.def.taxRate * 100)}%!`, '#ffe7a0', 32, 1.2);
      floatText(p.x, GROUND - 235, `−${amount} опыта`, '#ff6b5b', 24, 1.2);
    }
  }

  // called whenever an enemy leaves play (kill, finisher, fatality)
  function enemyGone(e) {
    if (G.suit && G.suit.from === e) endLawsuit('closed');
    switch (e.def.ai) {
      case 'guru':
        G.pickups.push({ kind: 'course', x: clamp(e.x, ARENA_L, ARENA_R) });
        floatText(e.x, GROUND - 250, 'курс выпал!', '#ffd36b', 22, 1.2);
        break;
      case 'blogger':
        floatText(e.x, GROUND - 250, `СТРИМ ОКОНЧЕН · ❤ ${fmtLikes(e.likes)}`, '#ff9ab0', 22, 1.5);
        break;
      case 'courier':
        floatText(e.x, GROUND - 250, 'заказ отменён', '#7dff9a', 22, 1.2);
        break;
      case 'tax':
        if (e.taxed > 0) {
          const back = Math.round(e.taxed * e.def.refund);
          G.score += back;
          floatText(e.x, GROUND - 260, `ВОЗВРАТ С ПРОЦЕНТАМИ +${back}`, '#9fffb0', 26, 1.6);
          SFX.bless();
        }
        break;
    }
  }

  // ================================================================== СПЯЧКА
  const DOODLES = {
    mustache: 'усы', unibrow: 'монобровь', glasses: 'очки',
    heart: 'сердечко на щеке', beard: 'бородка', chest: '«КОАЛЫ ТОП» на ги',
  };
  function goSleep(p) {
    setP(p, 'sleep');
    p.facing = p.x < W / 2 ? -1 : 1; // head ends up towards the arena centre
    p.doodlesAtSleep = G.doodles.length;
    for (const e of G.enemies) releaseToken(e);
    floatText(p.x, GROUND - 250, 'Zzz… пять минуточек', '#cfe3ff', 26, 1.6);
  }
  const sleepingHeadX = (p) => clamp(p.x - p.facing * 195, ARENA_L, ARENA_R);
  function sleepBehaviour(e, dt) {
    const p = G.player;
    releaseToken(e);
    const headX = sleepingHeadX(p);
    if (G.doodler && (isGone(G.doodler) || !['approach', 'doodle'].includes(G.doodler.state))) G.doodler = null;
    if (!G.doodler && G.doodleCool <= 0 && !e.def.ai) G.doodler = e;
    const side = Math.sign(e.x - headX) || 1;
    const tx = clamp(G.doodler === e ? headX + side * 50 : headX + side * e.waitDist * 0.7, ARENA_L - 20, ARENA_R + 20);
    e.vx = clamp((tx - e.x) * 5, -e.def.speed, e.def.speed);
    if (Math.abs(e.vx) > 10) e.walk += dt * 9;
    e.facing = Math.sign(headX - e.x) || e.facing;
    if (G.doodler === e && Math.abs(tx - e.x) < 12) setE(e, 'doodle');
    else if (Math.random() < dt * 0.25)
      floatText(e.x, GROUND - 230 * e.scale, pick(['хи-хи', 'тссс', 'хе-хе', '🤭']), '#dddddd', 20, 0.9);
  }
  function addDoodle(e) {
    const next = Object.keys(DOODLES).find((d) => !G.doodles.includes(d));
    SFX.giggle();
    if (!next) { floatText(e.x, GROUND - 230 * e.scale, 'места на морде больше нет', '#dddddd', 20, 1.2); return; }
    G.doodles.push(next);
    floatText(e.x, GROUND - 230 * e.scale, `+ ${DOODLES[next]}`, '#ffffff', 24, 1.3);
  }
  function drawDoodles(hx, hy) {
    const has = (d) => G.doodles.includes(d);
    ctx.save();
    ctx.strokeStyle = '#111'; ctx.fillStyle = '#111'; ctx.lineCap = 'round'; ctx.lineWidth = 3;
    const path = (fn) => { ctx.beginPath(); fn(); ctx.stroke(); };
    if (has('mustache')) path(() => {
      ctx.moveTo(hx + 30, hy + 12); ctx.quadraticCurveTo(hx + 18, hy + 24, hx + 8, hy + 8);
      ctx.moveTo(hx + 30, hy + 12); ctx.quadraticCurveTo(hx + 44, hy + 26, hx + 52, hy + 6);
    });
    if (has('unibrow')) { ctx.lineWidth = 5; path(() => { ctx.moveTo(hx + 2, hy - 14); ctx.lineTo(hx + 30, hy - 12); }); ctx.lineWidth = 3; }
    if (has('glasses')) {
      path(() => ctx.arc(hx + 15, hy - 5, 8, 0, Math.PI * 2));
      path(() => { ctx.moveTo(hx + 7, hy - 6); ctx.lineTo(hx - 14, hy - 9); });
    }
    if (has('heart')) { ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('♥', hx - 4, hy + 13); }
    if (has('beard')) path(() => { for (let i = 0; i < 5; i++) { ctx.moveTo(hx + 12 + i * 6, hy + 22); ctx.lineTo(hx + 10 + i * 6, hy + 33); } });
    if (has('chest')) {
      ctx.save(); ctx.translate(-16, -104); ctx.rotate(-0.15);
      ctx.font = "bold 12px 'Russo One', sans-serif"; ctx.textAlign = 'center';
      ctx.fillText('КОАЛЫ', 0, 0); ctx.fillText('ТОП', 0, 13);
      ctx.restore();
    }
    ctx.restore();
  }

  // ================================================================== КОАЛА-ЮРИСТ
  const suitEl = document.getElementById('lawsuit');
  const SUIT_KEYS = ['Q', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'F', 'G', 'H', 'V', 'B', 'N', 'M'];
  function lawyerMove(e, dt, dx, dist, playerAlive) {
    releaseToken(e);
    if (e.served) { lawyerFlee(e, dt, dx, dist); return; }
    e.facing = Math.sign(dx) || e.facing;
    const want = 340;
    const mv = dist > want + 40 ? 1 : dist < want - 40 ? -1 : 0;
    e.vx = mv * Math.sign(dx) * e.def.speed * (mv < 0 ? 1.15 : 0.7);
    if (Math.abs(e.vx) > 10) e.walk += dt * 9;
    if (playerAlive && e.cool <= 0 && !G.suit && dist < 800) setE(e, 'serve');
  }
  // after serving his one summons the lawyer only runs; cornered, he begs
  function lawyerFlee(e, dt, dx, dist) {
    fleeFrom(e, dt, dx, dist,
      ['не бейте, у меня лицензия!', 'я подам в суд… а, уже', 'это беспредел!', 'позовите моего адвоката!'],
      ['ой-ой-ой', 'без комментариев!', 'встретимся в суде!', 'это не я!']);
  }
  function startLawsuit(from) {
    G.suit = {
      from, page: 0, key: null,
      pages: shuffle(C.lawsuit.pages).slice(0, C.lawsuit.count),
      caseNo: 1000 + ((Math.random() * 8999) | 0),
    };
    SFX.stamp();
    G.shake = 6;
    floatText(from.x, GROUND - 260, 'ВАМ ПОВЕСТКА!', '#ffe7a0', 26, 1);
    renderSuit();
  }
  function renderSuit() {
    const s = G.suit;
    if (!s) { suitEl.classList.add('hidden'); suitEl.innerHTML = ''; return; }
    s.key = pick(SUIT_KEYS);
    suitEl.innerHTML = `
      <div class="suit-paper" style="--rot:${rand(-4, 4).toFixed(1)}deg">
        <div class="suit-head"><span>ПОВЕСТКА В СУД</span><span>стр. ${s.page + 1}/${s.pages.length}</span></div>
        <div class="suit-case">Дело №${s.caseNo} · Коала-юрист против Давгоносика</div>
        <p>${s.pages[s.page]}</p>
        <div class="suit-foot">
          <span>⚖ Бить запрещено до подписания</span>
          <button class="suit-btn" style="margin-left:${rand(0, 50).toFixed(0)}px">${pick(C.lawsuit.buttons)} <kbd>${s.key}</kbd></button>
        </div>
      </div>`;
    suitEl.classList.remove('hidden');
    const btn = suitEl.querySelector('.suit-btn');
    if (btn) btn.addEventListener('click', advanceSuit);
  }
  function advanceSuit() {
    if (!G.suit || G.scene !== 'play') return;
    G.suit.page++;
    SFX.stamp();
    if (G.suit.page >= G.suit.pages.length) endLawsuit('signed');
    else renderSuit();
  }
  function endLawsuit(reason) {
    if (!G.suit) return;
    G.suit = null;
    renderSuit();
    const p = G.player;
    if (!p) return;
    if (reason === 'signed') { floatText(p.x, GROUND - 260, 'ИСК ПОДПИСАН — БЕЙ!', '#9fffb0', 30, 1.2); SFX.bless(); }
    if (reason === 'closed') { floatText(p.x, GROUND - 260, 'ДЕЛО ЗАКРЫТО!', '#ffe7a0', 32, 1.3); SFX.bless(); }
  }
  function denyAttack(p) {
    if (G.time - G.denyT < 0.5) return;
    G.denyT = G.time;
    SFX.buzz();
    floatText(p.x, GROUND - 250, pick(['НЕЛЬЗЯ, ИСК!', 'СНАЧАЛА ПОДПИШИ', 'ЮРИДИЧЕСКИ ЗАПРЕЩЕНО']), '#ffe7a0', 24, 0.8);
  }

  // ================================================================== ДАВГОТАЛИТИ
  const FATAL_DUR = 2.6;
  const FATAL_NAMES = {
    eat: 'СЪЕДЕНА КАК ЭВКАЛИПТ',
    space: 'ОТПРАВЛЕНА В СТРАТОСФЕРУ',
    plush: 'ПЛЮШЕВАЯ ИГРУШКА ДЛЯ IPO',
    mail: 'ПОСЫЛКОЙ В АВСТРАЛИЮ',
  };
  function startFatality(e) {
    const p = G.player;
    releaseToken(e);
    enemyGone(e);
    e.hp = 0; e.vx = 0;
    e.state = 'fatal'; e.t = 0;
    if (!G.fatalBag.length) G.fatalBag = shuffle(Object.keys(FATAL_NAMES));
    const type = G.fatalBag.pop();
    G.cine = { type, t: 0, e, x0: e.x, s0: e.scale, done: {}, box: 0, boxX: e.x, away: Math.sign(e.x - p.x) || 1 };
    G.fatalities++;
    G.slowmo = 0;
    setP(p, 'idle');
    p.target = null; p.atkHit = false; p.vx = 0; p.invuln = 3;
    SFX.fatal();
    G.shake = 14;
  }
  function updateCine(dt) {
    const c = G.cine, e = c.e, p = G.player;
    c.t += dt;
    const t = c.t;
    const once = (k, fn) => { if (!c.done[k]) { c.done[k] = true; fn(); } };
    switch (c.type) {
      case 'eat': {
        p.mouth = t > 0.3 && t < 1.3;
        const k = clamp((t - 0.4) / 0.8, 0, 1);
        const mouthX = p.x + p.facing * 48;
        e.x = lerp(c.x0, mouthX, ease(k));
        e.yOff = lerp(0, -150, ease(k));
        e.scale = c.s0 * (1 - k * 0.95);
        e.rotAll = k * 6;
        if (k >= 1) e.alpha = 0;
        if (t > 0.6) once('c1', SFX.crunch);
        if (t > 0.85) once('c2', SFX.crunch);
        if (t > 1.1) once('c3', SFX.crunch);
        if (t > 1.4) once('burp', () => {
          SFX.burp();
          leaves(mouthX, GROUND - 160, 14, leafColor(e));
          floatText(mouthX, GROUND - 230, '*ик*', '#cfe9c0', 32, 1.1);
        });
        break;
      }
      case 'space': {
        if (t > 0.35) {
          once('launch', () => { SFX.launch(); dust(e.x, 14); G.shake = 12; });
          const tt = t - 0.35;
          e.yOff = -(900 * tt + 700 * tt * tt);
          e.rotAll = tt * 14;
        }
        if (t > 1.5) once('star', () => { floatText(clamp(c.x0, 60, W - 60), 70, '✨', '#ffffff', 44, 1); SFX.ding(); });
        break;
      }
      case 'plush': {
        if (t > 0.35) {
          once('poof', () => { SFX.poof(); dust(e.x, 20); for (let i = 0; i < 12; i++) sparks(e.x, GROUND - 100, 1, '#ffb3d9'); });
          e.plush = true;
          e.scale = c.s0 * 0.4;
          const k = ease(clamp((t - 0.6) / 0.8, 0, 1));
          e.x = lerp(c.x0, W - 200, k);
          e.yOff = lerp(0, -(GROUND - 360), k) - Math.sin(k * Math.PI) * 140;
          e.rotAll = Math.sin(t * 10) * 0.2;
        }
        if (t > 1.4) once('ipo', () => { SFX.bless(); floatText(W - 170, 400, 'спасибо, медведик 💕', '#ffb3d9', 24, 1.3); });
        break;
      }
      case 'mail': {
        c.box = clamp((t - 0.3) / 0.35, 0, 1);
        if (c.box >= 1) e.alpha = 0;
        if (t > 0.7) once('tape', SFX.stamp);
        if (t > 0.95) {
          const tt = t - 0.95;
          c.boxX = c.x0 + c.away * tt * tt * 900;
          c.boxTilt = c.away * Math.min(0.15, tt * 0.3);
          once('ship', () => { SFX.whoosh(); floatText(c.x0, GROUND - 260, 'доставка 3–5 рабочих дней', '#ffe7a0', 22, 1.4); });
        }
        break;
      }
    }
    if (t > FATAL_DUR) endFatality();
  }
  function endFatality() {
    const c = G.cine, e = c.e, p = G.player;
    e.state = 'dead'; e.alpha = 0;
    p.mouth = false;
    p.hp = Math.min(maxHp(), p.hp + 25);
    p.invuln = 0.8;
    addScore(500); bumpStreak();
    G.cine = null;
  }
  function drawBox(c) {
    const s = c.s0, k = c.box;
    if (k <= 0) return;
    const w = 120 * s, h = 210 * s * k;
    ctx.save();
    ctx.translate(c.boxX, GROUND);
    ctx.rotate(c.boxTilt || 0);
    ctx.fillStyle = '#b5844a'; ctx.fillRect(-w / 2, -h, w, h);
    ctx.fillStyle = '#9a6d38'; ctx.fillRect(-w / 2, -h, w, 10 * s);
    ctx.fillStyle = '#d8c39a'; ctx.fillRect(-8 * s, -h, 16 * s, h);
    if (k >= 1) {
      ctx.fillStyle = '#fff'; ctx.fillRect(-w / 2 + 10, -h + 40 * s, w - 20, 44 * s);
      ctx.fillStyle = '#111'; ctx.font = `${13 * s}px 'Russo One', sans-serif`; ctx.textAlign = 'center';
      ctx.fillText('AUSTRALIA ✈', 0, -h + 58 * s);
      ctx.fillText('ул. Эвкалиптовая', 0, -h + 75 * s);
      ctx.save(); ctx.translate(0, -h * 0.35); ctx.rotate(-0.25);
      ctx.strokeStyle = '#c8281c'; ctx.lineWidth = 3; ctx.strokeRect(-46 * s, -16 * s, 92 * s, 30 * s);
      ctx.fillStyle = '#c8281c'; ctx.font = `${16 * s}px 'Russo One', sans-serif`; ctx.fillText('ХРУПКОЕ', 0, 6 * s);
      ctx.restore();
    }
    ctx.restore();
  }
  function drawCineOverlay(c) {
    const out = clamp((FATAL_DUR - c.t) / 0.3, 0, 1);
    const bh = 80 * clamp(c.t / 0.25, 0, 1) * out;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
    if (c.t > 0.15) {
      const a = clamp((c.t - 0.15) / 0.2, 0, 1) * out;
      const pop = 1 + Math.max(0, 0.35 - (c.t - 0.15)) * 1.5;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 150); ctx.scale(pop, pop);
      ctx.textAlign = 'center'; ctx.font = "78px 'Russo One', Impact, sans-serif";
      ctx.lineWidth = 8; ctx.strokeStyle = '#000'; ctx.strokeText('ДАВГОТАЛИТИ', 0, 0);
      ctx.fillStyle = '#e0261a'; ctx.fillText('ДАВГОТАЛИТИ', 0, 0);
      ctx.restore();
      ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
      ctx.font = "26px 'Russo One', Impact, sans-serif";
      ctx.fillText(FATAL_NAMES[c.type], W / 2, 196);
      ctx.globalAlpha = 1;
    }
    if (c.type === 'plush' && c.t > 1.3 && imgReady('ipo')) {
      const x = W - 100, y = 300, r = 60;
      ctx.save(); ctx.globalAlpha = clamp((c.t - 1.3) / 0.25, 0, 1) * out;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.closePath();
      ctx.lineWidth = 8; ctx.strokeStyle = '#ffb3d9'; ctx.stroke(); ctx.clip();
      const im = IMG.ipo, sw = im.naturalWidth * 0.55;
      ctx.drawImage(im, (im.naturalWidth - sw) / 2, 0, sw, sw, x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ drawing characters
  function getPose(f) {
    const pose = {
      lean: 0, bodyY: Math.sin(G.time * 3 + f.x * 0.01) * 2,
      front: [42, -122], back: [26, -112], legF: [16, 0], legB: [-16, 0], kick: null,
      rot: 0, blockUp: false,
    };
    const walkPhase = Math.sin(f.walk || 0);
    if (f.state === 'walk' || f.state === 'spawn' || (f.state === 'approach' && Math.abs(f.vx) > 20)) {
      pose.legF = [16 + walkPhase * 16, -Math.max(0, walkPhase) * 8];
      pose.legB = [-16 - walkPhase * 16, -Math.max(0, -walkPhase) * 8];
      pose.bodyY += Math.abs(walkPhase) * -3;
    }
    const prog = (start, dur) => clamp((f.t - start) / dur, 0, 1);
    switch (f.state) {
      case 'attack': {
        const a = f.atk;
        if (a.type === 'light') {
          const ext = f.t < a.startup ? 0 : 1 - prog(a.startup + a.active, a.recovery);
          const useBack = f.combo === 2;
          const reach = f.combo === 3 ? 108 : 96;
          const fist = [lerp(30, reach, ext), lerp(-118, f.combo === 3 ? -140 : -126, ext)];
          if (useBack) pose.back = fist; else pose.front = fist;
          pose.lean = 0.12 * ext;
        } else {
          const wind = f.t < a.startup ? prog(0, a.startup) : 0;
          const ext = f.t < a.startup ? 0 : 1 - prog(a.startup + a.active, a.recovery);
          pose.lean = -0.18 * wind - 0.15 * ext;
          pose.kick = [lerp(10, 115, ext), lerp(-20, -95, ext)];
          pose.front = [20, -130]; pose.back = [-5, -120];
        }
        break;
      }
      case 'windup': {
        const k = clamp(f.t / f.atk.startup, 0, 1);
        pose.lean = -0.16 * k;
        pose.front = [lerp(42, -10, k), lerp(-122, -140, k)];
        pose.bodyY += k * 4;
        break;
      }
      case 'active':
      case 'recover': {
        const ext = f.state === 'active' ? 1 : 1 - clamp(f.t / f.atk.recovery, 0, 1);
        pose.lean = 0.2 * ext;
        pose.front = [lerp(42, 108, ext), lerp(-122, f.atk.unblockable ? -100 : -128, ext)];
        if (f.atk.unblockable) pose.kick = null;
        break;
      }
      case 'serve': {
        const k = clamp(f.t / 0.4, 0, 1);
        pose.front = [lerp(42, 60, k), lerp(-122, -178, k)];
        break;
      }
      case 'doodle':
        pose.lean = 0.35; pose.bodyY += 10;
        pose.front = [70 + Math.sin(G.time * 25) * 6, -60 + Math.cos(G.time * 25) * 4];
        break;
      case 'sleep':
        pose.rot = -Math.min(1, f.t / 0.8) * Math.PI / 2;
        pose.front = [20, -90]; pose.back = [0, -90];
        break;
      case 'wake':
        pose.rot = -(1 - Math.min(1, f.t / 0.35)) * Math.PI / 2;
        break;
      case 'block':
      case 'guard':
        pose.front = [34, -158]; pose.back = [26, -146]; pose.lean = -0.05; pose.blockUp = true;
        break;
      case 'hurt':
        pose.lean = -0.28 * (1 - clamp(f.t / 0.3, 0, 1));
        pose.front = [20, -100]; pose.back = [5, -95];
        break;
      case 'stagger':
        pose.lean = -0.12 + Math.sin(G.time * 6) * 0.08;
        pose.front = [25, -80]; pose.back = [5, -78];
        pose.bodyY += 8;
        break;
      case 'dodge':
        pose.lean = -0.35; pose.bodyY += 14;
        pose.front = [30, -100]; pose.back = [10, -95];
        break;
      case 'finisher': {
        const k = f.t < 0.28 ? f.t / 0.28 : 1 - clamp((f.t - 0.28) / 0.3, 0, 1);
        pose.lean = 0.25 * k;
        pose.front = [lerp(20, 120, k), lerp(-160, -125, k)];
        pose.back = [lerp(20, 80, k), lerp(-110, -150, k)];
        break;
      }
      case 'dead':
      case 'finished':
        if (f.state === 'dead') pose.rot = -Math.min(1, f.t / 0.5) * Math.PI / 2;
        else pose.lean = -0.2;
        pose.front = [20, -90]; pose.back = [0, -90];
        break;
    }
    if (f.def && f.def.ai === 'blogger' && f.state === 'approach') {
      pose.front = [50, -160]; // phone up, filming
    }
    if (f.state === 'deliver') {
      pose.front = [60, -110]; pose.lean = 0.1;
    }
    if (f.cower && f.state === 'approach') {
      pose.front = [28, -172 + Math.sin(G.time * 30) * 3];
      pose.back = [14, -166 + Math.cos(G.time * 30) * 3];
      pose.lean = -0.12; pose.bodyY += 12;
    }
    return pose;
  }

  function limb(x1, y1, x2, y2, w, color) {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function circle(x, y, r, color) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  function oval(x, y, rx, ry, color, rot = 0) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
  }

  function drawFighter(f) {
    const isBear = f.kind === 'bear';
    const pose = getPose(f);
    const s = f.scale;

    ctx.save();
    ctx.globalAlpha = f.alpha ?? 1;
    ctx.translate(f.x, GROUND);
    oval(0, 0, 48 * s, 9 * s, 'rgba(0,0,0,.4)');
    if (f.yOff) ctx.translate(0, f.yOff);
    if (f.rotAll) { ctx.translate(0, -100 * s); ctx.rotate(f.rotAll); ctx.translate(0, 100 * s); }

    // telegraph glow
    if (f.state === 'windup') {
      const col = f.atk.unblockable ? '255,40,40' : '255,200,60';
      const k = clamp(f.t / f.atk.startup, 0, 1);
      const g = ctx.createRadialGradient(0, -120 * s, 10, 0, -120 * s, 150 * s);
      g.addColorStop(0, `rgba(${col},${0.35 * k})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.fillRect(-160 * s, -280 * s, 320 * s, 300 * s);
    }

    ctx.scale(f.facing * s, s);
    if (pose.rot) { ctx.translate(-30, 0); ctx.rotate(pose.rot); ctx.translate(30, 0); }
    ctx.translate(0, pose.bodyY);

    const sprite = isBear ? 'bearSprite' : f.boss ? 'bossSprite' : 'koalaSprite';
    if (imgReady(sprite)) {
      const im = IMG[sprite];
      const h = 230, w = (im.naturalWidth / im.naturalHeight) * h;
      ctx.rotate(pose.lean);
      ctx.drawImage(im, -w / 2, -h, w, h);
    } else if (isBear) {
      drawBear(f, pose);
    } else {
      drawKoala(f, pose);
    }

    ctx.restore();

    // overhead markers
    const headY = GROUND - 215 * s;
    if (f.state === 'windup') {
      const blink = Math.sin(G.time * 30) > 0;
      ctx.font = `bold ${f.atk.unblockable ? 48 : 40}px 'Russo One', Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = f.atk.unblockable ? (blink ? '#ff2a2a' : '#ffffff') : '#ffd23a';
      ctx.fillText(f.atk.unblockable ? '⚠' : '!', f.x, headY - 18);
    }
    if (f.def && !isGone(f)) {
      ctx.textAlign = 'center';
      if (f.def.ai === 'blogger') {
        ctx.font = "15px 'Russo One', sans-serif";
        ctx.fillStyle = Math.sin(G.time * 6) > 0 ? '#ff3b3b' : '#7a1010';
        ctx.fillText('● REC', f.x, headY - 30);
        ctx.fillStyle = '#ff9ab0';
        ctx.fillText(`❤ ${fmtLikes(f.likes)}`, f.x, headY - 12);
      }
      if (f.def.ai === 'tax' && f.taxed > 0) {
        ctx.font = "16px 'Russo One', sans-serif"; ctx.fillStyle = '#ffe7a0';
        ctx.fillText(`💰 ${f.taxed}`, f.x, headY - 18);
      }
      if (!f.def.ai && f.state !== 'spawn' && nearBlogger(f)) {
        ctx.font = '20px sans-serif';
        ctx.fillText('📸', f.x + 34 * s, headY + 4);
      }
    }
    if (f.state === 'serve') {
      ctx.font = "bold 44px 'Russo One', Impact, sans-serif"; ctx.textAlign = 'center';
      ctx.fillStyle = Math.sin(G.time * 20) > 0 ? '#ffe7a0' : '#ffffff';
      ctx.fillText('§', f.x, headY - 18);
    }
    if (f.state === 'sleep') {
      const hx = f.x - f.facing * 195;
      ctx.textAlign = 'center'; ctx.fillStyle = '#cfe3ff';
      for (let i = 0; i < 3; i++) {
        const k = (G.time * 0.6 + i / 3) % 1;
        ctx.globalAlpha = 1 - k;
        ctx.font = `${16 + k * 22}px 'Russo One', sans-serif`;
        ctx.fillText('Z', hx - f.facing * k * 30, GROUND - 90 - k * 90);
      }
      ctx.globalAlpha = 1;
    }
    if (f.state === 'stagger') {
      for (let i = 0; i < 3; i++) {
        const a = G.time * 4 + (i * Math.PI * 2) / 3;
        ctx.font = '22px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('⭐', f.x + Math.cos(a) * 30 * s, headY + Math.sin(a) * 8);
      }
    }
  }

  function drawBear(f, pose) {
    const t = clamp((G.age - C.startAge) / (C.maxAge - C.startAge), 0, 1);
    const fur = mixColor('#6b3b1c', '#9a9590', t);
    const furDark = mixColor('#4a2611', '#6e6a66', t);
    const muzzle = mixColor('#c79a6b', '#d9d4cc', t);
    const gi = '#efe9dc', giShade = '#cfc6b4';
    const flash = f.flash > 0;

    // back leg
    limb(-10, -55, pose.legB[0], pose.legB[1] - 6, 22, flash ? '#fff' : giShade);
    oval(pose.legB[0] + 4, pose.legB[1] - 4, 13, 7, furDark);
    // back arm
    limb(4, -122, pose.back[0], pose.back[1], 17, flash ? '#fff' : giShade);
    circle(pose.back[0], pose.back[1], 11, furDark);

    ctx.save();
    ctx.rotate(pose.lean);
    // torso (gi)
    oval(0, -95, 40, 50, flash ? '#fff' : gi);
    // chest fur V
    ctx.fillStyle = fur;
    ctx.beginPath(); ctx.moveTo(-8, -142); ctx.lineTo(26, -142); ctx.lineTo(10, -100); ctx.closePath(); ctx.fill();
    // lapel
    limb(-12, -140, 12, -96, 4, giShade);
    // belt
    ctx.fillStyle = '#111'; ctx.fillRect(-40, -66, 80, 10);
    limb(14, -60, 22, -38, 5, '#111'); limb(20, -60, 32, -42, 5, '#111');

    // head
    const hx = 12, hy = -165;
    circle(hx - 18, hy - 22, 10, fur); circle(hx + 16, hy - 24, 10, fur);
    circle(hx - 18, hy - 22, 5, furDark); circle(hx + 16, hy - 24, 5, furDark);
    circle(hx, hy, 29, flash ? '#fff' : fur);
    oval(hx + 24, hy + 8, 16, 11, muzzle);
    oval(hx + 36, hy + 3, 6, 5, '#1a0d07');
    // eye + brow
    const dead = f.state === 'dead';
    if (dead) { ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#000'; ctx.fillText('x', hx + 14, hy - 2); }
    else if (f.state === 'sleep') { limb(hx + 10, hy - 5, hx + 21, hy - 4, 2.5, '#120a05'); }
    else { circle(hx + 15, hy - 6, 3.5, '#120a05'); limb(hx + 7, hy - 15, hx + 22, hy - 10, 3, '#2a1408'); }
    // mouth
    if (f.mouth) oval(hx + 30, hy + 14, 13, 10, '#3a0808');
    else if (f.state === 'attack' || f.state === 'finisher' || f.state === 'hurt') {
      oval(hx + 28, hy + 16, 7, 4, '#5a1010');
    }
    // headband with red dot
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, 29.5, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#f4f1ea'; ctx.fillRect(hx - 35, hy - 22, 70, 10);
    circle(hx + 10, hy - 17, 4, '#d11a1a');
    ctx.restore();
    const flutter = Math.sin(G.time * 9) * 4;
    limb(hx - 26, hy - 17, hx - 46, hy - 10 + flutter, 4, '#f4f1ea');
    limb(hx - 26, hy - 15, hx - 42, hy - 2 - flutter, 4, '#f4f1ea');
    drawDoodles(hx, hy);
    ctx.restore();

    // front leg (or kick)
    if (pose.kick) {
      limb(8, -58, pose.kick[0], pose.kick[1], 22, flash ? '#fff' : gi);
      oval(pose.kick[0] + 6, pose.kick[1], 13, 8, fur);
    } else {
      limb(10, -55, pose.legF[0], pose.legF[1] - 6, 22, flash ? '#fff' : gi);
      oval(pose.legF[0] + 4, pose.legF[1] - 4, 13, 7, fur);
    }
    // front arm
    ctx.save(); ctx.rotate(pose.lean * 0.6);
    limb(8, -124, pose.front[0], pose.front[1], 18, flash ? '#fff' : gi);
    circle(pose.front[0], pose.front[1], 12, fur);
    ctx.restore();
  }

  function drawKoala(f, pose) {
    const T = f.def;
    const flash = f.flash > 0;
    const fur = flash ? '#fff' : T.fur;
    const furL = T.furLight;

    limb(-10, -55, pose.legB[0], pose.legB[1] - 6, 22, fur);
    oval(pose.legB[0] + 4, pose.legB[1] - 4, 13, 7, '#4b4e52');
    limb(4, -122, pose.back[0], pose.back[1], 17, fur);
    circle(pose.back[0], pose.back[1], 11, '#4b4e52');
    if (T.ai === 'courier') {
      // huge delivery backpack (behind the body)
      ctx.save(); ctx.rotate(pose.lean);
      ctx.fillStyle = '#2f9e44'; ctx.fillRect(-72, -162, 46, 70);
      ctx.fillStyle = '#237a34'; ctx.fillRect(-72, -162, 46, 10);
      ctx.font = '22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🌿', -49, -112);
      ctx.restore();
    }
    if (T.ai === 'tax') {
      ctx.fillStyle = '#8a6d3b'; circle(pose.back[0] - 4, pose.back[1] + 20, 15, '#8a6d3b');
      ctx.fillStyle = '#ffe7a0'; ctx.font = "bold 15px 'Russo One', sans-serif"; ctx.textAlign = 'center';
      ctx.fillText('%', pose.back[0] - 4, pose.back[1] + 26);
    }
    if (T.lawyer) {
      ctx.fillStyle = '#5a3a1e'; ctx.fillRect(pose.back[0] - 16, pose.back[1] + 6, 32, 22);
      ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 3; ctx.strokeRect(pose.back[0] - 6, pose.back[1] + 1, 12, 6);
    }

    ctx.save();
    ctx.rotate(pose.lean);
    if (T.lawyer) {
      oval(0, -95, 40, 50, flash ? '#fff' : '#1f2a44');
      ctx.fillStyle = '#f4f1ea';
      ctx.beginPath(); ctx.moveTo(-4, -142); ctx.lineTo(24, -142); ctx.lineTo(10, -100); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c8281c';
      ctx.beginPath(); ctx.moveTo(8, -140); ctx.lineTo(13, -140); ctx.lineTo(15, -110); ctx.lineTo(10, -100); ctx.lineTo(6, -110); ctx.closePath(); ctx.fill();
    } else if (T.ai) {
      // support koalas wear clothes in their sash colour
      oval(0, -95, 40, 50, flash ? '#fff' : T.sash);
      if (T.ai === 'guru') {
        ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(10, -142, 22, 0.35, Math.PI - 0.35); ctx.stroke();
        circle(10, -118, 6, '#f5c542');
      }
      if (T.ai === 'courier') { ctx.fillStyle = '#1d6b2e'; ctx.fillRect(-40, -70, 80, 9); }
      if (T.ai === 'tax') {
        ctx.fillStyle = '#f4f1ea';
        ctx.beginPath(); ctx.moveTo(0, -142); ctx.lineTo(22, -142); ctx.lineTo(11, -112); ctx.closePath(); ctx.fill();
        circle(-14, -100, 4, '#d9c27a'); circle(-14, -84, 4, '#d9c27a');
      }
      if (T.ai === 'blogger') { ctx.fillStyle = '#fff'; ctx.font = "bold 12px 'Russo One', sans-serif"; ctx.textAlign = 'center'; ctx.fillText('STREAM', 4, -96); }
    } else {
      oval(0, -95, 40, 50, fur);
      oval(8, -92, 24, 34, furL);
      ctx.fillStyle = T.sash; ctx.fillRect(-40, -68, 80, 11);
      limb(-30, -60, -40, -36, 6, T.sash);
    }
    if (f.boss) {
      // black robe collar + beard
      ctx.fillStyle = '#1b1b22';
      ctx.beginPath(); ctx.moveTo(-40, -130); ctx.lineTo(40, -130); ctx.lineTo(30, -70); ctx.lineTo(-38, -70); ctx.closePath(); ctx.fill();
      ctx.fillStyle = T.sash; ctx.fillRect(-40, -72, 80, 12);
    }

    const hx = 10, hy = -168;
    // fluffy ears
    circle(hx - 26, hy - 18, 19, fur); circle(hx + 28, hy - 20, 19, fur);
    circle(hx - 26, hy - 18, 11, furL); circle(hx + 28, hy - 20, 11, furL);
    circle(hx, hy, 30, fur);
    // eyes
    if (isGone(f)) {
      ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#000'; ctx.fillText('x', hx + 8, hy - 2);
    } else {
      circle(hx + 12, hy - 6, 3.5, '#111');
      limb(hx + 4, hy - 16, hx + 20, hy - 11, 3, '#2a2a2a');
    }
    // big nose
    oval(hx + 30, hy + 4, 9, 13, '#1d1d1f');
    oval(hx + 27, hy - 2, 2.5, 4, 'rgba(255,255,255,.35)');
    if (T.lawyer) {
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hx + 12, hy - 6, 7, 0, Math.PI * 2); ctx.stroke();
      limb(hx + 5, hy - 7, hx - 14, hy - 10, 2, '#111');
    }
    if (T.ai === 'guru' && !isGone(f)) {
      // sunglasses + headset mic
      ctx.fillStyle = '#111'; ctx.fillRect(hx + 1, hy - 12, 26, 10);
      limb(hx - 22, hy - 4, hx + 22, hy + 18, 2, '#222'); circle(hx + 23, hy + 18, 3, '#222');
    }
    if (T.ai === 'courier' || T.ai === 'tax') {
      // cap
      ctx.fillStyle = T.ai === 'courier' ? '#2f9e44' : '#2b3a55';
      ctx.beginPath(); ctx.arc(hx, hy - 12, 30, Math.PI, 0); ctx.fill();
      ctx.fillRect(hx, hy - 16, 44, 7);
      if (T.ai === 'tax') { ctx.fillStyle = '#ffe7a0'; ctx.font = "bold 11px 'Russo One', sans-serif"; ctx.textAlign = 'center'; ctx.fillText('НДС', hx, hy - 24); }
    }
    if (f.plush) {
      ctx.fillStyle = '#ff7fbf';
      ctx.beginPath(); ctx.moveTo(hx + 28, hy - 40); ctx.lineTo(hx + 14, hy - 50); ctx.lineTo(hx + 14, hy - 30); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(hx + 28, hy - 40); ctx.lineTo(hx + 42, hy - 50); ctx.lineTo(hx + 42, hy - 30); ctx.closePath(); ctx.fill();
      circle(hx + 28, hy - 40, 5, '#ff4fa8');
      limb(hx - 6, hy + 30, hx + 30, hy + 30, 2, 'rgba(0,0,0,.35)');
    }
    if (f.boss) {
      // white beard + scar
      ctx.fillStyle = '#e9e9e9';
      ctx.beginPath(); ctx.moveTo(hx + 8, hy + 18); ctx.lineTo(hx + 38, hy + 16); ctx.lineTo(hx + 22, hy + 60); ctx.closePath(); ctx.fill();
      limb(hx + 6, hy - 22, hx + 20, hy + 2, 2.5, '#a33');
      // straw hat
      ctx.fillStyle = '#c9a54a';
      ctx.beginPath(); ctx.moveTo(hx - 48, hy - 22); ctx.lineTo(hx + 4, hy - 56); ctx.lineTo(hx + 56, hy - 22); ctx.closePath(); ctx.fill();
    }
    // eucalyptus leaf in mouth (regular koalas)
    if (!f.boss && !T.ai) {
      ctx.save(); ctx.translate(hx + 34, hy + 18); ctx.rotate(0.5);
      oval(10, 0, 12, 4, '#4caf50'); ctx.restore();
    }
    ctx.restore();

    limb(10, -55, pose.legF[0], pose.legF[1] - 6, 22, fur);
    oval(pose.legF[0] + 4, pose.legF[1] - 4, 13, 7, '#4b4e52');
    ctx.save(); ctx.rotate(pose.lean * 0.6);
    limb(8, -124, pose.front[0], pose.front[1], 18, fur);
    circle(pose.front[0], pose.front[1], 12, f.state === 'windup' && f.atk.unblockable ? '#ff3b3b' : '#4b4e52');
    if (T.ai === 'blogger' && !isGone(f)) {
      ctx.fillStyle = '#111'; ctx.fillRect(pose.front[0] - 8, pose.front[1] - 30, 18, 30);
      circle(pose.front[0] + 1, pose.front[1] - 24, 3, Math.sin(G.time * 6) > 0 ? '#ff3b3b' : '#550');
    }
    if (T.ai === 'courier' && f.state === 'deliver') {
      ctx.save(); ctx.translate(pose.front[0] + 10, pose.front[1] - 6); ctx.rotate(-0.4);
      oval(0, 0, 16, 6, '#4caf50'); ctx.restore();
    }
    if (f.state === 'serve') {
      ctx.fillStyle = '#f6f0dc'; ctx.fillRect(pose.front[0] - 4, pose.front[1] - 40, 30, 40);
      ctx.fillStyle = '#8a1010'; ctx.fillRect(pose.front[0] + 2, pose.front[1] - 34, 18, 3);
      ctx.fillStyle = '#999'; for (let i = 0; i < 4; i++) ctx.fillRect(pose.front[0] + 2, pose.front[1] - 26 + i * 6, 18, 2);
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ particles & texts
  function updateFx(dt) {
    for (const pt of G.particles) {
      pt.t += dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      if (pt.kind === 'spark') { pt.vy += 900 * dt; pt.vx *= 0.96; }
      if (pt.kind === 'leaf') { pt.vy += 500 * dt; pt.vx *= 0.98; pt.rot += pt.vr * dt; if (pt.y > GROUND) { pt.y = GROUND; pt.vy = 0; pt.vx *= 0.8; } }
      if (pt.kind === 'dust') { pt.vx *= 0.95; pt.r += 20 * dt; }
    }
    G.particles = G.particles.filter((p) => p.t < p.life);
    for (const tx of G.texts) tx.t += dt;
    G.texts = G.texts.filter((t) => t.t < t.life);
  }
  function drawFx() {
    for (const pt of G.particles) {
      const k = 1 - pt.t / pt.life;
      if (pt.kind === 'spark') {
        ctx.strokeStyle = pt.color; ctx.globalAlpha = k; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x - pt.vx * 0.03, pt.y - pt.vy * 0.03); ctx.stroke();
      } else if (pt.kind === 'leaf') {
        ctx.globalAlpha = Math.min(1, k * 2);
        ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot); oval(0, 0, 9, 3.5, pt.color); ctx.restore();
      } else {
        ctx.globalAlpha = k * 0.4; circle(pt.x, pt.y, pt.r, '#a08070');
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const tx of G.texts) {
      const k = tx.t / tx.life;
      ctx.globalAlpha = 1 - k * k;
      ctx.font = `${tx.size}px 'Russo One', Impact, sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.8)';
      const y = tx.y - k * 40;
      ctx.strokeText(tx.text, tx.x, y);
      ctx.fillStyle = tx.color; ctx.fillText(tx.text, tx.x, y);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ HUD
  function bar(x, y, w, h, frac, color, back = 'rgba(0,0,0,.6)') {
    ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  }
  function structureBar(cx, y, halfW, h, frac, flashing) {
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(cx - halfW, y, halfW * 2, h);
    const w = halfW * clamp(frac, 0, 1);
    ctx.fillStyle = flashing ? (Math.sin(G.time * 25) > 0 ? '#fff' : '#ffb400') : frac > 0.75 ? '#ff8a1f' : '#f2b632';
    ctx.fillRect(cx - w, y, w * 2, h);
    ctx.fillStyle = '#ffd95a';
    ctx.save(); ctx.translate(cx, y + h / 2); ctx.rotate(Math.PI / 4); ctx.fillRect(-5, -5, 10, 10); ctx.restore();
  }

  function drawHUD() {
    const p = G.player;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = "20px 'Russo One', Impact, sans-serif";
    ctx.fillText('ВОЗРАСТ', 40, 52);
    ctx.font = "40px 'Russo One', Impact, sans-serif";
    ctx.fillText(String(G.age), 140, 56);
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(200, 26, 2, 34);
    ctx.fillStyle = '#fff';
    ctx.font = "28px 'Russo One', Impact, sans-serif";
    ctx.fillText(`☠ ${G.deaths}`, 216, 54);
    bar(40, 72, 300, 12, p.hp / maxHp(), '#f4f4f4', 'rgba(120,20,20,.85)');

    structureBar(W / 2, 40, 200, 10, p.st / p.maxSt, p.state === 'stagger');

    ctx.textAlign = 'right';
    ctx.font = "20px 'Russo One', Impact, sans-serif";
    ctx.fillStyle = '#ddd';
    ctx.fillText('ОПЫТ', W - 150, 52);
    ctx.font = "34px 'Russo One', Impact, sans-serif";
    ctx.fillStyle = '#fff';
    ctx.fillText(G.score.toLocaleString('ru-RU'), W - 40, 56);
    if (G.mult > 1) {
      ctx.font = "44px 'Russo One', Impact, sans-serif";
      ctx.fillStyle = '#ff5a4a';
      ctx.fillText(`x${G.mult}`, W - 40, 112);
    }

    // wave counter
    ctx.textAlign = 'center';
    ctx.font = "16px 'Russo One', Impact, sans-serif";
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    if (G.waveIdx >= 0) ctx.fillText(`${C.waves[G.waveIdx].name} · ${G.waveIdx + 1}/${C.waves.length}`, W / 2, 76);

    // enemy bars
    for (const e of G.enemies) {
      if (isGone(e) || e.state === 'spawn' || e.boss) continue;
      const y = GROUND - 250 * e.scale;
      if (e.def.ai) {
        ctx.textAlign = 'center'; ctx.font = "12px 'Russo One', sans-serif"; ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.fillText(e.name.replace('Коала-', '').toUpperCase(), e.x, y - 6);
      }
      structureBar(e.x, y, 34, 5, e.st / e.maxSt, e.state === 'stagger');
      bar(e.x - 34, y + 9, 68, 4, e.hp / e.maxHp, '#e84a3a');
    }
    // boss bar
    const boss = G.enemies.find((e) => e.boss && !isGone(e));
    if (boss) {
      ctx.font = "22px 'Russo One', Impact, sans-serif";
      ctx.fillStyle = '#d9b3ff';
      ctx.fillText(boss.name.toUpperCase(), W / 2, H - 62);
      bar(W / 2 - 260, H - 50, 520, 12, boss.hp / boss.maxHp, '#a35cff');
      structureBar(W / 2, H - 30, 260, 8, boss.st / boss.maxSt, boss.state === 'stagger');
    }

    // wave banner
    if (G.banner) {
      const b = G.banner;
      const k = b.t < 0.3 ? b.t / 0.3 : b.t > 2 ? 1 - (b.t - 2) / 0.5 : 1;
      ctx.globalAlpha = clamp(k, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 250, W, 130);
      ctx.fillStyle = b.title === 'БОСС' ? '#c58bff' : '#ffcc33';
      ctx.font = "64px 'Russo One', Impact, sans-serif";
      ctx.fillText(b.title, W / 2, 322);
      ctx.fillStyle = '#fff'; ctx.font = "24px 'Russo One', Impact, sans-serif";
      ctx.fillText(b.sub, W / 2, 360);
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------ main loop
  let last = performance.now();
  function frame(now) {
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (G.scene === 'play') {
      if (was('Escape', 'KeyP')) { showPause(); }
      else if (G.hitstop > 0) { G.hitstop -= dt; }
      else {
        G.time += dt;
        let sdt = dt;
        if (G.slowmo > 0) { G.slowmo -= dt; sdt = dt * 0.35; }
        if (G.suit && was('Key' + G.suit.key)) advanceSuit();
        if (G.cine) {
          updateCine(dt);
        } else {
          updatePlayer(G.player, sdt);
          updatePickups();
          for (const e of G.enemies) updateEnemy(e, sdt);
        }
        G.enemies = G.enemies.filter((e) => !(e.state === 'dead' && e.alpha <= 0));
        updateWave(sdt);
        updateFx(sdt);
        if (G.banner) { G.banner.t += dt; if (G.banner.t > 2.5) G.banner = null; }
        pressed.clear();
      }
    } else {
      handleOverlayKeys();
      pressed.clear();
      G.time += dt * 0.3;
    }
    G.shake = Math.max(0, G.shake - dt * 60);
    render();
    requestAnimationFrame(frame);
  }

  function render() {
    ctx.save();
    if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake) * 0.6);
    ctx.drawImage(bg, -20, -12, W + 40, H + 24);
    if (G.cine) { ctx.fillStyle = `rgba(0,0,0,${0.5 * clamp(G.cine.t / 0.3, 0, 1)})`; ctx.fillRect(-30, -30, W + 60, H + 60); }
    if (G.player) {
      const all = [...G.enemies, G.player].sort((a, b) => (a.state === 'dead') - (b.state === 'dead'));
      drawPickups();
      for (const f of all) drawFighter(f);
      drawFx();
      if (G.cine && G.cine.type === 'mail') drawBox(G.cine);
      if (!G.cine && G.player.state !== 'dead' && guruAlive()) drawAd();
    }
    ctx.restore();
    if (G.slowmo > 0 && G.player && G.player.state !== 'dead') {
      ctx.fillStyle = `rgba(255,220,150,${0.08 * Math.min(1, G.slowmo * 3)})`; ctx.fillRect(0, 0, W, H);
    }
    if (G.player && G.player.state === 'dead') {
      ctx.fillStyle = `rgba(40,0,0,${Math.min(0.6, G.player.t * 0.4)})`; ctx.fillRect(0, 0, W, H);
    }
    if (G.player && G.scene !== 'title') drawHUD();
    if (G.cine) drawCineOverlay(G.cine);
  }

  // ------------------------------------------------------------------ overlays / scenes
  let overlayKeys = null; // {Enter: fn, Digit1: fn...}
  function handleOverlayKeys() {
    if (!overlayKeys) return;
    for (const code of pressed) {
      if (overlayKeys[code]) { overlayKeys[code](); break; }
    }
  }
  function setOverlay(html, keyMap) {
    overlay.innerHTML = html;
    overlay.classList.toggle('hidden', !html);
    overlayKeys = keyMap || null;
    overlay.querySelectorAll('[data-act]').forEach((el) => {
      el.addEventListener('click', () => { audio(); const fn = keyMap && keyMap[el.dataset.act]; if (fn) fn(); });
    });
  }

  function showTitle() {
    G.scene = 'title';
    G.player = null;
    G.suit = null; G.cine = null;
    renderSuit();
    setOverlay(`
      <div class="screen title-screen" style="--bg:url('${C.assets.title}')">
        <div class="title-inner">
          <div class="kicker">путь лапы · 熊の道</div>
          <h1>ДАВГО<span>СИФУ</span></h1>
          <p class="lead">Давгоносик постигает кунг-фу. Коалы — нет.<br>Каждая смерть делает тебя старше. Доживи до победы раньше, чем до пенсии.</p>
          <button class="btn primary" data-act="Enter">НАЧАТЬ ПУТЬ <kbd>Enter</kbd></button>
          <div class="controls">
            <div><kbd>A</kbd><kbd>D</kbd> движение</div>
            <div><kbd>J</kbd> удар лапой (комбо ×3)</div>
            <div><kbd>K</kbd> тяжёлый пинок</div>
            <div><kbd>L</kbd> блок · нажми вовремя — парирование</div>
            <div><kbd>Space</kbd> уклонение</div>
            <div><span class="warn">⚠</span> красный — не блокируется, уклоняйся</div>
          </div>
        </div>
      </div>`, { Enter: newGame, NumpadEnter: newGame, Space: newGame });
  }

  function newGame() {
    Object.assign(G, {
      scene: 'play', age: C.startAge, deaths: 0, score: 0, mult: 1, streak: 0,
      enemies: [], particles: [], texts: [], tokens: 2, hitstop: 0, shake: 0, slowmo: 0,
      dmgBonus: 1, hpBonus: 0, stResist: 1, speedMul: 1, parryWin: 0.2, waveDone: false, startTime: performance.now(),
      idleT: 0, doodles: [], doodleCool: 0, doodler: null, suit: null, denyT: -9,
      finishers: 0, fatalities: 0, cine: null, fatalBag: [], pickups: [],
    });
    renderSuit();
    G.player = makePlayer();
    setOverlay('');
    startWave(0);
  }

  function showDeath() {
    const newAge = G.pendingAge;
    const over = newAge > C.maxAge;
    G.scene = 'dead';
    const line = pick(C.ipoLines);
    if (over) {
      setOverlay(`
        <div class="screen death-screen">
          <div class="death-card">
            <div class="ipo-frame big"><img src="${C.assets.ipo}" alt="Ipo"></div>
            <div class="death-text">
              <div class="kicker">конец пути</div>
              <h2>ДАВГОНОСИК<br>УШЁЛ НА ПЕНСИЮ</h2>
              <div class="age-roll"><span>${G.age}</span> → <b>${newAge}</b></div>
              <p class="quote">«Ничего, медведик. Будешь пить со мной чай на веранде» — Ipo</p>
              <p class="stats">Волна ${G.waveIdx + 1}/${C.waves.length} · Опыт ${G.score.toLocaleString('ru-RU')}</p>
              <button class="btn primary" data-act="Enter">НАЧАТЬ ЗАНОВО <kbd>Enter</kbd></button>
            </div>
          </div>
        </div>`, { Enter: newGame, NumpadEnter: newGame });
      return;
    }
    setOverlay(`
      <div class="screen death-screen">
        <div class="death-card">
          <div class="ipo-frame"><img src="${C.assets.ipo}" alt="Ipo"></div>
          <div class="death-text">
            <div class="kicker">смерть №${G.deaths}</div>
            <h2>ДАВГОНОСИК ПАЛ</h2>
            <div class="age-roll"><span>${G.age}</span> → <b>${newAge}</b></div>
            <p class="sub">+${G.deaths} ${plural(G.deaths, 'год', 'года', 'лет')} · до пенсии ${C.maxAge - newAge}</p>
            <p class="quote">«${line}» — Ipo</p>
            <button class="btn primary" data-act="Enter">ВОССТАТЬ <kbd>Enter</kbd></button>
          </div>
        </div>
      </div>`, { Enter: revive, NumpadEnter: revive, KeyR: revive });
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }

  function revive() {
    G.age = G.pendingAge;
    const p = G.player;
    p.hp = maxHp(); p.st = 0; p.invuln = 2; p.flash = 0;
    setP(p, 'idle');
    for (const e of G.enemies) {
      if (isGone(e)) continue;
      if (Math.abs(e.x - p.x) < 220) e.x = clamp(p.x + (Math.sign(e.x - p.x) || 1) * 260, ARENA_L, ARENA_R);
      e.cool = rand(1, 2);
      if (e.state !== 'spawn') setE(e, 'approach');
    }
    G.scene = 'play';
    G.slowmo = 0;
    G.idleT = 0;
    setOverlay('');
    floatText(p.x, GROUND - 260, `ВОЗРАСТ ${G.age}`, '#ffffff', 36, 1.4);
    if (G.age >= 50) floatText(p.x, GROUND - 300, 'шерсть седеет, лапа крепчает', '#cfcfcf', 20, 1.6);
  }

  function showShrine() {
    G.scene = 'shrine';
    const opts = shuffle(C.blessings).slice(0, 3);
    const choose = (b) => () => applyBlessing(b);
    const keyMap = {};
    opts.forEach((b, i) => { keyMap[`Digit${i + 1}`] = choose(b); keyMap[`Numpad${i + 1}`] = choose(b); keyMap[`b${i}`] = choose(b); });
    setOverlay(`
      <div class="screen shrine-screen">
        <div class="shrine-card">
          <div class="ipo-frame"><img src="${C.assets.ipo}" alt="Ipo"></div>
          <div class="shrine-body">
            <div class="kicker">алтарь любимки</div>
            <h2>Ipo заглянула в додзё</h2>
            <p class="sub">Выбери благословение</p>
            <div class="blessings">
              ${opts.map((b, i) => `
                <button class="blessing" data-act="b${i}">
                  <span class="b-key">${i + 1}</span>
                  <span class="b-icon">${b.icon}</span>
                  <span class="b-title">${b.title}</span>
                  <span class="b-desc">${b.desc}</span>
                </button>`).join('')}
            </div>
          </div>
        </div>
      </div>`, keyMap);
  }

  function applyBlessing(b) {
    const p = G.player;
    switch (b.id) {
      case 'tea': G.hpBonus += 15; p.hp = maxHp(); break;
      case 'maid': G.dmgBonus *= 1.15; break;
      case 'iron': G.stResist *= 0.75; break;
      case 'coffee': G.speedMul *= 1.2; break;
      case 'glare': G.parryWin *= 1.5; break;
    }
    p.hp = Math.max(p.hp, Math.min(maxHp(), p.hp + 20));
    SFX.bless();
    floatText(p.x, GROUND - 260, `${b.icon} ${b.title}`, '#ffb3d9', 30, 1.6);
    setOverlay('');
    G.scene = 'play';
    G.waveDone = false;
    startWave(G.waveIdx + 1);
  }

  function showWin() {
    G.scene = 'win';
    const secs = Math.round((performance.now() - G.startTime) / 1000);
    const mm = Math.floor(secs / 60), ss = String(secs % 60).padStart(2, '0');
    setOverlay(`
      <div class="screen win-screen">
        <div class="win-card">
          <img class="win-img" src="${C.assets.win}" alt="Победа">
          <div class="win-text">
            <div class="kicker">путь пройден</div>
            <h2>ДАВГОНОСИК — ЧЕМПИОН</h2>
            <div class="win-stats">
              <div><b>${G.age}</b><span>возраст</span></div>
              <div><b>${G.deaths}</b><span>смертей</span></div>
              <div><b>${G.score.toLocaleString('ru-RU')}</b><span>опыт</span></div>
              <div><b>${mm}:${ss}</b><span>время</span></div>
              <div><b>${G.fatalities}</b><span>давготалити</span></div>
              <div><b>${G.doodles.length}</b><span>каракуль на морде</span></div>
            </div>
            <p class="quote">«Мой герой. Теперь иди помой лапы» — Ipo</p>
            <button class="btn primary" data-act="Enter">ЕЩЁ РАЗ <kbd>Enter</kbd></button>
          </div>
        </div>
      </div>`, { Enter: newGame, NumpadEnter: newGame });
  }

  function showPause() {
    G.scene = 'pause';
    const resume = () => { G.scene = 'play'; setOverlay(''); last = performance.now(); };
    setOverlay(`
      <div class="screen pause-screen">
        <h2>ПАУЗА</h2>
        <button class="btn primary" data-act="Escape">ПРОДОЛЖИТЬ <kbd>Esc</kbd></button>
        <button class="btn" data-act="KeyQ">В МЕНЮ <kbd>Q</kbd></button>
      </div>`, { Escape: resume, KeyP: resume, KeyQ: showTitle });
  }

  // ------------------------------------------------------------------ boot
  function fit() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    document.documentElement.style.setProperty('--scale', s);
  }
  addEventListener('resize', fit);
  fit();
  showTitle();
  requestAnimationFrame(frame);

  // debug handle for console tinkering
  window.DAWG = G;
})();
