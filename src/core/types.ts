// Kiểu dữ liệu dùng chung. Không phụ thuộc Phaser -> port sang C# (Unity) gần như 1:1.

export type ElementId = 'fire' | 'ice' | 'lightning' | 'wind' | 'light' | 'dark';
export type RoleId = 'archer' | 'warrior' | 'guardian' | 'assassin' | 'mage' | 'summoner';
export type SlotId = 'weapon' | 'helmet' | 'armor' | 'gloves' | 'boots' | 'ring';
export type StatKey = 'str' | 'agi' | 'vit' | 'int' | 'sen';
export type Rng = () => number;

export interface AttackDef {
  type: 'projectile' | 'melee' | 'orb';
  speed?: number;
  radius?: number;
  explodeRadius?: number;
  arcHalfAngleDeg?: number;
}

export interface SkillDef {
  id: 'arrowRain' | 'whirlwind' | 'shieldBash' | 'shadowStrike' | 'meteor' | 'summon';
  name: string;
  cooldown: number;
  radius: number;
  damageRatio: number;
  delay: number;
  count?: number;
  life?: number;
  shieldPct?: number;
}

export interface UltimateDef {
  id: 'arrowStorm' | 'quake' | 'fortress' | 'deathDance' | 'meteorShower' | 'army';
  name: string;
  damageRatio: number;
  radius?: number;
  count?: number;
  duration?: number;
  pulses?: number;
  life?: number;
}

export interface PassiveDef {
  name: string;
  desc: string;
  atkSpeed?: number;
  maxHpPct?: number;
  damageReduction?: number;
  crit?: number;
  area?: number;
  minionDmg?: number;
  maxMinions?: number;
}

export interface RoleDef {
  name: string;
  desc: string;
  icon: string;
  maxHp: number;
  atk: number;
  atkInterval: number;
  moveSpeed: number;
  range: number;
  armor: number;
  crit?: number;
  attackWhileMoving: boolean;
  attack: AttackDef;
  skill: SkillDef;
  ultimate: UltimateDef;
  passive: PassiveDef;
}

export interface ElementDef {
  name: string;
  color: string;
  icon: string;
  desc: string;
  auraDuration: number;
  weakTo: ElementId;
  burnDpsRatio?: number;
  slowPerStack?: number;
  freezeStacks?: number;
  freezeDuration?: number;
  chainRatio?: number;
  chainRange?: number;
  knockback?: number;
  heroSpeed?: number;
  vulnerable?: number;
  healPerHitPct?: number;
  lifesteal?: number;
  weaken?: number;
}

export interface ReactionDef {
  id: string;
  name: string;
  a: ElementId | '*';
  b: ElementId | '*';
  multiplier: number;
  color: string;
  effect: 'none' | 'aoe' | 'spreadBurn' | 'tornado';
  aoeRadius?: number;
  aoeRatio?: number;
  knockback?: number;
  duration?: number;
}

export interface HybridDef {
  name: string;
  desc: string;
}

export type EnemyBehavior = 'chase' | 'ranged' | 'charger' | 'exploder' | 'boss';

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
  shots?: number;
  spreadDeg?: number;
  chargeRange?: number;
  chargeWindup?: number;
  chargeSpeed?: number;
  chargeDuration?: number;
  chargeCooldown?: number;
  explodeRange?: number;
  explodeWindup?: number;
  explodeRadius?: number;
  slamInterval?: number;
  slamRadius?: number;
  slamWindup?: number;
  slamDamage?: number;
  dashInterval?: number;
  dashSpeed?: number;
  ringInterval?: number;
  ringBullets?: number;
  ringSpeed?: number;
  ringDamage?: number;
  summonInterval?: number;
  summonCount?: number;
  summonKey?: string;
}

export interface GateDef {
  id: string;
  rank: string;
  name: string;
  element: ElementId | null;
  minLevel: number;
  rooms: number;
  baseCount: number;
  hpMult: number;
  atkMult: number;
  expMult: number;
  goldMult: number;
  itemTier: number;
  modifiers: number;
  pool: Record<string, number>;
  boss: string;
  floor: string;
  grid: string;
}

export interface ModifierDef {
  id: 'fast' | 'tough' | 'explode' | 'bullets' | 'horde';
  name: string;
  desc: string;
}

/** Chỉ số hero trong 1 run (đã cộng level, điểm stat, trang bị, nâng cấp). */
export interface HeroStats {
  role: RoleId;
  subRole: RoleId | null;
  hybridId: string | null;
  elements: ElementId[];
  thirdElement: ElementId | null;
  pureElement: boolean;
  ultimate: boolean;
  hybridUltimate: boolean;
  maxHp: number;
  atk: number;
  atkInterval: number;
  moveSpeed: number;
  range: number;
  armor: number;
  critChance: number;
  critMult: number;
  dodge: number;
  damageReduction: number;
  projectiles: number;
  pierce: number;
  skillCdMult: number;
  elementPower: number;
  elementDmg: number;
  elemTagDmg: Partial<Record<ElementId, number>>;
  areaMult: number;
  dmgMult: number;
  reactionDmg: number;
  minionDmg: number;
  maxMinions: number;
  lifesteal: number;
  ultChargeMult: number;
  shieldMult: number;
  thorns: number;
  executeBonus: number;
}

export interface ItemStat {
  stat: string;
  value: number;
}

export interface Item {
  id: number;
  slot: SlotId;
  name: string;
  rarity: number;
  tier: number;
  plus: number;
  main: ItemStat;
  subs: ItemStat[];
  elemTag: { element: ElementId; value: number } | null;
}

export interface DailyQuest {
  id: string;
  text: string;
  target: number;
  progress: number;
  claimed: boolean;
}

export interface SaveData {
  version: 1;
  role: RoleId;
  element: ElementId;
  level: number;
  exp: number;
  statPoints: number;
  stats: Record<StatKey, number>;
  rank: number;
  /** chỉ số cổng cao nhất đã hạ boss (-1 = chưa) */
  bossCleared: number;
  gold: number;
  secondElement: ElementId | null;
  subRole: RoleId | null;
  ascension: 'third' | 'pure' | null;
  thirdElement: ElementId | null;
  equipped: Partial<Record<SlotId, Item>>;
  inventory: Item[];
  daily: { date: string; quests: DailyQuest[]; rewardClaimed: boolean };
  hiddenDone: string[];
  title: string | null;
  totals: { kills: number; reactions: number; clears: number; bosses: number; runs: number };
  itemSeq: number;
}

export interface RunResult {
  gateId: string;
  win: boolean;
  kills: number;
  bossKills: number;
  reactions: number;
  ultimates: number;
  timeSec: number;
  bossNoHit: boolean;
  roomsCleared: number;
  modifiers: string[];
  /** EXP vĩnh viễn kiếm được từ quái (chưa gồm thưởng chinh phục) */
  expEarned: number;
  goldEarned: number;
}
