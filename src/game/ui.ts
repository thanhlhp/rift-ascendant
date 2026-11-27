import Phaser from 'phaser';
import { FONT } from './layout';

export interface ButtonOpts {
  w?: number;
  h?: number;
  fill?: number;
  stroke?: number;
  fontSize?: number;
  disabled?: boolean;
}

export interface Button {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  setSelected: (on: boolean) => void;
}

export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  opts: ButtonOpts = {},
): Button {
  const w = opts.w ?? 220;
  const h = opts.h ?? 56;
  const fill = opts.fill ?? 0x14213d;
  const stroke = opts.stroke ?? 0x3fa9ff;
  const bg = scene.add.rectangle(0, 0, w, h, fill, opts.disabled ? 0.4 : 0.95).setStrokeStyle(2, stroke, opts.disabled ? 0.3 : 1);
  const label = scene.add
    .text(0, 0, text, {
      fontFamily: FONT, padding: { top: 6, bottom: 2 },
      fontSize: `${opts.fontSize ?? 22}px`,
      color: opts.disabled ? '#5d6a80' : '#e8f3ff',
      align: 'center',
      wordWrap: { width: w - 16 },
    })
    .setOrigin(0.5);
  const container = scene.add.container(x, y, [bg, label]);
  if (!opts.disabled) {
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(0x1d3360, 1));
    bg.on('pointerout', () => bg.setFillStyle(fill, 0.95));
    bg.on('pointerup', () => onClick());
  }
  return {
    container,
    bg,
    label,
    setSelected: (on: boolean) => bg.setStrokeStyle(on ? 4 : 2, on ? 0xffd36a : stroke, 1),
  };
}
