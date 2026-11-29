import * as THREE from 'three';
import { createMaterials } from './textures.js';
import { buildWorld } from './world.js';
import { Player } from './scooter.js';
import { Hero } from './hero.js';
import { CarDrive } from './drive.js';
import { Police } from './police.js';
import { Jobs, marker, segDist } from './jobs.js';
import { Life, isOpen, HOURS } from './life.js';
import { Story } from './story.js';
import { UI } from './ui.js';
import { Home } from './home.js';
import { pickupDialog, dropDialog, Courier } from './gigs.js';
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
let life, story, ui, storyMarker, courier, ctx, home;
const flags = {};
const messages = [];
let unread = 0;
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
  // 调试：0 上午 / 1 傍晚 / 2 夜晚
  life.minutes = [10, 18.6, 22][i] * 60;
  applyTOD(...todAt(life.hour));
}

// 画质：低画质关掉阴影、降低分辨率，老电脑也能跑顺
function setQuality(low) {
  state.low = low;
  renderer.setPixelRatio(low ? Math.min(1, window.devicePixelRatio) : Math.min(window.devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight);
  sun.castShadow = !low;
  renderer.shadowMap.enabled = !low;
  scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { m.needsUpdate = true; }); } });
  try { localStorage.setItem('qingshi.low', low ? '1' : ''); } catch (e) { /* 无所谓 */ }
  if (hud) hud.toast(low ? '画质：低（关阴影、降分辨率）' : '画质：高');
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
    const dist = mode.dist * K[0] * (1 + (sp / p.maxV) * 0.22) * (state.indoor ? 0.8 : 1);
    const ch = mode.h * K[1] + state.pitchOff * 3;
    _v1.set(p.pos.x - fx * dist * Math.cos(state.pitchOff * 0.5), p.y + ch, p.pos.z - fz * dist * Math.cos(state.pitchOff * 0.5));
    // 防止相机钻进楼里
    _v2.set(p.pos.x, p.y + 1.5, p.pos.z);
    const steps = state.indoor ? 24 : 10;
    let ok = 1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = lerp(_v2.x, _v1.x, t), y = lerp(_v2.y, _v1.y, t), z = lerp(_v2.z, _v1.z, t);
      if (W.col.blocked(x, z, y)) { ok = (i - 1) / steps; break; }
    }
    if (ok < 1) {
      if (state.indoor) {
        // 屋里地方小：贴着墙拉近到肩膀后面，不往上抬
        _v1.lerpVectors(_v2, _v1, Math.max(0.12, ok - 0.05));
      } else {
        // 被楼挡住：拉近一些并抬高，从头顶上看过去
        const f = Math.max(2.6 / dist, ok);
        _v1.lerpVectors(_v2, _v1, f);
        _v1.y += (1 - f) * 2.5;
      }
    }
    if (state.indoor) _v1.y = Math.min(_v1.y, home.origin.y + 2.5);
    if (!camInit) { camPos.copy(_v1); camInit = true; }
    camPos.x = damp(camPos.x, _v1.x, 7, dt);
    camPos.z = damp(camPos.z, _v1.z, 7, dt);
    camPos.y = damp(camPos.y, _v1.y, 5, dt);
    if (ok < 1) camPos.lerp(_v1, 0.5);
    camLook.set(p.pos.x + Math.sin(p.heading) * 2.2, p.y + mode.look * K[2], p.pos.z + Math.cos(p.heading) * 2.2);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    // 屋里镜头贴得太近时把自己藏起来，免得满屏都是后脑勺
    if (ctl === hero) hero.g.visible = !(state.indoor && Math.hypot(camPos.x - hero.pos.x, camPos.z - hero.pos.z) < 0.9);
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
  state.money = 500;
  life = new Life(scene, M, W);
  ui = new UI();
  courier = new Courier(scene, W);
  home = new Home(scene, M, W, life);
  life.npcs.mom = home.mom;
  life.spots.push(...home.spots);
  storyMarker = marker(0xffd24a);
  scene.add(storyMarker);
  input = new Input(canvas);
  hud = new Hud(W);
  sound = new Sound();
  ctx = {
    life, ui, flags,
    money: () => state.money,
    pay(n) { if (state.money < n) return false; state.money -= n; return true; },
    earn(n) { state.money += n; sound.cash(); },
    msg, toast: (t) => hud.toast(t), jobsDone: () => jobs.done, save: saveGame,
  };
  story = new Story(ctx);
  hud.setPOIs(life.spots, (sp) => isOpen(sp.kind, life.hour));
  hud.mapData = mapData;
  hud.onWaypoint = (x, z, r) => {
    if (x === null || (state.waypoint && Math.hypot(x - state.waypoint.x, z - state.waypoint.z) < Math.max(r, 6))) { state.waypoint = null; return; }
    state.waypoint = { x, z };
    routeT = 0;
  };
  const saved = hasSave();
  if (saved) document.getElementById('goBtn').textContent = '继续上次的日子';
  document.getElementById('newBtn').hidden = !saved;
  applyTOD(...todAt(life.hour));
  try { if (localStorage.getItem('qingshi.low')) setQuality(true); } catch (e) { /* 无所谓 */ }
  updateCamera(0.016);
  loadingEl.classList.add('hide');
  startEl.classList.add('show');
  const go = (fresh) => {
    if (state.started) return;
    state.started = true;
    startEl.classList.remove('show');
    sound.init();
    canvas.focus();
    if (!fresh && loadGame()) {
      // 读档：在家门口醒来，小电驴停在旁边
      // 读档：在家里醒来，小电驴停在门口
      const H = life.places.home;
      player.reset(H.x + Math.cos(H.h) * 2.5, H.z - Math.sin(H.h) * 2.5, H.h + Math.PI / 2);
      exitVehicle(true);
      enterHome(true);
      applyTOD(...todAt(life.hour));
      hud.toast(`${life.stamp()}　${story.objective() || '随便逛逛吧'}`);
    } else {
      try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 无所谓 */ }
      ui.dialog([
        { text: '东莞，电子厂。流水线停了三天之后，老板跑了。' },
        { text: '你用最后一个月工资换了辆二手鬼火，骑了一千二百公里，回到青石镇。' },
        { text: '兜里还剩 500 块。家在镇子西边，新华路附近。' },
      ], () => hud.toast('新任务：回到青石镇　按 P 看手机'));
    }
  };
  document.getElementById('goBtn').addEventListener('click', () => go(false));
  document.getElementById('newBtn').addEventListener('click', () => go(true));
  addEventListener('keydown', (e) => { if (!state.started && (e.code === 'Enter' || e.code === 'Space')) go(false); });
  // 调试用：瞬移、快进模拟
  window.__town = {
    scene, camera, player, traffic, peds, W, M, state, setTOD, renderer, police, jobs, owned, life, story, ui, flags, messages,
    get courier() { return courier; }, get hud() { return hud; }, get home() { return home; },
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
let fps = 60, fpsT = 0.5, fpsN = 0;
function loop(now) {
  requestAnimationFrame(loop);
  // 帧率低时不再让游戏变成慢动作：最多补 0.1 秒，操控的车辆再细分小步计算
  const raw = (now - last) / 1000;
  const dt = Math.min(0.1, raw);
  fpsN++;
  fpsT -= raw;
  if (fpsT <= 0) { fps = fpsN / (0.5 - fpsT); fpsN = 0; fpsT = 0.5; const el = document.getElementById('fps'); if (el) { el.textContent = `${Math.round(fps)} FPS${state.low ? ' · 低画质' : ''}`; el.classList.toggle('bad', fps < 25); } }
  last = now;
  step(dt);
  renderer.render(scene, camera);
}

// ---------------- 上车 / 下车 / 抢车 ----------------
const STATION = { x: 8, z: -73, h: Math.PI / 2 };   // 派出所门口（镇政府旁）

// ---------------- 存档 ----------------
const SAVE_KEY = 'qingshi.save.v1';
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ money: state.money, life: life.toJSON(), story: story.toJSON(), flags, messages, jobsDone: jobs.done })); } catch (e) { /* 存不了就算了 */ }
}
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function loadGame() {
  try {
    const o = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!o) return false;
    state.money = o.money; life.load(o.life); story.load(o.story);
    Object.assign(flags, o.flags); messages.push(...(o.messages || [])); jobs.done = o.jobsDone || 0;
    return true;
  } catch (e) { return false; }
}
const saveMoney = saveGame;
function msg(from, text) {
  messages.push({ from, text, time: life.stamp() });
  if (messages.length > 40) messages.shift();
  unread++;
}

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

const VEH_NAME = { car: '轿车', van: '面包车', truck: '农用车', trike: '电动三轮', ebike: '电动车', police: '警车' };
function vehiclePrompt(t) {
  if (t.kind === 'scooter') return '按 F 骑上小电驴';
  if (t.kind === 'owned') return `按 F 上${VEH_NAME[t.c.type] || '车'}`;
  if (t.a.type === 'police') return '按 F 抢警车（通缉 +2）';
  return `按 F 抢这辆${VEH_NAME[t.a.type] || '车'}（会被通缉）`;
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
  state.indoor = false;
  camInit = false;
  hud.busted('被抓了', `罚款 ¥${fine}，在派出所写了份检讨。小电驴还停在原地。`);
}

// ---------------- 小镇生活：店铺、回家、老虎机、晕倒 ----------------
const EAT = {
  '沙县小吃': [['拌面 + 扁肉', 12, 45], ['蒸饺', 8, 25]],
  '兰州牛肉拉面': [['牛肉拉面（大碗）', 16, 55], ['牛肉拉面（小碗）', 12, 40]],
  '黄焖鸡米饭': [['黄焖鸡米饭', 18, 55], ['加份土豆', 3, 8]],
  '家常菜馆': [['小炒肉盖饭', 20, 60], ['番茄炒蛋盖饭', 15, 50]],
  '早餐 包子 豆浆': [['包子 + 豆浆', 5, 30], ['油条 + 豆腐脑', 6, 32]],
  '麻辣烫': [['麻辣烫（称重）', 18, 50, 6]],
  '烧烤 夜宵': [['烤串 + 一瓶啤酒', 35, 45, 12]],
  '甜心奶茶': [['珍珠奶茶', 12, 10, 10]],
};

function closedText(kind) {
  const [a, b] = HOURS[kind];
  return `关门了（营业 ${a}:00–${b > 24 ? b - 24 : b}:00）`;
}

function spotPrompt(s) {
  if (!isOpen(s.kind, life.hour)) return `「${s.name}」${closedText(s.kind)}`;
  if (s.kind === 'home') return '按 E 进屋';
  if (s.indoor) return `按 E ${{ door: '出门', table: '吃饭', bed: '睡觉 / 存档' }[s.kind]}`;
  return `按 E 进「${s.name}」`;
}

function buy(price, text, fn) {
  return () => {
    if (state.money < price) { hud.toast('钱不够了'); return true; }
    state.money -= price;
    fn();
    hud.toast(text);
    saveGame();
  };
}

// 进屋 / 出门
function enterHome(wake = false) {
  exitVehicle(true);
  const e = wake ? { x: home.spots[2].x - 0.8, z: home.spots[2].z + 0.6, h: Math.PI } : home.entry;
  hero.place(e.x, e.z, e.h);
  hero.g.visible = true;
  ctl = hero;
  state.indoor = true;
  home.placeMom();
  camInit = false;
}
function leaveHome() {
  const H = life.places.home;
  hero.place(H.x + Math.sin(H.h) * 1.2, H.z + Math.cos(H.h) * 1.2, H.h);
  state.indoor = false;
  camInit = false;
}

function openSpot(s) {
  const h = life.hour;
  if (!isOpen(s.kind, h)) { hud.toast(`「${s.name}」${closedText(s.kind)}`); return; }
  const N = life.needs;
  if (s.kind === 'eat') {
    const items = (EAT[s.name] || [['盖饭', 15, 50]]).map(([n, p, f, m = 4]) => ({
      text: n, sub: `¥${p}　饱腹 +${f}${m ? `　心情 +${m}` : ''}`,
      fn: buy(p, `吃了${n}`, () => { life.add('hunger', f); life.add('mood', m); life.advance(20); }),
    }));
    ui.menu(s.name, `饱腹 ${Math.round(N.hunger)}　·　兜里 ¥${state.money}`, items);
  } else if (s.kind === 'shop') {
    ui.menu(s.name, `兜里 ¥${state.money}`, [
      { text: '红牛', sub: '¥6　精力 +20', fn: buy(6, '一罐红牛下肚，精神了', () => life.add('energy', 20)) },
      { text: '面包 + 火腿肠', sub: '¥6　饱腹 +22', fn: buy(6, '垫了垫肚子', () => life.add('hunger', 22)) },
      { text: '冰红茶', sub: '¥3　心情 +3', fn: buy(3, '冰红茶，透心凉', () => life.add('mood', 3)) },
      { text: '一包烟', sub: '¥15　心情 +6　精力 +4', fn: buy(15, '买了包烟', () => { life.add('mood', 6); life.add('energy', 4); }) },
    ]);
  } else if (s.kind === 'netcafe') {
    const night = h >= 22 || h < 6;
    ui.menu(s.name, '包间里全是开黑的初中生。', [
      { text: '上网一小时', sub: '¥5　心情 +12　精力 −8', fn: buy(5, '打了一小时游戏', () => { life.advance(60); life.add('mood', 12); life.add('energy', -8); }) },
      { text: '包夜到早上七点', sub: night ? '¥25　心情 +25　精力 −40' : '晚上十点以后才能包夜', disabled: !night,
        fn: buy(25, '通宵了，眼睛发酸', () => { const m = (7 * 60 - life.minutes + 1440) % 1440; life.advance(m); life.add('mood', 25); life.add('energy', -40); }) },
    ]);
  } else if (s.kind === 'pool') {
    const night = h >= 22 || h < 3;
    const items = [{ text: '打一局台球', sub: '¥10　心情 +10　40 分钟', fn: buy(10, '打了一局，输了半瓶可乐', () => { life.advance(40); life.add('mood', 10); }) }];
    if (flags.slots) items.push({ text: '去后屋看看', sub: night ? '烟雾缭绕，灯光闪烁' : '后屋的门锁着，夜里十点才开', disabled: !night, fn: () => { openSlots(); return true; } });
    ui.menu(s.name, '老板叼着烟在看抖音。', items);
  } else if (s.kind === 'barber') {
    ui.menu(s.name, '店里放着十年前的流行歌。', [
      { text: '剪个头', sub: '¥20　心情 +8　30 分钟', fn: buy(20, '剪完头，清爽多了', () => { life.advance(30); life.add('mood', 8); flags.haircut = true; }) },
    ]);
  } else if (s.kind === 'express') {
    const items = courier.active
      ? [{ text: '把剩下的件退回去', sub: `还剩 ${courier.left} 件没送`, fn: () => { hud.toast(courier.cancel()); } }]
      : [{ text: '领一批件去派', sub: jobs.active ? '手上还有外卖单，先送完' : '5 件，每件 ¥4，晚上八点前派完再奖 ¥10', disabled: jobs.active,
          fn: () => { hud.toast(courier.start(s), 3.5); } }];
    ui.menu(s.name, '站长：缺人手，按件算钱，随时来。', items);
  } else if (s.kind === 'home') {
    enterHome();
  } else if (s.kind === 'door') {
    leaveHome();
  } else if (s.kind === 'table') {
    const dinner = h >= 17 && h < 20 && flags.dinnerDay !== life.day;
    ui.menu('饭桌', `${life.clock()}　饱腹 ${Math.round(N.hunger)}`, [
      { text: '吃妈做的饭', sub: dinner ? '免费　饱腹 +60　心情 +6' : flags.dinnerDay === life.day ? '今天已经吃过了' : '饭点是晚上五点到八点', disabled: !dinner,
        fn: () => { flags.dinnerDay = life.day; life.add('hunger', 60); life.add('mood', 6); life.advance(30); hud.toast(['红烧肉，还是那个味', '番茄炒蛋配米饭，吃了两大碗', '妈又往你碗里夹了块排骨'][life.day % 3]); saveGame(); } },
      { text: '嗑会儿瓜子看电视', sub: '30 分钟　心情 +5', fn: () => { life.advance(30); life.add('mood', 5); hud.toast('电视里在放抗日剧'); } },
    ]);
  } else if (s.kind === 'bed') {
    const sleepy = h >= 21 || h < 6 || N.energy < 35;
    ui.menu('我的小屋', `${life.stamp()}　精力 ${Math.round(N.energy)}`, [
      { text: '睡觉', sub: sleepy ? '睡到早上七点，精力回满，自动存档' : '现在还不困', disabled: !sleepy,
        fn: () => { life.sleepUntil(7); applyTOD(...todAt(life.hour)); saveGame(); hud.toast(`${life.stamp()}　新的一天`); } },
      { text: '躺一会儿', sub: '1 小时　精力 +15', fn: () => { life.advance(60); life.add('energy', 15); applyTOD(...todAt(life.hour)); hud.toast('眯了一小时'); } },
      { text: '存档', sub: '把今天的进度记下来', fn: () => { saveGame(); hud.toast('已存档'); } },
    ]);
  }
}

// 老虎机：庄家永远是赢的（返还率大约 91%）
const REEL = [['7', 1], ['BAR', 2], ['铃', 3], ['瓜', 4], ['桃', 5]];
const PAY3 = { 7: 100, BAR: 40, 铃: 15, 瓜: 8, 桃: 5 };
function reel() {
  let r = Math.random() * 15;
  for (const [s, w] of REEL) { r -= w; if (r <= 0) return s; }
  return '桃';
}
function openSlots() {
  flags.spinsTonight = flags.slotsDay === life.day ? flags.spinsTonight || 0 : 0;
  flags.slotsDay = life.day;
  ui.slots(() => state.money, (bet) => {
    if (state.money < bet) return null;
    state.money -= bet;
    flags.spinsTonight++;
    life.advance(2);
    const r = [reel(), reel(), reel()];
    let win = 0;
    if (r[0] === r[1] && r[1] === r[2]) win = bet * PAY3[r[0]];
    else if (r.filter((x) => x === '桃').length === 2) win = Math.round(bet * 1.5);
    state.money += win;
    if (win > bet) life.add('mood', 3); else life.add('mood', -1.5);
    // 被派出所端了的概率，玩得越久越高
    const raided = Math.random() < 0.004 + flags.spinsTonight * 0.0006;
    if (raided) return { reels: r, msg: '“砰砰砰——派出所的！都别动！”', after: () => setTimeout(() => { ui.close(); raid(); }, 900) };
    saveGame();
    return { reels: r, msg: win ? (win >= bet * 15 ? `大奖！赢了 ¥${win}！` : `赢了 ¥${win}`) : ['没中', '差一点', '再来一把就回本', '旁边大哥又赢了'][(Math.random() * 4) | 0] };
  });
}

function raid() {
  const fine = Math.min(state.money, 500);
  state.money -= fine;
  exitVehicle(true);
  hero.place(STATION.x, STATION.z, STATION.h);
  state.indoor = false;
  life.sleepUntil(9);
  life.add('mood', -30);
  applyTOD(...todAt(life.hour));
  flags.raided = (flags.raided || 0) + 1;
  msg('妈', '派出所给我打电话了……你怎么能去那种地方！今晚回家吃饭，咱俩好好说说。');
  hud.busted('被查了', `派出所扫赌，罚款 ¥${fine}，在所里蹲了一夜`);
  saveGame();
}

function passOut() {
  ui.dialog([
    { text: '你眼皮越来越沉，在路边台阶上坐下，就再也没站起来……' },
    { text: '醒来已经是早上。是隔壁王姨把你扶回了家。兜里少了五十块，不知道丢哪了。' },
  ], () => {
    life.sleepUntil(8);
    life.needs.energy = 65;
    state.money = Math.max(0, state.money - 50);
    exitVehicle(true);
    enterHome(true);
    applyTOD(...todAt(life.hour));
    msg('妈', '你昨晚怎么回事？以后累了就回家睡！');
    saveGame();
  });
}

function talk(npc) {
  if (story.event({ type: 'talk', id: npc.id })) return;
  const lines = story.smallTalk(npc.id);
  if (lines) ui.dialog(lines);
}

function openPhone() {
  unread = 0;
  const N = life.needs;
  ui.phone({
    clock: life.stamp(), money: state.money, messages,
    questTitle: story.title, objective: story.objective(),
    stats: [['饱腹', Math.round(N.hunger)], ['精力', Math.round(N.energy)], ['心情', Math.round(N.mood)], ['外卖单数', jobs.done]],
    log: story.log,
  });
}

// 不同钟点的天色
const TOD_KEYS = [[0, 2], [5, 2], [6.5, 1], [8, 0], [17, 0], [18.6, 1], [20, 2], [24, 2]];
function todAt(h) {
  for (let i = 0; i + 1 < TOD_KEYS.length; i++) {
    const [a, ia] = TOD_KEYS[i], [b, ib] = TOD_KEYS[i + 1];
    if (h >= a && h <= b) return [TOD[ia], TOD[ib], b > a ? (h - a) / (b - a) : 0];
  }
  return [TOD[2], TOD[2], 0];
}

const inside = {};
const prevPos = { x: 0, z: 0 };
const warned = {};

// 最近的、开着门的某类店
function nearestSpot(kinds) {
  let best = null, bd = 1e9;
  for (const sp of life.spots) {
    if (!kinds.includes(sp.kind) || !isOpen(sp.kind, life.hour)) continue;
    const d = Math.hypot(sp.x - ctl.pos.x, sp.z - ctl.pos.z);
    if (d < bd) { bd = d; best = sp; }
  }
  return best ? { sp: best, d: Math.round(bd) } : null;
}

// 现在该去哪儿解决这个需求
function needTarget(k) {
  const h = life.hour;
  if (k === 'hunger') return nearestSpot(['eat']) || nearestSpot(['shop']);
  if (k === 'energy') return (h >= 21 || h < 6) ? nearestSpot(['home']) : nearestSpot(['shop']) || nearestSpot(['home']);
  return nearestSpot(['netcafe', 'pool', 'eat']);
}

function needWarning(k) {
  const t = needTarget(k);
  const where = t ? `最近的「${t.sp.name}」${t.d} 米，小地图上闪的那个` : '';
  const text = {
    hunger: `肚子饿了，去吃点东西吧。${where}`,
    energy: (life.hour >= 21 || life.hour < 6) ? `困了，回家睡觉吧。${where}` : `没精神了，买罐红牛提提神，或者回家歇着。${where}`,
    mood: `心情有点差，去网咖、打台球，或者吃顿好的。${where}`,
  }[k];
  hud.toast(text, 5, true);
  sound.alert();
}
let todT = 0, saveT = 0;
// 在屋里时，小地图、导航都按家门口算
function focusF() {
  if (!state.indoor) return ctl;
  const H = life.places.home;
  return { pos: { x: H.x, z: H.z }, heading: ctl.heading, v: 0, kind: 'foot', maxV: 6, odo: 0, wid: 0.6 };
}
const npcMapPos = (n) => (n.indoor ? { x: life.places.home.x, z: life.places.home.z, name: n.name } : n);

// ---------------- 地图 / 导航 ----------------
let routeT = 0;
function missionTarget() {
  const o = jobs.objective() || courier.objective(ctl);
  if (o && o.target) return { x: o.target.x, z: o.target.z, color: o.color, label: o.text };
  const st = story.target() && life.places[story.target()];
  if (st) return { x: st.x, z: st.z, color: '#ffd24a', label: `${story.title}：${life.places[story.target()].name}` };
  return null;
}
function gpsRoute(tx, tz) {
  const F = focusF();
  const pts = [{ x: F.pos.x, z: F.pos.z }];
  if (Math.hypot(tx - F.pos.x, tz - F.pos.z) > 25) pts.push(...police.route(F.pos.x, F.pos.z, tx, tz));
  pts.push({ x: tx, z: tz });
  return pts;
}
function updateRoutes(dt) {
  routeT -= dt;
  const F = focusF();
  if (state.waypoint && Math.hypot(state.waypoint.x - F.pos.x, state.waypoint.z - F.pos.z) < 10) { state.waypoint = null; hud.toast('到达导航点'); routeT = 0; }
  if (routeT > 0) { if (hud.routes) for (const r of hud.routes) r.pts[0] = { x: F.pos.x, z: F.pos.z }; return; }
  routeT = 0.5;
  const routes = [];
  const m = missionTarget();
  if (m) routes.push({ pts: gpsRoute(m.x, m.z), color: '#ffd24a' });
  if (state.waypoint) routes.push({ pts: gpsRoute(state.waypoint.x, state.waypoint.z), color: '#c86bff' });
  hud.routes = routes;
}
function mapData() {
  const targets = [];
  const m = missionTarget();
  if (m) targets.push(m);
  for (const b of courier.blips()) targets.push({ x: b.x, z: b.z, color: '#ff9f43' });
  if (state.waypoint) targets.push({ x: state.waypoint.x, z: state.waypoint.z, color: '#c86bff', label: '导航点' });
  const rows = [];
  if (story.objective()) rows.push(`<div class="row"><b>${story.title}</b>${story.objective()}</div>`);
  const jo = jobs.objective() || courier.objective(ctl);
  if (jo) rows.push(`<div class="row"><b>正在干的活</b>${jo.text}</div>`);
  rows.push(`<div class="row"><b>导航</b>${state.waypoint ? `导航点距离 ${Math.round(Math.hypot(state.waypoint.x - ctl.pos.x, state.waypoint.z - ctl.pos.z))} 米（紫线）` : '点地图任意位置设置导航点'}</div>`);
  return {
    player: focusF(), npcs: Object.values(life.npcs).filter((n) => !n.away).map(npcMapPos), targets, police: police.units,
    scooter: ctl !== player ? player.pos : null,
    info: `<h2>青石镇</h2><div class="meta">${life.stamp()}　·　¥${state.money}　·　${place}</div>${rows.join('')}`,
  };
}

// 每帧的生活逻辑；返回 true 表示游戏暂停（界面打开着）
function lifeStep(dt) {
  if (ui.open || hud.mapOpen) { ui.prompt(''); return true; }
  // 一秒钟 = 镇上一分钟
  const newDay = life.advance(dt, ctl === hero && input.run && Math.abs(hero.v) > 3);
  if (newDay) { flags.momDay = null; }
  todT -= dt;
  if (todT <= 0) { applyTOD(...todAt(life.hour)); todT = 0.25; }
  saveT -= dt;
  if (saveT <= 0) { saveGame(); saveT = 60; }

  // 傍晚妈妈发消息
  if (life.hour >= 17 && life.hour < 17.2 && flags.momDay !== life.day && story.i > 0) {
    flags.momDay = life.day;
    msg('妈', ['晚上回来吃饭不？炖了排骨。', '饭做好了，回来吃。', '你爸今天钓了条鱼，回来吃饭。'][life.day % 3]);
    hud.toast('收到一条微信：妈　按 P 查看');
  }

  // 到达剧情地点
  let storyWait = null;
  for (const id in life.places) {
    const P = life.places[id];
    const jump = Math.hypot(ctl.pos.x - prevPos.x, ctl.pos.z - prevPos.z) > 5;
    const inn = segDist(jump ? ctl.pos.x : prevPos.x, jump ? ctl.pos.z : prevPos.z, ctl.pos.x, ctl.pos.z, P.x, P.z) < 3.6 + (ctl.wid || 0.6) / 2;
    // 人在地点范围内就一直检查（比如提前到了、等到 7 点）
    if (inn && !ui.open) story.event({ type: 'arrive', id });
    if (inn) storyWait = story.waitHint(id) || storyWait;
    inside[id] = inn;
  }
  prevPos.x = ctl.pos.x; prevPos.z = ctl.pos.z;

  life.update(dt, ctl);
  home.update(dt);

  // 附近能互动的
  // 不下车也能说话、进店（交接任务）：车停稳就行
  const onFoot = ctl === hero;
  const near = life.nearby(ctl.pos.x, ctl.pos.z, onFoot ? 0 : ctl.wid / 2 + 0.9);
  const stopped = onFoot || Math.abs(ctl.v) < 1.5;
  // 附近有车：提示按 F 上车
  const veh = onFoot ? nearestEnterable() : null;
  const vehText = veh && vehiclePrompt(veh);
  const join = (a) => a.filter(Boolean).join('　·　');
  const npcText = near.npc && (stopped ? `按 E 和${near.npc.name}说话` : `停车后按 E 和${near.npc.name}说话`);
  const spotText = near.spot && (stopped ? spotPrompt(near.spot) : `停车后${spotPrompt(near.spot)}`);
  if (storyWait) ui.prompt(storyWait);
  else if (npcText) ui.prompt(join([npcText, vehText]));
  else if (spotText) ui.prompt(join([spotText, vehText]));
  else if (vehText) ui.prompt(vehText);
  else if (jobs.hint || courier.hint) ui.prompt(jobs.hint || courier.hint);
  else ui.prompt('');
  if (state.started && input.pressed('KeyE') && stopped) {
    if (!onFoot) ctl.v = 0;
    if (near.npc) talk(near.npc);
    else if (near.spot) openSpot(near.spot);
  }
  if (state.started && input.pressed('KeyP')) openPhone();

  // 需求低于 20% 时提醒一次（回到 30% 以上才会再提醒）
  for (const k of ['hunger', 'energy', 'mood']) {
    const v = life.needs[k];
    if (v < 20 && !warned[k]) { warned[k] = true; needWarning(k); }
    else if (v > 30) warned[k] = false;
  }

  // 撑不住了
  if (life.needs.energy <= 0) passOut();
  return ui.open;
}

// ---------------- 每帧 ----------------
const tmpCircles = [];
let wasInCross = false;
let ramCd = 0;

function step(dt) {
  const active = state.started;
  if (active && lifeStep(dt)) {
    // 界面打开时暂停，只刷新镜头和 HUD
    updateCamera(dt);
    hud.update(0, focusF(), traffic, place, life.stamp());
    input.endFrame();
    return;
  }
  // 按键
  if (active) {
    if (input.pressed('KeyF')) toggleVehicle();
    if (input.pressed('KeyJ')) hud.toast(!flags.jobs ? '还没有外卖骑手账号——先去找阿强' : courier.active ? '正在派快递，送完再接外卖' : jobs.toggle(ctl));
    if (input.pressed('KeyC')) { state.camMode = (state.camMode + 1) % CAM_MODES.length; hud.toast('镜头：' + CAM_MODES[state.camMode].name); camInit = false; }
    if (input.pressed('KeyT')) { life.advance(60); applyTOD(...todAt(life.hour)); hud.toast(`等了一个小时　${life.clock()}`); }
    if (input.pressed('KeyB') && ctl === player) { player.m.quilt.visible = !player.m.quilt.visible; hud.toast(player.m.quilt.visible ? '挡风被：装上了，暖和' : '挡风被：拆了'); }
    if (input.pressed('KeyG') && ctl === player) { player.helmet = !player.helmet; player.setRiding(true); hud.toast(player.helmet ? '头盔：戴上了' : '头盔：摘了，吹吹风'); }
    if (input.pressed('KeyR')) {
      if (police.stars > 0) hud.toast('正被通缉，没法回去');
      else { exitVehicle(true); state.indoor = false; player.reset(W.spawn.x, W.spawn.z, W.spawn.h); enter({ kind: 'scooter' }); hud.toast('回到人民路'); }
    }
    // 刚用 M 关掉地图的那一下不要再打开
    if (input.pressed('KeyM') && !(performance.now() - (hud.closedAt || 0) < 300)) hud.toggleBig();
    if (input.pressed('KeyO')) setQuality(!state.low);
    if (input.pressed('KeyI')) { state.helpOn = !state.helpOn; helpEl.classList.toggle('hide', !state.helpOn); }
  }
  const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, run: false };

  // 停着的车（小电驴、抢来扔下的车）当障碍
  tmpCircles.length = 0;
  if (ctl !== player) player.circles(tmpCircles);
  for (const c of owned) if (c !== ctl) c.circles(tmpCircles);
  const dyn = traffic.circles.concat(peds.circles, police.circles(), tmpCircles);

  const speedBefore = Math.abs(ctl.v);
  const sub = Math.max(1, Math.ceil(dt / 0.034));
  const ev = { impact: 0 };
  for (let i = 0; i < sub; i++) ev.impact = Math.max(ev.impact, ctl.update(dt / sub, active ? input : idle, dyn).impact);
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
  if (jev.atPickup) {
    if (ctl !== hero) ctl.v = 0;
    jobs.order = { bonus: 0 };
    pickupDialog(jobs.shopName, ctx, jobs.order, () => hud.toast(jobs.pickup(), 3));
  }
  if (jev.atDrop) {
    if (ctl !== hero) ctl.v = 0;
    const order = jobs.order || { bonus: 0 };
    order.late = jobs.timer < jobs.timeMax * 0.4;
    dropDialog(jobs.dropName, ctx, order, (res) => {
      const r = jobs.complete(res, order);
      state.money += r.money;
      sound.cash();
      hud.toast(r.msg, 3);
      story.event({ type: 'job' });
      saveGame();
    });
  }
  // 快递派件
  const cev = courier.update(dt, ctl);
  if (cev.atStop) {
    if (ctl !== hero) ctl.v = 0;
    courier.deliverDialog(cev.atStop, ctx, (pay) => {
      state.money += pay;
      if (pay) sound.cash();
      if (courier.left === 0) {
        const early = life.hour < 20;
        const bonus = early ? 10 : 0;
        state.money += bonus;
        flags.parcels = (flags.parcels || 0) + courier.stops.length;
        hud.toast(`这批派完了！共 ¥${courier.earned}${bonus ? `，按时完成奖励 ¥${bonus}` : ''}`, 3.5);
        courier.cancel();
      } else hud.toast(pay ? `派件 +¥${pay}，还剩 ${courier.left} 件` : `这件被投诉了，还剩 ${courier.left} 件`, 2.5);
      saveGame();
    });
  }
  if (jev.money) { state.money = Math.max(0, state.money + jev.money); saveMoney(); if (jev.money > 0) { sound.cash(); story.event({ type: 'job' }); } }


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
  if (placeT <= 0) { place = state.indoor ? '家里' : placeName(ctl.pos.x, ctl.pos.z); placeT = 0.25; }
  updateRoutes(dt);
  const blips = [];
  if (state.waypoint) blips.push({ x: state.waypoint.x, z: state.waypoint.z, color: '#c86bff', edge: true, r: 6 });
  const obj = jobs.objective() || courier.objective(ctl);
  if (obj && obj.target) blips.push({ x: obj.target.x, z: obj.target.z, color: obj.color, edge: true, r: 5.5 });
  blips.push(...courier.blips());
  const st = story.target() && life.places[story.target()];
  storyMarker.visible = !!st;
  if (st) {
    storyMarker.position.set(st.x, life.W.ground.heightAt(st.x, st.z) + 0.02, st.z);
    storyMarker.userData.arrow.position.y = 3.3 + Math.sin(performance.now() * 0.003) * 0.2;
    blips.push({ x: st.x, z: st.z, color: '#ffd24a', edge: true, r: 6, shape: 'square' });
  }
  for (const id in life.npcs) { const n = npcMapPos(life.npcs[id]); blips.push({ x: n.x, z: n.z, color: '#ffd86b', r: 2.5 }); }
  // 需求低的时候，把最近能解决的地方闪着标出来
  const blink = Math.floor(performance.now() / 400) % 2 === 0;
  for (const k of ['hunger', 'energy', 'mood']) {
    if (life.needs[k] >= 20) continue;
    const t = needTarget(k);
    if (t && blink) blips.push({ x: t.sp.x, z: t.sp.z, color: { hunger: '#ff7a2f', energy: '#5bb8ff', mood: '#ff7aa8' }[k], edge: true, r: 8 });
  }
  if (ctl !== player) blips.push({ x: player.pos.x, z: player.pos.z, color: '#5b8cff', shape: 'square', edge: true });
  const fl = Math.floor(performance.now() / 250) % 2;
  for (const u of police.units) blips.push({ x: u.x, z: u.z, color: fl ? '#ff3b30' : '#2f6bff', edge: false, r: 4 });
  hud.extra.blips = blips;
  hud.setStatus(state.money, police.stars, police.maxStars, police.stars > 0 && !police.seen);
  hud.setObjective(obj || (story.objective() ? { text: story.objective(), color: '#ffd24a' } : null));
  hud.setLife(life.needs, unread);
  hud.update(dt, focusF(), traffic, place, life.stamp());
  input.endFrame();
}

// 先让“加载中”画面显示出来，再生成世界
requestAnimationFrame(() => setTimeout(() => {
  try { init(); } catch (err) {
    loadingEl.querySelector('p').textContent = '加载失败：' + err.message;
    console.error(err);
  }
}, 30));
