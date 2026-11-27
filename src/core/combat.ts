// Logic combat thuần: sát thương, hiệu ứng nguyên tố, phản ứng nguyên tố.
import { ELEMENTS, REACTIONS } from './gameData';
import type { ElementId, ReactionDef, Rng } from './types';

export interface EnemyStatus {
  auras: Partial<Record<ElementId, number>>;
  burnDps: number;
  chillStacks: number;
  frozenTime: number;
}

export function newStatus(): EnemyStatus {
  return { auras: {}, burnDps: 0, chillStacks: 0, frozenTime: 0 };
}

export function hasAura(s: EnemyStatus, el: ElementId): boolean {
  if (el === 'ice') return s.chillStacks > 0 || s.frozenTime > 0;
  return (s.auras[el] ?? 0) > 0;
}

export function activeAuras(s: EnemyStatus): ElementId[] {
  return (Object.keys(ELEMENTS) as ElementId[]).filter((e) => hasAura(s, e));
}

function clearAura(s: EnemyStatus, el: ElementId): void {
  s.auras[el] = 0;
  if (el === 'fire') s.burnDps = 0;
  if (el === 'ice') {
    s.chillStacks = 0;
    s.frozenTime = 0;
  }
}

/** Phản ứng: quái đang mang aura nguyên tố X và bị đánh bằng nguyên tố Y khác X. */
export function findReaction(s: EnemyStatus, hit: ElementId): { def: ReactionDef; other: ElementId } | null {
  const others = activeAuras(s).filter((e) => e !== hit);
  if (others.length === 0) return null;
  for (const r of REACTIONS) {
    if (r.a === '*') continue;
    if (hit === r.a && others.includes(r.b as ElementId)) return { def: r, other: r.b as ElementId };
    if (hit === r.b && others.includes(r.a as ElementId)) return { def: r, other: r.a as ElementId };
  }
  const generic = REACTIONS.find((r) => r.a === '*');
  return generic ? { def: generic, other: others[0] } : null;
}

/** Gắn aura nguyên tố. Trả về true nếu vừa đóng băng quái. */
export function applyElement(s: EnemyStatus, el: ElementId, power: number, sourceAtk: number): boolean {
  const def = ELEMENTS[el];
  if (el === 'ice') {
    if (s.frozenTime > 0) return false;
    s.chillStacks += 1;
    s.auras.ice = def.auraDuration;
    if (s.chillStacks >= (def.freezeStacks ?? 3)) {
      s.chillStacks = 0;
      s.auras.ice = 0;
      s.frozenTime = (def.freezeDuration ?? 1.5) * Math.min(power, 2);
      return true;
    }
    return false;
  }
  s.auras[el] = def.auraDuration;
  if (el === 'fire') s.burnDps = Math.max(s.burnDps, sourceAtk * (def.burnDpsRatio ?? 0.3) * power);
  return false;
}

export interface HitInput {
  baseDamage: number;
  element: ElementId;
  critChance: number;
  critMult: number;
  elementPower: number;
  sourceAtk: number;
  /** nhân sát thương chung: dmgMult, bonus nguyên tố, kháng/yếu của quái */
  multiplier: number;
  allowReaction: boolean;
  reactionBonus: number;
}

export interface HitResult {
  damage: number;
  crit: boolean;
  reaction: ReactionDef | null;
  reactionOther: ElementId | null;
  froze: boolean;
}

export function resolveHit(s: EnemyStatus, hit: HitInput, rng: Rng): HitResult {
  const crit = rng() < hit.critChance;
  let dmg = hit.baseDamage * hit.multiplier * (crit ? hit.critMult : 1);
  if (hasAura(s, 'light')) dmg *= 1 + (ELEMENTS.light.vulnerable ?? 0.15);
  let froze = false;
  const found = hit.allowReaction ? findReaction(s, hit.element) : null;
  if (found) {
    dmg *= found.def.multiplier * (1 + hit.reactionBonus);
    clearAura(s, hit.element);
    clearAura(s, found.other);
  } else {
    froze = applyElement(s, hit.element, hit.elementPower, hit.sourceAtk);
  }
  return { damage: Math.max(1, Math.round(dmg)), crit, reaction: found?.def ?? null, reactionOther: found?.other ?? null, froze };
}

/** Cập nhật timer hiệu ứng. Trả về sát thương thiêu đốt trong khung hình này. */
export function tickStatus(s: EnemyStatus, dt: number): number {
  let burn = 0;
  for (const k of Object.keys(s.auras) as ElementId[]) {
    const t = s.auras[k] ?? 0;
    if (t <= 0) continue;
    if (k === 'fire') burn = s.burnDps * Math.min(dt, t);
    s.auras[k] = t - dt;
    if ((s.auras[k] ?? 0) <= 0) {
      s.auras[k] = 0;
      if (k === 'fire') s.burnDps = 0;
      if (k === 'ice') s.chillStacks = 0;
    }
  }
  if (s.frozenTime > 0) s.frozenTime = Math.max(0, s.frozenTime - dt);
  return burn;
}

/** Hệ số tốc độ di chuyển/hành động của quái (0 = đóng băng). */
export function speedMultiplier(s: EnemyStatus): number {
  if (s.frozenTime > 0) return 0;
  const slow = ELEMENTS.ice.slowPerStack ?? 0.18;
  return Math.max(0.3, 1 - slow * s.chillStacks);
}

/** Hệ số sát thương quái gây ra (bị Ám làm yếu). */
export function enemyDamageMultiplier(s: EnemyStatus): number {
  return hasAura(s, 'dark') ? 1 - (ELEMENTS.dark.weaken ?? 0.2) : 1;
}

/** Kháng/yếu theo nguyên tố của cổng: cùng nguyên tố -50%, nguyên tố khắc +50%. */
export function affinityMultiplier(gateElement: ElementId | null, hit: ElementId): number {
  if (!gateElement) return 1;
  if (hit === gateElement) return 0.5;
  if (ELEMENTS[gateElement].weakTo === hit) return 1.5;
  return 1;
}

/** Giảm sát thương từ giáp. */
export function armorReduction(armor: number): number {
  return armor / (armor + 150);
}
