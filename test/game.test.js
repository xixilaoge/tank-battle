import test from "node:test";
import assert from "node:assert/strict";
import {
  TILE,
  MAP_COLS,
  MAP_ROWS,
  rectsOverlap,
  damageTank,
  hitTile,
  getWinner,
  createLevel,
  getLevelConfig,
  getPlayerCount,
  createPowerUp,
  applyPowerUp,
} from "../src/core.js";

test("rectsOverlap detects collision and separation", () => {
  assert.equal(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 8, y: 8, w: 10, h: 10 }), true);
  assert.equal(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), false);
});

test("brick is destroyed while steel blocks bullets", () => {
  const brickMap = [["brick"]];
  assert.deepEqual(hitTile(brickMap, 0, 0), { blocked: true, destroyed: true });
  assert.equal(brickMap[0][0], "empty");

  const steelMap = [["steel"]];
  assert.deepEqual(hitTile(steelMap, 0, 0), { blocked: true, destroyed: false });
  assert.equal(steelMap[0][0], "steel");
});

test("tank damage consumes shield before lives", () => {
  const tank = { lives: 3, shield: 1, alive: true };
  damageTank(tank);
  assert.deepEqual(tank, { lives: 3, shield: 0, alive: true });
  damageTank(tank);
  assert.deepEqual(tank, { lives: 2, shield: 0, alive: true });
});

test("PK winner requires the configured score", () => {
  assert.equal(getWinner([{ id: 1, score: 4 }, { id: 2, score: 2 }], 5), null);
  assert.equal(getWinner([{ id: 1, score: 5 }, { id: 2, score: 2 }], 5).id, 1);
});

test("campaign contains ten valid, compact levels", () => {
  for (let level = 1; level <= 10; level += 1) {
    const result = createLevel(level);
    assert.equal(result.map.length, MAP_ROWS);
    assert.equal(result.map[0].length, MAP_COLS);
    assert.ok(result.enemyCount >= 4 && result.enemyCount <= 14);
    assert.ok(result.enemyCount <= 4 + level);
  }
  assert.equal(TILE, 32);
});

test("single, co-op and versus modes have the correct player counts", () => {
  assert.equal(getPlayerCount("single"), 1);
  assert.equal(getPlayerCount("campaign"), 2);
  assert.equal(getPlayerCount("versus"), 2);
});

test("campaign difficulty increases monotonically across ten levels", () => {
  const configs = Array.from({ length: 10 }, (_, index) => getLevelConfig(index + 1));
  for (let i = 1; i < configs.length; i += 1) {
    assert.ok(configs[i].enemyCount >= configs[i - 1].enemyCount);
    assert.ok(configs[i].enemySpeed >= configs[i - 1].enemySpeed);
    assert.ok(configs[i].fireInterval <= configs[i - 1].fireInterval);
    assert.ok(configs[i].maxActive >= configs[i - 1].maxActive);
    assert.ok(configs[i].enemyCount > configs[i - 1].enemyCount
      || configs[i].enemySpeed > configs[i - 1].enemySpeed
      || configs[i].fireInterval < configs[i - 1].fireInterval
      || configs[i].maxActive > configs[i - 1].maxActive);
  }
  assert.ok(configs[9].enemySpeed > configs[0].enemySpeed);
  assert.ok(configs[9].fireInterval < configs[0].fireInterval);
});

test("all levels keep player and enemy spawn zones clear", () => {
  for (let level = 1; level <= 10; level += 1) {
    const { map } = createLevel(level);
    for (const col of [2, 12, 22]) {
      assert.equal(map[1][col], "empty");
      assert.equal(map[2][col], "empty");
    }
    for (const col of [9, 16]) {
      assert.equal(map[17][col], "empty");
      assert.equal(map[18][col], "empty");
    }
  }
});

test("power-ups spawn only on playable empty tiles", () => {
  const map = Array.from({ length: 4 }, () => Array(5).fill("steel"));
  map[1][2] = "empty";
  map[2][3] = "empty";

  const bomb = createPowerUp(map, () => 0);
  assert.deepEqual(bomb, {
    type: "bomb",
    x: 2 * TILE + 4,
    y: 1 * TILE + 4,
    w: 24,
    h: 24,
    life: 10,
  });

  const boost = createPowerUp(map, () => 0.99);
  assert.equal(boost.type, "rapid");
  assert.equal(map[Math.floor(boost.y / TILE)][Math.floor(boost.x / TILE)], "empty");
});

test("power-ups expose explicit bomb and timed rapid-fire effects", () => {
  const player = { rapidFire: 0 };
  assert.deepEqual(applyPowerUp(player, "bomb"), { bomb: true });
  assert.equal(player.rapidFire, 0);

  assert.deepEqual(applyPowerUp(player, "rapid"), { bomb: false });
  assert.equal(player.rapidFire, 8);
});
