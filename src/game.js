import {
  TILE, MAP_COLS, MAP_ROWS, WORLD_W, WORLD_H,
  rectsOverlap, damageTank, hitTile, getWinner, createLevel, createArena,
  UPGRADES, createProgression, getLevelReward, getUpgradeCost, buyUpgrade, applyProgression,
  createPowerUp, applyPowerUp,
} from "./core.js";
import { createAudioEngine } from "./audio.js";

const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const ui = {
  overlay: document.querySelector("#overlay"), title: document.querySelector("#overlayTitle"),
  text: document.querySelector("#overlayText"), mode: document.querySelector("#modeLabel"),
  level: document.querySelector("#levelLabel"), p1: document.querySelector("#p1Stat"),
  p2: document.querySelector("#p2Stat"), mission: document.querySelector("#missionText"),
  progress: document.querySelector("#progress"), coins: document.querySelector("#coinLabel"),
  modeActions: document.querySelector("#modeActions"), shop: document.querySelector("#shop"),
  shopCoins: document.querySelector("#shopCoins"), shopMessage: document.querySelector("#shopMessage"),
};
const keys = new Set();
const audio = createAudioEngine();
const DIR = {
  up: { x: 0, y: -1, a: 0 }, right: { x: 1, y: 0, a: Math.PI / 2 },
  down: { x: 0, y: 1, a: Math.PI }, left: { x: -1, y: 0, a: -Math.PI / 2 },
};
let state = { mode: null, paused: false, over: false };
let lastTime = 0;
const isCampaignMode = () => state.mode === "single" || state.mode === "campaign";

function tank(id, x, y, color, controls, enemy = false) {
  return {
    id, x, y, w: 26, h: 26, color, controls, enemy, dir: "up",
    speed: enemy ? 78 : 130, cooldown: 0, lives: enemy ? 1 : 3,
    shield: 0, rapidFire: 0, alive: true, score: 0, respawn: 0, aiTimer: 0,
  };
}

function start(mode) {
  state = {
    mode, level: 1, map: [], players: [], enemies: [], bullets: [], particles: [],
    powerUps: [], powerUpTimer: 4 + Math.random() * 3,
    remaining: 0, totalEnemies: 0, spawnTimer: 0, paused: false, over: false,
    shopping: false, progression: createProgression(),
  };
  ui.overlay.classList.add("hidden");
  ui.modeActions.classList.remove("hidden");
  ui.shop.classList.add("hidden");
  audio.unlock();
  audio.startMusic();
  mode === "versus" ? setupVersus() : setupCampaign();
}

function setupCampaign() {
  const data = createLevel(state.level);
  state.map = data.map;
  state.totalEnemies = data.enemyCount;
  state.remaining = data.enemyCount;
  state.levelConfig = data;
  state.enemies = [];
  state.bullets = [];
  state.powerUps = [];
  state.particles = [];
  state.baseDestroyed = false;
  state.players = [applyProgression(tank(1, TILE * 9, WORLD_H - TILE * 2.1, "#ffb000", { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", fire: "KeyF" }), state.progression)];
  if (state.mode === "campaign") {
    state.players.push(applyProgression(tank(2, TILE * 16, WORLD_H - TILE * 2.1, "#39d5ff", { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", fire: "Slash" }), state.progression));
  }
  ui.mode.textContent = state.mode === "single" ? "单人闯关" : "合作闯关";
  ui.level.textContent = `第 ${state.level} / 10 关`;
  ui.coins.textContent = `金币 ${state.progression.coins}`;
}

function setupVersus() {
  state.map = createArena();
  state.enemies = [];
  state.bullets = [];
  state.powerUps = [];
  state.players = [
    tank(1, TILE * 2, WORLD_H - TILE * 2, "#ffb000", { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", fire: "KeyF" }),
    tank(2, WORLD_W - TILE * 3, TILE * 2, "#39d5ff", { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", fire: "Slash" }),
  ];
  state.players[1].dir = "down";
  ui.mode.textContent = "双人 PK";
  ui.level.textContent = "先得 5 分获胜";
}

function tileBlocks(row, col) {
  return ["brick", "steel", "water", "base"].includes(state.map[row]?.[col]);
}

function canMove(t, nx, ny) {
  const box = { x: nx, y: ny, w: t.w, h: t.h };
  if (nx < TILE || ny < TILE || nx + t.w > WORLD_W - TILE || ny + t.h > WORLD_H - TILE) return false;
  const minC = Math.floor(nx / TILE), maxC = Math.floor((nx + t.w - 1) / TILE);
  const minR = Math.floor(ny / TILE), maxR = Math.floor((ny + t.h - 1) / TILE);
  for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) if (tileBlocks(r, c)) return false;
  return ![...state.players, ...state.enemies].some((other) => other !== t && other.alive && rectsOverlap(box, other));
}

function moveTank(t, direction, dt) {
  t.dir = direction;
  const d = DIR[direction];
  const nx = t.x + d.x * t.speed * dt, ny = t.y + d.y * t.speed * dt;
  if (canMove(t, nx, ny)) { t.x = nx; t.y = ny; }
}

function shoot(t) {
  if (!t.alive || t.cooldown > 0) return;
  const d = DIR[t.dir];
  state.bullets.push({
    x: t.x + t.w / 2 - 3 + d.x * 16, y: t.y + t.h / 2 - 3 + d.y * 16,
    w: t.rapidFire > 0 ? 9 : 6, h: t.rapidFire > 0 ? 9 : 6,
    vx: d.x * (t.rapidFire > 0 ? 460 : 330), vy: d.y * (t.rapidFire > 0 ? 460 : 330),
    owner: t, enemy: t.enemy, boosted: t.rapidFire > 0,
  });
  audio.playEvent(t.enemy ? "enemyShoot" : "playerShoot");
  t.cooldown = t.enemy
    ? state.levelConfig?.fireInterval ?? .8
    : (t.rapidFire > 0 ? .16 : t.fireInterval ?? .36);
}

function playerInput(t, dt) {
  const c = t.controls;
  if (keys.has(c.up)) moveTank(t, "up", dt);
  else if (keys.has(c.down)) moveTank(t, "down", dt);
  else if (keys.has(c.left)) moveTank(t, "left", dt);
  else if (keys.has(c.right)) moveTank(t, "right", dt);
  if (keys.has(c.fire)) shoot(t);
}

function updateEnemy(e, dt) {
  e.aiTimer -= dt;
  if (e.aiTimer <= 0) {
    const target = state.players.filter(p => p.alive).sort((a, b) =>
      Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
    if (target && Math.random() < .55) {
      e.dir = Math.abs(target.x - e.x) > Math.abs(target.y - e.y)
        ? (target.x < e.x ? "left" : "right") : (target.y < e.y ? "up" : "down");
    } else e.dir = ["up", "right", "down", "left"][Math.floor(Math.random() * 4)];
    e.aiTimer = (state.levelConfig?.fireInterval ?? .8) * (.65 + Math.random() * .7);
    if (Math.random() < .8) shoot(e);
  }
  const ox = e.x, oy = e.y;
  moveTank(e, e.dir, dt);
  if (ox === e.x && oy === e.y) e.aiTimer = 0;
}

function explode(x, y, color = "#ffb000") {
  for (let i = 0; i < 10; i++) state.particles.push({
    x, y, vx: (Math.random() - .5) * 150, vy: (Math.random() - .5) * 150,
    life: .25 + Math.random() * .35, color,
  });
}

function respawnPlayer(p) {
  p.alive = true;
  p.shield = 1;
  p.x = p.id === 1 ? TILE * 9 : TILE * 16;
  p.y = WORLD_H - TILE * 2.1;
  p.dir = "up";
}

function strikeTank(target, bullet) {
  explode(target.x + 13, target.y + 13, target.color);
  const lostLife = damageTank(target);
  audio.playEvent(lostLife ? "tankDestroyed" : "tankHit");
  if (!lostLife) return;
  if (state.mode === "versus") {
    bullet.owner.score += 1;
    target.alive = false;
    target.respawn = 1.2;
  } else if (!target.enemy && target.alive) {
    target.alive = false;
    target.respawn = 1.1;
  }
}

function updateBullets(dt) {
  for (const b of state.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < 0 || b.y < 0 || b.x > WORLD_W || b.y > WORLD_H) { b.dead = true; continue; }
    const col = Math.floor((b.x + 3) / TILE), row = Math.floor((b.y + 3) / TILE);
    const tile = state.map[row]?.[col];
    if (tile === "base") {
      b.dead = true; state.baseDestroyed = true; explode(col * TILE + 16, row * TILE + 16, "#ff3b25");
      audio.playEvent("baseHit");
    } else if (hitTile(state.map, row, col).blocked) {
      b.dead = true; explode(b.x, b.y, "#ddd");
      audio.playEvent("wallHit");
    }
    const targets = state.mode === "versus"
      ? state.players.filter(t => t !== b.owner)
      : (b.enemy ? state.players : state.enemies);
    const target = targets.find(t => t.alive && rectsOverlap(b, t));
    if (target) { b.dead = true; strikeTank(target, b); }
  }
  state.bullets = state.bullets.filter(b => !b.dead);
}

function spawnEnemy() {
  const spots = [2, 12, 22];
  const x = spots[Math.floor(Math.random() * spots.length)] * TILE;
  const e = tank(`e${state.remaining}`, x, TILE * 1.2, state.level > 6 ? "#ef593f" : "#91c83e", null, true);
  e.speed = state.levelConfig.enemySpeed;
  e.dir = "down";
  if (canMove(e, e.x, e.y)) state.enemies.push(e);
}

function collectPowerUp(player, powerUp) {
  const { bomb } = applyPowerUp(player, powerUp.type);
  explode(powerUp.x + 12, powerUp.y + 12, powerUp.type === "bomb" ? "#ff593d" : "#55e9ff");
  audio.playEvent("tankHit");
  if (!bomb) return;
  if (state.mode === "versus") {
    const target = state.players.find(other => other !== player && other.alive);
    if (target) strikeTank(target, { owner: player });
  } else {
    state.enemies.filter(enemy => enemy.alive).forEach(enemy => {
      enemy.lives = 0;
      enemy.alive = false;
      explode(enemy.x + 13, enemy.y + 13, enemy.color);
    });
    if (state.enemies.length) audio.playEvent("tankDestroyed");
  }
}

function updatePowerUps(dt) {
  state.powerUpTimer -= dt;
  if (state.powerUpTimer <= 0 && state.powerUps.length === 0) {
    const powerUp = createPowerUp(state.map);
    if (powerUp) state.powerUps.push(powerUp);
    state.powerUpTimer = 7 + Math.random() * 6;
  }
  for (const powerUp of state.powerUps) {
    powerUp.life -= dt;
    const player = state.players.find(candidate => candidate.alive && rectsOverlap(candidate, powerUp));
    if (player) {
      collectPowerUp(player, powerUp);
      powerUp.collected = true;
    }
  }
  state.powerUps = state.powerUps.filter(powerUp => powerUp.life > 0 && !powerUp.collected);
}

function finish(title, text, outcome = "defeat") {
  state.over = true;
  audio.stopMusic();
  audio.playEvent(outcome);
  ui.title.textContent = title;
  ui.text.textContent = text;
  ui.overlay.classList.remove("hidden");
}

function refreshShop() {
  ui.shopCoins.textContent = state.progression.coins;
  ui.coins.textContent = `金币 ${state.progression.coins}`;
  document.querySelectorAll("[data-upgrade]").forEach(button => {
    const type = button.dataset.upgrade;
    const upgrade = UPGRADES[type];
    const level = type === "life" ? state.progression.maxLives - 3 : state.progression[upgrade.field];
    const maxLevel = type === "life" ? upgrade.cap - 3 : upgrade.cap;
    const maxed = state.progression[upgrade.field] >= upgrade.cap;
    const cost = getUpgradeCost(state.progression, type);
    button.innerHTML = `<span>${upgrade.label}</span><small>${type === "life" ? `生命上限 ${state.progression.maxLives}` : `等级 ${level}/${maxLevel}`} · ${maxed ? "已满级" : `${cost} 金币`}</small>`;
    button.disabled = maxed || state.progression.coins < cost;
  });
}

function openShop(clearedLevel) {
  const reward = getLevelReward(clearedLevel);
  state.progression.coins += reward;
  state.shopping = true;
  state.paused = true;
  ui.title.textContent = `第 ${clearedLevel} 关完成`;
  ui.text.textContent = `获得 ${reward} 金币。购买强化后继续进军。`;
  ui.modeActions.classList.add("hidden");
  ui.shop.classList.remove("hidden");
  ui.shopMessage.textContent = "所有强化会同时作用于参战玩家。";
  ui.overlay.classList.remove("hidden");
  refreshShop();
}

function closeShop() {
  state.level += 1;
  state.shopping = false;
  state.paused = false;
  ui.shop.classList.add("hidden");
  ui.overlay.classList.add("hidden");
  setupCampaign();
}

function update(dt) {
  if (!state.mode || state.paused || state.over || state.shopping) return;
  [...state.players, ...state.enemies].forEach(t => {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.rapidFire = Math.max(0, t.rapidFire - dt);
  });
  state.players.forEach(p => {
    if (p.alive) playerInput(p, dt);
    else if (p.lives > 0 || state.mode === "versus") {
      p.respawn -= dt;
      if (p.respawn <= 0) respawnPlayer(p);
    }
  });
  if (isCampaignMode()) {
    state.spawnTimer -= dt;
    const alreadyDefeated = state.totalEnemies - state.remaining;
    if (state.spawnTimer <= 0 && state.enemies.length < state.levelConfig.maxActive && alreadyDefeated + state.enemies.length < state.totalEnemies) {
      spawnEnemy(); state.spawnTimer = state.levelConfig.spawnInterval;
    }
    state.enemies.filter(e => e.alive).forEach(e => updateEnemy(e, dt));
  }
  updateBullets(dt);
  updatePowerUps(dt);
  const before = state.enemies.length;
  state.enemies = state.enemies.filter(e => e.alive);
  state.remaining -= before - state.enemies.length;
  state.particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
  state.particles = state.particles.filter(p => p.life > 0);

  if (isCampaignMode()) {
    if (state.baseDestroyed || state.players.every(p => !p.alive && p.lives <= 0)) finish("任务失败", "基地已失守。按 R 重新挑战本关，或选择其他模式。", "defeat");
    else if (state.remaining <= 0 && state.enemies.length === 0) {
      if (state.level === 10) {
        const reward = getLevelReward(state.level);
        state.progression.coins += reward;
        finish("全线胜利", `十个区域全部肃清！最终获得 ${reward} 金币，累计 ${state.progression.coins} 金币。`, "victory");
      } else openShop(state.level);
    }
  } else {
    const winner = getWinner(state.players, 5);
    if (winner) finish(`玩家 ${winner.id} 获胜`, `最终比分 ${state.players[0].score} : ${state.players[1].score}`, "victory");
  }
  updateUI();
}

function updateUI() {
  const [p1, p2] = state.players;
  if (!p1) return;
  const boostText = player => player.rapidFire > 0 ? ` · 强弹 ${Math.ceil(player.rapidFire)}s` : "";
  ui.p1.textContent = state.mode === "versus"
    ? `得分 ${p1.score}${boostText(p1)}`
    : `生命 ${Math.max(0, p1.lives)} · 护盾 ${p1.shield}${boostText(p1)}`;
  ui.p2.textContent = p2
    ? (state.mode === "versus"
      ? `得分 ${p2.score}${boostText(p2)}`
      : `生命 ${Math.max(0, p2.lives)} · 护盾 ${p2.shield}${boostText(p2)}`)
    : "本局未参战";
  if (state.mode === "versus") {
    ui.mission.textContent = `${p1.score}　—　${p2.score}`;
    ui.progress.style.width = `${Math.max(p1.score, p2.score) * 20}%`;
  } else {
    ui.mission.textContent = `敌军剩余 ${Math.max(0, state.remaining)} · 金币 ${state.progression.coins}`;
    ui.progress.style.width = `${(1 - state.remaining / state.totalEnemies) * 100}%`;
  }
}

function drawMap() {
  ctx.fillStyle = "#111513"; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let r = 0; r < MAP_ROWS; r++) for (let c = 0; c < MAP_COLS; c++) {
    const type = state.map[r][c], x = c * TILE, y = r * TILE;
    if (type === "brick") {
      ctx.fillStyle = "#9e462a"; ctx.fillRect(x + 1, y + 1, 30, 30);
      ctx.strokeStyle = "#502015"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y + 16); ctx.lineTo(x + 32, y + 16);
      ctx.moveTo(x + 10, y); ctx.lineTo(x + 10, y + 16); ctx.moveTo(x + 22, y + 16); ctx.lineTo(x + 22, y + 32); ctx.stroke();
    } else if (type === "steel") {
      ctx.fillStyle = "#858d89"; ctx.fillRect(x + 2, y + 2, 28, 28);
      ctx.fillStyle = "#c1c7c3"; ctx.fillRect(x + 5, y + 5, 4, 4); ctx.fillRect(x + 23, y + 23, 4, 4);
    } else if (type === "water") {
      ctx.fillStyle = "#174968"; ctx.fillRect(x, y, 32, 32);
      ctx.strokeStyle = "#39a1c7"; ctx.beginPath(); ctx.moveTo(x + 3, y + 10); ctx.lineTo(x + 14, y + 7); ctx.lineTo(x + 29, y + 10);
      ctx.moveTo(x + 3, y + 24); ctx.lineTo(x + 17, y + 21); ctx.lineTo(x + 29, y + 24); ctx.stroke();
    } else if (type === "base") {
      ctx.fillStyle = "#d2a83d"; ctx.fillRect(x + 5, y + 6, 22, 22);
      ctx.fillStyle = "#241d0d"; ctx.font = "22px serif"; ctx.fillText("★", x + 5, y + 26);
    } else if (type === "grass") {
      ctx.fillStyle = "#213e26"; ctx.fillRect(x, y, 32, 32);
      ctx.fillStyle = "#3d6c39"; for (let i = 0; i < 7; i++) ctx.fillRect(x + (i * 13) % 29, y + (i * 19) % 28, 4, 8);
    }
  }
}

function drawTank(t) {
  if (!t.alive) return;
  ctx.save();
  ctx.translate(t.x + t.w / 2, t.y + t.h / 2);
  ctx.rotate(DIR[t.dir].a);
  ctx.fillStyle = "#191c1b"; ctx.fillRect(-14, -13, 6, 26); ctx.fillRect(8, -13, 6, 26);
  ctx.fillStyle = t.color; ctx.fillRect(-8, -11, 16, 22);
  ctx.fillStyle = "#202523"; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = t.color; ctx.fillRect(-2, -19, 4, 19);
  if (t.shield) { ctx.strokeStyle = "#d9f6ff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}

function drawPowerUp(powerUp) {
  const pulse = 1 + Math.sin(performance.now() / 140) * .08;
  ctx.save();
  ctx.translate(powerUp.x + 12, powerUp.y + 12);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = powerUp.type === "bomb" ? "#ff563f" : "#32d9ff";
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 12;
  ctx.fillRect(-12, -12, 24, 24);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#111";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 16px monospace";
  ctx.fillText(powerUp.type === "bomb" ? "💣" : "⚡", 0, 1);
  ctx.restore();
}

function render() {
  if (!state.map) { ctx.fillStyle = "#111"; ctx.fillRect(0, 0, WORLD_W, WORLD_H); return; }
  drawMap();
  state.powerUps.forEach(drawPowerUp);
  state.bullets.forEach(b => {
    ctx.fillStyle = b.enemy ? "#ff5a36" : (b.boosted ? "#4de7ff" : "#fff4b2");
    ctx.fillRect(b.x, b.y, b.w, b.h);
  });
  [...state.players, ...state.enemies].forEach(drawTank);
  state.particles.forEach(p => { ctx.globalAlpha = Math.min(1, p.life * 4); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 4, 4); });
  ctx.globalAlpha = 1;
  if (state.paused) {
    ctx.fillStyle = "rgba(0,0,0,.65)"; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.fillStyle = "#ffb000"; ctx.textAlign = "center"; ctx.font = "bold 34px monospace"; ctx.fillText("战斗暂停", WORLD_W / 2, WORLD_H / 2);
    ctx.textAlign = "start";
  }
}

function loop(time) {
  const dt = Math.min(.033, (time - lastTime) / 1000 || 0);
  lastTime = time; update(dt); render(); requestAnimationFrame(loop);
}

function showMenu() {
  audio.stopMusic();
  state = { mode: null, paused: false, over: false };
  ui.title.textContent = "选择作战模式";
  ui.text.textContent = "单人或双人守住基地、肃清十个区域，也可以展开同屏 1 对 1 对决。";
  ui.overlay.classList.remove("hidden");
  ui.modeActions.classList.remove("hidden");
  ui.shop.classList.add("hidden");
  ui.mode.textContent = "等待部署"; ui.level.textContent = "—";
  ui.coins.textContent = "金币 0";
}

document.querySelector("#campaignBtn").addEventListener("click", () => start("campaign"));
document.querySelector("#singleBtn").addEventListener("click", () => start("single"));
document.querySelector("#versusBtn").addEventListener("click", () => start("versus"));
document.querySelectorAll("[data-upgrade]").forEach(button => {
  button.addEventListener("click", () => {
    const result = buyUpgrade(state.progression, button.dataset.upgrade);
    ui.shopMessage.textContent = result.ok
      ? `升级成功，花费 ${result.cost} 金币。`
      : result.reason === "maxed" ? "这项强化已经满级。" : "金币不足。";
    refreshShop();
  });
});
document.querySelector("#nextLevelBtn").addEventListener("click", closeShop);
document.querySelector("#audioBtn").addEventListener("click", event => {
  const enabled = audio.toggle();
  if (enabled && state.mode && !state.over) audio.startMusic();
  event.currentTarget.textContent = `声音：${enabled ? "开" : "关"}`;
  event.currentTarget.setAttribute("aria-pressed", String(enabled));
});
addEventListener("keydown", event => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Slash", "Space"].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === "Enter" && state.mode && !state.over) state.paused = !state.paused;
  if (event.code === "KeyR" && state.mode) start(state.mode);
  if (event.code === "Escape") showMenu();
});
addEventListener("keyup", event => keys.delete(event.code));
requestAnimationFrame(loop);
