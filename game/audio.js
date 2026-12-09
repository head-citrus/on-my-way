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
        master.gain.value = muted ? 0 : .58;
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

  function update(clock, indoors, riverDistance) {
    if (!water || audio.state !== "running") return;
    const t = audio.currentTime;
    outside.gain.setTargetAtTime(indoors ? .13 : 1, t, .19);
    muffling.frequency.setTargetAtTime(indoors ? 290 : 3600, t, .16);
    wind.setTargetAtTime(.068 + Math.sin(clock * .71) * .022, t, .25);
    water.setTargetAtTime(.16 / (1 + riverDistance * .27), t, .23);
  }

  function footstep(wood) {
    if (!noise || audio.state !== "running" || muted) return;
    const t = audio.currentTime;
    const source = audio.createBufferSource();
    source.buffer = noise;
    const tone = filter("bandpass", wood ? 235 : 810);
    tone.Q.value = wood ? 1.15 : .63;
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(.001, t);
    envelope.gain.exponentialRampToValueAtTime(wood ? .17 : .12, t + .017);
    envelope.gain.exponentialRampToValueAtTime(.001, t + .17);
    source.connect(tone).connect(envelope).connect(master);
    source.start(t, Math.random() * 5, .19);
  }

  function toggle() {
    muted = !muted;
    if (master) master.gain.setTargetAtTime(muted ? 0 : .58, audio.currentTime, .07);
  }

  return { start, update, footstep, toggle };
})();
