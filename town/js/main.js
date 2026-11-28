import * as THREE from 'three';
import { createMaterials } from './textures.js';
import { buildWorld } from './world.js';
import { Player } from './scooter.js';
import { Hero } from './hero.js';
import { CarDrive } from './drive.js';
import { Police } from './police.js';
import { Jobs } from './jobs.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { placeName } from './layout.js';
import { clamp, damp, lerp } from './util.js';

const canvas = document.getElementById('game');
const loadingEl = document.getElementById('loading');
const startEl = document.getElementById('start');
const helpEl = document.getElementById('help');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.25, 2600);
scene.fog = new THREE.Fog(0xc9d2d6, 60, 520);

const hemi = new THREE.HemisphereLight(0xcfdcea, 0x7a6f5c, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SC = sun.shadow.camera;
SC.left = -70; SC.right = 70; SC.top = 70; SC.bottom = -70; SC.near = 10; SC.far = 400;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// 天空：上下渐变的大球
const skyMat = new THREE.ShaderMaterial({
  uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
  vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
    void main(){ float h = clamp(vP.y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, depthWrite: false, fog: false,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), skyMat);
sky.renderOrder = -2;
scene.add(sky);

// 时间段
const TOD = [
  { name: '上午', dir: [0.45, 0.78, 0.42], sun: '#fff0d8', sunI: 2.7, sky: '#d3dfec', gnd: '#7d725e', hemiI: 1.15, fog: '#c8d0d3', near: 70, far: 560, top: '#86a9cb', bot: '#d4dadb', hills: '#a3afb2', win: 0, shop: 0, sign: 0, lamp: 0, glow: 0, head: 0, car: 0, exp: 1.0 },
  { name: '傍晚', dir: [-0.75, 0.22, 0.3], sun: '#ffa45c', sunI: 1.9, sky: '#c69a8c', gnd: '#4d3f38', hemiI: 0.75, fog: '#cf9f84', near: 50, far: 460, top: '#5f6f9a', bot: '#eba274', hills: '#8b7d88', win: 0.55, shop: 0.35, sign: 0.6, lamp: 1.2, glow: 0.35, head: 30, car: 0.8, exp: 1.05 },
  { name: '夜晚', dir: [0.3, 0.75, -0.4], sun: '#93a8e0', sunI: 0.28, sky: '#2a3654', gnd: '#141519', hemiI: 0.4, fog: '#151b28', near: 25, far: 300, top: '#05070e', bot: '#1d2538', hills: '#1a2030', win: 1.1, shop: 0.75, sign: 1.0, lamp: 2.2, glow: 0.8, head: 80, car: 2.0, exp: 1.15 },
];

const state = { tod: 0, todFrom: TOD[0], todT: 1, camMode: 0, started: false, shake: 0, yawOff: 0, pitchOff: 0, helpOn: true };
let M, W, player, traffic, peds, hud, input, sound, hero, police, jobs, ctl;
const owned = [];   // 抢来的车
const sunDir = new THREE.Vector3();
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

function mixColor(target, a, b, t) { target.copy(_c1.set(a)).lerp(_c2.set(b), t); }

function applyTOD(a, b, t) {
  const n = (k) => lerp(a[k], b[k], t);
  mixColor(sun.color, a.sun, b.sun, t);
  sun.intensity = n('sunI');
  sunDir.set(...a.dir).lerp(_v1.set(...b.dir), t).normalize();
  mixColor(hemi.color, a.sky, b.sky, t);
  mixColor(hemi.groundColor, a.gnd, b.gnd, t);
  hemi.intensity = n('hemiI');
  mixColor(scene.fog.color, a.fog, b.fog, t);
  scene.fog.near = n('near'); scene.fog.far = n('far');
  mixColor(skyMat.uniforms.top.value, a.top, b.top, t);
  mixColor(skyMat.uniforms.bottom.value, a.bot, b.bot, t);
  for (const m of W.hillMats) mixColor(m.color, a.hills, b.hills, t);
  for (const m of M.facade) m.emissiveIntensity = n('win');
  for (const m of M.shop) m.emissiveIntensity = n('shop');
  M.sign.emissiveIntensity = n('sign');
  M.lampHead.emissiveIntensity = n('lamp');
  M.glow.opacity = n('glow');
  if (W.glow) W.glow.visible = M.glow.opacity > 0.01;
  player.headlight.intensity = n('head');
  player.m.headlight.material.emissiveIntensity = 0.4 + n('head') / 30;
  player.tailBase = 0.3 + n('car');
  player.m.ledMat.emissiveIntensity = 0.8 + n('car') * 1.2;
  player.m.glow.intensity = n('car') * 1.5;
  traffic.setNight(n('car'), 0.2 + n('car'));
  renderer.toneMappingExposure = n('exp');
}

function setTOD(i) {
  const cur = TOD[state.tod];
  state.todFrom = { ...cur };
  state.tod = i;
  state.todT = 0;
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------------- 相机 ----------------
const CAM_MODES = [
  { name: '近景跟随', dist: 4.4, h: 1.85, look: 1.15 },
  { name: '远景跟随', dist: 8.5, h: 3.6, look: 1.3 },
  { name: '第一人称', fp: true },
];
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;

function updateCamera(dt) {
  if (state.camLock) return; // 调试：固定相机
  const p = ctl;
  const mode = CAM_MODES[state.camMode];
  const sp = Math.abs(p.v);
  const [dx, dy] = input.takeDrag();
  state.yawOff -= dx * 0.006;
  state.pitchOff = clamp(state.pitchOff + dy * 0.004, -0.6, 0.9);
  if (!input.dragging && performance.now() - input.lastDrag > 900) {
    state.yawOff = damp(state.yawOff, 0, 2.5, dt);
    state.pitchOff = damp(state.pitchOff, 0, 2.5, dt);
  }
  const h = p.heading + state.yawOff;
  const fx = Math.sin(h), fz = Math.cos(h);
  // 不同载具的镜头距离：走路近一点，开车远一点
  const K = { foot: [0.75, 0.95, 1.3], scooter: [1, 1, 1], car: [1.5, 1.3, 1.05] }[p.kind];
  if (mode.fp) {
    const lean = p.lean;
    const rx = -Math.cos(p.heading), rz = Math.sin(p.heading); // 右手方向
    const [side, headH, fwd] = p.fp;
    const bx = p.pos.x + Math.sin(p.heading) * fwd - rx * side, bz = p.pos.z + Math.cos(p.heading) * fwd - rz * side;
    camera.position.set(bx + rx * Math.sin(lean) * headH, p.y + Math.cos(lean) * headH, bz + rz * Math.sin(lean) * headH);
    camLook.set(camera.position.x + fx * 10, camera.position.y - 0.9 - state.pitchOff * 6, camera.position.z + fz * 10);
    camera.up.set(rx * Math.sin(lean) * 0.6, 1, rz * Math.sin(lean) * 0.6).normalize();
    camera.lookAt(camLook);
    camera.near = 0.08;
    camInit = false;
  } else {
    camera.up.set(0, 1, 0);
    camera.near = 0.25;
    const dist = mode.dist * K[0] * (1 + (sp / p.maxV) * 0.22);
    const ch = mode.h * K[1] + state.pitchOff * 3;
    _v1.set(p.pos.x - fx * dist * Math.cos(state.pitchOff * 0.5), p.y + ch, p.pos.z - fz * dist * Math.cos(state.pitchOff * 0.5));
    // 防止相机钻进楼里
    _v2.set(p.pos.x, p.y + 1.5, p.pos.z);
    const steps = 10;
    let ok = 1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = lerp(_v2.x, _v1.x, t), y = lerp(_v2.y, _v1.y, t), z = lerp(_v2.z, _v1.z, t);
      if (W.col.blocked(x, z, y)) { ok = (i - 1) / steps; break; }
    }
    if (ok < 1) {
      // 被楼挡住：拉近一些并抬高，从头顶上看过去
      const f = Math.max(2.6 / dist, ok);
      _v1.lerpVectors(_v2, _v1, f);
      _v1.y += (1 - f) * 2.5;
    }
    if (!camInit) { camPos.copy(_v1); camInit = true; }
    camPos.x = damp(camPos.x, _v1.x, 7, dt);
    camPos.z = damp(camPos.z, _v1.z, 7, dt);
    camPos.y = damp(camPos.y, _v1.y, 5, dt);
    if (ok < 1) camPos.lerp(_v1, 0.5);
    camLook.set(p.pos.x + Math.sin(p.heading) * 2.2, p.y + mode.look * K[2], p.pos.z + Math.cos(p.heading) * 2.2);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }
  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * 1.5);
    camera.position.x += (Math.random() - 0.5) * state.shake;
    camera.position.y += (Math.random() - 0.5) * state.shake;
  }
  if (p.surface === 'dirt' && p.kind !== 'foot' && sp > 1) camera.position.y += Math.sin(performance.now() * 0.03) * 0.01 * Math.min(1, sp / 5);
  const fov = 62 + Math.min(1, sp / 12.5) * 8 + Math.max(0, sp - 12.5) * 0.4;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; }
  camera.updateProjectionMatrix();
}

// ---------------- 初始化 ----------------
function init() {
  M = createMaterials(renderer);
  W = buildWorld(scene, M);
  player = new Player(scene, M, W);
  traffic = new Traffic(scene, M, W);
  peds = new Peds(scene, M, W);
  hero = new Hero(scene, M, W);
  hero.fp = [0, 1.6, 0.12];
  police = new Police(scene, M, W, traffic);
  jobs = new Jobs(scene, W);
  ctl = player;
  state.money = loadMoney();
  input = new Input(canvas);
  hud = new Hud(W);
  sound = new Sound();
  applyTOD(TOD[0], TOD[0], 1);
  updateCamera(0.016);
  loadingEl.classList.add('hide');
  startEl.classList.add('show');
  const go = () => {
    if (state.started) return;
    state.started = true;
    startEl.classList.remove('show');
    sound.init();
    canvas.focus();
  };
  document.getElementById('goBtn').addEventListener('click', go);
  addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'Space') go(); });
  // 调试用：瞬移、快进模拟
  window.__town = {
    scene, camera, player, traffic, peds, W, M, state, setTOD, renderer, police, jobs, owned,
    get ctl() { return ctl; }, get hero() { return hero; },
    teleport(x, z, h) {
      if (ctl === player) player.reset(x, z, h);
      else if (ctl === hero) hero.place(x, z, h);
      else { ctl.pos.x = x; ctl.pos.z = z; ctl.heading = h; ctl.sync(); }
      camInit = false; updateCamera(0.016);
    },
    sim(seconds, keys = [], press = []) {
      const fake = { throttle: 0, brake: 0, steer: 0, handbrake: false, run: keys.includes('Shift') };
      for (const k of keys) {
        if (k === 'W') fake.throttle = 1; if (k === 'S') fake.brake = 1;
        if (k === 'A') fake.steer += 1; if (k === 'D') fake.steer -= 1;
      }
      const real = input;
      let once = new Set(press);
      input = { ...fake, pressed: (c) => once.has(c), endFrame() { once = new Set(); }, takeDrag: () => [0, 0], horn: false, dragging: false, lastDrag: 0 };
      try { for (let t = 0; t < seconds; t += 1 / 30) step(1 / 30); } finally { input = real; }
      return { kind: ctl.kind, x: ctl.pos.x, z: ctl.pos.z, v: ctl.v, h: ctl.heading, stars: police.stars, units: police.units.length, money: state.money };
    },
  };
  requestAnimationFrame(loop);
}

let last = performance.now();
let placeT = 0;
let place = '';
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt);
  renderer.render(scene, camera);
}

// ---------------- 上车 / 下车 / 抢车 ----------------
const STATION = { x: 8, z: -73, h: Math.PI / 2 };   // 派出所门口（镇政府旁）

function saveMoney() { try { localStorage.setItem('qingshi.money', String(state.money)); } catch (e) { /* 存不了就算了 */ } }
function loadMoney() { try { const v = parseInt(localStorage.getItem('qingshi.money'), 10); return Number.isFinite(v) ? v : 500; } catch (e) { return 500; } }

function crime(n, msg) {
  if (police.crime(n)) hud.toast(msg + '　通缉等级上升');
}

function nearestEnterable() {
  const x = hero.pos.x, z = hero.pos.z;
  let best = null, bd = 3.2;
  const consider = (d, o) => { if (d < bd) { bd = d; best = o; } };
  if (!player.riding) consider(Math.hypot(player.pos.x - x, player.pos.z - z), { kind: 'scooter' });
  for (const c of owned) consider(Math.hypot(c.pos.x - x, c.pos.z - z) - c.len * 0.3, { kind: 'owned', c });
  for (const a of traffic.list) {
    if (Math.abs(a.v) > 3.5) continue;
    consider(Math.hypot(a.x - x, a.z - z) - a.len * 0.3, { kind: 'traffic', a });
  }
  return best;
}

function enter(t) {
  if (t.kind === 'scooter') {
    player.setRiding(true);
    ctl = player;
  } else if (t.kind === 'owned') {
    ctl = t.c;
  } else {
    const a = traffic.take(t.a, hero.pos.x, hero.pos.z);
    const car = new CarDrive(W, a);
    car.v = 0;
    owned.push(car);
    ctl = car;
    if (!a.small) {
      // 司机从左边下车，骂骂咧咧地跑了
      const lx = Math.cos(a.h), lz = -Math.sin(a.h);
      peds.addRunner(scene, M, a.x + lx * 1.6, a.z + lz * 1.6, hero.pos.x, hero.pos.z);
    }
    if (a.type === 'police') crime(2, '你把警车开走了！');
    else crime(1, a.small ? '把别人的车骑走了，车主报了警' : '抢了一辆车，司机报了警');
    if (owned.length > 6) {
      // 太多的话，把最早扔掉的车收走
      const old = owned.find((c) => c !== ctl);
      owned.splice(owned.indexOf(old), 1);
      scene.remove(old.a.mesh);
    }
  }
  hero.g.visible = false;
  camInit = false;
}

function exitVehicle(force = false) {
  if (ctl === hero) return;
  if (!force && Math.abs(ctl.v) > 3) { hud.toast('车太快了，先停下来再下车'); return; }
  const lx = Math.cos(ctl.heading), lz = -Math.sin(ctl.heading);
  const off = ctl.wid / 2 + 0.6;
  ctl.v = 0;
  if (ctl === player) player.setRiding(false);
  hero.place(ctl.pos.x + lx * off, ctl.pos.z + lz * off, ctl.heading);
  hero.g.visible = true;
  ctl = hero;
  camInit = false;
}

function toggleVehicle() {
  if (ctl !== hero) { exitVehicle(); return; }
  const t = nearestEnterable();
  if (t) enter(t);
  else hud.toast('附近没有能上的车');
}

function busted() {
  const fine = Math.min(state.money, 100 * police.stars + 50);
  state.money -= fine;
  saveMoney();
  police.clear();
  jobs.cancel();
  exitVehicle(true);
  hero.place(STATION.x, STATION.z, STATION.h);
  camInit = false;
  hud.busted('被抓了', `罚款 ¥${fine}，在派出所写了份检讨。小电驴还停在原地。`);
}

// ---------------- 每帧 ----------------
const tmpCircles = [];
let wasInCross = false;
let ramCd = 0;

function step(dt) {
  const active = state.started;
  // 按键
  if (active) {
    if (input.pressed('KeyF')) toggleVehicle();
    if (input.pressed('KeyJ')) hud.toast(jobs.toggle(ctl));
    if (input.pressed('KeyC')) { state.camMode = (state.camMode + 1) % CAM_MODES.length; hud.toast('镜头：' + CAM_MODES[state.camMode].name); camInit = false; }
    if (input.pressed('KeyT')) { setTOD((state.tod + 1) % TOD.length); hud.toast('时间：' + TOD[state.tod].name); }
    if (input.pressed('KeyB') && ctl === player) { player.m.quilt.visible = !player.m.quilt.visible; hud.toast(player.m.quilt.visible ? '挡风被：装上了，暖和' : '挡风被：拆了'); }
    if (input.pressed('KeyG') && ctl === player) { player.helmet = !player.helmet; player.setRiding(true); hud.toast(player.helmet ? '头盔：戴上了' : '头盔：摘了，吹吹风'); }
    if (input.pressed('KeyR')) {
      if (police.stars > 0) hud.toast('正被通缉，没法回去');
      else { exitVehicle(true); player.reset(W.spawn.x, W.spawn.z, W.spawn.h); enter({ kind: 'scooter' }); hud.toast('回到人民路'); }
    }
    if (input.pressed('KeyM')) hud.toggleBig();
    if (input.pressed('KeyI')) { state.helpOn = !state.helpOn; helpEl.classList.toggle('hide', !state.helpOn); }
  }
  const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, run: false };

  // 停着的车（小电驴、抢来扔下的车）当障碍
  tmpCircles.length = 0;
  if (ctl !== player) player.circles(tmpCircles);
  for (const c of owned) if (c !== ctl) c.circles(tmpCircles);
  const dyn = traffic.circles.concat(peds.circles, police.circles(), tmpCircles);

  const speedBefore = Math.abs(ctl.v);
  const ev = ctl.update(dt, active ? input : idle, dyn);
  if (ctl !== player) player.update(dt, idle, []);
  if (ev.impact > 2.2) {
    state.shake = Math.min(0.35, ev.impact * 0.04);
    sound.bump(ev.impact);
  }

  // 撞人、撞警车
  ramCd -= dt;
  if (ctl !== hero && speedBefore > 3.5) {
    for (const o of dyn) {
      if (!o.hit) continue;
      if (o.ped && o.ped.path && peds.knock(o.ped, Math.sin(ctl.heading), Math.cos(ctl.heading))) crime(1, '撞到人了！路人报了警');
      if (o.police && ramCd <= 0) { ramCd = 3; police.crime(1); hud.toast('撞了警车！'); }
    }
  }

  // 当着警察闯红灯
  const inCross = ctl !== hero && Math.abs(ctl.pos.x) < 6 && Math.abs(ctl.pos.z) < 7;
  if (inCross && !wasInCross && Math.abs(ctl.v) > 2) {
    const axis = Math.abs(Math.sin(ctl.heading)) > Math.abs(Math.cos(ctl.heading)) ? 'x' : 'z';
    if (traffic.light(axis) === 'R') {
      if (police.witnessed(ctl.pos.x, ctl.pos.z)) crime(1, '闯红灯被交警看见了！');
      else hud.toast('闯了个红灯，还好没警察');
    }
  }
  wasInCross = inCross;

  const extra = police.obstacles();
  if (ctl !== player) extra.push({ x: player.pos.x, z: player.pos.z, len: 1.9, wid: 0.8 });
  for (const c of owned) if (c !== ctl) extra.push({ x: c.pos.x, z: c.pos.z, len: c.len, wid: c.wid });
  const events = traffic.update(dt, ctl, peds.list, extra);
  for (const e of events) if (e.type === 'honk') sound.npcHorn(e.dist, e.small);
  peds.update(dt, ctl);

  // 警察
  const pdyn = traffic.circles.concat(tmpCircles, [{ t: 1, x: ctl.pos.x, z: ctl.pos.z, r: ctl === hero ? 0.4 : ctl.wid / 2 + 0.1, h: 2 }]);
  const pev = police.update(dt, ctl, ctl === hero, pdyn);
  if (pev.busted) busted();
  if (pev.lost) hud.toast('甩掉警察了');
  sound.siren(police.units.length ? police.nearest : 999);

  // 外卖
  const jev = jobs.update(dt, ctl);
  if (jev.msg) hud.toast(jev.msg);
  if (jev.money) { state.money = Math.max(0, state.money + jev.money); saveMoney(); if (jev.money > 0) sound.cash(); }

  // 时间段过渡
  if (state.todT < 1) {
    state.todT = Math.min(1, state.todT + dt / 1.5);
    applyTOD(state.todFrom, TOD[state.tod], state.todT);
  }

  // 红绿灯
  for (const s of W.signals) {
    const st = traffic.light(s.axis);
    s.red.material.color.setHex(st === 'R' ? 0xff2a1a : 0x3a1410);
    s.yellow.material.color.setHex(st === 'Y' ? 0xffb81a : 0x3a2a10);
    s.green.material.color.setHex(st === 'G' ? 0x2aff6a : 0x10301a);
  }

  updateCamera(dt);
  sky.position.copy(camera.position);
  sun.target.position.set(ctl.pos.x, 0, ctl.pos.z);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 200);
  M.water.map.offset.x += dt * 0.012;
  M.water.map.offset.y += dt * 0.004;
  if (W.flag) W.flag.rotation.y = Math.sin(performance.now() * 0.002) * 0.25;
  if (W.flag2) W.flag2.rotation.y = Math.PI / 2 + Math.sin(performance.now() * 0.0021) * 0.25;

  sound.horn(active && ctl !== hero && input.horn);
  const musicDist = W.dancers ? Math.hypot(ctl.pos.x - W.dancers.x, ctl.pos.z - W.dancers.z) : 999;
  const engine = ctl === hero ? 0 : ctl.kind === 'car' ? 0.55 : 1;
  sound.update(dt, ctl.v * engine, active && ctl !== hero ? input.throttle : 0, ctl.surface, musicDist);

  // HUD
  placeT -= dt;
  if (placeT <= 0) { place = placeName(ctl.pos.x, ctl.pos.z); placeT = 0.25; }
  const blips = [];
  const obj = jobs.objective();
  if (obj) blips.push({ x: obj.target.x, z: obj.target.z, color: obj.color, edge: true, r: 5.5 });
  if (ctl !== player) blips.push({ x: player.pos.x, z: player.pos.z, color: '#5b8cff', shape: 'square', edge: true });
  const fl = Math.floor(performance.now() / 250) % 2;
  for (const u of police.units) blips.push({ x: u.x, z: u.z, color: fl ? '#ff3b30' : '#2f6bff', edge: false, r: 4 });
  hud.extra.blips = blips;
  hud.setStatus(state.money, police.stars, police.maxStars, police.stars > 0 && !police.seen);
  hud.setObjective(obj);
  hud.update(dt, ctl, traffic, place, TOD[state.tod].name);
  input.endFrame();
}

// 先让“加载中”画面显示出来，再生成世界
requestAnimationFrame(() => setTimeout(() => {
  try { init(); } catch (err) {
    loadingEl.querySelector('p').textContent = '加载失败：' + err.message;
    console.error(err);
  }
}, 30));
