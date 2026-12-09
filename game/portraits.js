"use strict";

const Portraits = (() => {
  const people = {
    ada: {
      backdrop: "#718074", light: "#acaa8b", coat: "#723f3a", seam: "#b77960",
      skin: "#dbaa80", shade: "#ac735b", highlight: "#edc495", hair: "#49382e", eyes: "#2c4a49",
      hat: "#574d3a", brim: "#7d6a4b", bow: "#884d45", features: "ada"
    },
    tom: {
      backdrop: "#567378", light: "#89a0a0", coat: "#344e53", seam: "#778b7b",
      skin: "#c98968", shade: "#925c4b", highlight: "#e5aa80", hair: "#4b4137", eyes: "#243b43",
      hat: "#403f36", brim: "#66634c", bow: "#7c735e", features: "tom"
    },
    nell: {
      backdrop: "#767b52", light: "#a7a678", coat: "#665444", seam: "#aa885e",
      skin: "#d19e77", shade: "#a67452", highlight: "#e8ba8d", hair: "#7b6952", eyes: "#40463a",
      hat: "#8e7349", brim: "#b8a067", bow: "#71613e", features: "nell"
    },
  };

  function draw(canvas, id) {
    const p = people[id];
    canvas.hidden = !p;
    if (!p) return;
    const ctx = canvas.getContext("2d");
    const rect = (color, x, y, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };
    const poly = (color, points) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fill();
    };
    rect(p.backdrop, 0, 0, 64, 64);
    rect(p.light, 0, 0, 64, 15);
    for (let i = 0; i < 28; i++) {
      const x = (i * 13 + 7) % 62;
      const y = (i * 17 + 20) % 59;
      rect(p.light, x, y, i % 4 + 1, 1);
    }
    poly("#342e2a", [[3,64],[6,53],[16,47],[25,44],[26,39],[39,39],[42,46],[55,52],[61,64]]);
    poly(p.coat, [[5,64],[8,54],[18,49],[25,46],[39,46],[54,53],[59,64]]);
    poly(p.seam, [[15,52],[23,47],[29,54],[27,64],[22,64]]);
    poly(p.seam, [[48,51],[42,47],[36,54],[41,64],[44,64]]);
    poly(p.shade, [[25,37],[39,37],[39,48],[33,53],[25,47]]);
    rect("#dbc497", 31, 57, 2, 2);
    rect("#dbc497", 32, 63, 2, 1);

    poly(p.hair, [[18,19],[23,13],[37,12],[44,18],[46,27],[45,39],[40,46],[21,44],[17,37]]);
    poly(p.skin, [[20,23],[26,18],[37,18],[42,24],[42,36],[38,43],[33,46],[27,44],[22,40],[19,34]]);
    poly(p.shade, [[20,24],[23,25],[24,32],[22,34],[26,41],[32,44],[37,42],[33,46],[27,44],[22,40],[19,35]]);
    poly(p.highlight, [[27,20],[36,20],[39,25],[31,24],[27,26],[25,25]]);
    rect(p.shade, 31, 28, 2, 7);
    rect(p.highlight, 32, 31, 2, 4);
    rect(p.shade, 31, 35, 4, 1);
    rect(p.hair, 24, 27, 5, 1);
    rect(p.hair, 35, 27, 5, 1);
    rect("#f4dfbb", 24, 29, 5, 2);
    rect("#f4dfbb", 35, 29, 5, 2);
    rect(p.eyes, 26, 29, 2, 2);
    rect(p.eyes, 37, 29, 2, 2);
    rect(p.shade, 27, 38, 9, 1);
    rect("#835145", 29, 39, 6, 1);
    rect(p.highlight, 30, 41, 5, 1);
    rect(p.shade, 22, 33, 3, 2);
    rect(p.shade, 38, 34, 3, 1);

    if (p.features === "tom") {
      poly(p.hair, [[25,37],[30,36],[33,37],[36,36],[40,38],[36,39],[33,38],[29,39]]);
      for (const [x, y] of [[22,36],[24,41],[27,43],[39,39],[38,41],[36,43]]) rect(p.hair, x, y, 1, 1);
    } else if (p.features === "nell") {
      rect(p.shade, 24, 32, 4, 1);
      rect(p.shade, 36, 32, 4, 1);
      rect(p.shade, 24, 37, 2, 1);
      rect(p.shade, 38, 37, 2, 1);
      rect(p.light, 19, 34, 2, 5);
      rect(p.light, 41, 33, 2, 6);
    } else {
      rect("#dec287", 20, 38, 2, 3);
      rect("#dec287", 42, 38, 2, 3);
      rect("#a56153", 29, 40, 6, 1);
    }

    poly(p.hat, [[17,20],[19,12],[23,9],[39,9],[43,12],[46,20],[41,23],[19,23]]);
    poly(p.brim, [[13,21],[18,17],[44,17],[51,20],[52,22],[46,24],[17,24],[13,23]]);
    rect(p.bow, 20, 17, 25, 2);
    rect(p.hat, 18, 22, 28, 2);
    if (p.features === "ada") rect(p.bow, 42, 15, 6, 4);
  }

  return { draw };
})();
