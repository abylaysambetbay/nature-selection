// Natural Selection Simulator (browser)
// - index.html provides markup
// - style.css provides styles
// - This file implements game logic and canvas rendering.
//
// Place optional images (same folder):
//   oak.png, birch.png, black_moth.png, white_moth.png
//
// Behavior mirrors the original Python/Pygame version:
// - Menu -> Mode selection -> Simulation -> Results
// - Click moths to remove them; timer and remaining count displayed
// - Day/Night applies corner shading (vignette) to background and moth sprites
// - If PNG assets present they are used; otherwise procedural backgrounds and simple shapes

(() => {
  // --- Utilities ---
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // DOM elements
  const screens = {
    menu: $('#screen-menu'),
    refs: $('#screen-refs'),
    mode: $('#screen-mode'),
    sim: $('#screen-sim'),
    results: $('#screen-results'),
  };

  const btnStart = $('#btn-start');
  const btnRefs = $('#btn-refs');
  const btnModeStart = $('#btn-mode-start');
  const btnDay = $('#btn-day');
  const btnNight = $('#btn-night');
  const btnOak = $('#btn-oak');
  const btnBirch = $('#btn-birch');
  const cardDark = $('#card-dark');
  const cardWhite = $('#card-white');
  const topCanvas = $('#sim-canvas');
  const ctx = topCanvas.getContext('2d');

  const pillTimer = $('#pill-timer');
  const pillRemaining = $('#pill-remaining');
  const simOakBtn = $('#sim-oak');
  const simBirchBtn = $('#sim-birch');
  const refsList = $('#refs-list');
  const btnRestart = $('#btn-restart');

  // Back buttons (multiple)
  document.querySelectorAll('[data-action="back"]').forEach(b => {
    b.addEventListener('click', () => showScreen('menu'));
  });

  // Game state (mirrors Python)
  let state = 'menu';
  let selectedMothType = null; // 'dark' or 'white'
  let dayMode = 'Day'; // 'Day' or 'Night'
  let barkStyle = 'oak'; // 'oak' or 'birch'
  let moths = [];
  let simStart = null;
  let simEnd = null;
  let numMoths = 8; // default (Python default)
  let assets = {
    oak: null,
    birch: null,
    black: null,
    white: null,
  };
  let assetsLoaded = false;

  // --- References content ---
  const REFERENCES = [
    { title: "Natural Selection and Peppered Moths", desc: "Case study demonstrating industrial melanism and selective predation.", source: "textbook" },
    { title: "Camouflage in Nature", desc: "Overview of background matching and disruptive coloration.", source: "educational website" },
    { title: "Predator-Prey Interactions", desc: "How visual predators influence prey coloration over generations.", source: "academic article" },
    { title: "Measuring Survival Rates", desc: "Experimental methods for quantifying survival in ecological studies.", source: "lab manual" },
  ];

  function populateReferences() {
    refsList.innerHTML = '';
    REFERENCES.forEach(ref => {
      const card = document.createElement('div');
      card.className = 'ref-card';
      const accent = document.createElement('div');
      accent.className = 'ref-accent';
      const meta = document.createElement('div');
      meta.className = 'ref-meta';
      const title = document.createElement('h4');
      title.className = 'ref-title';
      title.textContent = ref.title;
      const desc = document.createElement('p');
      desc.className = 'ref-desc';
      desc.textContent = ref.desc;
      const source = document.createElement('div');
      source.className = 'ref-source';
      source.textContent = ref.source;
      meta.appendChild(title);
      meta.appendChild(desc);
      card.appendChild(accent);
      card.appendChild(meta);
      card.appendChild(source);
      refsList.appendChild(card);
    });
  }

  // --- Asset loading (attempt to load PNGs if present) ---
  function tryLoadImage(path) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = path;
    });
  }

  async function loadAssets() {
    // files in same folder
    const [oak, birch, black, white] = await Promise.all([
      tryLoadImage('oak.png'),
      tryLoadImage('birch.png'),
      tryLoadImage('black_moth.png'),
      tryLoadImage('white_moth.png'),
    ]);
    assets.oak = oak;
    assets.birch = birch;
    assets.black = black;
    assets.white = white;
    assetsLoaded = true;
    console.log('Assets loaded', {
      oak: !!oak, birch: !!birch, black: !!black, white: !!white
    });
  }

  // --- Screen handling ---
  function showScreen(name) {
    state = name;
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');

    // some screens need init
    if (name === 'refs') {
      // focus to allow wheel scroll
      refsList.focus();
    }
    if (name === 'sim') {
      // start or resume simulation drawing loop
      requestAnimationFrame(tick);
    }
  }

  // --- Mode selection UI handlers ---
  function clearModeSelection() {
    selectedMothType = null;
    cardDark.classList.remove('selected');
    cardWhite.classList.remove('selected');
    $('#mode-extra').classList.add('hidden');
  }

  function updateModeExtraVisibility() {
    if (selectedMothType) {
      $('#mode-extra').classList.remove('hidden');
      // set pill states
      btnDay.classList.toggle('active', dayMode === 'Day');
      btnNight.classList.toggle('active', dayMode === 'Night');
      btnOak.classList.toggle('active', barkStyle === 'oak');
      btnBirch.classList.toggle('active', barkStyle === 'birch');
    } else {
      $('#mode-extra').classList.add('hidden');
    }
  }

  cardDark.addEventListener('click', () => {
    selectedMothType = 'dark';
    cardDark.classList.add('selected');
    cardWhite.classList.remove('selected');
    updateModeExtraVisibility();
  });
  cardWhite.addEventListener('click', () => {
    selectedMothType = 'white';
    cardWhite.classList.add('selected');
    cardDark.classList.remove('selected');
    updateModeExtraVisibility();
  });

  btnDay.addEventListener('click', () => { dayMode = 'Day'; updateModeExtraVisibility(); });
  btnNight.addEventListener('click', () => { dayMode = 'Night'; updateModeExtraVisibility(); });
  btnOak.addEventListener('click', () => { barkStyle = 'oak'; updateModeExtraVisibility(); });
  btnBirch.addEventListener('click', () => { barkStyle = 'birch'; updateModeExtraVisibility(); });

  // --- Simulation objects ---
  class Moth {
    constructor(x, y, type, sprite) {
      this.x = x;
      this.y = y;
      this.type = type; // 'dark' | 'white'
      this.alive = true;
      this.baseSize = randInt(22, 34);
      this.rotation = (Math.random() * 40) - 20; // degrees
      this.sprite = sprite || null;
      this.spriteScaledCache = null; // lazy
      this.spriteDay = null;
      this.spriteNight = null;
    }

    getRect() {
      if (this.spriteScaledCache) {
        const w = this.spriteScaledCache.width;
        const h = this.spriteScaledCache.height;
        return { x: this.x - w/2, y: this.y - h/2, w, h };
      } else {
        const s = this.baseSize;
        return { x: this.x - s, y: this.y - s, w: s*2, h: s*1.4 };
      }
    }

    ensureSpriteScaled() {
      if (!this.sprite || this.spriteScaledCache) return;
      // scale sprite so max dimension ~ baseSize*2
      const iw = this.sprite.width, ih = this.sprite.height;
      const scale = (this.baseSize*2) / Math.max(iw, ih);
      const w = Math.max(10, Math.round(iw * scale));
      const h = Math.max(10, Math.round(ih * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const c = canvas.getContext('2d');
      c.drawImage(this.sprite, 0, 0, w, h);
      this.spriteScaledCache = canvas;
      // Precreate tinted/day/night variants using corner shading
      this.spriteNight = createCornerShadedCanvas(this.spriteScaledCache, 'Night');
      this.spriteDay = createCornerShadedCanvas(this.spriteScaledCache, 'Day');
    }

    draw(c) {
      if (!this.alive) return;
      if (this.sprite) {
        this.ensureSpriteScaled();
        const img = (dayMode === 'Day') ? this.spriteDay || this.spriteScaledCache : this.spriteNight || this.spriteScaledCache;
        c.save();
        c.translate(this.x, this.y);
        c.rotate(this.rotation * Math.PI / 180);
        c.drawImage(img, -img.width/2, -img.height/2);
        c.restore();
      } else {
        // fallback drawn moth: ellipse body + simple antennae
        const rect = this.getRect();
        c.save();
        c.translate(rect.x + rect.w/2, rect.y + rect.h/2);
        c.rotate(this.rotation * Math.PI / 180);
        // outline
        c.fillStyle = (this.type === 'dark') ? '#0a0a0a' : '#bebebe';
        c.beginPath();
        c.ellipse(0, 0, rect.w/2, rect.h/2, 0, 0, Math.PI*2);
        c.fill();
        // inner
        c.fillStyle = (this.type === 'dark') ? '#1e1e1e' : '#f0f0f0';
        c.beginPath();
        c.ellipse(0, 0, rect.w/2 - 4, rect.h/2 - 3, 0, 0, Math.PI*2);
        c.fill();
        // antennae
        c.strokeStyle = 'rgba(120,125,120,0.9)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(0, -rect.h/4);
        c.lineTo(-6, -rect.h/2);
        c.moveTo(0, -rect.h/4);
        c.lineTo(6, -rect.h/2);
        c.stroke();
        c.restore();
      }
    }

    clicked(px, py) {
      if (!this.alive) return false;
      const r = this.getRect();
      if (this.sprite) {
        // rect collision
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
          this.alive = false;
          return true;
        }
        return false;
      } else {
        // ellipse hit test centered at this.x,this.y
        const dx = px - this.x;
        const dy = py - this.y;
        const rx = this.baseSize;
        const ry = this.baseSize * 0.7;
        if ((dx*dx)/(rx*rx) + (dy*dy)/(ry*ry) <= 1) {
          this.alive = false;
          return true;
        }
        return false;
      }
    }
  }

  // --- Helpers: drawing backgrounds and corner shading ---
  function randInt(a,b){ return Math.floor(Math.random()*(b-a+1))+a; }

  function drawOakPattern(c, w, h) {
    // dark brown base with vertical streaks (fast)
    c.fillStyle = '#4f321f';
    c.fillRect(0,0,w,h);
    // vertical streaks
    for (let i=0;i<800;i++){
      const x = Math.random()*w;
      const y = Math.random()*h;
      const len = 10 + Math.random()*60;
      c.fillStyle = `rgba(30,20,10,${0.03 + Math.random()*0.09})`;
      c.fillRect(x, y, 2, len);
    }
    // subtle speckling
    for (let i=0;i<1000;i++){
      const x = Math.floor(Math.random()*w);
      const y = Math.floor(Math.random()*h);
      const dark = Math.random()*30;
      c.fillStyle = `rgba(${30-dark},${20-dark},${10-dark},0.06)`;
      c.fillRect(x,y,1,1);
    }
  }

  function drawBirchPattern(c, w, h) {
    c.fillStyle = '#ebe7de';
    c.fillRect(0,0,w,h);
    // horizontal lenticels/lines
    for (let i=0;i<300;i++){
      const x = Math.random()*w;
      const y = Math.random()*h;
      const len = 20 + Math.random()*70;
      const thickness = 1 + Math.floor(Math.random()*3);
      c.strokeStyle = 'rgba(150,135,120,0.6)';
      c.lineWidth = thickness;
      c.beginPath();
      c.moveTo(x,y);
      c.lineTo(Math.min(w, x+len), y + (Math.random()*4 -2));
      c.stroke();
    }
    // spots
    for (let i=0;i<600;i++){
      const x = Math.random()*w;
      const y = Math.random()*h;
      c.fillStyle = 'rgba(200,190,175,0.5)';
      c.fillRect(x,y,1,1);
    }
  }

  // Create a corner-shaded copy of a source canvas/image
function createCornerShadedCanvas(src, mode) {
    if (mode === 'Day') return src; // leave as-is

    if (mode === 'Night') {
        const w = src.width || src.naturalWidth;
        const h = src.height || src.naturalHeight;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');

        // draw original image
        ctx.drawImage(src, 0, 0, w, h);

        // get image data
        const imageData = ctx.getImageData(0,0,w,h);
        const data = imageData.data;

        const darkFactor = 0.3; // super dark

        // darken only non-transparent pixels
        for (let i=0; i<data.length; i+=4){
            const alpha = data[i+3];
            if(alpha > 0){ // only visible pixels
                data[i] = data[i]*darkFactor;   // red
                data[i+1] = data[i+1]*darkFactor; // green
                data[i+2] = data[i+2]*darkFactor; // blue
            }
        }

        ctx.putImageData(imageData, 0, 0);
        return c;
    }
}

  // create a background surface (canvas) sized to the canvas drawing area
  function getBackgroundSurface(style, mode, w, h) {
    // If image assets present, use scaled image; otherwise draw procedural
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const c = off.getContext('2d');

    const srcImg = (style === 'oak') ? assets.oak : assets.birch;
    if (srcImg) {
      // scale image to fill canvas
      c.drawImage(srcImg, 0, 0, w, h);
    } else {
      if (style === 'oak') drawOakPattern(c, w, h);
      else drawBirchPattern(c, w, h);
    }

    // apply corner shade (day -> lighter corners; night -> darker corners)
    const shaded = createCornerShadedCanvas(off, mode);
    return shaded;
  }

  // --- Simulation management (start, prepare, counting) ---
  function spriteForType(type) {
    return (type === 'dark') ? assets.black : assets.white;
  }

  function prepareSimulation(mothType, dayChoice, barkChoice, count = numMoths) {
    selectedMothType = mothType;
    dayMode = dayChoice;
    barkStyle = barkChoice;
    // clamp to original Python behavior: max(5, min(12, count))
    const clamped = Math.max(5, Math.min(12, count));
    numMoths = clamped;
    moths = [];
    const margin = 20;
    const canvasRect = topCanvas.getBoundingClientRect();
    // Simulation drawing uses canvas internal size
    const simW = topCanvas.width;
    const simH = topCanvas.height;
    const sprite = spriteForType(mothType);
    for (let i=0;i<numMoths;i++){
      // place avoiding top bar region visually (top bar height ~100px in original)
      const x = randInt(margin + 60, simW - margin - 60);
      const y = randInt(140, simH - 60);
      moths.push(new Moth(x, y, mothType, sprite));
    }
    simStart = performance.now();
    simEnd = null;
  }

  function countRemainingMoths() {
    // returns number alive
    return moths.reduce((acc,m) => acc + (m.alive ? 1 : 0), 0);
  }

  // --- Input handling for simulation canvas ---
  function canvasToLocalCoords(evt) {
    const rect = topCanvas.getBoundingClientRect();
    const clientX = (evt.touches ? evt.touches[0].clientX : evt.clientX);
    const clientY = (evt.touches ? evt.touches[0].clientY : evt.clientY);
    // map to canvas coordinate space (canvas may scale with CSS)
    const scaleX = topCanvas.width / rect.width;
    const scaleY = topCanvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  topCanvas.addEventListener('mouseup', (evt) => {
    if (state !== 'sim') return;
    const pos = canvasToLocalCoords(evt);
    // check back button area or other UI? Back is regular DOM button, not canvas.
    for (const m of moths) {
      if (m.clicked(pos.x, pos.y)) {
        // update remaining
        const remaining = countRemainingMoths();
        updatePills(remaining);
        if (remaining === 0) {
          simEnd = performance.now();
          showResults();
        }
        break;
      }
    }
  });

  // support touch
  topCanvas.addEventListener('touchend', (evt) => {
    if (state !== 'sim') return;
    const pos = canvasToLocalCoords(evt);
    for (const m of moths) {
      if (m.clicked(pos.x, pos.y)) {
        const remaining = countRemainingMoths();
        updatePills(remaining);
        if (remaining === 0) {
          simEnd = performance.now();
          showResults();
        }
        break;
      }
    }
    evt.preventDefault();
  }, { passive: false });

  // --- UI actions wiring ---
  btnStart.addEventListener('click', () => {
    clearModeSelection();
    updateModeExtraVisibility();
    showScreen('mode');
  });
  btnRefs.addEventListener('click', () => {
    populateReferences();
    showScreen('refs');
  });
  btnModeStart.addEventListener('click', () => {
    if (!selectedMothType) {
      alert('Please choose a moth type first (Dark or White).');
      return;
    }
    prepareSimulation(selectedMothType, dayMode, barkStyle, numMoths);
    updatePills(countRemainingMoths());
    showScreen('sim');
  });

  simOakBtn.addEventListener('click', () => {
    barkStyle = 'oak';
    // refresh immediately
    drawOnce();
  });
  simBirchBtn.addEventListener('click', () => {
    barkStyle = 'birch';
    drawOnce();
  });

  btnRestart.addEventListener('click', () => {
    // restart preserve selection
    prepareSimulation(selectedMothType || 'dark', dayMode, barkStyle, numMoths);
    updatePills(countRemainingMoths());
    showScreen('sim');
  });

  // allow keyboard ESC to go to menu
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Escape') {
      // clear selection and go to menu
      selectedMothType = null;
      updateModeExtraVisibility();
      showScreen('menu');
    }
  });

  // Update pill text
  function updatePills(remaining) {
    const elapsed = simStart ? Math.floor((performance.now() - simStart)/1000) : 0;
    pillTimer.textContent = `Timer: ${elapsed}s`;
    pillRemaining.textContent = `Remaining moths: ${remaining}`;
  }

  // --- Rendering loop ---
  // We'll cache the generated background per (style, mode, width, height)
  const bgCache = new Map();

  function getBgCacheKey(style, mode, w, h) {
    return `${style}|${mode}|${w}x${h}`;
  }

  function getBackgroundCanvas(style, mode, w, h) {
    const key = getBgCacheKey(style, mode, w, h);
    if (bgCache.has(key)) return bgCache.get(key);
    const bg = getBackgroundSurface(style, mode, w, h);
    bgCache.set(key, bg);
    return bg;
  }

  // draw once (for immediate changes)
  function drawOnce() {
    // draw background, then moths
    const w = topCanvas.width;
    const h = topCanvas.height;
    // Clear top
    ctx.clearRect(0,0,w,h);
    // Top bar area (we render only below top bar; top bar is DOM)
    // Draw background area (starting at y=0 inside canvas, but our top bar in DOM is 100px above canvas top)
    const bg = getBackgroundCanvas(barkStyle, dayMode, w, h);
    ctx.drawImage(bg, 0, 0, w, h);

    // Draw moths
    for (const m of moths) {
      m.draw(ctx);
    }
  }

  // tick updates timer and draws animation frames while in sim
  function tick() {
    if (state !== 'sim') return;
    const now = performance.now();
    // update timer pill
    const elapsed = simStart ? Math.floor((now - simStart)/1000) : 0;
    pillTimer.textContent = `Timer: ${elapsed}s`;
    pillRemaining.textContent = `Remaining moths: ${countRemainingMoths()}`;

    // render
    drawOnce();

    // continue loop
    requestAnimationFrame(tick);
  }

  function showResults() {
    // compute total seconds
    const total = simEnd && simStart ? Math.floor((simEnd - simStart)/1000) : Math.floor((performance.now()-simStart)/1000);
    $('#results-time').textContent = `Total time taken: ${total} s`;
    showScreen('results');
  }

  // --- Initialization ---
  // Canvas internal size: keep aspect similar to python (1000x600 drawing area)
  function initCanvasSize() {
    // we'll use fixed internal size to keep placement stable
    topCanvas.width = 1000;
    topCanvas.height = 600;
    // CSS will scale as needed (canvas element styled to width:100%)
  }

  // perform asset load and initial setup
  (async function init() {
    populateReferences();
    await loadAssets();
    initCanvasSize();
    // assign initial UI state
    clearModeSelection();
    updateModeExtraVisibility();
    showScreen('menu');

    // Pre-generate a sample simulation so assets are scaled nicely if user goes straight to sim
    // (Original Python prepared a default simulation on start)
    prepareSimulation('dark', 'Day', 'oak', numMoths);
    // but keep user in menu until start
  })();

  // Expose countRemainingMoths for debugging if needed
  window.countRemainingMoths = countRemainingMoths;

})();