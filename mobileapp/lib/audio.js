// lib/audio.js
// One-shot manual audio: tap to play once; no auto-replay; clean stop on navigation.
// Robust finish handling: on end -> stop + unload + remove from cache + reset current.
// Also validates cache entries are still loaded.

import { Audio } from "expo-av";

let configured = false;
export async function configureAudioOnce() {
  if (configured) return;
  configured = true;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
      playsInSilentModeIOS: false, // respect Silent by default
      interruptionModeIOS: Audio.INTERRUPTION_MODE_IOS_DO_NOT_MIX,
      shouldDuckAndroid: true,
      interruptionModeAndroid: Audio.INTERRUPTION_MODE_ANDROID_DO_NOT_MIX,
      playThroughEarpieceAndroid: false,
    });
  } catch {}
}

// ---- Warm cache (LRU: keep up to 3 sounds) ----
const CACHE_LIMIT = 3;
const cache = new Map(); // uri -> { sound, lastUsedAt }

function touch(uri) {
  const it = cache.get(uri);
  if (it) it.lastUsedAt = Date.now();
}

function evictLRU() {
  if (cache.size <= CACHE_LIMIT) return;
  const arr = [...cache.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
  const [oldUri, old] = arr[0];
  try { old.sound.unloadAsync(); } catch {}
  cache.delete(oldUri);
}

async function ensureLoaded(sound) {
  try {
    const st = await sound.getStatusAsync();
    return !!st?.isLoaded;
  } catch {
    return false;
  }
}

export async function warmAudio(uri) {
  if (!uri) return null;

  // cache hit? verify it's still loaded
  const hit = cache.get(uri);
  if (hit) {
    if (await ensureLoaded(hit.sound)) {
      touch(uri);
      return hit.sound;
    }
    // stale/unloaded: drop and recreate
    try { await hit.sound.unloadAsync(); } catch {}
    cache.delete(uri);
  }

  try {
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: false, isLooping: false, progressUpdateIntervalMillis: 250 },
      null,
      true // downloadFirst
    );
    try { await sound.setIsLoopingAsync(false); } catch {}
    cache.set(uri, { sound, lastUsedAt: Date.now() });
    evictLRU();
    return sound;
  } catch {
    return null;
  }
}

let current = { uri: null, sound: null, fading: false };

function removeFromCacheBySound(snd) {
  for (const [u, v] of cache) {
    if (v.sound === snd) {
      cache.delete(u);
      break;
    }
  }
}

// Clean stop + unload current; also remove from cache and reset current
export async function stopAndUnloadCurrent(fadeMs = 120) {
  if (!current.sound) return;
  const s = current.sound;
  if (current.fading) return;
  current.fading = true;
  try {
    // quick fade-out
    try { await s.setVolumeAsync(1.0); } catch {}
    const steps = 4;
    const step = Math.max(1, Math.floor(fadeMs / steps));
    for (let i = steps - 1; i >= 0; i--) {
      try { await s.setVolumeAsync(i / steps); } catch {}
      await new Promise((r) => setTimeout(r, step));
    }
    try { await s.stopAsync(); } catch {}
  } finally {
    try { await s.unloadAsync(); } catch {}
    removeFromCacheBySound(s);
    if (current.sound === s) current = { uri: null, sound: null, fading: false };
    else current.fading = false;
  }
}

// Play once from start. If SAME uri is already playing -> no-op (do nothing).
export async function playOnce(uri, onEnd) {
  if (!uri) return;

  // If the same sound is already playing, do nothing
  if (current.uri === uri && current.sound) {
    const st = await current.sound.getStatusAsync().catch(() => null);
    if (st?.isLoaded && st.isPlaying) return;
  }

  // Stop any previous (including stale) before playing new
  await stopAndUnloadCurrent(80);

  const s = (await warmAudio(uri)) || null;
  if (!s) return;

  current = { uri, sound: s, fading: false };

  s.setOnPlaybackStatusUpdate(async (st) => {
    if (!st?.isLoaded) return;
    if (st.didJustFinish) {
      // On finish: stop + unload + remove from cache + reset current
      try { await s.stopAsync(); } catch {}
      try { await s.setIsLoopingAsync(false); } catch {}
      try { await s.setStatusAsync({ positionMillis: 0, shouldPlay: false }); } catch {}
      try { await s.unloadAsync(); } catch {}
      removeFromCacheBySound(s);
      if (current.sound === s) current = { uri: null, sound: null, fading: false };
      onEnd && onEnd();
    }
  });

  try {
    await s.setIsLoopingAsync(false);
    await s.setVolumeAsync(1.0);
    await s.playFromPositionAsync(0); // one-shot
    touch(uri);
  } catch {}
}

// Warm neighbors (N-1, N+1)
export async function warmNeighbors(uriArray) {
  (uriArray || []).forEach((u) => warmAudio(u));
}

// Stop everything when leaving screen
export async function stopAllAudio() {
  await stopAndUnloadCurrent(80);
  for (const [, v] of cache) {
    try { await v.sound.unloadAsync(); } catch {}
  }
  cache.clear();
}
