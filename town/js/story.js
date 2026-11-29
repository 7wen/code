// 第一章「回到青石镇」：剧情步骤 + 熟人对话。
// ctx 由 main.js 提供：life, ui, money(), pay(n), earn(n), msg(from, text), toast(t), jobsDone(), flags, busted(title, text)

const STEPS = [
  {
    q: '回到青石镇', text: '回家看看妈', target: 'home',
    when: (e) => e.type === 'talk' && e.id === 'mom',
    run: (ctx) => ctx.ui.dialog([
      { who: '妈', text: '回来了？……瘦了。在外头没好好吃饭吧。' },
      { who: '妈', text: '厂子的事阿强都跟我说了。倒了就倒了，人回来就行。你别跟你爸提，他血压高。' },
      { choices: [
        { text: '妈，我过两天就找活干', fn: () => [{ who: '妈', text: '不急。不过你阿强哥那修车铺好像缺人手，你明天去问问。' }] },
        { text: '在外面挺好的，就是想家了', fn: () => [{ who: '妈', text: '好什么好，你那点心思我还不知道？去找阿强问问，他那修车铺缺人。' }] },
      ] },
      { who: '妈', text: '饿了就回来，晚上五点到八点桌上有饭。你那屋我收拾好了，困了就去睡，别在网吧熬。' },
    ], () => ctx.next()),
  },
  {
    q: '找阿强', text: '去「电动车维修」找阿强', target: 'aqiang',
    when: (e) => e.type === 'talk' && e.id === 'aqiang',
    run: (ctx) => ctx.ui.dialog([
      { who: '阿强', text: '哟！大城市回来的！……行了别装了，看你这样就知道混得不咋地。' },
      { who: '阿强', text: '我这儿一个月也就那点活，养不起两个人。不过你那鬼火还能跑，先去跑跑外卖。' },
      { who: '阿强', text: '对了，帮我个忙——这箱刹车片送到镇东北张师傅家，他三轮车等着换。跑腿费五十，算我的。' },
      { choices: [{ text: '行，交给我' }, { text: '五十？你可真大方', fn: () => [{ who: '阿强', text: '嫌少？那你去问问别人给不给你五十。快去快去。' }] }] },
    ], () => ctx.next()),
  },
  {
    q: '找阿强', text: '把刹车片送到张师傅家', target: 'zhang',
    when: (e) => e.type === 'talk' && e.id === 'zhang',
    run: (ctx) => ctx.ui.dialog([
      { who: '张师傅', text: '阿强家的？可算来了，我这三轮停了两天了，耽误我拉菜。' },
      { who: '张师傅', text: '你是老陈家的小子吧？听说在东莞打工？现在镇上年轻人都往外跑，回来的少咯。' },
      () => { ctx.earn(50); ctx.flags.jobs = true; },
      { text: '阿强转来了 50 块跑腿费。他还顺手帮你注册了外卖骑手账号——按 J 就能接单了。' },
    ], () => { ctx.msg('阿强', '钱转你了。外卖账号也给你弄好了，按 J 接单，先跑三单熟悉熟悉路。'); ctx.next(); }),
  },
  {
    q: '跑外卖', text: (ctx) => `按 J 接外卖单，送满 3 单（${Math.min(3, ctx.jobsDone() - ctx.flags.jobBase)}/3）`, target: null,
    start: (ctx) => { ctx.flags.jobBase = ctx.jobsDone(); },
    when: (e, ctx) => e.type === 'job' && ctx.jobsDone() - ctx.flags.jobBase >= 3,
    run: (ctx) => {
      ctx.msg('小芳', '听阿强说你回来啦？这周咱们初中同学聚会，晚上七点以后在家常菜馆，AA 每人一百。你那头发也该剪剪了，来我店里，给你打折😄');
      ctx.toast('收到一条微信：小芳');
      ctx.next();
    },
  },
  {
    q: '老同学', text: '去「小芳美发」找小芳剪个头', target: 'xiaofang',
    when: (e) => e.type === 'talk' && e.id === 'xiaofang',
    run: (ctx) => ctx.ui.dialog([
      { who: '小芳', text: '哎呀真是你！跟初中那会儿一样，还是那副爱答不理的样子。' },
      { who: '小芳', text: '坐下坐下。剪头二十，老同学价。' },
      { choices: [
        { text: '剪！（¥20）', fn: () => {
          if (!ctx.pay(20)) return [{ who: '小芳', text: '没带钱？……算了算了，下回再给。' }, () => { ctx.flags.haircut = true; ctx.life.add('mood', 6); }];
          ctx.flags.haircut = true; ctx.life.add('mood', 10); ctx.life.advance(30);
          return [{ who: '小芳', text: '好了，精神多了。聚会别迟到啊，刚子那几个早就嚷嚷要见你。' }];
        } },
        { text: '下次吧', fn: () => [{ who: '小芳', text: '行，那聚会见。' }] },
      ] },
    ], () => ctx.next()),
  },
  {
    q: '老同学', text: (ctx) => `晚上 7 点以后去「家常菜馆」参加同学聚会（现在 ${ctx.life.clock()}）`, target: 'restaurant',
    when: (e, ctx) => e.type === 'arrive' && e.id === 'restaurant' && ctx.life.hour >= 19 && ctx.life.hour < 23,
    // 来早了 / 来晚了的提示
    wait: (ctx) => (ctx.life.hour < 19 ? `聚会晚上 7 点开始，现在 ${ctx.life.clock()}。按 T 可以原地等一小时`
      : ctx.life.hour >= 23 ? '聚会已经散了，明天晚上 7 点以后再来' : null),
    run: (ctx) => {
      const paid = ctx.pay(100);
      ctx.life.advance(150);
      ctx.life.add('hunger', 60);
      ctx.life.add('mood', paid ? 18 : 8);
      ctx.ui.dialog([
        { text: '包间里烟雾缭绕，圆桌上摆着啤酒和一盆小龙虾。十几个人，有一半你叫不上名字。' },
        { who: '班长', text: '来晚了啊！先自罚三杯！' },
        { who: '刚子', text: '哟，东莞回来的！在外头一个月挣多少？' },
        { choices: [
          { text: '也就四五千吧', fn: () => [{ who: '刚子', text: '四五千还得交房租？我在镇上随便搞搞都不止这个数。' }] },
          { text: '厂子倒了，回来了', fn: () => [{ who: '刚子', text: '倒了好！回来跟着我混，比你在流水线上拧螺丝强。' }] },
        ] },
        { text: '刚子手腕上戴着块金灿灿的表，说话时总往桌上一搁。有人小声说他最近“路子野”。' },
        { who: '小芳', text: paid ? '你别听刚子吹。来，喝口汤。' : '钱我先帮你垫上了，下回请我喝奶茶就行。' },
        { who: '刚子', text: '兄弟，改天晚上十点以后来网咖找我，带你见识见识什么叫快钱。' },
      ], () => ctx.next());
    },
  },
  {
    q: '快钱', text: '晚上 10 点以后去「星空网咖」找刚子', target: 'netcafe',
    when: (e, ctx) => e.type === 'talk' && e.id === 'gangzi' && (ctx.life.hour >= 22 || ctx.life.hour < 3),
    run: (ctx) => ctx.ui.dialog([
      { who: '刚子', text: '来了？小点声。' },
      { who: '刚子', text: '台球厅后屋，几台机子，懂吧？老虎机。晚上十点开到三点，跟老板说是刚子介绍的。' },
      { who: '刚子', text: '我上礼拜一晚上就赢了两千。手气这东西，来了挡都挡不住。' },
      { choices: [
        { text: '带我去看看', fn: () => { ctx.flags.slots = true; return [{ who: '刚子', text: '这就对了！记住，夜里才开。被逮着可别说认识我。' }, { text: '（台球厅后屋解锁了。那里随时可能被派出所查。）' }]; } },
        { text: '算了，这玩意儿我不碰', fn: () => { ctx.flags.refused = true; ctx.life.add('mood', 5); return [{ who: '刚子', text: '胆小鬼。行吧，想通了再来找我。' }, () => { ctx.flags.slots = true; }]; } },
      ] },
    ], () => {
      ctx.msg('阿强', '听说你跟刚子走得挺近？那小子欠了一屁股债，你可别跟着瞎搞。有空来店里，跟你说个正事。');
      ctx.next();
    }),
  },
  {
    q: '盘个铺子', text: (ctx) => `回「电动车维修」找阿强谈正事`, target: 'aqiang',
    when: (e) => e.type === 'talk' && e.id === 'aqiang',
    run: (ctx) => ctx.ui.dialog([
      { who: '阿强', text: '隔壁那间铺子要转让，转让费三千。' },
      { who: '阿强', text: '我想把店扩一扩，修车加卖车，现在镇上一半人都骑电动车。一个人干不过来，你要是攒够三千，咱哥俩合伙。' },
      { who: '阿强', text: ctx.flags.refused ? '你没跟刚子去那后屋，我挺放心。踏踏实实挣，钱来得慢但睡得着。' : '后屋那地方你少去。那玩意儿是庄家赢，刚子那表都是借钱买的。' },
    ], () => ctx.next()),
  },
  {
    q: '盘个铺子', text: (ctx) => `攒够 ¥3000，再去找阿强（现在 ¥${ctx.money()}）`, target: 'aqiang',
    when: (e, ctx) => e.type === 'talk' && e.id === 'aqiang' && ctx.money() >= 3000,
    run: (ctx) => {
      ctx.pay(3000);
      ctx.ui.dialog([
        { who: '阿强', text: '真攒够了？好小子！' },
        { text: '你们把隔壁铺子的卷帘门拉起来，扫掉一地的灰。阿强找人做了块新招牌，红底黄字。' },
        { who: '妈', text: '（微信语音）听阿强说你们要开店了？那我以后去菜场就有地方歇脚了。' },
        { text: '第一章完。你在青石镇有了个落脚的地方。日子还长，镇上随便逛逛吧。' },
      ], () => { ctx.flags.shop = true; ctx.life.add('mood', 30); ctx.next(); });
    },
  },
  { q: '自由时间', text: null, target: null, when: () => false },
];

// 不在剧情节点时的闲聊
const SMALL_TALK = {
  mom: (ctx) => {
    const h = ctx.life.hour;
    if (h >= 17 && h < 20) return [{ who: '妈', text: '饭在桌上，坐下吃（饭桌边按 E）。' }];
    if (h >= 22 || h < 5) return [{ who: '妈', text: '这么晚还在外头晃？早点睡。' }];
    return [{ who: '妈', text: ctx.pick(['出门把头盔戴上。', '你王姨家闺女在县城医院上班，人挺好的，要不要……行行行我不说了。', '天冷了，挡风被给你装上没？']) }];
  },
  aqiang: (ctx) => [{ who: '阿强', text: ctx.pick(['今天三个补胎一个换电瓶，生意还行。', '你那车刹车有点软，回头给你调调。', '镇上现在电动车比人还多，修车这行饿不死。']) }],
  laowang: (ctx) => {
    if (ctx.flags.slots) return [{ who: '老王', text: '刚子又来赊烟了。那小子早晚得栽。' }];
    return [{ who: '老王', text: ctx.pick(['红牛六块，饮料都在冰柜里，自己拿。', '听说没？台球厅那边晚上热闹得很，后屋灯开到半夜，啧啧。', '你妈天天念叨你，说你在外头瘦了。']) }];
  },
  xiaofang: (ctx) => [{ who: '小芳', text: ctx.pick(['剪头吗？老同学二十。', '镇上留下来的同学越来越少了。', '我这店开了三年，房租一年比一年贵。']) }],
  gangzi: (ctx) => {
    const h = ctx.life.hour;
    if (!(h >= 20 || h < 3)) return [{ who: '刚子', text: '白天找我干嘛？晚上再来。' }];
    return [{ who: '刚子', text: ctx.pick(['手气来了挡都挡不住。', '兄弟，借我两百，明天还你……不借拉倒。', '那块表？假的，别跟别人说。']) }];
  },
  zhang: (ctx) => [{ who: '张师傅', text: ctx.pick(['三轮修好了，好使。', '菜价又涨了。', '你们年轻人还是得出去闯闯。']) }],
};

export class Story {
  constructor(ctx) {
    this.ctx = ctx;
    this.i = 0;
    this.log = [];
    ctx.next = () => this.next();
    ctx.pick = (a) => a[(Math.random() * a.length) | 0];
  }

  get step() { return STEPS[this.i]; }
  get title() { return this.step.q; }
  objective() {
    const s = this.step;
    if (!s.text) return null;
    return typeof s.text === 'function' ? s.text(this.ctx) : s.text;
  }
  target() { return this.step.target; }

  next() {
    const s = this.step;
    if (s.text && STEPS[this.i + 1] && STEPS[this.i + 1].q !== s.q) this.log.push(s.q);
    this.i = Math.min(STEPS.length - 1, this.i + 1);
    const n = this.step;
    if (n.start) n.start(this.ctx);
    if (n.text && n.q !== s.q) this.ctx.toast(`新任务：${n.q}`);
    this.ctx.save();
  }

  // 事件：talk / arrive / job。返回 true 表示剧情接管了
  event(e) {
    const s = this.step;
    if (s.when(e, this.ctx)) { s.run(this.ctx); return true; }
    return false;
  }

  // 站在剧情地点但条件还不满足时的提示
  waitHint(id) {
    const s = this.step;
    return s.target === id && s.wait ? s.wait(this.ctx) : null;
  }

  smallTalk(id) { return SMALL_TALK[id] ? SMALL_TALK[id](this.ctx) : null; }

  toJSON() { return { i: this.i, log: this.log }; }
  load(o) { if (o) { this.i = Math.min(o.i, STEPS.length - 1); this.log = o.log || []; } }
}
