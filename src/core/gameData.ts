// Nạp data JSON và gán kiểu. Khi port sang Unity: import các file JSON này thành ScriptableObject.
import rolesJson from '../data/roles.json';
import elementsJson from '../data/elements.json';
import reactionsJson from '../data/reactions.json';
import hybridsJson from '../data/hybrids.json';
import enemiesJson from '../data/enemies.json';
import gatesJson from '../data/gate.json';
import modifiersJson from '../data/modifiers.json';
import type {
  ElementDef, ElementId, EnemyDef, GateDef, HybridDef, ModifierDef, ReactionDef, RoleDef, RoleId,
} from './types';

export const ROLES = rolesJson as unknown as Record<RoleId, RoleDef>;
export const ELEMENTS = elementsJson as unknown as Record<ElementId, ElementDef>;
export const REACTIONS = reactionsJson as unknown as ReactionDef[];
export const HYBRIDS = hybridsJson as unknown as Record<string, HybridDef>;
export const ENEMIES = enemiesJson as unknown as Record<string, EnemyDef>;
export const GATES = gatesJson as unknown as GateDef[];
export const MODIFIERS = modifiersJson as unknown as ModifierDef[];

export const ROLE_IDS = Object.keys(ROLES) as RoleId[];
export const ELEMENT_IDS = Object.keys(ELEMENTS) as ElementId[];
export const RANKS = GATES.map((g) => g.rank);

export function gateById(id: string): GateDef {
  return GATES.find((g) => g.id === id) ?? GATES[0];
}

/** Tìm class lai đặc biệt cho cặp role (không phân biệt thứ tự). */
export function hybridKey(a: RoleId, b: RoleId | null): string | null {
  if (!b) return null;
  if (HYBRIDS[`${a}+${b}`]) return `${a}+${b}`;
  if (HYBRIDS[`${b}+${a}`]) return `${b}+${a}`;
  return null;
}

export function className(main: RoleId, sub: RoleId | null): string {
  const key = hybridKey(main, sub);
  if (key) return HYBRIDS[key].name;
  if (sub) return `${ROLES[main].name} / ${ROLES[sub].name}`;
  return ROLES[main].name;
}
