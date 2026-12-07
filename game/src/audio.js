// Sound, synthesised with WebAudio — no audio files, nothing over the network. A kick thump,
// a referee's whistle and a crowd swell on a goal. Everything is guarded: with no audio device
// (or before the first gesture) the calls simply do nothing.
let context = null;

function audio() {
  if (context) return context;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    context = new AC();
    return context;
  } catch {
    return null;
  }
}

function tone(freqFrom, freqTo, seconds, type, gainValue) {
  const ac = audio();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, ac.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), ac.currentTime + seconds);
    gain.gain.setValueAtTime(gainValue, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + seconds);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + seconds);
  } catch {
    // Audio is garnish; a failure never stops the game.
  }
}

function noise(seconds, gainValue) {
  const ac = audio();
  if (!ac) return;
  try {
    const length = Math.floor(ac.sampleRate * seconds);
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainValue, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + seconds);
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    source.start();
  } catch {
    // Audio is garnish; a failure never stops the game.
  }
}

export function playKick() {
  tone(160, 55, 0.12, 'sine', 0.5);
}

export function playWhistle(long) {
  tone(2350, 2350, long ? 0.7 : 0.25, 'square', 0.12);
  setTimeout(() => tone(2350, 2350, long ? 0.7 : 0.25, 'square', 0.12), long ? 0 : 320);
}

export function playCheer() {
  noise(1.6, 0.35);
  tone(520, 780, 0.5, 'sine', 0.08);
}
