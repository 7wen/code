// 界面层：对话框、店铺菜单、手机、老虎机。打开时游戏暂停。
const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.dialogEl = $('dialog');
    this.menuEl = $('menu');
    this.phoneEl = $('phone');
    this.slotsEl = $('slots');
    this.promptEl = $('prompt');
    this.mode = null;
    this.queue = [];
    addEventListener('keydown', (e) => this.key(e), true);
    // 鼠标 / 触屏
    this.dialogEl.addEventListener('click', (e) => { if (!this.choices && !e.target.closest('button')) this.nextLine(); });
    this.phoneEl.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => this.phoneTab(b.dataset.tab)));
    this.slotsEl.querySelectorAll('.bets button').forEach((b) => b.addEventListener('click', () => this.setBet(+b.dataset.bet)));
    this.slotsEl.querySelector('.reels').addEventListener('click', () => this.spin());
    this.menuEl.querySelector('.foot').addEventListener('click', () => this.close());
    this.phoneEl.querySelector('.foot').addEventListener('click', () => this.close());
    this.slotsEl.querySelector('.foot').addEventListener('click', () => this.close());
  }

  get open() { return !!this.mode; }
  sync() { document.body.classList.toggle('ui-open', !!this.mode); }

  key(e) {
    if (!this.mode) return;
    const k = e.code;
    if (this.mode === 'dialog') {
      if (this.choices) {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= this.choices.length) this.choose(n - 1);
      } else if (k === 'Space' || k === 'Enter' || k === 'KeyE') this.nextLine();
    } else if (this.mode === 'menu') {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= this.menuItems.length) this.pickMenu(n - 1);
      if (k === 'Escape' || k === 'KeyE') this.close();
    } else if (this.mode === 'phone') {
      if (k === 'Escape' || k === 'KeyP') this.close();
      if (k === 'Digit1') this.phoneTab('msg');
      if (k === 'Digit2') this.phoneTab('quest');
    } else if (this.mode === 'slots') {
      if (k === 'Escape') this.close();
      if (k === 'Space' || k === 'Enter') this.spin();
      if (k === 'Digit1') this.setBet(10);
      if (k === 'Digit2') this.setBet(50);
    }
    e.stopImmediatePropagation();
    e.preventDefault();
  }

  close() {
    for (const el of [this.dialogEl, this.menuEl, this.phoneEl, this.slotsEl]) el.classList.remove('show');
    this.mode = null;
    this.choices = null;
    this.sync();
    const cb = this.onClose; this.onClose = null;
    if (cb) cb();
  }

  // ---------- 对话 ----------
  // lines: [{who, text}] 或 {choices:[{text, fn}]}
  dialog(lines, onDone) {
    if (this.mode) this.close();
    this.mode = 'dialog';
    this.lines = lines.slice();
    this.onDone = onDone;
    this.dialogEl.classList.add('show');
    this.sync();
    this.nextLine();
  }

  nextLine() {
    const ln = this.lines.shift();
    if (!ln) {
      this.dialogEl.classList.remove('show');
      this.mode = null;
      this.sync();
      const cb = this.onDone; this.onDone = null;
      if (cb) cb();
      return;
    }
    if (typeof ln === 'function') { ln(); this.nextLine(); return; }
    const who = this.dialogEl.querySelector('.who'), txt = this.dialogEl.querySelector('.text'), ch = this.dialogEl.querySelector('.choices');
    ch.innerHTML = '';
    this.choices = null;
    if (ln.choices) {
      // 选项没配台词时，保留上一句在屏幕上
      if (ln.text) { who.textContent = ln.who || '你'; who.style.display = ''; txt.textContent = ln.text; }
      this.choices = ln.choices;
      ln.choices.forEach((c, i) => {
        const b = document.createElement('button');
        b.innerHTML = `<kbd>${i + 1}</kbd> ${c.text}`;
        b.onclick = () => this.choose(i);
        ch.appendChild(b);
      });
      this.dialogEl.querySelector('.hint').textContent = '按数字键选择';
    } else {
      who.textContent = ln.who || '';
      who.style.display = ln.who ? '' : 'none';
      txt.textContent = ln.text;
      this.dialogEl.querySelector('.hint').textContent = '空格 / 点击继续';
    }
    this.dialogEl.classList.toggle('narration', !ln.who && !ln.choices);
  }

  choose(i) {
    const c = this.choices[i];
    this.choices = null;
    // 选项可以返回后续台词
    const more = c.fn ? c.fn() : null;
    if (Array.isArray(more)) this.lines.unshift(...more);
    this.nextLine();
  }

  // ---------- 店铺菜单 ----------
  // items: [{text, sub, fn, disabled}]
  menu(title, sub, items) {
    if (this.mode) this.close();
    this.mode = 'menu';
    this.menuItems = items;
    this.menuEl.querySelector('h3').textContent = title;
    this.menuEl.querySelector('.sub').textContent = sub || '';
    const list = this.menuEl.querySelector('.items');
    list.innerHTML = '';
    items.forEach((it, i) => {
      const b = document.createElement('button');
      b.disabled = !!it.disabled;
      b.innerHTML = `<kbd>${i + 1}</kbd><span class="t">${it.text}</span><span class="s">${it.sub || ''}</span>`;
      b.onclick = () => this.pickMenu(i);
      list.appendChild(b);
    });
    this.menuEl.classList.add('show');
    this.sync();
  }

  pickMenu(i) {
    const it = this.menuItems[i];
    if (!it || it.disabled) return;
    const keep = it.fn ? it.fn() : false;
    if (keep !== true && this.mode === 'menu') this.close();
  }

  // ---------- 手机 ----------
  phone(data) {
    if (this.mode) this.close();
    this.mode = 'phone';
    this.phoneData = data;
    this.phoneEl.classList.add('show');
    this.sync();
    this.phoneTab('msg');
  }

  phoneTab(tab) {
    const d = this.phoneData;
    this.phoneEl.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const body = this.phoneEl.querySelector('.body');
    this.phoneEl.querySelector('.clock').textContent = d.clock;
    this.phoneEl.querySelector('.bal').textContent = '余额 ¥' + d.money;
    if (tab === 'msg') {
      body.innerHTML = d.messages.length
        ? d.messages.slice().reverse().map((m) => `<div class="msg"><div class="from">${m.from}<span>${m.time}</span></div><div class="txt">${m.text}</div></div>`).join('')
        : '<p class="empty">还没有消息</p>';
    } else {
      body.innerHTML = `<div class="quest"><div class="qt">${d.questTitle}</div><div class="qo">${d.objective || '随便逛逛吧'}</div></div>` +
        `<div class="stats">${d.stats.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>` +
        `<div class="log">${d.log.map((l) => `<div>✓ ${l}</div>`).join('')}</div>`;
    }
  }

  // ---------- 老虎机 ----------
  slots(getMoney, onSpin) {
    if (this.mode) this.close();
    this.mode = 'slots';
    this.getMoney = getMoney;
    this.onSpin = onSpin;
    this.bet = 10;
    this.spinning = false;
    this.slotsEl.classList.add('show');
    this.sync();
    this.slotsEl.querySelector('.msg').textContent = '烟雾缭绕的后屋里，几台机器闪着灯。';
    this.refreshSlots();
  }

  setBet(b) { if (!this.spinning) { this.bet = b; this.refreshSlots(); } }

  refreshSlots() {
    this.slotsEl.querySelector('.money').textContent = '¥' + this.getMoney();
    this.slotsEl.querySelectorAll('.bets button').forEach((b) => b.classList.toggle('on', +b.dataset.bet === this.bet));
  }

  spin() {
    if (this.spinning) return;
    if (this.getMoney() < this.bet) { this.slotsEl.querySelector('.msg').textContent = '钱不够了。'; return; }
    const res = this.onSpin(this.bet);
    if (!res) return;
    this.spinning = true;
    const reels = [...this.slotsEl.querySelectorAll('.reel')];
    reels.forEach((r) => r.classList.add('spin'));
    const SYM = ['7', 'BAR', '铃', '瓜', '桃'];
    let t = 0;
    const iv = setInterval(() => {
      t++;
      reels.forEach((r, i) => { if (t < 6 + i * 4) r.textContent = SYM[(Math.random() * SYM.length) | 0]; else { r.textContent = res.reels[i]; r.classList.remove('spin'); } });
      if (t >= 14) {
        clearInterval(iv);
        this.spinning = false;
        this.slotsEl.querySelector('.msg').textContent = res.msg;
        this.refreshSlots();
        if (res.after) res.after();
      }
    }, 70);
  }

  // ---------- 交互提示 ----------
  prompt(text) {
    if (this.promptEl.textContent !== (text || '')) this.promptEl.textContent = text || '';
    this.promptEl.classList.toggle('show', !!text);
  }
}
