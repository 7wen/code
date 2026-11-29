import * as THREE from 'three';
import { SIGN, SIGN_NAMES, FONT } from './textures.js';
import { pedGeos } from './models.js';
import { POI } from './hud.js';

// 小镇生活：时钟、需求（饱腹/精力/心情）、能进去的店、镇上的熟人
const NORMAL = { 'z+': [0, 1], 'z-': [0, -1], 'x+': [1, 0], 'x-': [-1, 0] };
export function frontPoint(b, out = 1.6) {
  const [nx, nz] = NORMAL[b.front];
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2;
  return { x: cx + nx * (hx + out), z: cz + nz * (hz + out), h: Math.atan2(nx, nz) };
}

// 招牌 → 能干什么
const KIND_BY_SIGN = { 0: 'shop', 24: 'shop', 6: 'shop', 14: 'netcafe', 15: 'pool', 7: 'barber', 10: 'express' };
for (const s of SIGN.EATERY) KIND_BY_SIGN[s] = 'eat';
// 营业时间（小时，超过 24 表示开到第二天凌晨）
export const HOURS = { eat: [6, 22], shop: [7, 23], netcafe: [0, 24], pool: [10, 27], barber: [9, 20], home: [0, 24], express: [8, 20], door: [0, 24], table: [0, 24], bed: [0, 24] };
export function isOpen(kind, hour) {
  const [a, b] = HOURS[kind];
  return b > 24 ? hour >= a || hour < b - 24 : hour >= a && hour < b;
}

function label(text, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = `bold 30px ${FONT}`;
  const w = Math.min(240, x.measureText(text).width + 30);
  x.fillStyle = 'rgba(20,22,26,0.7)';
  x.beginPath(); x.roundRect(128 - w / 2, 10, w, 44, 10); x.fill();
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, fog: false }));
  s.scale.set(1.7, 0.42, 1);
  s.position.y = 2.15;
  s.renderOrder = 5;
  return s;
}

// 门口的提示牌：图标 + 店名 + 营业时间
function hoursText(kind) {
  const [a, b] = HOURS[kind];
  if (a === 0 && b === 24) return '24 小时';
  return `${a}:00–${b > 24 ? b - 24 : b}:00`;
}
function spotSign(name, kind) {
  const st = POI[kind];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.font = `bold 40px ${FONT}`;
  const w = Math.min(500, Math.max(x.measureText(name).width, 150) + 130);
  const x0 = 256 - w / 2;
  x.fillStyle = 'rgba(20,22,26,0.78)';
  x.beginPath(); x.roundRect(x0, 14, w, 100, 50); x.fill();
  x.fillStyle = st.color;
  x.beginPath(); x.arc(x0 + 50, 64, 38, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 4; x.stroke();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `bold 44px ${FONT}`; x.fillText(st.ch, x0 + 50, 66);
  x.textAlign = 'left';
  x.font = `bold 38px ${FONT}`; x.fillText(name, x0 + 104, 50);
  x.font = `26px ${FONT}`; x.fillStyle = 'rgba(255,255,255,0.75)';
  x.fillText(kind === 'home' ? '按 E 进屋' : kind === 'express' ? `营业 ${hoursText(kind)}　按 E 领件派送` : `营业 ${hoursText(kind)}　按 E 进店`, x0 + 104, 90);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(3.4, 0.85, 1);
  sp.renderOrder = 6;
  return sp;
}

export class Life {
  constructor(scene, M, W) {
    this.W = W;
    this.day = 1;
    this.minutes = 15 * 60 + 30;  // 第一天下午三点半到家
    this.needs = { hunger: 70, energy: 75, mood: 45 };
    this.spots = [];
    for (const b of W.buildings) {
      if (!(b.shop > 0)) continue;
      const kind = KIND_BY_SIGN[b.sign];
      if (!kind) continue;
      const p = frontPoint(b, 1.4);
      this.spots.push({ kind, x: p.x, z: p.z, h: p.h, b, name: SIGN_NAMES[b.sign] });
    }
    // 剧情地点：离镇中心最近的那家
    const nearest = (pred, cx = 0, cz = 0) => {
      let best = null, bd = 1e9;
      for (const b of W.buildings) if (pred(b)) { const d = Math.hypot((b.x0 + b.x1) / 2 - cx, (b.z0 + b.z1) / 2 - cz); if (d < bd) { bd = d; best = b; } }
      return best;
    };
    const shopB = (sign, cx, cz) => nearest((b) => b.shop > 0 && b.sign === sign, cx, cz) || nearest((b) => b.shop > 0 && b.frontage, cx, cz);
    const homeB = nearest((b) => b.frontage && !(b.shop > 0) && b.floors >= 3, -95, 80);
    const zhangB = nearest((b) => b.frontage && !(b.shop > 0) && b.floors >= 2, 150, -140);
    this.places = {
      home: { b: homeB, name: '家', kind: 'home' },
      aqiang: { b: shopB(9, 30, 20), name: '电动车维修' },
      laowang: { b: shopB(0, -20, -20), name: '兴旺超市' },
      xiaofang: { b: shopB(7, -40, 40), name: '小芳美发' },
      netcafe: { b: shopB(14, 40, -40), name: '星空网咖' },
      pool: { b: shopB(15, 40, 40), name: '台球 棋牌' },
      restaurant: { b: shopB(11, 0, 0), name: '家常菜馆' },
      zhang: { b: zhangB, name: '张师傅家' },
    };
    for (const k in this.places) {
      const P = this.places[k];
      const p = frontPoint(P.b, 1.4);
      Object.assign(P, { id: k, x: p.x, z: p.z, h: p.h });
    }
    this.spots.push({ kind: 'home', x: this.places.home.x, z: this.places.home.z, b: homeB, name: '家' });

    // 每个能进的地方：门口浮着的提示牌 + 地上的光圈（站进去按 E）
    for (const sp of this.spots) {
      const g = new THREE.Group();
      const y = W.ground.heightAt(sp.x, sp.z);
      g.position.set(sp.x, y, sp.z);
      const sign = spotSign(sp.name, sp.kind);
      sign.position.y = 2.0;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 40), new THREE.MeshBasicMaterial({
        color: POI[sp.kind].color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      g.add(sign, ring);
      g.visible = false;
      scene.add(g);
      sp.marker = { g, sign, ring, open: true };
    }

    // 熟人
    const npcDefs = [
      ['aqiang', '阿强', 'aqiang', { top: '#2f4f6f', pants: '#2b2b2b' }, 1.2],
      ['laowang', '老王', 'laowang', { top: '#d9d4c8', pants: '#3a3a40', old: true }, 1.6],
      ['xiaofang', '小芳', 'xiaofang', { top: '#e48fb0', pants: '#2f3b55', long: true }, 1.2],
      ['gangzi', '刚子', 'netcafe', { top: '#1e1e1e', pants: '#4a4a4a' }, 1.4],
      ['zhang', '张师傅', 'zhang', { top: '#5a4a3a', pants: '#2b2b2b', old: true }, 1.4],
    ];
    this.npcs = {};
    for (const [id, name, at, look, side] of npcDefs) {
      const P = this.places[at];
      const v = pedGeos(look);
      const g = new THREE.Group();
      const body = new THREE.Mesh(v.body, M.vc);
      const l1 = new THREE.Mesh(v.leg, M.vc), l2 = new THREE.Mesh(v.leg, M.vc);
      l1.position.set(0.09, 0.84, 0); l2.position.set(-0.09, 0.84, 0);
      body.castShadow = l1.castShadow = l2.castShadow = true;
      g.add(body, l1, l2, label(name, '#ffd86b'));
      // 站在门口，稍微偏一边，别挡住门
      const tx = Math.cos(P.h), tz = -Math.sin(P.h);
      const x = P.x + tx * side, z = P.z + tz * side;
      g.position.set(x, W.ground.heightAt(x, z), z);
      g.rotation.y = P.h;
      scene.add(g);
      W.col.addCircle(x, z, 0.35, 2);
      this.npcs[id] = { id, name, g, body, x, z, h: P.h, place: at, phase: Math.random() * 6 };
    }
    this.t = 0;
  }

  get hour() { return this.minutes / 60; }
  clock() { const m = Math.floor(this.minutes); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  stamp() { return `第${this.day}天 ${this.clock()}`; }

  // 推进时间（分钟），同时消耗需求
  advance(min, run = false) {
    const n = this.needs;
    n.hunger = Math.max(0, n.hunger - (min * 100) / (16 * 60));
    n.energy = Math.max(0, n.energy - ((min * 100) / (18 * 60)) * (run ? 1.8 : 1) * (n.hunger < 10 ? 1.6 : 1));
    n.mood += (50 - n.mood) * Math.min(1, min / 600);
    if (n.hunger < 15) n.mood = Math.max(0, n.mood - min * 0.04);
    this.minutes += min;
    let newDay = false;
    while (this.minutes >= 1440) { this.minutes -= 1440; this.day++; newDay = true; }
    return newDay;
  }

  // 一直睡到第二天早上（或指定钟点）
  sleepUntil(hour = 7) {
    let min = hour * 60 - this.minutes;
    if (min <= 0) min += 1440;
    const n = this.needs;
    this.advance(min);
    n.energy = 100;
    n.hunger = Math.max(5, n.hunger);
    n.mood = Math.min(100, n.mood + 8);
    return min;
  }

  add(key, v) { this.needs[key] = Math.max(0, Math.min(100, this.needs[key] + v)); }

  // 熟人轻微晃动，靠近时转头看你
  update(dt, F) {
    this.t += dt;
    // 提示牌：40 米内显示，远了渐隐；关门的变灰
    const h = this.hour;
    for (const sp of this.spots) {
      const m = sp.marker;
      if (!m) continue;
      const d = Math.hypot(F.pos.x - sp.x, F.pos.z - sp.z);
      m.g.visible = d < 45;
      if (!m.g.visible) continue;
      const open = isOpen(sp.kind, h);
      const fade = Math.min(1, (45 - d) / 10);
      m.sign.material.opacity = fade * (open ? 1 : 0.45);
      m.sign.material.color.setScalar(open ? 1 : 0.55);
      m.sign.position.y = 2.0 + Math.sin(this.t * 2 + sp.x) * 0.05;
      m.ring.visible = open && d < 22;
      m.ring.material.opacity = (0.35 + Math.sin(this.t * 3) * 0.15) * (d < 2.6 ? 1.6 : 1);
    }
    for (const id in this.npcs) {
      const p = this.npcs[id];
      const d = Math.hypot(F.pos.x - p.x, F.pos.z - p.z);
      const target = d < 6 ? Math.atan2(F.pos.x - p.x, F.pos.z - p.z) : p.h;
      let a = target - p.g.rotation.y;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      p.g.rotation.y += a * Math.min(1, dt * 3);
      p.body.rotation.z = Math.sin(this.t * 1.3 + p.phase) * 0.03;
    }
  }

  // 附近能说话的人 / 能进的店
  // pad：坐在车上时车身占的宽度，范围相应放大
  nearby(x, z, pad = 0) {
    let npc = null, nd = 2.4 + pad;
    for (const id in this.npcs) { const p = this.npcs[id]; const d = Math.hypot(p.x - x, p.z - z); if (d < nd) { nd = d; npc = p; } }
    let spot = null, sd = 2.6 + pad;
    for (const s of this.spots) { const d = Math.hypot(s.x - x, s.z - z); if (d < sd) { sd = d; spot = s; } }
    // 人和店都在旁边时，按 E 给离得近的那个
    if (npc && spot) { if (nd <= sd) spot = null; else npc = null; }
    return { npc, spot };
  }

  toJSON() { return { day: this.day, minutes: this.minutes, needs: this.needs }; }
  load(o) { if (!o) return; this.day = o.day; this.minutes = o.minutes; Object.assign(this.needs, o.needs); }
}
