// Lưu tiến trình vào localStorage. Khi port sang Unity: JSON mã hoá trong persistentDataPath hoặc cloud save.
import type { ElementId, RoleId, SaveData } from './types';

const KEY = 'riftAscendant.save.v1';

export function newSave(role: RoleId, element: ElementId): SaveData {
  return {
    version: 1,
    role,
    element,
    level: 1,
    exp: 0,
    statPoints: 0,
    stats: { str: 0, agi: 0, vit: 0, int: 0, sen: 0 },
    rank: 0,
    bossCleared: -1,
    gold: 0,
    secondElement: null,
    subRole: null,
    ascension: null,
    thirdElement: null,
    equipped: {},
    inventory: [],
    daily: { date: '', quests: [], rewardClaimed: false },
    hiddenDone: [],
    title: null,
    totals: { kills: 0, reactions: 0, clears: 0, bosses: 0, runs: 0 },
    itemSeq: 1,
  };
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SaveData;
    if (data.version !== 1) return null;
    data.bossCleared ??= -1;
    return data;
  } catch {
    return null;
  }
}

export function writeSave(save: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // bộ nhớ trình duyệt không khả dụng: bỏ qua, game vẫn chạy trong phiên này
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // bỏ qua
  }
}
