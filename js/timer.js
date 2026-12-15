// Interval/EMOM timer. Time is computed from wall-clock timestamps, so if iOS
// suspends the page (screen locked), the timer shows the right state on return.

let ctx = null;
let wakeLock = null;
export const prefs = { sound: true, vibrate: true };

export function unlockAudio() {
  try {
    // Safari 17+: play through the silent switch, like a media app.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch { /* not supported */ }
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state !== 'running') ctx.resume();
  // A silent buffer, played inside a user gesture, unlocks audio on iOS.
  const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource();
  s.buffer = b; s.connect(ctx.destination); s.start(0);
}

function tone(freq, dur, at = 0, vol = 0.35) {
  if (!ctx || !prefs.sound) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
function buzz(pattern) { if (prefs.vibrate && navigator.vibrate) navigator.vibrate(pattern); }

export const sounds = {
  hard() { tone(1320, 0.15); tone(1320, 0.15, 0.2); tone(1320, 0.3, 0.4); buzz([200, 80, 200, 80, 300]); },
  easy() { tone(660, 0.25); tone(520, 0.4, 0.3); buzz([400]); },
  work() { tone(1100, 0.5); buzz([300]); },
  tick() { tone(880, 0.08, 0, 0.25); },
  finish() { tone(880, 0.2); tone(1100, 0.2, 0.25); tone(1320, 0.6, 0.5); buzz([200, 100, 200, 100, 600]); },
  test() { this.hard(); },
};

async function lockScreen() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { wakeLock = null; }
}
function releaseScreen() { try { wakeLock?.release(); } catch { /* ignore */ } wakeLock = null; }

export function intervalSegments(block, rounds) {
  const segs = [{ kind: 'ready', label: 'GET READY', dur: 10 }];
  if (block.warmup) segs.push({ kind: 'warm', label: 'WARM-UP', dur: block.warmup });
  for (let r = 1; r <= rounds; r++) {
    segs.push({ kind: 'hard', label: 'HARD', dur: block.hard, round: r, rounds });
    if (r < rounds || block.lastEasy) segs.push({ kind: 'easy', label: 'EASY', dur: block.easy, round: r, rounds });
  }
  return segs;
}
export function emomSegments(rounds, reps) {
  const segs = [{ kind: 'ready', label: 'GET READY', dur: 10 }];
  for (let r = 1; r <= rounds; r++) segs.push({ kind: 'work', label: `${reps} SWINGS`, dur: 60, round: r, rounds });
  return segs;
}

export class Timer {
  constructor(segs, onUpdate) {
    this.segs = segs; this.onUpdate = onUpdate;
    this.total = segs.reduce((a, s) => a + s.dur, 0) * 1000;
    this.startedAt = null; this.pausedAt = null; this.lastIdx = -1; this.lastSec = null; this.finished = false;
    this.onVis = () => {
      if (document.visibilityState === 'visible' && this.running) { unlockAudio(); lockScreen(); this.tick(true); }
    };
  }
  get running() { return this.startedAt != null && this.pausedAt == null && !this.finished; }
  elapsed() {
    if (this.startedAt == null) return 0;
    return Math.min(this.total, (this.pausedAt ?? Date.now()) - this.startedAt);
  }
  start() {
    unlockAudio(); lockScreen();
    this.startedAt = Date.now();
    this.iv = setInterval(() => this.tick(), 100);
    document.addEventListener('visibilitychange', this.onVis);
    this.tick();
  }
  pause() { if (this.running) { this.pausedAt = Date.now(); releaseScreen(); this.tick(); } }
  resume() {
    if (this.pausedAt == null) return;
    unlockAudio(); lockScreen();
    this.startedAt += Date.now() - this.pausedAt; this.pausedAt = null; this.tick();
  }
  skip() {
    const st = this.state(); if (this.finished) return;
    this.startedAt -= st.remaining * 1000 + 1; // jump to next segment
    if (this.pausedAt != null) this.pausedAt = Math.max(this.pausedAt, this.startedAt);
    this.tick();
  }
  stop() {
    clearInterval(this.iv); releaseScreen();
    document.removeEventListener('visibilitychange', this.onVis);
  }
  state() {
    const el = this.elapsed();
    let acc = 0;
    for (let i = 0; i < this.segs.length; i++) {
      const end = acc + this.segs[i].dur * 1000;
      if (el < end) return { idx: i, seg: this.segs[i], remaining: (end - el) / 1000, next: this.segs[i + 1], elapsed: el };
      acc = end;
    }
    return { idx: this.segs.length, seg: null, remaining: 0, next: null, elapsed: el };
  }
  /** Rounds of HARD/WORK fully completed. */
  completedRounds() {
    const el = this.elapsed(); let acc = 0, n = 0;
    for (const s of this.segs) {
      acc += s.dur * 1000;
      if ((s.kind === 'hard' || s.kind === 'work') && acc <= el + 50) n++;
    }
    return n;
  }
  tick(fromBackground = false) {
    const st = this.state();
    if (st.idx !== this.lastIdx) {
      if (this.lastIdx !== -1 || st.idx > 0 || st.seg?.kind !== 'ready') {
        if (!st.seg) sounds.finish();
        else if (st.seg.kind === 'hard') sounds.hard();
        else if (st.seg.kind === 'easy') sounds.easy();
        else if (st.seg.kind === 'work') sounds.work();
        else if (st.seg.kind === 'warm') sounds.easy();
      }
      this.lastIdx = st.idx;
    } else if (!fromBackground && this.running && st.seg) {
      const sec = Math.ceil(st.remaining);
      if (sec !== this.lastSec && sec <= 3 && sec >= 1 && st.next) sounds.tick();
      this.lastSec = sec;
    }
    if (!st.seg && !this.finished) {
      this.finished = true; clearInterval(this.iv); releaseScreen();
    }
    this.onUpdate(st, this);
  }
}

export function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
