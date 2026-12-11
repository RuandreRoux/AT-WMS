"use client";

let ctx: AudioContext | null = null;

/** Short beep: one high tone for OK, two low tones for a block. Never throws. */
export function beep(ok: boolean) {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const tones = ok ? [[1320, 0, 0.12]] : [[220, 0, 0.18], [180, 0.22, 0.3]];
    for (const [f, start, len] of tones) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = ok ? "sine" : "square";
      o.frequency.value = f;
      g.gain.value = 0.15;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + len);
    }
    navigator.vibrate?.(ok ? 60 : [200, 80, 200]);
  } catch {
    /* no audio */
  }
}
