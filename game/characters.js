"use strict";

const Figures = (() => {
  const profiles = {
    player: { skin: "#cda37d", hair: "#332b30", cloth: "#4b6873", light: "#739299", accent: "#c8ac72", kind: "cap" },
    elsie: { skin: "#cf9c74", hair: "#6b4035", cloth: "#715057", light: "#9b7277", accent: "#c29d62", kind: "apron" },
    jonah: { skin: "#93654d", hair: "#929395", cloth: "#384e5d", light: "#596e7c", accent: "#adb1a1", kind: "oilskin" },
    mabel: { skin: "#d8aa8a", hair: "#2b2931", cloth: "#454658", light: "#6f707c", accent: "#80a78e", kind: "skirt" },
    len: { skin: "#ba875d", hair: "#392e2d", cloth: "#864e4c", light: "#aa6e62", accent: "#cfb48a", kind: "vest" },
    vera: { skin: "#c3a28a", hair: "#c4bac2", cloth: "#624957", light: "#896676", accent: "#838090", kind: "shawl" },
  };
  const sprites = new Map();
  const width = 42,
    height = 60;
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 32;
  const shadowInk = shadowCanvas.getContext("2d");
  const shade = shadowInk.createRadialGradient(16, 16, 3, 16, 16, 15);
  shade.addColorStop(0, "#15171bc0");
  shade.addColorStop(0.64, "#15171b80");
  shade.addColorStop(1, "#15171b00");
  shadowInk.fillStyle = shade;
  shadowInk.fillRect(0, 0, 32, 32);
  const shadowMap = new THREE.CanvasTexture(shadowCanvas);
  const shadowShape = new THREE.PlaneGeometry(1.46, 1.06);
  shadowShape.rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false });

  function atlas(id) {
    if (sprites.has(id)) return sprites.get(id);
    const profile = profiles[id];
    const canvas = document.createElement("canvas");
    canvas.width = width * 5;
    canvas.height = height * 8;
    const ctx = canvas.getContext("2d");
    const ink = "#292831",
      deep = "#353440",
      stone = "#a09588",
      pale = "#ebd0ad";
    const { skin, hair, cloth, light, accent, kind } = profile;
    for (let heading = 0; heading < 8; heading++) {
      const phi = (heading * Math.PI) / 4;
      const side = Math.round(Math.sin(phi) * 4);
      const back = heading >= 3 && heading <= 5;
      const profileView = Math.abs(side) === 4;
      for (let frame = 0; frame < 5; frame++) {
        ctx.save();
        ctx.translate(frame * width, heading * height);
        const box = (color, x, y, w, h) => {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, w, h);
        };
        function polygon(color, points) {
          ctx.fillStyle = color;
          ctx.beginPath();
          points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.fill();
        }
        const sway = [0, -2, 0, 2, 0][frame];
        const rise = frame === 2 ? -2 : 0;
        const thick = kind === "oilskin" ? 2 : kind === "vest" ? -1 : 0;
        const shoulder = 12 - thick + (profileView ? 3 : 0);
        const coat = kind === "oilskin" || kind === "skirt" || kind === "shawl";
        const end = coat ? 47 : kind === "apron" ? 45 : 40;
        const body = side > 0 ? 1 : side < 0 ? -1 : 0;
        for (const leg of [-1, 1]) {
          const x = 20 + leg * (profileView ? 2 : 4) + sway * leg;
          const lift = frame && leg * sway > 0 ? 3 : 0;
          polygon(ink, [
            [x - 4, 38],
            [x + 4, 38],
            [x + 3, 53 - lift],
            [x + 5 + body, 54 - lift],
            [x + 5 + body, 58 - lift],
            [x - 4, 58 - lift],
          ]);
          box(leg > 0 ? deep : "#4c4a4e", x - 2, 42, 4, 12 - lift);
          box("#524743", x - 3, 54 - lift, 6, 2);
          box("#847365", x - 2 + body, 54 - lift, 3, 1);
        }
        ctx.translate(0, rise);
        polygon(ink, [
          [shoulder, 21],
          [16, 18],
          [25, 18],
          [40 - shoulder, 22],
          [37 - shoulder, 35],
          [34 - shoulder, end],
          [shoulder + 3, end + 1],
          [shoulder - 1, 33],
        ]);
        polygon(cloth, [
          [shoulder + 2, 22],
          [18, 20],
          [25, 20],
          [37 - shoulder, 23],
          [34 - shoulder, end - 2],
          [shoulder + 4, end - 1],
          [shoulder + 2, 31],
        ]);
        polygon(light, [
          [shoulder + 2, 23],
          [16, 21],
          [21, 21],
          [19, 27],
          [17, end - 4],
          [shoulder + 4, end - 3],
        ]);
        if (kind === "apron" || kind === "skirt" || kind === "shawl") {
          if (kind === "shawl")
            polygon(accent, [
              [14, 20],
              [25, 19],
              [32, 26],
              [22, 31],
              [12, 26],
            ]);
          if (!back && kind === "apron")
            polygon(accent, [
              [19 + body * 2, 24],
              [26 + body * 2, 23],
              [24 + body, 35],
              [27 + body, 43],
              [17 + body, 43],
            ]);
          if (kind === "skirt") box("#515569", 16, 42, 10, 4);
        }
        for (const arm of [-1, 1]) {
          if (profileView && arm * side === -4) continue;
          const x = arm === -1 ? shoulder : 39 - shoulder;
          const wrist = 37 + arm * sway;
          polygon(ink, [
            [x - 3, 23],
            [x + 3, 22],
            [x + 4, wrist + 1],
            [x + 1, wrist + 3],
            [x - 3, wrist],
          ]);
          polygon(arm < 0 ? light : cloth, [
            [x - 2, 23],
            [x + 1, 23],
            [x + 2, wrist - 3],
            [x - 2, wrist - 2],
          ]);
          box(skin, x - 1, wrist - 2, 3, 3);
          if (frame === 4 && !back && arm === 1) {
            polygon(cloth, [
              [x - 1, 31],
              [x + 5, 29],
              [x + 5, 32],
              [x, 35],
            ]);
            box(skin, x + 3, 28, 4, 4);
          }
        }
        if (!back) {
          const x = 20 + body * 3;
          polygon(accent, [
            [x - 4, 20],
            [x + 3, 20],
            [x + 2, 23],
            [x - 1, 26],
          ]);
          box(pale, x - 2, 21, 2, 2);
          for (let i = 0; i < 3; i++) box(stone, x, 28 + i * 4, 1, 1);
        } else {
          box(light, 19, 23, 1, 13);
        }
        const x = 21 + side;
        polygon(ink, [
          [x - 6, 7],
          [x - 3, 4],
          [x + 4, 4],
          [x + 7, 8],
          [x + 7, 15],
          [x + 4, 19],
          [x - 4, 19],
          [x - 7, 14],
        ]);
        polygon(back ? hair : skin, [
          [x - 5, 8],
          [x + 4, 6],
          [x + 6, 10],
          [x + 5, 15],
          [x + 3, 18],
          [x - 4, 17],
          [x - 5, 13],
        ]);
        if (!back) {
          box(pale, x - 3, 10, 4, 2);
          box("#5d463e", x - 5, 13, 2, 3);
          if (!profileView) box(ink, x - 3, 12, 1, 1);
          box(ink, x + 2, 12, 1, 1);
          box("#965e4e", x + 1, 16, 3, 1);
          if (kind === "oilskin")
            polygon(hair, [
              [x - 5, 13],
              [x - 2, 15],
              [x + 5, 14],
              [x + 3, 18],
              [x - 3, 18],
            ]);
        }
        polygon(hair, [
          [x - 6, 9],
          [x - 5, 5],
          [x - 2, 3],
          [x + 4, 4],
          [x + 6, 7],
          [x + 4, 10],
          [x + 2, 8],
          [x - 3, 11],
        ]);
        if (kind === "cap" || kind === "oilskin" || kind === "shawl") {
          polygon(kind === "shawl" ? "#423d4d" : cloth, [
            [x - 7, 8],
            [x - 6, 5],
            [x - 2, 3],
            [x + 4, 4],
            [x + 8, 8],
            [x + 5, 10],
            [x - 7, 10],
          ]);
          box(light, x - 4, 5, 7, 1);
          if (!back) box(ink, x - 5 + body * 2, 9, 12, 1);
        } else if (kind === "skirt" || kind === "apron") {
          box(hair, x - 6 - body, 10, 2, 6);
          box(kind === "apron" ? "#a16848" : "#6b5562", x - 4, 6, 3, 1);
        }
        ctx.restore();
      }
    }
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = pixels.data[i] >= 128 ? 255 : 0;
    ctx.putImageData(pixels, 0, 0);
    sprites.set(id, canvas);
    return canvas;
  }

  function create(id) {
    const map = new THREE.CanvasTexture(atlas(id));
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.repeat.set(1 / 5, 1 / 8);
    const material = new THREE.SpriteMaterial({ map, alphaTest: 0.5, toneMapped: false });
    const sprite = new THREE.Sprite(material);
    const stature = { player: 1.92, elsie: 1.89, jonah: 2.08, mabel: 1.97, len: 1.95, vera: 1.8 }[id];
    sprite.center.set(0.5, 0.05);
    sprite.scale.set((stature * width) / height, stature, 1);
    const body = new THREE.Group();
    body.add(sprite);
    const shadow = new THREE.Mesh(shadowShape, shadowMaterial);
    shadow.position.y = 0.017;
    body.add(shadow);
    return { body, sprite, radius: 0.28, legs: [{ rotation: { x: 0 } }], gesture: false };
  }

  function pose(figure, swing) {
    figure.legs[0].rotation.x = swing;
  }

  function frame(figure, yaw) {
    const phi = figure.body.rotation.y - yaw;
    const heading = ((Math.round((phi * 4) / Math.PI) % 8) + 8) % 8;
    const stride = figure.legs[0].rotation.x;
    const frame = figure.gesture ? 4 : stride > 0.14 ? 1 : stride < -0.14 ? 3 : Math.abs(stride) > 0.035 ? 2 : 0;
    figure.sprite.material.map.offset.set(frame / 5, (7 - heading) / 8);
  }

  return { create, pose, frame };
})();
