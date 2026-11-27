import Phaser from 'phaser';

// Kích thước màn hình dọc (portrait) như game mobile.
export const GAME_W = 540;
export const GAME_H = 960;

export const ARENA = { x: 20, y: 100, w: 500, h: 760 };

export const FONT = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif';

export function hex(color: string): number {
  return Phaser.Display.Color.HexStringToColor(color).color;
}
