// Nâng cấp tạm thời trong run: mỗi lần lên cấp chọn 1 trong 3.
import { ELEMENTS, otherElement } from './gameData';
import type { HeroStats, RoleId, Rng } from './types';

export interface Upgrade {
  id: string;
  name: string;
  desc: (s: HeroStats) => string;
  max: number;
  roles?: RoleId[];
  available?: (s: HeroStats) => boolean;
  apply: (s: HeroStats) => void;
  /** Trả về lượng HP cần hồi ngay khi chọn (nếu có). */
  heal?: (s: HeroStats) => number;
}

export const DUAL_ELEMENT_ID = 'dualElement';
/** Cấp trong run mà lựa chọn Song Nguyên Tố chắc chắn xuất hiện (mô phỏng mốc level 35 của GDD). */
export const DUAL_ELEMENT_LEVEL = 3;

export const UPGRADES: Upgrade[] = [
  {
    id: DUAL_ELEMENT_ID,
    name: 'Song Nguyên Tố',
    desc: (s) =>
      `Thêm nguyên tố ${ELEMENTS[otherElement(s.primary)].name}. Đòn đánh luân phiên 2 nguyên tố → kích hoạt Tan Chảy (x1.8 dmg).`,
    max: 1,
    available: (s) => s.secondary === null,
    apply: (s) => {
      s.secondary = otherElement(s.primary);
    },
  },
  { id: 'atk', name: 'Sức Mạnh', desc: () => '+20% sát thương', max: 5, apply: (s) => { s.atk *= 1.2; } },
  {
    id: 'atkSpeed', name: 'Nhanh Nhẹn', desc: () => '+15% tốc đánh', max: 5,
    apply: (s) => { s.atkInterval /= 1.15; },
  },
  {
    id: 'crit', name: 'Điểm Yếu', desc: () => '+10% tỉ lệ chí mạng', max: 4,
    apply: (s) => { s.critChance += 0.1; },
  },
  {
    id: 'vit', name: 'Thể Lực', desc: () => '+25% máu tối đa và hồi 30% máu', max: 4,
    apply: (s) => { s.maxHp = Math.round(s.maxHp * 1.25); },
    heal: (s) => Math.round(s.maxHp * 0.3),
  },
  {
    id: 'speed', name: 'Bước Gió', desc: () => '+10% tốc chạy', max: 3,
    apply: (s) => { s.moveSpeed *= 1.1; },
  },
  {
    id: 'cdr', name: 'Tập Trung', desc: () => 'Hồi chiêu skill nhanh hơn 18%', max: 3,
    apply: (s) => { s.skillCdMult *= 0.82; },
  },
  {
    id: 'elemPower', name: 'Cộng Hưởng', desc: () => '+30% sức mạnh hiệu ứng nguyên tố', max: 3,
    apply: (s) => { s.elementPower *= 1.3; },
  },
  {
    id: 'multishot', name: 'Đa Tiễn', desc: () => '+1 mũi tên mỗi lần bắn', max: 3, roles: ['archer'],
    apply: (s) => { s.projectiles += 1; },
  },
  {
    id: 'pierce', name: 'Xuyên Giáp', desc: () => 'Mũi tên xuyên thêm 1 quái', max: 3, roles: ['archer'],
    apply: (s) => { s.pierce += 1; },
  },
  {
    id: 'area', name: 'Sải Kiếm', desc: () => '+20% tầm chém và vùng skill', max: 3, roles: ['warrior'],
    apply: (s) => { s.areaMult *= 1.2; s.range *= 1.1; },
  },
];

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function rollUpgrades(
  stats: HeroStats,
  owned: Record<string, number>,
  role: RoleId,
  runLevel: number,
  rng: Rng,
  count = 3,
): Upgrade[] {
  const pool = UPGRADES.filter(
    (u) =>
      (owned[u.id] ?? 0) < u.max &&
      (!u.roles || u.roles.includes(role)) &&
      (!u.available || u.available(stats)),
  );
  const result: Upgrade[] = [];
  const dual = pool.find((u) => u.id === DUAL_ELEMENT_ID);
  if (dual && runLevel >= DUAL_ELEMENT_LEVEL) result.push(dual);
  for (const u of shuffle(pool, rng)) {
    if (result.length >= count) break;
    if (u.id === DUAL_ELEMENT_ID) continue;
    result.push(u);
  }
  return result;
}
