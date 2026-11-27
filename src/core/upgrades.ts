// Nâng cấp tạm thời trong run (roguelite): mỗi lần lên cấp trong cổng chọn 1 trong 3.
import type { HeroStats, RoleId, Rng } from './types';

export interface Upgrade {
  id: string;
  name: string;
  desc: string;
  max: number;
  /** chỉ xuất hiện nếu hero có role chính hoặc role phụ trong danh sách */
  roles?: RoleId[];
  available?: (s: HeroStats) => boolean;
  apply: (s: HeroStats) => void;
  heal?: (s: HeroStats) => number;
}

const ranged: RoleId[] = ['archer', 'mage', 'summoner'];
const melee: RoleId[] = ['warrior', 'guardian', 'assassin'];

export const UPGRADES: Upgrade[] = [
  { id: 'atk', name: 'Sức Mạnh', desc: '+20% sát thương', max: 5, apply: (s) => { s.atk *= 1.2; } },
  { id: 'atkSpeed', name: 'Nhanh Nhẹn', desc: '+15% tốc đánh', max: 5, apply: (s) => { s.atkInterval /= 1.15; } },
  { id: 'crit', name: 'Điểm Yếu', desc: '+10% tỉ lệ chí mạng', max: 4, apply: (s) => { s.critChance = Math.min(0.9, s.critChance + 0.1); } },
  { id: 'critDmg', name: 'Đòn Hiểm', desc: '+40% sát thương chí mạng', max: 3, apply: (s) => { s.critMult += 0.4; } },
  {
    id: 'vit', name: 'Thể Lực', desc: '+25% máu tối đa và hồi 30% máu', max: 4,
    apply: (s) => { s.maxHp = Math.round(s.maxHp * 1.25); },
    heal: (s) => Math.round(s.maxHp * 0.3),
  },
  { id: 'heal', name: 'Bình Hồi Phục', desc: 'Hồi 50% máu ngay', max: 99, apply: () => {}, heal: (s) => Math.round(s.maxHp * 0.5) },
  { id: 'speed', name: 'Bước Gió', desc: '+10% tốc chạy', max: 3, apply: (s) => { s.moveSpeed *= 1.1; } },
  { id: 'cdr', name: 'Tập Trung', desc: 'Hồi chiêu skill nhanh hơn 18%', max: 3, apply: (s) => { s.skillCdMult *= 0.82; } },
  {
    id: 'elemPower', name: 'Cộng Hưởng', desc: '+30% sức mạnh hiệu ứng và +10% sát thương nguyên tố', max: 3,
    apply: (s) => { s.elementPower *= 1.3; s.elementDmg += 0.1; },
  },
  { id: 'lifesteal', name: 'Huyết Khế', desc: 'Hút 3% sát thương thành máu', max: 3, apply: (s) => { s.lifesteal += 0.03; } },
  { id: 'area', name: 'Bành Trướng', desc: '+15% vùng ảnh hưởng skill', max: 3, apply: (s) => { s.areaMult *= 1.15; } },
  { id: 'armor', name: 'Da Đá', desc: '+25 giáp', max: 4, apply: (s) => { s.armor += 25; } },
  {
    id: 'ultCharge', name: 'Tích Tụ', desc: 'Tối thượng nạp nhanh hơn 30%', max: 3,
    available: (s) => s.ultimate, apply: (s) => { s.ultChargeMult *= 1.3; },
  },
  {
    id: 'reaction', name: 'Xúc Tác', desc: '+25% sát thương phản ứng nguyên tố', max: 3,
    available: (s) => s.elements.length > 1 && !s.pureElement, apply: (s) => { s.reactionDmg += 0.25; },
  },
  { id: 'multishot', name: 'Đa Tiễn', desc: '+1 đạn mỗi lần bắn', max: 3, roles: ranged, apply: (s) => { s.projectiles += 1; } },
  { id: 'pierce', name: 'Xuyên Giáp', desc: 'Đạn xuyên thêm 1 quái', max: 3, roles: ['archer', 'summoner'], apply: (s) => { s.pierce += 1; } },
  { id: 'reach', name: 'Sải Kiếm', desc: '+20% tầm đánh cận chiến', max: 3, roles: melee, apply: (s) => { s.range *= 1.2; } },
  { id: 'thorns', name: 'Gai Phản', desc: 'Phản 60% sát thương nhận vào lên quái', max: 2, roles: ['guardian', 'warrior'], apply: (s) => { s.thorns += 0.6; } },
  { id: 'shield', name: 'Khiên Dày', desc: 'Khiên hấp thụ nhiều hơn 50%', max: 3, roles: ['guardian'], apply: (s) => { s.shieldMult *= 1.5; } },
  { id: 'execute', name: 'Kết Liễu', desc: '+60% sát thương lên quái dưới 30% máu', max: 2, roles: ['assassin', 'archer'], apply: (s) => { s.executeBonus += 0.6; } },
  { id: 'minions', name: 'Quân Số', desc: '+1 lính triệu hồi tối đa', max: 3, roles: ['summoner'], apply: (s) => { s.maxMinions += 1; } },
  { id: 'minionDmg', name: 'Lính Tinh Nhuệ', desc: '+35% sát thương lính', max: 3, roles: ['summoner'], apply: (s) => { s.minionDmg += 0.35; } },
];

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function rollUpgrades(stats: HeroStats, owned: Record<string, number>, rng: Rng, count = 3): Upgrade[] {
  const roles = [stats.role, ...(stats.subRole ? [stats.subRole] : [])];
  const pool = UPGRADES.filter(
    (u) =>
      (owned[u.id] ?? 0) < u.max &&
      (!u.roles || u.roles.some((r) => roles.includes(r))) &&
      (!u.available || u.available(stats)),
  );
  // ưu tiên nâng cấp theo role (x2 trọng số)
  const weighted = pool.flatMap((u) => (u.roles ? [u, u] : [u]));
  const out: Upgrade[] = [];
  for (const u of shuffle(weighted, rng)) {
    if (out.length >= count) break;
    if (!out.includes(u)) out.push(u);
  }
  return out;
}
