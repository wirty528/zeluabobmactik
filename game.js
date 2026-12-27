/**
 * zeluabobmactik (Beta v0.9.5) — Мистер Pu vs Мистер Z (пляжный бомб-волейбол 1 на 1).
 * - 3 состояния спрайта у каждого бойца: idle (игра/бег/прыжок), win (радость/гол/смэш), hurt (взрыв/промах).
 * - Автоматическая очистка внешнего белого фона (flood-fill от углов, рубашки остаются белыми).
 * - Живые анимации: покачивание и шаг при беге, дыхание, squash & stretch в прыжке,
 *   дуга удара при смэше, золотые искры при победе, тряска и звёздочки при взрыве.
 */
(() => {
  'use strict';

  const W = 960;
  const H = 540;
  const GROUND_Y = 472;
  const NET_X = W / 2;
  const NET_W = 16;
  const NET_H = 154;
  const NET_TOP = GROUND_Y - NET_H;

  const GRAVITY = 1600;
  const PLAYER_RADIUS = 32;
  const PLAYER_SPEED = 385;
  const JUMP_VY = -655;
  const BALL_RADIUS = 24;
  const MAX_TOUCHES = 3;

  const MODE_CFG = {
    bomb:    { label: '💣 БОМБА',    short: '💣 Бомба',    fuse: 9.5, gravity: 930,  maxV: 920,  spikeMul: 1.0,  hasFuse: true },
    turbo:   { label: '🔥 ТУРБО',    short: '🔥 Турбо',    fuse: 6.2, gravity: 1080, maxV: 1120, spikeMul: 1.18, hasFuse: true },
    classic: { label: '🏐 КЛАССИКА', short: '🏐 Классика', fuse: 99,  gravity: 880,  maxV: 880,  spikeMul: 0.96, hasFuse: false }
  };

  const FIGHTERS = {
    pu: { name: 'Мистер Pu', upper: 'МИСТЕР PU', winSrc: 'sprites/pu_win.png', hurtSrc: 'sprites/pu_hurt.png' },
    z:  { name: 'Мистер Z',  upper: 'МИСТЕР Z',  winSrc: 'sprites/z_win.png',  hurtSrc: 'sprites/z_hurt.webp' }
  };

  const DIFF_LABELS = { easy: 'Лёгк', normal: 'Норм', hard: 'Про' };

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // DOM
  const hud = document.getElementById('hud');
  const touchControls = document.getElementById('touchControls');
  const movePad = document.getElementById('movePad');
  const menuOverlay = document.getElementById('menuOverlay');
  const netOverlay = document.getElementById('netOverlay');
  const helpOverlay = document.getElementById('helpOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const endOverlay = document.getElementById('endOverlay');

  const p1NameEl = document.getElementById('p1Name');
  const p2NameEl = document.getElementById('p2Name');
  const p1TouchesEl = document.getElementById('p1Touches');
  const p2TouchesEl = document.getElementById('p2Touches');
  const hudModeBadge = document.getElementById('hudModeBadge');
  const rallyPill = document.getElementById('rallyPill');
  const netPill = document.getElementById('netPill');
  const soundBtn = document.getElementById('soundBtn');
  const menuSoundBtn = document.getElementById('menuSoundBtn');
  const menuHelpBtn = document.getElementById('menuHelpBtn');
  const closeHelpBtn = document.getElementById('closeHelpBtn');
  const closeHelpOkBtn = document.getElementById('closeHelpOkBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const pauseRestartBtn = document.getElementById('pauseRestartBtn');
  const pauseMenuBtn = document.getElementById('pauseMenuBtn');
  const pauseSub = document.getElementById('pauseSub');

  const quickPlayBtn = document.getElementById('quickPlayBtn');
  const quickPlayMeta = document.getElementById('quickPlayMeta');
  const openNetBtn = document.getElementById('openNetBtn');
  const closeNetBtn = document.getElementById('closeNetBtn');
  const tabCreate = document.getElementById('tabCreate');
  const tabJoin = document.getElementById('tabJoin');
  const paneCreate = document.getElementById('paneCreate');
  const paneJoin = document.getElementById('paneJoin');
  const hostModeNote = document.getElementById('hostModeNote');
  const createRoomBtn = document.getElementById('createRoomBtn');
  const roomCreatedArea = document.getElementById('roomCreatedArea');
  const roomCodeDisplay = document.getElementById('roomCodeDisplay');
  const shareLinkBtn = document.getElementById('shareLinkBtn');
  const copyCodeBtn = document.getElementById('copyCodeBtn');
  const joinCodeInput = document.getElementById('joinCodeInput');
  const joinRoomBtn = document.getElementById('joinRoomBtn');
  const netStatus = document.getElementById('netStatus');

  const endPortrait = document.getElementById('endPortrait');
  const endTitle = document.getElementById('endTitle');
  const endSubtitle = document.getElementById('endSubtitle');
  const endStats = document.getElementById('endStats');
  const rematchBtn = document.getElementById('rematchBtn');
  const endMenuBtn = document.getElementById('endMenuBtn');

  const readyOverlay = document.getElementById('readyOverlay');
  const readyRoomCode = document.getElementById('readyRoomCode');
  const readyModeLine = document.getElementById('readyModeLine');
  const readySlot0 = document.getElementById('readySlot0');
  const readySlot1 = document.getElementById('readySlot1');
  const readyImg0 = document.getElementById('readyImg0');
  const readyImg1 = document.getElementById('readyImg1');
  const readyName0 = document.getElementById('readyName0');
  const readyName1 = document.getElementById('readyName1');
  const readyStatus0 = document.getElementById('readyStatus0');
  const readyStatus1 = document.getElementById('readyStatus1');
  const readyCountdown = document.getElementById('readyCountdown');
  const readyConfirmBtn = document.getElementById('readyConfirmBtn');
  const readyLeaveBtn = document.getElementById('readyLeaveBtn');
  const readyHint = document.getElementById('readyHint');

  const btnLeft = document.getElementById('btnLeft');
  const btnRight = document.getElementById('btnRight');
  const btnJump = document.getElementById('btnJump');
  const btnSpike = document.getElementById('btnSpike');
  const rotatePill = document.getElementById('rotatePill');

  // ==================== ЗАГРУЗКА И ПОДГОТОВКА СПРАЙТОВ (3 СОСТОЯНИЯ) ====================
  const SPRITES = {
    pu: { idle: null, win: null, hurt: null },
    z:  { idle: null, win: null, hurt: null }
  };

  /**
   * Удаляет внешний белый фон через flood-fill от краёв изображения
   * (белая рубашка внутри костюма остаётся нетронутой) и обрезает пустые поля.
   */
  function processSprite(img, options = {}) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const xctx = c.getContext('2d', { willReadFrequently: true });
    xctx.drawImage(img, 0, 0);

    try {
      const imgData = xctx.getImageData(0, 0, c.width, c.height);
      const d = imgData.data;
      const w = c.width;
      const h = c.height;

      if (options.stripWhite) {
        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let qh = 0, qt = 0;

        const isNearWhite = (idx) => {
          const r = d[idx], g = d[idx + 1], b = d[idx + 2], a = d[idx + 3];
          return a < 20 || (r > 236 && g > 236 && b > 236 && Math.max(r, g, b) - Math.min(r, g, b) < 22);
        };

        const pushIfWhite = (x, y) => {
          const p = y * w + x;
          if (visited[p]) return;
          if (isNearWhite(p * 4)) {
            visited[p] = 1;
            queue[qt++] = p;
          }
        };

        for (let x = 0; x < w; x++) { pushIfWhite(x, 0); pushIfWhite(x, h - 1); }
        for (let y = 0; y < h; y++) { pushIfWhite(0, y); pushIfWhite(w - 1, y); }

        while (qh < qt) {
          const p = queue[qh++];
          const idx = p * 4;
          d[idx + 3] = 0;
          const x = p % w;
          const y = (p - x) / w;
          if (x > 0) pushIfWhite(x - 1, y);
          if (x < w - 1) pushIfWhite(x + 1, y);
          if (y > 0) pushIfWhite(x, y - 1);
          if (y < h - 1) pushIfWhite(x, y + 1);
        }
        xctx.putImageData(imgData, 0, 0);
      }

      // Авто-обрезка прозрачных краёв (чтобы ноги точно стояли на песке!)
      if (!options.circularSticker) {
        let minX = w, minY = h, maxX = 0, maxY = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (d[(y * w + x) * 4 + 3] > 28) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX > minX && maxY > minY) {
          const cw = maxX - minX + 1;
          const ch = maxY - minY + 1;
          const trimmed = document.createElement('canvas');
          trimmed.width = cw;
          trimmed.height = ch;
          trimmed.getContext('2d').drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
          return { canvas: trimmed, sticker: false };
        }
      }
    } catch (_) {
      // Если открыто через file:// без сервера, getImageData может быть недоступен — используем оригинал
    }

    return { canvas: c, sticker: !!options.circularSticker };
  }

  function loadAllSprites() {
    const manifest = [
      ['pu', 'idle', 'sprites/pu_idle.png',  { stripWhite: false }],
      ['pu', 'win',  'sprites/pu_win.png',   { stripWhite: false }],
      ['pu', 'hurt', 'sprites/pu_hurt.png',  { stripWhite: false }],
      ['z',  'idle', 'sprites/z_idle.png',   { stripWhite: false }],
      ['z',  'win',  'sprites/z_win.png',    { stripWhite: false }],
      ['z',  'hurt', 'sprites/z_hurt.webp',  { stripWhite: false, circularSticker: true }]
    ];
    manifest.forEach(([fighter, state, src, opts]) => {
      const img = new Image();
      img.onload = () => {
        SPRITES[fighter][state] = processSprite(img, opts);
      };
      img.src = src;
    });
  }
  loadAllSprites();

  // ==================== ЗВУК И ВИБРАЦИЯ ====================
  function vibrate(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  }

  const SFX = {
    ctx: null,
    muted: false,
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    },
    tone(freq, dur, type = 'sine', vol = 0.14, endFreq = null) {
      if (this.muted || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (endFreq !== null) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + dur);
        }
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + dur);
      } catch (_) {}
    },
    click() { this.tone(520, 0.045, 'triangle', 0.08, 720); },
    bounce() { this.tone(300, 0.09, 'triangle', 0.19, 540); },
    spike() {
      this.tone(170, 0.15, 'sawtooth', 0.22, 58);
      this.tone(620, 0.09, 'square', 0.09, 170);
    },
    jump() { this.tone(240, 0.11, 'sine', 0.1, 460); },
    netHit() { this.tone(170, 0.07, 'square', 0.07, 105); },
    tick() { this.tone(880, 0.04, 'square', 0.06, 620); },
    point() {
      this.tone(523, 0.12, 'triangle', 0.15);
      setTimeout(() => this.tone(659, 0.18, 'triangle', 0.15), 90);
    },
    boom() {
      if (this.muted || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const size = Math.floor(this.ctx.sampleRate * 0.48);
        const buf = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < size; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 1.7);
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, now);
        filter.frequency.exponentialRampToValueAtTime(80, now + 0.45);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.36, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(now);
      } catch (_) {}
      this.tone(125, 0.38, 'sawtooth', 0.24, 28);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 'triangle', 0.15), i * 105));
    },
    lose() {
      [392, 349, 294, 220].forEach((f, i) => setTimeout(() => this.tone(f, 0.2, 'sawtooth', 0.09), i * 120));
    }
  };

  function syncMuteIcons() {
    const ic = SFX.muted ? '🔇' : '🔊';
    soundBtn.textContent = ic;
    menuSoundBtn.textContent = ic;
  }

  // ==================== ОФФСКРИН-ТЕКСТУРА ПЕСКА ====================
  const sandTextureCanvas = document.createElement('canvas');
  sandTextureCanvas.width = W + 400;
  sandTextureCanvas.height = 170;
  const sctx = sandTextureCanvas.getContext('2d');

  function buildSandTexture() {
    const tw = sandTextureCanvas.width;
    const th = sandTextureCanvas.height;
    const grad = sctx.createLinearGradient(0, 0, 0, th);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.08, '#fcd34d');
    grad.addColorStop(0.38, '#f59e0b');
    grad.addColorStop(0.8, '#d97706');
    grad.addColorStop(1, '#92400e');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, tw, th);

    sctx.fillStyle = 'rgba(255, 247, 214, 0.28)';
    sctx.beginPath();
    sctx.moveTo(0, 26);
    for (let x = 0; x <= tw; x += 40) sctx.lineTo(x, 22 + Math.sin(x * 0.015) * 6);
    sctx.lineTo(tw, 46);
    sctx.lineTo(0, 46);
    sctx.closePath();
    sctx.fill();

    let seed = 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 1600; i++) {
      const gx = rand() * tw;
      const gy = 8 + rand() * (th - 12);
      sctx.fillStyle = rand() > 0.5 ? 'rgba(255, 251, 235, 0.42)' : 'rgba(120, 53, 15, 0.22)';
      const sz = rand() > 0.8 ? 3 : 2;
      sctx.fillRect(gx, gy, sz, sz);
    }

    for (let i = 0; i < 24; i++) {
      const rx = 180 + rand() * (W - 40);
      const ry = 42 + rand() * 88;
      sctx.fillStyle = i % 3 === 0 ? '#fff7ed' : '#b45309';
      sctx.beginPath();
      sctx.ellipse(rx, ry, 4 + rand() * 4, 2.5 + rand() * 2, rand() * Math.PI, 0, Math.PI * 2);
      sctx.fill();
    }

    drawStarfish(sctx, 265, 96, 11, '#f43f5e');
    drawStarfish(sctx, W + 110, 108, 9, '#fb7185');
  }

  function drawStarfish(c, x, y, r, color) {
    c.save();
    c.translate(x, y);
    c.fillStyle = color;
    c.strokeStyle = '#881337';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) c.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }
  buildSandTexture();

  // ==================== СОСТОЯНИЕ ИГРЫ ====================
  let screen = 'menu';
  let paused = false;
  let gameType = 'bot';
  let gameMode = 'bomb';
  let botDiff = 'normal';
  let winScore = 5;
  let chosenFighter = 'pu'; // 'pu' | 'z'
  let sideFighters = ['pu', 'z']; // [левый, правый]
  let netRole = 'host';
  let localSide = 0;

  let scores = [0, 0];
  let touches = [0, 0];
  let rally = 0;
  let bestRally = 0;
  let serveSide = 0;
  let serveTimer = 0;
  let roundBanner = '';
  let roundBannerTimer = 0;
  let shake = 0;
  let netShake = 0;
  let worldTime = 0;
  let lastFuseSec = 99;

  let particles = [];
  let floatTexts = [];
  let scorchMarks = [];
  let netSendTimer = 0;

  const players = [createPlayer(0), createPlayer(1)];

  const ball = {
    x: 240, y: 220, vx: 0, vy: 0,
    rot: 0, vrot: 0,
    fuse: 9.5, maxFuse: 9.5,
    lastHitBy: -1, hitCooldown: 0,
    alive: true, trail: []
  };

  const input = { left: false, right: false, jump: false, spike: false };
  const keys = {};

  function createPlayer(side) {
    const startX = side === 0 ? 225 : W - 225;
    return {
      side,
      x: startX,
      y: GROUND_Y,
      netX: startX,
      netY: GROUND_Y,
      vx: 0, vy: 0,
      onGround: true,
      facing: side === 0 ? 1 : -1,
      armAnim: 0,
      spikeTimer: 0,
      hurtTimer: 0,
      cheerTimer: 0,
      runPhase: 0,
      scaleX: 1,
      scaleY: 1,
      stepDustTimer: 0
    };
  }

  function resetPositions(server) {
    const cfg = MODE_CFG[gameMode];
    players[0] = createPlayer(0);
    players[1] = createPlayer(1);
    touches[0] = 0;
    touches[1] = 0;
    rally = 0;
    lastFuseSec = 99;

    ball.alive = true;
    ball.x = server === 0 ? 225 : W - 225;
    ball.y = 200;
    ball.vx = 0;
    ball.vy = -75;
    ball.rot = 0;
    ball.vrot = 0;
    ball.fuse = cfg.fuse;
    ball.maxFuse = cfg.fuse;
    ball.lastHitBy = -1;
    ball.hitCooldown = 0;
    ball.trail = [];
  }

  function syncFighterNamesInHud() {
    const leftName = FIGHTERS[sideFighters[0]].upper;
    const rightName = FIGHTERS[sideFighters[1]].upper;
    if (gameType === 'bot') {
      p1NameEl.textContent = `${leftName} (ТЫ)`;
      p2NameEl.textContent = `${rightName} (БОТ)`;
    } else {
      p1NameEl.textContent = localSide === 0 ? `${leftName} (ТЫ)` : leftName;
      p2NameEl.textContent = localSide === 1 ? `${rightName} (ТЫ)` : rightName;
    }
  }

  function updateMenuMeta() {
    const cfg = MODE_CFG[gameMode];
    const fName = FIGHTERS[chosenFighter].name;
    quickPlayMeta.textContent = `${fName} • ${cfg.short} • ${DIFF_LABELS[botDiff]} • до ${winScore}`;
    hostModeNote.textContent = `${fName} • ${cfg.short} • до ${winScore} очков`;
    sideFighters = [chosenFighter, chosenFighter === 'pu' ? 'z' : 'pu'];
  }

  // ==================== ЛОББИ ГОТОВНОСТИ ====================
  let readyStates = [false, false];
  let readyCountdownEnd = 0;
  let readyLastSec = 0;
  let readySyncTimer = 0;
  let roundWinnerSide = -1;

  function openReadyLobby(preReadyMe = false) {
    screen = 'ready';
    paused = false;
    readyStates = [false, false];
    if (preReadyMe) readyStates[localSide] = true;
    readyCountdownEnd = 0;
    readyLastSec = 0;
    readySyncTimer = 0;

    menuOverlay.classList.add('hidden');
    netOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    hud.classList.add('hidden');
    touchControls.classList.add('hidden');
    readyOverlay.classList.remove('hidden');
    netPill.classList.remove('hidden');

    renderReadyLobby();
    sendReadyState();
  }

  function renderReadyLobby() {
    readyRoomCode.textContent = net.roomCode || '----';
    readyModeLine.textContent = `${MODE_CFG[gameMode].short} • до ${winScore} очков`;

    const f0 = sideFighters[0] || 'pu';
    const f1 = sideFighters[1] || 'z';
    readyImg0.src = f0 === 'pu' ? 'sprites/pu_idle.png' : 'sprites/z_win.png';
    readyImg1.src = f1 === 'pu' ? 'sprites/pu_idle.png' : 'sprites/z_win.png';
    readyName0.textContent = localSide === 0 ? `${FIGHTERS[f0].name} (Ты)` : FIGHTERS[f0].name;
    readyName1.textContent = localSide === 1 ? `${FIGHTERS[f1].name} (Ты)` : FIGHTERS[f1].name;

    readySlot0.classList.toggle('is-ready', readyStates[0]);
    readySlot1.classList.toggle('is-ready', readyStates[1]);
    readyStatus0.textContent = readyStates[0] ? '✅ ГОТОВ!' : '⏳ Ждёт…';
    readyStatus1.textContent = readyStates[1] ? '✅ ГОТОВ!' : '⏳ Ждёт…';
    readyStatus0.className = 'rs-status ' + (readyStates[0] ? 'ready' : 'waiting');
    readyStatus1.className = 'rs-status ' + (readyStates[1] ? 'ready' : 'waiting');

    const meReady = readyStates[localSide];
    readyConfirmBtn.classList.toggle('ready-on', meReady);
    readyConfirmBtn.textContent = meReady ? '✅ ГОТОВ (нажми для отмены)' : '✅ Я ГОТОВ!';

    const remSec = readyCountdownEnd > 0 ? Math.ceil((readyCountdownEnd - performance.now()) / 1000) : 0;
    if (remSec > 0) {
      readyCountdown.classList.remove('hidden');
      readyCountdown.textContent = String(remSec);
      readyHint.textContent = 'Оба готовы! Матч начинается…';
    } else {
      readyCountdown.classList.add('hidden');
      readyHint.textContent = meReady
        ? 'Ждём, пока соперник нажмёт «Готов»…'
        : 'Нажми «Я ГОТОВ!», чтобы начать матч';
    }
  }

  function sendReadyState() {
    if (!net.connected) return;
    const payload = { t: 'ready', s: localSide, r: readyStates[localSide] };
    if (netRole === 'host') {
      payload.m = gameMode;
      payload.ws = winScore;
      payload.lf = sideFighters[0];
      payload.rf = sideFighters[1];
    }
    net.send(payload);
  }

  function checkBothReady() {
    if (readyStates[0] && readyStates[1] && readyCountdownEnd <= 0 && screen === 'ready') {
      readyCountdownEnd = performance.now() + 2600;
      readyLastSec = 3;
      SFX.point();
      renderReadyLobby();
      if (netRole === 'host') {
        net.send({ t: 'ev', k: 'countdown', m: gameMode, ws: winScore, lf: sideFighters[0], rf: sideFighters[1] });
      }
    } else if ((!readyStates[0] || !readyStates[1]) && readyCountdownEnd > 0) {
      readyCountdownEnd = 0;
      readyLastSec = 0;
      renderReadyLobby();
    }
  }

  // ==================== СЕТЬ ====================
  const net = new window.NetClient({
    onConnect(role) {
      netRole = role;
      localSide = role === 'host' ? 0 : 1;
      gameType = 'net';
      if (role === 'host') {
        sideFighters = [chosenFighter, chosenFighter === 'pu' ? 'z' : 'pu'];
      }
      netPill.textContent = '● СЕТЬ';
      openReadyLobby(false);
    },
    onPing(ms) { netPill.textContent = `● ${ms}мс`; },
    onData(msg) {
      if (msg.t === 'ready') {
        if (typeof msg.s === 'number') {
          readyStates[msg.s] = !!msg.r;
        }
        if (netRole === 'guest') {
          if (msg.m) gameMode = msg.m;
          if (msg.ws) winScore = msg.ws;
          if (msg.lf && msg.rf) sideFighters = [msg.lf, msg.rf];
        }
        if (screen === 'matchEnd' && msg.r) {
          openReadyLobby(false);
          readyStates[msg.s] = true;
        }
        if (screen === 'ready') {
          renderReadyLobby();
          checkBothReady();
        }
        return;
      }

      if (msg.t === 'p') {
        const opp = localSide === 0 ? players[1] : players[0];
        opp.netX = msg.x;
        opp.netY = msg.y;
        opp.vx = msg.vx;
        opp.vy = msg.vy;
        opp.onGround = msg.g;
        if (msg.sp) {
          opp.spikeTimer = 0.26;
          opp.armAnim = 1;
        }
      } else if (msg.t === 's' && netRole === 'guest') {
        // Объединённый пакет от хоста: позиция хоста + мяч + счёт + состояние
        const hostP = players[0];
        hostP.netX = msg.px;
        hostP.netY = msg.py;
        hostP.vx = msg.pvx;
        hostP.vy = msg.pvy;
        hostP.onGround = msg.pg;
        if (msg.psp) {
          hostP.spikeTimer = 0.26;
          hostP.armAnim = 1;
        }

        // Если мяч резко перенесли на подачу — телепортируем, иначе мягко корректируем
        if (Math.hypot(msg.bx - ball.x, msg.by - ball.y) > 150) {
          ball.x = msg.bx;
          ball.y = msg.by;
        } else {
          ball.x += (msg.bx - ball.x) * 0.52;
          ball.y += (msg.by - ball.y) * 0.52;
        }
        ball.vx = msg.bvx;
        ball.vy = msg.bvy;
        ball.fuse = msg.f;
        ball.maxFuse = msg.mf || MODE_CFG[msg.m || 'bomb'].fuse;
        ball.alive = msg.al;
        ball.rot = msg.r;
        scores = msg.sc;
        touches = msg.tc;
        rally = msg.rl;
        bestRally = Math.max(bestRally, rally);
        gameMode = msg.m || 'bomb';
        winScore = msg.ws || 5;
        if (msg.lf && msg.rf) {
          sideFighters = [msg.lf, msg.rf];
          syncFighterNamesInHud();
        }
        if (typeof msg.bw === 'number' && msg.bw >= 0) {
          roundBanner = msg.bw === localSide ? 'ОЧКО ТЕБЕ!' : 'ОЧКО СОПЕРНИКУ!';
        } else if (msg.bn) {
          roundBanner = msg.bn;
        }
        roundBannerTimer = msg.bt || 0;

        if (msg.scr && msg.scr !== screen && screen !== 'ready') {
          screen = msg.scr;
          if (screen === 'matchEnd') showEndOverlay();
          if (screen === 'playing') endOverlay.classList.add('hidden');
        }
        updateHud();
      } else if (msg.t === 'ev') {
        if (msg.k === 'countdown') {
          if (msg.m) gameMode = msg.m;
          if (msg.ws) winScore = msg.ws;
          if (msg.lf && msg.rf) sideFighters = [msg.lf, msg.rf];
          readyStates = [true, true];
          if (readyCountdownEnd <= 0) {
            readyCountdownEnd = performance.now() + 2600;
            readyLastSec = 3;
            SFX.point();
          }
          renderReadyLobby();
        } else if (msg.k === 'start') {
          if (msg.m) gameMode = msg.m;
          if (msg.ws) winScore = msg.ws;
          if (msg.lf && msg.rf) sideFighters = [msg.lf, msg.rf];
          startNewMatch();
        } else if (msg.k === 'hit') {
          if (msg.sp) {
            SFX.spike();
            shake = 6;
            players[msg.s].cheerTimer = 0.42;
          } else {
            SFX.bounce();
          }
          spawnBurst(msg.x, msg.y, msg.sp ? '#facc15' : '#ffffff', msg.sp ? 16 : 8);
          players[msg.s].armAnim = 1;
          players[msg.s].scaleX = 1.18;
          players[msg.s].scaleY = 0.85;
        } else if (msg.k === 'boom') {
          SFX.boom();
          vibrate([45, 30, 80]);
          shake = 20;
          spawnExplosion(msg.x, msg.y);
          scorchMarks.push({ x: msg.x, alpha: 0.72, r: 44 });
          if (typeof msg.ls === 'number') {
            players[msg.ls].hurtTimer = 1.35;
            players[1 - msg.ls].cheerTimer = 1.35;
          }
          addFloatText(msg.x, msg.y - 45, msg.txt || 'БУМ!', '#fef08a');
        } else if (msg.k === 'point') {
          SFX.point();
          if (typeof msg.ls === 'number') {
            players[msg.ls].hurtTimer = 1.2;
            players[1 - msg.ls].cheerTimer = 1.2;
          }
          addFloatText(msg.x, msg.y - 42, msg.txt || '+1!', '#ffffff');
        } else if (msg.k === 'matchEnd') {
          if (msg.sc) scores = msg.sc;
          if (typeof msg.br === 'number') bestRally = Math.max(bestRally, msg.br);
          screen = 'matchEnd';
          updateHud();
          const won = scores[localSide] > scores[1 - localSide];
          if (won) SFX.win(); else SFX.lose();
          showEndOverlay();
        }
      }
    },
    onDisconnect(reason) {
      netPill.classList.add('hidden');
      if (screen !== 'menu') {
        const msg = reason || '[ERR-08] Соперник отключился.';
        returnToMenu();
        netOverlay.classList.remove('hidden');
        menuOverlay.classList.add('hidden');
        netStatus.textContent = msg;
      }
    },
    onError(text) { netStatus.textContent = text; }
  });

  // ==================== УМНОЕ КАДРИРОВАНИЕ ПОД ТЕЛЕФОН ====================
  let scale = 1, offsetX = 0, offsetY = 0;
  let rotateHintDismissed = false;
  let wakeLock = null;

  async function requestWakeLock() {
    if ('wakeLock' in navigator && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } catch (_) {}
    }
  }

  function releaseWakeLock() {
    if (wakeLock) {
      try { wakeLock.release(); } catch (_) {}
      wakeLock = null;
    }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isPortrait = vh > vw * 1.05;
    if (isPortrait && screen !== 'menu') {
      const safeTop = 64;
      const safeBottom = 132;
      const availH = Math.max(240, vh - safeTop - safeBottom);
      scale = Math.min(vw / W, availH / H);
      offsetX = (vw - W * scale) / 2;
      offsetY = safeTop + Math.max(0, (availH - H * scale) * 0.45);
    } else {
      scale = Math.min(vw / W, vh / H);
      offsetX = (vw - W * scale) / 2;
      offsetY = (vh - H * scale) / 2;
    }

    if (rotatePill) {
      const showRotate = isPortrait && !rotateHintDismissed && (screen === 'playing' || screen === 'roundEnd');
      rotatePill.classList.toggle('hidden', !showRotate);
    }
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  resize();

  // ==================== УПРАВЛЕНИЕ ЭКРАНАМИ ====================
  function startNewMatch() {
    paused = false;
    scores = [0, 0];
    bestRally = 0;
    serveSide = 0;
    roundBanner = 'ПОДАЧА!';
    roundBannerTimer = 1.0;
    screen = 'playing';
    particles = [];
    floatTexts = [];
    scorchMarks = [];

    if (gameType === 'bot') {
      netPill.classList.add('hidden');
      localSide = 0;
      sideFighters = [chosenFighter, chosenFighter === 'pu' ? 'z' : 'pu'];
    }

    resetPositions(serveSide);
    syncFighterNamesInHud();

    menuOverlay.classList.add('hidden');
    readyOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    touchControls.classList.remove('hidden');

    roundWinnerSide = -1;
    requestWakeLock();
    updateHud();
    resize();
  }

  function returnToMenu() {
    paused = false;
    screen = 'menu';
    readyStates = [false, false];
    readyCountdownEnd = 0;
    readyLastSec = 0;
    net.disconnect();
    netPill.classList.add('hidden');
    hud.classList.add('hidden');
    touchControls.classList.add('hidden');
    readyOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    netOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    roomCreatedArea.classList.add('hidden');
    netStatus.textContent = '';
    updateMenuMeta();
    resize();
  }

  function showEndOverlay() {
    const won = scores[localSide] > scores[1 - localSide];
    const myFighter = sideFighters[localSide];
    endPortrait.src = won ? FIGHTERS[myFighter].winSrc : FIGHTERS[myFighter].hurtSrc;
    endTitle.textContent = won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ';
    endSubtitle.textContent = `Счёт ${scores[0]} : ${scores[1]}`;
    endStats.textContent = `${FIGHTERS[myFighter].name} • Лучший розыгрыш: ${bestRally} уд.`;
    endOverlay.classList.remove('hidden');
  }

  function updateHud() {
    hudModeBadge.textContent = MODE_CFG[gameMode].label;
    rallyPill.textContent = String(rally);
    [p1TouchesEl, p2TouchesEl].forEach((el, side) => {
      el.querySelectorAll('.touch-dot').forEach((d, i) => d.classList.toggle('used', i < touches[side]));
    });
  }

  // ==================== ЧАСТИЦЫ И ЭФФЕКТЫ ====================
  function spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 240;
      particles.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 65,
        r: 3 + Math.random() * 5, life: 0.32 + Math.random() * 0.28, maxLife: 0.6, color, g: 460
      });
    }
  }

  function spawnSandPuff(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x: x + (Math.random() - 0.5) * 26, y: y - 2,
        vx: (Math.random() - 0.5) * 140, vy: -40 - Math.random() * 110,
        r: 3 + Math.random() * 5, life: 0.28 + Math.random() * 0.2, maxLife: 0.48,
        color: i % 2 === 0 ? '#fde68a' : '#d97706', g: 360
      });
    }
  }

  function spawnExplosion(x, y) {
    const colors = ['#ffffff', '#fef08a', '#fb923c', '#ef4444', '#475569'];
    for (let i = 0; i < 46; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 480;
      particles.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 160,
        r: 6 + Math.random() * 15, life: 0.45 + Math.random() * 0.5, maxLife: 0.95,
        color: colors[i % colors.length], g: 520
      });
    }
    particles.push({ ring: true, x, y, r: 18, maxR: 155, life: 0.34, maxLife: 0.34, color: '#fef08a' });
    particles.push({ ring: true, x, y, r: 10, maxR: 105, life: 0.25, maxLife: 0.25, color: '#fb923c' });
  }

  function addFloatText(x, y, text, color) {
    floatTexts.push({ x, y, text, color, life: 1.15, maxLife: 1.15 });
  }

  // ==================== ФИЗИКА ИГРОКА И МЯЧА ====================
  function updatePlayer(p, ctrl, dt) {
    const wasGround = p.onGround;
    let targetVx = 0;
    if (ctrl.left) targetVx -= PLAYER_SPEED;
    if (ctrl.right) targetVx += PLAYER_SPEED;
    p.vx += (targetVx - p.vx) * Math.min(1, dt * 19);

    if (ctrl.jump && p.onGround) {
      p.vy = JUMP_VY;
      p.onGround = false;
      p.scaleX = 0.84;
      p.scaleY = 1.18;
      if (p.side === localSide) { SFX.jump(); vibrate(12); }
      spawnSandPuff(p.x, GROUND_Y, 7);
    }

    if (ctrl.spike && p.spikeTimer <= 0) {
      p.spikeTimer = 0.28;
      p.armAnim = 1;
      tryManualSpike(p);
    }

    p.x += p.vx * dt;
    p.vy += GRAVITY * dt;
    p.y += p.vy * dt;

    if (p.y >= GROUND_Y) {
      p.y = GROUND_Y;
      p.vy = 0;
      p.onGround = true;
      if (!wasGround) {
        p.scaleX = 1.22;
        p.scaleY = 0.8;
        spawnSandPuff(p.x, GROUND_Y, 6);
      }
    }

    const minX = p.side === 0 ? PLAYER_RADIUS + 20 : NET_X + NET_W / 2 + PLAYER_RADIUS + 8;
    const maxX = p.side === 0 ? NET_X - NET_W / 2 - PLAYER_RADIUS - 8 : W - PLAYER_RADIUS - 20;
    if (p.x < minX) { p.x = minX; p.vx = 0; }
    if (p.x > maxX) { p.x = maxX; p.vx = 0; }

    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 14);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 14);

    if (Math.abs(p.vx) > 35 && p.onGround) {
      p.runPhase += dt * 15;
      p.stepDustTimer -= dt;
      if (p.stepDustTimer <= 0) {
        p.stepDustTimer = 0.16;
        spawnSandPuff(p.x - Math.sign(p.vx) * 10, GROUND_Y, 2);
      }
    } else {
      p.runPhase *= 0.85;
    }

    if (p.spikeTimer > 0) p.spikeTimer -= dt;
    if (p.armAnim > 0) p.armAnim = Math.max(0, p.armAnim - dt * 4.5);
    if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    if (p.cheerTimer > 0) p.cheerTimer = Math.max(0, p.cheerTimer - dt);
  }

  function tryManualSpike(p) {
    if (gameType === 'net' && netRole === 'guest') return;
    if (!ball.alive || ball.hitCooldown > 0) return;

    const dx = ball.x - p.x;
    const dy = ball.y - (p.y - 62);
    if (Math.hypot(dx, dy) < PLAYER_RADIUS + BALL_RADIUS + 40) {
      hitBallByPlayer(p, true);
    }
  }

  function hitBallByPlayer(p, forceSpike) {
    const cfg = MODE_CFG[gameMode];
    const isSpike = forceSpike || (!p.onGround && ball.y < p.y - 42 && p.spikeTimer > 0.04);
    const dirToOpp = p.side === 0 ? 1 : -1;
    const relX = (ball.x - p.x) / (PLAYER_RADIUS + BALL_RADIUS);

    if (isSpike) {
      ball.vx = dirToOpp * (545 + Math.random() * 65) * cfg.spikeMul;
      ball.vy = -300;
      ball.vrot = dirToOpp * 18;
      p.cheerTimer = 0.42; // Короткий показ победной позы при мощном смэше!
      SFX.spike();
      if (p.side === localSide) vibrate(28);
      shake = 7;
      spawnBurst(ball.x, ball.y, '#facc15', 16);
      addFloatText(ball.x, ball.y - 36, gameMode === 'turbo' ? 'МЕГА СМЭШ!' : 'СМЭШ!', '#fef08a');
    } else {
      const baseVx = relX * 265 + p.vx * 0.48 + dirToOpp * 140;
      ball.vx = Math.max(-540, Math.min(540, baseVx)) * (gameMode === 'turbo' ? 1.12 : 1);
      ball.vy = (-600 - Math.min(90, rally * 6)) * (gameMode === 'turbo' ? 1.04 : 1);
      ball.vrot = ball.vx * 0.019;
      SFX.bounce();
      if (p.side === localSide) vibrate(10);
      spawnBurst(ball.x, ball.y, '#ffffff', 8);
    }

    p.armAnim = 1;
    p.scaleX = 1.18;
    p.scaleY = 0.85;
    ball.hitCooldown = 0.14;

    if (ball.lastHitBy !== p.side) {
      touches[0] = p.side === 0 ? 1 : 0;
      touches[1] = p.side === 1 ? 1 : 0;
      rally++;
      bestRally = Math.max(bestRally, rally);
      if (cfg.hasFuse) {
        ball.fuse = Math.max(ball.fuse, gameMode === 'turbo' ? 2.4 : 3.2);
      }
    } else {
      touches[p.side]++;
      if (touches[p.side] > MAX_TOUCHES) {
        scorePoint(1 - p.side, '4 КАСАНИЯ!', false);
        return;
      }
    }
    ball.lastHitBy = p.side;

    if (gameType === 'net' && netRole === 'host') {
      net.send({ t: 'ev', k: 'hit', s: p.side, sp: isSpike, x: ball.x, y: ball.y });
    }
    updateHud();
  }

  function scorePoint(winnerSide, label, explode = true) {
    if (!ball.alive) return;
    const cfg = MODE_CFG[gameMode];
    const loserSide = 1 - winnerSide;
    ball.alive = false;
    scores[winnerSide]++;
    serveSide = winnerSide;
    players[winnerSide].cheerTimer = 1.45;
    players[loserSide].hurtTimer = 1.45;

    if (explode && cfg.hasFuse) {
      SFX.boom();
      vibrate([45, 30, 80]);
      shake = 20;
      spawnExplosion(ball.x, ball.y);
      scorchMarks.push({ x: ball.x, alpha: 0.72, r: 44 });
      if (scorchMarks.length > 6) scorchMarks.shift();
      addFloatText(ball.x, ball.y - 45, label || 'БУМ!', '#fef08a');
      if (gameType === 'net' && netRole === 'host') {
        net.send({ t: 'ev', k: 'boom', x: ball.x, y: ball.y, txt: label || 'БУМ!', ls: loserSide });
      }
    } else {
      SFX.point();
      vibrate(20);
      spawnBurst(ball.x, ball.y, '#38bdf8', 18);
      addFloatText(ball.x, ball.y - 45, label || '+1!', '#ffffff');
      if (gameType === 'net' && netRole === 'host') {
        net.send({ t: 'ev', k: 'point', x: ball.x, y: ball.y, txt: label || '+1!', ls: loserSide });
      }
    }

    roundWinnerSide = winnerSide;
    roundBanner = winnerSide === localSide ? 'ОЧКО ТЕБЕ!' : 'ОЧКО СОПЕРНИКУ!';
    roundBannerTimer = 1.45;
    updateHud();

    if (scores[winnerSide] >= winScore) {
      screen = 'matchEnd';
      if (gameType === 'net' && netRole === 'host') {
        net.send({ t: 'ev', k: 'matchEnd', sc: scores, br: bestRally });
      }
      const won = scores[localSide] > scores[1 - localSide];
      if (won) SFX.win(); else SFX.lose();
      setTimeout(() => {
        if (screen === 'matchEnd') showEndOverlay();
      }, 750);
    } else {
      screen = 'roundEnd';
      serveTimer = 1.5;
    }
  }

  // ==================== БОТ ====================
  function getBotControl(p, dt) {
    const ctrl = { left: false, right: false, jump: false, spike: false };
    const cfg = MODE_CFG[gameMode];
    const ai = {
      easy:   { reactErr: 44, speedMul: 0.72, jumpDist: 108, spikeChance: 0.1 },
      normal: { reactErr: 17, speedMul: 0.92, jumpDist: 124, spikeChance: 0.34 },
      hard:   { reactErr: 4,  speedMul: 1.0,  jumpDist: 138, spikeChance: 0.72 }
    }[botDiff];

    let targetX = W * 0.74;
    if (ball.alive && (ball.x > NET_X - 45 || ball.vx > 70)) {
      let sx = ball.x, sy = ball.y, svx = ball.vx, svy = ball.vy;
      for (let i = 0; i < 48; i++) {
        svy += cfg.gravity * 0.03;
        sx += svx * 0.03;
        sy += svy * 0.03;
        if (sx > W - BALL_RADIUS) { sx = W - BALL_RADIUS; svx *= -0.88; }
        if (sy >= GROUND_Y - 82) break;
      }
      targetX = sx > NET_X + 10 ? sx + Math.sin(worldTime * 3.1) * ai.reactErr : W * 0.72;
    }

    const diff = targetX - p.x;
    if (diff < -10) ctrl.left = true;
    if (diff > 10) ctrl.right = true;

    const dist = Math.hypot(ball.x - p.x, ball.y - (p.y - 62));
    if (ball.alive && ball.x > NET_X + 8 && dist < ai.jumpDist && ball.y < p.y - 36 && ball.vy > -120) {
      if (p.onGround && Math.random() < 0.12 * ai.speedMul + (ball.vy > 190 ? 0.52 : 0)) {
        ctrl.jump = true;
      }
      if (!p.onGround && dist < 90 && Math.random() < ai.spikeChance * dt * 9) {
        ctrl.spike = true;
      }
    }
    return ctrl;
  }

  function updateBall(dt) {
    if (!ball.alive) return;
    const cfg = MODE_CFG[gameMode];

    if (ball.hitCooldown > 0) ball.hitCooldown -= dt;

    if (cfg.hasFuse && rally > 0) {
      ball.fuse -= dt;
      const sec = Math.ceil(ball.fuse);
      if (sec <= 3 && sec > 0 && sec < lastFuseSec) {
        lastFuseSec = sec;
        SFX.tick();
      }
      if (Math.random() < 0.45) {
        particles.push({
          x: ball.x + Math.cos(ball.rot - 1.1) * (BALL_RADIUS + 14),
          y: ball.y + Math.sin(ball.rot - 1.1) * (BALL_RADIUS + 14),
          vx: (Math.random() - 0.5) * 90 - ball.vx * 0.15,
          vy: -40 - Math.random() * 60,
          r: 2.5 + Math.random() * 2.5, life: 0.22, maxLife: 0.22,
          color: Math.random() > 0.4 ? '#fef08a' : '#f97316', g: 180
        });
      }
      if (ball.fuse <= 0) {
        const loserSide = ball.x < NET_X ? 0 : 1;
        scorePoint(1 - loserSide, 'ФИТИЛЬ СГОРЕЛ!', true);
        return;
      }
    }

    ball.vy += cfg.gravity * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.rot += ball.vrot * dt;

    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > cfg.maxV) {
      ball.vx = (ball.vx / sp) * cfg.maxV;
      ball.vy = (ball.vy / sp) * cfg.maxV;
    }

    ball.trail.push({ x: ball.x, y: ball.y, r: BALL_RADIUS * 0.72 });
    if (ball.trail.length > 10) ball.trail.shift();

    if (ball.x - BALL_RADIUS < 0) { ball.x = BALL_RADIUS; ball.vx = Math.abs(ball.vx) * 0.88; SFX.netHit(); }
    if (ball.x + BALL_RADIUS > W) { ball.x = W - BALL_RADIUS; ball.vx = -Math.abs(ball.vx) * 0.88; SFX.netHit(); }
    if (ball.y - BALL_RADIUS < 0) { ball.y = BALL_RADIUS; ball.vy = Math.abs(ball.vy) * 0.8; }

    // Сетка
    if (ball.y + BALL_RADIUS > NET_TOP && ball.x + BALL_RADIUS > NET_X - NET_W / 2 && ball.x - BALL_RADIUS < NET_X + NET_W / 2) {
      const fromTop = ball.y < NET_TOP + 10 && ball.vy > 0;
      if (fromTop) {
        ball.y = NET_TOP - BALL_RADIUS;
        ball.vy = -Math.abs(ball.vy) * 0.74;
        if (Math.abs(ball.vx) < 75) ball.vx = ball.x < NET_X ? -125 : 125;
      } else if (ball.x < NET_X) {
        ball.x = NET_X - NET_W / 2 - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx) * 0.78;
      } else {
        ball.x = NET_X + NET_W / 2 + BALL_RADIUS;
        ball.vx = Math.abs(ball.vx) * 0.78;
      }
      netShake = 8;
      SFX.netHit();
      spawnBurst(ball.x, ball.y, '#fef08a', 5);
    }

    // Игроки (хитбокс подогнан под рост спрайтов)
    if (ball.hitCooldown <= 0) {
      for (const p of players) {
        const hitX = p.x;
        const hitY = p.y - 66;
        const dx = ball.x - hitX;
        const dy = ball.y - hitY;
        const minD = PLAYER_RADIUS + BALL_RADIUS + 4;
        const d = Math.hypot(dx, dy);
        if (d < minD) {
          const nx = dx / (d || 1);
          const ny = dy / (d || 1);
          ball.x = hitX + nx * (minD + 1);
          ball.y = hitY + ny * (minD + 1);
          hitBallByPlayer(p, false);
          break;
        }
      }
    }

    // Песок
    if (ball.y + BALL_RADIUS >= GROUND_Y) {
      ball.y = GROUND_Y - BALL_RADIUS;
      const loserSide = ball.x < NET_X ? 0 : 1;
      scorePoint(1 - loserSide, cfg.hasFuse ? 'БУМ!' : 'ОЧКО!', true);
    }
  }

  function updateRemotePlayer(p, dt) {
    // Плавная интерполяция + экстраполяция удалённого игрока (60 FPS поверх 20 Гц сети)
    p.netX += p.vx * dt * 0.45;
    const minX = p.side === 0 ? PLAYER_RADIUS + 20 : NET_X + NET_W / 2 + PLAYER_RADIUS + 8;
    const maxX = p.side === 0 ? NET_X - NET_W / 2 - PLAYER_RADIUS - 8 : W - PLAYER_RADIUS - 20;
    p.netX = Math.max(minX, Math.min(maxX, p.netX));

    p.x += (p.netX - p.x) * Math.min(1, dt * 18);
    p.y += (p.netY - p.y) * Math.min(1, dt * 20);

    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 14);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 14);

    if (Math.abs(p.vx) > 35 && p.onGround) {
      p.runPhase += dt * 15;
      p.stepDustTimer -= dt;
      if (p.stepDustTimer <= 0) {
        p.stepDustTimer = 0.16;
        spawnSandPuff(p.x - Math.sign(p.vx) * 10, GROUND_Y, 2);
      }
    } else {
      p.runPhase *= 0.85;
    }

    if (p.spikeTimer > 0) p.spikeTimer -= dt;
    if (p.armAnim > 0) p.armAnim = Math.max(0, p.armAnim - dt * 4.5);
    if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    if (p.cheerTimer > 0) p.cheerTimer = Math.max(0, p.cheerTimer - dt);
  }

  // ==================== ГЛАВНЫЙ ЦИКЛ ====================
  let lastTs = 0;
  function loop(ts) {
    const dt = Math.min(0.035, (ts - (lastTs || ts)) / 1000);
    lastTs = ts;
    worldTime += dt;

    if (shake > 0) shake = Math.max(0, shake - dt * 44);
    if (netShake > 0) netShake = Math.max(0, netShake - dt * 28);
    if (roundBannerTimer > 0) roundBannerTimer = Math.max(0, roundBannerTimer - dt);

    const localCtrl = {
      left: input.left || keys.ArrowLeft || keys.KeyA,
      right: input.right || keys.ArrowRight || keys.KeyD,
      jump: input.jump || keys.ArrowUp || keys.KeyW || keys.Space,
      spike: input.spike || keys.ShiftLeft || keys.ShiftRight || keys.KeyE || keys.KeyS
    };

    if (screen === 'ready') {
      readySyncTimer += dt;
      if (readySyncTimer >= 1.0) {
        readySyncTimer = 0;
        sendReadyState();
      }
      if (readyCountdownEnd > 0) {
        const remMs = readyCountdownEnd - performance.now();
        const curSec = Math.ceil(remMs / 1000);
        if (curSec !== readyLastSec && curSec > 0) {
          readyLastSec = curSec;
          SFX.tick();
          renderReadyLobby();
        }
        if (remMs <= 0) {
          readyCountdownEnd = 0;
          if (netRole === 'host') {
            net.send({ t: 'ev', k: 'start', m: gameMode, ws: winScore, lf: sideFighters[0], rf: sideFighters[1] });
          }
          startNewMatch();
        }
      }
    } else if (!paused && (screen === 'playing' || screen === 'roundEnd')) {
      if (gameType === 'bot') {
        updatePlayer(players[0], localCtrl, dt);
        updatePlayer(players[1], getBotControl(players[1], dt), dt);
        if (screen === 'playing') updateBall(dt);
      } else {
        const me = players[localSide];
        const opp = players[1 - localSide];
        updatePlayer(me, localCtrl, dt);
        updateRemotePlayer(opp, dt);

        if (netRole === 'host' && screen === 'playing') {
          updateBall(dt);
        } else if (netRole === 'guest' && screen === 'playing' && ball.alive) {
          // Плавное движение мяча между 50мс-пакетами от хоста
          const cfg = MODE_CFG[gameMode];
          ball.vy += cfg.gravity * dt;
          ball.x += ball.vx * dt;
          ball.y += ball.vy * dt;
          ball.rot += ball.vrot * dt;
          ball.trail.push({ x: ball.x, y: ball.y, r: BALL_RADIUS * 0.72 });
          if (ball.trail.length > 10) ball.trail.shift();
        }

        // Отправка ровно 1 пакета каждые 50мс (20 Гц — без флуда брокера и без лагов!)
        netSendTimer += dt;
        if (netSendTimer >= 0.05) {
          netSendTimer = 0;
          if (netRole === 'host') {
            net.send({
              t: 's',
              px: Math.round(me.x * 10) / 10,
              py: Math.round(me.y * 10) / 10,
              pvx: Math.round(me.vx),
              pvy: Math.round(me.vy),
              pg: me.onGround,
              psp: localCtrl.spike,
              bx: Math.round(ball.x * 10) / 10,
              by: Math.round(ball.y * 10) / 10,
              bvx: Math.round(ball.vx),
              bvy: Math.round(ball.vy),
              f: Math.round(ball.fuse * 10) / 10,
              mf: ball.maxFuse,
              al: ball.alive,
              r: Math.round(ball.rot * 100) / 100,
              sc: scores,
              tc: touches,
              rl: rally,
              m: gameMode,
              ws: winScore,
              lf: sideFighters[0],
              rf: sideFighters[1],
              scr: screen,
              bw: roundWinnerSide,
              bn: roundWinnerSide < 0 ? roundBanner : '',
              bt: Math.round(roundBannerTimer * 100) / 100
            });
          } else {
            net.send({
              t: 'p',
              x: Math.round(me.x * 10) / 10,
              y: Math.round(me.y * 10) / 10,
              vx: Math.round(me.vx),
              vy: Math.round(me.vy),
              g: me.onGround,
              sp: localCtrl.spike
            });
          }
        }
      }

      if (screen === 'roundEnd' && (gameType === 'bot' || netRole === 'host')) {
        serveTimer -= dt;
        if (serveTimer <= 0) {
          screen = 'playing';
          resetPositions(serveSide);
          roundWinnerSide = -1;
          roundBanner = 'ПОДАЧА!';
          roundBannerTimer = 0.8;
          updateHud();
        }
      }
    } else if (screen === 'menu') {
      players[0].x = 220 + Math.sin(worldTime * 1.1) * 45;
      players[1].x = W - 220 - Math.sin(worldTime * 1.1) * 45;
      players[0].vx = Math.cos(worldTime * 1.1) * 80;
      players[1].vx = -Math.cos(worldTime * 1.1) * 80;
      players[0].runPhase += dt * 9;
      players[1].runPhase += dt * 9;
      ball.x = W / 2 + Math.sin(worldTime * 1.15) * 235;
      ball.y = 225 - Math.abs(Math.cos(worldTime * 2.3)) * 105;
      ball.rot += dt * 2.8;
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      if (pt.ring) {
        pt.r = pt.maxR * (1 - pt.life / pt.maxLife);
      } else {
        pt.vy += (pt.g || 0) * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }
    }

    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.life -= dt;
      ft.y -= 44 * dt;
      if (ft.life <= 0) floatTexts.splice(i, 1);
    }

    for (let i = scorchMarks.length - 1; i >= 0; i--) {
      scorchMarks[i].alpha -= dt * 0.03;
      if (scorchMarks[i].alpha <= 0.05) scorchMarks.splice(i, 1);
    }

    render();
    requestAnimationFrame(loop);
  }

  // ==================== РЕНДЕР ====================
  function render() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const skyBg = ctx.createLinearGradient(0, 0, 0, vh);
    skyBg.addColorStop(0, '#0048e8');
    skyBg.addColorStop(0.45, '#0ea5e9');
    skyBg.addColorStop(0.68, '#bae6fd');
    skyBg.addColorStop(0.78, '#f59e0b');
    skyBg.addColorStop(1, '#92400e');
    ctx.fillStyle = skyBg;
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;
    ctx.translate(offsetX + sx, offsetY + sy);
    ctx.scale(scale, scale);

    drawSkyBackdrop();
    drawSun();
    drawClouds();
    drawIslandsAndBoat();
    drawOcean();
    drawPalm(54, GROUND_Y, 1);
    drawPalm(W - 54, GROUND_Y, -1);
    drawSandLayer();
    drawCourtProps();

    if (screen !== 'menu') {
      drawRetroScore(228, 168, scores[0]);
      drawRetroScore(W - 228, 168, scores[1]);
    }

    drawNet();
    drawBallShadow();
    drawPlayer(players[0]);
    drawPlayer(players[1]);
    if (ball.alive || screen === 'menu') drawBall();

    drawParticles();
    drawFloatTexts();

    if (roundBannerTimer > 0 && roundBanner && screen !== 'menu') {
      const alpha = Math.min(1, roundBannerTimer * 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 44px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(roundBanner, W / 2, 148);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(roundBanner, W / 2, 148);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawSkyBackdrop() {
    const g = ctx.createLinearGradient(0, -140, 0, 360);
    g.addColorStop(0, '#003cc5');
    g.addColorStop(0.52, '#0284c7');
    g.addColorStop(0.86, '#7dd3fc');
    g.addColorStop(1, '#fef9c3');
    ctx.fillStyle = g;
    ctx.fillRect(-350, -240, W + 700, 620);
  }

  function drawSun() {
    const cx = W - 205, cy = 108;
    const halo = ctx.createRadialGradient(cx, cy, 32, cx, cy, 185);
    halo.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    halo.addColorStop(0.45, 'rgba(253, 224, 71, 0.18)');
    halo.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 185, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(worldTime * 0.16);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2.5;
    const spikes = 16;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 74 : 53;
      const a = (i / (spikes * 2)) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const disk = ctx.createRadialGradient(-14, -14, 6, 0, 0, 48);
    disk.addColorStop(0, '#ffffff');
    disk.addColorStop(0.55, '#fef08a');
    disk.addColorStop(1, '#f59e0b');
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawClouds() {
    for (let i = 0; i < 4; i++) {
      const x = ((i * 310 + worldTime * (12 + (i % 2) * 5)) % (W + 300)) - 150;
      const y = 76 + (i % 2) * 56;
      const s = 0.85 + (i % 3) * 0.18;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 7, 62, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 56, 20, 0, 0, Math.PI * 2);
      ctx.ellipse(-28, -4, 30, 17, 0, 0, Math.PI * 2);
      ctx.ellipse(24, -8, 36, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawIslandsAndBoat() {
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(140, 355);
    ctx.quadraticCurveTo(220, 312, 315, 355);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.moveTo(640, 355);
    ctx.quadraticCurveTo(735, 318, 820, 355);
    ctx.closePath();
    ctx.fill();

    const bx = ((worldTime * 11 + 190) % (W + 140)) - 70;
    const by = 348 + Math.sin(worldTime * 2.4) * 2;
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.moveTo(-14, 0); ctx.lineTo(14, 0); ctx.lineTo(9, 6); ctx.lineTo(-10, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -18); ctx.lineTo(11, -2); ctx.lineTo(0, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawOcean() {
    const seaGrad = ctx.createLinearGradient(0, 348, 0, 444);
    seaGrad.addColorStop(0, '#0032a0');
    seaGrad.addColorStop(0.55, '#0284c7');
    seaGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(-350, 348, W + 700, 98);

    for (let i = 0; i < 6; i++) {
      const sy = 356 + i * 12;
      const w = 34 + i * 16 + Math.sin(worldTime * 4 + i) * 10;
      ctx.fillStyle = `rgba(254, 240, 138, ${0.38 - i * 0.04})`;
      ctx.fillRect(W - 205 - w / 2, sy, w, 4);
    }

    const layers = [
      { y: 372, col: '#0369a1', amp: 5, spd: 2.3 },
      { y: 396, col: '#0ea5e9', amp: 6, spd: 3.1 },
      { y: 422, col: '#e0f2fe', amp: 4, spd: 3.8 }
    ];
    layers.forEach((l, idx) => {
      ctx.fillStyle = l.col;
      ctx.beginPath();
      ctx.moveTo(-350, 456);
      for (let x = -350; x <= W + 350; x += 24) {
        ctx.lineTo(x, l.y + Math.sin(x * 0.042 + worldTime * l.spd + idx * 1.6) * l.amp);
      }
      ctx.lineTo(W + 350, 456);
      ctx.closePath();
      ctx.fill();
    });
  }

  function drawSandLayer() {
    ctx.drawImage(sandTextureCanvas, -200, 434);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-350, 595, W + 700, 400);

    ctx.strokeStyle = 'rgba(255, 251, 235, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(46, GROUND_Y + 6);
    ctx.lineTo(W - 46, GROUND_Y + 6);
    ctx.stroke();

    for (const sm of scorchMarks) {
      ctx.save();
      ctx.globalAlpha = sm.alpha;
      const g = ctx.createRadialGradient(sm.x, GROUND_Y + 4, 4, sm.x, GROUND_Y + 4, sm.r);
      g.addColorStop(0, '#0f172a');
      g.addColorStop(0.55, 'rgba(30, 41, 59, 0.65)');
      g.addColorStop(1, 'rgba(30, 41, 59, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(sm.x, GROUND_Y + 5, sm.r, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCourtProps() {
    ctx.save();
    ctx.translate(128, 438);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(-10, -56);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-12, -52, 34, Math.PI * 1.05, Math.PI * 1.98);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-12, -86); ctx.lineTo(-22, -52); ctx.lineTo(-2, -52);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPalm(baseX, baseY, dir) {
    ctx.save();
    ctx.translate(baseX, baseY - 22);
    const sway = Math.sin(worldTime * 1.35 + dir) * 0.045;
    let x = 0, y = 0;
    for (let i = 0; i < 8; i++) {
      const nx = x + dir * (16 - i * 1.15) + Math.sin(sway * (i + 1)) * 7;
      const ny = y - 35;
      const g = ctx.createLinearGradient(x - 16, y, x + 16, ny);
      g.addColorStop(0, '#7c2d12');
      g.addColorStop(0.5, i % 2 === 0 ? '#d97706' : '#ea580c');
      g.addColorStop(1, '#431407');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse((x + nx) / 2, (y + ny) / 2, 22 - i * 1.4, 19, dir * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      x = nx; y = ny;
    }

    ctx.translate(x, y);
    ctx.rotate(sway);
    [[-10, 8], [8, 10], [-1, 14]].forEach(([cx, cy]) => {
      ctx.fillStyle = '#5c2d0c';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    const angles = [-0.35, 0.1, 0.58, 2.15, 2.75, 3.3, -1.0];
    angles.forEach((a, idx) => {
      ctx.save();
      ctx.rotate(a + Math.sin(worldTime * 2 + idx) * 0.03);
      ctx.fillStyle = idx % 2 === 0 ? '#15803d' : '#166534';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(68, -42, 138, 16);
      ctx.quadraticCurveTo(70, -4, 0, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(8, 2);
      ctx.quadraticCurveTo(64, -28, 118, 8);
      ctx.quadraticCurveTo(62, -9, 8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  function drawNet() {
    const wobble = Math.sin(worldTime * 42) * netShake * 0.4;
    const x = NET_X - NET_W / 2 + wobble;

    ctx.fillStyle = 'rgba(120, 53, 15, 0.35)';
    ctx.beginPath();
    ctx.ellipse(NET_X, GROUND_Y + 5, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1.6;
    for (let y = NET_TOP + 12; y < GROUND_Y - 12; y += 14) {
      ctx.beginPath();
      ctx.moveTo(x - 4, y); ctx.lineTo(x + NET_W + 4, y + 7);
      ctx.moveTo(x + NET_W + 4, y); ctx.lineTo(x - 4, y + 7);
      ctx.stroke();
    }

    const segH = 26;
    for (let y = NET_TOP; y < GROUND_Y; y += segH) {
      const h = Math.min(segH, GROUND_Y - y);
      const grad = ctx.createLinearGradient(x, y, x + NET_W, y);
      grad.addColorStop(0, '#78350f');
      grad.addColorStop(0.45, '#fbbf24');
      grad.addColorStop(0.8, '#d97706');
      grad.addColorStop(1, '#451a03');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.fillRect(x, y, NET_W, h);
      ctx.strokeRect(x, y, NET_W, h);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(x - 1, y, NET_W + 2, 3);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.fillRect(x - 3, NET_TOP, NET_W + 6, 12);
    ctx.strokeRect(x - 3, NET_TOP, NET_W + 6, 12);

    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(NET_X + wobble, NET_TOP - 2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawRetroScore(x, y, val) {
    const text = String(val).padStart(2, '0');
    ctx.save();
    ctx.font = '900 62px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 11;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeText(text, x, y);
    const g = ctx.createLinearGradient(x, y - 28, x, y + 28);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.55, '#f97316');
    g.addColorStop(1, '#dc2626');
    ctx.fillStyle = g;
    ctx.fillText(text, x, y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fffbeb';
    ctx.strokeText(text, x, y);
    ctx.restore();
  }

  function drawBallShadow() {
    if (!ball.alive && screen !== 'menu') return;
    const h = Math.max(0, GROUND_Y - ball.y);
    const k = Math.max(0.24, 1 - h / 460);
    ctx.fillStyle = `rgba(120, 53, 15, ${0.44 * k})`;
    ctx.beginPath();
    ctx.ellipse(ball.x, GROUND_Y + 4, BALL_RADIUS * k * 1.2, 7.5 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ==================== РЕНДЕР И АНИМАЦИЯ 3-СОСТОЯНИЙ СПРАЙТОВ ====================
  function drawPlayer(p) {
    const fighterKey = sideFighters[p.side] || (p.side === 0 ? 'pu' : 'z');
    const state = p.hurtTimer > 0 ? 'hurt' : (p.cheerTimer > 0 ? 'win' : 'idle');
    const spriteObj = SPRITES[fighterKey][state] || SPRITES[fighterKey].idle;

    // Тень на песке
    const h = Math.max(0, GROUND_Y - p.y);
    const sk = Math.max(0.32, 1 - h / 320);
    ctx.fillStyle = `rgba(120, 53, 15, ${0.42 * sk})`;
    ctx.beginPath();
    ctx.ellipse(p.x, GROUND_Y + 5, 34 * sk, 8 * sk, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);

    // Анимации: шаг при беге, дыхание, прыжок, радость, взрыв
    const isRunning = Math.abs(p.vx) > 30 && p.onGround;
    const runBob = isRunning ? Math.abs(Math.sin(p.runPhase)) * -8 : 0;
    const runTilt = isRunning ? Math.sin(p.runPhase) * 0.085 : 0;
    const airTilt = !p.onGround ? Math.max(-0.18, Math.min(0.18, p.vx * 0.00035)) : 0;
    const breathe = (p.onGround && !isRunning && state === 'idle') ? Math.sin(worldTime * 3.4 + p.side) * 0.024 : 0;
    const cheerHop = state === 'win' ? Math.abs(Math.sin(worldTime * 13)) * -14 : 0;
    const hurtShakeX = state === 'hurt' ? Math.sin(worldTime * 55) * 6 : 0;
    const hurtTilt = state === 'hurt' ? Math.sin(worldTime * 36) * 0.14 : 0;
    const smashPush = p.armAnim > 0.1 ? -p.armAnim * 8 : 0;

    ctx.translate(hurtShakeX, runBob + cheerHop + smashPush);
    ctx.rotate(runTilt + airTilt + hurtTilt);
    ctx.scale(p.scaleX, p.scaleY + breathe);

    // Золотое сияние при победе/смэше
    if (state === 'win') {
      const aura = ctx.createRadialGradient(0, -68, 12, 0, -68, 72);
      aura.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      aura.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -68, 72, 0, Math.PI * 2);
      ctx.fill();
    }

    if (spriteObj && spriteObj.canvas) {
      const img = spriteObj.canvas;

      if (spriteObj.sticker) {
        // Комиксная реакция facepalm (z_hurt) в круглой рамке-стикере
        const r = 56;
        const cy = -68;
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, cy, r, 0, Math.PI * 2);
        ctx.clip();
        const aspect = img.width / img.height;
        const drawH = r * 2.1;
        const drawW = drawH * aspect;
        ctx.drawImage(img, -drawW / 2, cy - drawH / 2 + 4, drawW, drawH);
        ctx.restore();

        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        // Полноразмерный спрайт с прозрачным фоном
        const targetH = (fighterKey === 'pu' && state === 'hurt') ? 102 : 134;
        const aspect = img.width / img.height;
        const drawH = targetH;
        const drawW = drawH * aspect;

        ctx.save();
        // Правый игрок слегка развёрнут к центру для динамики (в idle)
        if (p.side === 1 && state === 'idle') {
          ctx.scale(-1, 1);
        }
        ctx.drawImage(img, -drawW / 2, -drawH + 4, drawW, drawH);
        ctx.restore();
      }
    } else {
      // Фолбэк пока спрайт догружается (первые миллисекунды)
      ctx.fillStyle = p.side === 0 ? '#0284c7' : '#dc2626';
      ctx.beginPath();
      ctx.arc(0, -62, 28, 0, Math.PI * 2);
      ctx.fill();
    }

    // Эффект ударной дуги при смэше/отбитии
    if (p.armAnim > 0.25) {
      ctx.save();
      ctx.globalAlpha = p.armAnim * 0.85;
      ctx.strokeStyle = p.spikeTimer > 0.05 ? '#fef08a' : '#ffffff';
      ctx.lineWidth = p.spikeTimer > 0.05 ? 6 : 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (p.side === 0) {
        ctx.arc(10, -76, 46, -1.2, 0.35);
      } else {
        ctx.arc(-10, -76, 46, Math.PI - 0.35, Math.PI + 1.2);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Звёздочки над головой при взрыве (hurt)
    if (state === 'hurt') {
      for (let i = 0; i < 3; i++) {
        const a = worldTime * 7 + i * (Math.PI * 2 / 3);
        const sx = Math.cos(a) * 30;
        const sy = -132 + Math.sin(a) * 8;
        ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#f97316';
        ctx.font = '900 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★', sx, sy);
      }
    }

    ctx.restore();
  }

  function drawBall() {
    const cfg = MODE_CFG[gameMode];

    for (let i = 0; i < ball.trail.length; i++) {
      const tr = ball.trail[i];
      const frac = i / ball.trail.length;
      ctx.fillStyle = cfg.hasFuse
        ? (gameMode === 'turbo' ? `rgba(239, 68, 68, ${frac * 0.34})` : `rgba(251, 146, 60, ${frac * 0.28})`)
        : `rgba(255, 255, 255, ${frac * 0.28})`;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.r * frac, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(ball.x, ball.y);
    ctx.rotate(ball.rot);

    if (cfg.hasFuse) {
      const urgent = ball.fuse < 2.8 && rally > 0;
      const pulse = urgent && Math.sin(worldTime * 26) > 0;

      if (urgent || gameMode === 'turbo') {
        ctx.fillStyle = urgent ? 'rgba(239, 68, 68, 0.32)' : 'rgba(249, 115, 22, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, BALL_RADIUS + (pulse ? 10 : 5), 0, Math.PI * 2);
        ctx.fill();
      }

      const g = ctx.createRadialGradient(-9, -9, 3, 0, 0, BALL_RADIUS);
      g.addColorStop(0, pulse ? '#fca5a5' : '#94a3b8');
      g.addColorStop(0.35, pulse ? '#dc2626' : '#334155');
      g.addColorStop(1, pulse ? '#450a0a' : '#020617');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (urgent) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, -4); ctx.lineTo(2, 3); ctx.lineTo(10, -2);
        ctx.moveTo(2, 3); ctx.lineTo(-2, 12);
        ctx.stroke();
      }

      ctx.fillStyle = '#475569';
      ctx.fillRect(-8, -BALL_RADIUS - 6, 16, 9);
      ctx.strokeRect(-8, -BALL_RADIUS - 6, 16, 9);

      const frac = Math.max(0.15, Math.min(1, ball.fuse / (ball.maxFuse || 9.5)));
      const tipX = 16 * frac;
      const tipY = -BALL_RADIUS - 6 - 12 * frac;
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -BALL_RADIUS - 6);
      ctx.quadraticCurveTo(8 * frac, -BALL_RADIUS - 20 * frac, tipX, tipY);
      ctx.stroke();

      const spR = 6 + Math.sin(worldTime * 36) * 2.5;
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.arc(tipX, tipY, spR + 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(tipX, tipY, spR, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(tipX, tipY, spR * 0.45, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.ellipse(-9, -9, 7, 4.5, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (rally > 0 && screen === 'playing') {
        const ringFrac = Math.max(0, Math.min(1, ball.fuse / (ball.maxFuse || 9.5)));
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_RADIUS + 8, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = ringFrac < 0.35 ? '#ef4444' : '#facc15';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_RADIUS + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ringFrac);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2); ctx.fill();

      const segColors = ['#ef4444', '#facc15', '#0284c7'];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = segColors[i];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, BALL_RADIUS - 1, i * (Math.PI * 2 / 3), i * (Math.PI * 2 / 3) + 1.05);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      const shade = ctx.createRadialGradient(-8, -8, 2, 0, 0, BALL_RADIUS);
      shade.addColorStop(0, 'rgba(255,255,255,0.45)');
      shade.addColorStop(0.65, 'rgba(255,255,255,0)');
      shade.addColorStop(1, 'rgba(15,23,42,0.28)');
      ctx.fillStyle = shade;
      ctx.beginPath(); ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const pt of particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      if (pt.ring) {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 6 * a;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFloatTexts() {
    for (const ft of floatTexts) {
      const a = Math.min(1, (ft.life / ft.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '900 28px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  // ==================== СЕНСОРНОЕ УПРАВЛЕНИЕ ====================
  let movePointerId = null;
  function updateMoveFromClientX(clientX) {
    const rect = movePad.getBoundingClientRect();
    const isLeft = clientX < rect.left + rect.width / 2;
    input.left = isLeft;
    input.right = !isLeft;
    btnLeft.classList.toggle('pressed', isLeft);
    btnRight.classList.toggle('pressed', !isLeft);
  }

  movePad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    SFX.unlock();
    movePointerId = e.pointerId;
    try { movePad.setPointerCapture(e.pointerId); } catch (_) {}
    updateMoveFromClientX(e.clientX);
  });

  movePad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== movePointerId) return;
    e.preventDefault();
    updateMoveFromClientX(e.clientX);
  });

  function clearMove(e) {
    if (e.pointerId !== movePointerId) return;
    movePointerId = null;
    input.left = false;
    input.right = false;
    btnLeft.classList.remove('pressed');
    btnRight.classList.remove('pressed');
  }
  movePad.addEventListener('pointerup', clearMove);
  movePad.addEventListener('pointercancel', clearMove);

  function bindActionBtn(el, key) {
    const down = (e) => { e.preventDefault(); SFX.unlock(); input[key] = true; el.classList.add('pressed'); };
    const up = (e) => { e.preventDefault(); input[key] = false; el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
  bindActionBtn(btnJump, 'jump');
  bindActionBtn(btnSpike, 'spike');

  function clearAllInputs() {
    movePointerId = null;
    input.left = false;
    input.right = false;
    input.jump = false;
    input.spike = false;
    btnLeft.classList.remove('pressed');
    btnRight.classList.remove('pressed');
    btnJump.classList.remove('pressed');
    btnSpike.classList.remove('pressed');
    for (const k in keys) keys[k] = false;
  }

  window.addEventListener('blur', clearAllInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearAllInputs();
      releaseWakeLock();
    } else if (screen === 'playing' || screen === 'roundEnd') {
      requestWakeLock();
    }
  });

  // Защита от случайного зума/жестов Safari на iPhone во время игры
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

  if (rotatePill) {
    rotatePill.addEventListener('click', () => {
      rotateHintDismissed = true;
      rotatePill.classList.add('hidden');
    });
  }

  joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      joinCodeInput.blur();
      joinRoomBtn.click();
    }
  });

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    SFX.unlock();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'Escape' && (screen === 'playing' || screen === 'roundEnd')) togglePause();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  // ==================== ОБРАБОТЧИКИ МЕНЮ ====================
  document.querySelectorAll('#fighterRow .fighter-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.unlock(); SFX.click();
      document.querySelectorAll('#fighterRow .fighter-card').forEach((b) => {
        b.classList.remove('active');
        const tag = b.querySelector('.fc-tag');
        if (tag) tag.textContent = 'Выбрать';
      });
      btn.classList.add('active');
      const tag = btn.querySelector('.fc-tag');
      if (tag) tag.textContent = 'Выбран';
      chosenFighter = btn.dataset.fighter;
      updateMenuMeta();
    });
  });

  document.querySelectorAll('#modeRow .mode-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.unlock(); SFX.click();
      document.querySelectorAll('#modeRow .mode-card').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      gameMode = btn.dataset.mode;
      updateMenuMeta();
    });
  });

  document.querySelectorAll('#diffRow .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.unlock(); SFX.click();
      document.querySelectorAll('#diffRow .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      botDiff = btn.dataset.diff;
      updateMenuMeta();
    });
  });

  document.querySelectorAll('#winRow .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.unlock(); SFX.click();
      document.querySelectorAll('#winRow .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      winScore = Number(btn.dataset.win) || 5;
      updateMenuMeta();
    });
  });

  quickPlayBtn.addEventListener('click', () => {
    SFX.unlock(); SFX.click();
    gameType = 'bot';
    startNewMatch();
  });

  function switchNetTab(tab) {
    const isCreate = tab === 'create';
    tabCreate.classList.toggle('active', isCreate);
    tabJoin.classList.toggle('active', !isCreate);
    paneCreate.classList.toggle('hidden', !isCreate);
    paneJoin.classList.toggle('hidden', isCreate);
    netStatus.textContent = '';
  }

  tabCreate.addEventListener('click', () => { SFX.click(); switchNetTab('create'); });
  tabJoin.addEventListener('click', () => { SFX.click(); switchNetTab('join'); });

  openNetBtn.addEventListener('click', () => {
    SFX.unlock(); SFX.click();
    updateMenuMeta();
    menuOverlay.classList.add('hidden');
    netOverlay.classList.remove('hidden');
    switchNetTab('create');
  });

  closeNetBtn.addEventListener('click', () => {
    net.disconnect();
    netOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    roomCreatedArea.classList.add('hidden');
    netStatus.textContent = '';
  });

  createRoomBtn.addEventListener('click', () => {
    SFX.unlock(); SFX.click();
    netStatus.textContent = 'Создаём комнату…';
    net.createRoom(
      (code) => {
        netStatus.textContent = '';
        roomCodeDisplay.textContent = code;
        roomCreatedArea.classList.remove('hidden');
      },
      (err) => { netStatus.textContent = err; }
    );
  });

  function getInviteUrl(code) {
    const url = new URL(location.href);
    url.searchParams.set('room', code);
    return url.toString();
  }

  shareLinkBtn.addEventListener('click', async () => {
    const code = roomCodeDisplay.textContent;
    if (!code || code === '----') return;
    const inviteUrl = getInviteUrl(code);
    const shareText = `Залетай в zeluabobmactik 1 на 1! Код комнаты: ${code}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'zeluabobmactik', text: shareText, url: inviteUrl }); return; } catch (_) {}
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
      shareLinkBtn.textContent = '✅ Ссылка скопирована!';
      setTimeout(() => { shareLinkBtn.textContent = '📤 Отправить другу'; }, 1500);
    }
  });

  copyCodeBtn.addEventListener('click', () => {
    const code = roomCodeDisplay.textContent;
    if (navigator.clipboard && code && code !== '----') {
      navigator.clipboard.writeText(code).catch(() => {});
      copyCodeBtn.textContent = '✅ ОК';
      setTimeout(() => { copyCodeBtn.textContent = '📋 Код'; }, 1200);
    }
  });

  joinRoomBtn.addEventListener('click', () => {
    SFX.unlock(); SFX.click();
    const code = joinCodeInput.value.trim();
    netStatus.textContent = 'Подключаемся к другу…';
    net.joinRoom(code, (err) => { netStatus.textContent = err; });
  });

  menuHelpBtn.addEventListener('click', () => { SFX.click(); helpOverlay.classList.remove('hidden'); });
  closeHelpBtn.addEventListener('click', () => helpOverlay.classList.add('hidden'));
  closeHelpOkBtn.addEventListener('click', () => helpOverlay.classList.add('hidden'));

  function toggleSound() { SFX.unlock(); SFX.muted = !SFX.muted; syncMuteIcons(); }
  soundBtn.addEventListener('click', toggleSound);
  menuSoundBtn.addEventListener('click', toggleSound);

  function togglePause() {
    if (gameType === 'net') {
      pauseSub.textContent = 'Сетевой матч (идёт в реальном времени)';
      pauseRestartBtn.classList.add('hidden');
    } else {
      paused = !paused;
      pauseSub.textContent = `${MODE_CFG[gameMode].short} • Счёт ${scores[0]} : ${scores[1]}`;
      pauseRestartBtn.classList.remove('hidden');
    }
    pauseOverlay.classList.toggle('hidden');
  }

  pauseBtn.addEventListener('click', () => { SFX.click(); togglePause(); });
  resumeBtn.addEventListener('click', () => { SFX.click(); paused = false; pauseOverlay.classList.add('hidden'); });
  pauseRestartBtn.addEventListener('click', () => { SFX.click(); startNewMatch(); });
  pauseMenuBtn.addEventListener('click', () => { SFX.click(); returnToMenu(); });

  readyConfirmBtn.addEventListener('click', () => {
    SFX.unlock(); SFX.click();
    if (readyCountdownEnd > 0) return;
    readyStates[localSide] = !readyStates[localSide];
    renderReadyLobby();
    sendReadyState();
    checkBothReady();
  });

  readyLeaveBtn.addEventListener('click', () => {
    SFX.click();
    returnToMenu();
  });

  endMenuBtn.addEventListener('click', () => { SFX.click(); returnToMenu(); });
  rematchBtn.addEventListener('click', () => {
    SFX.unlock(); SFX.click();
    if (gameType === 'net') {
      openReadyLobby(true);
    } else {
      startNewMatch();
    }
  });

  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom && /^[A-Za-z0-9]{4}$/.test(urlRoom.trim())) {
    const clean = urlRoom.trim().toUpperCase();
    menuOverlay.classList.add('hidden');
    netOverlay.classList.remove('hidden');
    switchNetTab('join');
    joinCodeInput.value = clean;
    netStatus.textContent = `Найдена ссылка на комнату ${clean}. Нажми «Войти»!`;
  }

  updateMenuMeta();
  syncMuteIcons();
  requestAnimationFrame(loop);
})();
