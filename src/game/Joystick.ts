import Phaser from 'phaser';

/** Joystick nổi: chạm/nhấn chuột ở đâu thì tâm joystick ở đó. Kết hợp thêm WASD / mũi tên. */
export class MoveInput {
  private base: Phaser.GameObjects.Arc;
  private knob: Phaser.GameObjects.Arc;
  private pointerId: number | null = null;
  private origin = new Phaser.Math.Vector2();
  private touchVec = new Phaser.Math.Vector2();
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  enabled = true;
  readonly maxRadius = 60;

  constructor(private scene: Phaser.Scene) {
    this.base = scene.add.circle(0, 0, this.maxRadius, 0xffffff, 0.08).setStrokeStyle(2, 0x7fd0ff, 0.5).setDepth(50).setVisible(false);
    this.knob = scene.add.circle(0, 0, 26, 0x7fd0ff, 0.45).setDepth(51).setVisible(false);

    const kb = scene.input.keyboard;
    if (kb) {
      this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as Record<string, Phaser.Input.Keyboard.Key>;
    }

    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.enabled || this.pointerId !== null) return;
      this.pointerId = p.id;
      this.origin.set(p.x, p.y);
      this.touchVec.set(0, 0);
      this.base.setPosition(p.x, p.y).setVisible(true);
      this.knob.setPosition(p.x, p.y).setVisible(true);
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.id !== this.pointerId) return;
      const d = new Phaser.Math.Vector2(p.x - this.origin.x, p.y - this.origin.y);
      const len = d.length();
      if (len > this.maxRadius) d.scale(this.maxRadius / len);
      this.knob.setPosition(this.origin.x + d.x, this.origin.y + d.y);
      this.touchVec.set(d.x / this.maxRadius, d.y / this.maxRadius);
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (p.id !== this.pointerId) return;
      this.release();
    };
    scene.input.on('pointerup', release);
    scene.input.on('pointerupoutside', release);
  }

  release(): void {
    this.pointerId = null;
    this.touchVec.set(0, 0);
    this.base.setVisible(false);
    this.knob.setVisible(false);
  }

  /** Vector di chuyển, độ dài 0..1 */
  get(): Phaser.Math.Vector2 {
    if (!this.enabled) return new Phaser.Math.Vector2();
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.A?.isDown || k.LEFT?.isDown) x -= 1;
    if (k.D?.isDown || k.RIGHT?.isDown) x += 1;
    if (k.W?.isDown || k.UP?.isDown) y -= 1;
    if (k.S?.isDown || k.DOWN?.isDown) y += 1;
    const v = new Phaser.Math.Vector2(x, y);
    if (v.lengthSq() > 0) return v.normalize();
    const t = this.touchVec.clone();
    return t.length() < 0.15 ? new Phaser.Math.Vector2() : t;
  }
}
