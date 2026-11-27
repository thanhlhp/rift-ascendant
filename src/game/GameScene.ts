import Phaser from 'phaser';
import { newStatus, resolveHit, speedMultiplier, tickStatus, type EnemyStatus } from '../core/combat';
import { ELEMENTS, ENEMIES, GATE, ROLES } from '../core/gameData';
import { createHeroStats, runExpToNext } from '../core/progression';
import type { ElementId, EnemyDef, HeroStats, RoleDef, RoleId } from '../core/types';
import { rollUpgrades, type Upgrade } from '../core/upgrades';
import { MoveInput } from './Joystick';
import { ARENA, FONT, GAME_H, GAME_W, hex } from './layout';
import { makeButton } from './ui';

type State = 'play' | 'levelup' | 'dead' | 'victory';

interface Hero {
  x: number;
  y: number;
  r: number;
  hp: number;
  stats: HeroStats;
  atkTimer: number;
  skillTimer: number;
  iframe: number;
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
  status: EnemyStatus;
  dead: boolean;
  isBoss: boolean;
  state: string;
  stateTime: number;
  t1: number; // timer hành vi 1 (bắn / lao / dậm)
  t2: number; // timer hành vi 2 (vòng đạn)
  t3: number; // timer hành vi 3 (triệu hồi)
  dir: Phaser.Math.Vector2;
  phase: number;
  burnAcc: number;
  burnShowTimer: number;
  hitFlash: number;
  contactCd: number;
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
  kind: 'ring' | 'arc' | 'burst';
  x: number;
  y: number;
  r: number;
  angle: number;
  half: number;
  t: number;
  total: number;
  color: number;
}

export class GameScene extends Phaser.Scene {
  private role!: RoleId;
  private roleDef!: RoleDef;
  private hero!: Hero;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private telegraphs: Telegraph[] = [];
  private effects: Effect[] = [];
  private move!: MoveInput;
  private g!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private state: State = 'play';
  private roomIndex = 0;
  private roomCleared = false;
  private pendingSpawns = 0;
  private runLevel = 1;
  private exp = 0;
  private pendingLevelUps = 0;
  private owned: Record<string, number> = {};
  private hitStop = 0;
  private slowMo = 0;
  private nextId = 1;
  private kills = 0;
  private elapsed = 0;
  private overlay: Phaser.GameObjects.GameObject[] = [];
  private txtRoom!: Phaser.GameObjects.Text;
  private txtHp!: Phaser.GameObjects.Text;
  private txtLv!: Phaser.GameObjects.Text;
  private txtSkill!: Phaser.GameObjects.Text;
  private txtElem!: Phaser.GameObjects.Text;
  private txtBoss!: Phaser.GameObjects.Text;
  private txtHint!: Phaser.GameObjects.Text;

  constructor() {
    super('Game');
  }

  init(data: { role?: RoleId; element?: ElementId }): void {
    this.role = data.role ?? 'archer';
    this.roleDef = ROLES[this.role];
    const stats = createHeroStats(this.role, data.element ?? 'fire');
    this.hero = {
      x: GAME_W / 2,
      y: ARENA.y + ARENA.h - 80,
      r: 16,
      hp: stats.maxHp,
      stats,
      atkTimer: 0,
      skillTimer: this.roleDef.skill.cooldown * 0.5,
      iframe: 0,
      facing: new Phaser.Math.Vector2(0, -1),
      attackCount: 0,
      moving: false,
    };
    this.enemies = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.effects = [];
    this.state = 'play';
    this.roomIndex = 0;
    this.roomCleared = false;
    this.pendingSpawns = 0;
    this.runLevel = 1;
    this.exp = 0;
    this.pendingLevelUps = 0;
    this.owned = {};
    this.hitStop = 0;
    this.slowMo = 0;
    this.kills = 0;
    this.elapsed = 0;
    this.overlay = [];
  }

  create(): void {
    this.drawArenaBackground();
    this.g = this.add.graphics().setDepth(10);
    this.hud = this.add.graphics().setDepth(40);
    this.move = new MoveInput(this);
    const style = { fontFamily: FONT, padding: { top: 6, bottom: 2 }, color: '#e8f3ff' };
    this.txtRoom = this.add.text(20, 18, '', { ...style, fontSize: '18px' }).setDepth(41);
    this.txtBoss = this.add.text(GAME_W / 2, 58, '', { ...style, fontSize: '15px' }).setOrigin(0.5).setDepth(42);
    this.txtHp = this.add.text(30, 884, '', { ...style, fontSize: '15px' }).setDepth(41);
    this.txtLv = this.add.text(30, 918, '', { ...style, fontSize: '15px' }).setDepth(41);
    this.txtSkill = this.add.text(GAME_W - 30, 884, '', { ...style, fontSize: '15px' }).setOrigin(1, 0).setDepth(41);
    this.txtElem = this.add.text(GAME_W - 30, 918, '', { ...style, fontSize: '15px' }).setOrigin(1, 0).setDepth(41);
    this.txtHint = this.add
      .text(GAME_W / 2, ARENA.y + 60, '', { ...style, fontSize: '18px', color: '#7fd0ff', align: 'center' })
      .setOrigin(0.5)
      .setDepth(41);
    this.startRoom(0);
  }

  // ---------------------------------------------------------------- vòng lặp

  update(_time: number, deltaMs: number): void {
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
    this.elapsed += dt;
    this.updateHero(dt);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.separateEnemies();
    this.updateTelegraphs(dt);
    this.updateEffects(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.checkRoom();
  }

  // ---------------------------------------------------------------- hero

  private updateHero(dt: number): void {
    const h = this.hero;
    const s = h.stats;
    const v = this.move.get();
    h.moving = v.lengthSq() > 0.01;
    if (h.moving) {
      h.x += v.x * s.moveSpeed * dt;
      h.y += v.y * s.moveSpeed * dt;
      h.facing.copy(v).normalize();
    }
    h.x = Phaser.Math.Clamp(h.x, ARENA.x + h.r, ARENA.x + ARENA.w - h.r);
    h.y = Phaser.Math.Clamp(h.y, ARENA.y + h.r, ARENA.y + ARENA.h - h.r);
    h.iframe = Math.max(0, h.iframe - dt);
    h.atkTimer -= dt;
    h.skillTimer -= dt;

    const target = this.nearestEnemy(h.x, h.y);
    if (!target) return;
    const dist = Phaser.Math.Distance.Between(h.x, h.y, target.x, target.y) - target.r;
    const canAttack = this.roleDef.attackWhileMoving || !h.moving;
    if (!h.moving) h.facing.set(target.x - h.x, target.y - h.y).normalize();

    if (canAttack && h.atkTimer <= 0 && dist <= s.range) {
      h.atkTimer = s.atkInterval;
      if (this.role === 'archer') this.fireArrows(target);
      else this.slash(target);
    }
    if (h.skillTimer <= 0 && dist <= Math.max(s.range, 300)) {
      h.skillTimer = this.roleDef.skill.cooldown * s.skillCdMult;
      this.castSkill(target);
    }
  }

  /** Nguyên tố của đòn tiếp theo: luân phiên khi có Song Nguyên Tố. */
  private nextElement(): ElementId {
    const s = this.hero.stats;
    this.hero.attackCount++;
    if (s.secondary && this.hero.attackCount % 2 === 0) return s.secondary;
    return s.primary;
  }

  private fireArrows(target: Enemy): void {
    const h = this.hero;
    const s = h.stats;
    const el = this.nextElement();
    const base = Math.atan2(target.y - h.y, target.x - h.x);
    const n = s.projectiles;
    const spread = Phaser.Math.DegToRad(10);
    const speed = this.roleDef.projectileSpeed ?? 600;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * spread;
      this.projectiles.push({
        x: h.x, y: h.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 5,
        damage: s.atk, element: el, color: hex(ELEMENTS[el].color), life: 1.2,
        pierce: s.pierce, hit: new Set(), fromHero: true,
      });
    }
  }

  private slash(target: Enemy): void {
    const h = this.hero;
    const s = h.stats;
    const el = this.nextElement();
    const angle = Math.atan2(target.y - h.y, target.x - h.x);
    const half = Phaser.Math.DegToRad(this.roleDef.arcHalfAngleDeg ?? 65);
    const range = s.range * s.areaMult;
    this.effects.push({ kind: 'arc', x: h.x, y: h.y, r: range, angle, half, t: 0, total: 0.15, color: hex(ELEMENTS[el].color) });
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Phaser.Math.Distance.Between(h.x, h.y, e.x, e.y) - e.r;
      if (d > range) continue;
      const a = Math.atan2(e.y - h.y, e.x - h.x);
      if (Math.abs(Phaser.Math.Angle.Wrap(a - angle)) <= half || d < 10) this.damageEnemy(e, s.atk, el);
    }
  }

  private castSkill(target: Enemy): void {
    const h = this.hero;
    const s = h.stats;
    const sk = this.roleDef.skill;
    const el = this.nextElement();
    const color = hex(ELEMENTS[el].color);
    const radius = sk.radius * s.areaMult;
    const dmg = s.atk * sk.damageRatio;
    if (sk.id === 'arrowRain') {
      const tx = target.x;
      const ty = target.y;
      this.telegraphs.push({
        kind: 'circle', x: tx, y: ty, r: radius, x2: 0, y2: 0, width: 0, t: 0, total: sk.delay, color, danger: false,
        onEnd: () => {
          this.effects.push({ kind: 'burst', x: tx, y: ty, r: radius, angle: 0, half: 0, t: 0, total: 0.3, color });
          for (const e of this.enemies) {
            if (!e.dead && Phaser.Math.Distance.Between(tx, ty, e.x, e.y) <= radius + e.r) this.damageEnemy(e, dmg, el);
          }
        },
      });
    } else {
      this.effects.push({ kind: 'ring', x: h.x, y: h.y, r: radius, angle: 0, half: 0, t: 0, total: 0.35, color });
      for (const e of this.enemies) {
        if (!e.dead && Phaser.Math.Distance.Between(h.x, h.y, e.x, e.y) <= radius + e.r) this.damageEnemy(e, dmg, el);
      }
    }
    this.floatText(h.x, h.y - 34, sk.name, '#7fd0ff', 16);
  }

  private damageHero(amount: number): void {
    const h = this.hero;
    if (h.iframe > 0 || this.state !== 'play') return;
    h.hp -= amount;
    h.iframe = 0.6;
    this.cameras.main.shake(120, 0.006);
    this.floatText(h.x, h.y - 20, `-${Math.round(amount)}`, '#ff5a5a', 18);
    if (h.hp <= 0) {
      h.hp = 0;
      this.endRun(false);
    }
  }

  // ---------------------------------------------------------------- quái

  private spawnEnemy(key: string, x: number, y: number): Enemy {
    const def = ENEMIES[key];
    const e: Enemy = {
      id: this.nextId++, def, x, y, r: def.radius, hp: def.maxHp, maxHp: def.maxHp, status: newStatus(),
      dead: false, isBoss: def.behavior === 'boss', state: 'move', stateTime: 0,
      t1: (def.fireInterval ?? def.slamInterval ?? 1) * Phaser.Math.FloatBetween(0.4, 1),
      t2: def.ringInterval ?? 0, t3: def.summonInterval ?? 0,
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
          const dmg = Math.round(e.burnAcc);
          e.burnAcc -= dmg;
          e.burnShowTimer = 0.5;
          e.hp -= dmg;
          this.floatText(e.x, e.y - e.r, `${dmg}`, '#ff9a5a', 13);
          if (e.hp <= 0) {
            this.killEnemy(e);
            continue;
          }
        }
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.contactCd = Math.max(0, e.contactCd - dt);
      const sm = speedMultiplier(e.status);
      if (sm === 0) continue; // đóng băng: đứng yên
      const edt = dt * sm;
      const dx = h.x - e.x;
      const dy = h.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const toHero = new Phaser.Math.Vector2(dx / dist, dy / dist);
      const d = e.def;

      switch (d.behavior) {
        case 'chase':
          this.moveEnemy(e, toHero, d.speed * edt);
          break;
        case 'ranged': {
          const keep = d.keepDistance ?? 240;
          if (dist < keep - 30) this.moveEnemy(e, toHero.clone().negate(), d.speed * edt);
          else if (dist > keep + 40) this.moveEnemy(e, toHero, d.speed * edt);
          else this.moveEnemy(e, new Phaser.Math.Vector2(-toHero.y, toHero.x), d.speed * 0.4 * edt);
          e.t1 -= edt;
          if (e.t1 <= 0) {
            e.t1 = d.fireInterval ?? 2;
            const sp = d.projectileSpeed ?? 220;
            this.projectiles.push({
              x: e.x, y: e.y, vx: toHero.x * sp, vy: toHero.y * sp, r: 7, damage: d.atk, element: null,
              color: 0xff4d4d, life: 4, pierce: 0, hit: new Set(), fromHero: false,
            });
          }
          break;
        }
        case 'charger':
          this.updateCharger(e, toHero, dist, edt);
          break;
        case 'boss':
          this.updateBoss(e, toHero, edt);
          break;
      }

      // chạm vào hero
      if (dist < e.r + h.r && e.contactCd <= 0) {
        e.contactCd = 0.7;
        this.damageHero(e.state === 'charge' ? d.atk * 1.5 : d.atk);
      }
    }
  }

  private moveEnemy(e: Enemy, dir: Phaser.Math.Vector2, dist: number): void {
    e.x = Phaser.Math.Clamp(e.x + dir.x * dist, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
    e.y = Phaser.Math.Clamp(e.y + dir.y * dist, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
  }

  private updateCharger(e: Enemy, toHero: Phaser.Math.Vector2, dist: number, dt: number): void {
    const d = e.def;
    e.stateTime -= dt;
    e.t1 -= dt;
    if (e.state === 'move') {
      this.moveEnemy(e, toHero, d.speed * dt);
      if (dist < (d.chargeRange ?? 280) && e.t1 <= 0) {
        e.state = 'windup';
        e.stateTime = d.chargeWindup ?? 0.8;
        e.dir.copy(toHero);
        const len = (d.chargeSpeed ?? 540) * (d.chargeDuration ?? 0.45);
        this.telegraphs.push({
          kind: 'line', x: e.x, y: e.y, r: 0, x2: e.x + e.dir.x * len, y2: e.y + e.dir.y * len,
          width: e.r * 2, t: 0, total: e.stateTime, color: 0xff3030, danger: true,
        });
      }
    } else if (e.state === 'windup') {
      if (e.stateTime <= 0) {
        e.state = 'charge';
        e.stateTime = d.chargeDuration ?? 0.45;
      }
    } else if (e.state === 'charge') {
      this.moveEnemy(e, e.dir, (d.chargeSpeed ?? 540) * dt);
      if (e.stateTime <= 0) {
        e.state = 'rest';
        e.stateTime = 0.6;
      }
    } else if (e.stateTime <= 0) {
      e.state = 'move';
      e.t1 = d.chargeCooldown ?? 2.5;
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
    e.stateTime -= dt;
    if (e.state === 'cast') {
      if (e.stateTime <= 0) e.state = 'move';
      return;
    }
    this.moveEnemy(e, toHero, d.speed * (e.phase === 2 ? 1.25 : 1) * dt);

    e.t1 -= dt;
    if (e.t1 <= 0) {
      e.t1 = (d.slamInterval ?? 3.6) * (e.phase === 2 ? 0.8 : 1);
      e.state = 'cast';
      e.stateTime = d.slamWindup ?? 1;
      const tx = h.x;
      const ty = h.y;
      const r = d.slamRadius ?? 110;
      this.telegraphs.push({
        kind: 'circle', x: tx, y: ty, r, x2: 0, y2: 0, width: 0, t: 0, total: d.slamWindup ?? 1, color: 0xff3030, danger: true,
        onEnd: () => {
          this.cameras.main.shake(180, 0.012);
          this.effects.push({ kind: 'burst', x: tx, y: ty, r, angle: 0, half: 0, t: 0, total: 0.3, color: 0xff6a3d });
          if (Phaser.Math.Distance.Between(tx, ty, h.x, h.y) <= r + h.r) this.damageHero(d.slamDamage ?? 25);
        },
      });
    }
    if (e.phase === 2) {
      e.t2 -= dt;
      if (e.t2 <= 0) {
        e.t2 = d.ringInterval ?? 4.5;
        const n = d.ringBullets ?? 12;
        const sp = d.ringSpeed ?? 190;
        const off = Math.random() * Math.PI;
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * Math.PI * 2;
          this.projectiles.push({
            x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 8, damage: d.ringDamage ?? 10,
            element: null, color: 0xff7a30, life: 5, pierce: 0, hit: new Set(), fromHero: false,
          });
        }
      }
      e.t3 -= dt;
      if (e.t3 <= 0) {
        e.t3 = d.summonInterval ?? 7;
        for (let i = 0; i < (d.summonCount ?? 2); i++) {
          this.spawnWithTelegraph('slime', e.x + Phaser.Math.Between(-80, 80), e.y + Phaser.Math.Between(40, 90));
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
          const wa = a.isBoss ? 0 : 1;
          const wb = b.isBoss ? 0 : 1;
          a.x -= nx * push * wa * (wb ? 1 : 2);
          a.y -= ny * push * wa * (wb ? 1 : 2);
          b.x += nx * push * wb * (wa ? 1 : 2);
          b.y += ny * push * wb * (wa ? 1 : 2);
        }
      }
    }
  }

  private damageEnemy(e: Enemy, base: number, el: ElementId): void {
    if (e.dead) return;
    const s = this.hero.stats;
    const res = resolveHit(
      e.status,
      { baseDamage: base, element: el, critChance: s.critChance, critMult: s.critMult, elementPower: s.elementPower, sourceAtk: s.atk },
      Math.random,
    );
    e.hp -= res.damage;
    e.hitFlash = 0.08;
    // bị đẩy lùi nhẹ (boss không bị)
    if (!e.isBoss) {
      const a = Math.atan2(e.y - this.hero.y, e.x - this.hero.x);
      this.moveEnemy(e, new Phaser.Math.Vector2(Math.cos(a), Math.sin(a)), 6);
    }
    const color = res.reaction ? res.reaction.color : res.crit ? '#ffe14d' : ELEMENTS[el].color;
    this.floatText(e.x + Phaser.Math.Between(-8, 8), e.y - e.r, `${res.damage}${res.crit ? '!' : ''}`, color, res.crit || res.reaction ? 22 : 15);
    if (res.reaction) {
      this.floatText(e.x, e.y - e.r - 26, res.reaction.name, res.reaction.color, 18);
      this.effects.push({ kind: 'burst', x: e.x, y: e.y, r: e.r + 30, angle: 0, half: 0, t: 0, total: 0.25, color: hex(res.reaction.color) });
    }
    if (res.froze) this.floatText(e.x, e.y - e.r - 24, 'Đóng băng', ELEMENTS.ice.color, 14);
    if (res.crit || res.reaction) {
      this.hitStop = Math.max(this.hitStop, 0.06);
      this.cameras.main.shake(70, 0.003);
    }
    if (e.hp <= 0) this.killEnemy(e);
  }

  private killEnemy(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    this.kills++;
    this.effects.push({ kind: 'burst', x: e.x, y: e.y, r: e.r * 1.8, angle: 0, half: 0, t: 0, total: 0.3, color: hex(e.def.color) });
    if (e.isBoss) {
      this.slowMo = 1.0;
      this.cameras.main.shake(400, 0.015);
      this.enemies.forEach((o) => { if (o !== e) o.dead = true; });
      this.projectiles = this.projectiles.filter((p) => p.fromHero);
    }
    this.gainExp(e.def.exp);
  }

  // ---------------------------------------------------------------- đạn, telegraph, hiệu ứng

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
            this.damageEnemy(e, p.damage, p.element ?? h.stats.primary);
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

  private updateEffects(dt: number): void {
    for (const f of this.effects) f.t += dt;
    this.effects = this.effects.filter((f) => f.t < f.total);
  }

  // ---------------------------------------------------------------- phòng & cổng

  private startRoom(index: number): void {
    this.roomIndex = index;
    this.roomCleared = false;
    this.projectiles = [];
    this.telegraphs = [];
    this.hero.x = GAME_W / 2;
    this.hero.y = ARENA.y + ARENA.h - 80;
    const room = GATE.rooms[index];
    this.txtHint.setText(room.boss ? 'PHÒNG BOSS' : `Phòng ${index + 1}`);
    this.time.delayedCall(1200, () => this.txtHint.setText(''));
    for (const [key, count] of Object.entries(room.spawns)) {
      for (let i = 0; i < count; i++) {
        let x = 0;
        let y = 0;
        for (let tries = 0; tries < 20; tries++) {
          x = Phaser.Math.Between(ARENA.x + 40, ARENA.x + ARENA.w - 40);
          y = room.boss ? ARENA.y + 200 : Phaser.Math.Between(ARENA.y + 60, ARENA.y + ARENA.h * 0.6);
          if (room.boss || Phaser.Math.Distance.Between(x, y, this.hero.x, this.hero.y) > 260) break;
        }
        if (room.boss) x = GAME_W / 2;
        this.spawnWithTelegraph(key, x, y);
      }
    }
  }

  private spawnWithTelegraph(key: string, x: number, y: number): void {
    const r = ENEMIES[key].radius;
    this.pendingSpawns++;
    this.telegraphs.push({
      kind: 'circle', x, y, r: r + 6, x2: 0, y2: 0, width: 0, t: 0, total: 0.7, color: 0xb06aff, danger: false,
      onEnd: () => {
        this.pendingSpawns--;
        if (this.state !== 'victory') this.spawnEnemy(key, x, y);
      },
    });
  }

  private checkRoom(): void {
    if (this.state !== 'play') return;
    if (!this.roomCleared && this.enemies.length === 0 && this.pendingSpawns === 0) {
      this.roomCleared = true;
      const isLast = this.roomIndex >= GATE.rooms.length - 1;
      if (isLast) {
        this.time.delayedCall(1100, () => this.endRun(true));
      } else {
        this.txtHint.setText('Phòng đã dọn sạch!\nĐi tới cửa phía trên ↑');
      }
    }
    if (this.roomCleared && this.roomIndex < GATE.rooms.length - 1) {
      const door = this.doorRect();
      if (Phaser.Geom.Rectangle.Contains(door, this.hero.x, this.hero.y - this.hero.r)) {
        this.txtHint.setText('');
        this.startRoom(this.roomIndex + 1);
      }
    }
  }

  private doorRect(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(GAME_W / 2 - 50, ARENA.y - 4, 100, 30);
  }

  // ---------------------------------------------------------------- EXP & lên cấp

  private gainExp(amount: number): void {
    this.exp += amount;
    while (this.exp >= runExpToNext(this.runLevel + this.pendingLevelUps)) {
      this.exp -= runExpToNext(this.runLevel + this.pendingLevelUps);
      this.pendingLevelUps++;
    }
    if (this.pendingLevelUps > 0 && this.state === 'play' && !this.enemies.some((e) => e.isBoss && e.dead)) {
      this.time.delayedCall(250, () => this.showLevelUp());
    }
  }

  private showLevelUp(): void {
    if (this.state !== 'play' || this.pendingLevelUps <= 0) return;
    this.state = 'levelup';
    this.move.enabled = false;
    this.move.release();
    this.runLevel++;
    this.pendingLevelUps--;
    const options = rollUpgrades(this.hero.stats, this.owned, this.role, this.runLevel, Math.random);
    const cx = GAME_W / 2;
    const dim = this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x02040a, 0.75).setDepth(60).setInteractive();
    const title = this.add
      .text(cx, 230, `[ CODEX ]\nĐã lên cấp ${this.runLevel}!`, { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '30px', color: '#7fd0ff', align: 'center' })
      .setOrigin(0.5)
      .setDepth(61);
    const sub = this.add
      .text(cx, 300, 'Chọn 1 nâng cấp cho lần vào cổng này', { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '16px', color: '#8aa0bf' })
      .setOrigin(0.5)
      .setDepth(61);
    this.overlay = [dim, title, sub];
    options.forEach((u, i) => {
      const y = 400 + i * 140;
      const card = this.add.rectangle(cx, y, 440, 120, 0x0e1a33, 0.97).setStrokeStyle(2, u.id === 'dualElement' ? 0xffd36a : 0x3fa9ff).setDepth(61);
      const name = this.add.text(cx, y - 30, u.name, { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '22px', color: '#e8f3ff', fontStyle: 'bold' }).setOrigin(0.5).setDepth(62);
      const desc = this.add
        .text(cx, y + 14, u.desc(this.hero.stats), { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '15px', color: '#b9c9df', align: 'center', wordWrap: { width: 400 } })
        .setOrigin(0.5)
        .setDepth(62);
      card.setInteractive({ useHandCursor: true });
      card.on('pointerover', () => card.setFillStyle(0x1a2d55, 1));
      card.on('pointerout', () => card.setFillStyle(0x0e1a33, 0.97));
      card.on('pointerup', () => this.pickUpgrade(u));
      this.overlay.push(card, name, desc);
    });
  }

  private pickUpgrade(u: Upgrade): void {
    const s = this.hero.stats;
    u.apply(s);
    this.owned[u.id] = (this.owned[u.id] ?? 0) + 1;
    if (u.heal) this.hero.hp = Math.min(s.maxHp, this.hero.hp + u.heal(s));
    this.hero.hp = Math.min(this.hero.hp, s.maxHp);
    this.clearOverlay();
    this.state = 'play';
    this.move.enabled = true;
    this.hero.iframe = 0.8;
    if (this.pendingLevelUps > 0) this.time.delayedCall(150, () => this.showLevelUp());
  }

  private clearOverlay(): void {
    this.overlay.forEach((o) => o.destroy());
    this.overlay = [];
  }

  // ---------------------------------------------------------------- kết thúc

  private endRun(win: boolean): void {
    if (this.state === 'dead' || this.state === 'victory') return;
    this.clearOverlay();
    this.state = win ? 'victory' : 'dead';
    this.move.enabled = false;
    this.move.release();
    const cx = GAME_W / 2;
    const dim = this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x02040a, 0.8).setDepth(60).setInteractive();
    const title = this.add
      .text(cx, 300, win ? 'CỔNG ĐÃ ĐƯỢC CHINH PHỤC' : 'BẠN ĐÃ GỤC NGÃ', {
        fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '32px', color: win ? '#6aff9a' : '#ff5a5a', fontStyle: 'bold', align: 'center', wordWrap: { width: 500 },
      })
      .setOrigin(0.5)
      .setDepth(61);
    const s = this.hero.stats;
    const elems = ELEMENTS[s.primary].name + (s.secondary ? ' + ' + ELEMENTS[s.secondary].name : '');
    const info = this.add
      .text(
        cx,
        410,
        `${this.roleDef.name} · ${elems}\nCấp trong run: ${this.runLevel}\nQuái đã hạ: ${this.kills}\nThời gian: ${Math.round(this.elapsed)}s\nĐến phòng: ${this.roomIndex + 1}/${GATE.rooms.length}`,
        { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '19px', color: '#c7d6ea', align: 'center', lineSpacing: 8 },
      )
      .setOrigin(0.5)
      .setDepth(61);
    const again = makeButton(this, cx, 560, 'Chơi lại', () => this.scene.restart({ role: this.role, element: s.primary }), { w: 260 });
    const menu = makeButton(this, cx, 640, 'Đổi role / nguyên tố', () => this.scene.start('Menu'), { w: 260 });
    again.container.setDepth(62);
    menu.container.setDepth(62);
    this.overlay = [dim, title, info, again.container, menu.container];
  }

  // ---------------------------------------------------------------- vẽ

  private drawArenaBackground(): void {
    const bg = this.add.graphics().setDepth(0);
    bg.fillStyle(0x0d1220, 1).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    bg.lineStyle(1, 0x18213a, 1);
    for (let x = ARENA.x; x <= ARENA.x + ARENA.w; x += 50) bg.lineBetween(x, ARENA.y, x, ARENA.y + ARENA.h);
    for (let y = ARENA.y; y <= ARENA.y + ARENA.h; y += 50) bg.lineBetween(ARENA.x, y, ARENA.x + ARENA.w, y);
    bg.lineStyle(3, 0x2a3c66, 1).strokeRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  }

  private render(): void {
    const g = this.g;
    g.clear();

    // cửa
    if (this.roomCleared && this.roomIndex < GATE.rooms.length - 1) {
      const d = this.doorRect();
      const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 200);
      g.fillStyle(0x6a4dff, 0.4 + pulse * 0.4).fillRect(d.x, d.y, d.width, d.height);
      g.lineStyle(2, 0xb9a8ff, 1).strokeRect(d.x, d.y, d.width, d.height);
    }

    // telegraph
    for (const t of this.telegraphs) {
      const k = t.t / t.total;
      if (t.kind === 'circle') {
        g.fillStyle(t.color, t.danger ? 0.12 : 0.15).fillCircle(t.x, t.y, t.r);
        g.fillStyle(t.color, t.danger ? 0.35 : 0.3).fillCircle(t.x, t.y, t.r * k);
        g.lineStyle(2, t.color, 0.8).strokeCircle(t.x, t.y, t.r);
      } else {
        g.lineStyle(t.width, t.color, 0.15 + 0.3 * k).lineBetween(t.x, t.y, t.x2, t.y2);
      }
    }

    // hiệu ứng
    for (const f of this.effects) {
      const k = f.t / f.total;
      if (f.kind === 'arc') {
        g.fillStyle(f.color, 0.45 * (1 - k));
        g.slice(f.x, f.y, f.r, f.angle - f.half, f.angle + f.half, false).fillPath();
      } else if (f.kind === 'ring') {
        g.lineStyle(10 * (1 - k) + 2, f.color, 0.8 * (1 - k)).strokeCircle(f.x, f.y, f.r * (0.4 + 0.6 * k));
      } else {
        g.fillStyle(f.color, 0.5 * (1 - k)).fillCircle(f.x, f.y, f.r * (0.6 + 0.4 * k));
      }
    }

    // quái
    for (const e of this.enemies) {
      const st = e.status;
      let color = hex(e.def.color);
      if (e.hitFlash > 0) color = 0xffffff;
      g.fillStyle(color, 1).fillCircle(e.x, e.y, e.r);
      if (st.frozenTime > 0) g.fillStyle(0xbff0ff, 0.65).fillCircle(e.x, e.y, e.r + 3);
      else if (st.chillStacks > 0) g.lineStyle(3, hex(ELEMENTS.ice.color), 0.4 + 0.2 * st.chillStacks).strokeCircle(e.x, e.y, e.r + 3);
      if (st.burnTime > 0) g.lineStyle(2, hex(ELEMENTS.fire.color), 0.9).strokeCircle(e.x, e.y, e.r + 6);
      if (e.state === 'windup' || (e.isBoss && e.state === 'cast')) g.lineStyle(3, 0xff3030, 1).strokeCircle(e.x, e.y, e.r + 2);
      if (!e.isBoss) {
        const w = e.r * 2;
        g.fillStyle(0x000000, 0.6).fillRect(e.x - e.r, e.y - e.r - 9, w, 4);
        g.fillStyle(0xff5a5a, 1).fillRect(e.x - e.r, e.y - e.r - 9, w * Math.max(0, e.hp / e.maxHp), 4);
      } else {
        g.fillStyle(0x000000, 0.5).fillCircle(e.x - 12, e.y - 8, 5).fillCircle(e.x + 12, e.y - 8, 5);
      }
    }

    // đạn
    for (const p of this.projectiles) {
      g.fillStyle(p.color, 1).fillCircle(p.x, p.y, p.r);
      if (p.fromHero) g.lineStyle(2, p.color, 0.5).lineBetween(p.x, p.y, p.x - p.vx * 0.025, p.y - p.vy * 0.025);
    }

    // hero
    const h = this.hero;
    if (this.state !== 'dead') {
      const blink = h.iframe > 0 && Math.floor(this.time.now / 60) % 2 === 0;
      const heroColor = hex(ELEMENTS[h.stats.primary].color);
      if (!this.roleDef.attackWhileMoving && !h.moving) g.lineStyle(1, 0x7fd0ff, 0.12).strokeCircle(h.x, h.y, Math.min(h.stats.range, 200));
      g.fillStyle(0xe8f3ff, blink ? 0.35 : 1).fillCircle(h.x, h.y, h.r);
      g.lineStyle(3, heroColor, 1).strokeCircle(h.x, h.y, h.r);
      if (h.stats.secondary) g.lineStyle(2, hex(ELEMENTS[h.stats.secondary].color), 1).strokeCircle(h.x, h.y, h.r + 4);
      const fx = h.x + h.facing.x * (h.r + 8);
      const fy = h.y + h.facing.y * (h.r + 8);
      g.fillStyle(heroColor, 1).fillTriangle(
        fx, fy,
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
    this.txtRoom.setText(`${GATE.name}   ·   Phòng ${this.roomIndex + 1}/${GATE.rooms.length}`);

    const boss = this.enemies.find((e) => e.isBoss && !e.dead);
    if (boss) {
      g.fillStyle(0x000000, 0.6).fillRect(40, 48, GAME_W - 80, 20);
      g.fillStyle(boss.phase === 2 ? 0xff3d3d : 0xd0603a, 1).fillRect(40, 48, (GAME_W - 80) * Math.max(0, boss.hp / boss.maxHp), 20);
      g.lineStyle(2, 0xffffff, 0.6).strokeRect(40, 48, GAME_W - 80, 20);
      this.txtBoss.setText(`${boss.def.name}  ${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}`);
    } else {
      this.txtBoss.setText('');
    }

    // máu
    g.fillStyle(0x000000, 0.6).fillRect(20, 878, 300, 28);
    g.fillStyle(0x3ccf6e, 1).fillRect(20, 878, 300 * Math.max(0, h.hp / s.maxHp), 28);
    g.lineStyle(2, 0xffffff, 0.4).strokeRect(20, 878, 300, 28);
    this.txtHp.setText(`HP ${Math.ceil(h.hp)}/${s.maxHp}`);

    // exp
    const need = runExpToNext(this.runLevel);
    g.fillStyle(0x000000, 0.6).fillRect(20, 914, 300, 26);
    g.fillStyle(0x3fa9ff, 1).fillRect(20, 914, 300 * Math.min(1, this.exp / need), 26);
    g.lineStyle(2, 0xffffff, 0.4).strokeRect(20, 914, 300, 26);
    this.txtLv.setText(`Lv ${this.runLevel}   EXP ${this.exp}/${need}`);

    // skill
    const cd = this.roleDef.skill.cooldown * s.skillCdMult;
    const ready = Math.max(0, h.skillTimer);
    const cx = GAME_W - 175;
    g.fillStyle(0x14213d, 1).fillCircle(cx, 909, 26);
    g.fillStyle(0x7fd0ff, 0.8);
    g.slice(cx, 909, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - ready / cd), false).fillPath();
    g.lineStyle(2, 0x7fd0ff, 1).strokeCircle(cx, 909, 26);
    this.txtSkill.setText(this.roleDef.skill.name);
    this.txtElem.setText(ELEMENTS[s.primary].name + (s.secondary ? ' + ' + ELEMENTS[s.secondary].name : ''));
  }

  private floatText(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.add
      .text(x, y, text, { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 })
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
