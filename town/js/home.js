import * as THREE from 'three';
import { ModelBuilder } from './util.js';
import { pedGeos } from './models.js';
import { FONT } from './textures.js';

// 家里：一层自建房的客厅 + 饭桌 + 厨房角 + 小卧室。
// 屋子放在地图外面的地下（玩家看不到），进门就是把人挪进来。
const O = { x: 560, z: -560, y: -30 };
const RX = 6, RZ = 4.5, H = 2.9;      // 半宽、半深、层高

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function label(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = `bold 28px ${FONT}`;
  const w = Math.min(240, x.measureText(text).width + 30);
  x.fillStyle = 'rgba(20,22,26,0.75)';
  x.beginPath(); x.roundRect(128 - w / 2, 10, w, 44, 10); x.fill();
  x.fillStyle = '#ffd86b'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, fog: false }));
  s.scale.set(1.5, 0.37, 1);
  return s;
}

export class Home {
  constructor(scene, M, W, life) {
    this.W = W;
    this.life = life;
    this.origin = O;
    const g = new THREE.Group();
    g.position.set(O.x, O.y, O.z);
    scene.add(g);
    this.g = g;

    // ---- 材质 ----
    const floorTex = canvasTex(256, 256, (x) => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        x.fillStyle = (i + j) % 2 ? '#e9e6df' : '#efece6'; x.fillRect(i * 64, j * 64, 64, 64);
      }
      x.fillStyle = 'rgba(0,0,0,0.12)';
      for (let i = 0; i <= 4; i++) { x.fillRect(i * 64 - 1, 0, 2, 256); x.fillRect(0, i * 64 - 1, 256, 2); }
    });
    floorTex.repeat.set(RX * 2 / 1.6, RZ * 2 / 1.6);
    const wallTex = canvasTex(256, 256, (x) => {
      x.fillStyle = '#f1eee6'; x.fillRect(0, 0, 256, 256);
      x.fillStyle = '#9cc7b4'; x.fillRect(0, 160, 256, 96);       // 下半截刷的绿漆墙裙
      x.fillStyle = '#7fae9a'; x.fillRect(0, 156, 256, 5);
      x.globalAlpha = 0.06; x.fillStyle = '#6b5a40';
      for (let i = 0; i < 30; i++) x.fillRect(Math.random() * 256, Math.random() * 150, 2 + Math.random() * 3, 20 + Math.random() * 60);
      x.globalAlpha = 1;
    });
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
    const floorM = std({ map: floorTex, roughness: 0.35 });
    const wallM = std({ map: wallTex, side: THREE.DoubleSide });
    const ceilM = std({ color: 0xf4f2ec, side: THREE.DoubleSide });

    // ---- 房间 ----
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), floorM);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), ceilM);
    ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
    ceil.castShadow = true;
    g.add(floor, ceil);
    const wall = (w, x, z, ry) => {
      const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set(w / 2.9, 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), std({ map: t, side: THREE.DoubleSide }));
      m.position.set(x, H / 2, z); m.rotation.y = ry;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };
    wall(RX * 2, 0, -RZ, 0);
    wall(RX * 2, 0, RZ, Math.PI);
    wall(RZ * 2, -RX, 0, Math.PI / 2);
    wall(RZ * 2, RX, 0, -Math.PI / 2);
    // 卧室隔墙（留门洞）：x = 2，门洞 z ∈ [-0.6, 0.6]
    wall(RZ - 0.6, 2, -(RZ + 0.6) / 2, Math.PI / 2);
    wall(RZ - 0.6, 2, (RZ + 0.6) / 2, Math.PI / 2);

    // ---- 家具（顶点色合并成一个网格） ----
    const mb = new ModelBuilder();
    const wood = '#8a5a34', dark = '#3b2a1e';
    // 大门（南墙，偏左）
    mb.box(1.0, 2.1, 0.06, '#7a4a2a', -3.5, 1.05, RZ - 0.03);
    mb.box(1.15, 0.08, 0.1, '#5a3a22', -3.5, 2.12, RZ - 0.05);
    mb.box(0.06, 0.06, 0.06, '#d9b44a', -3.15, 1.0, RZ - 0.08);
    mb.box(0.5, 0.7, 0.01, '#c4241d', -3.5, 1.5, RZ - 0.07);               // 门上的福字底
    // 沙发 + 茶几（北墙）
    mb.box(2.4, 0.42, 0.85, '#6b4a3a', -2.2, 0.21, -RZ + 0.5);
    mb.box(2.4, 0.55, 0.2, '#5a3a2a', -2.2, 0.7, -RZ + 0.12);
    for (const s of [-1, 1]) mb.box(0.18, 0.62, 0.85, '#5a3a2a', -2.2 + s * 1.2, 0.31, -RZ + 0.5);
    for (let i = 0; i < 3; i++) mb.box(0.7, 0.12, 0.65, '#a8433a', -2.95 + i * 0.75, 0.48, -RZ + 0.52);
    mb.box(1.2, 0.05, 0.6, '#c8b89a', -2.2, 0.42, -RZ + 1.55);
    for (const a of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) mb.box(0.05, 0.4, 0.05, dark, -2.2 + a[0], 0.2, -RZ + 1.55 + a[1]);
    mb.cyl(0.09, 0.09, 0.08, 10, '#e8e8e2', -2.0, 0.49, -RZ + 1.5);           // 茶杯
    mb.box(0.3, 0.06, 0.2, '#e8c86a', -2.5, 0.47, -RZ + 1.6);               // 瓜子盘
    // 电视柜 + 电视（西墙）
    mb.box(0.5, 0.5, 1.8, wood, -RX + 0.28, 0.25, -1.6);
    mb.box(0.08, 0.62, 1.05, '#111', -RX + 0.32, 0.85, -1.6);
    // 饭桌 + 凳子（客厅中间偏南）
    mb.cyl(0.65, 0.65, 0.05, 20, '#b88a5a', -1.0, 0.75, 1.9);
    mb.cyl(0.08, 0.12, 0.72, 8, dark, -1.0, 0.36, 1.9);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      mb.cyl(0.17, 0.17, 0.04, 10, '#c4241d', -1.0 + Math.cos(a) * 0.95, 0.45, 1.9 + Math.sin(a) * 0.95);
      mb.cyl(0.13, 0.18, 0.43, 8, '#a51e18', -1.0 + Math.cos(a) * 0.95, 0.215, 1.9 + Math.sin(a) * 0.95);
    }
    // 桌上的菜
    for (const [dx, dz, col] of [[0, 0, '#8a2f1e'], [0.3, 0.2, '#3d7a2e'], [-0.3, 0.15, '#e8c23a'], [0.05, -0.3, '#c45a2a']]) {
      mb.cyl(0.14, 0.1, 0.06, 12, '#f2f0ea', -1.0 + dx, 0.8, 1.9 + dz);
      mb.cyl(0.11, 0.11, 0.03, 12, col, -1.0 + dx, 0.83, 1.9 + dz);
    }
    mb.cyl(0.18, 0.15, 0.2, 12, '#d8d4c8', -0.6, 0.87, 2.3);                // 电饭锅
    // 厨房角（西南）：灶台、锅、冰箱
    mb.box(2.0, 0.85, 0.6, '#d8d2c4', -RX + 1.3, 0.425, RZ - 0.32);
    mb.box(2.0, 0.04, 0.62, '#9a9a96', -RX + 1.3, 0.87, RZ - 0.32);
    mb.cyl(0.2, 0.16, 0.14, 14, '#2b2b2b', -RX + 0.9, 0.96, RZ - 0.32);
    mb.cyl(0.17, 0.17, 0.2, 14, '#b9bec3', -RX + 1.6, 0.99, RZ - 0.3);
    mb.box(0.7, 1.7, 0.65, '#ecebe6', -RX + 0.4, 0.85, RZ - 1.4);
    mb.box(0.03, 0.4, 0.03, '#9a9a96', -RX + 0.77, 1.2, RZ - 1.6);
    // 卧室：床、衣柜、书桌
    mb.box(1.6, 0.45, 2.1, wood, RX - 1.0, 0.225, -RZ + 1.15);
    mb.box(1.5, 0.15, 2.0, '#e8e2d8', RX - 1.0, 0.52, -RZ + 1.15);
    mb.box(1.5, 0.08, 1.3, '#c4384a', RX - 1.0, 0.63, -RZ + 1.5);            // 大红花被子
    mb.box(0.6, 0.12, 0.35, '#f2f0ea', RX - 1.0, 0.65, -RZ + 0.35);
    mb.box(1.6, 1.0, 0.08, wood, RX - 1.0, 0.75, -RZ + 0.05);
    mb.box(0.6, 2.0, 1.4, '#a06a3a', RX - 0.32, 1.0, RZ - 1.0);
    mb.box(1.1, 0.06, 0.55, wood, 3.0, 0.75, RZ - 0.35);
    mb.box(0.4, 0.3, 0.3, '#d8d4c8', 3.0, 0.93, RZ - 0.4);                   // 旧电脑
    mb.box(0.35, 0.25, 0.02, '#1a2a3a', 3.0, 1.0, RZ - 0.56);
    // 墙上：挂历、钟、奖状
    mb.box(0.55, 0.75, 0.02, '#f2f0ea', 0.6, 1.8, -RZ + 0.02);
    mb.box(0.55, 0.2, 0.025, '#c4241d', 0.6, 2.08, -RZ + 0.03);
    mb.cyl(0.18, 0.18, 0.03, 16, '#f2f0ea', -3.8, 2.2, -RZ + 0.03, Math.PI / 2);
    mb.box(0.6, 0.45, 0.02, '#e8c23a', RX - 0.02, 1.7, -1.0, 0, Math.PI / 2);
    // 日光灯
    mb.box(1.2, 0.05, 0.12, '#ffffff', -1.5, H - 0.04, 0);
    mb.box(1.2, 0.05, 0.12, '#ffffff', 4.0, H - 0.04, -1.5);
    const furn = new THREE.Mesh(mb.build(), M.vc);
    furn.castShadow = furn.receiveShadow = true;
    g.add(furn);
    // 电视屏幕微光
    this.tv = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.55), new THREE.MeshBasicMaterial({ color: 0x3a5a7a }));
    this.tv.position.set(-RX + 0.37, 0.87, -1.6); this.tv.rotation.y = Math.PI / 2;
    g.add(this.tv);

    // 灯：屋里自己亮着，不受外面昼夜影响
    const l1 = new THREE.PointLight(0xfff2dc, 9, 14, 1.4); l1.position.set(-1.5, H - 0.3, 0.5);
    const l2 = new THREE.PointLight(0xffe8c8, 5, 9, 1.4); l2.position.set(4, H - 0.3, -1.2);
    g.add(l1, l2);
    this.lights = [l1, l2];

    // ---- 碰撞、地面高度 ----
    const C = W.col;
    const wx = (lx) => O.x + lx, wz = (lz) => O.z + lz;
    const box = (x0, z0, x1, z1) => C.addBox(wx(x0), wz(z0), wx(x1), wz(z1), O.y + H);
    box(-RX - 1, -RZ - 1, RX + 1, -RZ);            // 四面墙
    box(-RX - 1, RZ, RX + 1, RZ + 1);
    box(-RX - 1, -RZ, -RX, RZ);
    box(RX, -RZ, RX + 1, RZ);
    box(1.95, -RZ, 2.05, -0.6);                    // 隔墙
    box(1.95, 0.6, 2.05, RZ);
    box(-3.4, -RZ, -1.0, -RZ + 0.95);              // 沙发
    box(-RX, -2.5, -RX + 0.55, -0.7);              // 电视柜
    box(-RX, RZ - 0.62, -RX + 2.3, RZ);            // 灶台
    box(-RX, RZ - 1.75, -RX + 0.75, RZ - 1.05);    // 冰箱
    box(RX - 1.8, -RZ, RX, -RZ + 2.2);             // 床
    box(RX - 0.62, RZ - 1.7, RX, RZ - 0.3);        // 衣柜
    C.addCircle(wx(-1.0), wz(1.9), 0.7, O.y + 1);  // 饭桌
    W.ground.addSlab(wx(-RX), wz(-RZ), wx(RX), wz(RZ), O.y);

    // ---- 屋里能互动的地方 ----
    const spot = (kind, name, lx, lz, text) => {
      const s = label(text);
      s.position.set(lx, 1.9, lz);
      g.add(s);
      return { kind, name, x: wx(lx), z: wz(lz), indoor: true, sprite: s };
    };
    this.spots = [
      spot('door', '出门', -3.5, RZ - 0.9, '大门 · 按 E 出门'),
      spot('table', '饭桌', -1.0, 0.75, '饭桌 · 按 E 吃饭'),
      spot('bed', '床', RX - 2.3, -RZ + 1.4, '床 · 按 E 睡觉 / 存档'),
    ];
    this.entry = { x: wx(-3.5), z: wz(RZ - 3.3), h: Math.PI };

    // ---- 妈 ----
    const v = pedGeos({ top: '#8a5a7a', pants: '#3a3a40', old: true });
    const mg = new THREE.Group();
    const body = new THREE.Mesh(v.body, M.vc);
    const l1g = new THREE.Mesh(v.leg, M.vc), l2g = new THREE.Mesh(v.leg, M.vc);
    l1g.position.set(0.09, 0.84, 0); l2g.position.set(-0.09, 0.84, 0);
    body.castShadow = true;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: 0x6b8fb5 }));
    apron.position.set(0, 1.0, 0.12);
    const nameTag = label('妈');
    nameTag.position.y = 2.1;
    mg.add(body, l1g, l2g, apron, nameTag);
    scene.add(mg);
    this.mom = { id: 'mom', name: '妈', g: mg, body, x: 0, z: 0, h: 0, place: 'home', phase: 0, indoor: true };
    this.momCircle = C.addCircle(0, 0, 0.35, O.y + 2);
    this.placeMom();
  }

  // 妈在哪：白天在灶台边，饭点在饭桌，夜里回屋睡了
  placeMom() {
    const h = this.life.hour;
    let lx, lz, face;
    if (h >= 22.5 || h < 6) { this.mom.g.visible = false; this.mom.away = true; this.setMom(9999, 9999, 0); return; }
    this.mom.away = false;
    this.mom.g.visible = true;
    if (h >= 17 && h < 20) { lx = 0.15; lz = 2.2; face = -Math.PI / 2; }
    else { lx = -RX + 1.3; lz = RZ - 1.1; face = 0; }
    this.setMom(O.x + lx, O.z + lz, face + Math.PI);
  }

  setMom(x, z, h) {
    const m = this.mom;
    if (m.x === x && m.z === z) return;
    m.x = x; m.z = z; m.h = h;
    m.g.position.set(x, O.y, z);
    m.g.rotation.y = h;
    this.momCircle.x = x; this.momCircle.z = z;
    // 碰撞格子是按位置分桶的，挪了位置要重新登记
    this.W.col.all.splice(this.W.col.all.indexOf(this.momCircle), 1);
    for (const arr of this.W.col.grid.values()) { const i = arr.indexOf(this.momCircle); if (i >= 0) arr.splice(i, 1); }
    this.momCircle = this.W.col.addCircle(x, z, 0.35, O.y + 2);
  }

  inside(x, z) { return Math.abs(x - O.x) < RX + 2 && Math.abs(z - O.z) < RZ + 2; }

  update(dt) {
    this.t = (this.t || 0) + dt;
    this.tv.material.color.setHSL(0.58 + Math.sin(this.t * 0.7) * 0.05, 0.35, 0.25 + Math.sin(this.t * 3.1) * 0.05);
    this.placeT = (this.placeT || 0) - dt;
    if (this.placeT <= 0) { this.placeT = 1; this.placeMom(); }
  }
}
