// Level vĩnh viễn, điểm stat, mốc tiến hoá, hạng thợ săn, tính chỉ số hero.
import questsJson from '../data/quests.json';
import { ELEMENTS, GATES, ROLES, hybridKey } from './gameData';
import { sumEquipment } from './items';
import type { EnemyDef, GateDef, HeroStats, SaveData, StatKey } from './types';

export const MAX_LEVEL = 100;
export const POINTS_PER_LEVEL = 5;

export const STAT_INFO: Record<StatKey, { name: string; desc: string }> = {
  str: { name: 'Sức Mạnh', desc: '+2 ATK' },
  agi: { name: 'Nhanh Nhẹn', desc: '+0.3% tốc đánh, +0.2% chí mạng, +0.2% tốc chạy' },
  vit: { name: 'Thể Lực', desc: '+20 máu, +0.5 giáp' },
  int: { name: 'Trí Lực', desc: '+1% sát thương nguyên tố, +0.5% sức mạnh hiệu ứng' },
  sen: { name: 'Cảm Quan', desc: '+0.5% né, +1% tỉ lệ rơi đồ hiếm và vàng' },
};
export const STAT_KEYS = Object.keys(STAT_INFO) as StatKey[];

export interface Milestone {
  level: number;
  id: 'ultimate' | 'dualElement' | 'subRole' | 'hybridUlt' | 'ascend';
  name: string;
  desc: string;
}

export const MILESTONES: Milestone[] = [
  { level: 20, id: 'ultimate', name: 'Thức Tỉnh', desc: 'Mở skill tối thượng (nạp bằng sát thương gây ra, tự kích hoạt khi đầy).' },
  { level: 35, id: 'dualElement', name: 'Song Nguyên Tố', desc: 'Chọn nguyên tố thứ 2. Đòn đánh luân phiên 2 nguyên tố → tự kích phản ứng.' },
  { level: 50, id: 'subRole', name: 'Song Hệ', desc: 'Chọn role phụ: học skill + bị động của role đó, mở class lai.' },
  { level: 75, id: 'hybridUlt', name: 'Hợp Nhất', desc: 'Tối thượng mạnh hơn 50% và đánh bằng cả 2 nguyên tố.' },
  { level: 90, id: 'ascend', name: 'Thăng Hoa', desc: 'Chọn: nguyên tố thứ 3 (bị động, mỗi đòn thứ 3) hoặc Thuần Nguyên Tố (+30% sát thương, không phản ứng).' },
];

export function metaExpToNext(level: number): number {
  return Math.round(100 * Math.pow(level, 1.6));
}

export function killExp(def: EnemyDef, gate: GateDef): number {
  return Math.round(def.exp * gate.expMult * 25);
}

export function clearExp(gate: GateDef): number {
  return Math.round(600 * gate.expMult);
}

/** Cộng EXP, trả về số level tăng. */
export function addExp(save: SaveData, amount: number): number {
  let gained = 0;
  save.exp += amount;
  while (save.level < MAX_LEVEL && save.exp >= metaExpToNext(save.level)) {
    save.exp -= metaExpToNext(save.level);
    save.level++;
    save.statPoints += POINTS_PER_LEVEL;
    gained++;
  }
  if (save.level >= MAX_LEVEL) save.exp = 0;
  return gained;
}

export function hasMilestone(save: SaveData, id: Milestone['id']): boolean {
  const m = MILESTONES.find((x) => x.id === id);
  return !!m && save.level >= m.level;
}

/** Các mốc đã đủ level nhưng người chơi chưa chọn. */
export function pendingChoices(save: SaveData): Milestone['id'][] {
  const out: Milestone['id'][] = [];
  if (hasMilestone(save, 'dualElement') && !save.secondElement) out.push('dualElement');
  if (hasMilestone(save, 'subRole') && !save.subRole) out.push('subRole');
  if (hasMilestone(save, 'ascend') && !save.ascension) out.push('ascend');
  return out;
}

export function rankName(rank: number): string {
  return GATES[Math.min(rank, GATES.length - 1)].rank;
}

/** Cổng mở theo hạng thợ săn. */
export function gateUnlocked(save: SaveData, gateIndex: number): boolean {
  return gateIndex <= save.rank;
}

/** Thi Thăng Hạng: đã hạ boss cổng đúng hạng hiện tại + đủ level của cổng tiếp theo. */
export function promotionStatus(save: SaveData): { canPromote: boolean; nextGate: GateDef | null; needBoss: boolean } {
  const next = GATES[save.rank + 1] ?? null;
  const needBoss = save.bossCleared < save.rank;
  return { canPromote: !!next && !needBoss && save.level >= next.minLevel, nextGate: next, needBoss };
}

/** Thăng hạng nếu đủ điều kiện (có thể lên nhiều hạng một lúc). Trả về hạng mới hoặc null. */
export function tryPromote(save: SaveData): string | null {
  let promoted: string | null = null;
  for (;;) {
    const p = promotionStatus(save);
    if (!p.canPromote || !p.nextGate) break;
    save.rank++;
    promoted = p.nextGate.rank;
  }
  return promoted;
}

interface TitleBonus { dmg?: number; reactionDmg?: number; atkPct?: number; atkSpeed?: number; speed?: number; hpPct?: number }

export function titleBonus(save: SaveData): TitleBonus {
  if (!save.title) return {};
  const h = questsJson.hidden.find((x) => x.id === save.title);
  return (h?.bonus ?? {}) as TitleBonus;
}

/** Tính chỉ số hero cho 1 run từ save. */
export function computeHeroStats(save: SaveData): HeroStats {
  const r = ROLES[save.role];
  const sub = save.subRole ? ROLES[save.subRole] : null;
  const p = save.stats;
  const L = save.level;
  const eq = sumEquipment(save.equipped);
  const e = eq.stats;
  const tb = titleBonus(save);

  const elements = [save.element];
  if (save.secondElement) elements.push(save.secondElement);
  const pure = save.ascension === 'pure';

  let maxHp = r.maxHp + (L - 1) * 4 + p.vit * 20 + (e.hp ?? 0);
  let atk = r.atk + (L - 1) * 0.6 + p.str * 2 + (e.atk ?? 0);
  let atkSpeed = Math.min(1, p.agi * 0.003) + (e.atkSpeed ?? 0) + (tb.atkSpeed ?? 0);
  let crit = 0.08 + (r.crit ?? 0) + p.agi * 0.002 + (e.crit ?? 0);
  let speed = Math.min(0.4, p.agi * 0.002) + (e.speed ?? 0) + (tb.speed ?? 0);
  let dr = 0;
  let area = 1;
  let minionDmg = 0;
  let maxMinions = 4;

  const passives = [r.passive, ...(sub ? [sub.passive] : [])];
  for (const ps of passives) {
    atkSpeed += ps.atkSpeed ?? 0;
    maxHp *= 1 + (ps.maxHpPct ?? 0);
    dr += ps.damageReduction ?? 0;
    crit += ps.crit ?? 0;
    area += ps.area ?? 0;
    minionDmg += ps.minionDmg ?? 0;
    maxMinions += ps.maxMinions ?? 0;
  }
  if (elements.includes('wind')) speed += ELEMENTS.wind.heroSpeed ?? 0.1;
  maxHp *= 1 + (tb.hpPct ?? 0);
  atk *= 1 + (tb.atkPct ?? 0);

  return {
    role: save.role,
    subRole: save.subRole,
    hybridId: hybridKey(save.role, save.subRole),
    elements,
    thirdElement: save.ascension === 'third' ? save.thirdElement : null,
    pureElement: pure,
    ultimate: hasMilestone(save, 'ultimate'),
    hybridUltimate: hasMilestone(save, 'hybridUlt'),
    maxHp: Math.round(maxHp),
    atk,
    atkInterval: r.atkInterval / (1 + atkSpeed),
    moveSpeed: r.moveSpeed * (1 + speed),
    range: r.range,
    armor: r.armor + p.vit * 0.5 + (e.armor ?? 0),
    critChance: Math.min(0.85, crit),
    critMult: 1.8 + (e.critDmg ?? 0),
    dodge: Math.min(0.4, p.sen * 0.005 + (e.dodge ?? 0)),
    damageReduction: Math.min(0.6, dr),
    projectiles: 1,
    pierce: 0,
    skillCdMult: 1,
    elementPower: 1 + p.int * 0.005,
    elementDmg: p.int * 0.01 + (e.elemDmg ?? 0),
    elemTagDmg: eq.elemTags,
    areaMult: area,
    dmgMult: 1 + (tb.dmg ?? 0) + (pure ? 0.3 : 0),
    reactionDmg: tb.reactionDmg ?? 0,
    minionDmg,
    maxMinions,
    lifesteal: 0,
    ultChargeMult: 1,
    shieldMult: 1,
    thorns: 0,
    executeBonus: 0,
  };
}

/** Lực chiến tham khảo hiển thị ở hub. */
export function powerScore(s: HeroStats): number {
  const dps = (s.atk / s.atkInterval) * (1 + s.critChance * (s.critMult - 1)) * s.dmgMult * (1 + s.elementDmg);
  const ehp = s.maxHp / (1 - Math.min(0.9, s.damageReduction + s.armor / (s.armor + 150))) / (1 - s.dodge);
  return Math.round(dps * 6 + ehp * 0.8);
}

/** EXP lên cấp trong 1 run (roguelite, reset mỗi lần vào cổng). */
export function runExpToNext(level: number): number {
  return Math.round(5 + level * 4);
}
