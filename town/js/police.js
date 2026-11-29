import * as THREE from 'three';
import * as L from './layout.js';
import * as MD from './models.js';
import { damp, wrapAngle } from './util.js';

// 通缉等级 + 警车追捕。警车沿路网（路口图）寻路，看得见你时直接冲过来。
const MAX_STARS = 5;

export class Police {
  constructor(scene, M, W, traffic) {
    this.scene = scene; this.M = M; this.W = W; this.traffic = traffic;
    this.stars = 0;
    this.units = [];
    this.lost = 0;          // 多久没被看见
    this.seen = false;
    this.spawnT = 0;
    this.bustT = 0;
    this.t = 0;
    this._circles = [];
    // 路网图
    this.nodes = L.INTERSECTIONS.map((I, i) => ({ i, x: I.x, z: I.z, I, adj: [] }));
    const byI = new Map(this.nodes.map((n) => [n.I, n]));
    for (const r of L.ROADS) {
      for (let k = 0; k + 1 < r.inters.length; k++) {
        const a = byI.get(r.inters[k].I), b = byI.get(r.inters[k + 1].I);
        const c = Math.abs(r.inters[k + 1].s - r.inters[k].s);
        a.adj.push([b, c]); b.adj.push([a, c]);
      }
    }
    this.byI = byI;
  }

  get maxStars() { return MAX_STARS; }

  // 犯事了
  crime(n) {
    const before = this.stars;
    this.stars = Math.min(MAX_STARS, this.stars + n);
    this.lost = 0;
    return this.stars > before;
  }

  // 视线是否被楼挡住
  los(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(d / 3);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.W.col.blocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 1.6)) return false;
    }
    return true;
  }

  // 附近有没有警察看到（巡逻车或追捕车）
  witnessed(x, z, range = 70) {
    for (const a of this.traffic.list) {
      if (a.type !== 'police') continue;
      if (Math.hypot(a.x - x, a.z - z) < range && this.los(a.x, a.z, x, z)) return true;
    }
    for (const u of this.units) if (Math.hypot(u.x - x, u.z - z) < range && this.los(u.x, u.z, x, z)) return true;
    return false;
  }

  // 某点附近的路网节点（带到达代价）
  entry(x, z) {
    let best = null, bd = 1e9;
    for (const r of L.ROADS) {
      const along = r.axis === 'x' ? x : z, perp = Math.abs((r.axis === 'x' ? z : x) - r.c);
      if (along < r.a0 || along > r.a1 || perp > r.hw + 12) continue;
      if (perp < bd) { bd = perp; best = r; }
    }
    if (best) {
      const s = best.axis === 'x' ? x : z;
      const its = best.inters;
      let prev = null, next = null;
      for (const it of its) { if (it.s <= s) prev = it; else { next = it; break; } }
      const out = [];
      if (prev) out.push([this.byI.get(prev.I), Math.abs(s - prev.s)]);
      if (next) out.push([this.byI.get(next.I), Math.abs(next.s - s)]);
      if (out.length) return out;
    }
    let n0 = null, d0 = 1e9;
    for (const n of this.nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < d0) { d0 = d; n0 = n; } }
    return [[n0, d0]];
  }

  route(x0, z0, x1, z1) {
    const dist = new Map(), prev = new Map();
    const open = [];
    for (const [n, c] of this.entry(x0, z0)) { dist.set(n, c); open.push(n); }
    const goals = new Map(this.entry(x1, z1));
    while (open.length) {
      open.sort((a, b) => dist.get(a) - dist.get(b));
      const n = open.shift();
      for (const [m, c] of n.adj) {
        const nd = dist.get(n) + c;
        if (nd < (dist.get(m) ?? 1e9)) { dist.set(m, nd); prev.set(m, n); if (!open.includes(m)) open.push(m); }
      }
    }
    let best = null, bc = 1e9;
    for (const [g, c] of goals) { const t = (dist.get(g) ?? 1e9) + c; if (t < bc) { bc = t; best = g; } }
    const path = [];
    for (let n = best; n; n = prev.get(n)) path.unshift({ x: n.x, z: n.z });
    return path;
  }

  makeUnit(x, z, h, from = null) {
    let mesh, bar;
    if (from) { mesh = from.mesh; bar = from.bar; }
    else {
      mesh = new THREE.Mesh(MD.sedanGeo('#f4f4f2', true), this.M.vcShiny);
      mesh.castShadow = true;
      bar = MD.policeBar();
      mesh.add(bar.group);
      this.scene.add(mesh);
    }
    const u = { mesh, bar, x, z, h, v: from ? from.v : 6, path: [], repath: 0, stuck: 0, rev: 0, len: 4.4, wid: 1.8 };
    this.units.push(u);
    return u;
  }

  spawnUnit(px, pz) {
    // 优先把附近的巡逻车拉进来
    for (const a of this.traffic.list) {
      if (a.type === 'police' && Math.hypot(a.x - px, a.z - pz) < 160) {
        this.traffic.take(a, px, pz);
        return this.makeUnit(a.x, a.z, a.h, a);
      }
    }
    // 否则从远处路口开过来，尽量在视线外
    const cands = this.nodes.filter((n) => { const d = Math.hypot(n.x - px, n.z - pz); return d > 90 && d < 190; });
    if (!cands.length) return null;
    cands.sort((a, b) => (this.los(a.x, a.z, px, pz) ? 1 : 0) - (this.los(b.x, b.z, px, pz) ? 1 : 0) || Math.random() - 0.5);
    const n = cands[0];
    return this.makeUnit(n.x, n.z, Math.atan2(px - n.x, pz - n.z));
  }

  clear(despawn = true) {
    for (const u of this.units) {
      if (despawn) { this.scene.remove(u.mesh); u.mesh.geometry.dispose(); }
    }
    this.units.length = 0;
    this.stars = 0;
    this.lost = 0;
    this.bustT = 0;
  }

  update(dt, F, onFoot, dyn) {
    this.t += dt;
    const ev = { busted: false, lost: false };
    const px = F.pos.x, pz = F.pos.z, pv = Math.abs(F.v);
    // 巡逻车的警灯：平时不闪
    for (const a of this.traffic.list) if (a.bar) a.bar.red.emissiveIntensity = a.bar.blue.emissiveIntensity = 0.1;
    if (this.stars === 0) {
      if (this.units.length) this.clear();
      return ev;
    }
    const want = Math.min(5, this.stars + (this.stars >= 3 ? 1 : 0));
    this.spawnT -= dt;
    if (this.units.length < want && this.spawnT <= 0) { this.spawnUnit(px, pz); this.spawnT = 4; }

    this.seen = false;
    let nearest = 1e9;
    const flash = Math.floor(this.t * 6) % 2 === 0;
    for (const u of this.units) {
      const dx = px - u.x, dz = pz - u.z, d = Math.hypot(dx, dz);
      nearest = Math.min(nearest, d);
      const sees = d < 90 && this.los(u.x, u.z, px, pz);
      if (sees) this.seen = true;
      let tx, tz;
      if (sees && d < 60) {
        tx = px + Math.sin(F.heading) * F.v * 0.5; tz = pz + Math.cos(F.heading) * F.v * 0.5;
        u.path.length = 0;
      } else {
        u.repath -= dt;
        if (u.repath <= 0 || !u.path.length) { u.path = this.route(u.x, u.z, px, pz); u.repath = 1.5; }
        while (u.path.length && Math.hypot(u.path[0].x - u.x, u.path[0].z - u.z) < 7) u.path.shift();
        if (u.path.length) { tx = u.path[0].x; tz = u.path[0].z; } else { tx = px; tz = pz; }
      }
      const ang = wrapAngle(Math.atan2(tx - u.x, tz - u.z) - u.h);
      let target = 19 * Math.max(0.3, Math.min(1, 1 - Math.abs(ang) / 1.6));
      if (d < 12) target = Math.min(target, Math.max(3, pv + 2.5));
      if (u.rev > 0) { u.rev -= dt; target = -4; }
      u.v = u.v < target ? Math.min(target, u.v + 5 * dt) : Math.max(target, u.v - 9 * dt);
      const sp = Math.abs(u.v);
      const maxYaw = (sp / 2.7) * Math.tan(Math.min(0.55, Math.atan((9 * 2.7) / Math.max(sp * sp, 0.01))));
      const turn = Math.max(-maxYaw, Math.min(maxYaw, ang * 3));
      u.h += (u.v >= 0 ? turn : -turn) * dt;
      const fx = Math.sin(u.h), fz = Math.cos(u.h);
      u.x += fx * u.v * dt; u.z += fz * u.v * dt;
      // 碰撞（只和建筑等静态物体 + 其他车辆）
      let hit = false;
      for (const k of [1.2, -1.2]) {
        const c = { x: u.x + fx * k, z: u.z + fz * k };
        if (this.W.col.resolve(c, 0.95, dyn)) {
          u.x += c.x - (u.x + fx * k); u.z += c.z - (u.z + fz * k); hit = true;
        }
      }
      if (hit && Math.abs(u.v) < 2 && u.rev <= 0) u.stuck += dt; else u.stuck = Math.max(0, u.stuck - dt);
      if (u.stuck > 1.0) { u.rev = 1.1; u.stuck = 0; u.v = 0; }
      u.mesh.position.set(u.x, 0.01, u.z);
      u.mesh.rotation.y = u.h;
      u.bar.red.emissiveIntensity = flash ? 3 : 0.2;
      u.bar.blue.emissiveIntensity = flash ? 0.2 : 3;
    }
    this.nearest = nearest;

    // 抓人：警车贴上来、你又跑不动
    const close = this.units.some((u) => Math.hypot(px - u.x, pz - u.z) < (onFoot ? 3.2 : 4.2));
    if (close && pv < (onFoot ? 3 : 2)) this.bustT += dt; else this.bustT = Math.max(0, this.bustT - dt);
    if (this.bustT > 1.5) { ev.busted = true; return ev; }

    // 甩掉
    if (this.seen) this.lost = 0; else this.lost += dt;
    if (this.lost > 9 + this.stars * 3) { ev.lost = true; this.clear(); }
    return ev;
  }

  // 给玩家和车流用的障碍
  circles() {
    const out = this._circles; out.length = 0;
    for (const u of this.units) {
      const fx = Math.sin(u.h), fz = Math.cos(u.h);
      out.push({ t: 1, x: u.x + fx * 1.2, z: u.z + fz * 1.2, r: 0.95, h: 2, police: u });
      out.push({ t: 1, x: u.x - fx * 1.2, z: u.z - fz * 1.2, r: 0.95, h: 2, police: u });
    }
    return out;
  }
  obstacles() { return this.units.map((u) => ({ x: u.x, z: u.z, len: u.len, wid: u.wid, police: true })); }
}
