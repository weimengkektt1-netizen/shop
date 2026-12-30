const SOUND_STORAGE_KEY = 'myyoupin_notification_sound_enabled_v1';

let sharedAudioCtx = null;
let audioUnlockBound = false;

export function isNotificationSoundEnabled() {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage restrictions
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('myyoupin:sound-setting-changed', { detail: { enabled: Boolean(enabled) } })
    );
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function bindAudioUnlockOnFirstGesture() {
  if (typeof window === 'undefined' || audioUnlockBound) return;
  audioUnlockBound = true;
  const unlock = () => {
    try {
      getAudioContext();
    } catch {
      // ignore autoplay block
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
}

/**
 * 使用 Web Audio API 合成清晰的提示音，无需加载外部音频文件，支持离线播放：
 * - order / payment: 欢快三音阶叮咚铃声（新订单提醒）
 * - support: 清脆双音客服咨询提醒
 * - 其他: 柔和双音系统提醒
 */
export function playNotificationChime(category = 'order', { force = false } = {}) {
  if (!force && !isNotificationSoundEnabled()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime;
    const notes =
      category === 'order' || category === 'payment'
        ? [
            { freq: 1046.5, start: 0, dur: 0.14, gain: 0.22 }, // C6
            { freq: 1318.5, start: 0.12, dur: 0.16, gain: 0.24 }, // E6
            { freq: 1567.98, start: 0.25, dur: 0.28, gain: 0.26 }, // G6
          ]
        : category === 'support'
          ? [
              { freq: 880, start: 0, dur: 0.14, gain: 0.22 }, // A5
              { freq: 1174.66, start: 0.13, dur: 0.24, gain: 0.24 }, // D6
            ]
          : [
              { freq: 783.99, start: 0, dur: 0.13, gain: 0.18 }, // G5
              { freq: 1046.5, start: 0.12, dur: 0.22, gain: 0.2 }, // C6
            ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gainNode.gain.setValueAtTime(0.0001, now + n.start);
      gainNode.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.03);
    }
    return true;
  } catch {
    return false;
  }
}
