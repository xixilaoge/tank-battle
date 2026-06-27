import test from "node:test";
import assert from "node:assert/strict";
import { CUE_LIBRARY, eventToCue, createAudioEngine } from "../src/audio.js";

function fakeAudioContext() {
  const calls = [];
  const param = () => ({
    setValueAtTime: (...args) => calls.push(["set", ...args]),
    exponentialRampToValueAtTime: (...args) => calls.push(["ramp", ...args]),
  });
  return {
    calls,
    currentTime: 1,
    state: "running",
    destination: {},
    createOscillator() {
      return {
        type: "",
        frequency: param(),
        connect: () => {},
        start: (...args) => calls.push(["start", ...args]),
        stop: (...args) => calls.push(["stop", ...args]),
      };
    },
    createGain() {
      return { gain: param(), connect: () => {} };
    },
    resume: async () => calls.push(["resume"]),
  };
}

test("all required game events map to defined audio cues", () => {
  for (const event of ["playerShoot", "enemyShoot", "wallHit", "tankHit", "tankDestroyed", "baseHit", "victory", "defeat"]) {
    const cue = eventToCue(event);
    assert.ok(cue, `${event} must map to a cue`);
    assert.ok(CUE_LIBRARY[cue], `${cue} must be defined`);
  }
});

test("audio engine plays cues and respects mute state", () => {
  const context = fakeAudioContext();
  const engine = createAudioEngine({ contextFactory: () => context });
  assert.equal(engine.play("shoot"), true);
  assert.ok(context.calls.some(([name]) => name === "start"));

  engine.setEnabled(false);
  const callCount = context.calls.length;
  assert.equal(engine.play("explosion"), false);
  assert.equal(context.calls.length, callCount);
  assert.equal(engine.isEnabled(), false);
});

test("background music starts once and can be stopped", () => {
  const context = fakeAudioContext();
  let scheduled = 0;
  let cleared = 0;
  const engine = createAudioEngine({
    contextFactory: () => context,
    setIntervalFn: () => { scheduled += 1; return 42; },
    clearIntervalFn: id => { assert.equal(id, 42); cleared += 1; },
  });
  engine.startMusic();
  engine.startMusic();
  assert.equal(scheduled, 1);
  assert.equal(engine.isMusicPlaying(), true);
  engine.stopMusic();
  assert.equal(cleared, 1);
  assert.equal(engine.isMusicPlaying(), false);
});
