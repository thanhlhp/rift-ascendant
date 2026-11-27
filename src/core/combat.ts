// Logic combat thuần: sát thương, hiệu ứng nguyên tố, phản ứng nguyên tố.
import { ELEMENTS, REACTIONS } from './gameData';
import type { ElementId, ReactionDef, Rng } from './types';

export interface EnemyStatus {
  burnTime: number;
  burnDps: number;
  chillStacks: number;
  chillTime: number;
  frozenTime: number;
}

export function newStatus(): EnemyStatus {
  return { burnTime: 0, burnDps: 0, chillStacks: 0, chillTime: 0, frozenTime: 0 };
}

export interface HitInput {
  baseDamage: number;
  element: ElementId;
  critChance: number;
  critMult: number;
  elementPower: number;
  sourceAtk: number;
}

export interface HitResult {
  damage: number;
  crit: boolean;
  reaction: ReactionDef | null;
  froze: boolean;
}

function hasEffect(s: EnemyStatus, el: ElementId): boolean {
  if (el === 'fire') return s.burnTime > 0;
  if (el === 'ice') return s.chillStacks > 0 || s.frozenTime > 0;
  return false;
}

function clearEffect(s: EnemyStatus, el: ElementId): void {
  if (el === 'fire') {
    s.burnTime = 0;
    s.burnDps = 0;
  } else if (el === 'ice') {
    s.chillStacks = 0;
    s.chillTime = 0;
    s.frozenTime = 0;
  }
}

/** Tìm phản ứng: quái đang dính hiệu ứng nguyên tố X và bị đánh bằng nguyên tố Y. */
export function findReaction(s: EnemyStatus, hitElement: ElementId): ReactionDef | null {
  for (const r of REACTIONS) {
    if (hitElement === r.a && hasEffect(s, r.b)) return r;
    if (hitElement === r.b && hasEffect(s, r.a)) return r;
  }
  return null;
}

/** Gắn hiệu ứng nguyên tố. Trả về true nếu vừa đóng băng quái. */
export function applyElement(s: EnemyStatus, el: ElementId, power: number, sourceAtk: number): boolean {
  const def = ELEMENTS[el];
  if (el === 'fire') {
    s.burnTime = def.burnDuration ?? 3;
    s.burnDps = Math.max(s.burnDps, sourceAtk * (def.burnDpsRatio ?? 0.3) * power);
    return false;
  }
  if (el === 'ice') {
    if (s.frozenTime > 0) return false;
    s.chillStacks += 1;
    s.chillTime = def.chillDuration ?? 2.5;
    if (s.chillStacks >= (def.freezeStacks ?? 3)) {
      s.chillStacks = 0;
      s.chillTime = 0;
      s.frozenTime = (def.freezeDuration ?? 1.5) * power;
      return true;
    }
  }
  return false;
}

export function resolveHit(s: EnemyStatus, hit: HitInput, rng: Rng): HitResult {
  const crit = rng() < hit.critChance;
  let dmg = hit.baseDamage * (crit ? hit.critMult : 1);
  let froze = false;
  const reaction = findReaction(s, hit.element);
  if (reaction) {
    dmg *= reaction.multiplier;
    clearEffect(s, reaction.a);
    clearEffect(s, reaction.b);
  } else {
    froze = applyElement(s, hit.element, hit.elementPower, hit.sourceAtk);
  }
  return { damage: Math.max(1, Math.round(dmg)), crit, reaction, froze };
}

/** Cập nhật timer hiệu ứng. Trả về sát thương thiêu đốt trong khung hình này. */
export function tickStatus(s: EnemyStatus, dt: number): number {
  let burn = 0;
  if (s.burnTime > 0) {
    const t = Math.min(dt, s.burnTime);
    burn = s.burnDps * t;
    s.burnTime -= dt;
    if (s.burnTime <= 0) {
      s.burnTime = 0;
      s.burnDps = 0;
    }
  }
  if (s.chillTime > 0) {
    s.chillTime -= dt;
    if (s.chillTime <= 0) {
      s.chillTime = 0;
      s.chillStacks = 0;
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
