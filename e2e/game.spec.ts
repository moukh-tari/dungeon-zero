import { expect, test, type Page } from '@playwright/test';

/** Collects real errors; WebGL driver performance notes are ignored. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

type State = {
  hp: number;
  coins: number;
  hasKey: boolean;
  doorOpen: boolean;
  ended: boolean;
  enemiesAlive: number;
  player: { x: number; y: number };
  key: { tx: number; ty: number };
  doors: { tx: number; ty: number }[];
  portal: { tx: number; ty: number };
};

const state = (page: Page) => page.evaluate(() => window.dungeonZero!.state() as unknown as State);

async function startRun(page: Page, seed = 1234) {
  await page.goto(`/?play&seed=${seed}&debug`);
  await page.waitForFunction(() => Boolean(window.dungeonZero));
  await page.locator('canvas').focus();
}

test('title screen renders and Enter starts a run', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?debug');
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => Boolean(window.dungeonZero))).toBe(false);
  await canvas.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => Boolean(window.dungeonZero), null, { timeout: 5000 });
  expect(errors).toEqual([]);
});

test('the player moves with the keyboard and the run starts at full health', async ({ page }) => {
  const errors = trackErrors(page);
  await startRun(page);
  await page.evaluate(() => window.dungeonZero!.clearEnemies());
  const before = await state(page);
  expect(before.hp).toBe(6);
  await page.keyboard.down('d');
  await page.waitForTimeout(400);
  await page.keyboard.up('d');
  const after = await state(page);
  expect(after.player.x).toBeGreaterThan(before.player.x + 10);
  expect(errors).toEqual([]);
});

test('full run: key, vault door, portal, victory card', async ({ page }) => {
  const errors = trackErrors(page);
  await startRun(page);
  await page.evaluate(() => window.dungeonZero!.clearEnemies());
  const s = await state(page);

  // The door stays shut without the key.
  const door = s.doors[0];
  await page.evaluate(([tx, ty]) => window.dungeonZero!.teleport(tx, ty), [door.tx, door.ty + 2]);
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  expect((await state(page)).doorOpen).toBe(false);

  await page.evaluate(([tx, ty]) => window.dungeonZero!.teleport(tx, ty), [s.key.tx, s.key.ty]);
  await expect.poll(async () => (await state(page)).hasKey).toBe(true);

  // Walk into the door from whichever side faces the rest of the dungeon.
  const deltas = [
    [0, 2, 'w'],
    [0, -2, 's'],
    [2, 0, 'a'],
    [-2, 0, 'd'],
  ] as const;
  for (const [dx, dy, keyName] of deltas) {
    if ((await state(page)).doorOpen) break;
    await page.evaluate(([tx, ty]) => window.dungeonZero!.teleport(tx, ty), [door.tx + dx, door.ty + dy]);
    await page.keyboard.down(keyName);
    await page.waitForTimeout(500);
    await page.keyboard.up(keyName);
  }
  expect((await state(page)).doorOpen).toBe(true);

  await page.evaluate(([tx, ty]) => window.dungeonZero!.teleport(tx, ty), [s.portal.tx, s.portal.ty]);
  await expect.poll(async () => (await state(page)).ended).toBe(true);
  await page.waitForTimeout(1600);
  await page.screenshot({ path: 'test-results/victory.png' });
  expect(errors).toEqual([]);
});

test('dying shows the death card and R starts a fresh dungeon', async ({ page }) => {
  const errors = trackErrors(page);
  await startRun(page);
  await page.evaluate(() => window.dungeonZero!.clearEnemies());
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.dungeonZero!.hurt(1));
    await page.waitForTimeout(950); // wait out the invulnerability window
  }
  await expect.poll(async () => (await state(page)).ended).toBe(true);
  await page.waitForTimeout(1800);
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.dungeonZero && !(window.dungeonZero.state() as { ended: boolean }).ended);
  expect((await state(page)).hp).toBe(6);
  expect(errors).toEqual([]);
});

test('holds a steady frame rate in a lit room with enemies', async ({ page }) => {
  await startRun(page);
  const fps = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let frames = 0;
        const start = performance.now();
        const tick = () => {
          frames++;
          if (performance.now() - start < 2000) requestAnimationFrame(tick);
          else resolve((frames * 1000) / (performance.now() - start));
        };
        requestAnimationFrame(tick);
      }),
  );
  console.log(`measured ${fps.toFixed(1)} fps`);
  expect(fps).toBeGreaterThan(45);
});
