import * as THREE from 'three';
import { pedGeos } from './models.js';
import { damp } from './util.js';

// 下车后步行的主角：W/S 前后走，A/D 转身，Shift 跑
export class Hero {
  constructor(scene, M, W) {
    this.W = W;
    const v = pedGeos({ top: '#e2582b', pants: '#17181b' });
    this.g = new THREE.Group();
    const body = new THREE.Mesh(v.body, M.vc);
    this.legL = new THREE.Mesh(v.leg, M.vc);
    this.legR = new THREE.Mesh(v.leg, M.vc);
    this.legL.position.set(0.09, 0.84, 0);
    this.legR.position.set(-0.09, 0.84, 0);
    // 眼镜
    const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.012), new THREE.MeshStandardMaterial({ color: 0x151515 }));
    glasses.position.set(0, 1.6, 0.105);
    body.castShadow = this.legL.castShadow = this.legR.castShadow = true;
    this.g.add(body, this.legL, this.legR, glasses);
    this.g.visible = false;
    // 先转身再前倾：前倾绕身体自己的横轴，不会歪到一边
    this.g.rotation.order = 'YXZ';
    scene.add(this.g);
    this.pos = { x: 0, z: 0 };
    this.y = 0;
    this.heading = 0;
    this.v = 0;
    this.lean = 0;
    this.surface = 'walk';
    this.maxV = 6;
    this.len = 0.6; this.wid = 0.6;
    this.odo = 0;
    this.walk = 0;
    this.kind = 'foot';
  }

  place(x, z, h) {
    this.pos.x = x; this.pos.z = z; this.heading = h; this.v = 0;
    this.y = this.W.ground.heightAt(x, z);
    this.sync();
  }

  update(dt, inp, dyn) {
    this.heading += inp.steer * 2.8 * dt;
    const run = inp.run;
    const target = inp.throttle ? (run ? 6.0 : 2.1) : inp.brake ? -1.3 : 0;
    this.v = damp(this.v, target, 8, dt);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * this.v * dt;
    this.pos.z += fz * this.v * dt;
    this.W.col.resolve(this.pos, 0.35, dyn);
    const g = this.W.ground.heightAt(this.pos.x, this.pos.z);
    this.y = damp(this.y, g, 20, dt);
    this.walk += Math.abs(this.v) * dt * (run ? 3.2 : 5.2);
    this.sync();
    return { impact: 0 };
  }

  sync() {
    const sw = Math.abs(this.v) > 0.1 ? Math.sin(this.walk) * (Math.abs(this.v) > 3 ? 0.8 : 0.45) : 0;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
    const bob = Math.abs(this.v) > 0.1 ? Math.abs(Math.cos(this.walk)) * 0.04 : 0;
    this.g.position.set(this.pos.x, this.y + bob, this.pos.z);
    this.g.rotation.y = this.heading;
    this.g.rotation.x = Math.abs(this.v) > 3 ? 0.1 : 0;
  }
}
