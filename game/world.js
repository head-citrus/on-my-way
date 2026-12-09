"use strict";

const World = (() => {
  const { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } = THREE;
  const materials = new Map();
  const boxShape = new BoxGeometry(1, 1, 1);
  const scene = new THREE.Scene();
  const exteriorSky = new Color("#a7ad9f");
  const interiorSky = new Color("#232621");
  scene.background = exteriorSky;
  scene.fog = new THREE.FogExp2(exteriorSky, .0165);
  const outdoors = new Group();
  outdoors.name = "exterior";
  scene.add(outdoors);
  const houses = [];
  const targets = [];
  const obstacles = [];
  const decorations = new Map();
  const residents = [];
  const chunks = new Map();
  const chunkSize = 20;

  let chunkRange = "";
  const flow = { value: 0 };
  const waterMaterial = new MeshStandardMaterial({
    vertexColors: true, roughness: .62, metalness: .10, side: THREE.DoubleSide
  });
  waterMaterial.onBeforeCompile = shader => {
    shader.uniforms.flow = flow;
    shader.vertexShader = "varying vec2 riverPosition;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nriverPosition = position.xz;");
    shader.fragmentShader = "varying vec2 riverPosition;\nuniform float flow;\n"
      + shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 p = riverPosition - vec2(0.0, flow * 0.43);
        float ripples = sin(p.x * 17.0 + p.y * 1.8) * sin(p.y * 4.2 + sin(p.x * 4.1));
        diffuseColor.rgb += smoothstep(0.65, 0.94, ripples) * 0.06;
      `);
  };
  const cargo = new Group();
  const cargoCover = new Group();
  const seedSacks = new Group();
  const watch = new Group();
  const letter = new Group();

  let seed = 120912;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function material(color, surface) {
    const key = surface ? color + surface : color;
    if (!materials.has(key)) {
      const map = surface ? Surfaces.texture(surface) : null;
      materials.set(key, new MeshStandardMaterial({ color, roughness: .88, map }));
    }
    return materials.get(key);
  }

  const foliageFocus = { value: new Vector3() };

  function canopyMaterial(color) {
    const key = color + "canopy";
    if (materials.has(key)) return materials.get(key);
    const canopy = material(color).clone();
    canopy.onBeforeCompile = shader => {
      shader.uniforms.foliageFocus = foliageFocus;
      shader.vertexShader = "varying vec3 leafInView;\n" + shader.vertexShader.replace(
        "#include <project_vertex>", "#include <project_vertex>\nleafInView = mvPosition.xyz;"
      );
      shader.fragmentShader = "varying vec3 leafInView;\nuniform vec3 foliageFocus;\n"
        + shader.fragmentShader.replace("#include <clipping_planes_fragment>", `
          #include <clipping_planes_fragment>
          vec3 heroInView = (viewMatrix * vec4(foliageFocus, 1.0)).xyz;
          vec2 offsetFromHero = (leafInView.xy - heroInView.xy) * vec2(1.0, 0.82);
          float ahead = smoothstep(0.08, 0.6, leafInView.z - heroInView.z);
          float clearing = (1.0 - smoothstep(0.55, 1.7, length(offsetFromHero))) * ahead;
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (dither < clearing * 0.88) discard;
        `);
    };
    materials.set(key, canopy);
    return canopy;
  }

  function setFoliageFocus(position) {
    foliageFocus.value.copy(position);
    foliageFocus.value.y += .84;
  }

  function boxSurface(width, height, depth, surface) {
    const geometry = boxShape.clone();
    const uv = geometry.attributes.uv;
    const scale = surface === "wood" ? 1 : 2.45;
    const faces = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
    faces.forEach(([u, v], face) => {
      for (let i = face * 4; i < face * 4 + 4; i++) {
        uv.setXY(i, uv.getX(i) * u / scale, uv.getY(i) * v / scale);
      }
    });
    return geometry;
  }

  function box(parent, x, y, z, width, height, depth, color, surface) {
    const shape = surface ? boxSurface(width, height, depth, surface) : boxShape;
    const mesh = new Mesh(shape, material(color, surface));
    mesh.scale.set(width, height, depth);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function scatter(geometry, color, x, y, z, width, height, depth, turn = 0, items = decorations) {
    if (!items.has(geometry)) items.set(geometry, new Map());
    const colors = items.get(geometry);
    if (!colors.has(color)) colors.set(color, []);
    colors.get(color).push([x, y, z, width, height, depth, turn]);
  }

  function flushDecorations(group, source) {
    const transform = new THREE.Object3D();
    for (const [geometry, colors] of source) {
      for (const [color, items] of colors) {
        const surface = geometry === crownShape ? canopyMaterial(color) : material(color);
        const batch = new THREE.InstancedMesh(geometry, surface, items.length);
        items.forEach(([x, y, z, w, h, d, turn], index) => {
          transform.position.set(x, y, z);
          transform.scale.set(w, h, d);
          transform.rotation.set(0, turn, 0);
          transform.updateMatrix();
          batch.setMatrixAt(index, transform.matrix);
        });
        batch.receiveShadow = true;
        batch.castShadow = geometry === crownShape || geometry === trunkShape;
        group.add(batch);
      }
    }
  }

  const river = z => 7.3 + Math.sin(z * .135) * 2.15 + Math.sin(z * .055) * 1.1;
  const bridgeZ = -2.7;
  const bridgeLeft = 1.5;
  const bridgeRight = 11.6;
  const bridgeDistance = x => Math.min(x - bridgeLeft, bridgeRight - x);
  const bridgeHeight = x => Math.min(1.05, Math.max(0, bridgeDistance(x) * .69));
  const bank = (x, z) => Math.abs(x - river(z));
  const hill = (x, z, cx, cz, spread, height) =>
    height * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / spread);

  function ground(x, z) {
    const edge = THREE.MathUtils.smoothstep(bank(x, z), 2.1, 4.5);
    const relief = hill(x, z, 22, -9, 62, 3.65) + hill(x, z, -24, -23, 105, 3)
      + hill(x, z, 22, 18, 188, 1.8) + hill(x, z, -25, 16, 110, 1.45);
    return (edge - 1) * 1.4 + (relief + .14 * Math.sin(x * .5) * Math.sin(z * .38)) * edge;
  }

  const bridgeside = (x, z) => bridgeDistance(x) >= 0 && Math.abs(z - bridgeZ) < 1.26;
  const dockZ = 6.5;
  const dockside = (x, z) => x >= 1.05 && x <= 6.35 && Math.abs(z - dockZ) < .57;

  function height(x, z) {
    if (bridgeside(x, z)) return Math.max(ground(x, z), .12 + bridgeHeight(x));
    if (dockside(x, z)) return Math.max(ground(x, z), .09);
    return ground(x, z);
  }

  function houseLocal(house, x, z) {
    const dx = x - house.x;
    const dz = z - house.z;
    return [house.cos * dx - house.sin * dz, house.sin * dx + house.cos * dz];
  }

  function housePoint(house, x, z) {
    return { x: house.x + house.cos * x + house.sin * z, z: house.z - house.sin * x + house.cos * z };
  }

  function insideHouse(x, z) {
    return houses.find(h => {
      const [px, pz] = houseLocal(h, x, z);
      return Math.abs(px) < h.w / 2 - .14 && Math.abs(pz) < h.d / 2 - .03;
    });
  }

  function walkable(x, z, radius = .22) {
    if (Math.abs(x) > 31 || Math.abs(z) > 32) return false;
    if (bank(x, z) < 3.85 && !bridgeside(x, z) && !dockside(x, z)) return false;
    for (const h of houses) {
      const [localX, pz] = houseLocal(h, x, z);
      const px = Math.abs(localX);
      const side = Math.abs(px - h.w / 2) < radius + .08 && Math.abs(pz) < h.d / 2 + radius;
      const rear = Math.abs(pz + h.d / 2) < radius + .08 && px < h.w / 2 + radius;
      const front = Math.abs(pz - h.d / 2) < radius + .08 && px < h.w / 2 + radius && px > .83 - radius;
      if (side || rear || front) return false;
    }
    const clear = o => Math.hypot(x - o.x, z - o.z) > radius + o.radius;
    return obstacles.every(clear) && residents.every(resident => clear(resident.collision))
      && (chunks.get(chunkKey(x, z))?.obstacles.every(clear) ?? true);
  }

  function ribbon(points, width, offset, color) {
    const line = new THREE.CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
    const positions = [];
    const colors = [];
    const uv = [];
    const indices = [];
    const center = new Color(color);
    const segments = 130;
    for (let i = 0; i <= segments; i++) {
      const p = line.getPoint(i / segments);
      const t = line.getTangent(i / segments);
      for (const side of [-1, 0, 1]) {
        const amount = (width + Math.sin(i * .6) * .11) * side;
        const x = p.x + t.z * amount;
        const z = p.z - t.x * amount;
        positions.push(x, ground(x, z) + offset, z);
        uv.push(x / 2.5, z / 2.5);
        const shade = center.clone().multiplyScalar((side ? .91 : 1.02) + random() * .065);
        colors.push(shade.r, shade.g, shade.b);
      }
      if (!i) continue;
      for (let j = 0; j < 2; j++) {
        const a = i * 3 + j;
        indices.push(a - 3, a, a - 2, a, a + 1, a - 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, roadMaterial);
    mesh.receiveShadow = true;
    outdoors.add(mesh);
  }

  function chunkKey(x, z) {
    return Math.floor(x / chunkSize) + ":" + Math.floor(z / chunkSize);
  }

  function terrain(parent, x0, z0) {
    const geometry = new THREE.PlaneGeometry(chunkSize, chunkSize, 30, 30);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(x0 + chunkSize / 2, 0, z0 + chunkSize / 2);
    const p = geometry.attributes.position;
    const colors = [];
    const moss = new Color("#78815a");
    const meadow = new Color("#a8a679");
    const mud = new Color("#877963");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, ground(x, z));
      geometry.attributes.uv.setXY(i, x / 3.2, z / 3.2);
      const shade = moss.clone().lerp(meadow, .45 + .22 * Math.sin(x * .28 + z * .085)
        + .14 * Math.cos(z * .49) + .09 * Math.sin(x * 16.3 + z * 23.8));
      if (bank(x, z) < 4.7) shade.lerp(mud, .8 * (1 - THREE.MathUtils.smoothstep(bank(x, z), 3.3, 4.7)));
      colors.push(shade.r, shade.g, shade.b);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const land = new Mesh(geometry, groundMaterial);
    land.receiveShadow = true;
    land.userData.chunkGeometry = true;
    parent.add(land);
  }

  const roads = [
    [[[-9, 33], [-7.6, 12], [-8, 6], [-8, 0], [-4.8, -2.4], [1.9, -2.7]], 1.33, .072, "#c8ad7b"],
    [[[-16, 4.55], [-14.1, 4.1], [-11.2, 4.85], [-8, 5.3]], .72, .075, "#c7a77b"],
    [[[-8, .2], [-10, -5], [-8, -8.3], [-5, -7.8], [-2, -11.4], [-4, -18], [-8, -29]], .98, .075, "#c5ae80"],
    [[[10.7, -2.7], [14, -2.5], [17.5, .4], [21, -.3], [25.1, -3.2], [25.3, -9], [22.8, -11.8]], .95, .075, "#c4a977"],
    [[[14.5, -2.3], [16.5, 3.6], [17.2, 10.4], [18, 19], [21, 28]], .72, .075, "#c7ae7d"],
  ];
  const groundMaterial = new MeshStandardMaterial({ vertexColors: true, map: Surfaces.texture("grass") });
  const roadMaterial = new MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, map: Surfaces.texture("road")
  });

  function paths() {
    for (const [points, width, height, color] of roads) ribbon(points, width, height, color);
  }

  function water(parent, x0, z0) {
    if (x0 > 15 || x0 + chunkSize < 0) return;
    const positions = [];
    const indices = [];
    const colors = [];
    const deep = new Color("#477376");
    const shallow = new Color("#829286");
    for (let i = 0; i <= 32; i++) {
      const z = z0 + i * chunkSize / 32;
      for (let j = 0; j <= 6; j++) {
        const x = THREE.MathUtils.clamp(river(z) + (j - 3) * 1.19, x0, x0 + chunkSize);
        positions.push(x, -.48, z);
        const color = deep.clone().lerp(shallow, Math.abs(j - 3) / 4);
        colors.push(color.r, color.g, color.b);
        const a = i * 7 + j;
        if (i && j) indices.push(a - 8, a - 1, a - 7, a - 7, a - 1, a);
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setIndex(indices);
    shape.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    shape.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    shape.computeVertexNormals();
    const stream = new Mesh(shape, waterMaterial);
    stream.receiveShadow = true;
    stream.userData.chunkGeometry = true;
    parent.add(stream);
  }

  function bridge() {
    for (let x = bridgeLeft; x <= bridgeRight; x += .24) {
      const y = height(x, bridgeZ);
      box(outdoors, x, y - .06, bridgeZ, .227, .13, 2.66, random() > .35 ? "#9a7958" : "#ae8a65", "wood");
    }
    for (const side of [-1, 1]) {
      const z = bridgeZ + side * 1.31;
      for (let i = 0; i <= 10; i++) {
        const x = bridgeLeft + i * (bridgeRight - bridgeLeft) / 10;
        box(outdoors, x, height(x, bridgeZ) + .29, z, .14, .74, .14, "#6d5139");
        if (i < 10) {
          const next = x + (bridgeRight - bridgeLeft) / 10;
          const dy = height(next, bridgeZ) - height(x, bridgeZ);
          for (const lift of [.22, .58]) {
            const rail = box(outdoors, (x + next) / 2, height(x, bridgeZ) + dy / 2 + lift, z,
              Math.hypot(next - x, dy), .10, .10, "#826244");
            rail.rotation.z = Math.atan2(dy, next - x);
          }
        }
        if (i === 3 || i === 7) box(outdoors, x, -.02, z - side * .17, .27, 2.2, .28, "#71553e");
      }
    }
  }

  function gable(group, w, y, z, rise, color) {
    const points = [new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)];
    const face = new Mesh(new THREE.ShapeGeometry(new THREE.Shape(points)), material(color, "brick"));
    face.material = face.material.clone();
    face.material.side = THREE.DoubleSide;
    const uv = face.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.45, uv.getY(i) / 2.45);
    face.position.set(0, y, z);
    face.castShadow = true;
    group.add(face);
  }

  function sign(group, label, y, z, w) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#304637";
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = "#cbb68a";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 496, 80);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "42px Georgia";
    ctx.fillStyle = "#f4e3b8";
    ctx.fillText(label, 256, 50, 460);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const board = new Mesh(new THREE.PlaneGeometry(w, w * .1875), new THREE.MeshBasicMaterial({ map: texture }));
    board.position.set(0, y, z);
    group.add(board);
  }

  function windowAt(parent, x, y, z, turn = 0) {
    const frame = new Group();
    frame.position.set(x, y, z);
    frame.rotation.y = turn;
    box(frame, 0, 0, 0, .87, .96, .13, "#e5ccb0");
    box(frame, 0, 0, .081, .68, .75, .052, "#597574");
    box(frame, 0, 0, .113, .045, .78, .025, "#d5bea0");
    box(frame, 0, 0, .113, .70, .045, .025, "#d5bea0");
    box(frame, 0, -.49, .08, .95, .10, .20, "#b29c7b");
    parent.add(frame);
  }

  function building(x, z, w, d, wallColor, roofColor, label, location, turn) {
    const y = ground(x, z);
    const group = new Group();
    const exterior = new Group();
    const shell = new Group();
    const h = 2.68;
    const rise = w * .32;
    group.position.set(x, y, z);
    group.rotation.y = turn;
    group.add(exterior, shell);
    scene.add(group);

    box(group, 0, .025, 0, w + .1, .30, d + .12, "#908476");
    for (let i = 0; i < d / .25; i++) {
      box(group, 0, .182, -d / 2 + .16 + i * .25, w - .16, .025, .24, i % 3 ? "#ad8d6a" : "#9c7d60", "wood");
    }

    const front = d / 2;
    for (const side of [-1, 1]) {
      box(exterior, side * (w / 2 + .82) / 2, h / 2 + .15, front, w / 2 - .82, h, .16, wallColor, "brick");
      box(exterior, side * w / 2, h / 2 + .15, 0, .17, h, d, wallColor, "brick");
      windowAt(exterior, side * w * .30, 1.57, front + .09);
      windowAt(exterior, side * (w / 2 + .09), 1.57, .15, side * Math.PI / 2);
      box(shell, side * w / 2, .31, 0, .16, .4, d, wallColor, "brick");
      box(shell, side * (w / 2 + .82) / 2, .31, front, w / 2 - .82, .4, .15, wallColor, "brick");

      const angle = -side * Math.atan2(rise, w / 2);
      const roofLength = Math.hypot(w / 2 + .35, rise + .22);
      const roof = box(exterior, side * (w / 4 + .12), h + .14 + rise / 2, 0, roofLength, .17, d + .62, roofColor, "slate");
      roof.rotation.z = angle;
      box(exterior, side * (w / 2 + .26), h + .01, 0, .13, .15, d + .66, "#484a42");
      box(exterior, side * (w / 2 -.06), 1.38, front + .17, .08, 2.68, .10, "#545550");
    }
    box(exterior, 0, h / 2 + .15, -front, w, h, .16, wallColor, "brick");
    box(shell, 0, .31, -front, w, .4, .16, wallColor, "brick");
    box(exterior, 0, h - .16, front, 1.65, .63, .18, wallColor, "brick");
    box(exterior, 0, 1.97, front + .11, 1.76, .12, .13, "#78644f");
    for (const side of [-1, 1]) box(exterior, side * .82, 1.08, front + .11, .13, 1.87, .12, "#78644f");
    gable(exterior, w, h + .15, front + .025, rise, wallColor);
    gable(exterior, w, h + .15, -front - .025, rise, wallColor);
    box(exterior, 0, h + .2 + rise, 0, .18, .16, d + .7, roofColor);
    box(exterior, -w * .27, h + rise * .57, -d * .28, .58, 1.92, .63, "#8d604e", "brick");
    box(exterior, -w * .27, h + rise * .57 + .97, -d * .28, .72, .18, .74, "#76564a");
    if (label) sign(exterior, label, h + .38, front + .048, Math.min(3.0, w / 2));
    box(shell, 0, .19, front, 1.58, .08, .28, "#85765e", "brick");
    for (const side of [-1, 1]) box(shell, side * .82, .91, front, .15, 1.48, .17, "#6b5947", "wood");
    const lamp = new THREE.PointLight("#efbd80", 11, 5);
    lamp.position.set(-w * .27, 1.65, -d * .33);
    shell.add(lamp);
    box(shell, -w * .27, .47, -d / 2 + .29, .72, .62, .40, "#71553e", "wood");
    box(shell, -w * .27, .82, -d / 2 + .29, .10, .09, .11, "#d0a268");
    const house = { x, z, y, w, d, exterior, shell, location, group, turn, cos: Math.cos(turn), sin: Math.sin(turn) };
    houses.push(house);
    return house;
  }

  function furniture(house, x, z, w, d, color) {
    const parent = house.group;
    box(parent, x, .91, z, w, .12, d, color);
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) box(parent, x + dx * (w / 2 - .11), .55, z + dz * (d / 2 - .09), .11, .65, .11, "#785a40");
    }
    obstacles.push({ ...housePoint(house, x, z), radius: Math.min(w, d) * .44 });
  }

  const crownShape = new THREE.IcosahedronGeometry(1, 1);
  const crownVertices = crownShape.attributes.position;
  for (let i = 0; i < crownVertices.count; i++) {
    const x = crownVertices.getX(i);
    const y = crownVertices.getY(i);
    const z = crownVertices.getZ(i);
    const deform = 1 + .11 * Math.sin(x * 13 + y * 17 - z * 9);
    crownVertices.setXYZ(i, x * deform, y * deform, z * deform);
  }
  crownShape.computeVertexNormals();
  const trunkShape = new THREE.CylinderGeometry(.56, 1, 1, 6);
  const stoneShape = new THREE.IcosahedronGeometry(1, 0);

  function tree(x, z, size, autumn = false, details = decorations, collisions = obstacles) {
    const y = ground(x, z);
    const palette = autumn ? ["#987048", "#aa8753", "#baa263"] : ["#53644a", "#697650", "#8b8b59"];
    scatter(trunkShape, "#7c6850", x, y + size * .61, z, size * .13, size * 1.22, size * .13, 0, details);
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.4;
      const dx = i ? Math.cos(angle) * size * (.25 + random() * .28) : 0;
      const dz = i ? Math.sin(angle) * size * (.28 + random() * .22) : 0;
      scatter(crownShape, palette[i % palette.length], x + dx, y + size * (i ? 1.21 + random() * .30 : 1.68), z + dz,
        size * (.57 + random() * .16), size * (.66 + random() * .3), size * .65, random() * 6, details);
    }
    collisions.push({ x, z, radius: size * .14 });
  }

  function hedges(x, z, length, axis) {
    for (let i = 0; i < length; i += .45) {
      const a = x + (axis === "x" ? i : 0);
      const b = z + (axis === "z" ? i : 0);
      scatter(crownShape, i % .9 > .3 ? "#778a52" : "#879453", a, ground(a, b) + .39, b, .5, .49, .45, i);
      obstacles.push({ x: a, z: b, radius: .28 });
    }
  }

  function fence(x, z, length, axis) {
    const row = new Group();
    row.position.set(x, ground(x, z), z);
    row.rotation.y = axis === "z" ? -Math.PI / 2 : 0;
    outdoors.add(row);
    for (let i = 0; i <= length; i += .93) {
      box(row, i, .40, 0, .12, .84, .13, "#96764f");
      const next = Math.min(i + .93, length);
      if (next - i > .2) {
        for (const h of [.28, .56]) box(row, (i + next) / 2, h, 0, next - i, .095, .065, "#ad8a5c");
      }
    }
    for (let i = 0; i <= length; i += .28) {
      obstacles.push({ x: x + (axis === "x" ? i : 0), z: z + (axis === "z" ? i : 0), radius: .09 });
    }
  }

  function dressVillage() {
    const inn = building(-15, .55, 6.7, 5.7, "#b8977f", "#785549", "ИВА И КЛЮЧ", "Трактир «Ива и ключ»", -.14);
    furniture(inn, 1.6, -1.62, 2.1, .78, "#80583a");
    furniture(inn, -1.73, .8, 1.03, .86, "#996940");
    box(inn.group, -1.73, .994, .79, .29, .045, .39, "#b47d47");
    box(inn.group, -1.73, 1.024, .79, .25, .02, .35, "#eed7a0");
    targets.push({ id: "innBook", label: "Почитать книгу", ...housePoint(inn, -1.73, .79), y: inn.y + 1.08, house: inn });
    const lx = -15.85;
    const lz = 4.2;
    letter.position.set(lx, ground(lx, lz), lz);
    box(letter, 0, .38, 0, .49, .75, .41, "#9d7347");
    box(letter, .02, .77, 0, .30, .028, .22, "#f1dcb6").rotation.y = .3;
    outdoors.add(letter);
    letter.visible = false;
    targets.push({ id: "cargoLetter", label: "Прочитать записку", x: lx, y: letter.position.y + .87, z: lz });
    const station = building(-5, -10.6, 5.75, 4.8, "#c1ad8a", "#606e65", "КОНТОРА", "Почтовая контора", .22);
    furniture(station, 1.58, -.90, 1.49, .88, "#765b3d");
    box(station.group, 1.48, 1.012, -.87, .46, .10, .33, "#7f5039");
    box(station.group, 1.48, 1.006, -.87, .43, .06, .34, "#e7d19c");
    targets.push({ id: "ledger", label: "Осмотреть книгу", ...housePoint(station, 1.48, -.87), y: station.y + 1.08, house: station });
    furniture(station, -1.76, -.92, .91, .75, "#826445");
    box(station.group, -1.76, .994, -.92, .31, .038, .45, "#9f7847");
    box(station.group, -1.76, 1.022, -.92, .28, .026, .40, "#e5d0ac");
    targets.push({ id: "postBook", label: "Почитать справочник", ...housePoint(station, -1.76, -.92), y: station.y + 1.08, house: station });

    const cottage = building(-15.9, -8.3, 4.65, 3.95, "#a68373", "#695c50", "", "Дом садовницы", -.31);
    furniture(cottage, -1.2, -.8, 1.0, .73, "#805d41");

    hedges(-19.1, 4.35, 3.2, "x");
    hedges(-14.35, 6.0, 3.5, "x");
    fence(-11.82, -11, 3.8, "z");
    fence(-20.45, -5.7, 4.3, "x");
    fence(-20.45, -5.7, 3.8, "z");
    const gardenX = -18.15;
    for (let i = 0; i < 4; i++) {
      const x = gardenX - 1.54 + i * .82;
      const z = -3.2;
      box(outdoors, x, ground(x, z) + .04, z, .51, .08, 2.4, "#8d7550");
      for (let j = -4; j <= 4; j++) {
        scatter(crownShape, "#859453", x, ground(x, z) + .14, z + j * .25, .16, .16, .16, j);
      }
    }
    targets.push({ id: "garden", label: "Осмотреть грядки", x: gardenX, y: ground(gardenX, -2.65) + .35, z: -2.65 });
    for (const [x, z] of [[-12.1, 3.35], [-18.4, 3.2], [-2, -8], [-1.6, -1], [12.4, -4.1], [21.75, -11.4]]) {
      const y = ground(x, z);
      box(outdoors, x, y + .81, z, .13, 1.65, .13, "#655a44");
      box(outdoors, x, y + 1.73, z, .27, .32, .27, "#d2ae6d");
      box(outdoors, x, y + 1.94, z, .37, .10, .37, "#5e5543");
    }
    for (let x = 1.05; x <= 6.35; x += .24) {
      box(outdoors, x, height(x, dockZ) - .055, dockZ, .23, .12, 1.20, "#a18359");
    }
    for (const x of [4.1, 5.1, 6.12]) {
      for (const z of [dockZ - .46, dockZ + .46]) box(outdoors, x, -.32, z, .14, .82, .14, "#755c45");
    }
    const boat = new Group();
    boat.position.set(6.6, -.36, 7.34);
    boat.rotation.y = .91;
    outdoors.add(boat);
    box(boat, 0, 0, 0, .85, .18, 1.85, "#745a41");
    for (const side of [-1, 1]) {
      box(boat, side * .40, .12, 0, .10, .25, 1.86, "#9d734d").rotation.z = -side * .19;
      box(boat, 0, .105, side * .60, .80, .11, .17, "#bd996a");
      box(boat, 0, .084, side * .95, .67, .23, .28, "#92704d").rotation.x = side * -.28;
    }

    outdoors.add(cargo, seedSacks);
    cargo.add(cargoCover);
    for (const [x, z, size] of [[-.36, .12, .62], [.34, .13, .57], [.16, -.43, .48]]) {
      box(cargo, x, size / 2, z, size, size, size, "#9d7347");
      for (const side of [-1, 1]) {
        box(cargo, x + side * size * .29, size * .50, z + size * .511, .064, size, .025, "#684d37");
      }
    }
    box(cargoCover, 0, .63, -.04, 1.46, .06, 1.17, "#6a7660");
    box(cargoCover, 0, .41, .54, 1.46, .47, .07, "#6a7660");
    box(cargoCover, -.69, .43, -.04, .08, .42, 1.16, "#75836c");
    for (const x of [0, .28, .56]) {
      const sack = new Mesh(crownShape, material("#bc9a6f"));
      sack.position.set(x, .12, .06 * x);
      sack.scale.set(.13, .16, .15);
      sack.castShadow = true;
      seedSacks.add(sack);
    }

    const cairnX = 22.8;
    const cairnZ = -11.9;
    for (let i = 0; i < 4; i++) {
      const size = .81 - i * .14;
      scatter(stoneShape, "#a09881", cairnX, ground(cairnX, cairnZ) + .15 + i * .23, cairnZ,
        size, .24 - i * .015, size * .80, i);
    }
    targets.push({ id: "hill", label: "Осмотреть каменный знак", x: cairnX, y: ground(cairnX, cairnZ) + .65, z: cairnZ });
    const watchX = 21.67;
    const watchZ = -13.1;
    watch.position.set(watchX, ground(watchX, watchZ) + .04, watchZ);
    const casing = new Mesh(new THREE.CylinderGeometry(.13, .13, .045, 12), material("#ad8141"));
    const face = new Mesh(new THREE.CylinderGeometry(.105, .105, .046, 12), material("#efdbab"));
    face.position.y = .008;
    watch.add(casing, face);
    box(watch, 0, .016, -.14, .061, .044, .079, "#9d7330");
    outdoors.add(watch);
    targets.push({ id: "watch", label: "Осмотреть часы", x: watchX, y: watch.position.y + .22, z: watchZ });

    const trees = [
      [-20, 1, 2.1, true], [-12.1, -3.5, 1.54, true], [-22, -6.5, 2.1], [-19.9, -10.1, 2.1],
      [-9.7, -13.1, 2.2, true], [-4.3, -14.5, 2.1], [-.5, -7, 1.38, true],
      [-11.8, 10.5, 1.75, true], [-3.6, 11.5, 1.55], [-17, 7.8, 2.05],
      [15.4, -5.4, 1.9, true], [17.2, -7.7, 2.05], [15.2, 3.8, 1.66, true], [17.4, 6.3, 2.0],
      [19.25, 1.2, 1.55, true], [28.2, -7.8, 2.6], [24.6, -15.6, 2.2, true]
    ];
    for (const [x, z, size, autumn] of trees) tree(x, z, size, autumn);
  }

  const grass = new THREE.ConeGeometry(1, 1, 3);
  const bloom = new THREE.IcosahedronGeometry(1, 0);

  function meadow(x0, z0, details, collisions) {
    for (let i = 0; i < 350; i++) {
      const x = x0 + random() * chunkSize;
      const z = z0 + random() * chunkSize;
      if (bank(x, z) < 3.4 || insideHouse(x, z)) continue;
      if ((Math.abs(x + 8) < 1.7 && z > 1) || (Math.abs(z + 2.7) < 1.55 && x > -7 && x < 16)) continue;
      const y = ground(x, z);
      if (i % 19 === 0) {
        const size = .05 + random() * .20;
        scatter(stoneShape, i % 2 ? "#9c987e" : "#b7aa8a", x, y, z, size, size * .65, size * .82, random() * 6, details);
      } else {
        const tall = bank(x, z) < 5.4;
        const size = .12 + random() * (tall ? .39 : .21);
        const color = tall ? "#999b61" : i % 2 ? "#9ba76b" : "#788b52";
        scatter(grass, color, x, y + size * .40, z, size * .24, size, size * .25, i, details);
        if (i % 10 === 0) {
          scatter(bloom, i % 3 ? "#ebddb1" : "#c7834d", x, y + size * .91, z, .065, .035, .066, 0, details);
        }
      }
      if (i % 21 === 0 && bank(x, z) > 5 && (Math.abs(x) > 28 || Math.abs(z) > 21)) {
        tree(x, z, 1.1 + random() * 1.8, random() > .72, details, collisions);
      }
    }
  }

  function streamAround(x, z, visibleRadius = 27) {
    visibleRadius = Math.max(27, visibleRadius);
    const left = Math.floor((x - visibleRadius) / chunkSize);
    const right = Math.floor((x + visibleRadius) / chunkSize);
    const top = Math.floor((z - visibleRadius) / chunkSize);
    const bottom = Math.floor((z + visibleRadius) / chunkSize);
    const range = [left, right, top, bottom].join(":");
    if (range === chunkRange) return false;
    chunkRange = range;
    const visible = new Set();
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const key = col + ":" + row;
        visible.add(key);
        if (chunks.has(key)) continue;
        seed = (Math.imul(col, 73856093) ^ Math.imul(row, 19349663) ^ 120912) >>> 0;
        const x0 = col * chunkSize;
        const z0 = row * chunkSize;
        const group = new Group();
        const details = new Map();
        const collisions = [];
        group.name = "chunk " + key;
        terrain(group, x0, z0);
        water(group, x0, z0);
        meadow(x0, z0, details, collisions);
        flushDecorations(group, details);
        chunks.set(key, { group, obstacles: collisions });
        outdoors.add(group);
      }
    }
    for (const [key, chunk] of chunks) {
      if (visible.has(key)) continue;
      chunk.group.removeFromParent();
      for (const object of chunk.group.children) {
        if (object.isInstancedMesh) object.dispose();
        if (object.userData.chunkGeometry) object.geometry.dispose();
      }
      chunks.delete(key);
    }
    return true;
  }

  function person(x, z, coat, hat, role, heading, route) {
    const body = new Group();
    body.position.set(x, ground(x, z), z);
    body.rotation.y = heading;
    (role ? outdoors : scene).add(body);
    box(body, 0, .94, 0, .50, .60, .32, coat);
    box(body, 0, .68, 0, .51, .25, .35, coat);
    box(body, 0, 1.36, .03, .32, .36, .32, "#d6a17d");
    box(body, 0, 1.52, .03, .36, .16, .35, hat);
    box(body, 0, 1.47, .08, .42, .05, .43, hat);
    box(body, 0, 1.20, .158, .17, .16, .055, "#be8d5f");
    box(body, 0, .42, -.055, .39, .07, .27, "#4e493e");
    const legs = [];
    for (const side of [-1, 1]) {
      const leg = new Group();
      leg.position.set(side * .128, .56, 0);
      box(leg, 0, -.24, 0, .16, .47, .20, "#504d43");
      box(leg, 0, -.47, .05, .19, .13, .29, "#514236");
      body.add(leg);
      legs.push(leg);
      box(body, side * .30, .92, .015, .14, .43, .18, coat).rotation.z = side * .14;
      box(body, side * .32, .70, .02, .108, .12, .13, "#d6a17d");
    }
    if (role) {
      const target = { ...role, x, y: ground(x, z) + 1.62, z, person: true };
      targets.push(target);
      residents.push({ body, legs, target, route, home: [x, z], collision: { x, z, radius: .3 } });
    }
    return { body, legs };
  }

  paths();
  bridge();
  dressVillage();
  const player = person(-8, 7.6, "#465e59", "#594c3e", null, Math.PI);
  person(-10.2, 4.95, "#977056", "#786750", { id: "ada", label: "Поговорить с Адой" }, .6, [-12.4, 4.65]);
  person(.1, 6.6, "#596d6b", "#6e6653", { id: "tom", label: "Поговорить с Томом" }, -.9, [2.4, 5.5]);
  person(-16.65, -2.98, "#786856", "#a27f55", { id: "nell", label: "Поговорить с Нелл" }, .29, [-16.75, -4.9]);
  flushDecorations(outdoors, decorations);
  decorations.clear();

  function interiors(active) {
    outdoors.visible = !active;
    scene.background = active ? interiorSky : exteriorSky;
    for (const house of houses) {
      house.group.visible = !active || house === active;
      house.exterior.visible = house !== active;
      house.shell.visible = house === active;
    }
  }

  function consequences(state) {
    const [x, z] = state.cargo === "toldAda" ? [-13.35, 3.9] : [1.73, 7.36];
    cargo.position.set(x, ground(x, z), z);
    cargoCover.visible = state.cargo === "toldTom";
    seedSacks.visible = Boolean(state.seeds);
    watch.visible = !state.watch;
    const [sx, sz] = state.seeds === "seedsHill" ? [-18.95, -2.05] : [-15.25, -5.9];
    seedSacks.position.set(sx, ground(sx, sz), sz);
  }

  function animate(clock, dt, state, paused) {
    flow.value = clock;
    let moved = false;
    residents.forEach(({ body, legs, target, route, home, collision }, i) => {
      if (paused) return;
      const settle = () => {
        if (legs[0].rotation.x === 0) return;
        const swing = legs[0].rotation.x * Math.exp(-13 * dt);
        legs[0].rotation.x = Math.abs(swing) < .003 ? 0 : swing;
        legs[1].rotation.x = -legs[0].rotation.x;
        moved = true;
      };
      if (Math.hypot(body.position.x - state.x, body.position.z - state.z) < 2.3) {
        settle();
        return;
      }
      const phase = (clock + i * 3) % 46;
      const fraction = Math.max(0, Math.min(1, (phase - 12) / 6, (37 - phase) / 6));
      const [rx, rz] = target.id === "tom" && state.cargo === "toldTom" ? [1.85, 6] : route;
      const goalX = THREE.MathUtils.lerp(home[0], rx, fraction);
      const goalZ = THREE.MathUtils.lerp(home[1], rz, fraction);
      const dx = goalX - body.position.x;
      const dz = goalZ - body.position.z;
      const distance = Math.hypot(dx, dz);
      const step = Math.min(distance, dt * .9);
      if (step < .001) {
        settle();
        return;
      }
      const x = body.position.x + dx / distance * step;
      const z = body.position.z + dz / distance * step;
      if (Math.hypot(x - state.x, z - state.z) < .68) return;
      const y = ground(x, z);
      body.position.set(x, y, z);
      body.rotation.y = Math.atan2(dx, dz);
      legs[0].rotation.x = Math.sin(clock * 10) * .38;
      legs[1].rotation.x = -legs[0].rotation.x;
      target.x = collision.x = x;
      target.z = collision.z = z;
      target.y = y + 1.62;
      moved = true;
    });
    return moved;
  }

  function captureResidents() {
    const poses = residents.map(({ body, legs }) => [body.position.clone(), body.rotation.y, legs[0].rotation.x]);
    return () => residents.forEach(({ body, legs, target, collision }, i) => {
      const [position, heading, stride] = poses[i];
      body.position.copy(position);
      body.rotation.y = heading;
      legs[0].rotation.x = stride;
      legs[1].rotation.x = -stride;
      target.x = collision.x = position.x;
      target.z = collision.z = position.z;
      target.y = position.y + 1.62;
    });
  }

  function showLetter(visible) {
    if (letter.visible === visible) return false;
    letter.visible = visible;
    return true;
  }

  return { scene, player, targets, height, walkable, insideHouse, interiors, bridgeside, consequences,
    streamAround, animate, showLetter, captureResidents, setFoliageFocus, ground, river, roads, houses, housePoint, dockside };
})();
