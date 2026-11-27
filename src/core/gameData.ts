// Nạp data JSON và gán kiểu. Khi port sang Unity: import các file JSON này thành ScriptableObject.
import rolesJson from '../data/roles.json';
import elementsJson from '../data/elements.json';
import reactionsJson from '../data/reactions.json';
import enemiesJson from '../data/enemies.json';
import gateJson from '../data/gate.json';
import type { ElementDef, ElementId, EnemyDef, GateDef, ReactionDef, RoleDef, RoleId } from './types';

export const ROLES = rolesJson as unknown as Record<RoleId, RoleDef>;
export const ELEMENTS = elementsJson as unknown as Record<ElementId, ElementDef>;
export const REACTIONS = reactionsJson as unknown as ReactionDef[];
export const ENEMIES = enemiesJson as unknown as Record<string, EnemyDef>;
export const GATE = gateJson as unknown as GateDef;

export const ROLE_IDS = Object.keys(ROLES) as RoleId[];
export const ELEMENT_IDS = Object.keys(ELEMENTS) as ElementId[];

export function otherElement(e: ElementId): ElementId {
  return ELEMENT_IDS.find((x) => x !== e) ?? e;
}
