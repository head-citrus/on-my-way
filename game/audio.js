"use strict";

const Soundscape = (() => {
  let audio;
  let master;
  let outside;
  let muffling;
  let wind;
  let water;
  let noise;
  let muted = false;
  let volume = Preferences.values.volume;

  function filter(type, frequency) {
    const node = audio.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    return node;
  }

  function ambience(frequency) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const tone = filter("lowpass", frequency);
    const volume = audio.createGain();
    volume.gain.value = 0;
    source.connect(tone).connect(volume).connect(outside);
    source.start(0, frequency / 500);
    return volume.gain;
  }

  function start() {
    try {
      if (!audio) {
        audio = new AudioContext();
        master = audio.createGain();
        master.gain.value = muted ? 0 : .58 * volume;
        master.connect(audio.destination);
        outside = audio.createGain();
        outside.gain.value = 0;
        muffling = filter("lowpass", 1400);
        outside.connect(muffling).connect(master);
        noise = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate);
        const samples = noise.getChannelData(0);
        let last = 0;
        for (let i = 0; i < samples.length; i++) {
          const white = Math.random() * 2 - 1;
          last = last * .83 + white * .17;
          samples[i] = last * .72 + white * .28;
        }
        wind = ambience(510);
        water = ambience(1660);
      }
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch {
      // The game can run in environments without an audio device.
    }
  }

  const groundGain = zoom => 1 - .82 * zoom ** 1.22;
  const riverGain = distance => {
    const distanceFromWater = Math.max(0, distance - 3.15);
    const near = 1 - Math.min(1, distanceFromWater / 6.25);
    return .17 * near ** 2.45;
  };

  function update(clock, indoors, riverDistance, menu, zoom) {
    if (!water || audio.state !== "running") return;
    const t = audio.currentTime;
    outside.gain.setTargetAtTime(menu ? 0 : (indoors ? .13 : 1) * Preferences.values.ambience, t, .19);
    muffling.frequency.setTargetAtTime(indoors ? 290 : 3600, t, .16);
    wind.setTargetAtTime(.068 + Math.sin(clock * .71) * .022, t, .25);
    water.setTargetAtTime(riverGain(riverDistance) * groundGain(zoom), t, .23);
  }

  const surfaces = { grass: 3, wood: 3, gravel: 2, stone: 1, mud: 1 };
  const volumes = { grass: .28, wood: .34, gravel: .32, stone: .29, mud: .3 };
  const samples = new Map();
  const last = new Map();

  function footstep(surface, zoom, running) {
    if (muted || !surfaces[surface]) return;
    if (!samples.has(surface)) {
      samples.set(surface, Array.from({ length: surfaces[surface] }, (_, i) => {
        const sample = new Audio(`game/assets/steps/${surface}-${i + 1}.ogg`);
        sample.preload = "auto";
        return sample;
      }));
    }
    const clips = samples.get(surface);
    const previous = last.get(surface) ?? -1;
    const index = (previous + 1 + Math.floor(Math.random() * Math.max(1, clips.length - 1))) % clips.length;
    const clip = clips[index];
    last.set(surface, index);
    clip.currentTime = 0;
    clip.volume = volume * Preferences.values.steps * groundGain(zoom) * volumes[surface] * (running ? 1.25 : 1) * (.89 + Math.random() * .2);
    clip.playbackRate = .94 + Math.random() * .13;
    clip.play().catch(() => {});
  }

  function breathe(zoom) {
    if (!noise || muted || audio.state !== "running") return;
    const source = audio.createBufferSource();
    source.buffer = noise;
    const band = filter("bandpass", 715);
    band.Q.value = .52;
    const envelope = audio.createGain();
    const t = audio.currentTime;
    envelope.gain.setValueAtTime(.001, t);
    envelope.gain.linearRampToValueAtTime(.125 * groundGain(zoom), t + .17);
    envelope.gain.exponentialRampToValueAtTime(.001, t + .48);
    source.connect(band).connect(envelope).connect(master);
    source.start(t, 3.8, .51);
  }

  function mechanism(zoom) {
    if (!noise || muted || audio.state !== "running") return;
    const time = audio.currentTime;
    const source = audio.createBufferSource();
    source.buffer = noise;
    const resonance = filter("bandpass", 870);
    resonance.Q.value = 6;
    const impact = audio.createGain();
    impact.gain.setValueAtTime(.016, time);
    impact.gain.linearRampToValueAtTime(.39 * groundGain(zoom), time + .025);
    impact.gain.exponentialRampToValueAtTime(.01, time + .19);
    source.connect(resonance).connect(impact).connect(master);
    source.start(time, 2.4, .23);
  }

  function toggle() {
    muted = !muted;
    for (const clips of samples.values()) for (const clip of clips) clip.muted = muted;
    if (master) master.gain.setTargetAtTime(muted ? 0 : .58 * volume, audio.currentTime, .07);
  }

  function setVolume(value) {
    volume = value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : .58 * volume, audio.currentTime, .07);
  }

  return { start, update, footstep, breathe, mechanism, toggle, setVolume };
})();
