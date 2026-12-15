import Phaser from 'phaser';
import { COLOR } from '../art/palette';
import { TileFrame } from '../art/textures';
import { sfx } from '../audio/sfx';
import { coinDrop, heal, isInSwingArc, knockbackVector, rollDamage } from '../combat/combat';
import { DEPTH, EVENTS, HEART_DROP, HIT_STOP_MS, PLAYER, prefersReducedMotion } from '../config';
import { Rng, randomSeed } from '../core/rng';
import { RunState, type RunSummary } from '../core/run';
import { Enemy } from '../enemies/Enemy';
import { ARROW_SPEED, ENEMIES } from '../enemies/types';
import { Lighting, type LightSource } from '../fx/lighting';
import { Particles } from '../fx/particles';
import { Tile, TILE_SIZE, generateDungeon, type Dungeon, type TilePoint } from '../map/dungeon';
import { hasLineOfSight } from '../map/los';
import { Player, type PlayerKeys } from '../player/Player';
import { pixelText } from '../ui/widgets';

export interface GameSceneData {
  seed?: number;
}

const SOLID_FRAMES = [TileFrame.Void, TileFrame.WallTop, TileFrame.WallFace, TileFrame.WallFaceAlt, TileFrame.Door];
const ENEMY_TINTS: Record<string, number[]> = {
  slime: [COLOR.moss, 0x8cc152],
  bat: [COLOR.dusk, 0xa974b8],
  archer: [COLOR.bone, COLOR.boneShade],
};

/**
 * One run through one dungeon. Wires the map, player, enemies, pickups,
 * lighting and particles together and resolves combat between them.
 */
export class GameScene extends Phaser.Scene {
  private dungeon!: Dungeon;
  private rng!: Rng;
  private run!: RunState;
  private player!: Player;
  private keys!: PlayerKeys;
  private layer!: Phaser.Tilemaps.TilemapLayer;
  private enemies!: Phaser.Physics.Arcade.Group;
  private coins!: Phaser.Physics.Arcade.Group;
  private arrows!: Phaser.Physics.Arcade.Group;
  private keyItem?: Phaser.GameObjects.Sprite;
  private padlock?: Phaser.GameObjects.Image;
  private portal!: Phaser.GameObjects.Sprite;
  private lighting!: Lighting;
  private particles!: Particles;
  private playerLight!: LightSource;
  private reducedMotion = false;
  private lockedHintAt = 0;

  constructor() {
    super('Game');
  }

  create(data: GameSceneData = {}): void {
    const seed = Number.isFinite(data.seed) ? (data.seed as number) >>> 0 : randomSeed();
    this.dungeon = generateDungeon(seed);
    this.rng = new Rng(seed ^ 0x9e3779b9);
    this.run = new RunState(seed, this.dungeon.enemies.length, this.time.now);
    this.reducedMotion = prefersReducedMotion();
    this.lockedHintAt = 0;

    const worldW = this.dungeon.width * TILE_SIZE;
    const worldH = this.dungeon.height * TILE_SIZE;
    this.physics.world.setBounds(0, 0, worldW, worldH);
    this.cameras.main.setBackgroundColor(COLOR.void).setBounds(0, 0, worldW, worldH).setRoundPixels(true);

    this.particles = new Particles(this, this.reducedMotion ? 0.5 : 1);
    this.lighting = new Lighting(this, 0.9);

    this.buildMap();
    this.scatterDecor();
    this.placeTorches();
    this.placePortal();
    this.placePadlock();
    this.placeKey();
    this.placeCoins();

    const start = this.worldCenter(this.dungeon.playerStart);
    this.player = new Player(this, start.x, start.y);
    this.player.play('player-idle');
    this.playerLight = this.lighting.add({ x: start.x, y: start.y, radius: PLAYER.lightRadius, intensity: 0.95, flicker: 0.03 });

    this.spawnEnemies();
    this.arrows = this.physics.add.group({ allowGravity: false });

    this.bindKeys();
    this.setupCollisions();

    this.cameras.main.startFollow(this.player, true, 0.14, 0.14);
    this.cameras.main.fadeIn(450, 13, 11, 20);

    this.scene.launch('Hud', { maxHp: PLAYER.maxHp });
    this.time.delayedCall(50, () => {
      this.events.emit(EVENTS.hp, this.player.health.hp);
      this.events.emit(EVENTS.coins, 0);
      this.events.emit(EVENTS.key, false);
      this.toast('Find the key, then the portal.');
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    this.exposeDebugHooks();
  }

  override update(time: number): void {
    const cam = this.cameras.main;
    this.particles.follow(cam.worldView.centerX, cam.worldView.centerY);
    const pc = this.player.center;
    this.playerLight.x = pc.x;
    this.playerLight.y = pc.y - 4;
    this.lighting.update(time);

    if (this.player.tick(time, this.keys)) this.swing(time);

    const playerAlive = this.player.alive && !this.run.ended;
    for (const obj of this.enemies.getChildren()) {
      const enemy = obj as Enemy;
      if (!enemy.alive) continue;
      const out = enemy.think({
        now: time,
        player: pc,
        canSeePlayer: hasLineOfSight(this.dungeon.tiles, enemy.center, pc),
        playerAlive,
      });
      if (out.action?.type === 'shoot') this.fireArrow(enemy, out.action.direction);
    }

    for (const obj of this.arrows.getChildren()) {
      const arrow = obj as Phaser.Physics.Arcade.Image;
      if (time > (arrow.getData('expires') as number)) arrow.destroy();
    }
  }

  // ── World building ────────────────────────────────────────────────────────

  private buildMap(): void {
    const { width, height } = this.dungeon;
    const data: number[][] = [];
    for (let ty = 0; ty < height; ty++) {
      const row: number[] = [];
      for (let tx = 0; tx < width; tx++) row.push(this.frameFor(tx, ty));
      data.push(row);
    }
    const map = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const tileset = map.addTilesetImage('tiles', 'tiles', TILE_SIZE, TILE_SIZE, 0, 0);
    if (!tileset) throw new Error('Tileset failed to load');
    const layer = map.createLayer(0, tileset, 0, 0);
    if (!layer) throw new Error('Tile layer failed to build');
    this.layer = layer.setDepth(DEPTH.floor);
    this.layer.setCollision(SOLID_FRAMES);
    this.drawWallRims();
  }

  /** A one-pixel lit rim where rock meets floor, so room edges read in the dark. */
  private drawWallRims(): void {
    const t = this.dungeon.tiles;
    const g = this.add.graphics().setDepth(DEPTH.floor + 0.5);
    const isOpen = (tx: number, ty: number) => t[ty]?.[tx] === Tile.Floor || t[ty]?.[tx] === Tile.Door;
    for (let ty = 0; ty < this.dungeon.height; ty++) {
      for (let tx = 0; tx < this.dungeon.width; tx++) {
        if (t[ty][tx] !== Tile.Wall) continue;
        const x = tx * TILE_SIZE;
        const y = ty * TILE_SIZE;
        const faceBelow = isOpen(tx, ty + 1);
        g.fillStyle(COLOR.stone300, 1);
        if (isOpen(tx + 1, ty) && !faceBelow) g.fillRect(x + TILE_SIZE - 1, y, 1, TILE_SIZE);
        if (isOpen(tx - 1, ty) && !faceBelow) g.fillRect(x, y, 1, TILE_SIZE);
        if (isOpen(tx, ty - 1)) g.fillRect(x, y, TILE_SIZE, 1);
        // Wall tops that sit above a face get a rim on their lower edge.
        if (!faceBelow && t[ty + 1]?.[tx] === Tile.Wall && isOpen(tx, ty + 2)) {
          g.fillStyle(COLOR.stone700, 1);
          g.fillRect(x, y + TILE_SIZE - 1, TILE_SIZE, 1);
        }
      }
    }
  }

  /** Which tile frame to draw for a map cell. */
  private frameFor(tx: number, ty: number): number {
    const t = this.dungeon.tiles;
    const tile = t[ty][tx];
    const below = t[ty + 1]?.[tx];
    const above = t[ty - 1]?.[tx];
    const hash = ((tx * 73856093) ^ (ty * 19349663) ^ this.dungeon.seed) >>> 0;
    switch (tile) {
      case Tile.Void:
        return TileFrame.Void;
      case Tile.Door:
        return TileFrame.Door;
      case Tile.Wall:
        if (below === Tile.Floor || below === Tile.Door) return hash % 4 === 0 ? TileFrame.WallFaceAlt : TileFrame.WallFace;
        return TileFrame.WallTop;
      case Tile.Floor: {
        if (above === Tile.Wall) return TileFrame.FloorShadow;
        const roll = hash % 100;
        if (roll < 6) return TileFrame.FloorMoss;
        if (roll < 10) return TileFrame.FloorCrack;
        return TileFrame.Floor + (hash % 4);
      }
    }
  }

  private worldCenter(p: TilePoint): { x: number; y: number } {
    return { x: p.tx * TILE_SIZE + TILE_SIZE / 2, y: p.ty * TILE_SIZE + TILE_SIZE / 2 };
  }

  private scatterDecor(): void {
    const decorRng = new Rng(this.dungeon.seed ^ 0x51ed);
    for (const room of this.dungeon.rooms) {
      if (room.id === this.dungeon.startRoom) continue;
      const n = decorRng.int(0, 2);
      for (let i = 0; i < n; i++) {
        const x = (room.x + decorRng.int(0, room.w - 1)) * TILE_SIZE + 8;
        const y = (room.y + decorRng.int(1, room.h - 1)) * TILE_SIZE + 8;
        this.add.image(x, y, decorRng.chance(0.6) ? 'bones' : 'skull').setDepth(DEPTH.decor).setFlipX(decorRng.chance(0.5));
      }
    }
  }

  private placeTorches(): void {
    for (const t of this.dungeon.torches) {
      const x = t.tx * TILE_SIZE + 8;
      const y = t.ty * TILE_SIZE + 8;
      this.add.sprite(x, y, 'torch').setDepth(DEPTH.decor).play({ key: 'torch-burn', startFrame: (t.tx + t.ty) % 3 });
      this.lighting.add({ x, y: y + 2, radius: 78, intensity: 1, tint: COLOR.torch, flicker: 0.12, phase: t.tx * 1.7 + t.ty });
      this.particles.embers(x, y - 4);
    }
  }

  private placePortal(): void {
    const p = this.worldCenter(this.dungeon.portal);
    this.portal = this.add.sprite(p.x, p.y, 'portal').setDepth(DEPTH.pickups).play('portal-swirl');
    this.physics.add.existing(this.portal, true);
    (this.portal.body as Phaser.Physics.Arcade.StaticBody).setCircle(7, 5, 5);
    this.lighting.add({ x: p.x, y: p.y, radius: 84, intensity: 1, tint: COLOR.portal, flicker: 0.04 });
    this.particles.portalMotes(p.x, p.y + 2);
  }

  /** One padlock hung in the middle of the vault door. */
  private placePadlock(): void {
    const ds = this.dungeon.doors.map((d) => this.worldCenter(d));
    const x = ds.reduce((a, d) => a + d.x, 0) / ds.length;
    const y = ds.reduce((a, d) => a + d.y, 0) / ds.length;
    this.padlock = this.add.image(Math.round(x), Math.round(y), 'padlock').setDepth(DEPTH.pickups);
  }

  private placeKey(): void {
    const p = this.worldCenter(this.dungeon.key);
    this.keyItem = this.add.sprite(p.x, p.y, 'key').setDepth(DEPTH.pickups);
    this.physics.add.existing(this.keyItem, true);
    (this.keyItem.body as Phaser.Physics.Arcade.StaticBody).setSize(8, 12);
    this.tweens.add({ targets: this.keyItem, y: p.y - 3, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.inOut' });
    this.lighting.add({ x: p.x, y: p.y, radius: 26, intensity: 0.55, tint: COLOR.gold, flicker: 0.1 });
  }

  private placeCoins(): void {
    this.coins = this.physics.add.group({ allowGravity: false });
    for (const c of this.dungeon.coins) {
      const p = this.worldCenter(c);
      this.spawnCoin(p.x + this.rng.int(-3, 3), p.y + this.rng.int(-3, 3));
    }
  }

  private spawnCoin(x: number, y: number, fling = false): void {
    const coin = this.coins.create(x, y, 'coin') as Phaser.Physics.Arcade.Sprite;
    coin.setDepth(DEPTH.pickups).play({ key: 'coin-spin', startFrame: this.rng.int(0, 3) });
    (coin.body as Phaser.Physics.Arcade.Body).setSize(8, 8);
    if (fling) {
      // Dropped coins pop out and cannot be grabbed until they land.
      coin.setData('readyAt', this.time.now + 300);
      const a = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(6, 14);
      this.tweens.add({ targets: coin, x: x + Math.cos(a) * dist, y: y + Math.sin(a) * dist, duration: 280, ease: 'Quad.out' });
    }
  }

  private spawnEnemies(): void {
    this.enemies = this.physics.add.group({ allowGravity: false });
    for (const spawn of this.dungeon.enemies) {
      const p = this.worldCenter(spawn);
      const enemy = new Enemy(this, p.x, p.y, ENEMIES[spawn.kind], this.rng);
      this.enemies.add(enemy, true);
    }
  }

  private bindKeys(): void {
    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    const k = (code: number) => kb.addKey(code, true);
    this.keys = {
      up: [k(K.W), k(K.UP)],
      down: [k(K.S), k(K.DOWN)],
      left: [k(K.A), k(K.LEFT)],
      right: [k(K.D), k(K.RIGHT)],
      attack: [k(K.SPACE), k(K.J)],
    };
    kb.on('keydown', () => sfx.unlock());
    // Swings are read from key events rather than polled, so a quick tap that
    // starts and ends inside one frame still counts.
    for (const key of this.keys.attack) key.on('down', () => this.player.queueAttack(this.time.now));
    kb.on('keydown-M', () => {
      const muted = sfx.toggleMute();
      this.toast(muted ? 'Sound off' : 'Sound on');
    });
  }

  private setupCollisions(): void {
    this.physics.add.collider(this.player, this.layer, (_p, tile) => this.onPlayerBumpTile(tile as Phaser.Tilemaps.Tile));
    this.physics.add.collider(this.enemies, this.layer);
    this.physics.add.collider(this.enemies, this.enemies);
    this.physics.add.collider(this.arrows, this.layer, (arrow) => this.breakArrow(arrow as Phaser.Physics.Arcade.Image));

    this.physics.add.overlap(this.player, this.enemies, (_p, e) => this.onEnemyContact(e as Enemy));
    this.physics.add.overlap(this.player, this.arrows, (_p, a) => this.onArrowHit(a as Phaser.Physics.Arcade.Image));
    this.physics.add.overlap(this.player, this.coins, (_p, c) => this.collectCoin(c as Phaser.Physics.Arcade.Sprite));
    if (this.keyItem) this.physics.add.overlap(this.player, this.keyItem, () => this.collectKey());
    this.physics.add.overlap(this.player, this.portal, () => this.enterPortal());
  }

  // ── Combat ────────────────────────────────────────────────────────────────

  private swing(time: number): void {
    const p = this.player.center;
    const f = this.player.facing;
    const slash = this.add
      .sprite(p.x + Math.cos(f) * 4, p.y + Math.sin(f) * 4 - 2, 'slash')
      .setRotation(f)
      .setDepth(DEPTH.actors + p.y + 1);
    slash.play('slash');
    slash.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => slash.destroy());
    sfx.play('swing');

    let landed = false;
    for (const obj of this.enemies.getChildren()) {
      const enemy = obj as Enemy;
      if (!enemy.alive) continue;
      if (!isInSwingArc(p, f, enemy.center, enemy.def.radius, this.player.weapon)) continue;
      // No hitting through walls.
      if (!hasLineOfSight(this.dungeon.tiles, p, enemy.center)) continue;

      const roll = rollDamage(this.player.weapon, enemy.def.armor, this.rng);
      const push = knockbackVector(p, enemy.center, this.player.weapon.knockback * (roll.crit ? 1.4 : 1), {
        x: Math.cos(f),
        y: Math.sin(f),
      });
      const result = enemy.takeHit(roll.amount, time, push);
      if (result === 'ignored') continue;
      landed = true;
      const c = enemy.center;
      this.particles.burst(c.x, c.y, roll.crit ? [COLOR.flameCore, COLOR.flame] : [COLOR.white, COLOR.bone], roll.crit ? 14 : 8);
      this.damageNumber(c.x, c.y - 10, roll.amount, roll.crit);
      sfx.play(roll.crit ? 'crit' : 'hit');
      if (result === 'killed') this.killEnemy(enemy);
    }
    if (landed) this.hitStop(this.reducedMotion ? 0 : 0.6);
  }

  private hitStop(shake: number): void {
    this.physics.world.pause();
    this.time.delayedCall(HIT_STOP_MS, () => this.physics.world.resume());
    if (shake > 0) this.cameras.main.shake(90, 0.004 * shake);
  }

  private damageNumber(x: number, y: number, amount: number, crit: boolean): void {
    const t = pixelText(this, x, y, crit ? `${amount}!` : `${amount}`, {
      color: crit ? COLOR.flameCore : COLOR.bone,
      originX: 0.5,
    });
    t.container.setDepth(DEPTH.ui);
    this.tweens.add({ targets: t.container, y: y - 12, alpha: 0, duration: 650, ease: 'Quad.out', onComplete: () => t.container.destroy() });
  }

  private killEnemy(enemy: Enemy): void {
    this.run.recordKill();
    const c = enemy.center;
    sfx.play('kill');
    this.particles.burst(c.x, c.y, ENEMY_TINTS[enemy.def.kind], 18);
    const n = coinDrop(enemy.def.coins, this.rng);
    for (let i = 0; i < n; i++) this.spawnCoin(c.x, c.y, true);
    if (this.rng.chance(HEART_DROP.chance)) this.spawnHeart(c.x, c.y);
    if (enemy.def.kind === 'archer') this.add.image(c.x, c.y - 4, 'skull').setDepth(DEPTH.decor);
    (enemy.body as Phaser.Physics.Arcade.Body).enable = false;
    this.tweens.add({
      targets: enemy,
      alpha: 0,
      scaleX: 1.3,
      scaleY: 0.4,
      duration: 220,
      onComplete: () => enemy.destroy(),
    });
  }

  private onEnemyContact(enemy: Enemy): void {
    if (!enemy.alive || !this.player.alive || this.run.ended) return;
    // Only a telegraphed lunge or dive hurts. Bumping into a wandering slime does not,
    // so every hit the player takes was readable in advance.
    if (enemy.brain.state !== 'attack') return;
    this.hurtPlayer(enemy.def.damage, enemy.center);
  }

  private fireArrow(enemy: Enemy, dir: { x: number; y: number }): void {
    const c = enemy.center;
    const arrow = this.arrows.create(c.x + dir.x * 6, c.y + dir.y * 6 - 2, 'arrow') as Phaser.Physics.Arcade.Image;
    arrow.setRotation(Math.atan2(dir.y, dir.x)).setDepth(DEPTH.actors + c.y + 2);
    (arrow.body as Phaser.Physics.Arcade.Body).setSize(4, 3).setVelocity(dir.x * ARROW_SPEED, dir.y * ARROW_SPEED);
    arrow.setData('expires', this.time.now + 2500);
    arrow.setData('damage', enemy.def.damage);
    sfx.play('shoot');
  }

  private breakArrow(arrow: Phaser.Physics.Arcade.Image): void {
    this.particles.burst(arrow.x, arrow.y, COLOR.boneShade, 4);
    arrow.destroy();
  }

  private onArrowHit(arrow: Phaser.Physics.Arcade.Image): void {
    if (!this.player.alive || this.run.ended) return;
    const from = { x: arrow.x - (arrow.body as Phaser.Physics.Arcade.Body).velocity.x, y: arrow.y - (arrow.body as Phaser.Physics.Arcade.Body).velocity.y };
    if (this.hurtPlayer(arrow.getData('damage') as number, from)) arrow.destroy();
  }

  private hurtPlayer(damage: number, from: { x: number; y: number }): boolean {
    const roll = rollDamage({ damage }, 0, this.rng);
    const push = knockbackVector(from, this.player.center, 150);
    if (!this.player.takeHit(roll.amount, this.time.now, push)) return false;
    sfx.play('hurt');
    this.events.emit(EVENTS.hp, this.player.health.hp);
    const c = this.player.center;
    this.particles.burst(c.x, c.y, COLOR.blood, 10);
    if (!this.reducedMotion) this.cameras.main.shake(140, 0.008);
    this.cameras.main.flash(120, 200, 50, 74);
    if (!this.player.alive) this.onPlayerDeath();
    return true;
  }

  // ── Pickups, door, portal ─────────────────────────────────────────────────

  private collectCoin(coin: Phaser.Physics.Arcade.Sprite): void {
    if (!this.player.alive || this.run.ended) return;
    const readyAt = (coin.getData('readyAt') as number | undefined) ?? 0;
    if (this.time.now < readyAt) return;
    this.run.addCoins(1);
    this.events.emit(EVENTS.coins, this.run.coins);
    sfx.play('coin');
    this.particles.burst(coin.x, coin.y, [COLOR.gold, COLOR.flameCore], 6);
    coin.destroy();
  }

  private spawnHeart(x: number, y: number): void {
    const heart = this.physics.add.image(x, y, 'heart', 0).setDepth(DEPTH.pickups);
    heart.setData('readyAt', this.time.now + 350);
    this.tweens.add({ targets: heart, y: y - 8, duration: 200, yoyo: true, ease: 'Quad.out' });
    this.physics.add.overlap(this.player, heart, () => {
      if (!this.player.alive || this.run.ended || this.time.now < (heart.getData('readyAt') as number)) return;
      if (this.player.health.hp >= this.player.health.max) return; // leave it for later
      this.player.health = heal(this.player.health, HEART_DROP.heal);
      this.events.emit(EVENTS.hp, this.player.health.hp);
      sfx.play('coin');
      this.particles.burst(heart.x, heart.y, [COLOR.blood, COLOR.white], 10);
      heart.destroy();
    });
  }

  private collectKey(): void {
    if (!this.keyItem || !this.player.alive) return;
    this.run.pickUpKey();
    this.events.emit(EVENTS.key, true);
    sfx.play('key');
    this.particles.burst(this.keyItem.x, this.keyItem.y, [COLOR.gold, COLOR.white], 16);
    this.keyItem.destroy();
    this.keyItem = undefined;
    this.toast('You have the vault key');
  }

  private onPlayerBumpTile(tile: Phaser.Tilemaps.Tile): void {
    if (tile.index !== TileFrame.Door || this.run.doorOpen) return;
    if (this.run.tryOpenDoor()) {
      this.openVault();
    } else if (this.time.now - this.lockedHintAt > 2200) {
      this.lockedHintAt = this.time.now;
      sfx.play('locked');
      this.toast('Locked. Find the key.');
    }
  }

  private openVault(): void {
    for (const d of this.dungeon.doors) {
      this.dungeon.tiles[d.ty][d.tx] = Tile.Floor;
      this.layer.putTileAt(TileFrame.Floor + ((d.tx + d.ty) % 4), d.tx, d.ty);
      const p = this.worldCenter(d);
      this.particles.burst(p.x, p.y, [COLOR.stone300, COLOR.boneShade], 10);
    }
    this.layer.setCollision(SOLID_FRAMES);
    if (this.padlock) {
      const lock = this.padlock;
      this.padlock = undefined;
      this.tweens.add({ targets: lock, y: lock.y + 10, angle: 70, alpha: 0, duration: 500, ease: 'Quad.in', onComplete: () => lock.destroy() });
    }
    sfx.play('door');
    if (!this.reducedMotion) this.cameras.main.shake(260, 0.006);
    this.events.emit(EVENTS.key, false);
    this.toast('The vault door grinds open');
  }

  private enterPortal(): void {
    if (this.run.ended || !this.player.alive) return;
    const summary = this.run.finish('escaped', this.time.now);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.enable = false;
    sfx.play('portal');
    this.tweens.add({
      targets: this.player,
      x: this.portal.x,
      y: this.portal.y + 4,
      scale: 0,
      angle: 540,
      duration: 900,
      ease: 'Quad.in',
    });
    this.cameras.main.flash(500, 95, 211, 201);
    this.time.delayedCall(1000, () => this.endRun(summary));
  }

  private onPlayerDeath(): void {
    const summary = this.run.finish('died', this.time.now);
    sfx.play('die');
    this.player.setTint(COLOR.blood);
    this.tweens.add({ targets: this.player, angle: 90, alpha: 0.6, duration: 500, ease: 'Bounce.out' });
    this.time.delayedCall(1300, () => this.endRun(summary));
  }

  private endRun(summary: RunSummary): void {
    this.events.emit(EVENTS.runEnded, summary);
    this.scene.stop('Hud');
    this.scene.launch('End', summary);
  }

  private toast(message: string): void {
    this.events.emit(EVENTS.toast, message);
  }

  private cleanup(): void {
    this.lighting.destroy();
    this.input.keyboard?.removeAllListeners();
    if (window.dungeonZero) delete window.dungeonZero;
  }

  /**
   * With ?debug in the URL, a small API on window lets the end-to-end tests
   * read game state and skip ahead. It is not available in normal play.
   */
  private exposeDebugHooks(): void {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    window.dungeonZero = {
      state: () => ({
        seed: this.dungeon.seed,
        hp: this.player.health.hp,
        coins: this.run.coins,
        kills: this.run.kills,
        hasKey: this.run.hasKey,
        doorOpen: this.run.doorOpen,
        ended: this.run.ended,
        enemiesAlive: this.enemies.getChildren().filter((e) => (e as Enemy).alive).length,
        enemies: this.enemies
          .getChildren()
          .map((e) => e as Enemy)
          .filter((e) => e.alive)
          .map((e) => ({ kind: e.def.kind, state: e.brain.state, ...e.center })),
        player: this.player.center,
        key: this.dungeon.key,
        doors: this.dungeon.doors,
        portal: this.dungeon.portal,
      }),
      teleport: (tx: number, ty: number) => {
        const p = this.worldCenter({ tx, ty });
        (this.player.body as Phaser.Physics.Arcade.Body).reset(p.x, p.y + 3);
      },
      hurt: (amount: number) => this.hurtPlayer(amount, { x: this.player.x + 1, y: this.player.y }),
      clearEnemies: () => {
        for (const e of [...this.enemies.getChildren()]) e.destroy();
      },
    };
  }
}

declare global {
  interface Window {
    dungeonZero?: {
      state: () => Record<string, unknown>;
      teleport: (tx: number, ty: number) => void;
      hurt: (amount: number) => boolean;
      clearEnemies: () => void;
    };
  }
}
