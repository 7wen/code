import * as L from './layout.js';
import { FONT } from './textures.js';

// HUD：小地图（车头朝上）、速度表、地名、提示
const S = 3;               // 地图底图每米像素
const HALF = 335;

// GTA 风格的深色地图配色
const COLORS = {
  bg: '#1e2622', far: '#1a211e', crops: '#26341f', rapeseed: '#38381c', soil: '#332c24', paddy: '#22322f', greenhouse: '#3e4446', pond: '#1c4a62',
  slab: '#2f3538', yard: '#2a3033', building: '#465055', buildingEdge: '#59656b', road: '#8a9396', lane: '#6c7578', country: '#7b8487', main: '#cfd5d8',
  river: '#1c4a62', strip: '#343b3e', plaza: '#3c4447', market: '#2f4a60', label: '#e8ecee',
};

export const POI = {
  eat: { ch: '饭', color: '#ff7a2f', name: '饭店' },
  shop: { ch: '超', color: '#2fa35a', name: '超市' },
  netcafe: { ch: '网', color: '#3d7fd9', name: '网咖' },
  pool: { ch: '台', color: '#8e4fc2', name: '台球' },
  barber: { ch: '理', color: '#e0609c', name: '理发' },
  express: { ch: '快', color: '#b8662a', name: '快递' },
  home: { ch: '家', color: '#e0a800', name: '家' },
};

export class Hud {
  constructor(W) {
    this.W = W;
    this.mini = document.getElementById('minimap');
    this.mctx = this.mini.getContext('2d');
    this.speedC = document.getElementById('speedo');
    this.sctx = this.speedC.getContext('2d');
    this.placeEl = document.getElementById('place');
    this.timeEl = document.getElementById('tod');
    this.toastEl = document.getElementById('toast');
    this.toastT = 0;
    this.lastPlace = '';
    this.map = this.renderMap();
    this.moneyEl = document.getElementById('money');
    this.starsEl = document.getElementById('stars');
    this.objEl = document.getElementById('objective');
    this.bustedEl = document.getElementById('busted');
    this.lastMoney = null;
    this.extra = { blips: [] };
  }

  renderMap() {
    const c = document.createElement('canvas');
    c.width = c.height = HALF * 2 * S;
    const x = c.getContext('2d');
    const R = (r, col) => { x.fillStyle = col; x.fillRect((r.x0 + HALF) * S, (r.z0 + HALF) * S, (r.x1 - r.x0) * S, (r.z1 - r.z0) * S); };
    x.fillStyle = COLORS.bg; x.fillRect(0, 0, c.width, c.height);
    for (const f of this.W.fields) R(f, COLORS[f.type] || COLORS.crops);
    R({ x0: -HALF, x1: HALF, z0: L.RIVER.z0, z1: L.RIVER.z1 }, COLORS.river);
    for (const st of this.W.strips) R(st, COLORS.strip);
    for (const b of L.BLOCKS) {
      R(b.slab, b.type === 'plaza' ? COLORS.plaza : COLORS.slab);
      if (b.type !== 'plaza') R({ x0: b.lot.x0, x1: b.lot.x1, z0: b.lot.z0, z1: b.lot.z1 }, COLORS.yard);
      if (b.type === 'market') R({ x0: b.lot.x0 + 2, x1: b.lot.x1 - 2, z0: b.lot.z0 + 2, z1: b.lot.z1 - 3 }, COLORS.market);
    }
    for (const r of this.W.reserved) R({ x0: r.x0 + 2, x1: r.x1 - 2, z0: r.z0 + 2, z1: r.z1 - 2 }, COLORS.yard);
    for (const b of this.W.buildings) {
      R(b, COLORS.buildingEdge);
      R({ x0: b.x0 + 0.5, x1: b.x1 - 0.5, z0: b.z0 + 0.5, z1: b.z1 - 0.5 }, COLORS.building);
    }
    const order = { lane: 0, country: 1, street: 2, main: 3 };
    const sorted = [...L.ROADS].sort((a, b) => order[a.kind] - order[b.kind]);
    for (const r of sorted) {
      const col = { lane: COLORS.lane, country: COLORS.country, street: COLORS.road, main: COLORS.main }[r.kind];
      R(L.roadRect(r, r.kind === 'lane' ? 0.6 : 0.3), col);
    }
    for (const br of L.BRIDGES) R({ x0: br.x0, x1: br.x1, z0: 176, z1: 204 }, COLORS.main);
    // 路名：每两个路口之间写一次
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineJoin = 'round';
    for (const r of L.ROADS) {
      const pts = [Math.max(r.a0, -HALF + 10), ...r.inters.map((it) => it.s), Math.min(r.a1, HALF - 10)].sort((a, b) => a - b);
      x.font = `bold ${(r.kind === 'lane' ? 3.4 : r.kind === 'main' ? 5 : 4.2) * S}px ${FONT}`;
      for (let i = 0; i + 1 < pts.length; i++) {
        if (pts[i + 1] - pts[i] < (r.kind === 'lane' ? 40 : 55)) continue;
        const m = (pts[i] + pts[i + 1]) / 2;
        x.save();
        if (r.axis === 'x') x.translate((m + HALF) * S, (r.c + HALF) * S);
        else { x.translate((r.c + HALF) * S, (m + HALF) * S); x.rotate(Math.PI / 2); }
        if (r.kind !== 'main') { x.strokeStyle = 'rgba(10,14,16,0.85)'; x.lineWidth = S * 1.1; x.strokeText(r.name, 0, 0); }
        x.fillStyle = r.kind === 'main' ? '#1c2124' : '#f2f5f6';
        x.fillText(r.name, 0, 0);
        x.restore();
      }
    }
    // 片区名
    const area = (t, wx, wz, size = 9) => {
      x.font = `bold ${size * S}px ${FONT}`;
      x.strokeStyle = 'rgba(10,14,16,0.8)'; x.lineWidth = S * 1.6;
      x.strokeText(t, (wx + HALF) * S, (wz + HALF) * S);
      x.fillStyle = 'rgba(232,236,238,0.92)'; x.fillText(t, (wx + HALF) * S, (wz + HALF) * S);
    };
    for (const b of L.BLOCKS) if (b.label) area(b.label, (b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2, 6);
    x.fillStyle = 'rgba(160,210,235,0.9)';
    area('青 溪 河', -160, 190, 7);
    area('河 南 村', -90, 290, 8);
    area('青 石 镇', -165, -215, 10);
    return c;
  }

  toast(msg, dur = 1.6, warn = false) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    this.toastEl.classList.toggle('warn', warn);
    this.toastT = dur;
  }

  // 地图上的店铺图标
  setPOIs(spots, isOpenFn) { this.pois = spots; this.poiOpen = isOpenFn; }

  poi(x, sx, sy, s, size, alpha = 1) {
    const st = POI[s.kind];
    if (!st) return;
    x.globalAlpha = alpha;
    x.fillStyle = st.color; x.strokeStyle = '#fff'; x.lineWidth = 1.5;
    x.beginPath(); x.arc(sx, sy, size, 0, Math.PI * 2); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.font = `bold ${Math.round(size * 1.3)}px ${FONT}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(st.ch, sx, sy + 0.5);
    x.globalAlpha = 1;
  }

  // ---------------- 全屏地图（M） ----------------
  initFullMap() {
    this.fm = document.getElementById('fullmap');
    this.fmC = document.getElementById('fullmapCanvas');
    this.fmInfo = document.getElementById('fmInfo');
    this.mapOpen = false;
    this.zoom = 2.2; this.cx = 0; this.cz = 0;
    let drag = null, moved = 0;
    const c = this.fmC;
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const dpr = c.width / c.clientWidth;
      const [wx, wz] = this.s2w(e.offsetX * dpr, e.offsetY * dpr);
      this.zoom = Math.max(0.7, Math.min(10, this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      const [wx2, wz2] = this.s2w(e.offsetX * dpr, e.offsetY * dpr);
      this.cx += wx - wx2; this.cz += wz - wz2;
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
      moved += Math.abs(dx) + Math.abs(dy);
      const dpr = c.width / c.clientWidth;
      this.cx -= (dx * dpr) / this.zoom; this.cz -= (dy * dpr) / this.zoom;
      drag = [e.clientX, e.clientY];
    });
    c.addEventListener('pointerup', (e) => {
      if (drag && moved < 6 && this.onWaypoint) {
        const dpr = c.width / c.clientWidth;
        const [wx, wz] = this.s2w(e.offsetX * dpr, e.offsetY * dpr);
        this.onWaypoint(wx, wz, 12 * dpr / this.zoom);
      }
      drag = null;
    });
    addEventListener('keydown', (e) => {
      if (!this.mapOpen) return;
      const k = e.code, step = 60 / this.zoom * 3;
      if (k === 'KeyM' || k === 'Escape') this.closeMap();
      else if (k === 'KeyW' || k === 'ArrowUp') this.cz -= step;
      else if (k === 'KeyS' || k === 'ArrowDown') this.cz += step;
      else if (k === 'KeyA' || k === 'ArrowLeft') this.cx -= step;
      else if (k === 'KeyD' || k === 'ArrowRight') this.cx += step;
      else if (k === 'Equal' || k === 'NumpadAdd') this.zoom = Math.min(10, this.zoom * 1.25);
      else if (k === 'Minus' || k === 'NumpadSubtract') this.zoom = Math.max(0.7, this.zoom / 1.25);
      else if (k === 'Space' && this.mapData) { const d = this.mapData(); this.cx = d.player.pos.x; this.cz = d.player.pos.z; }
      else if ((k === 'Delete' || k === 'Backspace') && this.onWaypoint) this.onWaypoint(null);
      e.stopImmediatePropagation(); e.preventDefault();
    }, true);
  }

  openMap() {
    if (!this.fm) this.initFullMap();
    const d = this.mapData();
    this.cx = d.player.pos.x; this.cz = d.player.pos.z;
    this.mapOpen = true;
    this.fm.classList.add('show');
  }
  closeMap() { this.mapOpen = false; this.fm.classList.remove('show'); this.closedAt = performance.now(); }
  toggleBig() { if (this.mapOpen) this.closeMap(); else this.openMap(); }

  s2w(sx, sy) { const c = this.fmC; return [this.cx + (sx - c.width / 2) / this.zoom, this.cz + (sy - c.height / 2) / this.zoom]; }
  w2s(wx, wz) { const c = this.fmC; return [c.width / 2 + (wx - this.cx) * this.zoom, c.height / 2 + (wz - this.cz) * this.zoom]; }

  drawFull() {
    const c = this.fmC, dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const x = c.getContext('2d');
    const d = this.mapData();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#121719'; x.fillRect(0, 0, W, H);
    const k = this.zoom / S;
    x.setTransform(k, 0, 0, k, W / 2 - (this.cx + HALF) * this.zoom, H / 2 - (this.cz + HALF) * this.zoom);
    x.imageSmoothingEnabled = true;
    x.drawImage(this.map, 0, 0);
    x.setTransform(1, 0, 0, 1, 0, 0);
    // 导航路线
    for (const r of this.routes || []) this.polyline(x, r.pts.map((p) => this.w2s(p.x, p.z)), r.color, 6 * dpr);
    // 店铺
    const big = this.zoom > 2.6;
    if (this.pois) for (const sp of this.pois) {
      if (!POI[sp.kind]) continue;
      const [sx, sy] = this.w2s(sp.x, sp.z);
      if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) continue;
      const open = this.poiOpen(sp);
      this.poi(x, sx, sy, sp, (sp.kind === 'home' ? 11 : 9) * dpr, open ? 1 : 0.45);
      if (big || sp.kind === 'home') this.label(x, sp.name + (open ? '' : '（打烊）'), sx + 13 * dpr, sy, 12 * dpr, open ? '#fff' : '#9aa');
    }
    // 熟人
    for (const n of d.npcs) {
      const [sx, sy] = this.w2s(n.x, n.z);
      x.fillStyle = '#ffd86b'; x.strokeStyle = '#000'; x.lineWidth = 2 * dpr;
      x.beginPath(); x.arc(sx, sy, 6 * dpr, 0, Math.PI * 2); x.fill(); x.stroke();
      this.label(x, n.name, sx + 10 * dpr, sy, 12 * dpr, '#ffd86b');
    }
    // 目标
    for (const t of d.targets) {
      const [sx, sy] = this.w2s(t.x, t.z);
      this.pin(x, sx, sy, t.color, dpr);
      if (t.label) this.label(x, t.label, sx + 14 * dpr, sy - 18 * dpr, 13 * dpr, t.color);
    }
    // 警车
    const fl = Math.floor(performance.now() / 250) % 2;
    for (const u of d.police) {
      const [sx, sy] = this.w2s(u.x, u.z);
      x.fillStyle = fl ? '#ff3b30' : '#2f6bff';
      x.beginPath(); x.arc(sx, sy, 6 * dpr, 0, Math.PI * 2); x.fill();
    }
    // 你的小电驴
    if (d.scooter) {
      const [sx, sy] = this.w2s(d.scooter.x, d.scooter.z);
      x.fillStyle = '#5b8cff'; x.strokeStyle = '#fff'; x.lineWidth = 2 * dpr;
      x.fillRect(sx - 6 * dpr, sy - 6 * dpr, 12 * dpr, 12 * dpr); x.strokeRect(sx - 6 * dpr, sy - 6 * dpr, 12 * dpr, 12 * dpr);
      this.label(x, '我的小电驴', sx + 11 * dpr, sy, 11 * dpr, '#9db8ff');
    }
    // 自己
    const [px, py] = this.w2s(d.player.pos.x, d.player.pos.z);
    x.save();
    x.translate(px, py);
    x.rotate(Math.PI - d.player.heading);
    x.scale(dpr * 1.4, dpr * 1.4);
    x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, -10); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath();
    x.stroke(); x.fill();
    x.restore();
    // 侧栏文字
    const html = d.info;
    if (this.fmInfo.dataset.h !== html) { this.fmInfo.innerHTML = html; this.fmInfo.dataset.h = html; }
  }

  label(x, t, sx, sy, size, color) {
    x.font = `bold ${size}px ${FONT}`; x.textAlign = 'left'; x.textBaseline = 'middle';
    x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,0.85)'; x.lineWidth = size / 3.2;
    x.strokeText(t, sx, sy); x.fillStyle = color; x.fillText(t, sx, sy);
  }

  pin(x, sx, sy, color, k = 1) {
    x.fillStyle = color; x.strokeStyle = '#000'; x.lineWidth = 2 * k;
    x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx - 8 * k, sy - 14 * k); x.arc(sx, sy - 18 * k, 9 * k, Math.PI * 0.8, Math.PI * 0.2); x.closePath();
    x.fill(); x.stroke();
    x.fillStyle = '#000'; x.beginPath(); x.arc(sx, sy - 18 * k, 3.5 * k, 0, Math.PI * 2); x.fill();
  }

  polyline(x, pts, color, w) {
    if (pts.length < 2) return;
    x.lineJoin = 'round'; x.lineCap = 'round';
    x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = w + 3;
    x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke();
    x.strokeStyle = color; x.lineWidth = w;
    x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke();
  }

  setStatus(money, stars, maxStars, flashing) {
    if (money !== this.lastMoney) {
      this.moneyEl.textContent = '¥ ' + money.toLocaleString('zh-CN');
      if (this.lastMoney !== null) { this.moneyEl.classList.remove('bump'); void this.moneyEl.offsetWidth; this.moneyEl.classList.add('bump'); }
      this.lastMoney = money;
    }
    let h = '';
    for (let i = 0; i < maxStars; i++) h += `<span class="${i < stars ? 'on' : ''}">★</span>`;
    if (this.starsEl.dataset.h !== h) { this.starsEl.innerHTML = h; this.starsEl.dataset.h = h; }
    this.starsEl.classList.toggle('flash', flashing);
    this.starsEl.classList.toggle('hot', stars > 0);
  }

  setLife(n, unread) {
    if (!this.needEls) this.needEls = ['hunger', 'energy', 'mood'].map((k) => [k, document.querySelector(`#needs .${k} i`)]);
    for (const [k, el] of this.needEls) {
      const v = Math.round(n[k]);
      el.style.width = v + '%';
      el.parentElement.classList.toggle('low', v < 20);
    }
    const ph = document.getElementById('phoneHint');
    const t = unread ? `手机 P · ${unread} 条新消息` : '手机 P';
    if (ph.textContent !== t) ph.textContent = t;
    ph.classList.toggle('new', !!unread);
  }

  setObjective(o) {
    const txt = o ? o.text : '';
    if (this.objEl.textContent !== txt) this.objEl.textContent = txt;
    this.objEl.classList.toggle('show', !!o);
    this.objEl.classList.toggle('urgent', !!(o && o.urgent));
    if (o) this.objEl.style.borderLeftColor = o.color || '#ffc400';
  }

  busted(title, msg) {
    this.bustedEl.querySelector('h2').textContent = title;
    this.bustedEl.querySelector('p').textContent = msg;
    this.bustedEl.classList.add('show');
    clearTimeout(this.bustT);
    this.bustT = setTimeout(() => this.bustedEl.classList.remove('show'), 3200);
  }

  update(dt, player, traffic, place, todName) {
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.toastEl.classList.remove('show');
    }
    if (place !== this.lastPlace) { this.placeEl.textContent = place; this.lastPlace = place; }
    this.timeEl.textContent = todName;
    this.drawMini(player, traffic);
    this.speedC.style.visibility = player.kind === 'foot' ? 'hidden' : 'visible';
    if (player.kind !== 'foot') this.drawSpeed(player);
    if (this.mapOpen) this.drawFull();
  }

  drawMini(p, traffic) {
    const c = this.mini, x = this.mctx;
    const w = c.width, h = c.height, cx = w / 2, cy = h / 2;
    const ppm = w / 230;  // 每米像素
    x.save();
    x.clearRect(0, 0, w, h);
    x.beginPath(); x.arc(cx, cy, w / 2 - 2, 0, Math.PI * 2); x.clip();
    x.fillStyle = COLORS.far; x.fillRect(0, 0, w, h);
    x.translate(cx, cy);
    const phi = p.heading - Math.PI;
    x.rotate(phi);
    x.scale(ppm / S, ppm / S);
    x.drawImage(this.map, -(p.pos.x + HALF) * S, -(p.pos.z + HALF) * S);
    x.setTransform(1, 0, 0, 1, 0, 0);
    const cos = Math.cos(phi), sin = Math.sin(phi);
    // 导航路线（任务黄色、自己标的点紫色）
    for (const r of this.routes || []) {
      this.polyline(x, r.pts.map((q) => {
        const dx = q.x - p.pos.x, dz = q.z - p.pos.z;
        return [cx + (dx * cos - dz * sin) * ppm, cy + (dx * sin + dz * cos) * ppm];
      }), r.color, 4);
    }
    // 其他车辆
    x.fillStyle = 'rgba(200,206,210,0.7)';
    for (const a of traffic.list) {
      const dx = a.x - p.pos.x, dz = a.z - p.pos.z;
      if (Math.abs(dx) > 130 || Math.abs(dz) > 130) continue;
      const sx = cx + (dx * cos - dz * sin) * ppm, sy = cy + (dx * sin + dz * cos) * ppm;
      x.beginPath(); x.arc(sx, sy, a.small ? 1.6 : 2.4, 0, Math.PI * 2); x.fill();
    }
    const R = w / 2 - 8;
    // 店铺图标（关门的半透明）
    if (this.pois) {
      for (const sp of this.pois) {
        const dx = sp.x - p.pos.x, dz = sp.z - p.pos.z;
        if (Math.abs(dx) > 130 || Math.abs(dz) > 130) continue;
        const sx = (dx * cos - dz * sin) * ppm, sy = (dx * sin + dz * cos) * ppm;
        if (Math.hypot(sx, sy) > R - 4) continue;
        this.poi(x, cx + sx, cy + sy, sp, sp.kind === 'home' ? 9 : 8, this.poiOpen(sp) ? 1 : 0.4);
      }
    }
    // 标记点：任务目标、你的车、警车。超出范围的贴在圆边上
    for (const b of this.extra.blips) {
      const dx = b.x - p.pos.x, dz = b.z - p.pos.z;
      let sx = (dx * cos - dz * sin) * ppm, sy = (dx * sin + dz * cos) * ppm;
      const l = Math.hypot(sx, sy);
      if (l > R) { if (!b.edge) continue; sx *= R / l; sy *= R / l; }
      x.fillStyle = b.color; x.strokeStyle = '#fff'; x.lineWidth = 1.5;
      x.beginPath();
      if (b.shape === 'square') x.rect(cx + sx - 4, cy + sy - 4, 8, 8);
      else x.arc(cx + sx, cy + sy, b.r || 4.5, 0, Math.PI * 2);
      x.fill(); x.stroke();
    }
    // 玩家箭头
    x.fillStyle = '#ffffff'; x.strokeStyle = '#000'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(cx, cy - 9); x.lineTo(cx + 6.5, cy + 7); x.lineTo(cx, cy + 3.5); x.lineTo(cx - 6.5, cy + 7); x.closePath();
    x.stroke(); x.fill();
    x.restore();
    // 外圈 + 北
    x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3;
    x.beginPath(); x.arc(cx, cy, w / 2 - 2, 0, Math.PI * 2); x.stroke();
    const nx = cx + Math.sin(phi) * (w / 2 - 13), ny = cy - Math.cos(phi) * (w / 2 - 13);
    x.fillStyle = 'rgba(30,30,30,0.75)';
    x.beginPath(); x.arc(nx, ny, 10, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff'; x.font = `bold 12px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('北', nx, ny + 1);
  }

  drawSpeed(p) {
    const c = this.speedC, x = this.sctx;
    const w = c.width, cx = w / 2, cy = w / 2, r = w / 2 - 10;
    const kmh = Math.abs(p.v) * 3.6;
    x.clearRect(0, 0, w, w);
    x.fillStyle = 'rgba(20,22,26,0.62)';
    x.beginPath(); x.arc(cx, cy, w / 2 - 2, 0, Math.PI * 2); x.fill();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, max = Math.ceil((p.maxV * 3.6) / 10) * 10;
    const tick = max > 60 ? 20 : 10;
    x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,0.15)';
    x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke();
    const ak = a0 + (a1 - a0) * Math.min(1, kmh / max);
    x.strokeStyle = kmh > max * 0.82 ? '#ff7a45' : '#7fd3ff';
    x.beginPath(); x.arc(cx, cy, r, a0, ak); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.75)'; x.font = `11px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let k = 0; k <= max; k += tick) {
      const a = a0 + ((a1 - a0) * k) / max;
      x.fillText(k, cx + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17));
    }
    x.fillStyle = '#fff'; x.font = `bold 34px ${FONT}`;
    x.fillText(Math.round(kmh), cx, cy - 2);
    x.font = `11px ${FONT}`; x.fillStyle = 'rgba(255,255,255,0.7)';
    x.fillText('km/h', cx, cy + 20);
    x.fillText(`里程 ${(p.odo / 1000).toFixed(2)} km`, cx, cy + 42);
  }
}
