import { damp } from './util.js';
import { onRoad } from './layout.js';
import { slide } from './scooter.js';

// 抢来 / 开走的车：通用的自行车运动学模型（汽车不侧倾，两轮车侧倾）
const SPEC = {
  car: { maxV: 22, accel: 4.2, L: 2.7, fp: [0.36, 1.2, 0.1] },
  police: { maxV: 24, accel: 4.6, L: 2.7, fp: [0.36, 1.2, 0.1] },
  van: { maxV: 19, accel: 3.4, L: 2.5, fp: [0.36, 1.45, 1.2] },
  truck: { maxV: 17, accel: 2.8, L: 3.0, fp: [0.38, 1.7, 1.7] },
  trike: { maxV: 11, accel: 2.6, L: 1.6, fp: [0, 1.6, 0.5], lean: 0.3 },
  ebike: { maxV: 12, accel: 3.0, L: 1.3, fp: [0, 1.62, -0.2], lean: 1 },
};
const _c = [{ x: 0, z: 0 }, { x: 0, z: 0 }];

export class CarDrive {
  constructor(W, a) {
    this.W = W;
    this.a = a;
    this.kind = 'car';
    this.type = a.type;
    this.spec = SPEC[a.type] || SPEC.car;
    this.maxV = this.spec.maxV;
    this.len = a.len; this.wid = a.wid;
    this.pos = { x: a.x, z: a.z };
    this.heading = a.h;
    this.v = 0;
    this.y = 0;
    this.lean = 0;
    this.steer = 0;
    this.odo = 0;
    this.surface = 'road';
    this.fp = this.spec.fp;
  }

  update(dt, inp, dyn) {
    const ev = { impact: 0 };
    const S = this.spec;
    this.surface = onRoad(this.pos.x, this.pos.z) ? 'road' : this.W.ground.heightAt(this.pos.x, this.pos.z) > 0 ? 'walk' : 'dirt';
    const maxV = this.surface === 'dirt' ? S.maxV * 0.55 : S.maxV;
    let v = this.v;
    if (inp.throttle && v >= -0.05) v += (S.accel * (1 - Math.pow(Math.max(0, v) / maxV, 2)) + 0.3) * dt;
    if (inp.brake) {
      if (v > 0.1) v -= 9 * dt;
      else if (!inp.throttle) v = Math.max(-4, v - 3 * dt);
    }
    if (inp.handbrake) v = v > 0 ? Math.max(0, v - 12 * dt) : Math.min(0, v + 12 * dt);
    const drag = (this.surface === 'dirt' ? 1.6 : 0.3) + 0.004 * v * v;
    if (v > 0) v = Math.max(0, v - drag * dt * (inp.throttle ? 0.3 : 1));
    else if (v < 0 && !inp.brake) v = Math.min(0, v + 2.5 * dt);
    if (v > maxV) v = damp(v, maxV, 2, dt);

    this.steer = damp(this.steer, inp.steer, 6, dt);
    const sp = Math.abs(v);
    const maxSteer = Math.min(0.6, Math.atan((9 * S.L) / Math.max(sp * sp, 0.01)));
    const yawRate = (v / S.L) * Math.tan(this.steer * maxSteer);
    this.heading += yawRate * dt;

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * v * dt;
    this.pos.z += fz * v * dt;

    // 前后两个圆做碰撞
    const off = this.len * 0.28, r = this.wid / 2 + 0.05;
    let nx = 0, nz = 0, hit = false;
    for (let i = 0; i < 2; i++) {
      const k = i === 0 ? off : -off;
      const c = _c[i];
      c.x = this.pos.x + fx * k; c.z = this.pos.z + fz * k;
      const n = this.W.col.resolve(c, r, dyn);
      if (n) {
        this.pos.x += c.x - (this.pos.x + fx * k);
        this.pos.z += c.z - (this.pos.z + fz * k);
        nx += n[0]; nz += n[1]; hit = true;
      }
    }
    if (hit) {
      const l = Math.hypot(nx, nz) || 1;
      const r = slide(v, this.heading, [nx / l, nz / l]);
      if (r) { ev.impact = r.impact; v = r.v; this.heading = r.heading; }
    }
    this.v = v;
    this.odo += sp * dt;
    if (S.lean) this.lean = damp(this.lean, Math.max(-0.5, Math.min(0.5, -Math.atan2(v * yawRate, 9.8))) * S.lean, 6, dt);
    this.y = this.surface === 'walk' ? 0.15 : 0;
    this.sync();
    return ev;
  }

  sync() {
    const m = this.a.mesh;
    m.position.set(this.pos.x, this.y + 0.01, this.pos.z);
    m.rotation.y = this.heading;
    m.rotation.z = this.lean;
    this.a.x = this.pos.x; this.a.z = this.pos.z; this.a.h = this.heading;
  }

  // 停着的时候给别人用的碰撞圆
  circles(out) {
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const off = this.len * 0.28, r = this.wid / 2 + 0.05;
    out.push({ t: 1, x: this.pos.x + fx * off, z: this.pos.z + fz * off, r, h: 2, owner: this });
    out.push({ t: 1, x: this.pos.x - fx * off, z: this.pos.z - fz * off, r, h: 2, owner: this });
  }
}
