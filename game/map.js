"use strict";

const FieldMap = (() => {
  const size = 4;
  const { minX, maxX, minZ, maxZ } = World.bounds;
  const area = { left: minX - 9, right: maxX + 9, top: minZ - 9, bottom: maxZ + 9 };
  const sheetWidth = area.right - area.left;
  const sheetDepth = area.bottom - area.top;
  const centerX = (area.left + area.right) / 2;
  const centerZ = (area.top + area.bottom) / 2;
  const key = (x, z) => `${Math.floor(x / size)}:${Math.floor(z / size)}`;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 450);
  const target = new THREE.Vector3(centerX, 0, centerZ);
  const view = { x: centerX, z: centerZ, yaw: .06, zoom: 1 };
  let yaw = view.yaw;
  let zoom = view.zoom;
  let renderer;
  let model;
  let player;
  let frame = 0;
  let show = false;
  let drag;
  let lastTime;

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

  function detailAt(state, x, z) {
    const gx = x / size - .5;
    const gz = z / size - .5;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const mix = THREE.MathUtils.lerp;
    const detail = (a, b) => [0, .24, 1][state.survey[a + ":" + b] || 0] || 0;
    return mix(mix(detail(ix, iz), detail(ix + 1, iz), gx - ix),
      mix(detail(ix, iz + 1), detail(ix + 1, iz + 1), gx - ix), gz - iz);
  }

  function elevation(state, x, z) {
    return Math.max(-1.25, World.ground(x, z)) * detailAt(state, x, z) * 1.15;
  }

  function chartTexture(state) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    const dx = canvas.width / sheetWidth;
    const dz = canvas.height / sheetDepth;
    const px = x => (x - area.left) * dx;
    const py = z => (z - area.top) * dz;
    ctx.fillStyle = "#dac9a8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#937b56";
    ctx.lineWidth = 3;
    ctx.strokeRect(17, 17, canvas.width - 34, canvas.height - 34);
    ctx.lineWidth = 1;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

    function line(points, color, width, dash = []) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      points.forEach(([x, z], i) => {
        if (i) ctx.lineTo(px(x), py(z));
        else ctx.moveTo(px(x), py(z));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const seen = (x, z) => state.survey[key(x, z)] || 0;
    for (const [section] of World.roads) line(section, "#92805f66", 2.1, [6, 8]);
    line(World.railway, "#695b4d80", 2, [7, 5]);
    const riverSketch = [];
    for (let z = area.top + 2; z < area.bottom - 1; z += 1.7) {
      riverSketch.push([World.river(z) + Math.sin(z * 1.77) * .19, z]);
    }
    line(riverSketch, "#687e7450", dz * 5.45);
    line(riverSketch.map(([x, z]) => [x - 2.7, z]), "#67786e8c", 2.3);
    line(riverSketch.map(([x, z]) => [x + 2.7, z]), "#67786e80", 1.6);

    for (const house of World.houses) {
      const { x, z } = house;
      line([[x-2,z],[x-2,z+2],[x+2,z+2],[x+2,z],[x-.2,z-2.2],[x-2.2,z+.15]], "#675642", 2);
      line([[x-.55,z+2],[x-.51,z+.45],[x+.48,z+.48],[x+.55,z+2]], "#79664e", 1.1);
    }
    for (const [x, z, radius] of [[-45,-61,13],[25,-10,5.1],[-28,-24,7],[49,-49,12],[53,25,11],[-50,35,11]]) {
      line([[x-radius,z+2],[x-radius*.42,z-radius*.15],[x,z-radius*.66],[x+radius*.42,z-radius*.3],[x+radius,z+2]], "#79664c", 2.0);
      for (let i = 0; i < 13; i++) {
        const n = i / 12;
        const u = x + (n - .5) * radius * 1.5;
        const v = z - Math.sin(n * Math.PI) * radius * .38;
        line([[u,v],[u-.75,v+radius*.15]], "#a18b64", 1.2);
      }
    }
    for (const span of World.bridges) {
      line([[span.x1,span.z-.85],[span.x2,span.z-.85]], "#635743", 2);
      line([[span.x1,span.z+.85],[span.x2,span.z+.85]], "#635743", 2);
      for (let x = span.x1; x <= span.x2; x += 1) line([[x,span.z-.85],[x-.12,span.z+.85]], "#635743", 1.2);
    }

    ctx.save();
    ctx.beginPath();
    for (let z = minZ - 4; z <= maxZ; z += size) {
      for (let x = minX - 2; x <= maxX; x += size) {
        const level = seen(x, z);
        if (!level) continue;
        ctx.roundRect(px(x), py(z), dx * size + .3, dz * size + .3, level === 1 ? 8 : 3);
      }
    }
    ctx.clip();
    for (let z = minZ - 4; z < maxZ + 4; z += .66) {
      for (let x = minX - 4; x < maxX + 4; x += .66) {
        const level = seen(x, z);
        if (!level) continue;
        const h = World.ground(x, z);
        const incline = (h - World.ground(x - .54, z - .62)) * 27;
        const contour = h > .4 && (h * 1.6) % 1 < .155 ? 12 : 0;
        const n = Math.min(20, Math.max(-22, incline)) - contour - Math.max(0, h) * 1.4;
        if (h < -.46) ctx.fillStyle = level === 2 ? "#496d69" : "#899383";
        else if (level === 1) ctx.fillStyle = `rgb(${181+n*.47} ${170+n*.46} ${137+n*.52})`;
        else ctx.fillStyle = `rgb(${157+n} ${157+n} ${113+n*.7})`;
        ctx.fillRect(px(x), py(z), dx * .66 + .7, dz * .66 + .7);
      }
    }
    for (const [points, width] of World.roads) {
      const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
      line(curve.getPoints(175).map(point => [point.x, point.z]), "#bda681", dx * width * 1.25);
    }
    line(World.railway, "#73654e", 4.1);
    line(World.railway, "#bea585", 2.6, [2, 4]);
    ctx.restore();

    ctx.fillStyle = "#7056321c";
    for (let i = 0; i < 6800; i++) {
      const x = (i * 1817 % 7919) / 7919 * canvas.width;
      const z = (i * 4369 % 7933) / 7933 * canvas.height;
      ctx.fillRect(x, z, 1 + i % 4, 1);
    }
    ctx.strokeStyle = "#796346";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(81, 115);
    ctx.lineTo(81, 57);
    ctx.lineTo(74, 69);
    ctx.moveTo(81, 57);
    ctx.lineTo(88, 69);
    ctx.stroke();
    ctx.fillStyle = "#654f38";
    ctx.font = "22px Georgia";
    ctx.fillText(Locale.t("С"), 74, 48);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  function paperLabel(text) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 72;
    const ctx = canvas.getContext("2d");
    ctx.font = "37px Georgia";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#e8d6af99";
    ctx.strokeText(text, 256, 37, 500);
    ctx.fillStyle = "#372f25";
    ctx.fillText(text, 256, 37, 500);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    label.scale.set(24, 24 * 72 / 512, 1);
    return label;
  }

  function assemble(state) {
    if (model) model.traverse(object => {
      object.geometry?.dispose();
      if (object.material) {
        object.material.map?.dispose();
        object.material.dispose();
      }
    });
    model = new THREE.Scene();
    model.background = new THREE.Color("#4a4234");
    model.add(new THREE.HemisphereLight("#fde5b9", "#6a654c", 1.49));
    const sun = new THREE.DirectionalLight("#f4d8ae", 1.40);
    sun.position.set(-38, 68, 32);
    model.add(sun);
    const top = new THREE.PlaneGeometry(sheetWidth, sheetDepth, 180, 172);
    top.rotateX(-Math.PI / 2);
    top.translate(centerX, 0, centerZ);
    const vertices = top.attributes.position;
    for (let i = 0; i < vertices.count; i++) vertices.setY(i, elevation(state, vertices.getX(i), vertices.getZ(i)));
    top.computeVertexNormals();
    model.add(new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: chartTexture(state), roughness: .88 })));
    const backing = new THREE.Mesh(new THREE.BoxGeometry(sheetWidth, 1.1, sheetDepth),
      new THREE.MeshStandardMaterial({ color: "#ac956c", roughness: .94 }));
    backing.position.set(centerX, -2.05, centerZ);
    model.add(backing);

    const current = [];
    for (let z = minZ; z < maxZ; z += .9) {
      const x = World.river(z);
      const near = detailAt(state, x, z);
      if (near < .20) continue;
      const next = World.river(z + .9);
      const y = -.44 * near * 1.15;
      const sides = 2.95;
      current.push(x-sides,y,z, next-sides,y,z+.9, x+sides,y,z,
        x+sides,y,z, next-sides,y,z+.9, next+sides,y,z+.9);
    }
    if (current.length) {
      const river = new THREE.BufferGeometry();
      river.setAttribute("position", new THREE.Float32BufferAttribute(current, 3));
      river.computeVertexNormals();
      model.add(new THREE.Mesh(river, new THREE.MeshStandardMaterial({ color: "#597a78", roughness: .45, side: THREE.DoubleSide })));
    }

    for (const house of World.houses) {
      const visited = state.survey[key(house.x, house.z)] === 2 || state.entries["house-" + house.location];
      if (!visited) continue;
      const group = new THREE.Group();
      group.position.set(house.x, elevation(state, house.x, house.z), house.z);
      group.rotation.y = house.turn;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(house.w, 1.62, house.d),
        new THREE.MeshStandardMaterial({ color: "#ad9877" }));
      walls.position.y = .79;
      group.add(walls);
      const roof = new THREE.CylinderGeometry(1, 1, 1, 3);
      roof.rotateX(-Math.PI / 2);
      const ridge = new THREE.Mesh(roof, new THREE.MeshStandardMaterial({ color: "#795646", flatShading: true }));
      ridge.scale.set(house.w / 1.6, 1.10, house.d * 1.055);
      ridge.position.y = 2.08;
      group.add(ridge);
      model.add(group);
    }
    for (const landmark of World.landmarks) {
      if (state.survey[key(landmark.x, landmark.z)] !== 2 && !state.entries.mill) continue;
      const y = elevation(state, landmark.x, landmark.z);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(.72, 1.22, 3.8, 8),
        new THREE.MeshStandardMaterial({ color: "#b19b7b" }));
      tower.position.set(landmark.x, y + 1.9, landmark.z);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.02, 1.03, 8),
        new THREE.MeshStandardMaterial({ color: "#66584a" }));
      roof.position.set(landmark.x, y + 4.12, landmark.z);
      const sails = new THREE.Group();
      sails.position.set(landmark.x, y + 3.03, landmark.z + 1.01);
      sails.rotation.z = .6;
      for (const turn of [0, Math.PI / 2]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(.24, 4.30, .12),
          new THREE.MeshStandardMaterial({ color: "#91826a" }));
        arm.rotation.z = turn;
        sails.add(arm);
      }
      model.add(tower, roof, sails);
    }
    for (const span of World.bridges) {
      if (detailAt(state, (span.x1 + span.x2) / 2, span.z) < .55) continue;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(span.x2 - span.x1, .38, span.width * 2),
        new THREE.MeshStandardMaterial({ color: span.id === "bridge" ? "#8c674a" : "#8a856d" }));
      bridge.position.set((span.x1 + span.x2) / 2, .38, span.z);
      model.add(bridge);
    }
    for (const place of World.stops) {
      if (state.survey[key(place.x, place.z)] !== 2 && !state.entries[place.id]) continue;
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.66),
        new THREE.MeshStandardMaterial({ color: "#866746" }));
      marker.position.set(place.x, elevation(state, place.x, place.z) + .88, place.z);
      const label = paperLabel(Locale.t(place.name));
      label.scale.multiplyScalar(.72);
      label.position.set(place.x, elevation(state, place.x, place.z) + 2.15, place.z - 1.1);
      model.add(marker, label);
    }
    for (const place of World.districts) {
      if (!Object.keys(state.survey).some(cell => {
        if (state.survey[cell] !== 2) return false;
        const [x, z] = cell.split(":").map(Number);
        return Math.hypot((x + .5) * size - place.x, (z + .5) * size - place.z) < place.radius;
      })) continue;
      const label = paperLabel(Locale.t(place.name));
      label.position.set(place.x, elevation(state, place.x, place.z) + 5.4, place.z - 4);
      model.add(label);
    }
    const pin = new THREE.Mesh(new THREE.SphereGeometry(.92, 14, 10),
      new THREE.MeshStandardMaterial({ color: "#9b483b", roughness: .56, emissive: "#442019", emissiveIntensity: .2 }));
    pin.position.set(state.x, elevation(state, state.x, state.z) + 1.6, state.z);
    const rim = new THREE.Mesh(new THREE.RingGeometry(1.30, 1.64, 24),
      new THREE.MeshBasicMaterial({ color: "#eee0bf", side: THREE.DoubleSide }));
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(state.x, elevation(state, state.x, state.z) + .11, state.z);
    model.add(pin, rim);
  }

  function draw(time) {
    if (!show) return;
    frame = 0;
    const dt = Math.min((time - (lastTime || time - 16)) / 1000, .05);
    lastTime = time;
    const ease = 1 - Math.exp(-10 * dt);
    const changed = Math.abs(view.zoom - zoom) + Math.abs(view.yaw - yaw) + Math.hypot(view.x - target.x, view.z - target.z);
    zoom += (view.zoom - zoom) * ease;
    yaw += (view.yaw - yaw) * ease;
    target.x += (view.x - target.x) * ease;
    target.z += (view.z - target.z) * ease;
    const canvas = renderer.domElement;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const half = THREE.MathUtils.lerp(9, 85, zoom);
    const aspect = width / height;
    camera.top = half;
    camera.bottom = -half;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.updateProjectionMatrix();
    const pitch = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(25, 74, zoom));
    const distance = THREE.MathUtils.lerp(33, 171, zoom);
    const floor = Math.cos(pitch) * distance;
    camera.position.set(target.x + Math.sin(yaw) * floor, Math.sin(pitch) * distance, target.z + Math.cos(yaw) * floor);
    camera.lookAt(target);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    renderer.render(model, camera);
    canvas.dataset.zoom = zoom.toFixed(3);
    canvas.dataset.pitch = THREE.MathUtils.radToDeg(pitch).toFixed(1);
    if (changed > .009) request();
  }

  function request() {
    if (show && !frame) frame = requestAnimationFrame(draw);
  }

  function pan(dx, dz) {
    view.x = THREE.MathUtils.clamp(view.x + Math.cos(yaw) * dx + Math.sin(yaw) * dz, area.left, area.right);
    view.z = THREE.MathUtils.clamp(view.z - Math.sin(yaw) * dx + Math.cos(yaw) * dz, area.top, area.bottom);
    request();
  }

  function orbit(change) {
    view.zoom = THREE.MathUtils.clamp(view.zoom + change, 0, 1);
    request();
  }

  function command(action) {
    if (!show) return;
    if (action === "in") orbit(-.20);
    if (action === "out") orbit(.20);
    if (action === "left") view.yaw -= Math.PI / 6;
    if (action === "right") view.yaw += Math.PI / 6;
    if (action === "player") {
      view.x = player.x;
      view.z = player.z;
      view.zoom = Math.min(view.zoom, .5);
    }
    request();
  }

  function handleKey(code) {
    const actions = { KeyQ: "left", KeyR: "right", Equal: "in", Minus: "out", NumpadAdd: "in", NumpadSubtract: "out" };
    const movement = { ArrowLeft: [-5,0], ArrowRight: [5,0], ArrowUp: [0,-5], ArrowDown: [0,5] };
    if (actions[code]) command(actions[code]);
    else if (movement[code]) pan(...movement[code]);
    else return false;
    return true;
  }

  function open(canvas, state) {
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      canvas.addEventListener("wheel", event => {
        event.preventDefault();
        const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 110 : 1;
        orbit(THREE.MathUtils.clamp(event.deltaY * scale * .00165, -.28, .28));
      }, { passive: false });
      canvas.addEventListener("pointerdown", event => {
        if (event.button !== 0 || drag) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      });
      canvas.addEventListener("pointermove", event => {
        if (drag?.id !== event.pointerId) return;
        const unit = camera.top * 2 / canvas.clientHeight;
        const sine = Math.sin(THREE.MathUtils.degToRad(THREE.MathUtils.lerp(25, 74, zoom)));
        pan((drag.x - event.clientX) * unit, (drag.y - event.clientY) * unit / sine);
        drag.x = event.clientX;
        drag.y = event.clientY;
      });
      canvas.addEventListener("lostpointercapture", () => { drag = undefined; });
      new ResizeObserver(request).observe(canvas);
    }
    player = { x: state.x, z: state.z };
    assemble(state);
    show = true;
    lastTime = 0;
    request();
  }

  function close() {
    show = false;
    drag = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
  }

  return { survey, open, close, command, handleKey };
})();
