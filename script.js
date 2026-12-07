/* ==========================================================
   Klyro – landningssida
   ========================================================== */

/* ---------- KONFIGURATION: byt här när länkarna finns ---------- */
const CONFIG = {
  // Klyro – Näringskoll i App Store (öppnas i användarens lands-butik)
  appStoreUrl: 'https://apps.apple.com/app/id6757339595',
  // QR-koden leder till samma App Store-sida
  qrUrl: 'https://apps.apple.com/app/id6757339595',
};

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ==========================================================
   QR-kodgenerator (byte-läge, felkorrigering M, version 1–10)
   ========================================================== */
const QR = (() => {
  const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  const BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const FORMAT_M = 0; // L=1, M=0, Q=3, H=2

  const gfMul = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  };
  const rsDivisor = (degree) => {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return r;
  };
  const rsRemainder = (data, divisor) => {
    const r = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ r.shift();
      r.push(0);
      divisor.forEach((coef, i) => { r[i] ^= gfMul(coef, factor); });
    }
    return r;
  };
  const rawModules = (ver) => {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  };
  const dataCodewords = (ver) => Math.floor(rawModules(ver) / 8) - ECC_M[ver] * BLOCKS_M[ver];
  const alignPositions = (ver) => {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const size = ver * 4 + 17;
    const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const r = [6];
    for (let pos = size - 7; r.length < n; pos -= step) r.splice(1, 0, pos);
    return r;
  };

  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let ver = 1;
    for (; ver <= 10; ver++) {
      const need = 4 + (ver < 10 ? 8 : 16) + bytes.length * 8;
      if (need <= dataCodewords(ver) * 8) break;
    }
    if (ver > 10) throw new Error('För lång text för QR-koden');

    // Databitar
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(0b0100, 4);
    put(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    const cap = dataCodewords(ver) * 8;
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // Felkorrigering + interfoliering
    const numBlocks = BLOCKS_M[ver];
    const eccLen = ECC_M[ver];
    const raw = Math.floor(rawModules(ver) / 8);
    const numShort = numBlocks - (raw % numBlocks);
    const shortLen = Math.floor(raw / numBlocks);
    const div = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((b, j) => {
        if (i !== shortLen - eccLen || j >= numShort) all.push(b[i]);
      });
    }

    // Matris
    const size = ver * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, v) => { mod[y][x] = v; fn[y][x] = true; };

    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const ap = alignPositions(ver);
    const last = ap.length - 1;
    ap.forEach((ax, i) => ap.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
        set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));

    const drawFormat = (mask) => {
      const d = (FORMAT_M << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((d << 10) | rem) ^ 0x5412;
      const g = (i) => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, g(i));
      set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
      set(8, size - 8, true);
    };
    drawFormat(0); // reserverar ytan

    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const b = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const v = ((b >>> i) & 1) === 1;
        const a = size - 11 + (i % 3), c = Math.floor(i / 3);
        set(a, c, v); set(c, a, v);
      }
    }

    // Placera kodord
    let bi = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const up = ((right + 1) & 2) === 0;
          const y = up ? size - 1 - vert : vert;
          if (!fn[y][x] && bi < all.length * 8) {
            mod[y][x] = ((all[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1;
            bi++;
          }
        }
      }
    }

    // Välj mask med lägst straffpoäng
    const maskFn = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
        if (!fn[y][x] && maskFn[m](x, y)) mod[y][x] = !mod[y][x];
    };
    const penalty = () => {
      let p = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (let a = 0; a < size; a++) {
          let run = 1;
          for (let b = 1; b < size; b++) {
            const cur = pass ? mod[b][a] : mod[a][b];
            const prev = pass ? mod[b - 1][a] : mod[a][b - 1];
            if (cur === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; }
            else run = 1;
          }
        }
      }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
        const c = mod[y][x];
        if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3;
      }
      let dark = 0;
      mod.forEach((r) => r.forEach((v) => { if (v) dark++; }));
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    };
    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      const p = penalty();
      if (p < bestP) { bestP = p; best = m; }
      applyMask(m);
    }
    applyMask(best); drawFormat(best);
    return mod;
  }

  function toSvg(svg, text) {
    const m = encode(text);
    const n = m.length, q = 2;
    svg.setAttribute('viewBox', `${-q} ${-q} ${n + q * 2} ${n + q * 2}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    // Lämna mitten fri för loggan (felkorrigering M klarar en liten yta)
    let html = `<rect x="${-q}" y="${-q}" width="${n + q * 2}" height="${n + q * 2}" fill="#fff"/>`;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
      if (m[y][x]) html += `<rect class="m" x="${x}" y="${y}" width="1.02" height="1.02"/>`;
    svg.innerHTML = html;
    return n;
  }
  return { encode, toSvg };
})();

/* ---------- QR + butikslänkar ---------- */
(() => {
  const url = CONFIG.qrUrl || CONFIG.appStoreUrl;
  document.querySelectorAll('.js-qr').forEach((svg) => {
    const n = QR.toSvg(svg, url);
    // Dölj logga på små koder där den skulle täcka för mycket
    if (n < 29) svg.parentElement.querySelector('.qr-card__logo').style.display = 'none';
  });
  document.getElementById('qrHero').href = CONFIG.appStoreUrl;
  const store = document.getElementById('appStoreBtn');
  store.href = CONFIG.appStoreUrl;
  store.target = '_blank';
  store.rel = 'noopener';
  document.querySelectorAll('.js-appstore').forEach((a) => { a.href = CONFIG.appStoreUrl; });
})();

/* ---------- Mjuk scroll till sektioner ---------- */
(() => {
  const ease = (t) => 1 - Math.pow(1 - t, 4); // mjuk inbromsning
  let anim = null;
  const scrollToY = (to) => {
    if (anim) cancelAnimationFrame(anim);
    const from = window.scrollY;
    const dist = to - from;
    if (reduceMotion || Math.abs(dist) < 2) { window.scrollTo(0, to); return; }
    const dur = Math.min(1400, Math.max(600, Math.abs(dist) * 0.35));
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / dur);
      window.scrollTo(0, from + dist * ease(k));
      if (k < 1) anim = requestAnimationFrame(step);
      else anim = null;
    };
    anim = requestAnimationFrame(step);
  };
  // Avbryt animationen om användaren själv scrollar
  ['wheel', 'touchstart', 'keydown'].forEach((ev) =>
    window.addEventListener(ev, () => { if (anim) { cancelAnimationFrame(anim); anim = null; } }, { passive: true }));

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const id = a.getAttribute('href');
    if (id === '#') return;
    const target = id === '#top' ? document.body : document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    const navH = document.getElementById('nav').offsetHeight;
    const y = id === '#top' ? 0 : target.getBoundingClientRect().top + window.scrollY - navH - 8;
    scrollToY(Math.max(0, y));
    history.pushState(null, '', id);
  });
})();

/* ---------- År i sidfot ---------- */
document.getElementById('year').textContent = new Date().getFullYear();

/* ---------- Nav vid scroll ---------- */
const nav = document.getElementById('nav');
const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 12);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });

/* ---------- Reveal med förskjutning ---------- */
(() => {
  // Ge syskon-element stegvis fördröjning (100 ms)
  const groups = new Map();
  document.querySelectorAll('.reveal').forEach((el) => {
    const p = el.parentElement;
    const i = groups.get(p) || 0;
    el.style.setProperty('--i', i);
    groups.set(p, i + 1);
  });

  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      if (e.target.classList.contains('q')) {
        setTimeout(() => e.target.classList.add('is-done'), reduceMotion ? 0 : 500);
      }
      if (e.target.dataset.count !== undefined) tick(e.target);
      io.unobserve(e.target);
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -40px 0px' });

  document.querySelectorAll('.reveal, .steps, [data-count]').forEach((el) => io.observe(el));

  // Siffror som tickar
  function tick(el) {
    const to = +el.dataset.count;
    if (reduceMotion) { el.textContent = to; return; }
    const start = performance.now(), dur = 900;
    const step = (t) => {
      const k = Math.min(1, (t - start) / dur);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
})();

/* ---------- Kort som lutar efter muspekaren ---------- */
(() => {
  if (reduceMotion || !matchMedia('(hover: hover)').matches) return;
  const hero = document.getElementById('qrHero');
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--qy', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
    hero.style.setProperty('--qx', `${-((e.clientY - r.top) / r.height - 0.5) * 12}deg`);
  });
  hero.addEventListener('pointerleave', () => {
    hero.style.setProperty('--qy', '0deg');
    hero.style.setProperty('--qx', '0deg');
  });

  const card = document.getElementById('qrCard');
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--qy', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
    card.style.setProperty('--qx', `${-((e.clientY - r.top) / r.height - 0.5) * 12}deg`);
  });
  const founder = document.getElementById('founder');
  founder.addEventListener('pointermove', (e) => {
    const r = founder.getBoundingClientRect();
    founder.style.setProperty('--fy', `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`);
    founder.style.setProperty('--fx', `${-((e.clientY - r.top) / r.height - 0.5) * 10}deg`);
  });
  founder.addEventListener('pointerleave', () => {
    founder.style.setProperty('--fy', '0deg');
    founder.style.setProperty('--fx', '0deg');
  });
  card.addEventListener('pointerleave', () => {
    card.style.setProperty('--qy', '0deg');
    card.style.setProperty('--qx', '0deg');
  });
})();

/* ---------- Flikväxlare ---------- */
(() => {
  const seg = document.querySelector('.segmented');
  const marker = seg.querySelector('.segmented__marker');
  const tabs = [...seg.querySelectorAll('button')];
  const screens = document.querySelectorAll('.screen');
  const points = document.querySelectorAll('.app__points li');

  const place = (btn) => {
    marker.style.width = btn.offsetWidth + 'px';
    marker.style.transform = `translateX(${btn.offsetLeft - 5}px)`;
  };
  const select = (btn) => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t === btn)));
    const key = btn.dataset.tab;
    screens.forEach((s) => s.classList.toggle('is-active', s.dataset.screen === key));
    points.forEach((p) => p.classList.toggle('is-on', p.dataset.for === key));
    place(btn);
  };
  tabs.forEach((t) => t.addEventListener('click', () => select(t)));
  seg.addEventListener('keydown', (e) => {
    const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      select(n); n.focus();
    }
  });
  window.addEventListener('resize', () => place(tabs.find((t) => t.getAttribute('aria-selected') === 'true')));
  requestAnimationFrame(() => select(tabs[0]));
})();

/* ---------- Demo: Veckan ---------- */
(() => {
  const days = ['Mån', 'Tis', 'Ons', 'Tors', 'Fre', 'Lör', 'Sön'];
  const pool = [
    ['Ugnsbakad lax', 'potatis, citron och dill'],
    ['Kycklinggryta', 'med ris och grönsaker'],
    ['Linssoppa', 'med morötter och bröd'],
    ['Tacos', 'med bönor och färska grönsaker'],
    ['Pasta med tomatsås', 'och rostad paprika'],
    ['Köttbullar', 'potatismos och lingon'],
    ['Grönsakssoppa', 'med kikärtor'],
    ['Fiskgratäng', 'med broccoli'],
    ['Omelett', 'med spenat och sallad'],
    ['Wok', 'med nudlar och grönsaker'],
    ['Ugnsrostad kyckling', 'med rotfrukter'],
    ['Halloumisallad', 'med quinoa'],
  ];
  const ul = document.getElementById('week');
  const current = [0, 1, 2, 3, 4, 5, 6];
  let next = 7;
  const today = 0;
  const swapIcon = '<svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>';

  days.forEach((d, i) => {
    const li = document.createElement('li');
    li.className = 'day' + (i === today ? ' is-today' : '');
    li.innerHTML = `<span class="day__d">${d}</span>
      <span class="day__name"><span>${pool[current[i]][0]}<small>${pool[current[i]][1]}</small></span></span>
      <button class="swap" type="button" aria-label="Byt middag på ${d}">${swapIcon}</button>`;
    li.querySelector('.swap').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      current[i] = next % pool.length;
      next++;
      // undvik dubletter
      while (current.filter((c) => c === current[i]).length > 1) { current[i] = next % pool.length; next++; }
      const name = li.querySelector('.day__name');
      name.innerHTML = `<span class="flip">${pool[current[i]][0]}<small>${pool[current[i]][1]}</small></span>`;
      btn.classList.toggle('spin');
      li.classList.remove('is-today');
    });
    ul.appendChild(li);
  });
})();

/* ---------- Demo: Inköpslista ---------- */
(() => {
  const items = [
    ['Laxfilé', '4 st'], ['Potatis', '1 kg'], ['Citron', '2 st'], ['Dill', '1 kruka'],
    ['Kycklingfilé', '600 g'], ['Ris', '1 paket'], ['Röda linser', '500 g'], ['Morötter', '1 kg'],
  ];
  const ul = document.getElementById('list');
  const meter = document.getElementById('listMeter');
  const count = document.getElementById('listCount');
  document.getElementById('listTotal').textContent = items.length;
  const undo = document.getElementById('undo');
  const undoText = document.getElementById('undoText');
  const basket = document.querySelector('.basket');
  const drop = document.getElementById('basketDrop');
  let lastLi = null, undoTimer;

  const update = () => {
    const done = ul.querySelectorAll('.is-done').length;
    count.textContent = done;
    meter.style.width = (done / items.length) * 100 + '%';
  };

  items.forEach(([name, qty]) => {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="item" aria-pressed="false">
      <span class="item__box"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
      <span class="item__label">${name}</span><small>${qty}</small></button>`;
    const btn = li.firstElementChild;
    btn.addEventListener('click', () => {
      const on = !btn.classList.contains('is-done');
      btn.classList.toggle('is-done', on);
      btn.setAttribute('aria-pressed', String(on));
      update();
      if (on) {
        if (!reduceMotion) {
          const f = document.createElement('span');
          f.className = 'fall';
          drop.appendChild(f);
          setTimeout(() => { f.remove(); basket.classList.remove('bump'); void basket.offsetWidth; basket.classList.add('bump'); }, 650);
        }
        lastLi = btn;
        undoText.textContent = `${name} i korgen`;
        undo.classList.add('is-up');
        clearTimeout(undoTimer);
        undoTimer = setTimeout(() => undo.classList.remove('is-up'), 3200);
      }
    });
    ul.appendChild(li);
  });

  document.getElementById('undoBtn').addEventListener('click', () => {
    if (lastLi) {
      lastLi.classList.remove('is-done');
      lastLi.setAttribute('aria-pressed', 'false');
      update();
    }
    undo.classList.remove('is-up');
  });
  update();
})();

/* ---------- Demo: Recept ---------- */
(() => {
  const steps = [
    ['Sätt ugnen på 200°', 'Skölj potatisen och dela den i klyftor.', '2 min'],
    ['Rosta potatisen', 'Lägg potatisen på en plåt med olja och salt. In i ugnen.', '25 min'],
    ['Förbered laxen', 'Lägg laxen i en form. Riv över citronskal och krydda.', '5 min'],
    ['In med laxen', 'Sätt in laxen när potatisen har tio minuter kvar.', '12 min'],
    ['Servera', 'Toppa med dill och en klyfta citron. Dags att äta.', ''],
  ];
  const box = document.getElementById('recipe');
  const now = document.getElementById('stepNow');
  const prev = document.getElementById('stepPrev');
  const next = document.getElementById('stepNext');
  document.getElementById('stepTotal').textContent = steps.length;
  let idx = 0, card = null;

  const build = (i) => {
    const [title, text, time] = steps[i];
    const last = i === steps.length - 1;
    const el = document.createElement('div');
    el.className = 'rcard';
    el.innerHTML = `<span class="rcard__num">${String(i + 1).padStart(2, '0')}</span>
      <h5>${title}</h5><p>${text}</p>
      ${last ? '<svg class="done-ring" viewBox="0 0 110 110"><circle cx="55" cy="55" r="48"/><path d="M36 56l13 13 25-26"/></svg>' : ''}
      <div class="rcard__timer">${time ? `<span class="mono-label">Tid · ${time}</span>` : '<span class="mono-label">Klart</span>'}</div>
      <div class="rcard__progress">${steps.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>`;
    return el;
  };

  const go = (to) => {
    if (to < 0 || to >= steps.length) return;
    const dir = to > idx ? 1 : -1;
    const el = build(to);
    if (card && !reduceMotion) {
      el.classList.add(dir > 0 ? 'from-right' : 'to-left');
      box.appendChild(el);
      const old = card;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.classList.remove('from-right', 'to-left');
        old.classList.add(dir > 0 ? 'to-left' : 'from-right');
        setTimeout(() => old.remove(), 600);
      }));
    } else {
      if (card) card.remove();
      box.appendChild(el);
    }
    card = el; idx = to;
    now.textContent = idx + 1;
    prev.disabled = idx === 0;
    next.textContent = idx === steps.length - 1 ? 'Börja om' : 'Nästa steg';
  };

  next.addEventListener('click', () => (idx === steps.length - 1 ? go(0) : go(idx + 1)));
  prev.addEventListener('click', () => go(idx - 1));
  go(0);
})();

/* ---------- Veckogenerator (smakprov) + inköpslista ---------- */
(() => {
  // Rätter och inköpslistor (4 portioner) enligt Ludvigs mail
  const DISHES = [
    { img: 'assets/ratter/pokebowl.jpg', name: 'Poké bowl', desc: 'med lax, edamame och mango',
      items: [['Lax, odlad, sushikvalitet', '600 g'], ['Jasminris', '4 dl'], ['Edamame (sojabönor)', '2 dl'], ['Mango', '1 st'], ['Avokado', '1 st'], ['Gurka', '½ st'], ['Sojasås', '3 msk'], ['Lime', '1 st'], ['Sesamfrö', '1 msk'], ['Sesamolja', '2 tsk']] },
    { img: 'assets/ratter/marry-me-kyckling.jpg', name: 'Marry me-kyckling', desc: 'med pasta',
      items: [['Kycklingbröstfilé', '600 g'], ['Pasta', '400 g'], ['Vispgrädde', '2 dl'], ['Parmesan', '1 dl riven'], ['Tomat', '2 st'], ['Spenat', '1 påse'], ['Vitlök', '2 klyftor'], ['Basilika', '1 kruka'], ['Olivolja', '1 msk']] },
    { img: 'assets/ratter/tacos.jpg', name: 'Tacos', desc: 'med nötfärs, picklad rödlök och limeyoghurt',
      items: [['Nötfärs', '600 g'], ['Vetetortilla', '8 st'], ['Rödlök', '2 st'], ['Lime', '2 st'], ['Yoghurt', '2 dl'], ['Tomat', '2 st'], ['Isbergssallad', '¼ huvud'], ['Majs', '1,5 dl'], ['Riven ost', '2 dl'], ['Tomatpuré', '2 msk']] },
    { img: 'assets/ratter/lasagne.jpg', name: 'Lasagne', desc: 'med nötfärs, spenat och mozzarella',
      items: [['Nötfärs', '600 g'], ['Lasagneplattor', '12 plattor'], ['Krossade tomater', '2 burkar'], ['Gul lök', '1 stor'], ['Vitlök', '2 klyftor'], ['Morot', '1 st'], ['Spenat', '1 påse'], ['Mjölk', '6 dl'], ['Smör', '3 msk'], ['Vetemjöl', '0,7 dl'], ['Mozzarella', '2 kulor']] },
    { img: 'assets/ratter/pizza.jpg', name: 'Pizza', desc: 'med svamp, rödlök, ruccola och mozzarella',
      items: [['Vetemjöl', '7 dl'], ['Jäst', '½ paket'], ['Krossade tomater', '1 burk'], ['Mozzarella', '2 kulor'], ['Champinjoner', '1 ask'], ['Rödlök', '1 st'], ['Ruccola', '1 påse'], ['Olivolja', '2 msk'], ['Vitlök', '1 klyfta']] },
  ];
  const DAYS = ['Mån', 'Tis', 'Ons', 'Tors', 'Fre', 'Lör', 'Sön'];
  const DAYS_LONG = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
  const OPEN = 3; // antal dagar som visas, resten är dolda

  const list = document.getElementById('weekGen');
  const btn = document.getElementById('genBtn');
  const btnText = document.getElementById('genBtnText');
  const lock = document.getElementById('genLock');
  const shop = document.getElementById('shop');
  if (!list || !btn) return;
  const $ = (id) => document.getElementById(id);

  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Tom tallrik med frågetecken för varje dag
  const PLATE = `<span class="slot__plate" aria-hidden="true">
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" class="p-out"/><circle cx="50" cy="50" r="33" class="p-in"/></svg>
      <span class="slot__plate-q">?</span>
    </span>`;
  list.innerHTML = DAYS.map((d) => `<li class="slot slot--empty" aria-label="${d}: inte genererad än"><span class="slot__day">${d}</span>${PLATE}</li>`).join('');

  let picks = [];
  let current = 0;
  const checked = {}; // vilka varor som är avbockade, per dag

  // ----- Inköpslistan -----
  const renderShop = (dayIdx, animate) => {
    const x = picks[dayIdx];
    const done = checked[dayIdx] || (checked[dayIdx] = new Set());
    $('shopImg').src = x.img;
    $('shopImg').alt = x.name;
    $('shopDay').textContent = DAYS_LONG[dayIdx];
    $('shopName').textContent = x.name;
    const ul = $('shopList');
    ul.innerHTML = x.items.map(([name, amt], i) => `
      <li class="${animate ? 'is-in' : ''}" style="--d:${i}">
        <button type="button" class="shop__item${done.has(i) ? ' is-done' : ''}" data-i="${i}" aria-pressed="${done.has(i)}">
          <span class="shop__box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
          <span class="shop__name">${name}</span>
          <span class="shop__amt">${amt}</span>
        </button>
      </li>`).join('');
    updateCount();
  };
  const updateCount = () => {
    const total = picks[current].items.length;
    const n = checked[current].size;
    $('shopNum').textContent = total - n;
    $('shopSub').textContent = `${n} av ${total} i korgen`;
    $('shopBar').style.width = (n / total) * 100 + '%';
    $('shopLeft').textContent = total - n === 1 ? 'vara kvar' : 'varor kvar';
  };
  $('shopList').addEventListener('click', (e) => {
    const b = e.target.closest('.shop__item');
    if (!b) return;
    const i = +b.dataset.i;
    const set = checked[current];
    set.has(i) ? set.delete(i) : set.add(i);
    b.classList.toggle('is-done', set.has(i));
    b.setAttribute('aria-pressed', String(set.has(i)));
    updateCount();
  });

  // Välj dag (bara de som syns)
  const selectDay = (i) => {
    if (i >= OPEN || i === current) return;
    current = i;
    list.querySelectorAll('.slot--open').forEach((s, k) => {
      s.classList.toggle('is-selected', k === i);
      s.querySelector('.slot__btn').setAttribute('aria-pressed', String(k === i));
    });
    shop.classList.remove('is-swap'); void shop.offsetWidth; shop.classList.add('is-swap');
    renderShop(i, true);
  };
  list.addEventListener('click', (e) => {
    const b = e.target.closest('.slot__btn');
    if (b) selectDay(+b.dataset.day);
  });

  // ----- Generera -----
  btn.addEventListener('click', () => {
    if (btn.classList.contains('is-done')) return; // går bara att generera en gång
    btn.disabled = true;
    btn.classList.add('is-busy');
    btnText.textContent = 'Genererar …';
    list.querySelectorAll('.slot').forEach((s) => s.classList.add('is-loading'));

    setTimeout(() => {
      const order = shuffle(DISHES);
      picks = DAYS.map((_, i) => order[i % order.length]);
      list.innerHTML = DAYS.map((d, i) => {
        const x = picks[i];
        if (i < OPEN) {
          return `<li class="slot slot--open is-in${i === 0 ? ' is-selected' : ''}" style="--d:${i}">
            <span class="slot__day">${d}</span>
            <img src="${x.img}" alt="" />
            <span class="slot__name"><b>${x.name}</b>${x.desc}</span>
            <button type="button" class="slot__btn" data-day="${i}" aria-pressed="${i === 0}" aria-label="Visa inköpslista för ${DAYS_LONG[i].toLowerCase()}: ${x.name} ${x.desc}"></button>
          </li>`;
        }
        return `<li class="slot slot--blur is-in" style="--d:${i}" aria-label="${d}: dold rätt">
          <span class="slot__day">${d}</span>
          <img src="${x.img}" alt="" aria-hidden="true" />
          <span class="slot__q" aria-hidden="true">?</span>
        </li>`;
      }).join('');
      current = 0;
      renderShop(0, true);
      lock.hidden = false;
      shop.hidden = false;
      btn.classList.remove('is-busy');
      btn.classList.add('is-done');
      btn.setAttribute('aria-disabled', 'true');
      btnText.textContent = 'Din vecka är klar';
    }, reduceMotion ? 0 : 1000);
  });
})();
