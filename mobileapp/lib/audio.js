// lib/audio.js
// Migrated to expo-av (official).
// Public API preserved: configureAudioOnce, playOnce, stopAndUnloadCurrent, warmNeighbors, stopAllAudio.

import { Audio } from "expo-av";

// ---- One-time audio mode config ----
let configured = false;
export async function configureAudioOnce() {
  if (configured) return;
  configured = true;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
      playsInSilentModeIOS: false, // iOS: respect Silent; set true if you want playback on Silent
      interruptionModeIOS: Audio.InterruptionModeIOS.DoNotMix,
      shouldDuckAndroid: true,
      interruptionModeAndroid: Audio.InterruptionModeAndroid.DoNotMix,
      playThroughEarpieceAndroid: false, // use speaker, not earpiece
    });
  } catch (e) {
    // swallow to avoid crashing UI; logs can be added if needed
  }
}

// ---- Tiny wrapper around Audio.Sound (preferred over class inheritance) ----
class AudioPlayer {
  constructor() {
    this._s = new Audio.Sound();
  }
  async loadAsync(opts) { return this._s.loadAsync(opts); }
  async setIsLoopingAsync(v) { return this._s.setIsLoopingAsync(v); }
  async setVolumeAsync(v) { return this._s.setVolumeAsync(v); }
  async playFromPositionAsync(ms) { return this._s.playFromPositionAsync(ms); }
  async stopAsync() { return this._s.stopAsync(); }
  async unloadAsync() { return this._s.unloadAsync(); }
  async getStatusAsync() { return this._s.getStatusAsync(); }
  async setPositionAsync(ms) { return this._s.setPositionAsync(ms); }
  setOnPlaybackStatusUpdate(cb) { this._s.setOnPlaybackStatusUpdate(cb); }
}

// ---- Warm cache (LRU: keep up to 3 sounds) ----
const CACHE_LIMIT = 3;
const cache = new Map(); // uri -> { player, lastUsedAt }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function touch(uri) {
  const it = cache.get(uri);
  if (it) it.lastUsedAt = Date.now();
}

function evictLRU() {
  if (cache.size <= CACHE_LIMIT) return;
  const arr = [...cache.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
  const [oldUri, old] = arr[0];
  try { old.player.unloadAsync(); } catch {}
  cache.delete(oldUri);
}

async function ensureLoaded(player) {
  try {
    const st = await player.getStatusAsync();
    return !!st?.isLoaded;
  } catch {
    return false;
  }
}

export async function warmAudio(uri) {
  if (!uri) return null;

  // cache hit? verify still loaded
  const hit = cache.get(uri);
  if (hit) {
    if (await ensureLoaded(hit.player)) {
      touch(uri);
      return hit.player;
    }
    try { await hit.player.unloadAsync(); } catch {}
    cache.delete(uri);
  }

  try {
    const player = new AudioPlayer();
    await player.loadAsync({ uri });
    await player.setIsLoopingAsync(false);
    cache.set(uri, { player, lastUsedAt: Date.now() });
    evictLRU();
    return player;
  } catch (e) {
    console.warn("warmAudio failed for", uri, e);
    return null;
  }
}

let current = { uri: null, player: null, fading: false };

function removeFromCacheByPlayer(p) {
  for (const [u, v] of cache) {
    if (v.player === p) {
      cache.delete(u);
      break;
    }
  }
}

// Clean stop + unload current (with short fade-out)
export async function stopAndUnloadCurrent(fadeMs = 120) {
  if (!current.player) return;
  const p = current.player;
  if (current.fading) return;
  current.fading = true;
  try {
    // quick fade-out (best effort)
    try { await p.setVolumeAsync(1.0); } catch {}
    const steps = 4;
    const step = Math.max(1, Math.floor(fadeMs / steps));
    for (let i = steps - 1; i >= 0; i--) {
      try { await p.setVolumeAsync(i / steps); } catch {}
      await sleep(step);
    }
    try { await p.stopAsync(); } catch {}
  } finally {
    try { await p.unloadAsync(); } catch {}
    removeFromCacheByPlayer(p);
    if (current.player === p) current = { uri: null, player: null, fading: false };
    else current.fading = false;
  }
}

// Play once from start
// onEnd is called when playback finishes naturally (didJustFinish)
export async function playOnce(uri, onEnd) {
  if (!uri) return;

  // If same URI is already playing, avoid duplicate trigger
  if (current.uri === uri && current.player) {
    const st = await current.player.getStatusAsync().catch(() => null);
    if (st?.isLoaded && st.isPlaying) return;
  }

  await stopAndUnloadCurrent(80);

  const p = (await warmAudio(uri)) || null;
  if (!p) {
    console.warn("playOnce: warmAudio returned null for", uri);
    return;
  }

  current = { uri, player: p, fading: false };

  // Finish/cleanup handler – expo-av reports didJustFinish on end
  p.setOnPlaybackStatusUpdate(async (st) => {
    if (!st?.isLoaded) return;
    if (st.didJustFinish) {
      try { await p.stopAsync(); } catch {}
      try { await p.unloadAsync(); } catch {}
      removeFromCacheByPlayer(p);
      if (current.player === p) current = { uri: null, player: null, fading: false };
      onEnd && onEnd();
    }
  });

  try {
    await p.setIsLoopingAsync(false);
    await p.setVolumeAsync(1.0);
    await p.playFromPositionAsync(0);
    touch(uri);
  } catch (e) {
    console.warn("playOnce: failed to start", uri, e);
  }
}

export async function warmNeighbors(uriArray) {
  (uriArray || []).forEach((u) => { if (u) warmAudio(u); });
}

export async function stopAllAudio() {
  await stopAndUnloadCurrent(80);
  for (const [, v] of cache) {
    try { await v.player.unloadAsync(); } catch {}
  }
  cache.clear();
}
