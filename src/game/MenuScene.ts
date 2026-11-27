import Phaser from 'phaser';
import { ELEMENTS, GATE, ROLES } from '../core/gameData';
import type { ElementId, RoleId } from '../core/types';
import { DUAL_ELEMENT_LEVEL } from '../core/upgrades';
import { FONT, GAME_W } from './layout';
import { makeButton, type Button } from './ui';

const LOCKED_ELEMENTS = ['Lôi', 'Phong', 'Quang', 'Ám'];
const LOCKED_ROLES = ['Hộ Vệ', 'Sát Thủ', 'Pháp Sư', 'Triệu Hồi Sư'];

export class MenuScene extends Phaser.Scene {
  private role: RoleId = 'archer';
  private element: ElementId = 'fire';
  private roleButtons: Partial<Record<RoleId, Button>> = {};
  private elementButtons: Partial<Record<ElementId, Button>> = {};
  private info!: Phaser.GameObjects.Text;

  constructor() {
    super('Menu');
  }

  create(): void {
    const cx = GAME_W / 2;
    this.add.text(cx, 70, 'RIFT ASCENDANT', { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '44px', color: '#7fd0ff', fontStyle: 'bold' }).setOrigin(0.5);
    this.add.text(cx, 115, 'Prototype web · ' + GATE.name, { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '18px', color: '#8aa0bf' }).setOrigin(0.5);

    this.add.text(cx, 175, '[ CODEX ] Chọn role gốc', { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '22px', color: '#e8f3ff' }).setOrigin(0.5);
    (['archer', 'warrior'] as RoleId[]).forEach((id, i) => {
      this.roleButtons[id] = makeButton(this, cx - 125 + i * 250, 230, ROLES[id].name, () => this.pickRole(id), { w: 230 });
    });
    LOCKED_ROLES.forEach((name, i) => {
      makeButton(this, 75 + i * 130, 295, `${name}\n(sắp có)`, () => {}, { w: 122, h: 50, fontSize: 14, disabled: true });
    });

    this.add.text(cx, 365, '[ CODEX ] Chọn nguyên tố gốc', { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '22px', color: '#e8f3ff' }).setOrigin(0.5);
    (['fire', 'ice'] as ElementId[]).forEach((id, i) => {
      this.elementButtons[id] = makeButton(this, cx - 125 + i * 250, 420, ELEMENTS[id].name, () => this.pickElement(id), {
        w: 230,
        stroke: Phaser.Display.Color.HexStringToColor(ELEMENTS[id].color).color,
      });
    });
    LOCKED_ELEMENTS.forEach((name, i) => {
      makeButton(this, 75 + i * 130, 485, `${name}\n(sắp có)`, () => {}, { w: 122, h: 50, fontSize: 14, disabled: true });
    });

    this.info = this.add
      .text(cx, 535, '', { fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '17px', color: '#c7d6ea', align: 'center', wordWrap: { width: 480 }, lineSpacing: 4 })
      .setOrigin(0.5, 0);

    makeButton(this, cx, 800, 'VÀO CỔNG', () => this.scene.start('Game', { role: this.role, element: this.element }), {
      w: 280,
      h: 70,
      fontSize: 28,
      fill: 0x1b3b2a,
      stroke: 0x6aff9a,
    });

    this.add
      .text(cx, 888, 'Điều khiển: WASD / phím mũi tên, hoặc kéo ngón tay trên màn hình.\nNhân vật tự đánh và tự tung skill.', {
        fontFamily: FONT, padding: { top: 6, bottom: 2 }, fontSize: '15px', color: '#6f819c', align: 'center', wordWrap: { width: 480 },
      })
      .setOrigin(0.5);

    this.pickRole(this.role);
    this.pickElement(this.element);
    this.input.keyboard?.once('keydown-ENTER', () => this.scene.start('Game', { role: this.role, element: this.element }));
  }

  private pickRole(id: RoleId): void {
    this.role = id;
    for (const [k, b] of Object.entries(this.roleButtons)) b?.setSelected(k === id);
    this.refresh();
  }

  private pickElement(id: ElementId): void {
    this.element = id;
    for (const [k, b] of Object.entries(this.elementButtons)) b?.setSelected(k === id);
    this.refresh();
  }

  private refresh(): void {
    if (!this.info) return;
    const r = ROLES[this.role];
    const e = ELEMENTS[this.element];
    this.info.setText(
      `${r.name}: ${r.desc}\nSkill tự động: ${r.skill.name}\n${e.name}: ${e.desc}\nLên cấp ${DUAL_ELEMENT_LEVEL} trong run sẽ mở Song Nguyên Tố → phản ứng Tan Chảy.`,
    );
  }
}
