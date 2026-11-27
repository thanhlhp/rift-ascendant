// Áp kết quả 1 lần vào cổng lên save: EXP, vàng, đồ rơi, thăng hạng, nhiệm vụ.
import { GATES, gateById } from './gameData';
import { generateItem } from './items';
import { addExp, clearExp, promotionStatus, tryPromote } from './progression';
import { applyRunToQuests } from './quests';
import type { Item, Rng, RunResult, SaveData } from './types';

export interface RunSummary {
  exp: number;
  levelsGained: number;
  gold: number;
  items: Item[];
  promotedTo: string | null;
  promotionBlocked: string | null;
  titles: string[];
}

export const INVENTORY_LIMIT = 60;

export function applyRun(save: SaveData, r: RunResult, rng: Rng): RunSummary {
  const gate = gateById(r.gateId);
  const gateIndex = GATES.indexOf(gate);
  const modBonus = 1 + 0.2 * r.modifiers.length;
  const dropBonus = save.stats.sen * 0.01;

  let exp = r.expEarned;
  let gold = r.goldEarned;
  if (r.win) {
    exp += clearExp(gate);
    gold += Math.round(120 * gate.goldMult);
  }
  exp = Math.round(exp * modBonus);
  gold = Math.round(gold * modBonus * (1 + dropBonus));

  save.totals.kills += r.kills;
  save.totals.reactions += r.reactions;
  save.totals.bosses += r.bossKills;
  save.totals.runs += 1;
  if (r.win) save.totals.clears += 1;

  const levelsGained = addExp(save, exp);
  save.gold += gold;

  // đồ rơi: mỗi phòng đã dọn có 35% rơi 1 món, boss chắc chắn 2 món
  const items: Item[] = [];
  const drops = Array.from({ length: r.roomsCleared }).filter(() => rng() < 0.35 + dropBonus).length + (r.bossKills > 0 ? 2 : 0);
  for (let i = 0; i < drops; i++) {
    if (save.inventory.length >= INVENTORY_LIMIT) break;
    const it = generateItem(save.itemSeq++, gate.itemTier, rng, dropBonus + 0.1 * r.modifiers.length);
    save.inventory.push(it);
    items.push(it);
  }

  // Thi Thăng Hạng: hạ boss của cổng đúng hạng hiện tại
  if (r.bossKills > 0) save.bossCleared = Math.max(save.bossCleared, gateIndex);
  const promotedTo = tryPromote(save);
  let promotionBlocked: string | null = null;
  const p = promotionStatus(save);
  if (!promotedTo && r.win && gateIndex === save.rank && p.nextGate && !p.needBoss) {
    promotionBlocked = `Đã qua Thi Thăng Hạng. Đạt level ${p.nextGate.minLevel} để lên hạng ${p.nextGate.rank}.`;
  }

  const titles = applyRunToQuests(save, r);
  return { exp, levelsGained, gold, items, promotedTo, promotionBlocked, titles };
}
