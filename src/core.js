export const TILE = 32;
export const MAP_COLS = 26;
export const MAP_ROWS = 20;
export const WORLD_W = TILE * MAP_COLS;
export const WORLD_H = TILE * MAP_ROWS;

export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function damageTank(tank) {
  if (tank.shield > 0) {
    tank.shield -= 1;
    return false;
  }
  tank.lives -= 1;
  tank.alive = tank.lives > 0;
  return true;
}

export function hitTile(map, row, col) {
  const tile = map[row]?.[col];
  if (tile === "brick") {
    map[row][col] = "empty";
    return { blocked: true, destroyed: true };
  }
  if (tile === "steel") return { blocked: true, destroyed: false };
  return { blocked: false, destroyed: false };
}

export function getWinner(players, target = 5) {
  return players.find((player) => player.score >= target) ?? null;
}

export function getPlayerCount(mode) {
  return mode === "single" ? 1 : 2;
}

export function createPowerUp(map, random = Math.random) {
  const emptyTiles = [];
  for (let row = 1; row < map.length - 1; row += 1) {
    for (let col = 1; col < map[row].length - 1; col += 1) {
      if (map[row][col] === "empty") emptyTiles.push({ row, col });
    }
  }
  if (!emptyTiles.length) return null;
  const tile = emptyTiles[Math.floor(random() * emptyTiles.length)];
  return {
    type: random() < .5 ? "bomb" : "rapid",
    x: tile.col * TILE + 4,
    y: tile.row * TILE + 4,
    w: 24,
    h: 24,
    life: 10,
  };
}

export function applyPowerUp(player, type) {
  if (type === "rapid") player.rapidFire = 8;
  return { bomb: type === "bomb" };
}

export function getLevelConfig(number) {
  const level = Math.max(1, Math.min(10, number));
  return {
    level,
    enemyCount: 4 + level,
    enemySpeed: 65 + level * 5,
    fireInterval: 1.15 - level * 0.06,
    maxActive: Math.min(6, 2 + Math.ceil(level / 2)),
    spawnInterval: Math.max(0.65, 1.55 - level * 0.08),
  };
}

export function createLevel(number) {
  const n = Math.max(1, Math.min(10, number));
  const config = getLevelConfig(n);
  const map = Array.from({ length: MAP_ROWS }, (_, row) =>
    Array.from({ length: MAP_COLS }, (_, col) => {
      if (row === 0 || col === 0 || row === MAP_ROWS - 1 || col === MAP_COLS - 1) return "steel";
      if (row > MAP_ROWS - 5 && (col < 6 || col > MAP_COLS - 7)) return "empty";
      const seed = (row * 17 + col * 31 + n * 13 + row * col) % 29;
      if (seed < 3 + Math.floor(n / 4)) return "brick";
      if (seed === 7 && n > 2) return "steel";
      if (seed === 11 && n > 1) return "water";
      if (seed === 17) return "grass";
      return "empty";
    })
  );
  const baseRow = MAP_ROWS - 2;
  const baseCol = Math.floor(MAP_COLS / 2);
  for (const col of [2, 12, 22]) {
    map[1][col] = "empty";
    map[2][col] = "empty";
  }
  for (const col of [9, 16]) {
    map[17][col] = "empty";
    map[18][col] = "empty";
  }
  map[baseRow][baseCol] = "base";
  [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1]].forEach(([dr, dc]) => {
    map[baseRow + dr][baseCol + dc] = "brick";
  });
  return { map, ...config, base: { row: baseRow, col: baseCol } };
}

export function createArena() {
  const { map } = createLevel(5);
  map[MAP_ROWS - 2][Math.floor(MAP_COLS / 2)] = "empty";
  return map;
}
