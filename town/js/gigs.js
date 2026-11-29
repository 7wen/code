import * as THREE from 'three';
import { marker, segDist } from './jobs.js';
import { placeName } from './layout.js';

// 跑腿的活：取餐 / 送餐时的对话事件，以及快递员派件
const pick = (a) => a[(Math.random() * a.length) | 0];

// 各家店的店员
const STAFF = {
  '甜心奶茶': { who: '小雨', greet: ['来啦？这单三杯，少冰少糖那个是你的。', '珍珠刚煮好，还热乎。'] },
  '沙县小吃': { who: '老林', greet: ['拌面加了花生酱，汤别洒了啊。', '蒸饺我多给了两个，别跟老板娘说。'] },
  '兰州牛肉拉面': { who: '马师傅', greet: ['面我单独装了，到了再拌不坨。', '辣子另放的，客人要中辣。'] },
  '黄焖鸡米饭': { who: '胖姐', greet: ['米饭两份，别拿错了。', '今天单子多，你们骑手都快把门槛踩烂了。'] },
  '家常菜馆': { who: '老板娘', greet: ['小炒肉盖饭，饭多给了点。', '袋子系紧了，别倒着拎。'] },
  '早餐 包子 豆浆': { who: '王婶', greet: ['包子刚出笼，烫手。', '豆浆加糖的，袋子上写着呢。'] },
  '麻辣烫': { who: '阿杰', greet: ['汤和料分开装的。', '这单称了四十多块，客人挺能吃。'] },
  '烧烤 夜宵': { who: '黑哥', greet: ['串儿还滋滋响呢，快送。', '啤酒冰的，一会儿就不冰了。'] },
};

export function staffOf(shopName) { return STAFF[shopName] || { who: '店员', greet: ['你的单子，拿好。'] }; }

// 取餐时和店员聊天能碰到的事
function pickupChat(shopName, ctx, order) {
  const s = staffOf(shopName);
  const F = ctx.flags;
  const events = [];
  // 奶茶店的小雨：聊得多了会加微信
  if (shopName === '甜心奶茶') {
    F.xiaoyu = (F.xiaoyu || 0) + 1;
    if (F.xiaoyu === 3) {
      return [
        { who: '小雨', text: '你天天跑我们家的单，都混熟了。' },
        { who: '小雨', text: '加个微信呗？以后单子出得慢我提前跟你说，省得你干等。' },
        { choices: [
          { text: '行啊，扫我', fn: () => { ctx.msg('小雨', '我是小雨～以后奶茶店的单子我给你插个队😏'); ctx.life.add('mood', 10); F.xiaoyuWx = true; return [{ who: '小雨', text: '好了。路上慢点。' }]; } },
          { text: '算了，我手机快没电了', fn: () => [{ who: '小雨', text: '……行吧。' }] },
        ] },
      ];
    }
    if (F.xiaoyuWx) events.push([{ who: '小雨', text: '你的单我先做的，没让你等。今天还顺利吧？' }, () => ctx.life.add('mood', 5)]);
  }
  events.push(
    // 送饮料
    [{ who: s.who, text: pick(['这杯做多了，你拿着喝吧。', '天热，送你瓶水。', '尝尝我们新出的，给个意见。']) }, () => { ctx.life.add('mood', 6); ctx.life.add('hunger', 4); }, { text: '（心情 +6）' }],
    // 出餐慢
    [{ who: s.who, text: '哎呀还差一点，你稍微等两分钟。' },
      { choices: [
        { text: '没事，我等着', fn: () => { ctx.life.advance(3); order.bonus += 2; return [{ who: s.who, text: '好了好了，久等。备注里我写了“骑手很耐心”，客人说不定给你打赏。' }]; } },
        { text: '快点啊，要超时了', fn: () => [{ who: s.who, text: '催什么催，好了好了！' }, () => ctx.life.add('mood', -2)] },
      ] }],
    // 顺路带东西
    [{ who: s.who, text: '这客人是我们老主顾，你顺手把这包小菜带上，说是店里送的。' }, () => { order.favor = true; }, { text: '（送到时顾客会更高兴）' }],
    // 提醒客人难缠
    [{ who: s.who, text: '这个地址的客人上回给了差评，说汤洒了。你骑稳点。' }, () => { order.picky = true; }],
    // 八卦
    [{ who: s.who, text: gossip(ctx) }, () => ctx.life.add('mood', 2)],
  );
  return pick(events);
}

function gossip(ctx) {
  const F = ctx.flags;
  const pool = [
    '听说镇东头要建个物流园，以后快递都从那走。',
    '阿强那个修车铺生意挺好，就是他太实在，补个胎才收五块。',
    '小芳那店的房东又要涨租了，她愁得不行。',
    '现在点外卖的大半是网咖的，半夜两点还有人点麻辣烫。',
  ];
  if (!F.slots) pool.push('台球厅那边半夜灯还亮着，进进出出的，也不知道干啥。', '刚子在我这赊了好几回账了，说是手头紧。');
  else pool.push('前几天派出所去台球厅转了一圈，后屋那几台机子差点给搬走。', '刚子又借钱了，听说欠了不少。');
  return pick(pool);
}

// 拿餐：直接走，或者聊两句
export function pickupDialog(shopName, ctx, order, done) {
  const s = staffOf(shopName);
  ctx.ui.dialog([
    { who: s.who, text: pick(s.greet) },
    { choices: [
      { text: '拿了就走', fn: () => [] },
      { text: `跟${s.who}聊两句`, fn: () => pickupChat(shopName, ctx, order) },
    ] },
  ], done);
}

// 交餐：放门口拍照，或者当面给
export function dropDialog(placeName_, ctx, order, done) {
  const res = { bonus: 0, tip: null, note: null };
  const custom = () => {
    const events = [
      [{ who: '学生', text: '谢谢哥！外面冷不冷？……打赏点了，你看下。' }, () => { res.tip = 6; }],
      [{ who: '大爷', text: '小伙子，正好，帮我把门口那袋米扛上三楼？我这腰不行。' },
        { choices: [
          { text: '行，扛上去', fn: () => { ctx.life.advance(8); ctx.life.add('energy', -5); ctx.life.add('mood', 8); res.bonus += 10; return [{ who: '大爷', text: '好孩子，这十块拿着买水喝，别推。' }]; } },
          { text: '大爷不好意思，后面还有单', fn: () => [{ who: '大爷', text: '哦，那你忙。' }] },
        ] }],
      ...(order.late ? [[{ who: '顾客', text: '怎么这么慢？汤都凉了。' },
        { choices: [
          { text: '不好意思，路上车多', fn: () => [{ who: '顾客', text: '……行吧，下次快点。' }] },
          { text: '我闯了两个红灯才赶到的', fn: () => { ctx.life.add('mood', 3); res.bonus -= 3; return [{ who: '顾客', text: '你什么态度？差评！' }, { text: '（扣 3 块）' }]; } },
        ] }]] : []),
      [{ who: '小孩', text: '叔叔，我妈说钱在门口鞋柜上……咦，你是外卖叔叔还是快递叔叔？' }, () => ctx.life.add('mood', 4)],
      [{ who: '顾客', text: '谢谢啊，能帮我把这袋垃圾顺手带下楼吗？' },
        { choices: [
          { text: '顺手的事', fn: () => { ctx.life.add('mood', 3); res.tip = 3; return [{ who: '顾客', text: '谢了，给你点个打赏。' }]; } },
          { text: '我们不能帮带垃圾', fn: () => [{ who: '顾客', text: '行吧。' }] },
        ] }],
    ];
    const lines = [];
    if (order.favor) { lines.push({ who: '顾客', text: '还送了小菜？替我谢谢老板！' }); res.bonus += 5; }
    if (order.picky) lines.push({ who: '顾客', text: '汤没洒吧？……嗯，还行。' });
    return lines.concat(order.late && Math.random() < 0.6 ? events[2] : pick(events));
  };
  ctx.ui.dialog([
    { text: `到了，${placeName_}。` },
    { choices: [
      { text: '放门口，拍照走人', fn: () => { if (order.picky && Math.random() < 0.5) { res.bonus -= 3; return [{ text: '（顾客嫌你没当面给，给了个差评，扣 3 块）' }]; } return []; } },
      { text: '敲门当面给', fn: custom },
    ] },
  ], () => done(res));
}

// ---------------- 快递员派件 ----------------
const PER_PARCEL = 4;
export class Courier {
  constructor(scene, W) {
    this.W = W;
    this.homes = W.buildings.filter((b) => b.frontage && !(b.shop > 0) && b.floors >= 2);
    this.markers = [];
    for (let i = 0; i < 6; i++) { const m = marker(0xff9f43); scene.add(m); this.markers.push(m); }
    this.stops = [];
    this.active = false;
    this.t = 0;
  }

  start(station) {
    const N = { 'z+': [0, 1], 'z-': [0, -1], 'x+': [1, 0], 'x-': [-1, 0] };
    const cands = this.homes
      .map((b) => ({ b, d: Math.hypot((b.x0 + b.x1) / 2 - station.x, (b.z0 + b.z1) / 2 - station.z) }))
      .filter((o) => o.d > 40 && o.d < 240)
      .sort(() => Math.random() - 0.5);
    this.stops = [];
    for (const { b } of cands) {
      if (this.stops.length >= 5) break;
      const [nx, nz] = N[b.front];
      const p = { x: (b.x0 + b.x1) / 2 + nx * ((b.x1 - b.x0) / 2 + 1.4), z: (b.z0 + b.z1) / 2 + nz * ((b.z1 - b.z0) / 2 + 1.4) };
      if (this.stops.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 25)) continue;
      p.name = placeName(p.x, p.z);
      p.done = false;
      p.cod = Math.random() < 0.2;   // 家里没人
      this.stops.push(p);
    }
    this.stops.forEach((s, i) => { this.markers[i].position.set(s.x, this.W.ground.heightAt(s.x, s.z) + 0.02, s.z); this.markers[i].visible = true; });
    this.active = true;
    this.awaiting = null;
    this.earned = 0;
    return `领了 ${this.stops.length} 件快递，小地图上橙色的点，按什么顺序送都行`;
  }

  cancel() {
    this.active = false;
    this.stops = [];
    for (const m of this.markers) m.visible = false;
    return '派件取消了，剩下的件退回驿站';
  }

  get left() { return this.stops.filter((s) => !s.done).length; }

  update(dt, F) {
    this.t += dt;
    const ev = { atStop: null };
    for (const m of this.markers) if (m.visible) { m.userData.arrow.position.y = 3.3 + Math.sin(this.t * 3) * 0.2; m.userData.arrow.rotation.y += dt * 2; }
    if (!this.active) return ev;
    let px = this.prevX ?? F.pos.x, pz = this.prevZ ?? F.pos.z;
    if (Math.hypot(F.pos.x - px, F.pos.z - pz) > 5) { px = F.pos.x; pz = F.pos.z; }
    this.prevX = F.pos.x; this.prevZ = F.pos.z;
    const R = 3.4 + (F.wid || 0.6) / 2;
    this.hint = null;
    for (const s of this.stops) {
      if (s.done) continue;
      if (segDist(px, pz, F.pos.x, F.pos.z, s.x, s.z) < R) {
        if (Math.abs(F.v) >= 14.5) this.hint = '开太快了，减速开进橙圈派件';
        else if (this.awaiting !== s) { this.awaiting = s; ev.atStop = s; }
      } else if (this.awaiting === s) this.awaiting = null;
    }
    return ev;
  }

  // 派一件：家里没人的话可以放门口或打电话等
  deliverDialog(stop, ctx, done) {
    const finish = (pay, extra) => {
      stop.done = true;
      const i = this.stops.indexOf(stop);
      if (this.markers[i]) this.markers[i].visible = false;
      this.earned += pay;
      done(pay, extra);
    };
    if (stop.cod) {
      ctx.ui.dialog([
        { text: `${stop.name}，敲了半天门，没人。` },
        { choices: [
          { text: '放门口，拍照留证', fn: () => (Math.random() < 0.3 ? [{ text: '（回头客人说没收到，投诉了。这件不算钱。）' }, () => finish(0, '投诉')] : [() => finish(PER_PARCEL)]) },
          { text: '打电话等一会儿', fn: () => { ctx.life.advance(4); return [{ who: '电话里', text: '啊我在菜场呢！放隔壁小卖部吧，我跟老板说好了。' }, () => finish(PER_PARCEL + 1)]; } },
        ] },
      ]);
    } else {
      ctx.ui.dialog([
        { who: '收件人', text: pick(['又是我的？我都忘了买了啥。', '谢谢啊，辛苦。', '是不是拼多多那个？这么快就到了。', '帮我拿进来放地上就行，鞋不用换。']) },
        () => finish(PER_PARCEL),
      ]);
    }
  }

  objective(F) {
    if (!this.active) return null;
    const left = this.stops.filter((s) => !s.done);
    let best = null, bd = 1e9;
    for (const s of left) { const d = Math.hypot(s.x - F.pos.x, s.z - F.pos.z); if (d < bd) { bd = d; best = s; } }
    return { text: `派件 ${this.stops.length - left.length}/${this.stops.length}　最近一件：${best ? best.name : ''}`, target: best, color: '#ff9f43' };
  }

  blips() { return this.active ? this.stops.filter((s) => !s.done).map((s) => ({ x: s.x, z: s.z, color: '#ff9f43', edge: true, r: 5 })) : []; }
}
