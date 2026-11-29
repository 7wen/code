import * as THREE from 'three';
import { SIGN, SIGN_NAMES } from './textures.js';
import { placeName } from './layout.js';

// 外卖接单：按 J 打开“外卖 App”接单 → 去店里取餐 → 限时送到居民楼
const NORMAL = { 'z+': [0, 1], 'z-': [0, -1], 'x+': [1, 0], 'x-': [-1, 0] };

function frontPoint(b, out = 1.6) {
  const [nx, nz] = NORMAL[b.front];
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2;
  return { x: cx + nx * (hx + out), z: cz + nz * (hz + out) };
}

// 点 (x,z) 到线段 (x0,z0)-(x1,z1) 的距离
export function segDist(x0, z0, x1, z1, x, z) {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)) : 0;
  return Math.hypot(x0 + dx * t - x, z0 + dz * t - z);
}

export function marker(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 2.4, 32, 1, true), mat);
  cyl.position.y = 1.2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.6, 40), mat.clone());
  ring.material.opacity = 0.8;
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.2;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 4), new THREE.MeshBasicMaterial({ color }));
  arrow.rotation.x = Math.PI;
  arrow.position.y = 3.4;
  g.add(cyl, ring, arrow);
  g.visible = false;
  g.userData.arrow = arrow;
  return g;
}

export class Jobs {
  constructor(scene, W) {
    this.W = W;
    this.shops = W.buildings.filter((b) => b.shop > 0 && SIGN.EATERY.includes(b.sign));
    this.homes = W.buildings.filter((b) => b.frontage && (b.shop ?? -1) < 1 && b.floors >= 2);
    this.pick = marker(0xffc400);
    this.drop = marker(0x3cff7a);
    scene.add(this.pick, this.drop);
    this.state = null;   // null | 'pickup' | 'deliver'
    this.timer = 0;
    this.done = 0;
    this.t = 0;
  }

  get active() { return !!this.state; }

  start(F) {
    // 找一家离自己不太远的饭店
    const near = this.shops
      .map((b) => ({ b, d: Math.hypot((b.x0 + b.x1) / 2 - F.pos.x, (b.z0 + b.z1) / 2 - F.pos.z) }))
      .filter((o) => o.d > 25 && o.d < 220)
      .sort(() => Math.random() - 0.5);
    const pick = (near[0] || { b: this.shops[(Math.random() * this.shops.length) | 0] }).b;
    this.shop = pick;
    this.shopName = SIGN_NAMES[pick.sign];
    const p = frontPoint(pick);
    this.pickPos = p;
    this.pick.position.set(p.x, 0.02, p.z);
    this.pick.visible = true;
    this.state = 'pickup';
    return `接单啦：去「${this.shopName}」取餐`;
  }

  cancel() {
    this.state = null;
    this.awaiting = false;
    this.pick.visible = this.drop.visible = false;
    return '订单已取消';
  }

  toggle(F) { return this.state ? this.cancel() : this.start(F); }

  update(dt, F) {
    this.t += dt;
    const ev = { msg: null, money: 0 };
    for (const m of [this.pick, this.drop]) {
      if (!m.visible) continue;
      m.userData.arrow.position.y = 3.3 + Math.sin(this.t * 3) * 0.2;
      m.userData.arrow.rotation.y += dt * 2;
    }
    if (!this.state) return ev;
    // 判定：这一帧走过的线段离目标多近（开得快也不会“跳过去”），圈子放大到车身也算
    let px = this.prevX ?? F.pos.x, pz = this.prevZ ?? F.pos.z;
    if (Math.hypot(F.pos.x - px, F.pos.z - pz) > 5) { px = F.pos.x; pz = F.pos.z; }   // 瞬移（读档、被抓）不算
    this.prevX = F.pos.x; this.prevZ = F.pos.z;
    const R = 3.4 + (F.wid || 0.6) / 2;
    const near = (t) => segDist(px, pz, F.pos.x, F.pos.z, t.x, t.z) < R;
    const slow = Math.abs(F.v) < 14.5;   // 52 km/h 以内开过去就算（小电驴怎么开都算）
    this.hint = null;
    if (this.state === 'pickup') {
      if (near(this.pickPos) && !slow) this.hint = '开太快了，减速开进黄圈取餐';
      if (near(this.pickPos) && slow && !this.awaiting) { this.awaiting = true; ev.atPickup = true; }
    } else {
      this.timer -= dt;
      if (near(this.dropPos) && !slow) this.hint = '开太快了，减速开进绿圈交餐';
      if (near(this.dropPos) && slow && !this.awaiting) { this.awaiting = true; ev.atDrop = true; }
      else if (this.timer <= 0 && !this.awaiting) {
        ev.money = -5;
        ev.msg = '超时了……顾客给了差评，扣 ¥5';
        this.cancel();
      }
    }
    return ev;
  }

  // 取到餐（和店员说完话之后调用）
  pickup() {
    const cands = this.homes.filter((b) => { const d = Math.hypot((b.x0 + b.x1) / 2 - this.pickPos.x, (b.z0 + b.z1) / 2 - this.pickPos.z); return d > 70 && d < 260; });
    const home = cands[(Math.random() * cands.length) | 0] || this.homes[0];
    const p = frontPoint(home, 1.4);
    this.dropPos = p;
    this.dropName = placeName(p.x, p.z);
    const dist = Math.hypot(p.x - this.pickPos.x, p.z - this.pickPos.z);
    this.timeMax = this.timer = Math.round(28 + dist / 5.5);
    this.pay = Math.round(6 + dist * 0.045);
    this.drop.position.set(p.x, 0.02, p.z);
    this.drop.visible = true;
    this.pick.visible = false;
    this.state = 'deliver';
    this.awaiting = false;
    return `取到餐了，送到${this.dropName}，限时 ${this.timer} 秒`;
  }

  // 送达（和顾客说完话之后调用）。res：对话里产生的加减钱、打赏
  complete(res, order) {
    const fast = this.timer > this.timeMax * 0.4;
    let tip = res.tip ?? (fast ? Math.round(2 + Math.random() * 5) : 0);
    const extra = (res.bonus || 0) + (order.bonus || 0);
    const money = Math.max(0, this.pay + tip + extra);
    this.done++;
    this.cancel();
    const parts = [`收入 ¥${this.pay}`];
    if (tip) parts.push(`打赏 ¥${tip}`);
    if (extra > 0) parts.push(`额外 ¥${extra}`);
    if (extra < 0) parts.push(`扣 ¥${-extra}`);
    return { money, msg: `送达！${parts.join('，')}` };
  }

  // HUD 上的任务目标
  objective() {
    if (this.state === 'pickup') return { text: `去「${this.shopName}」取餐`, target: this.pickPos, color: '#ffc400' };
    if (this.state === 'deliver') {
      const t = Math.max(0, Math.ceil(this.timer));
      return { text: `送到${this.dropName}　${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, target: this.dropPos, color: '#3cff7a', urgent: t < 15 };
    }
    return null;
  }
}
