export const CUE_LIBRARY = Object.freeze({
  shoot: { frequency: 210, endFrequency: 85, duration: 0.09, type: "square", volume: 0.055 },
  enemyShoot: { frequency: 150, endFrequency: 65, duration: 0.12, type: "sawtooth", volume: 0.045 },
  ricochet: { frequency: 720, endFrequency: 980, duration: 0.07, type: "square", volume: 0.035 },
  hit: { frequency: 105, endFrequency: 62, duration: 0.15, type: "sawtooth", volume: 0.065 },
  explosion: { frequency: 78, endFrequency: 28, duration: 0.34, type: "sawtooth", volume: 0.11 },
  baseAlarm: { frequency: 440, endFrequency: 110, duration: 0.65, type: "square", volume: 0.12 },
  victory: { frequency: 392, endFrequency: 784, duration: 0.65, type: "triangle", volume: 0.09 },
  defeat: { frequency: 220, endFrequency: 55, duration: 0.8, type: "sawtooth", volume: 0.09 },
});

const EVENT_CUES = Object.freeze({
  playerShoot: "shoot",
  enemyShoot: "enemyShoot",
  wallHit: "ricochet",
  tankHit: "hit",
  tankDestroyed: "explosion",
  baseHit: "baseAlarm",
  victory: "victory",
  defeat: "defeat",
});

export function eventToCue(event) {
  return EVENT_CUES[event] ?? null;
}

export function createAudioEngine({
  contextFactory = () => {
    const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    return AudioContextClass ? new AudioContextClass() : null;
  },
  setIntervalFn = globalThis.setInterval?.bind(globalThis),
  clearIntervalFn = globalThis.clearInterval?.bind(globalThis),
} = {}) {
  let context = null;
  let enabled = true;
  let musicTimer = null;
  let musicStep = 0;
  const bassLine = [55, 55, 65.41, 55, 73.42, 65.41, 49, 55];

  function ensureContext() {
    if (!context) context = contextFactory();
    if (context?.state === "suspended") void context.resume();
    return context;
  }

  function playTone(profile, delay = 0) {
    if (!enabled) return false;
    const audioContext = ensureContext();
    if (!audioContext) return false;
    const start = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = profile.type;
    oscillator.frequency.setValueAtTime(profile.frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, profile.endFrequency), start + profile.duration);
    gain.gain.setValueAtTime(profile.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + profile.duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + profile.duration + 0.02);
    return true;
  }

  function play(cue) {
    const profile = CUE_LIBRARY[cue];
    return profile ? playTone(profile) : false;
  }

  function musicTick() {
    const note = bassLine[musicStep % bassLine.length];
    playTone({ frequency: note, endFrequency: note, duration: 0.16, type: "triangle", volume: 0.018 });
    if (musicStep % 4 === 2) {
      playTone({ frequency: note * 2, endFrequency: note * 1.5, duration: 0.09, type: "square", volume: 0.009 }, 0.02);
    }
    musicStep += 1;
  }

  return {
    unlock: ensureContext,
    play,
    playEvent(event) {
      const cue = eventToCue(event);
      return cue ? play(cue) : false;
    },
    startMusic() {
      if (!enabled || musicTimer !== null || !setIntervalFn) return;
      ensureContext();
      musicTick();
      musicTimer = setIntervalFn(musicTick, 210);
    },
    stopMusic() {
      if (musicTimer === null) return;
      clearIntervalFn?.(musicTimer);
      musicTimer = null;
      musicStep = 0;
    },
    setEnabled(value) {
      enabled = Boolean(value);
      if (!enabled) this.stopMusic();
      return enabled;
    },
    toggle() {
      return this.setEnabled(!enabled);
    },
    isEnabled: () => enabled,
    isMusicPlaying: () => musicTimer !== null,
  };
}
