"use strict";

const FieldMap = (() => {
  const size = 4;
  const min = -36;
  const max = 36;
  const scale = 7.45;
  const step = size * scale;
  const labels = [
    { x: -10, z: 1.5, sx: -10, sz: -1.7, text: "Элдербрук" },
    { x: 2, z: 6.5, sx: 2, sz: 10, text: "Старый причал" },
    { x: 7, z: -2.7, sx: 9, sz: -5.3, text: "Мост через Уинн" },
    { x: 22.8, z: -11.9, sx: 23, sz: -18, text: "Восточный холм" }
  ];
  const key = (x, z) => `${Math.floor(x / size)}:${Math.floor(z / size)}`;

  function survey(state) {
    const seen = state.survey;
    const visited = key(state.x, state.z);
    if (seen[visited] === 2) return false;
    seen[visited] = 2;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nearby = key(state.x + dx * size, state.z + dz * size);
        seen[nearby] ||= 1;
      }
    }
    return true;
  }

  function draw(canvas, state) {
    const ctx = canvas.getContext("2d");
    const cx = canvas.width / 2;
    const cz = canvas.height / 2;
    const px = x => cx + x * scale;
    const pz = z => cz + z * scale;
    const ink = "#5e503b";
    const seen = (x, z) => state.survey[key(x, z)] || 0;

    function line(points, color, width, dashed = []) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed);
      ctx.beginPath();
      points.forEach(([x, z], i) => {
        if (i) ctx.lineTo(px(x), pz(z));
        else ctx.moveTo(px(x), pz(z));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function only(level) {
      ctx.save();
      ctx.beginPath();
      for (let z = min; z < max; z += size) {
        for (let x = min; x < max; x += size) {
          if (seen(x, z) !== level) continue;
          const neighbors = [
            [seen(x - size, z), seen(x, z - size)], [seen(x + size, z), seen(x, z - size)],
            [seen(x + size, z), seen(x, z + size)], [seen(x - size, z), seen(x, z + size)]
          ];
          const corners = neighbors.map(([side, top]) => side === level || top === level ? 0 : level === 1 ? 8 : 4);
          ctx.roundRect(px(x), pz(z), step + .2, step + .2, corners);
        }
      }
      ctx.clip();
    }

    function terrain(level) {
      only(level);
      for (let z = min; z < max; z += .5) {
        for (let x = min; x < max; x += .5) {
          if (seen(x, z) !== level) continue;
          const elevation = World.ground(x, z);
          const shade = Math.min(1, Math.max(-1, (elevation - World.ground(x - .65, z - .65)) * 3.2));
          const water = elevation < -.44;
          const depth = Math.max(0, elevation);
          if (water) ctx.fillStyle = level === 2 ? "#789a99" : "#b1bcaa";
          else if (level === 1) ctx.fillStyle = `rgb(${181 - depth * 4} ${180 - depth * 3} ${146 - depth * 4})`;
          else {
            const contour = depth > .2 && (depth * 2.4) % 1 < .12 ? 13 : 0;
            const variation = shade * 42 - contour - depth * 3;
            ctx.fillStyle = `rgb(${153 + variation} ${157 + variation} ${118 + variation})`;
          }
          ctx.fillRect(px(x), pz(z), scale * .5 + .4, scale * .5 + .4);
        }
      }
      for (const [points, width] of World.roads) line(points, level === 2 ? "#e1c794" : "#ccc0a0", width * (level === 2 ? 8 : 5));
      line([[1.5, -2.7], [11.6, -2.7]], level === 2 ? "#785b45" : "#a5977c", 5);
      if (level === 2) {
        for (const house of World.houses) {
          ctx.save();
          ctx.translate(px(house.x), pz(house.z));
          ctx.rotate(-house.turn);
          const w = house.w * scale;
          const d = house.d * scale;
          ctx.fillStyle = "#4743337c";
          ctx.fillRect(-w / 2 + 5, -d / 2 + 5, w, d);
          ctx.fillStyle = "#947356";
          ctx.fillRect(-w / 2, -d / 2, w, d);
          ctx.fillStyle = "#70574a";
          ctx.fillRect(0, -d / 2, w / 2, d);
          ctx.fillStyle = "#ba9877";
          ctx.fillRect(-1, -d / 2, 2, d);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    ctx.fillStyle = "#e5d6b7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#8b684316";
    for (let i = 0; i < 2600; i++) {
      ctx.fillRect((i * 1817 % 7919) / 7919 * canvas.width, (i * 4369 % 7933) / 7933 * canvas.height,
        1 + (i % 7 === 0 ? 2 : 0), 1);
    }
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // The notebook starts with broad pencil sketches. Surveyed patches cover those marks.
    const riverSketch = [];
    for (let z = min - 2; z <= max + 2; z += 2) {
      riverSketch.push([World.river(z) + Math.sin(z * 1.6) * .2, z]);
    }
    line(riverSketch, "#77908b47", 23);
    line(riverSketch.map(([x, z]) => [x - 1.6, z]), "#677f776e", 1.6);
    line(riverSketch.map(([x, z]) => [x + 1.6, z]), "#677f776e", 1.6);
    line([[-9, 31], [-7.3, 10], [-9.1, 2], [-5, -3], [3, -3]], "#8d7556", 1.5, [3, 5]);
    line([[12, -3], [17.3, .2], [23.8, -4.5], [25, -9.1]], "#8d7556", 1.5, [3, 5]);
    for (const [x, z, s] of [[-17,-2,2.1],[-12,-7,1.35],[-6,-11,1.15]]) {
      line([[x-s,z], [x-s,z+s], [x+s,z+s], [x+s,z], [x-.05,z-s], [x-s-.13,z+.1]], ink, 1.5);
      line([[x-.35,z+s], [x-.25,z+.38], [x+.35,z+.43], [x+.4,z+s]], ink, 1.25);
    }
    for (const [x,z,r] of [[22,-10,5.1],[-23,-21,6.6],[24,18,4.2]]) {
      line([[x-r,z+r/3],[x-r*.43,z-r*.13],[x-.2,z-r*.7],[x+r*.23,z-r*.41],[x+r,z+r*.3]], "#806e50", 1.7);
      for (let i = 0; i < 8; i++) {
        const u = x - r * .66 + i * r * .175;
        const v = z - Math.sin(i / 7 * Math.PI) * r * .32;
        line([[u,v],[u-.44,v+.83]], "#9c8762", 1.0);
      }
    }
    line([[2.8,-3.3],[10.5,-3.15]], ink, 1.5);
    line([[2.9,-2.16],[10.45,-2.05]], ink, 1.5);
    for (let i = 0; i < 8; i++) line([[3.2+i,-3.25],[3+i,-2.12]], ink, .8);

    terrain(1);
    terrain(2);
    ctx.font = "italic 17px Georgia";
    ctx.textAlign = "center";
    for (const label of labels) {
      if (seen(label.x, label.z) < 2) continue;
      ctx.strokeStyle = "#e9dcbaa6";
      ctx.lineWidth = 3;
      ctx.strokeText(label.text, px(label.sx), pz(label.sz));
      ctx.fillStyle = "#4d4235";
      ctx.fillText(label.text, px(label.sx), pz(label.sz));
    }
    ctx.strokeStyle = "#66553d94";
    ctx.lineWidth = 1;
    ctx.strokeRect(17.5, 15.5, canvas.width - 35, canvas.height - 31);
    ctx.font = "13px Georgia";
    ctx.fillStyle = ink;
    ctx.fillText("С", 40, 35);
    line([[(40 - cx) / scale, (42 - cz) / scale], [(40 - cx) / scale, (66 - cz) / scale]], ink, 1.2);
    ctx.fillStyle = "#843e33";
    ctx.strokeStyle = "#f3e4c4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px(state.x), pz(state.z), 4.7, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }

  return { survey, draw };
})();
