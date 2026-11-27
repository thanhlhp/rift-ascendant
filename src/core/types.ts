// Kiểu dữ liệu dùng chung. Không phụ thuộc Phaser -> port sang C# (Unity) gần như 1:1.

export type ElementId = 'fire' | 'ice';
export type RoleId = 'archer' | 'warrior';
export type Rng = () => number;

export interface SkillDef {
  id: 'arrowRain' | 'whirlwind';
  name: string;
  cooldown: number;
  radius: number;
  damageRatio: number;
  delay: number;
}

export interface RoleDef {
  name: string;
  desc: string;
  maxHp: number;
  atk: number;
  atkInterval: number;
  moveSpeed: number;
  range: number;
  attackWhileMoving: boolean;
  projectileSpeed?: number;
  arcHalfAngleDeg?: number;
  skill: SkillDef;
}

export interface ElementDef {
  name: string;
  color: string;
  desc: string;
  burnDuration?: number;
  burnDpsRatio?: number;
  chillDuration?: number;
  slowPerStack?: number;
  freezeStacks?: number;
  freezeDuration?: number;
}

export interface ReactionDef {
  id: string;
  name: string;
  a: ElementId;
  b: ElementId;
  multiplier: number;
  color: string;
}

export type EnemyBehavior = 'chase' | 'ranged' | 'charger' | 'boss';

export interface EnemyDef {
  name: string;
  behavior: EnemyBehavior;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  exp: number;
  color: string;
  fireInterval?: number;
  projectileSpeed?: number;
  keepDistance?: number;
  chargeRange?: number;
  chargeWindup?: number;
  chargeSpeed?: number;
  chargeDuration?: number;
  chargeCooldown?: number;
  slamInterval?: number;
  slamRadius?: number;
  slamWindup?: number;
  slamDamage?: number;
  ringInterval?: number;
  ringBullets?: number;
  ringSpeed?: number;
  ringDamage?: number;
  summonInterval?: number;
  summonCount?: number;
}

export interface RoomDef {
  spawns: Record<string, number>;
  boss?: boolean;
}

export interface GateDef {
  name: string;
  rank: string;
  rooms: RoomDef[];
}

/** Chỉ số hero trong 1 run (đã cộng nâng cấp). */
export interface HeroStats {
  maxHp: number;
  atk: number;
  atkInterval: number;
  moveSpeed: number;
  range: number;
  critChance: number;
  critMult: number;
  projectiles: number;
  pierce: number;
  skillCdMult: number;
  elementPower: number;
  areaMult: number;
  primary: ElementId;
  secondary: ElementId | null;
}
