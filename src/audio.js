// Web Audio engine: sample playback (with synthesized fallback while samples load), buses, mixer, reverb.

const PAN = { ride: 0.25, bell: 0.25, hhpedal: -0.2, hhclosed: -0.2, hhhalf: -0.2, kick: 0, snare: -0.05, xstick: -0.05, crash: -0.3 };
const REVERB = 0.05; // wet level relative to the dry sound (5%)
const REL = { bass: 0.05, ebass: 0.06, piano: 0.14, rhodes: 0.12, guitar: 0.1, eguitar: 0.08, synth: 0.18, vibes: 0.22 };
const GAIN = { bass: 0.7, ebass: 0.65, piano: 0.42, rhodes: 0.5, guitar: 0.45, eguitar: 0.4, synth: 2.6, vibes: 0.5, jguitar: 0.22 };
const BASSES = ['bass', 'ebass'];

export class AudioEngine {
  constructor(base = 'samples/') {
    this.base = base;
    this.ctx = null;
    this.sets = {};        // inst -> [{midi, buf, off}]  or drums -> {name: [{buf, off}]}
    this.loading = {};
    this.vol = { bass: 0.8, drums: 0.7, comp: 0.6, arp: 0.65, master: 0.9 };
    this.onStatus = () => {};
  }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  async init() {
    if (this.ctx) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new C({ latencyHint: 'interactive' });
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.15;
    this.master.connect(comp); comp.connect(ctx.destination);
    // room reverb: a few early reflections, then a diffuse tail that gets darker as it decays (about 1.2 s).
    // The impulse response has unit energy, so the send gain is the wet level relative to the dry sound.
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.7), ir = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c), pre = Math.floor(sr * 0.012);
      let lp = 0, e = 0;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / sr;
        const k = 0.55 + 0.4 * Math.min(1, t / 0.9);            // one-pole low-pass that closes with time
        lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
        d[i] = lp * Math.exp(-5.8 * t) * Math.min(1, t / 0.02);
      }
      for (const [ms, g] of c ? [[9, 0.5], [17, -0.38], [29, 0.3], [41, 0.22]] : [[7, 0.5], [19, 0.36], [25, -0.3], [37, 0.24]]) d[Math.floor(sr * ms / 1000)] += g * 0.05;
      for (let i = 0; i < len; i++) e += d[i] * d[i];
      const n = 1 / Math.sqrt(e);
      for (let i = 0; i < len; i++) d[i] *= n;
    }
    this.verb = ctx.createConvolver(); this.verb.normalize = false; this.verb.buffer = ir;
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = REVERB;
    this.verbIn.connect(this.verb); this.verb.connect(this.master);
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this.keysWave = ctx.createPeriodicWave(new Float32Array([0, 1, 0.42, 0.18, 0.09, 0.05]), new Float32Array(6));
    this.applyVolumes();
  }
  /** Safari (iPhone, iPad) only lets the sound start inside a tap: called first thing in the tap, before any await. It
   *  creates the context if needed (a fresh one if the last one got stuck), resumes it and plays one silent sample. */
  unlock() {
    if (this.stale && this.ctx) { try { this.ctx.close(); } catch (e) { /* ignore */ } this.ctx = null; this._gtr = null; this.sess = null; this.bus = null; }
    this.stale = false;
    this.init();   // its body runs right away (nothing in it waits)
    const ctx = this.ctx;
    try { if (ctx.state !== 'running') ctx.resume(); } catch (e) { /* ignore */ }
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0); } catch (e) { /* ignore */ }
  }
  /** Whether the audio clock moves (if it doesn't, set `stale` and the next tap makes a new context). */
  async alive(ms = 800) {
    if (!this.ctx) return false;
    const t0 = this.ctx.currentTime;
    await new Promise(r => setTimeout(r, ms));
    return this.ctx.state === 'running' && this.ctx.currentTime > t0;
  }
  async resume() { if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume(); }
  async suspend() { if (this.ctx) await this.ctx.suspend(); }

  /* ---------- sample loading ---------- */
  async manifest() {
    if (!this._manifest) this._manifest = fetch(this.base + 'manifest.json').then(r => { if (!r.ok) throw new Error('manifest'); return r.json(); });
    return this._manifest;
  }
  async decode(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url);
    const arr = await res.arrayBuffer();
    const buf = await new Promise((ok, ko) => { const p = this.ctx.decodeAudioData(arr, ok, ko); if (p && p.catch) p.catch(ko); });
    // find the onset so every sample starts exactly on time, whatever the encoder padding
    const d = buf.getChannelData(0);
    let peak = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    let on = 0; const th = peak * 0.03;
    while (on < d.length && Math.abs(d[on]) < th) on++;
    return { buf, off: Math.max(0, on / buf.sampleRate - 0.002) };
  }
  /** Loads an instrument ('bass', 'piano', 'rhodes', 'guitar' or 'drums'). Resolves when ready. */
  load(inst) {
    if (inst === 'synth') { this.onStatus(inst, 'ready'); return Promise.resolve(true); } // synthesized, nothing to load
    if (this.sets[inst]) return Promise.resolve(true);
    if (this.loading[inst]) return this.loading[inst];
    this.onStatus(inst, 'loading');
    this.loading[inst] = (async () => {
      const man = await this.manifest();
      if (inst === 'drums') {
        const set = {};
        await Promise.all(Object.entries(man.drums).map(async ([name, files]) => {
          const got = await Promise.allSettled(files.map(f => this.decode(`${this.base}drums/${f}.mp3`)));
          const ok = got.filter(g => g.status === 'fulfilled').map(g => g.value);
          if (ok.length) set[name] = ok; // a missing layer falls back to its neighbours; a missing sound to the synth
        }));
        this.sets.drums = set;
      } else {
        // either a plain list of notes (one file each), or { dir, notes, layers: [{ id, rr, below }], gain }:
        // loudness layers (picked by velocity, `below` is the upper limit) with `rr` alternating takes of each note
        const spec = man[inst], jobs = [];
        if (!spec) throw new Error('not in this build: ' + inst);
        if (Array.isArray(spec)) for (const m of spec) jobs.push({ midi: m, li: 0, url: `${this.base}${inst}/${m}.mp3` });
        else spec.layers.forEach((l, li) => { for (const m of spec.notes) for (let k = 1; k <= (l.rr || 1); k++) jobs.push({ midi: m, li, url: `${this.base}${spec.dir}/${m}${l.id}${k}.mp3` }); });
        const got = await Promise.allSettled(jobs.map(async j => ({ midi: j.midi, li: j.li, ...(await this.decode(j.url)) })));
        const list = got.filter(g => g.status === 'fulfilled').map(g => g.value);
        if (!list.length) throw new Error('no samples for ' + inst);
        list.layers = Array.isArray(spec) ? null : spec.layers;
        list.gain = Array.isArray(spec) ? 1 : (spec.gain || 1);
        list.turn = 0;
        if (spec.release) {   // the noise of the string being damped, one for each sampled note
          const rr = await Promise.allSettled(spec.notes.map(async m => ({ midi: m, ...(await this.decode(`${this.base}${spec.dir}/${m}r1.mp3`)) })));
          list.rel = rr.filter(g => g.status === 'fulfilled').map(g => g.value);
        }
        this.sets[inst] = list;
        if (inst === 'bass' && man.bassghost) { // muted-string noises for ghost notes
          const gg = await Promise.allSettled(man.bassghost.files.map(f => this.decode(`${this.base}${man.bassghost.dir}/${f}.mp3`)));
          const ok = gg.filter(g => g.status === 'fulfilled').map(g => g.value);
          if (ok.length) this.sets.bassghost = ok;
        }
      }
      this.onStatus(inst, 'ready');
      return true;
    })().catch(err => { delete this.loading[inst]; this.onStatus(inst, 'error'); console.warn('sample load failed', inst, err); return false; });
    return this.loading[inst];
  }

  /* ---------- sessions & mixer ---------- */
  newSession() {
    const ctx = this.ctx;
    this.endSession();
    const sess = ctx.createGain(); sess.connect(this.master);
    const bus = {};
    for (const k of ['bass', 'drums', 'comp', 'arp']) { bus[k] = ctx.createGain(); bus[k].connect(sess); }
    bus.comp.connect(this.verbIn); bus.drums.connect(this.verbIn); bus.arp.connect(this.verbIn);
    this.sess = sess; this.bus = bus;
    this.applyVolumes();
  }
  endSession() {
    if (!this.sess) return;
    const s = this.sess;
    try { s.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); } catch (e) { /* ignore */ }
    setTimeout(() => { try { s.disconnect(); } catch (e) { /* ignore */ } }, 500);
    this.sess = null; this.bus = null;
  }
  setVolumes(v) { Object.assign(this.vol, v); this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, curve = x => x * x; // perceptual-ish fader
    this.master.gain.setTargetAtTime(curve(this.vol.master) * 1.2, t, 0.02);
    if (this.bus) for (const k of ['bass', 'drums', 'comp']) this.bus[k].gain.setTargetAtTime(curve(this.vol[k]) * 1.3, t, 0.02);
    // the arpeggio fader has a wider range: above 60 it keeps getting louder, up to 4× (+12 dB) the other faders at the top
    if (this.bus) { const v = this.vol.arp; this.bus.arp.gain.setTargetAtTime(curve(v) * 1.3 * Math.pow(2, Math.max(0, v - 0.6) * 5), t, 0.02); }
  }

  /* ---------- playback ---------- */
  out(node, dest, pan) {
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); p.connect(dest); }
    else node.connect(dest);
  }
  sample(s, t, rate, gain, dest, { dur = null, rel = 0.08, pan = 0, cutoff = 0 } = {}) {
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = s.buf; src.playbackRate.value = rate;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.003);
    let node = src;
    if (cutoff) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; src.connect(f); node = f; }
    node.connect(g);
    this.out(g, dest, pan);
    const natural = (s.buf.duration - s.off) / rate;
    let end = t + natural;
    if (dur != null && dur < natural) { g.gain.setTargetAtTime(0, t + dur, rel); end = t + dur + rel * 6; }
    src.start(t, s.off);
    src.stop(Math.min(end, t + natural) + 0.01);
  }
  play(n) {
    if (!this.bus || n.t < this.ctx.currentTime - 0.05) return;
    if (n.kind === 'drum') return this.drum(n.name, n.t, n.v);
    if (n.kind === 'bass') { const b = n.inst || 'bass'; return n.ghost ? this.ghost(b, n.midi, n.t, n.v) : this.melodic(b, n.midi, n.t, n.dur, n.v, this.bus.bass); }
    if (n.kind === 'arp') return n.inst === 'jguitar' ? this.guitar(n) : this.melodic('vibes', n.midi, n.t, n.dur, n.v, this.bus.arp);   // the arpeggio on vibraphone, the solo on jazz guitar
    if (n.kind === 'chord') {
      const k = 1 / Math.sqrt(n.midis.length);
      // a stab ("acord sec") is cut short: a much faster release than a normal chord
      n.midis.forEach((m, i) => this.melodic(n.inst, m, n.t + i * (n.roll || 0), n.dur, n.v * k * 1.6, this.bus.comp, n.stab ? 0.035 : 0));
    }
  }
  /** The sample for a note: the loudness layer for this velocity, the nearest sampled pitch, the next take in turn. */
  pickSample(set, midi, v) {
    let pool = set;
    if (set.layers) {
      let li = set.layers.findIndex(l => l.below === undefined || v < l.below);
      if (li < 0) li = set.layers.length - 1;
      const inLayer = set.filter(x => x.li === li);
      if (inLayer.length) pool = inLayer;
    }
    let best = pool[0];
    for (const x of pool) if (Math.abs(x.midi - midi) < Math.abs(best.midi - midi)) best = x;
    const takes = pool.filter(x => x.midi === best.midi);
    return takes[set.turn++ % takes.length];
  }
  melodic(inst, midi, t, dur, v, dest, rel = 0) {
    if (inst === 'synth') return this.polySynth(midi, t, dur, v, dest);
    const set = this.sets[inst];
    if (!set) return inst === 'vibes' ? this.synthVibes(midi, t, dur, v, dest) : this.synth(BASSES.includes(inst) ? 'bass' : inst, midi, t, dur, v, dest);
    const s = this.pickSample(set, midi, v);
    const rate = Math.pow(2, (midi - s.midi) / 12);
    const gain = Math.pow(Math.max(0.05, v), 1.4) * GAIN[inst] * (set.gain || 1);
    // guitar: a soft low-pass keeps it round and warm, like a hollow-body with the tone knob rolled back
    const cutoff = { piano: 1600 + v * 7000, rhodes: 1600 + v * 7000, bass: 900 + v * 1800, ebass: 2400 + v * 3000, guitar: 1500 + v * 1700, eguitar: 2600 + v * 4000 }[inst] || 0;
    this.sample(s, t, rate, gain, dest, { dur, rel: rel || REL[inst], pan: BASSES.includes(inst) ? 0 : inst === 'eguitar' ? -0.18 : inst === 'vibes' ? -0.1 : 0.12, cutoff });
  }
  /* ---------- jazz guitar (the solo) ---------- */
  /** The amplifier the guitar goes through, set for a warm jazz sound: some body, the nasal middle taken down, the tone
   *  knob rolled back, a soft valve stage, the speaker, and a little more room than the band gets. */
  guitarBus() {
    if (this._gtr && this._gtr.bus === this.bus) return this._gtr.in;
    const ctx = this.ctx, f = (type, freq, q, gain) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; if (gain) b.gain.value = gain; return b; };
    const inp = ctx.createGain(), body = f('peaking', 240, 0.8, 4), mid = f('peaking', 1500, 0.9, -5), tone = f('lowpass', 1300, 0.6), drive = ctx.createWaveShaper(),
      cab = f('lowpass', 2700, 0.5), hp = f('highpass', 85, 0.7), room = ctx.createGain();
    const curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(1.4 * x) / Math.tanh(1.4); }
    drive.curve = curve;
    inp.connect(body); body.connect(mid); mid.connect(tone); tone.connect(drive); drive.connect(cab); cab.connect(hp);
    this.out(hp, this.bus.arp, -0.1);
    room.gain.value = 1.2; hp.connect(room); room.connect(this.verbIn);
    this._gtr = { in: inp, bus: this.bus };
    return inp;
  }
  /**
   * One note of the guitar. `art` is how it is played: 'pick' (the default), 'slur' (hammered on or pulled off: no pick
   * attack), 'slide' (slurred, reached by sliding up from the fret below), 'grace' (picked a fret below and slid up at
   * once), 'ghost' (muted, swallowed), 'stac' (cut short). `damp` adds the small noise of the finger stopping the
   * string. Long notes get a slow vibrato once they have settled.
   */
  guitar({ midi, t, dur, v, art = 'pick', damp = false }) {
    const set = this.sets.jguitar;
    if (!set) return this.synth('guitar', midi, t, dur, v, this.bus.arp);
    const ctx = this.ctx, bus = this.guitarBus(), slurred = art === 'slur' || art === 'slide', ghost = art === 'ghost';
    const s = this.pickSample(set, midi, slurred || ghost ? Math.min(v, 0.5) : v);
    const rate = Math.pow(2, (midi - s.midi) / 12), base = GAIN.jguitar * (set.gain || 1);
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = s.buf;
    if (art === 'slide' || art === 'grace') {
      const glide = art === 'grace' ? 0.075 : 0.05;
      src.playbackRate.setValueAtTime(rate / 1.05946, t); src.playbackRate.exponentialRampToValueAtTime(rate, t + glide);
    } else src.playbackRate.value = rate;
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = ghost ? 600 : 950 + v * 1400;   // softer notes are darker
    // a slurred note has no pick: it starts just past the attack of the recording, a little softer
    const skip = slurred ? 0.03 : 0, gain = Math.pow(Math.max(0.05, v), 1.4) * base * (slurred ? 0.82 : 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + (slurred ? 0.016 : 0.003));
    const natural = (s.buf.duration - s.off) / rate - skip;
    let end = t + natural;
    if (ghost) { g.gain.setTargetAtTime(0, t + 0.018, 0.03); end = t + 0.25; }
    else if (dur < natural) {
      const rel = art === 'stac' ? 0.018 : 0.04;
      g.gain.setTargetAtTime(0, t + dur, rel); end = t + dur + rel * 6;
      if ((damp || art === 'stac') && set.rel && set.rel.length) {
        let r = set.rel[0];
        for (const x of set.rel) if (Math.abs(x.midi - midi) < Math.abs(r.midi - midi)) r = x;
        const rs = ctx.createBufferSource(), rg = ctx.createGain();
        rs.buffer = r.buf; rg.gain.value = base * 0.5 * Math.max(0.25, 1 - dur / 1.6) * (0.5 + v * 0.5);
        rs.connect(rg); rg.connect(bus); rs.start(t + dur, r.off);
      }
    }
    if (dur > 0.55 && !ghost) {
      const lfo = ctx.createOscillator(), d = ctx.createGain();
      lfo.frequency.value = 5.2 + Math.random() * 0.5;
      d.gain.setValueAtTime(0, t); d.gain.setValueAtTime(0, t + 0.25); d.gain.linearRampToValueAtTime(rate * 0.006, t + 0.7);
      lfo.connect(d); d.connect(src.playbackRate); lfo.start(t + 0.2); lfo.stop(end + 0.05);
    }
    src.connect(lp); lp.connect(g); g.connect(bus);
    src.start(t, s.off + skip * rate); src.stop(end + 0.02);
  }
  /** Vibraphone without samples: a sine bar with its tuned overtone (two octaves up) that dies quickly, and a soft mallet tick. */
  synthVibes(midi, t, dur, v, dest) {
    const ctx = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12), g = ctx.createGain();
    const peak = 0.12 * Math.pow(Math.max(0.05, v), 1.3);
    const ring = Math.max(0.25, dur) + 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, t + Math.min(0.5, ring * 0.6));
    g.gain.setTargetAtTime(0.0001, t + Math.max(0.08, dur), REL.vibes);
    for (const [mult, lvl, decay] of [[1, 1, 0], [4, 0.28, 0.18], [10, 0.07, 0.05]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.value = f * mult;
      if (decay) { og.gain.setValueAtTime(lvl, t); og.gain.exponentialRampToValueAtTime(0.0001, t + decay); } else og.gain.value = lvl;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + ring + REL.vibes * 6);
    }
    this.out(g, dest, -0.1);
  }
  /** Pop polysynth: two detuned saws and a square an octave down, through a low-pass that closes after the attack. */
  polySynth(midi, t, dur, v, dest) {
    const ctx = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12);
    const lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(900 + v * 3200, t); lp.frequency.exponentialRampToValueAtTime(700 + v * 900, t + 0.35);
    const peak = 0.05 * Math.pow(Math.max(0.05, v), 1.2) * GAIN.synth;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(peak * 0.65, t + 0.3);
    g.gain.setTargetAtTime(0.0001, t + Math.max(0.05, dur), REL.synth);
    const end = t + Math.max(0.05, dur) + REL.synth * 6;
    for (const [type, mult, det, lvl] of [['sawtooth', 1, -7, 1], ['sawtooth', 1, 7, 1], ['square', 0.5, 0, 0.45]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = f * mult; o.detune.value = det; og.gain.value = lvl;
      o.connect(og); og.connect(lp); o.start(t); o.stop(end);
    }
    lp.connect(g);
    this.out(g, dest, 0.1);
  }
  /** Bass ghost note: the string muted by the fretting hand — a short, dark thump with barely any pitch. */
  ghost(inst, midi, t, v) {
    const gs = inst === 'bass' && this.sets.bassghost;
    if (gs) { // a real muted pluck: all noise, no pitch; never the same take twice in a row
      let i = Math.floor(Math.random() * gs.length);
      if (i === this.lastGhost) i = (i + 1) % gs.length;
      this.lastGhost = i;
      return this.sample(gs[i], t, 0.94 + Math.random() * 0.12, Math.pow(v, 1.2) * 0.5, this.bus.bass, { cutoff: 1500 });
    }
    const set = this.sets[inst] || this.sets.bass;
    if (!set) return this.synth('bass', midi, t, 0.05, v * 0.4, this.bus.bass);
    const s = this.pickSample(set, midi, v);
    this.sample(s, t, Math.pow(2, (midi - s.midi) / 12), Math.pow(v, 1.4) * GAIN.bass * 0.3, this.bus.bass, { dur: 0.03, rel: 0.012, cutoff: 300 });
    // a touch of finger noise
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    src.connect(f); f.connect(g); g.connect(this.bus.bass); src.start(t, Math.random() * 0.5); src.stop(t + 0.05);
  }
  drum(name, t, v) {
    const set = this.sets.drums && this.sets.drums[name];
    if (!set) return this.synthDrum(name, t, v);
    const layers = set.length;
    let idx;
    if (name === 'ride') idx = (v < 0.45 ? 0 : v < 0.72 ? 1 : 2) * 2 + (Math.random() < 0.5 ? 0 : 1);
    else if (name === 'hhpedal' || name === 'hhclosed') idx = (v < 0.6 ? 0 : 1) * 2 + (Math.random() < 0.5 ? 0 : 1);
    else if (name === 'crash') idx = Math.floor(Math.random() * layers);
    // snare with many takes: four loudness steps, and a different neighbouring take every time
    else if (name === 'snare' && layers >= 8) { const per = Math.floor(layers / 4); idx = Math.min(3, Math.floor(v * 4)) * per + Math.floor(Math.random() * per); }
    else idx = Math.min(layers - 1, Math.floor(v * layers));
    const s = set[Math.min(idx, layers - 1)];
    this.sample(s, t, 1, name === 'crash' ? 0.1 + 0.5 * v : 0.35 + 0.75 * v, this.bus.drums, { pan: PAN[name] || 0 });
  }
  /** Count-in click. level 2 = bar start, 1 = start of a group (odd meters), 0 = other beats. */
  click(t, level) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = level === 2 || level === true ? 1760 : level === 1 ? 1480 : 1180;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(this.sess || this.master); o.start(t); o.stop(t + 0.08);
  }

  /* ---------- synthesized fallback (used until samples arrive, or if they fail) ---------- */
  env(g, t, peak, a, decay) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay); }
  synth(inst, midi, t, dur, v, dest) {
    const ctx = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12), o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    if (inst === 'bass') { o.type = 'triangle'; lp.frequency.value = f * 4; }
    else { o.setPeriodicWave(this.keysWave); lp.frequency.value = 2600; }
    o.frequency.value = f;
    const peak = (inst === 'bass' ? 0.5 : 0.07) * v;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(peak * 0.4, t + 0.4);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.05);
    o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.4);
  }
  synthDrum(name, t, v) {
    const ctx = this.ctx, dest = this.bus.drums;
    const noise = (hp, bp, peak, decay) => {
      const s = ctx.createBufferSource(); s.buffer = this.noise; let node = s;
      if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
      if (bp) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = bp; node.connect(f); node = f; }
      const g = ctx.createGain(); this.env(g, t, peak, 0.002, decay); node.connect(g); g.connect(dest);
      s.start(t, Math.random() * 0.5); s.stop(t + decay + 0.05);
    };
    if (name === 'ride' || name === 'bell') noise(5200, 0, 0.14 * v, 0.4);
    else if (name === 'crash') noise(3800, 0, 0.12 * v, 1.3);
    else if (name.startsWith('hh')) noise(7500, 0, 0.2 * v, 0.05);
    else if (name === 'snare') noise(0, 1900, 0.4 * v, 0.15);
    else if (name === 'xstick') noise(0, 2600, 0.5 * v, 0.035);
    else if (name === 'kick') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      this.env(g, t, 0.9 * v, 0.003, 0.28); o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.35);
    }
  }
}
