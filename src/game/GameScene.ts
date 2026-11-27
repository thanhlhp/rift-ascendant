import Phaser from 'phaser';
import {
  affinityMultiplier, applyElement, armorReduction, enemyDamageMultiplier, hasAura, newStatus, resolveHit,
  speedMultiplier, tickStatus, type EnemyStatus,
} from '../core/combat';
import { ELEMENTS, ENEMIES, MODIFIERS, REACTIONS, ROLES, className, gateById } from '../core/gameData';
import { computeHeroStats, killExp, runExpToNext } from '../core/progression';
import type {
  ElementId, EnemyDef, GateDef, HeroStats, ModifierDef, ReactionDef, RoleDef, RunResult, SaveData, SkillDef,
} from '../core/types';
import { rollUpgrades, type Upgrade } from '../core/upgrades';
import { MoveInput } from './Joystick';
import { ARENA, FONT, GAME_H, GAME_W, hex } from './layout';
import { makeButton } from './ui';

type State = 'play' | 'levelup' | 'paused' | 'end';

export interface RunStartData {
  save: SaveData;
  gateId: string;
  onEnd: (r: RunResult) => void;
}

interface Hero {
  x: number;
  y: number;
  r: number;
  hp: number;
  shield: number;
  stats: HeroStats;
  atkTimer: number;
  skillTimer: number;
  subSkillTimer: number;
  ult: number;
  iframe: number;
  fortress: number;
  speedBuff: number;
  standStacks: number;
  standTimer: number;
  facing: Phaser.Math.Vector2;
  attackCount: number;
  moving: boolean;
}

interface Enemy {
  id: number;
  def: EnemyDef;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  status: EnemyStatus;
  dead: boolean;
  isBoss: boolean;
  state: string;
  stateTime: number;
  t1: number;
  t2: number;
  t3: number;
  t4: number;
  dir: Phaser.Math.Vector2;
  phase: number;
  burnAcc: number;
  burnShowTimer: number;
  hitFlash: number;
  contactCd: number;
}

interface Minion {
  x: number;
  y: number;
  life: number;
  atkTimer: number;
  ranged: boolean;
  shadow: boolean;
  dmgRatio: number;
}

interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  damage: number;
  element: ElementId | null;
  color: number;
  life: number;
  pierce: number;
  hit: Set<number>;
  fromHero: boolean;
  explode: number;
  wave: boolean;
}

interface Telegraph {
  kind: 'circle' | 'line';
  x: number;
  y: number;
  r: number;
  x2: number;
  y2: number;
  width: number;
  t: number;
  total: number;
  color: number;
  danger: boolean;
  onEnd?: () => void;
}

interface Effect {
  kind: 'ring' | 'arc' | 'burst' | 'line';
  x: number;
  y: number;
  r: number;
  x2: number;
  y2: number;
  angle: number;
  half: number;
  t: number;
  total: number;
  color: number;
}

interface Zone {
  x: number;
  y: number;
  r: number;
  life: number;
  tick: number;
  damage: number;
  color: number;
}

interface Delayed {
  t: number;
  fn: () => void;
}

const OVERLAY_DEPTH = 60;
const REACTION_BY_ID: Record<string, ReactionDef> = Object.fromEntries(REACTIONS.map((r) => [r.id, r]));
const TXT = { fontFamily: FONT, padding: { top: 6, bottom: 2 } };

function fx(kind: Effect['kind'], x: number, y: number, r: number, total: number, color: number, extra: Partial<Effect> = {}): Effect {
  return { kind, x, y, r, x2: 0, y2: 0, angle: 0, half: 0, t: 0, total, color, ...extra };
}

export class GameScene extends Phaser.Scene {
  private save!: SaveData;
  private gate!: GateDef;
  private onEnd!: (r: RunResult) => void;
  private roleDef!: RoleDef;
  private subDef: RoleDef | null = null;
  private hero!: Hero;
  private enemies: Enemy[] = [];
  private minions: Minion[] = [];
  private projectiles: Projectile[] = [];
  private telegraphs: Telegraph[] = [];
  private effects: Effect[] = [];
  private zones: Zone[] = [];
  private delayed: Delayed[] = [];
  private modifiers: ModifierDef[] = [];
  private move!: MoveInput;
  private g!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private state: State = 'play';
  private roomIndex = 0;
  private totalRooms = 0;
  private roomCleared = false;
  private pendingSpawns = 0;
  private runLevel = 1;
  private exp = 0;
  private pendingLevelUps = 0;
  private owned: Record<string, number> = {};
  private hitStop = 0;
  private slowMo = 0;
  private nextId = 1;
  private overlay: Phaser.GameObjects.GameObject[] = [];
  private result!: RunResult;
  private bossRoomHit = false;
  private texts: Record<string, Phaser.GameObjects.Text> = {};

  constructor() {
    super('Game');
  }

  init(data: RunStartData): void {
    this.save = data.save;
    this.gate = gateById(data.gateId);
    this.onEnd = data.onEnd;
    const stats = computeHeroStats(this.save);
    this.roleDef = ROLES[stats.role];
    this.subDef = stats.subRole ? ROLES[stats.subRole] : null;
    this.hero = {
      x: GAME_W / 2, y: ARENA.y + ARENA.h - 80, r: 16, hp: stats.maxHp, shield: 0, stats,
      atkTimer: 0, skillTimer: this.roleDef.skill.cooldown * 0.4, subSkillTimer: (this.subDef?.skill.cooldown ?? 0) * 0.7,
      ult: 0, iframe: 0, fortress: 0, speedBuff: 0, standStacks: 0, standTimer: 0,
      facing: new Phaser.Math.Vector2(0, -1), attackCount: 0, moving: false,
    };
    this.enemies = [];
    this.minions = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.effects = [];
    this.zones = [];
    this.delayed = [];
    this.state = 'play';
    this.roomIndex = 0;
    this.totalRooms = this.gate.rooms + 1;
    this.roomCleared = false;
    this.pendingSpawns = 0;
    this.runLevel = 1;
    this.exp = 0;
    this.pendingLevelUps = 0;
    this.owned = {};
    this.hitStop = 0;
    this.slowMo = 0;
    this.overlay = [];
    this.texts = {};
    this.bossRoomHit = false;
    const pool = Phaser.Utils.Array.Shuffle(MODIFIERS.slice());
    this.modifiers = pool.slice(0, this.gate.modifiers);
    this.result = {
      gateId: this.gate.id, win: false, kills: 0, bossKills: 0, reactions: 0, ultimates: 0, timeSec: 0,
      bossNoHit: false, roomsCleared: 0, modifiers: this.modifiers.map((m) => m.id), expEarned: 0, goldEarned: 0,
    };
  }

  private hasMod(id: ModifierDef['id']): boolean {
    return this.modifiers.some((m) => m.id === id);
  }

  create(): void {
    this.drawArenaBackground();
    this.g = this.add.graphics().setDepth(10);
    this.hud = this.add.graphics().setDepth(40);
    this.move = new MoveInput(this);
    const mk = (k: string, x: number, y: number, size: number, ox = 0, oy = 0, color = '#e8f3ff') => {
      this.texts[k] = this.add.text(x, y, '', { ...TXT, fontSize: `${size}px`, color }).setOrigin(ox, oy).setDepth(41);
    };
    mk('room', 16, 6, 16);
    mk('mods', 16, 30, 13, 0, 0, '#ffb84d');
    mk('boss', GAME_W / 2, 66, 14, 0.5, 0.5);
    mk('hp', 26, 869, 14);
    mk('lv', 26, 902, 14);
    mk('cls', 22, 932, 12, 0, 0, '#8aa0bf');
    mk('hint', GAME_W / 2, ARENA.y + 70, 18, 0.5, 0.5, '#7fd0ff');
    this.texts.hint.setAlign('center');
    mk('sk1', 0, 0, 11, 0.5, 0, '#c7d6ea');
    mk('sk2', 0, 0, 11, 0.5, 0, '#c7d6ea');
    mk('ult', 0, 0, 11, 0.5, 0, '#ffd36a');
    const pause = makeButton(this, GAME_W - 34, 30, 'II', () => this.togglePause(), { w: 44, h: 40, fontSize: 18 });
    pause.container.setDepth(45);
    this.input.keyboard?.on('keydown-ESC', () => this.togglePause());
    this.startRoom(0);
  }

  // ================================================================ vòng lặp

  update(_t: number, deltaMs: number): void {
    let dt = Math.min(deltaMs / 1000, 0.05);
    if (this.state === 'play') {
      if (this.hitStop > 0) {
        this.hitStop -= dt;
      } else {
        if (this.slowMo > 0) {
          this.slowMo -= dt;
          dt *= 0.25;
        }
        this.step(dt);
      }
    }
    this.render();
    this.renderHud();
  }

  private step(dt: number): void {
    this.result.timeSec += dt;
    this.updateDelayed(dt);
    this.updateHero(dt);
    this.updateMinions(dt);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.separateEnemies();
    this.updateZones(dt);
    this.updateTelegraphs(dt);
    for (const f of this.effects) f.t += dt;
    this.effects = this.effects.filter((f) => f.t < f.total);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.checkRoom();
  }

  private later(t: number, fn: () => void): void {
    this.delayed.push({ t, fn });
  }

  private updateDelayed(dt: number): void {
    const due: Delayed[] = [];
    for (const d of this.delayed) {
      d.t -= dt;
      if (d.t <= 0) due.push(d);
    }
    this.delayed = this.delayed.filter((d) => d.t > 0);
    for (const d of due) d.fn();
  }

  // ================================================================ hero

  private updateHero(dt: number): void {
    const h = this.hero;
    const s = h.stats;
    const v = this.move.get();
    h.moving = v.lengthSq() > 0.01;
    const spd = s.moveSpeed * (h.speedBuff > 0 ? 1.2 : 1);
    if (h.moving) {
      h.x += v.x * spd * dt;
      h.y += v.y * spd * dt;
      h.facing.copy(v).normalize();
      h.standStacks = 0;
      h.standTimer = 0;
    } else if (s.hybridId === 'archer+guardian') {
      h.standTimer += dt;
      if (h.standTimer >= 1) {
        h.standTimer = 0;
        h.standStacks = Math.min(10, h.standStacks + 1);
      }
    }
    h.x = Phaser.Math.Clamp(h.x, ARENA.x + h.r, ARENA.x + ARENA.w - h.r);
    h.y = Phaser.Math.Clamp(h.y, ARENA.y + h.r, ARENA.y + ARENA.h - h.r);
    h.iframe = Math.max(0, h.iframe - dt);
    h.speedBuff = Math.max(0, h.speedBuff - dt);
    h.fortress = Math.max(0, h.fortress - dt);
    h.atkTimer -= dt;
    h.skillTimer -= dt;
    h.subSkillTimer -= dt;

    const target = this.nearestEnemy(h.x, h.y);
    if (!target) return;
    const dist = Phaser.Math.Distance.Between(h.x, h.y, target.x, target.y) - target.r;
    if (!h.moving) h.facing.set(target.x - h.x, target.y - h.y).normalize();
    const canAttack = this.roleDef.attackWhileMoving || !h.moving;
    if (canAttack && h.atkTimer <= 0 && dist <= s.range) {
      h.atkTimer = s.atkInterval;
      this.basicAttack(target);
    }
    if (h.skillTimer <= 0 && dist <= 320) {
      h.skillTimer = this.roleDef.skill.cooldown * s.skillCdMult;
      this.castSkill(this.roleDef.skill, target);
    }
    if (this.subDef && h.subSkillTimer <= 0 && dist <= 320) {
      h.subSkillTimer = this.subDef.skill.cooldown * s.skillCdMult * 1.2;
      this.castSkill(this.subDef.skill, target);
    }
    if (s.ultimate && h.ult >= 100) {
      h.ult = 0;
      this.castUltimate();
    }
  }

  /** Nạp tối thượng: đánh thường +4, tung skill +8, hạ quái +1 (khoảng 15–25 giây/lần). */
  private chargeUlt(amount: number): void {
    const s = this.hero.stats;
    if (s.ultimate) this.hero.ult = Math.min(100, this.hero.ult + amount * s.ultChargeMult);
  }

  /** Nguyên tố của đòn tiếp theo: luân phiên khi có nhiều nguyên tố. */
  private nextElement(): ElementId {
    const els = this.hero.stats.elements;
    this.hero.attackCount++;
    return els[this.hero.attackCount % els.length];
  }

  private basicAttack(target: Enemy): void {
    const h = this.hero;
    const s = h.stats;
    const el = this.nextElement();
    const atk = this.roleDef.attack;
    const color = hex(ELEMENTS[el].color);
    const angle = Math.atan2(target.y - h.y, target.x - h.x);
    this.chargeUlt(4);
    if (atk.type === 'melee') {
      const half = Phaser.Math.DegToRad(atk.arcHalfAngleDeg ?? 60);
      const range = s.range;
      this.effects.push(fx('arc', h.x, h.y, range, 0.15, color, { angle, half }));
      const single = s.role === 'assassin';
      const inArc = this.enemies.filter((e) => {
        if (e.dead) return false;
        const d = Phaser.Math.Distance.Between(h.x, h.y, e.x, e.y) - e.r;
        if (d > range) return false;
        const a = Math.atan2(e.y - h.y, e.x - h.x);
        return Math.abs(Phaser.Math.Angle.Wrap(a - angle)) <= half || d < 8;
      });
      for (const e of single ? inArc.slice(0, 1) : inArc) this.damageEnemy(e, s.atk, el, 'hero');
      if (s.hybridId === 'warrior+mage') {
        this.projectiles.push(this.heroProjectile(h.x, h.y, angle, 480, 14, s.atk * 0.8, el, 99, 0, true));
      }
    } else {
      const n = s.projectiles;
      const spread = Phaser.Math.DegToRad(10);
      const speed = atk.speed ?? 600;
      const explode = atk.type === 'orb' ? (atk.explodeRadius ?? 50) * s.areaMult : 0;
      for (let i = 0; i < n; i++) {
        const a = angle + (i - (n - 1) / 2) * spread;
        this.projectiles.push(this.heroProjectile(h.x, h.y, a, speed, atk.radius ?? 5, s.atk, el, s.pierce, explode, false));
      }
    }
    // Thăng Hoa – nguyên tố thứ 3: mỗi đòn thứ 3 gắn thêm aura
    const third = s.thirdElement;
    if (third && h.attackCount % 3 === 0 && !target.dead) applyElement(target.status, third, s.elementPower, s.atk);
  }

  private heroProjectile(
    x: number, y: number, a: number, speed: number, r: number, damage: number, el: ElementId, pierce: number, explode: number, wave: boolean,
  ): Projectile {
    return {
      x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, damage, element: el, color: hex(ELEMENTS[el].color),
      life: 1.4, pierce, hit: new Set(), fromHero: true, explode, wave,
    };
  }

  private castSkill(sk: SkillDef, target: Enemy): void {
    const h = this.hero;
    const s = h.stats;
    const el = this.nextElement();
    const color = hex(ELEMENTS[el].color);
    const radius = sk.radius * s.areaMult;
    const dmg = s.atk * sk.damageRatio;
    this.chargeUlt(8);
    switch (sk.id) {
      case 'arrowRain':
      case 'meteor': {
        const tx = target.x;
        const ty = target.y;
        this.telegraphs.push({
          kind: 'circle', x: tx, y: ty, r: radius, x2: 0, y2: 0, width: 0, t: 0, total: sk.delay, color, danger: false,
          onEnd: () => this.aoe(tx, ty, radius, dmg, el, color),
        });
        break;
      }
      case 'whirlwind':
        this.effects.push(fx('ring', h.x, h.y, radius, 0.35, color));
        this.aoe(h.x, h.y, radius, dmg, el, color, false);
        break;
      case 'shieldBash':
        h.shield = Math.max(h.shield, s.maxHp * (sk.shieldPct ?? 0.3) * s.shieldMult);
        this.effects.push(fx('ring', h.x, h.y, radius, 0.35, 0xfff3b0));
        for (const e of this.enemiesInRadius(h.x, h.y, radius)) {
          this.damageEnemy(e, dmg, el, 'hero');
          this.knockback(e, h.x, h.y, 50);
        }
        break;
      case 'shadowStrike': {
        const list = this.enemiesInRadius(h.x, h.y, sk.radius).sort(
          (a, b) => Phaser.Math.Distance.Between(h.x, h.y, a.x, a.y) - Phaser.Math.Distance.Between(h.x, h.y, b.x, b.y),
        );
        list.slice(0, sk.count ?? 3).forEach((e, i) => {
          this.later(i * 0.08, () => {
            if (e.dead) return;
            this.effects.push(fx('line', e.x - 30, e.y - 30, 0, 0.2, color, { x2: e.x + 30, y2: e.y + 30 }));
            this.damageEnemy(e, dmg, el, 'hero');
          });
        });
        break;
      }
      case 'summon': {
        for (let i = 0; i < (sk.count ?? 2); i++) {
          if (this.minions.filter((m) => !m.shadow).length >= s.maxMinions) break;
          this.spawnMinion(h.x + Phaser.Math.Between(-30, 30), h.y + Phaser.Math.Between(-30, 30), sk.life ?? 12, sk.damageRatio, false);
        }
        break;
      }
    }
    this.floatText(h.x, h.y - 34, sk.name, '#7fd0ff', 15);
  }

  private castUltimate(): void {
    const h = this.hero;
    const s = h.stats;
    const u = this.roleDef.ultimate;
    const power = s.hybridUltimate ? 1.5 : 1;
    const els = s.hybridUltimate ? s.elements : [s.elements[0]];
    const elAt = (i: number) => els[i % els.length];
    const dmg = s.atk * u.damageRatio * power;
    this.result.ultimates++;
    this.cameras.main.flash(200, 120, 200, 255);
    this.floatText(h.x, h.y - 50, u.name.toUpperCase(), '#ffd36a', 24);
    switch (u.id) {
      case 'arrowStorm': {
        const n = u.count ?? 24;
        for (let i = 0; i < n; i++) {
          this.projectiles.push(this.heroProjectile(h.x, h.y, (i / n) * Math.PI * 2, 560, 7, dmg, elAt(i), 3, 0, false));
        }
        break;
      }
      case 'quake': {
        const r = (u.radius ?? 220) * s.areaMult;
        this.cameras.main.shake(300, 0.015);
        this.effects.push(fx('ring', h.x, h.y, r, 0.5, hex(ELEMENTS[elAt(0)].color)));
        let i = 0;
        for (const e of this.enemiesInRadius(h.x, h.y, r)) {
          this.damageEnemy(e, dmg, elAt(i++), 'hero');
          this.knockback(e, h.x, h.y, 60);
        }
        break;
      }
      case 'fortress': {
        const dur = u.duration ?? 3;
        const pulses = u.pulses ?? 6;
        h.fortress = dur;
        for (let i = 0; i < pulses; i++) {
          this.later((i * dur) / pulses, () => {
            const r = (u.radius ?? 160) * s.areaMult;
            this.effects.push(fx('ring', h.x, h.y, r, 0.3, 0xfff3b0));
            for (const e of this.enemiesInRadius(h.x, h.y, r)) this.damageEnemy(e, dmg, elAt(i), 'hero');
          });
        }
        break;
      }
      case 'deathDance': {
        const n = u.count ?? 10;
        h.iframe = Math.max(h.iframe, n * 0.08 + 0.3);
        for (let i = 0; i < n; i++) {
          this.later(i * 0.08, () => {
            const alive = this.enemies.filter((e) => !e.dead);
            if (alive.length === 0) return;
            const e = alive[Math.floor(Math.random() * alive.length)];
            this.effects.push(fx('line', e.x + 30, e.y - 30, 0, 0.2, hex(ELEMENTS[elAt(i)].color), { x2: e.x - 30, y2: e.y + 30 }));
            this.damageEnemy(e, dmg, elAt(i), 'hero');
          });
        }
        break;
      }
      case 'meteorShower': {
        const n = u.count ?? 7;
        const r = (u.radius ?? 100) * s.areaMult;
        for (let i = 0; i < n; i++) {
          this.later(i * 0.18, () => {
            const alive = this.enemies.filter((e) => !e.dead);
            const e = alive.length ? alive[Math.floor(Math.random() * alive.length)] : null;
            const tx = e ? e.x : h.x + Phaser.Math.Between(-150, 150);
            const ty = e ? e.y : h.y - Phaser.Math.Between(50, 250);
            const el = elAt(i);
            const color = hex(ELEMENTS[el].color);
            this.telegraphs.push({
              kind: 'circle', x: tx, y: ty, r, x2: 0, y2: 0, width: 0, t: 0, total: 0.5, color, danger: false,
              onEnd: () => this.aoe(tx, ty, r, dmg, el, color),
            });
          });
        }
        break;
      }
      case 'army': {
        const n = u.count ?? 6;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          this.spawnMinion(h.x + Math.cos(a) * 40, h.y + Math.sin(a) * 40, u.life ?? 10, u.damageRatio * power, false);
        }
        break;
      }
    }
  }

  private aoe(x: number, y: number, r: number, dmg: number, el: ElementId, color: number, burst = true): void {
    if (burst) this.effects.push(fx('burst', x, y, r, 0.3, color));
    for (const e of this.enemiesInRadius(x, y, r)) this.damageEnemy(e, dmg, el, 'hero');
  }

  private damageHero(amount: number, source?: Enemy): void {
    const h = this.hero;
    const s = h.stats;
    if (h.iframe > 0 || h.fortress > 0 || this.state !== 'play') return;
    if (Math.random() < s.dodge) {
      this.floatText(h.x, h.y - 24, 'Né!', '#7fd0ff', 15);
      h.iframe = 0.25;
      return;
    }
    if (this.roomIndex === this.totalRooms - 1) this.bossRoomHit = true;
    const dr = Math.min(0.85, s.damageReduction + armorReduction(s.armor) + 0.03 * h.standStacks);
    let dmg = amount * (1 - dr) * (source ? enemyDamageMultiplier(source.status) : 1);
    if (h.shield > 0) {
      const absorbed = Math.min(h.shield, dmg);
      h.shield -= absorbed;
      dmg -= absorbed;
      if (h.shield <= 0 && s.hybridId === 'guardian+warrior') {
        const r = 140 * s.areaMult;
        this.effects.push(fx('burst', h.x, h.y, r, 0.35, 0xfff3b0));
        for (const e of this.enemiesInRadius(h.x, h.y, r)) this.damageEnemy(e, s.atk * 3, s.elements[0], 'hero');
      }
    }
    if (source && s.thorns > 0 && !source.dead) this.rawDamage(source, amount * s.thorns, '#c7d6ea');
    h.iframe = 0.6;
    if (dmg <= 0) return;
    h.hp -= dmg;
    this.cameras.main.shake(120, 0.006);
    this.floatText(h.x, h.y - 20, `-${Math.round(dmg)}`, '#ff5a5a', 18);
    if (h.hp <= 0) {
      h.hp = 0;
      this.endRun(false);
    }
  }

  private healHero(amount: number): void {
    this.hero.hp = Math.min(this.hero.stats.maxHp, this.hero.hp + amount);
  }

  // ================================================================ lính triệu hồi

  private spawnMinion(x: number, y: number, life: number, ratio: number, shadow: boolean): void {
    const ranged = this.hero.stats.hybridId === 'mage+summoner' && !shadow;
    if (this.minions.length >= 14) this.minions.shift(); // giới hạn tổng số lính để giữ hiệu năng
    this.minions.push({ x, y, life, atkTimer: 0.3, ranged, shadow, dmgRatio: ratio });
    this.effects.push(fx('burst', x, y, 22, 0.25, 0xb06aff));
  }

  private updateMinions(dt: number): void {
    const s = this.hero.stats;
    for (const m of this.minions) {
      m.life -= dt;
      m.atkTimer -= dt;
      const target = this.nearestEnemy(m.x, m.y);
      if (!target) {
        const dx = this.hero.x - m.x;
        const dy = this.hero.y - m.y;
        const d = Math.hypot(dx, dy);
        if (d > 50) {
          m.x += (dx / d) * 200 * dt;
          m.y += (dy / d) * 200 * dt;
        }
        continue;
      }
      const dx = target.x - m.x;
      const dy = target.y - m.y;
      const d = Math.hypot(dx, dy) || 1;
      const want = m.ranged ? 160 : target.r + 12;
      if (d > want) {
        m.x += (dx / d) * 230 * dt;
        m.y += (dy / d) * 230 * dt;
      }
      const dmg = s.atk * m.dmgRatio * (1 + s.minionDmg);
      if (m.atkTimer <= 0) {
        if (m.ranged && d < 300) {
          m.atkTimer = 1.1;
          this.projectiles.push(this.heroProjectile(m.x, m.y, Math.atan2(dy, dx), 380, 7, dmg, this.nextElement(), 0, 40, false));
        } else if (!m.ranged && d <= target.r + 16) {
          m.atkTimer = 0.8;
          this.damageEnemy(target, dmg, this.nextElement(), 'minion');
        }
      }
    }
    this.minions = this.minions.filter((m) => m.life > 0);
  }

  // ================================================================ quái

  private spawnEnemy(key: string, x: number, y: number): Enemy {
    const def = ENEMIES[key];
    const hp = Math.round(def.maxHp * this.gate.hpMult * (this.hasMod('tough') ? 1.35 : 1));
    const e: Enemy = {
      id: this.nextId++, def, x, y, r: def.radius, hp, maxHp: hp, atk: def.atk * this.gate.atkMult,
      speed: def.speed * (this.hasMod('fast') ? 1.3 : 1), status: newStatus(), dead: false, isBoss: def.behavior === 'boss',
      state: 'move', stateTime: 0, t1: (def.fireInterval ?? def.slamInterval ?? 1) * Phaser.Math.FloatBetween(0.4, 1),
      t2: def.ringInterval ?? 0, t3: def.summonInterval ?? 0, t4: def.dashInterval ?? 0,
      dir: new Phaser.Math.Vector2(), phase: 1, burnAcc: 0, burnShowTimer: 0, hitFlash: 0, contactCd: 0,
    };
    this.enemies.push(e);
    return e;
  }

  private updateEnemies(dt: number): void {
    const h = this.hero;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const burn = tickStatus(e.status, dt);
      if (burn > 0) {
        e.burnAcc += burn;
        e.burnShowTimer -= dt;
        if (e.burnShowTimer <= 0 && e.burnAcc >= 1) {
          const dmg = e.burnAcc * h.stats.dmgMult * (1 + h.stats.elementDmg) * affinityMultiplier(this.gate.element, 'fire');
          e.burnAcc = 0;
          e.burnShowTimer = 0.5;
          this.rawDamage(e, dmg, '#ff9a5a');
          if (e.dead) continue;
        }
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.contactCd = Math.max(0, e.contactCd - dt);
      const sm = speedMultiplier(e.status);
      if (sm === 0) continue;
      const edt = dt * sm;
      const dx = h.x - e.x;
      const dy = h.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const toHero = new Phaser.Math.Vector2(dx / dist, dy / dist);
      switch (e.def.behavior) {
        case 'chase':
          this.moveEnemy(e, toHero, e.speed * edt);
          break;
        case 'ranged':
          this.updateRanged(e, toHero, dist, edt);
          break;
        case 'charger':
          this.updateCharger(e, toHero, dist, edt);
          break;
        case 'exploder':
          this.updateExploder(e, toHero, dist, edt);
          break;
        case 'boss':
          this.updateBoss(e, toHero, edt);
          break;
      }
      if (!e.dead && dist < e.r + h.r && e.contactCd <= 0) {
        e.contactCd = 0.7;
        this.damageHero(e.state === 'charge' ? e.atk * 1.5 : e.atk, e);
      }
    }
  }

  private moveEnemy(e: Enemy, dir: Phaser.Math.Vector2, dist: number): void {
    e.x = Phaser.Math.Clamp(e.x + dir.x * dist, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
    e.y = Phaser.Math.Clamp(e.y + dir.y * dist, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
  }

  private enemyShoot(e: Enemy, angle: number, speed: number, damage: number, r = 7, color = 0xff4d4d): void {
    const sp = speed * (this.hasMod('bullets') ? 1.4 : 1);
    this.projectiles.push({
      x: e.x, y: e.y, vx: Math.cos(angle) * sp, vy: Math.sin(angle) * sp, r, damage, element: null, color,
      life: 5, pierce: 0, hit: new Set(), fromHero: false, explode: 0, wave: false,
    });
  }

  private updateRanged(e: Enemy, toHero: Phaser.Math.Vector2, dist: number, dt: number): void {
    const d = e.def;
    const keep = d.keepDistance ?? 240;
    if (dist < keep - 30) this.moveEnemy(e, toHero.clone().negate(), e.speed * dt);
    else if (dist > keep + 40) this.moveEnemy(e, toHero, e.speed * dt);
    else this.moveEnemy(e, new Phaser.Math.Vector2(-toHero.y, toHero.x), e.speed * 0.4 * dt);
    e.t1 -= dt;
    if (e.t1 <= 0) {
      e.t1 = d.fireInterval ?? 2;
      const n = d.shots ?? 1;
      const spread = Phaser.Math.DegToRad(d.spreadDeg ?? 12);
      const base = Math.atan2(toHero.y, toHero.x);
      for (let i = 0; i < n; i++) this.enemyShoot(e, base + (i - (n - 1) / 2) * spread, d.projectileSpeed ?? 220, e.atk);
    }
  }

  private updateCharger(e: Enemy, toHero: Phaser.Math.Vector2, dist: number, dt: number): void {
    const d = e.def;
    e.stateTime -= dt;
    e.t1 -= dt;
    if (e.state === 'move') {
      this.moveEnemy(e, toHero, e.speed * dt);
      if (dist < (d.chargeRange ?? 280) && e.t1 <= 0) this.startDash(e, toHero, d.chargeWindup ?? 0.8, d.chargeSpeed ?? 540, d.chargeDuration ?? 0.45);
    } else this.updateDash(e, dt, d.chargeSpeed ?? 540, d.chargeCooldown ?? 2.5);
  }

  private startDash(e: Enemy, dir: Phaser.Math.Vector2, windup: number, speed: number, duration: number): void {
    e.state = 'windup';
    e.stateTime = windup;
    e.dir.copy(dir);
    const len = speed * duration;
    this.telegraphs.push({
      kind: 'line', x: e.x, y: e.y, r: 0, x2: e.x + e.dir.x * len, y2: e.y + e.dir.y * len,
      width: e.r * 2, t: 0, total: windup, color: 0xff3030, danger: true,
    });
  }

  /** windup -> charge -> rest -> move. stateTime đã được trừ bởi caller. */
  private updateDash(e: Enemy, dt: number, speed: number, cooldown: number): void {
    if (e.state === 'windup' && e.stateTime <= 0) {
      e.state = 'charge';
      e.stateTime = e.isBoss ? 0.45 : e.def.chargeDuration ?? 0.45;
    } else if (e.state === 'charge') {
      this.moveEnemy(e, e.dir, speed * dt);
      if (e.stateTime <= 0) {
        e.state = 'rest';
        e.stateTime = 0.6;
      }
    } else if (e.state === 'rest' && e.stateTime <= 0) {
      e.state = 'move';
      e.t1 = Math.max(e.t1, cooldown);
    }
  }

  private updateExploder(e: Enemy, toHero: Phaser.Math.Vector2, dist: number, dt: number): void {
    const d = e.def;
    if (e.state !== 'move') return;
    this.moveEnemy(e, toHero, e.speed * dt);
    if (dist < (d.explodeRange ?? 55) + e.r) {
      e.state = 'windup';
      const r = d.explodeRadius ?? 80;
      this.telegraphs.push({
        kind: 'circle', x: e.x, y: e.y, r, x2: 0, y2: 0, width: 0, t: 0, total: d.explodeWindup ?? 0.6, color: 0xff3030, danger: true,
        onEnd: () => {
          if (e.dead) return;
          this.effects.push(fx('burst', e.x, e.y, r, 0.3, hex(d.color)));
          if (Phaser.Math.Distance.Between(e.x, e.y, this.hero.x, this.hero.y) <= r + this.hero.r) this.damageHero(e.atk, e);
          this.killEnemy(e);
        },
      });
    }
  }

  private updateBoss(e: Enemy, toHero: Phaser.Math.Vector2, dt: number): void {
    const d = e.def;
    const h = this.hero;
    if (e.phase === 1 && e.hp < e.maxHp * 0.5) {
      e.phase = 2;
      this.cameras.main.shake(300, 0.01);
      this.floatText(e.x, e.y - 60, `${d.name} nổi giận!`, '#ff6a3d', 22);
    }
    const rage = e.phase === 2 ? 0.8 : 1;
    e.stateTime -= dt;
    if (e.state === 'cast') {
      if (e.stateTime <= 0) e.state = 'move';
      return;
    }
    if (e.state !== 'move') {
      this.updateDash(e, dt, d.dashSpeed ?? 600, 0);
      return;
    }
    this.moveEnemy(e, toHero, e.speed * (e.phase === 2 ? 1.25 : 1) * dt);
    e.t1 -= dt;
    if (e.t1 <= 0) {
      e.t1 = (d.slamInterval ?? 3.6) * rage;
      e.state = 'cast';
      e.stateTime = d.slamWindup ?? 1;
      const tx = h.x;
      const ty = h.y;
      const r = d.slamRadius ?? 110;
      const dmg = (d.slamDamage ?? 25) * this.gate.atkMult;
      this.telegraphs.push({
        kind: 'circle', x: tx, y: ty, r, x2: 0, y2: 0, width: 0, t: 0, total: d.slamWindup ?? 1, color: 0xff3030, danger: true,
        onEnd: () => {
          if (e.dead) return;
          this.cameras.main.shake(180, 0.012);
          this.effects.push(fx('burst', tx, ty, r, 0.3, hex(d.color)));
          if (Phaser.Math.Distance.Between(tx, ty, h.x, h.y) <= r + h.r) this.damageHero(dmg, e);
        },
      });
      return;
    }
    if (d.dashInterval) {
      e.t4 -= dt;
      if (e.t4 <= 0) {
        e.t4 = d.dashInterval * rage;
        this.startDash(e, toHero, 0.8, d.dashSpeed ?? 600, 0.45);
        return;
      }
    }
    if (e.phase === 2) {
      e.t2 -= dt;
      if (e.t2 <= 0) {
        e.t2 = d.ringInterval ?? 4.5;
        const n = d.ringBullets ?? 12;
        const off = Math.random() * Math.PI;
        for (let i = 0; i < n; i++) {
          this.enemyShoot(e, off + (i / n) * Math.PI * 2, d.ringSpeed ?? 190, (d.ringDamage ?? 10) * this.gate.atkMult, 8, hex(d.color));
        }
      }
      e.t3 -= dt;
      if (e.t3 <= 0) {
        e.t3 = d.summonInterval ?? 7;
        for (let i = 0; i < (d.summonCount ?? 2); i++) {
          this.spawnWithTelegraph(d.summonKey ?? 'slime', e.x + Phaser.Math.Between(-90, 90), e.y + Phaser.Math.Between(40, 100));
        }
      }
    }
  }

  private separateEnemies(): void {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          const wa = a.isBoss ? 0 : b.isBoss ? 2 : 1;
          const wb = b.isBoss ? 0 : a.isBoss ? 2 : 1;
          a.x -= nx * push * wa;
          a.y -= ny * push * wa;
          b.x += nx * push * wb;
          b.y += ny * push * wb;
        }
      }
    }
  }

  private knockback(e: Enemy, fromX: number, fromY: number, dist: number): void {
    if (e.isBoss || e.dead) return;
    const a = Math.atan2(e.y - fromY, e.x - fromX);
    this.moveEnemy(e, new Phaser.Math.Vector2(Math.cos(a), Math.sin(a)), dist);
  }

  private enemiesInRadius(x: number, y: number, r: number): Enemy[] {
    return this.enemies.filter((e) => !e.dead && Phaser.Math.Distance.Between(x, y, e.x, e.y) <= r + e.r);
  }

  /** Sát thương không mang nguyên tố (thiêu đốt, phản đòn, phản ứng lan). */
  private rawDamage(e: Enemy, amount: number, color: string): void {
    if (e.dead) return;
    const dmg = Math.max(1, Math.round(amount));
    e.hp -= dmg;
    this.floatText(e.x + Phaser.Math.Between(-6, 6), e.y - e.r, `${dmg}`, color, 13);
    if (e.hp <= 0) this.killEnemy(e);
  }

  private damageEnemy(e: Enemy, base: number, el: ElementId, source: 'hero' | 'minion' | 'chain'): void {
    if (e.dead) return;
    const h = this.hero;
    const s = h.stats;
    let mult = s.dmgMult * (1 + 0.06 * h.standStacks) * (1 + s.elementDmg + (s.elemTagDmg[el] ?? 0)) * affinityMultiplier(this.gate.element, el);
    if (s.executeBonus > 0 && e.hp < e.maxHp * 0.3) mult *= 1 + s.executeBonus;
    const res = resolveHit(
      e.status,
      {
        baseDamage: base, element: el, critChance: s.critChance, critMult: s.critMult, elementPower: s.elementPower,
        sourceAtk: s.atk, multiplier: mult, allowReaction: !s.pureElement, reactionBonus: s.reactionDmg,
      },
      Math.random,
    );
    e.hp -= res.damage;
    e.hitFlash = 0.08;
    const eld = ELEMENTS[el];
    let heal = res.damage * (s.lifesteal + (el === 'dark' ? eld.lifesteal ?? 0 : 0));
    if (el === 'light') heal += s.maxHp * (eld.healPerHitPct ?? 0);
    if (heal > 0) this.healHero(heal);
    this.knockback(e, h.x, h.y, el === 'wind' ? eld.knockback ?? 30 : 5);

    const color = res.reaction ? res.reaction.color : res.crit ? '#ffe14d' : eld.color;
    const big = res.crit || !!res.reaction;
    this.floatText(e.x + Phaser.Math.Between(-8, 8), e.y - e.r, `${res.damage}${res.crit ? '!' : ''}`, color, big ? 21 : 14);
    if (res.froze) this.floatText(e.x, e.y - e.r - 22, 'Đóng băng', eld.color, 13);
    if (res.reaction) this.onReaction(e, res.reaction);
    if (big) {
      this.hitStop = Math.max(this.hitStop, 0.05);
      this.cameras.main.shake(60, 0.003);
    }
    if (el === 'lightning' && source !== 'chain') {
      const other = this.enemies
        .filter((o) => o !== e && !o.dead && Phaser.Math.Distance.Between(e.x, e.y, o.x, o.y) <= (eld.chainRange ?? 140))
        .sort((a, b) => Phaser.Math.Distance.Between(e.x, e.y, a.x, a.y) - Phaser.Math.Distance.Between(e.x, e.y, b.x, b.y))[0];
      if (other) {
        this.effects.push(fx('line', e.x, e.y, 0, 0.15, hex(eld.color), { x2: other.x, y2: other.y }));
        this.later(0.05, () => this.damageEnemy(other, base * (eld.chainRatio ?? 0.5), 'lightning', 'chain'));
      }
    }
    if (res.crit && source === 'hero' && s.hybridId === 'archer+assassin') {
      h.speedBuff = 1;
      const other = this.enemies.find((o) => o !== e && !o.dead && Phaser.Math.Distance.Between(e.x, e.y, o.x, o.y) < 200);
      if (other) this.later(0.05, () => this.damageEnemy(other, base * 0.6, el, 'chain'));
    }
    if (e.hp <= 0) this.killEnemy(e);
  }

  private onReaction(e: Enemy, r: ReactionDef): void {
    const s = this.hero.stats;
    this.result.reactions++;
    this.floatText(e.x, e.y - e.r - 26, r.name, r.color, 17);
    const color = hex(r.color);
    const radius = (r.aoeRadius ?? 0) * s.areaMult;
    this.effects.push(fx('burst', e.x, e.y, Math.max(e.r + 25, radius * 0.6), 0.25, color));
    if (r.effect === 'aoe') {
      for (const o of this.enemiesInRadius(e.x, e.y, radius)) {
        if (o === e) continue;
        let dmg = s.atk * (r.aoeRatio ?? 1) * s.dmgMult * (1 + s.reactionDmg);
        if (r.id === 'shatter' && o.status.frozenTime > 0) dmg *= 2;
        this.rawDamage(o, dmg, r.color);
        if (r.knockback) this.knockback(o, e.x, e.y, r.knockback);
      }
      this.effects.push(fx('burst', e.x, e.y, radius, 0.3, color));
    } else if (r.effect === 'spreadBurn') {
      for (const o of this.enemiesInRadius(e.x, e.y, radius)) applyElement(o.status, 'fire', s.elementPower * 1.5, s.atk);
    } else if (r.effect === 'tornado') {
      this.zones.push({ x: e.x, y: e.y, r: radius, life: r.duration ?? 2.5, tick: 0, damage: s.atk * (r.aoeRatio ?? 0.4) * (1 + s.reactionDmg), color });
    }
  }

  private updateZones(dt: number): void {
    for (const z of this.zones) {
      z.life -= dt;
      z.tick -= dt;
      const target = this.nearestEnemy(z.x, z.y);
      if (target) {
        const d = Phaser.Math.Distance.Between(z.x, z.y, target.x, target.y) || 1;
        z.x += ((target.x - z.x) / d) * 90 * dt;
        z.y += ((target.y - z.y) / d) * 90 * dt;
      }
      if (z.tick <= 0) {
        z.tick = 0.3;
        for (const e of this.enemiesInRadius(z.x, z.y, z.r)) this.rawDamage(e, z.damage, '#d8ff6a');
      }
    }
    this.zones = this.zones.filter((z) => z.life > 0);
  }

  private killEnemy(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    this.result.kills++;
    this.chargeUlt(1);
    this.result.expEarned += killExp(e.def, this.gate);
    this.result.goldEarned += Math.round(e.def.exp * this.gate.goldMult * 2);
    this.effects.push(fx('burst', e.x, e.y, e.r * 1.8, 0.3, hex(e.def.color)));
    if (e.isBoss) {
      this.result.bossKills++;
      this.result.bossNoHit = !this.bossRoomHit;
      this.slowMo = 1.0;
      this.cameras.main.shake(400, 0.015);
      this.enemies.forEach((o) => {
        if (o !== e) o.dead = true;
      });
      this.telegraphs = this.telegraphs.filter((t) => !t.danger);
      this.projectiles = this.projectiles.filter((p) => p.fromHero);
    } else {
      if (this.hero.stats.hybridId === 'assassin+summoner' && this.minions.filter((m) => m.shadow).length < 8) {
        this.spawnMinion(e.x, e.y, 10, 0.6, true);
      }
      if (this.hasMod('explode')) {
        const x = e.x;
        const y = e.y;
        const dmg = e.atk * 0.8;
        this.telegraphs.push({
          kind: 'circle', x, y, r: 55, x2: 0, y2: 0, width: 0, t: 0, total: 0.6, color: 0xff3030, danger: true,
          onEnd: () => {
            if (Phaser.Math.Distance.Between(x, y, this.hero.x, this.hero.y) <= 55 + this.hero.r) this.damageHero(dmg);
          },
        });
      }
    }
    this.gainRunExp(e.def.exp);
  }

  // ================================================================ đạn, telegraph

  private updateProjectiles(dt: number): void {
    const h = this.hero;
    for (const p of this.projectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.x < ARENA.x || p.x > ARENA.x + ARENA.w || p.y < ARENA.y || p.y > ARENA.y + ARENA.h) p.life = 0;
      if (p.life <= 0) continue;
      if (p.fromHero) {
        for (const e of this.enemies) {
          if (e.dead || p.hit.has(e.id)) continue;
          if (Phaser.Math.Distance.Between(p.x, p.y, e.x, e.y) <= p.r + e.r) {
            p.hit.add(e.id);
            const el = p.element ?? h.stats.elements[0];
            if (p.explode > 0) {
              this.aoe(p.x, p.y, p.explode, p.damage, el, p.color);
              p.life = 0;
              break;
            }
            this.damageEnemy(e, p.damage, el, 'hero');
            if (p.pierce-- <= 0) {
              p.life = 0;
              break;
            }
          }
        }
      } else if (Phaser.Math.Distance.Between(p.x, p.y, h.x, h.y) <= p.r + h.r) {
        p.life = 0;
        this.damageHero(p.damage);
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
  }

  private updateTelegraphs(dt: number): void {
    const done: Telegraph[] = [];
    for (const t of this.telegraphs) {
      t.t += dt;
      if (t.t >= t.total) done.push(t);
    }
    this.telegraphs = this.telegraphs.filter((t) => t.t < t.total);
    for (const t of done) t.onEnd?.();
  }

  // ================================================================ phòng & cổng

  private isBossRoom(): boolean {
    return this.roomIndex === this.totalRooms - 1;
  }

  private startRoom(index: number): void {
    this.roomIndex = index;
    this.roomCleared = false;
    this.projectiles = [];
    this.telegraphs = [];
    this.zones = [];
    this.hero.x = GAME_W / 2;
    this.hero.y = ARENA.y + ARENA.h - 80;
    for (const m of this.minions) {
      m.x = this.hero.x + Phaser.Math.Between(-40, 40);
      m.y = this.hero.y + Phaser.Math.Between(-20, 20);
    }
    const isBoss = this.isBossRoom();
    this.texts.hint.setText(isBoss ? `PHÒNG BOSS\n${ENEMIES[this.gate.boss].name}` : `Phòng ${index + 1}`);
    this.later(1.4, () => {
      if (!this.roomCleared) this.texts.hint.setText('');
    });
    if (isBoss) {
      this.bossRoomHit = false;
      this.spawnWithTelegraph(this.gate.boss, GAME_W / 2, ARENA.y + 200);
      return;
    }
    const count = Math.round((this.gate.baseCount + index) * (this.hasMod('horde') ? 1.3 : 1));
    const keys = Object.keys(this.gate.pool);
    const weights = keys.map((k) => this.gate.pool[k]);
    const total = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < count; i++) {
      let roll = Math.random() * total;
      let key = keys[0];
      for (let k = 0; k < keys.length; k++) {
        roll -= weights[k];
        if (roll <= 0) {
          key = keys[k];
          break;
        }
      }
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 20; tries++) {
        x = Phaser.Math.Between(ARENA.x + 40, ARENA.x + ARENA.w - 40);
        y = Phaser.Math.Between(ARENA.y + 60, ARENA.y + ARENA.h * 0.6);
        if (Phaser.Math.Distance.Between(x, y, this.hero.x, this.hero.y) > 260) break;
      }
      this.spawnWithTelegraph(key, x, y, i * 0.05);
    }
  }

  private spawnWithTelegraph(key: string, x: number, y: number, delay = 0): void {
    const r = ENEMIES[key].radius;
    this.pendingSpawns++;
    this.later(delay, () => {
      this.telegraphs.push({
        kind: 'circle', x, y, r: r + 6, x2: 0, y2: 0, width: 0, t: 0, total: 0.7, color: 0xb06aff, danger: false,
        onEnd: () => {
          this.pendingSpawns--;
          const bossDown = this.isBossRoom() && this.result.bossKills > 0;
          if (this.state !== 'end' && !bossDown) this.spawnEnemy(key, x, y);
        },
      });
    });
  }

  private checkRoom(): void {
    if (this.state !== 'play') return;
    if (!this.roomCleared && this.enemies.length === 0 && this.pendingSpawns === 0) {
      this.roomCleared = true;
      this.result.roomsCleared++;
      if (this.isBossRoom()) this.later(1.2, () => this.endRun(true));
      else this.texts.hint.setText('Phòng đã dọn sạch!\nĐi tới cửa phía trên ↑');
    }
    if (this.roomCleared && !this.isBossRoom()) {
      if (Phaser.Geom.Rectangle.Contains(this.doorRect(), this.hero.x, this.hero.y - this.hero.r)) {
        this.texts.hint.setText('');
        this.startRoom(this.roomIndex + 1);
      }
    }
  }

  private doorRect(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(GAME_W / 2 - 50, ARENA.y - 4, 100, 30);
  }

  // ================================================================ lên cấp trong run

  private gainRunExp(amount: number): void {
    this.exp += amount;
    while (this.exp >= runExpToNext(this.runLevel + this.pendingLevelUps)) {
      this.exp -= runExpToNext(this.runLevel + this.pendingLevelUps);
      this.pendingLevelUps++;
    }
    if (this.pendingLevelUps > 0 && this.state === 'play') this.later(0.25, () => this.showLevelUp());
  }

  private showLevelUp(): void {
    if (this.state !== 'play' || this.pendingLevelUps <= 0) return;
    if (this.isBossRoom() && this.result.bossKills > 0) return;
    this.state = 'levelup';
    this.move.enabled = false;
    this.move.release();
    this.runLevel++;
    this.pendingLevelUps--;
    const options = rollUpgrades(this.hero.stats, this.owned, Math.random);
    const cx = GAME_W / 2;
    const dim = this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x02040a, 0.75).setDepth(OVERLAY_DEPTH).setInteractive();
    const title = this.add
      .text(cx, 230, `[ CODEX ]\nCấp trong cổng: ${this.runLevel}`, { ...TXT, fontSize: '28px', color: '#7fd0ff', align: 'center' })
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 1);
    const sub = this.add
      .text(cx, 300, 'Chọn 1 nâng cấp (chỉ có tác dụng trong lần vào cổng này)', { ...TXT, fontSize: '15px', color: '#8aa0bf' })
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 1);
    this.overlay = [dim, title, sub];
    options.forEach((u, i) => {
      const y = 400 + i * 140;
      const card = this.add.rectangle(cx, y, 440, 120, 0x0e1a33, 0.97).setStrokeStyle(2, u.roles ? 0xffd36a : 0x3fa9ff).setDepth(OVERLAY_DEPTH + 1);
      const name = this.add.text(cx, y - 28, u.name, { ...TXT, fontSize: '22px', color: '#e8f3ff', fontStyle: 'bold' }).setOrigin(0.5).setDepth(OVERLAY_DEPTH + 2);
      const desc = this.add
        .text(cx, y + 16, u.desc, { ...TXT, fontSize: '15px', color: '#b9c9df', align: 'center', wordWrap: { width: 400 } })
        .setOrigin(0.5)
        .setDepth(OVERLAY_DEPTH + 2);
      card.setInteractive({ useHandCursor: true });
      card.setData('upgrade', u.id);
      card.on('pointerover', () => card.setFillStyle(0x1a2d55, 1));
      card.on('pointerout', () => card.setFillStyle(0x0e1a33, 0.97));
      card.on('pointerup', () => this.pickUpgrade(u));
      this.overlay.push(card, name, desc);
    });
  }

  private pickUpgrade(u: Upgrade): void {
    if (this.state !== 'levelup') return;
    const s = this.hero.stats;
    u.apply(s);
    this.owned[u.id] = (this.owned[u.id] ?? 0) + 1;
    if (u.heal) this.healHero(u.heal(s));
    this.hero.hp = Math.min(this.hero.hp, s.maxHp);
    this.clearOverlay();
    this.state = 'play';
    this.move.enabled = true;
    this.hero.iframe = 0.8;
    if (this.pendingLevelUps > 0) this.later(0.15, () => this.showLevelUp());
  }

  private clearOverlay(): void {
    this.overlay.forEach((o) => o.destroy());
    this.overlay = [];
  }

  private togglePause(): void {
    if (this.state === 'play') {
      this.state = 'paused';
      this.move.enabled = false;
      this.move.release();
      const cx = GAME_W / 2;
      const dim = this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x02040a, 0.75).setDepth(OVERLAY_DEPTH).setInteractive();
      const title = this.add.text(cx, 330, 'TẠM DỪNG', { ...TXT, fontSize: '32px', color: '#7fd0ff' }).setOrigin(0.5).setDepth(OVERLAY_DEPTH + 1);
      const resume = makeButton(this, cx, 440, 'Tiếp tục', () => this.togglePause(), { w: 260 });
      const leave = makeButton(this, cx, 520, 'Rời cổng (giữ EXP đã kiếm)', () => this.endRun(false), { w: 320, fontSize: 18 });
      resume.container.setDepth(OVERLAY_DEPTH + 1);
      leave.container.setDepth(OVERLAY_DEPTH + 1);
      this.overlay = [dim, title, resume.container, leave.container];
    } else if (this.state === 'paused') {
      this.clearOverlay();
      this.state = 'play';
      this.move.enabled = true;
    }
  }

  private endRun(win: boolean): void {
    if (this.state === 'end') return;
    this.clearOverlay();
    this.state = 'end';
    this.result.win = win;
    this.move.enabled = false;
    this.move.release();
    const cx = GAME_W / 2;
    const dead = this.hero.hp <= 0;
    const dim = this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x02040a, 0.8).setDepth(OVERLAY_DEPTH).setInteractive();
    const title = this.add
      .text(cx, 360, win ? 'CỔNG ĐÃ ĐƯỢC CHINH PHỤC' : dead ? 'BẠN ĐÃ GỤC NGÃ' : 'BẠN ĐÃ RỜI CỔNG', {
        ...TXT, fontSize: '30px', color: win ? '#6aff9a' : '#ff5a5a', fontStyle: 'bold', align: 'center', wordWrap: { width: 500 },
      })
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 1);
    const info = this.add
      .text(cx, 430, `Quái đã hạ: ${this.result.kills}   ·   Thời gian: ${Math.round(this.result.timeSec)}s`, { ...TXT, fontSize: '17px', color: '#c7d6ea' })
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 1);
    const btn = makeButton(this, cx, 520, 'Nhận thưởng', () => this.onEnd(this.result), { w: 260 });
    btn.container.setDepth(OVERLAY_DEPTH + 1);
    this.overlay = [dim, title, info, btn.container];
  }

  // ================================================================ vẽ

  private drawArenaBackground(): void {
    const bg = this.add.graphics().setDepth(0);
    bg.fillStyle(hex(this.gate.floor), 1).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    bg.lineStyle(1, hex(this.gate.grid), 1);
    for (let x = ARENA.x; x <= ARENA.x + ARENA.w; x += 50) bg.lineBetween(x, ARENA.y, x, ARENA.y + ARENA.h);
    for (let y = ARENA.y; y <= ARENA.y + ARENA.h; y += 50) bg.lineBetween(ARENA.x, y, ARENA.x + ARENA.w, y);
    const edge = this.gate.element ? hex(ELEMENTS[this.gate.element].color) : 0x2a3c66;
    bg.lineStyle(3, edge, 0.7).strokeRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  }

  private render(): void {
    const g = this.g;
    const h = this.hero;
    g.clear();

    if (this.roomCleared && !this.isBossRoom()) {
      const d = this.doorRect();
      const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 200);
      g.fillStyle(0x6a4dff, 0.4 + pulse * 0.4).fillRect(d.x, d.y, d.width, d.height);
      g.lineStyle(2, 0xb9a8ff, 1).strokeRect(d.x, d.y, d.width, d.height);
    }

    for (const z of this.zones) {
      g.fillStyle(z.color, 0.18).fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, z.color, 0.7).strokeCircle(z.x, z.y, z.r * (0.6 + 0.4 * Math.sin(this.time.now / 80)));
    }

    for (const t of this.telegraphs) {
      const k = t.t / t.total;
      if (t.kind === 'circle') {
        g.fillStyle(t.color, 0.12).fillCircle(t.x, t.y, t.r);
        g.fillStyle(t.color, 0.3).fillCircle(t.x, t.y, t.r * k);
        g.lineStyle(2, t.color, 0.8).strokeCircle(t.x, t.y, t.r);
      } else {
        g.lineStyle(t.width, t.color, 0.15 + 0.3 * k).lineBetween(t.x, t.y, t.x2, t.y2);
      }
    }

    for (const f of this.effects) {
      const k = f.t / f.total;
      if (f.kind === 'arc') {
        g.fillStyle(f.color, 0.45 * (1 - k));
        g.slice(f.x, f.y, f.r, f.angle - f.half, f.angle + f.half, false).fillPath();
      } else if (f.kind === 'ring') {
        g.lineStyle(10 * (1 - k) + 2, f.color, 0.8 * (1 - k)).strokeCircle(f.x, f.y, f.r * (0.4 + 0.6 * k));
      } else if (f.kind === 'line') {
        g.lineStyle(4 * (1 - k) + 1, f.color, 1 - k).lineBetween(f.x, f.y, f.x2, f.y2);
      } else {
        g.fillStyle(f.color, 0.5 * (1 - k)).fillCircle(f.x, f.y, f.r * (0.6 + 0.4 * k));
      }
    }

    for (const e of this.enemies) {
      const st = e.status;
      g.fillStyle(e.hitFlash > 0 ? 0xffffff : hex(e.def.color), 1).fillCircle(e.x, e.y, e.r);
      if (st.frozenTime > 0) g.fillStyle(0xbff0ff, 0.65).fillCircle(e.x, e.y, e.r + 3);
      let ring = 0;
      for (const el of Object.keys(ELEMENTS) as ElementId[]) {
        if (!hasAura(st, el)) continue;
        g.lineStyle(2, hex(ELEMENTS[el].color), 0.9).strokeCircle(e.x, e.y, e.r + 4 + ring * 4);
        ring++;
      }
      if (e.state === 'windup' || (e.isBoss && e.state === 'cast')) g.lineStyle(3, 0xff3030, 1).strokeCircle(e.x, e.y, e.r + 2);
      if (!e.isBoss) {
        const w = e.r * 2;
        g.fillStyle(0x000000, 0.6).fillRect(e.x - e.r, e.y - e.r - 9, w, 4);
        g.fillStyle(0xff5a5a, 1).fillRect(e.x - e.r, e.y - e.r - 9, w * Math.max(0, e.hp / e.maxHp), 4);
      } else {
        g.fillStyle(0x000000, 0.5).fillCircle(e.x - 12, e.y - 8, 5).fillCircle(e.x + 12, e.y - 8, 5);
      }
    }

    for (const m of this.minions) {
      const c = m.shadow ? 0x6a4a9a : m.ranged ? hex(ELEMENTS[h.stats.elements[0]].color) : 0xb06aff;
      g.fillStyle(c, Math.min(1, m.life)).fillCircle(m.x, m.y, 9);
      g.lineStyle(1, 0xffffff, 0.5).strokeCircle(m.x, m.y, 9);
    }

    for (const p of this.projectiles) {
      g.fillStyle(p.color, p.wave ? 0.6 : 1).fillCircle(p.x, p.y, p.r);
      if (p.fromHero && !p.wave) g.lineStyle(2, p.color, 0.5).lineBetween(p.x, p.y, p.x - p.vx * 0.025, p.y - p.vy * 0.025);
    }

    if (h.hp > 0) {
      const blink = h.iframe > 0 && h.fortress <= 0 && Math.floor(this.time.now / 60) % 2 === 0;
      const main = hex(ELEMENTS[h.stats.elements[0]].color);
      if (!this.roleDef.attackWhileMoving && !h.moving) g.lineStyle(1, 0x7fd0ff, 0.12).strokeCircle(h.x, h.y, Math.min(h.stats.range, 200));
      if (h.fortress > 0) g.fillStyle(0xfff3b0, 0.25).fillCircle(h.x, h.y, h.r + 16);
      if (h.shield > 0) g.lineStyle(3, 0xfff3b0, 0.9).strokeCircle(h.x, h.y, h.r + 9);
      if (h.standStacks > 0) g.lineStyle(2, 0xffd36a, 0.2 + h.standStacks * 0.06).strokeCircle(h.x, h.y, h.r + 14);
      g.fillStyle(0xe8f3ff, blink ? 0.35 : 1).fillCircle(h.x, h.y, h.r);
      g.lineStyle(3, main, 1).strokeCircle(h.x, h.y, h.r);
      if (h.stats.elements[1]) g.lineStyle(2, hex(ELEMENTS[h.stats.elements[1]].color), 1).strokeCircle(h.x, h.y, h.r + 4);
      const tx = h.x + h.facing.x * (h.r + 8);
      const ty = h.y + h.facing.y * (h.r + 8);
      g.fillStyle(main, 1).fillTriangle(
        tx, ty,
        h.x + h.facing.x * h.r - h.facing.y * 6, h.y + h.facing.y * h.r + h.facing.x * 6,
        h.x + h.facing.x * h.r + h.facing.y * 6, h.y + h.facing.y * h.r - h.facing.x * 6,
      );
    }
  }

  private renderHud(): void {
    const g = this.hud;
    const h = this.hero;
    const s = h.stats;
    g.clear();
    this.texts.room.setText(`Cổng ${this.gate.rank} – ${this.gate.name}  ·  Phòng ${this.roomIndex + 1}/${this.totalRooms}`);
    this.texts.mods.setText(this.modifiers.length ? 'Biến thể: ' + this.modifiers.map((m) => m.name).join(', ') : '');

    const boss = this.enemies.find((e) => e.isBoss && !e.dead);
    if (boss) {
      g.fillStyle(0x000000, 0.6).fillRect(40, 56, GAME_W - 80, 20);
      g.fillStyle(boss.phase === 2 ? 0xff3d3d : 0xd0603a, 1).fillRect(40, 56, (GAME_W - 80) * Math.max(0, boss.hp / boss.maxHp), 20);
      g.lineStyle(2, 0xffffff, 0.6).strokeRect(40, 56, GAME_W - 80, 20);
      this.texts.boss.setText(`${boss.def.name}  ${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}`);
    } else this.texts.boss.setText('');

    const barW = 250;
    g.fillStyle(0x000000, 0.6).fillRect(20, 868, barW, 26);
    g.fillStyle(0x3ccf6e, 1).fillRect(20, 868, barW * Math.max(0, h.hp / s.maxHp), 26);
    if (h.shield > 0) g.fillStyle(0xfff3b0, 0.8).fillRect(20, 868, barW * Math.min(1, h.shield / s.maxHp), 6);
    g.lineStyle(2, 0xffffff, 0.4).strokeRect(20, 868, barW, 26);
    this.texts.hp.setText(`HP ${Math.ceil(h.hp)}/${s.maxHp}${h.shield > 0 ? `  +${Math.round(h.shield)} khiên` : ''}`);

    const need = runExpToNext(this.runLevel);
    g.fillStyle(0x000000, 0.6).fillRect(20, 902, barW, 24);
    g.fillStyle(0x3fa9ff, 1).fillRect(20, 902, barW * Math.min(1, this.exp / need), 24);
    g.lineStyle(2, 0xffffff, 0.4).strokeRect(20, 902, barW, 24);
    this.texts.lv.setText(`Cấp trong cổng ${this.runLevel}`);
    const els =
      s.elements.map((e) => ELEMENTS[e].name).join(' + ') +
      (s.thirdElement ? ` (+${ELEMENTS[s.thirdElement].name})` : '') +
      (s.pureElement ? ' (Thuần)' : '');
    this.texts.cls.setText(`${className(s.role, s.subRole)} · ${els}`);

    const icon = (key: string, x: number, label: string, ready: number, color: number, show: boolean) => {
      const t = this.texts[key];
      if (!show) {
        t.setText('');
        return;
      }
      g.fillStyle(0x14213d, 1).fillCircle(x, 893, 24);
      g.fillStyle(color, 0.85);
      g.slice(x, 893, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Phaser.Math.Clamp(ready, 0.001, 1), false).fillPath();
      g.lineStyle(2, color, 1).strokeCircle(x, 893, 24);
      t.setPosition(x, 918).setText(label);
    };
    const sk = this.roleDef.skill;
    icon('sk1', 320, sk.name, 1 - Math.max(0, h.skillTimer) / (sk.cooldown * s.skillCdMult), 0x7fd0ff, true);
    const sub = this.subDef;
    icon('sk2', 405, sub?.skill.name ?? '', sub ? 1 - Math.max(0, h.subSkillTimer) / (sub.skill.cooldown * s.skillCdMult * 1.2) : 0, 0xb06aff, !!sub);
    icon('ult', 490, this.roleDef.ultimate.name, h.ult / 100, 0xffd36a, s.ultimate);
  }

  private floatText(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.add
      .text(x, y, text, { ...TXT, fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(30);
    this.tweens.add({ targets: t, y: y - 36, alpha: 0, duration: 650, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  private nearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Phaser.Math.Distance.Squared(x, y, e.x, e.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
}
