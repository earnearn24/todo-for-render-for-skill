// 모뎀 접속 소리: 심야접속의 '모뎀 접속음 v3'를 그대로 옮겼습니다.
// (실제 모뎀 녹음 16.4초를 0.1초 단위로 분석해 같은 타임라인·주파수로 합성한 소리)
// 음원 파일 없이 브라우저의 Web Audio로 직접 만듭니다. 시간표는 app.js의 LOG_DIAL에 맞춥니다.
// 바꾼 점: 누르는 번호만 할일접속 번호(01310333)로 바꿨습니다.

let ctx = null;
let master = null;
let pinkBuf = null;

// ---------- 심야접속과 같은 분홍 잡음(pink noise) ----------
function pinkInto(a, g) {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < a.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    a[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11 * g;
    b6 = w * 0.115926;
  }
}
// 끝과 처음을 부드럽게 겹쳐 이음매 없이 반복되게 합니다.
function crossLoop(raw, n, xf) {
  const o = new Float32Array(n);
  o.set(raw.subarray(0, n));
  for (let i = 0; i < xf; i++) {
    const t = i / xf, a = Math.cos((t * Math.PI) / 2), b = Math.sin((t * Math.PI) / 2);
    o[i] = raw[n + i] * a + raw[i] * b;
  }
  return o;
}
function getPink() {
  if (pinkBuf && pinkBuf.sampleRate === ctx.sampleRate) return pinkBuf;
  const sr = ctx.sampleRate, n = Math.floor(36 * sr), xf = sr;
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const raw = new Float32Array(n + xf);
    pinkInto(raw, 1);
    buf.copyToChannel(crossLoop(raw, n, xf), c);
  }
  pinkBuf = buf;
  return buf;
}

// ---------- 소리 장치 준비 (심야접속과 같은 음량·압축기) ----------
function ensureCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false; // 소리를 못 내는 브라우저에서는 조용히 넘어갑니다.
  try {
    ctx = new AC({ latencyHint: 'playback' });
  } catch {
    ctx = new AC();
  }
  master = ctx.createGain();
  master.gain.value = Math.pow(35 / 100, 1.8) * 0.95; // 심야접속 기본 음량 35
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 5;
  comp.attack.value = 0.01;
  comp.release.value = 0.3;
  master.connect(comp).connect(ctx.destination);
  return true;
}

// ---------- 모뎀 접속음 v3 ----------
// 버튼을 누른 순간(사용자 동작) 안에서 불러야 브라우저가 막지 않습니다. 소리 길이(초)를 돌려줍니다.
export function playModem(number = '01310333') {
  stopModem();
  if (!ensureCtx()) return 0;
  const c = ctx;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const t0 = c.currentTime + 0.08, out = c.createGain();
  out.gain.value = 0.55;
  out.connect(master);
  const env = (g, s, d, a, at) => {
    at = at || 0.012;
    g.gain.setValueAtTime(0, t0 + s);
    g.gain.linearRampToValueAtTime(a, t0 + s + at);
    g.gain.setValueAtTime(a, t0 + s + d - at);
    g.gain.linearRampToValueAtTime(0, t0 + s + d);
  };
  const tone = (f, s, d, a, type) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.value = f;
    env(g, s, d, a);
    o.connect(g).connect(out);
    o.start(t0 + s);
    o.stop(t0 + s + d + 0.03);
  };
  const nsrc = (s, d) => {
    const n = c.createBufferSource();
    n.buffer = getPink();
    n.loop = true;
    n.start(t0 + s, Math.random() * 20);
    n.stop(t0 + s + d + 0.1);
    return n;
  };
  // 잡음으로 주파수를 흔드는 반송파 — 녹음의 720/930Hz 워블과 3360Hz 쉿의 정체
  const fm = (f, s, d, a, dev, amf) => {
    const o = c.createOscillator();
    o.frequency.value = f;
    const m = nsrc(s, d);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = amf || 60;
    const mg = c.createGain();
    mg.gain.value = dev;
    m.connect(lp);
    lp.connect(mg);
    mg.connect(o.frequency);
    const g = c.createGain();
    env(g, s, d, a, 0.03);
    const am = nsrc(s, d);
    const alp = c.createBiquadFilter();
    alp.type = 'lowpass';
    alp.frequency.value = 180;
    const ag = c.createGain();
    ag.gain.value = a * 2.5;
    am.connect(alp);
    alp.connect(ag);
    ag.connect(g.gain);
    o.connect(g).connect(out);
    o.start(t0 + s);
    o.stop(t0 + s + d + 0.05);
  };
  const warble = (s, d, a) => {
    fm(720, s, d, a, 900);
    fm(930, s, d, a * 0.8, 900);
  };
  const hiss = (s, d, a) => {
    fm(3360, s, d, a * 0.7, 2200, 90);
    const n = nsrc(s, d);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3380;
    bp.Q.value = 6;
    const g = c.createGain();
    env(g, s, d, a * 1.6, 0.05);
    n.connect(bp).connect(g).connect(out);
  };

  // 1 DTMF 번호 (0.1초 on / 0.1초 off)
  const DT = {
    1: [697, 1209], 2: [697, 1336], 3: [697, 1477],
    4: [770, 1209], 5: [770, 1336], 6: [770, 1477],
    7: [852, 1209], 8: [852, 1336], 9: [852, 1477],
    0: [941, 1336],
  };
  number.split('').filter((d) => DT[d]).forEach((d, i) => {
    const s = 0.3 + i * 0.2;
    tone(DT[d][0], s, 0.1, 0.1);
    tone(DT[d][1], s, 0.1, 0.1);
  });
  // 2 정적 0.5초 → 1200Hz 반송파 0.9초 (끝에 430Hz)
  tone(1203, 2.2, 0.9, 0.05);
  tone(430, 2.9, 0.2, 0.09);
  // 3 1550Hz 강타 → 1800+2400 쌍음 → 750Hz → 3300대 묶음
  tone(1550, 3.1, 0.2, 0.22);
  tone(1800, 3.3, 0.2, 0.08);
  tone(2400, 3.3, 0.2, 0.06);
  tone(1390, 3.5, 0.1, 0.05);
  tone(750, 3.5, 0.3, 0.15);
  [3300, 3453, 3750].forEach((f) => tone(f, 3.9, 0.3, 0.045));
  tone(1800, 4.2, 0.6, 0.07);
  tone(2400, 4.3, 0.3, 0.06);
  // 4 워블 2.0초 → 쉿 2.0초 → 워블 2.9초 (V.32 트레이닝)
  warble(4.8, 2.0, 0.1);
  hiss(6.8, 2.0, 0.075);
  warble(8.8, 2.9, 0.1);
  // 5 쌍음 → 750Hz 강타 + 3300대 → 쌍음 → 쉿 1.8초 → 뚝
  tone(1800, 11.7, 0.2, 0.08);
  tone(2400, 11.7, 0.2, 0.06);
  tone(750, 11.9, 0.3, 0.22);
  tone(3300, 11.9, 0.3, 0.04);
  tone(750, 12.2, 0.4, 0.1);
  [3300, 3453, 3156].forEach((f) => tone(f, 12.2, 0.4, 0.035));
  tone(1800, 12.6, 0.4, 0.08);
  tone(2400, 12.6, 0.4, 0.06);
  hiss(13.0, 1.8, 0.095);

  // 다 끝나면 소리 장치를 닫습니다.
  const mine = ctx;
  setTimeout(() => ctx === mine && stopModem(), 15500);
  return 15.0;
}

// 소리를 바로 끕니다. 화면을 눌러 건너뛸 때도 부릅니다.
export function stopModem() {
  if (!ctx) return;
  const c = ctx;
  ctx = null;
  master = null;
  c.close().catch(() => {});
}
