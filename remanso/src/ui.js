/* ui.js — HUD, diário, loja, cartões */
import { clamp, fmtCoins, fmtSize, fmtWeight, fmtClock, RARITY } from './util.js';
import { SPECIES, JUNK } from './species.js';
import { RODS, LINES, BAITS, SPOTS, EXTRAS, findGear } from './gear.js';
import { drawFish, drawJunk } from './fishart.js';
import { caughtCount } from './state.js';

const $ = (id) => document.getElementById(id);
const MODALS = ['modalJournal', 'modalShop', 'modalMenu', 'modalHowTo', 'modalMap', 'modalCatch'];

export class UI {
  constructor(G, audio, api = {}) {
    this.G = G;
    this.audio = audio;
    this.api = api;
    this.tab = 'rod';
    this.pressed = false;
    this.shownCoins = null;
    this.shownClock = '';
    this.shownSpot = '';
    this.shownLuck = '';
    this.lastState = '';
    this.resetArmed = false;
    this.badgeOn = false;
    this.toastCount = 0;
    this.el = {
      coins: $('hudCoins'), clock: $('hudClock'), skyIcon: $('hudSkyIcon'), spot: $('hudSpot'),
      luckPill: $('luckPill'), luck: $('hudLuck'),
      hint: $('hint'), tension: $('tension'), tenFill: $('tenFill'), progFill: $('progFill'),
      tenFish: $('tenFish'), safeBand: $('safeBand'),
      bite: $('biteBadge'), action: $('btnAction'), actionLabel: $('actionLabel'), actionSub: $('actionSub'),
      ring: $('ringFg'), toasts: $('toasts'),
      start: $('screenStart'), rotate: $('screenRotate'),
      journalGrid: $('journalGrid'), journalProgress: $('journalProgress'),
      shopCoins: $('shopCoins'), shopTabs: $('shopTabs'), shopList: $('shopList'),
      menuSound: $('menuSoundLabel'), menuCamera: $('menuCameraLabel'),
      catchCanvas: $('catchFish'), catchName: $('catchName'), catchDesc: $('catchDesc'),
      catchRarity: $('catchRarity'), catchRecord: $('catchRecord'), catchLen: $('catchLen'),
      catchWeight: $('catchWeight'), catchPrice: $('catchPrice'), catchFirst: $('catchFirst'),
      sell: $('btnSell'), release: $('btnRelease'), flash: $('flash'),
      soundOn: document.querySelector('#btnSound .i-on'), soundOff: document.querySelector('#btnSound .i-off'),
    };
    this.bind();
    this.syncSound();
  }

  /* ---------- eventos ---------- */
  bind() {
    const a = this.el.action;
    const press = (e) => {
      if (e) e.preventDefault();
      if (this.pressed) return;
      this.pressed = true;
      this.api.onPress?.();
    };
    const release = (e) => {
      if (!this.pressed) return;
      this.pressed = false;
      this.api.onRelease?.();
    };
    a.addEventListener('pointerdown', (e) => {
      try { a.setPointerCapture(e.pointerId); } catch (err) {}
      press(e);
    });
    a.addEventListener('pointerup', release);
    a.addEventListener('pointercancel', release);
    a.addEventListener('lostpointercapture', release);
    a.addEventListener('contextmenu', (e) => e.preventDefault());

    document.getElementById('btnJournal').addEventListener('click', () => this.openJournal());
    document.getElementById('btnShop').addEventListener('click', () => this.openShop());
    document.getElementById('btnMenu').addEventListener('click', () => {
      this.updateCameraLabel();
      this.openModal('modalMenu');
    });
    document.getElementById('btnSound').addEventListener('click', () => this.toggleSound());
    document.getElementById('btnHowTo').addEventListener('click', () => this.openModal('modalHowTo'));
    document.getElementById('btnMap').addEventListener('click', () => this.openMap());
    document.getElementById('btnToggleSound').addEventListener('click', () => this.toggleSound());
    document.getElementById('btnCamera').addEventListener('click', () => {
      this.api.onCamera?.();
      this.updateCameraLabel();
    });
    document.getElementById('btnPhoto').addEventListener('click', () => { this.api.onPhoto?.(); this.closeAll(); });
    document.getElementById('btnStart').addEventListener('click', () => this.api.onStart?.());
    document.getElementById('btnPlayAnyway').addEventListener('click', () => {
      this.hideRotate();
      this.G.settings.screen = 'forced';
      this.api.onPlayAnyway?.();
    });
    document.getElementById('btnReset').addEventListener('click', (e) => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        e.currentTarget.classList.add('danger');
        e.currentTarget.innerHTML = 'Tem certeza? Toque de novo';
        setTimeout(() => {
          this.resetArmed = false;
          e.currentTarget.innerHTML = 'Recomeçar do zero';
        }, 4000);
        return;
      }
      this.api.onReset?.();
      this.closeAll();
    });

    for (const btn of document.querySelectorAll('[data-close]')) {
      btn.addEventListener('click', () => this.closeAll());
    }
    for (const m of MODALS) {
      const el = $(m);
      el.addEventListener('pointerdown', (e) => {
        if (e.target === el) this.closeModal(m);
      });
    }
    this.el.shopTabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      this.tab = b.dataset.tab;
      for (const t of this.el.shopTabs.querySelectorAll('.tab')) t.classList.toggle('active', t === b);
      this.audio.sfx('ui');
      this.renderShop();
    });

    this.el.sell.addEventListener('click', () => this.api.onCatchChoice?.('sell'));
    this.el.release.addEventListener('click', () => this.api.onCatchChoice?.('release'));

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!this.pressed) { this.pressed = true; this.api.onPress?.(); }
      }
      if (e.code === 'Escape') this.closeAll();
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.pressed) { this.pressed = false; this.api.onRelease?.(); }
      }
    });

    this.el.journalGrid.addEventListener('click', (e) => {
      if (e.target.closest('.jcard')) this.audio.sfx('ui');
    });
    this.el.shopList.addEventListener('click', (e) => {
      const b = e.target.closest('[data-buy]');
      if (b) {
        this.api.onBuy?.(b.dataset.cat, b.dataset.buy);
        return;
      }
      const eq = e.target.closest('[data-equip]');
      if (eq) this.api.onEquip?.(eq.dataset.cat, eq.dataset.equip);
    });
  }

  /* ---------- modais ---------- */
  openModal(id) {
    for (const m of MODALS) if (m !== id) $(m).classList.add('hidden');
    $(id)?.classList.remove('hidden');
    this.api.onModal?.(true);
    this.audio.sfx('ui');
  }
  closeModal(id) {
    const el = $(id);
    if (!el) return;
    if (id === 'modalCatch') return; // decisão obrigatória
    el.classList.add('hidden');
    if (!this.anyOpen()) this.api.onModal?.(false);
  }
  closeAll() {
    for (const m of MODALS) if (m !== 'modalCatch') $(m).classList.add('hidden');
    if (!this.anyOpen()) this.api.onModal?.(false);
  }
  anyOpen() {
    return MODALS.some((m) => !$(m).classList.contains('hidden'));
  }
  showStart() { this.el.start.style.display = 'flex'; }
  hideStart() { this.el.start.style.display = 'none'; }
  showRotate() { this.el.rotate.classList.add('show'); }
  openMap() {
    this.openModal('modalMap');
    const cv = document.getElementById('mapCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (ctx) this.api.onMap?.(ctx, cv.width, cv.height);
  }

  updateCameraLabel() {
    if (!this.el.menuCamera) return;
    this.el.menuCamera.textContent = this.G.settings.camera === 'classic' ? 'Câmera clássica' : 'Câmera 2,5D';
  }

  hideRotate() { this.el.rotate.classList.remove('show'); }

  openJournal() {
    this.renderJournal();
    this.openModal('modalJournal');
  }

  openShop() {
    this.el.shopCoins.textContent = fmtCoins(this.G.coins);
    this.renderShop();
    this.openModal('modalShop');
  }

  toggleSound() {
    this.G.settings.muted = !this.G.settings.muted;
    this.audio.setMuted(this.G.settings.muted);
    this.syncSound();
    this.api.onSoundChange?.(this.G.settings.muted);
  }

  syncSound() {
    const muted = this.G.settings.muted;
    this.el.soundOn?.classList.toggle('hidden', muted);
    this.el.soundOff?.classList.toggle('hidden', !muted);
    if (this.el.menuSound) this.el.menuSound.textContent = muted ? 'Som desligado' : 'Som ligado';
  }

  toast(msg, kind = '', em = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.innerHTML = `${em ? `<span class="em">${em}</span>` : ''}<span>${msg}</span>`;
    this.el.toasts.appendChild(t);
    this.toastCount++;
    while (this.el.toasts.children.length > 3) this.el.toasts.removeChild(this.el.toasts.firstChild);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 380);
    }, 2500);
  }

  flash(on = true) {
    this.el.flash.classList.toggle('on', on);
    if (on) setTimeout(() => this.el.flash.classList.remove('on'), 180);
  }

  /* ---------- diário ---------- */
  renderJournal() {
    const grid = this.el.journalGrid;
    const seen = caughtCount(this.G);
    this.el.journalProgress.textContent = `${seen} de ${SPECIES.length} espécies${seen >= SPECIES.length ? ' · diário completo!' : ''}`;
    grid.innerHTML = '';
    const list = [...SPECIES].sort((a, b) => a.rarity - b.rarity || a.name.localeCompare(b.name));
    for (const sp of list) {
      const e = this.G.caught[sp.id];
      const has = !!e?.count;
      const r = RARITY[sp.rarity];
      const card = document.createElement('div');
      card.className = 'jcard' + (has ? '' : ' locked') + (has && sp.rarity >= 3 ? ' full' : '');
      const meta = has
        ? `${e.count}× · ${fmtSize(e.bestLen || sp.len[0])}`
        : sp.hint;
      card.innerHTML = `
        <span class="jr" style="background:${r.color}">${r.name}</span>
        <canvas width="400" height="180"></canvas>
        <div class="jname">${has ? sp.name : '???'}</div>
        <div class="jmeta">${meta}</div>
        ${has ? `<span class="jnew">${fmtWeight(e.bestWeight || 0)}</span>` : ''}`;
      grid.appendChild(card);
      const cv = card.querySelector('canvas');
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, cv.width, cv.height);
      const size = Math.min(150, cv.width * 0.52);
      if (has) {
        drawFish(ctx, sp.spec, cv.width / 2, cv.height / 2 + 6, size, 1, 0.6, { phase: 1.4, noGlow: false });
      } else {
        drawFish(ctx, sp.spec, cv.width / 2, cv.height / 2 + 6, size, 1, 0, { silhouette: true, alpha: 0.55 });
      }
    }
  }

  /* ---------- loja ---------- */
  renderShop() {
    const list = this.el.shopList;
    this.el.shopCoins.textContent = fmtCoins(this.G.coins);
    list.innerHTML = '';
    let items = [];
    if (this.tab === 'rod') items = RODS.map((i) => ['rod', i]);
    else if (this.tab === 'line') items = LINES.map((i) => ['line', i]);
    else if (this.tab === 'bait') items = BAITS.map((i) => ['bait', i]);
    else if (this.tab === 'spot') items = [...SPOTS.map((i) => ['spot', i]), ...EXTRAS.map((i) => ['extra', i])];

    for (const [cat, item] of items) {
      const isExtra = cat === 'extra';
      const owned = isExtra ? !!this.G.unlocks[item.id] : this.G.unlocks[cat].includes(item.id);
      const equipped = !isExtra && this.G.equipped[cat] === item.id;
      const afford = this.G.coins >= item.price;
      const row = document.createElement('div');
      row.className = 'sitem' + (!owned && !afford ? ' locked' : '');
      let btn;
      if (equipped) btn = `<button class="sbtn equipped" disabled>Em uso</button>`;
      else if (owned) btn = `<button class="sbtn owned" data-equip="${item.id}" data-cat="${cat}">Usar</button>`;
      else if (afford) btn = `<button class="sbtn" data-buy="${item.id}" data-cat="${cat}">${fmtCoins(item.price)}</button>`;
      else btn = `<button class="sbtn locked" disabled>${fmtCoins(item.price)}</button>`;
      row.innerHTML = `
        <div class="sicon">${item.icon || ''}</div>
        <div class="sinfo">
          <div class="sname">${item.name}</div>
          <div class="sdesc">${item.desc}</div>
          <div class="sstat">${item.stat}</div>
        </div>
        ${btn}`;
      list.appendChild(row);
    }
  }

  /* ---------- captura ---------- */
  showCatch(result, flags) {
    const r = RARITY[result.rarity] || RARITY[0];
    this.el.catchName.textContent = result.name;
    this.el.catchDesc.textContent = result.desc;
    this.el.catchRarity.textContent = result.junk ? 'Achado no fundo' : r.name;
    this.el.catchRarity.style.background = result.junk ? '#8b9a94' : r.color;
    this.el.catchLen.textContent = fmtSize(result.len);
    this.el.catchWeight.textContent = fmtWeight(result.weight);
    this.el.catchPrice.textContent = fmtCoins(result.price);
    this.el.catchRecord.classList.toggle('hidden', !flags?.isRecord || result.junk);
    this.el.catchFirst.textContent = flags?.isNew
      ? 'Nova espécie no diário. O lago te apresentou alguém.'
      : flags?.isRecord ? 'Seu maior exemplar até agora.' : 'De volta ao seu diário.';
    this.el.sell.innerHTML = `Vender <small>${fmtCoins(result.price)} moedas</small>`;
    this.el.release.innerHTML = result.junk ? 'Jogar de volta' : 'Soltar <small>+sorte</small>';

    const cv = this.el.catchCanvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 440 * dpr;
    cv.height = 220 * dpr;
    cv.style.width = '100%';
    cv.style.height = 'auto';
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 440, 220);
    const size = clamp(80 + result.len * 0.85, 90, 190);
    if (result.junk) {
      drawJunk(ctx, result.junkType, 220, 112, size * 0.9, -0.12);
    } else {
      drawFish(ctx, result.spec, 220, 112, size, 1, 0.7, { phase: 1.1 });
    }
    this.openModal('modalCatch');
  }

  hideCatch() {
    $('modalCatch').classList.add('hidden');
    this.api.onModal?.(this.anyOpen());
  }

  hintVisible(v) {
    this.el.hint.classList.toggle('hide', !v);
  }

  /* ---------- atualização por frame ---------- */
  update(env) {
    const { G, sim, pal, hour, period } = env;
    const el = this.el;

    if (this.shownCoins !== G.coins) {
      this.shownCoins = G.coins;
      el.coins.textContent = fmtCoins(G.coins);
      if (!this.anyOpen()) this.el.shopCoins.textContent = fmtCoins(G.coins);
    }
    const clock = fmtClock(hour);
    if (this.shownClock !== clock) {
      this.shownClock = clock;
      el.clock.textContent = clock;
    }
    el.skyIcon.classList.toggle('night', pal.nightness > 0.55);
    const luckPct = Math.round(G.luck * 100);
    const luckStr = luckPct > 0 ? `+${luckPct}%` : '';
    if (this.shownLuck !== luckStr) {
      this.shownLuck = luckStr;
      el.luck.textContent = luckStr;
      el.luckPill.classList.toggle('hidden', luckPct <= 0);
    }
    const spot = findGear('spot', G.equipped.spot);
    if (this.shownSpot !== spot?.name) {
      this.shownSpot = spot?.name || '';
      el.spot.textContent = spot?.name || 'Píer';
    }

    const st = sim.state;
    if (st !== this.lastState) {
      this.onStateChange(st, sim);
      this.lastState = st;
    }

    // badge de fisgada
    const biting = st === 'bite';
    if (biting !== this.badgeOn) {
      this.badgeOn = biting;
      if (biting) {
        el.bite.classList.remove('hidden');
        el.bite.style.animation = 'none';
        void el.bite.offsetWidth;
        el.bite.style.animation = '';
      } else {
        el.bite.classList.add('hidden');
      }
    }

    // tensão
    const showTension = st === 'fight' && sim.fight;
    el.tension.classList.toggle('hidden', !showTension);
    el.hint.classList.toggle('up', !!showTension);
    el.hint.classList.toggle('hide', this.anyOpen());
    if (showTension) {
      const f = sim.fight;
      const pct = clamp(f.tension / 1.02, 0, 1) * 100;
      el.tenFill.style.width = pct.toFixed(1) + '%';
      el.tenFill.classList.toggle('hot', f.tension > 0.6 && f.tension <= 0.82);
      el.tenFill.classList.toggle('crit', f.tension > 0.82);
      el.progFill.style.width = (f.progress * 100).toFixed(1) + '%';
      const danger = f.tension > 0.84;
      el.tenFish.textContent = danger ? 'SOLTE!' : f.pulling ? 'PUXANDO!' : (sim.catchItem?.name || 'Peixe');
      el.tenFish.style.color = danger ? '#ff8f7f' : f.pulling ? '#ffb4a2' : '#ffe7ac';
      el.tenFish.style.fontWeight = danger ? '900' : '800';
    }

    // anel do botão
    let ringVal = 0;
    if (st === 'charging') ringVal = sim.power;
    else if (st === 'fight' && sim.fight) ringVal = sim.fight.progress;
    el.ring.style.strokeDashoffset = String(289 - 289 * clamp(ringVal, 0, 1));
    el.ring.style.opacity = ringVal > 0.01 ? '1' : '0.25';
  }

  onStateChange(st, sim) {
    const el = this.el;
    el.action.classList.remove('bite', 'busy', 'hold');
    el.hint.classList.remove('strong');
    switch (st) {
      case 'idle':
        el.actionLabel.textContent = 'Arremessar';
        el.actionSub.textContent = 'segure';
        el.hint.textContent = this.G.stats.casts === 0 ? 'Segure o botão e solte para arremessar' : 'Segure para arremessar';
        break;
      case 'charging':
        el.actionLabel.textContent = 'Solte!';
        el.actionSub.textContent = 'força';
        el.hint.textContent = 'Mais tempo segurando = mais longe e mais fundo';
        break;
      case 'cast':
        el.actionLabel.textContent = '...';
        el.actionSub.textContent = '';
        el.hint.textContent = '...';
        el.action.classList.add('busy');
        break;
      case 'waiting':
        el.actionLabel.textContent = 'Recolher';
        el.actionSub.textContent = 'toque';
        el.hint.textContent = sim.target?.rarity >= 2 ? 'Algo grande se aproxima... paciência' : 'Espere a fisgada';
        break;
      case 'bite':
        el.actionLabel.textContent = 'FISGAR!';
        el.actionSub.textContent = 'agora';
        el.hint.textContent = 'AGORA! Toque no botão!';
        el.hint.classList.add('strong');
        el.action.classList.add('bite');
        break;
      case 'fight':
        el.actionLabel.textContent = 'Recolher';
        el.actionSub.textContent = 'segure';
        el.hint.textContent = 'Segure para puxar · solte quando a barra subir';
        el.action.classList.add('hold');
        break;
      case 'snapped':
        el.actionLabel.textContent = '...';
        el.actionSub.textContent = '';
        el.action.classList.add('busy');
        el.hint.textContent = '';
        break;
      case 'caught':
        el.actionLabel.textContent = '...';
        el.actionSub.textContent = '';
        el.action.classList.add('busy');
        el.hint.textContent = '';
        break;
      default:
        break;
    }
  }

  setHint(text) {
    this.el.hint.textContent = text;
  }
}
