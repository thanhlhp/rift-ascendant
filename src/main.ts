import Phaser from 'phaser';
import { GameScene, type RunStartData } from './game/GameScene';
import { GAME_H, GAME_W } from './game/layout';
import { Hub } from './ui/hub';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#07090f',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 },
  scene: [],
});
game.scene.add('Game', GameScene, false);

const hub = new Hub({
  startRun: (save, gateId) => {
    const data: RunStartData = {
      save,
      gateId,
      onEnd: (result) => {
        game.scene.stop('Game');
        hub.finishRun(result);
      },
    };
    game.scene.start('Game', data);
  },
});

// Cho phép test tự động truy cập game
(window as unknown as { __game: Phaser.Game; __hub: Hub }).__game = game;
(window as unknown as { __hub: Hub }).__hub = hub;
