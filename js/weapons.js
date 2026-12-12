import * as THREE from 'three';

export const WEAPONS = {
  rifle: {
    key: 'rifle', slot: 1, name: 'FUZIL ACR',
    damage: 22, headMult: 2,
    fireRate: 0.1, auto: true,
    magSize: 30, reserveMax: 180, startReserve: 180,
    spread: 0.014, adsSpread: 0.0035, moveSpread: 0.02, sprintSpread: 0.045,
    recoil: 0.012, reloadTime: 2.0,
    adsFov: 52, range: 140, sound: 'rifle',
  },
  sniper: {
    key: 'sniper', slot: 2, name: 'SNIPER .338',
    damage: 95, headMult: 2,
    fireRate: 1.35, auto: false,
    magSize: 5, reserveMax: 40, startReserve: 30,
    spread: 0.035, adsSpread: 0.0006, moveSpread: 0.05, sprintSpread: 0.075,
    recoil: 0.05, reloadTime: 3.1,
    adsFov: 16, range: 300, sound: 'sniper', scope: true,
  },
  pistol: {
    key: 'pistol', slot: 3, name: 'PISTOLA M9',
    damage: 28, headMult: 2,
    fireRate: 0.19, auto: false,
    magSize: 12, reserveMax: 96, startReserve: 72,
    spread: 0.02, adsSpread: 0.008, moveSpread: 0.03, sprintSpread: 0.05,
    recoil: 0.017, reloadTime: 1.5,
    adsFov: 58, range: 90, sound: 'pistol',
  },
};

const gunMetal = () => new THREE.MeshStandardMaterial({
  color: 0x1d1d20, roughness: 0.45, metalness: 0.62,
  emissive: 0x0c0c0e, emissiveIntensity: 1,
});
const polymer = () => new THREE.MeshStandardMaterial({
  color: 0x2a2a2e, roughness: 0.8, metalness: 0.15,
  emissive: 0x0b0b0d, emissiveIntensity: 1,
});

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function buildRifle() {
  const g = new THREE.Group();
  const metal = gunMetal(), poly = polymer();
  g.add(box(0.07, 0.1, 0.62, metal, 0, 0, -0.05));
  g.add(box(0.055, 0.075, 0.3, poly, 0, -0.005, -0.42));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 10), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.72);
  g.add(barrel);
  g.add(box(0.05, 0.17, 0.1, poly, 0, -0.115, -0.02));
  g.add(box(0.055, 0.13, 0.07, poly, 0, -0.1, 0.16));
  g.add(box(0.06, 0.11, 0.2, poly, 0, 0.005, 0.32));
  g.add(box(0.035, 0.045, 0.05, metal, 0, 0.085, -0.05));
  g.add(box(0.035, 0.045, 0.05, metal, 0, 0.085, -0.28));
  return { group: g, muzzleZ: -0.94 };
}

function buildSniper() {
  const g = new THREE.Group();
  const metal = gunMetal(), poly = polymer();
  g.add(box(0.075, 0.105, 0.8, metal, 0, 0, -0.02));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.66, 10), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.78);
  g.add(barrel);
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.26, 12), metal);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.095, -0.12);
  g.add(scope);
  g.add(box(0.022, 0.05, 0.022, metal, 0, 0.055, -0.12));
  g.add(box(0.05, 0.18, 0.1, poly, 0, -0.12, -0.02));
  g.add(box(0.055, 0.13, 0.07, poly, 0, -0.1, 0.2));
  g.add(box(0.065, 0.13, 0.26, poly, 0, 0.01, 0.42));
  g.add(box(0.05, 0.07, 0.05, metal, 0, 0.085, -0.34));
  return { group: g, muzzleZ: -1.12 };
}

function buildPistol() {
  const g = new THREE.Group();
  const metal = gunMetal(), poly = polymer();
  g.add(box(0.05, 0.075, 0.24, metal, 0, 0.01, -0.06));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.22);
  g.add(barrel);
  const grip = box(0.045, 0.15, 0.075, poly, 0, -0.1, 0.06);
  grip.rotation.x = 0.32;
  g.add(grip);
  g.add(box(0.032, 0.03, 0.03, metal, 0, 0.06, -0.15));
  g.add(box(0.032, 0.03, 0.03, metal, 0, 0.06, 0.02));
  return { group: g, muzzleZ: -0.3 };
}

export class WeaponSystem {
  constructor(camera, audio) {
    this.camera = camera;
    this.audio = audio;

    this.viewRoot = new THREE.Group();
    camera.add(this.viewRoot);

    this.models = {};
    const builders = { rifle: buildRifle, sniper: buildSniper, pistol: buildPistol };
    for (const key of Object.keys(builders)) {
      const { group, muzzleZ } = builders[key]();
      group.visible = false;
      this.viewRoot.add(group);
      this.models[key] = { group, muzzleZ };
    }

    // flash na ponta do cano
    this.flash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshBasicMaterial({
        color: 0xffd9a0, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.flash.visible = false;
    this.viewRoot.add(this.flash);

    this.state = {};
    for (const key of Object.keys(WEAPONS)) {
      this.state[key] = {
        mag: WEAPONS[key].magSize,
        reserve: WEAPONS[key].startReserve,
      };
    }

    this.current = 'rifle';
    this.fireCooldown = 0;
    this.reloadT = -1;
    this.adsT = 0;
    this.adsHeld = false;
    this.flashT = 0;
    this.bobT = 0;
    this.recoilOffset = 0;     // recuo visual do modelo
    this.recoilPitch = 0;      // recuo aplicado na câmera
    this.lastSpread = WEAPONS[this.current].spread;
  }

  get config() { return WEAPONS[this.current]; }
  get ammo() { return this.state[this.current]; }
  get isReloading() { return this.reloadT >= 0; }

  switchTo(key) {
    if (!WEAPONS[key] || key === this.current || this.isReloading) return;
    this.current = key;
    this.fireCooldown = 0.22;
    this.recoilOffset = 0.35;
    this.audio.emptyClick();
    for (const k of Object.keys(this.models)) {
      this.models[k].group.visible = k === key;
    }
  }

  switchSlot(slot) {
    const entry = Object.values(WEAPONS).find((w) => w.slot === slot);
    if (entry) this.switchTo(entry.key);
  }

  tryFire() {
    const cfg = this.config;
    const st = this.ammo;
    if (this.isReloading || this.fireCooldown > 0) return false;
    if (st.mag <= 0) {
      this.audio.emptyClick();
      this.fireCooldown = 0.28;
      if (st.reserve > 0) this.startReload();
      return false;
    }
    st.mag--;
    this.fireCooldown = cfg.fireRate;
    this.flashT = 0.05;
    this.recoilOffset = Math.min(0.16, this.recoilOffset + 0.07);
    this.recoilPitch += cfg.recoil * (0.75 + Math.random() * 0.5);
    this.audio.shot(cfg.sound);
    return true;
  }

  startReload() {
    const cfg = this.config;
    const st = this.ammo;
    if (this.isReloading || st.mag >= cfg.magSize || st.reserve <= 0) return;
    this.reloadT = cfg.reloadTime;
    this.audio.reload();
  }

  update(dt, opts = {}) {
    const cfg = this.config;
    const st = this.ammo;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (this.reloadT >= 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const need = cfg.magSize - st.mag;
        const take = Math.min(need, st.reserve);
        st.mag += take;
        st.reserve -= take;
        this.reloadT = -1;
      }
    }

    // ADS
    this.adsHeld = !!opts.adsHeld;
    const adsTarget = this.adsHeld && !this.isReloading ? 1 : 0;
    this.adsT += (adsTarget - this.adsT) * Math.min(1, dt * 11);

    // bob e sway
    const moving = !!opts.moving && opts.onGround !== false;
    if (moving) this.bobT += dt * (opts.sprinting ? 11.5 : 7.2);
    const bobAmt = moving ? (opts.sprinting ? 1.5 : 1) * (1 - this.adsT * 0.85) : 0;

    // recuperação do recuo
    this.recoilOffset *= Math.exp(-dt * 11);
    this.recoilPitch *= Math.exp(-dt * 7.5);

    // posição do modelo: quadril -> ADS
    const model = this.models[this.current].group;
    const hip = opts.sprinting
      ? new THREE.Vector3(0.3, -0.3, -0.52)
      : new THREE.Vector3(0.26, -0.245, -0.5);
    const ads = new THREE.Vector3(0, -0.155, -0.38);
    const p = hip.lerp(ads, this.adsT);
    p.x += Math.sin(this.bobT * 0.5) * 0.006 * bobAmt;
    p.y += Math.abs(Math.sin(this.bobT)) * 0.009 * bobAmt - this.recoilOffset * 0.35;
    p.z += this.recoilOffset * 0.55;
    model.position.copy(p);
    model.rotation.x = -this.recoilOffset * 1.4 + (opts.sprinting ? 0.12 : 0) * (1 - this.adsT);
    model.rotation.y = (opts.sprinting ? -0.22 : 0) * (1 - this.adsT);
    model.rotation.z = Math.sin(this.bobT * 0.25) * 0.008 * bobAmt;

    // recarregando: deixa o modelo mais baixo
    if (this.isReloading) {
      model.position.y -= 0.09;
      model.rotation.x += 0.35;
    }

    // mira com luneta: some com o modelo
    const scoped = cfg.scope && this.adsT > 0.72;
    model.visible = !scoped;

    // flash
    this.flashT = Math.max(0, this.flashT - dt);
    this.flash.visible = this.flashT > 0 && !scoped;
    if (this.flash.visible) {
      this.flash.position.set(p.x, p.y + 0.012, this.models[this.current].muzzleZ + 0.02);
      this.flash.rotation.z = Math.random() * Math.PI;
      const s = 0.8 + Math.random() * 0.7;
      this.flash.scale.set(s, s, s);
    }

    // dispersão atual (para a mira dinâmica e para o tiro)
    let spread = THREE.MathUtils.lerp(cfg.spread, cfg.adsSpread, this.adsT);
    if (opts.sprinting) {
      spread = Math.max(spread, cfg.sprintSpread);
    } else if (opts.moving) {
      spread = Math.max(spread, THREE.MathUtils.lerp(cfg.moveSpread, cfg.adsSpread, this.adsT));
    }
    this.lastSpread = spread;

    return spread;
  }

  consumeRecoilPitch() {
    const v = this.recoilPitch;
    this.recoilPitch = 0;
    return v;
  }
}
