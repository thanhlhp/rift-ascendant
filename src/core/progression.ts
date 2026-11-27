// Công thức EXP và chỉ số khởi đầu.
import { ROLES } from './gameData';
import type { ElementId, HeroStats, RoleId } from './types';

/** EXP lên cấp trong 1 run (roguelite, reset mỗi lần vào cổng). */
export function runExpToNext(level: number): number {
  return Math.round(5 + level * 4);
}

/** EXP lên cấp vĩnh viễn theo GDD: EXP_next = 100 * L^1.6 (chưa dùng trong prototype). */
export function metaExpToNext(level: number): number {
  return Math.round(100 * Math.pow(level, 1.6));
}

export function createHeroStats(role: RoleId, element: ElementId): HeroStats {
  const r = ROLES[role];
  return {
    maxHp: r.maxHp,
    atk: r.atk,
    atkInterval: r.atkInterval,
    moveSpeed: r.moveSpeed,
    range: r.range,
    critChance: 0.08,
    critMult: 1.8,
    projectiles: 1,
    pierce: 0,
    skillCdMult: 1,
    elementPower: 1,
    areaMult: 1,
    primary: element,
    secondary: null,
  };
}
