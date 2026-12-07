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

  // Mobil: fäst menyn under toppraden medan man bläddrar förbi telefonen
  const mq = matchMedia('(max-width: 720px)');
  const phoneWrap = document.querySelector('.phone-wrap');
  const ph = document.createElement('div');
  seg.before(ph);
  const mt = parseFloat(getComputedStyle(seg).marginTop);
  let queued = false;
  const dock = () => {
    queued = false;
    const top = nav.offsetHeight + 10;
    const h = seg.offsetHeight;
    const docked = seg.classList.contains('is-docked');
    const natural = docked ? ph.getBoundingClientRect().top + mt : seg.getBoundingClientRect().top;
    const on = mq.matches && natural <= top;
    seg.classList.toggle('is-docked', on);
    seg.classList.toggle('is-past', on && phoneWrap.getBoundingClientRect().bottom < top + h + 40);
    ph.style.height = on ? h + mt + 'px' : '0';
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(dock); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
})();

/* ---------- Demo i telefonen: samma skärmar som appen (MiddagVecka, MiddagInkop, MiddagReceptSteg) ---------- */
// Rätterna är exempelrätter ur appens receptbank, bilderna appens egna (assets/recept/NN.jpg).
const DISHES = {
  '01': ['Ugnslax med citronsmör, broccoli och potatis', 30],
  '04': ['Linscurry med pumpa, kokos och lime', 40],
  '15': ['Kreolsk kycklinggryta med paprika och ris', 40],
  '08': ['Köttbullar med potatis, gräddsås och lingon', 45],
  '06': ['Vegotacos med svarta bönor, majs och picklad rödlök', 25],
  '19': ['Pasta puttanesca med tonfisk', 20],
  '27': ['Frittata med potatis, spenat och fetaost', 35],
  '16': ['Sej med brynt smör, citron och dillpotatis', 30],
  '23': ['Halloumi med bulgursallad och citrusröra', 25],
  '41': ['Linsbolognese med pasta', 40],
  '45': ['Svampstroganoff med ris', 30],
  '52': ['Kycklingfajitas i majstortillas med guacamole', 30],
  '65': ['Svamprisotto med ärtor och citron', 40],
  '09': ['Lax Asian style med broccoli, lime och cashew', 30],
  '14': ['Chili sin carne med rökig paprika, lime och avokado', 45],
};
const pic = (id) => `assets/recept/${id}.jpg`;
const gotoTab = (key) => document.querySelector(`.segmented [data-tab="${key}"]`).click();
document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => gotoTab(b.dataset.goto)));

/* ---------- Demo: Veckan ---------- */
(() => {
  const DAYS = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
  const MONTHS = ['jan', 'feb', 'mars', 'april', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
  // Veckans sju rätter först, sedan de som Byt och svep tar fram (egen lista: siffernycklar sorteras om i ett objekt).
  const pool = ['01', '04', '15', '08', '06', '19', '27', '16', '23', '41', '45', '52', '65', '09', '14'];
  const now = new Date();
  const today = (now.getDay() + 6) % 7;
  const mon = new Date(now); mon.setDate(now.getDate() - today);
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  const fmt = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  document.getElementById('weekRange').textContent = `mån ${fmt(mon)} – sön ${fmt(sun)}`;

  // Kvällar före i dag är lagade, resten planerade (som appen mitt i en vecka).
  const nights = DAYS.map((_, i) => ({ id: pool[i], status: i < today ? 'cooked' : 'planned' }));
  let open = today, nextDish = DAYS.length, swapped = null;
  const ul = document.getElementById('week');
  const counts = document.getElementById('weekCounts');

  const swap = (i, dir) => {
    const used = new Set(nights.map((n) => n.id));
    let id;
    do { id = pool[nextDish++ % pool.length]; } while (used.has(id));
    nights[i].id = id;
    swapped = { i, dir };
    render();
  };

  const render = () => {
    const cooked = nights.filter((n) => n.status === 'cooked').length;
    const skipped = nights.filter((n) => n.status === 'skipped').length;
    const left = nights.filter((n, i) => n.status === 'planned' && i >= today).length;
    counts.textContent = `${cooked} ${cooked === 1 ? 'lagad' : 'lagade'} · ${skipped} ${skipped === 1 ? 'hoppad' : 'hoppade'} · ${left} kvar`;
    ul.innerHTML = '';
    nights.forEach((n, i) => {
      const [title, min] = DISHES[n.id];
      const day = i === today ? 'I kväll' : DAYS[i];
      const future = i >= today;
      const state = n.status === 'cooked' ? 'Lagad ✓' : n.status === 'skipped' ? 'Hoppar över' : future ? `${min} min` : null;
      const meta = state ? `${day} · ${state}` : day;
      const dim = n.status !== 'planned' ? ' is-dim' : '';
      const nameCls = n.status === 'skipped' ? ' is-struck' : '';
      const isOpen = open === i;
      const li = document.createElement('li');
      if (isOpen) {
        li.className = 'is-open';
        const actions = n.status === 'cooked' || n.status === 'skipped'
          ? '<div class="k-row2"><button type="button" class="k-pill k-pill--sec" data-act="undo">Ångra</button></div>'
          : future ? '<div class="k-row2"><button type="button" class="k-pill k-pill--sec" data-act="swap">Byt</button><button type="button" class="k-pill k-pill--sec" data-act="skip">Hoppa över</button></div>' : '';
        li.innerHTML = `<div class="k-open">
          <button type="button" class="k-dish" aria-expanded="true">
            <span class="k-hover"><img class="k-plate${dim}" src="${pic(n.id)}" alt="" width="112" height="112" style="width:112px;height:112px" /></span>
            <span class="k-dish__text"><span class="k-label">${meta}</span><span class="k-dish__name${nameCls}">${title}</span></span>
          </button>
          <button type="button" class="k-pill" data-act="recipe">Visa recept <span aria-hidden="true">→</span></button>
          ${actions}
          ${i === today && n.status === 'planned' ? '<button type="button" class="k-pill k-pill--sec" data-act="cooked">Jag har lagat den</button>' : ''}
        </div>`;
      } else {
        li.innerHTML = `<button type="button" class="k-dish k-night" aria-expanded="false">
          <img class="k-plate${dim}" src="${pic(n.id)}" alt="" width="52" height="52" style="width:52px;height:52px" />
          <span class="k-dish__text"><span class="k-label">${meta}</span><span class="k-dish__name${nameCls}">${title}</span></span>
          <span class="k-chev" aria-hidden="true">⌄</span></button>`;
      }
      const row = li.querySelector('.k-dish');
      if (swapped && swapped.i === i && !reduceMotion) {
        row.style.setProperty('--from', `${swapped.dir * -40}px`);
        row.classList.add('k-swapin');
      }
      // Tryck förstorar kvällen (en i taget), svep åt sidan byter rätt (bara planerade kvällar från i dag).
      let x0 = null, y0 = 0, dx = 0, dragged = false;
      const canSwipe = n.status === 'planned' && future;
      row.addEventListener('pointerdown', (e) => { if (canSwipe) { x0 = e.clientX; y0 = e.clientY; dx = 0; dragged = false; } });
      row.addEventListener('pointermove', (e) => {
        if (x0 === null) return;
        dx = e.clientX - x0;
        if (!dragged && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - y0)) { dragged = true; row.setPointerCapture(e.pointerId); }
        if (dragged) row.style.transform = `translateX(${dx}px)`;
      });
      const end = () => {
        if (x0 === null) return;
        x0 = null;
        if (dragged && Math.abs(dx) > 60) swap(i, Math.sign(dx));
        else row.style.transform = '';
      };
      row.addEventListener('pointerup', end);
      row.addEventListener('pointercancel', end);
      row.addEventListener('click', () => {
        if (dragged) { dragged = false; return; }
        open = isOpen ? null : i; swapped = null; render();
      });
      li.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
        const act = b.dataset.act;
        if (act === 'recipe') { if (n.id === '01') gotoTab('recipe'); return; }
        if (act === 'swap') return swap(i, 1);
        n.status = act === 'skip' ? 'skipped' : act === 'cooked' ? 'cooked' : 'planned';
        swapped = null; render();
      }));
      ul.appendChild(li);
    });
    swapped = null;
  };
  render();
})();

/* ---------- Demo: Inköpslista ---------- */
(() => {
  // Varor och mängder ur receptbanken (4 portioner): Ugnslax (01), Linscurry (04), Kreolsk kycklinggryta (15).
  const AISLES = ['Grönsaker', 'Frukt', 'Kött och chark', 'Fisk och skaldjur', 'Mejeri', 'Vegetariskt och veganskt', 'Bröd och spannmål', 'Nötter och frön', 'Såser och tillbehör', 'Övrigt'];
  const ICON = {
    'Grönsaker': 'M5 19c0-8 5-13 14-14 0 9-5 14-14 14zM5 19l8-8',
    'Frukt': 'M12 8c-2-2-7-1-7 4 0 4 3 8 5 8 1 0 1-.6 2-.6s1 .6 2 .6c2 0 5-4 5-8 0-5-5-6-7-4zM12 8c0-2 1-3.5 3-4',
    'Kött och chark': 'M6 8c3-4 10-4 12 1 1.5 4-2 8-6 9-4 1-8-1-8-5 0-2 1-3.5 2-5zM14.5 11.5a1.5 1.5 0 1 0 .01 0',
    'Fisk och skaldjur': 'M3 12c3-5 9-6 14-2l4-3v10l-4-3c-5 4-11 3-14-2zM8 11.5h.01',
    'Mejeri': 'M8 3h8v3l2 3v12H6V9l2-3zM6 9h12M9 14h6',
    'Vegetariskt och veganskt': 'M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2-5 6-5 0 3-2 5-6 5z',
    'Bröd och spannmål': 'M4 11a4 4 0 0 1 4-5h8a4 4 0 0 1 4 5v7H4zM9 6v3M13 6v3',
    'Såser och tillbehör': 'M10 3h4v4l2 3v11H8V10l2-3zM8 14h8',
  };
  const items = [
    ['Laxfilé', '500 g', 'Fisk och skaldjur', ['01']],
    ['Kycklinglårfilé', '600 g', 'Kött och chark', ['15']],
    ['Potatis', '800 g', 'Grönsaker', ['01']],
    ['Broccoli', '400 g', 'Grönsaker', ['01']],
    ['Pumpa', '500 g', 'Grönsaker', ['04']],
    ['Paprika', '375 g', 'Grönsaker', ['15']],
    ['Citron', '1 st', 'Frukt', ['01']],
    ['Lime', '1 st', 'Frukt', ['04']],
    ['Smör', '40 g', 'Mejeri', ['01']],
    ['Röda linser', '250 g', 'Vegetariskt och veganskt', ['04']],
    ['Basmatiris', '280 g', 'Bröd och spannmål', ['04']],
    ['Krossade tomater', '800 g', 'Såser och tillbehör', ['04', '15']],
  ].map(([name, amount, aisle, ids], key) => ({ key, name, amount, aisle, ids, inBasket: false }));
  const total = items.length;
  // Korgens platser (x, y, form) i den ordning de fylls, som appens Basket.tsx.
  const SPOTS = [[40, 86, 0], [58, 87, 1], [76, 86, 2], [93, 87, 0], [33, 71, 1], [50, 72, 0], [67, 71, 3], [84, 72, 1],
    [100, 70, 0], [30, 56, 2], [47, 56, 1], [64, 57, 0], [81, 56, 1], [99, 56, 3], [44, 40, 3], [64, 38, 2], [84, 41, 0]];
  const basketItems = (n) => (n <= 0 ? 0 : Math.max(1, Math.round((Math.min(n, total) / total) * SPOTS.length)));
  const shape = ([x, y, s], cls) => (s === 0 ? `<circle class="${cls}" cx="${x}" cy="${y}" r="9"/>`
    : s === 1 ? `<rect class="${cls}" x="${x - 8}" y="${y - 9}" width="16" height="18" rx="3"/>`
    : s === 2 ? `<rect class="${cls}" x="${x - 5}" y="${y - 14}" width="10" height="26" rx="4"/>`
    : `<path class="${cls}" d="M${x - 9} ${y + 8}c0-10 6-16 18-17 0 11-7 17-18 17z"/>`);
  const check = '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';
  const chev = '<svg class="k-fold__chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  const short = (id) => DISHES[id][0].split(' med ')[0];

  const $ = (id) => document.getElementById(id);
  const list = $('list'), basketCard = $('basketCard'), basketIn = $('basketIn'), basketG = $('basketItems');
  const undo = $('undo'), undoText = $('undoText');
  const closed = new Set();
  let basketOpen = false, shownItems = 0, lastNow = null, last = null, undoTimer, busy = false;

  const row = (it, on) => `<li><button type="button" class="k-item${on ? ' is-on' : ''}" data-key="${it.key}" aria-pressed="${on}">
    <span class="k-ring${on ? ' is-on' : ''}">${on ? check : ''}</span>
    <span class="k-item__text"><span class="k-item__name">${it.name}</span> <span class="k-item__amount">${it.amount}</span>
    ${on ? '' : `<span class="k-for">${it.ids.map((id) => `<img src="${pic(id)}" alt="" />`).join('')}<span>Behövs till: ${it.ids.map(short).join(', ')}</span></span>`}</span>
  </button></li>`;

  const render = () => {
    const buy = items.filter((i) => !i.inBasket), inB = items.filter((i) => i.inBasket);
    const left = buy.length;
    $('shopHead').innerHTML = left > 0
      ? `<span class="k-hero__num">${left}</span> <span class="k-hero__unit">${left === 1 ? 'vara kvar' : 'varor kvar'}</span>`
      : '<span class="k-hero__done">Allt är handlat</span>';
    $('shopCount').textContent = `${inB.length} av ${total} i korgen`;
    $('listMeter').style.transform = `scaleX(${inB.length / total})`;
    $('shopTip').hidden = !(left > 0 && inB.length === 0);

    // Korgen: nya saker faller i och korgen gungar till.
    const count = basketItems(inB.length);
    basketG.innerHTML = SPOTS.slice(0, count).map((s, i) => shape(s, `k-bi${i >= shownItems && !reduceMotion ? ' is-new' : ''}`)).join('');
    if (count > shownItems && !reduceMotion) { basketIn.classList.remove('is-sway'); void basketIn.offsetWidth; basketIn.classList.add('is-sway'); }
    shownItems = count;

    const groups = AISLES.map((a) => [a, buy.filter((i) => i.aisle === a)]).filter(([, r]) => r.length);
    const now = groups[0]?.[0];
    list.innerHTML = groups.map(([aisle, rows]) => {
      const open = !closed.has(aisle);
      return `<section class="k-card${aisle === now ? ' is-now' : ''}${aisle === now && lastNow !== null && lastNow !== now ? ' is-tilt' : ''}">
        <button type="button" class="k-fold" data-aisle="${aisle}" aria-expanded="${open}">
          <span class="k-chip"><svg viewBox="0 0 24 24"><path d="${ICON[aisle]}"/></svg></span>
          <span class="k-fold__title">${aisle}</span>
          ${aisle === now ? '<span class="k-now">Nu</span>' : ''}<span class="k-left">${rows.length} kvar</span>${chev}
        </button>
        ${open ? `<ul class="k-rows">${rows.map((r) => row(r, false)).join('')}</ul>` : ''}
      </section>`;
    }).join('');
    lastNow = now ?? null;

    basketCard.innerHTML = inB.length ? `<section class="k-basketcard">
      <button type="button" class="k-fold" data-aisle="basket" aria-expanded="${basketOpen}">
        <span class="k-fold__title">Bockade varor · ${inB.length}</span><span class="k-left">Tryck för att lägga tillbaka</span>${chev}
      </button>
      ${basketOpen ? `<ul class="k-rows">${inB.map((r) => row(r, true)).join('')}</ul>` : ''}
    </section>` : '';
  };

  const showUndo = (text, it, back) => {
    last = { it, back };
    undoText.textContent = text;
    undo.classList.add('is-up');
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => undo.classList.remove('is-up'), 4000);
  };

  // Tryck på en vara: ringen bockas, raden glider undan till Bockade varor. Tryck där lägger tillbaka den.
  const move = (btn) => {
    if (busy) return;
    const it = items[btn.dataset.key];
    const to = !it.inBasket;
    const done = () => {
      it.inBasket = to; busy = false; render();
      showUndo(to ? `${it.name} ligger i korgen` : `${it.name} ska köpas`, it, !to);
    };
    if (reduceMotion) return done();
    busy = true;
    if (to) { btn.classList.add('is-on'); btn.querySelector('.k-ring').classList.add('is-on'); btn.querySelector('.k-ring').innerHTML = check; }
    btn.parentElement.classList.add('is-going');
    setTimeout(done, 380);
  };

  $('shopHead').closest('.k-shop').addEventListener('click', (e) => {
    const item = e.target.closest('.k-item');
    if (item) return move(item);
    const fold = e.target.closest('.k-fold');
    if (!fold) return;
    const a = fold.dataset.aisle;
    if (a === 'basket') basketOpen = !basketOpen;
    else if (closed.has(a)) closed.delete(a); else closed.add(a);
    render();
  });
  $('undoBtn').addEventListener('click', () => {
    if (last) { last.it.inBasket = last.back; last = null; render(); }
    undo.classList.remove('is-up');
  });
  render();
})();

/* ---------- Demo: Recept (Börja laga, ett steg i taget) ---------- */
(() => {
  // Stegen i "Ugnslax med citronsmör, broccoli och potatis" (appens receptbank, recept 01).
  const steps = [
    'Sätt ugnen på 200 grader. Skala potatisen om du vill, dela stora potatisar så att bitarna blir lika stora och lägg dem i en kastrull med kallt saltat vatten.',
    'Koka upp på hög värme, sänk till medelvärme och koka cirka 20 minuter, tills en kniv glider lätt in.',
    'Medan potatisen kokar: lägg laxen i en ugnsform, salta och peppra. Dela broccolin i buketter och vänd dem med olivoljan och lite salt på en plåt.',
    'När potatisen har kokat i 5 minuter (ugnen är då varm): sätt in laxen mitt i ugnen och baka 15 minuter.',
    'När laxen har varit inne 5 minuter: ställ in broccoliplåten bredvid och rosta de sista 10 minuterna, tills kanterna blir krispiga.',
    'Medan laxen och broccolin är i ugnen: smält smöret på svag värme. Rör ner rivet skal från citronen, 1 msk citronsaft och hackad dill, och skär resten av citronen i klyftor.',
    'Laxen är klar när den är ljusrosa rakt igenom och flagnar lätt med en gaffel. Häll av potatisen, häll citronsmöret över laxen och servera med potatis, broccoli och citronklyftor.',
  ];
  const $ = (id) => document.getElementById(id);
  const box = $('recipe'), now = $('stepNow'), prev = $('stepPrev'), next = $('stepNext'), segs = $('stepSegs');
  $('stepTotal').textContent = $('stepCount').textContent = steps.length;
  segs.innerHTML = steps.map(() => '<span><i></i></span>').join('');
  let idx = 0, card = null;

  const build = (i) => {
    const el = document.createElement('div');
    el.className = 'k-box k-step';
    el.innerHTML = `<div class="k-step__num" aria-hidden="true">${i + 1}</div><p>${steps[i]}</p>
      ${i === steps.length - 1 ? '<span class="k-done" aria-hidden="true"><svg viewBox="0 0 26 26"><path d="M3 14l7 7 13-15"/></svg></span>' : ''}`;
    return el;
  };

  const go = (to) => {
    if (to < 0 || to >= steps.length) return;
    const dir = to > idx ? 1 : -1;
    const el = build(to);
    if (card && !reduceMotion) {
      const old = card;
      el.classList.add(dir > 0 ? 'from-r' : 'from-l');
      old.classList.add('is-out');
      box.appendChild(el);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.classList.remove('from-r', 'from-l');
        old.classList.add(dir > 0 ? 'from-l' : 'from-r');
        setTimeout(() => old.remove(), 450);
      }));
    } else {
      if (card) card.remove();
      box.appendChild(el);
    }
    card = el; idx = to;
    now.textContent = idx + 1;
    segs.querySelectorAll('i').forEach((s, k) => s.classList.toggle('on', k <= idx));
    prev.disabled = idx === 0;
    next.textContent = idx === steps.length - 1 ? 'Klar' : 'Nästa';
  };

  next.addEventListener('click', () => (idx === steps.length - 1 ? go(0) : go(idx + 1)));
  prev.addEventListener('click', () => go(idx - 1));
  go(0);

  // Alla steg: tryck på ett steg bockar av det.
  const listEl = $('stepList');
  listEl.innerHTML = steps.map((s, n) => `<li style="--i:${n}"><button type="button" aria-pressed="false"><span class="k-dot" aria-hidden="true">${n + 1}</span><span class="k-steplist__text">${s}</span></button></li>`).join('');
  listEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const li = b.parentElement, on = !li.classList.contains('is-done');
    li.classList.toggle('is-done', on);
    b.setAttribute('aria-pressed', String(on));
    b.firstElementChild.textContent = on ? '✓' : [...listEl.children].indexOf(li) + 1;
  });

  const tabs = $('cookTabs');
  const view = (v) => {
    tabs.classList.toggle('is-all', v === 'all');
    tabs.querySelectorAll('button').forEach((b) => { const on = b.dataset.view === v; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    $('cookOne').hidden = v !== 'one';
    $('cookAll').hidden = v !== 'all';
  };
  tabs.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => view(b.dataset.view)));
  $('stepDone').addEventListener('click', () => { view('one'); go(0); });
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
