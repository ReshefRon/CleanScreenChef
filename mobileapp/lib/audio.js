// lib/audio.js
// Migrated from expo-av -> expo-audio
// API surface (configureAudioOnce, playOnce, stopAndUnloadCurrent, warmNeighbors, stopAllAudio) remains identical.

import {
  AudioPlayer,
  AudioPlayerStatus,
  setAudioModeAsync,
  IOSInterruptionMode,
  AndroidInterruptionMode,
} from "expo-audio";

let configured = false;
export async function configureAudioOnce() {
  if (configured) return;
  configured = true;
  try {
    await setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
      playsInSilentModeIOS: false, // respect Silent by default
      interruptionModeIOS: IOSInterruptionMode.DoNotMix,
      shouldDuckAndroid: true,
      interruptionModeAndroid: AndroidInterruptionMode.DoNotMix,
      playThroughEarpieceAndroid: false,
    });
  } catch {}
}

// ---- Warm cache (LRU: keep up to 3 sounds) ----
const CACHE_LIMIT = 3;
const cache = new Map(); // uri -> { player, lastUsedAt }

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
    return st?.isLoaded;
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
  } catch {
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

// Clean stop + unload current
export async function stopAndUnloadCurrent(fadeMs = 120) {
  if (!current.player) return;
  const p = current.player;
  if (current.fading) return;
  current.fading = true;
  try {
    // quick fade-out
    try { await p.setVolumeAsync(1.0); } catch {}
    const steps = 4;
    const step = Math.max(1, Math.floor(fadeMs / steps));
    for (let i = steps - 1; i >= 0; i--) {
      try { await p.setVolumeAsync(i / steps); } catch {}
      await new Promise((r) => setTimeout(r, step));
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
export async function playOnce(uri, onEnd) {
  if (!uri) return;

  if (current.uri === uri && current.player) {
    const st = await current.player.getStatusAsync().catch(() => null);
    if (st?.isLoaded && st.isPlaying) return;
  }

  await stopAndUnloadCurrent(80);

  const p = (await warmAudio(uri)) || null;
  if (!p) return;

  current = { uri, player: p, fading: false };

  p.addStatusUpdateListener(async (st) => {
    if (st.status === AudioPlayerStatus.Finished) {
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
  } catch {}
}

export async function warmNeighbors(uriArray) {
  (uriArray || []).forEach((u) => warmAudio(u));
}

export async function stopAllAudio() {
  await stopAndUnloadCurrent(80);
  for (const [, v] of cache) {
    try { await v.player.unloadAsync(); } catch {}
  }
  cache.clear();
}
