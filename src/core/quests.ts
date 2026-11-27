// Nhiệm vụ Codex: hằng ngày + ẩn (danh hiệu).
import questsJson from '../data/quests.json';
import { hasMilestone } from './progression';
import type { DailyQuest, Rng, RunResult, SaveData } from './types';

interface DailyTemplate { id: string; text: string; min: number; max: number; goldPer: number; needsDual?: boolean; needsUltimate?: boolean }
export interface HiddenQuest { id: string; text: string; title: string; bonusText: string }

export const DAILY_TEMPLATES = questsJson.daily as DailyTemplate[];
export const HIDDEN_QUESTS = questsJson.hidden as HiddenQuest[];
export const DAILY_REWARD = questsJson.dailyReward;

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function rollDaily(save: SaveData, rng: Rng): DailyQuest[] {
  const pool = DAILY_TEMPLATES.filter(
    (t) => (!t.needsDual || !!save.secondElement) && (!t.needsUltimate || hasMilestone(save, 'ultimate')),
  );
  const shuffled = pool.slice().sort(() => rng() - 0.5).slice(0, 3);
  return shuffled.map((t) => {
    const n = Math.round(t.min + rng() * (t.max - t.min));
    return { id: t.id, text: t.text.replace('{n}', String(n)), target: n, progress: 0, claimed: false };
  });
}

/** Làm mới nhiệm vụ nếu sang ngày mới. */
export function ensureDaily(save: SaveData, rng: Rng): void {
  const key = todayKey();
  if (save.daily.date !== key) {
    save.daily = { date: key, quests: rollDaily(save, rng), rewardClaimed: false };
  }
}

export function questGold(q: DailyQuest): number {
  const t = DAILY_TEMPLATES.find((x) => x.id === q.id);
  return Math.round((t?.goldPer ?? 1) * q.target);
}

/** Cập nhật tiến độ sau 1 run. Trả về danh sách danh hiệu mới mở. */
export function applyRunToQuests(save: SaveData, r: RunResult): string[] {
  const add: Record<string, number> = {
    kill: r.kills,
    clear: r.win ? 1 : 0,
    boss: r.bossKills,
    reaction: r.reactions,
    ultimate: r.ultimates,
  };
  for (const q of save.daily.quests) q.progress = Math.min(q.target, q.progress + (add[q.id] ?? 0));

  const unlocked: string[] = [];
  const done = (id: string) => {
    if (!save.hiddenDone.includes(id)) {
      save.hiddenDone.push(id);
      unlocked.push(id);
    }
  };
  if (r.bossNoHit && r.bossKills > 0) done('untouchable');
  if (save.totals.reactions >= 200) done('elementalist');
  if (save.totals.kills >= 1000) done('slayer');
  if (r.win && r.timeSec < 60) done('speedrun');
  if (r.win && r.gateId === 'S') done('sRank');
  return unlocked;
}
