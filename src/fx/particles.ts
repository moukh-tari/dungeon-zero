import Phaser from 'phaser';
import { COLOR } from '../art/palette';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../config';

/**
 * Particle presets. All particles are single pixels (the 'px' texture is 2x2,
 * scaled to 0.5 for one native pixel) so they match the art.
 */
export class Particles {
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly dust: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly density: number,
  ) {
    this.sparks = scene.add
      .particles(0, 0, 'px', {
        emitting: false,
        lifespan: { min: 180, max: 420 },
        speed: { min: 30, max: 110 },
        scale: { start: 0.5, end: 0.5 },
        alpha: { start: 1, end: 0 },
        gravityY: 120,
      })
      .setDepth(DEPTH.fxOver + 1);

    this.dust = scene.add
      .particles(0, 0, 'px', {
        lifespan: 5000,
        frequency: Math.round(260 / density),
        speedX: { min: -3, max: 3 },
        speedY: { min: -4, max: 1 },
        scale: 0.5,
        alpha: { start: 0.4, end: 0 },
        tint: COLOR.bone,
        emitZone: {
          type: 'random',
          source: new Phaser.Geom.Rectangle(-GAME_WIDTH / 2, -GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT),
          quantity: 1,
        } as Phaser.Types.GameObjects.Particles.EmitZoneData,
      })
      .setDepth(DEPTH.fxOver + 2);
  }

  /** Keeps the floating dust around the camera. */
  follow(x: number, y: number): void {
    this.dust.setPosition(x, y);
  }

  /** Rising embers above a torch flame. */
  embers(x: number, y: number): Phaser.GameObjects.Particles.ParticleEmitter {
    return this.scene.add
      .particles(x, y, 'px', {
        lifespan: { min: 700, max: 1500 },
        frequency: Math.round(240 / this.density),
        speedY: { min: -22, max: -8 },
        speedX: { min: -5, max: 5 },
        accelerationX: { min: -6, max: 6 },
        scale: 0.5,
        alpha: { start: 1, end: 0 },
        tint: [COLOR.flame, COLOR.torch, COLOR.flameCore],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(DEPTH.darkness + 1); // embers glow through the dark
  }

  /** Slow cold motes rising out of the portal. */
  portalMotes(x: number, y: number): Phaser.GameObjects.Particles.ParticleEmitter {
    return this.scene.add
      .particles(x, y, 'px', {
        lifespan: { min: 900, max: 1800 },
        frequency: Math.round(110 / this.density),
        speedY: { min: -26, max: -10 },
        speedX: { min: -6, max: 6 },
        emitZone: {
          type: 'random',
          source: new Phaser.Geom.Ellipse(0, 0, 18, 10),
          quantity: 1,
        } as Phaser.Types.GameObjects.Particles.EmitZoneData,
        scale: 0.5,
        alpha: { start: 1, end: 0 },
        tint: [COLOR.portal, COLOR.portalPale],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(DEPTH.darkness + 1);
  }

  burst(x: number, y: number, tint: number | number[], count: number): void {
    this.sparks.setParticleTint(Array.isArray(tint) ? tint[0] : tint);
    if (Array.isArray(tint)) {
      // Spread the count across colours.
      const per = Math.max(1, Math.round(count / tint.length));
      for (const t of tint) {
        this.sparks.setParticleTint(t);
        this.sparks.explode(Math.round(per * this.density), x, y);
      }
      return;
    }
    this.sparks.explode(Math.max(1, Math.round(count * this.density)), x, y);
  }
}
