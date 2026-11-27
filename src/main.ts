import Phaser from 'phaser';
import { MenuScene } from './game/MenuScene';
import { GameScene } from './game/GameScene';
import { GAME_H, GAME_W } from './game/layout';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#07090f',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 },
  scene: [MenuScene, GameScene],
});

// Cho phép test tự động truy cập game
(window as unknown as { __game: Phaser.Game }).__game = game;
