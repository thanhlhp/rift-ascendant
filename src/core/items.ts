// Trang bị: sinh đồ ngẫu nhiên, tính chỉ số, nâng cấp, phân giải.
import itemsJson from '../data/items.json';
import { ELEMENTS } from './gameData';
import type { ElementId, Item, ItemStat, Rng, SlotId } from './types';

interface SlotDef { name: string; icon: string; main: string; base: number }
interface RarityDef { name: string; color: string; mult: number; subs: number; elemChance: number }

export const SLOTS = itemsJson.slots as Record<SlotId, SlotDef>;
export const SLOT_IDS = Object.keys(SLOTS) as SlotId[];
export const RARITIES = itemsJson.rarities as RarityDef[];
export const STAT_NAMES = itemsJson.statNames as Record<string, string>;
const SUB_POOL = itemsJson.subPool as Record<string, number>;
const NAMES = itemsJson.names as Record<SlotId, string[]>;

const PCT_STATS = new Set(['crit', 'speed', 'elemDmg', 'atkSpeed', 'critDmg', 'dodge']);

function pick<T>(arr: T[], rng: Rng): T {
  return arr[Math.floor(rng() * arr.length)];
}

/** Hệ số sức mạnh theo bậc cổng (E=1 ... S=6). */
function tierScale(tier: number, stat: string): number {
  if (PCT_STATS.has(stat)) return 1 + (tier - 1) * 0.35;
  return Math.pow(tier, 1.7);
}

export function rollRarity(tier: number, rng: Rng, bonus = 0): number {
  const weights = [50, 30, 14, 5, 1].map((w, r) => w * (1 + (tier - 1) * 0.35 * r) * (r > 0 ? 1 + bonus : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let r = 0; r < weights.length; r++) {
    roll -= weights[r];
    if (roll <= 0) return r;
  }
  return 0;
}

export function generateItem(id: number, tier: number, rng: Rng, rarityBonus = 0, slot?: SlotId): Item {
  const s = slot ?? pick(SLOT_IDS, rng);
  const def = SLOTS[s];
  const rarity = rollRarity(tier, rng, rarityBonus);
  const rd = RARITIES[rarity];
  const mainVal = def.base * tierScale(tier, def.main) * rd.mult * (0.9 + rng() * 0.2);
  const subs: ItemStat[] = [];
  const keys = Object.keys(SUB_POOL).filter((k) => k !== def.main);
  for (let i = 0; i < rd.subs; i++) {
    const k = pick(keys, rng);
    const v = SUB_POOL[k] * tierScale(tier, k) * (0.7 + rng() * 0.6);
    const existing = subs.find((x) => x.stat === k);
    if (existing) existing.value += v;
    else subs.push({ stat: k, value: v });
  }
  let elemTag: Item['elemTag'] = null;
  if (rng() < rd.elemChance) {
    const els = Object.keys(ELEMENTS) as ElementId[];
    elemTag = { element: pick(els, rng), value: 0.08 + 0.03 * rarity + 0.02 * tier };
  }
  const prefix = elemTag ? ` ${ELEMENTS[elemTag.element].name}` : '';
  return {
    id, slot: s, name: `${pick(NAMES[s], rng)}${prefix}`, rarity, tier, plus: 0,
    main: { stat: def.main, value: mainVal }, subs, elemTag,
  };
}

/** Giá trị chỉ số chính sau khi cường hoá (+10% mỗi cấp). */
export function mainValue(item: Item): number {
  return item.main.value * (1 + 0.1 * item.plus);
}

export function formatStat(stat: string, value: number): string {
  const name = STAT_NAMES[stat] ?? stat;
  if (PCT_STATS.has(stat)) return `+${(value * 100).toFixed(1)}% ${name}`;
  return `+${Math.round(value)} ${name}`;
}

export function upgradeCost(item: Item): number {
  return Math.round(40 * item.tier * (item.plus + 1) * (item.rarity + 1));
}

export const MAX_PLUS = 10;

export function salvageValue(item: Item): number {
  return Math.round(15 * item.tier * (item.rarity + 1) * (1 + item.plus * 0.5));
}

/** Điểm so sánh để tự trang bị đồ tốt nhất. */
export function itemScore(item: Item): number {
  const weights: Record<string, number> = { atk: 4, hp: 0.4, armor: 1, crit: 250, speed: 120, elemDmg: 200, atkSpeed: 250, critDmg: 80, dodge: 250 };
  let score = mainValue(item) * (weights[item.main.stat] ?? 1);
  for (const s of item.subs) score += s.value * (weights[s.stat] ?? 1);
  if (item.elemTag) score += item.elemTag.value * 150;
  return score;
}

/** Cộng dồn chỉ số từ tất cả đồ đang mặc. */
export function sumEquipment(equipped: Partial<Record<SlotId, Item>>): { stats: Record<string, number>; elemTags: Partial<Record<ElementId, number>> } {
  const stats: Record<string, number> = {};
  const elemTags: Partial<Record<ElementId, number>> = {};
  for (const item of Object.values(equipped)) {
    if (!item) continue;
    stats[item.main.stat] = (stats[item.main.stat] ?? 0) + mainValue(item);
    for (const s of item.subs) stats[s.stat] = (stats[s.stat] ?? 0) + s.value;
    if (item.elemTag) elemTags[item.elemTag.element] = (elemTags[item.elemTag.element] ?? 0) + item.elemTag.value;
  }
  return { stats, elemTags };
}
