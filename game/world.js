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
  let grassDensity = 1;
  let sceneryLevel = 2;
  const layout = 2;
  const start = { x: -21.8, z: 17.45, yaw: .32 };
  const bounds = { minX: -73, maxX: 73, minZ: -88, maxZ: 58 };
  const districts = [
    { id: "elderbrook", name: "Элдербрук", x: -9, z: 0, radius: 26 },
    { id: "moor", name: "Бринтонские торфяники", x: -22, z: -55, radius: 23 },
    { id: "mill", name: "Кроуфордские поля", x: 43, z: 20, radius: 25 }
  ];
  const stops = [
    { id: "orchard", name: "Старый сад", x: -8.7, z: -20.6, radius: 5.4 },
    { id: "watchHut", name: "Сторожка у переправы", x: 14.5, z: -40.05, radius: 5.1 },
    { id: "fieldHalt", name: "Привал у полей", x: 28.9, z: 24.7, radius: 5.45 },
    { id: "southGate", name: "Южная застава", x: -22.4, z: 17.2, radius: 8.3 },
    { id: "chalk", name: "Меловая выработка", x: 29.5, z: -24.0, radius: 10.1 },
    { id: "railCut", name: "Сигнальный пост", x: 37.3, z: -28.15, radius: 6.4 },
    { id: "willowBank", name: "Ивовый берег", x: -2.0, z: 25.8, radius: 7 },
  ];
  const stopAt = (x, z) => stops.find(place => Math.hypot(x - place.x, z - place.z) < place.radius);
  const zones = [];
  const landmarks = [];
  const roadSamples = new Map();
  let activeInterior;
  let millSails;
  let millView;
  let repairedFence;
  let railLamp;
  const sightDirection = new Vector3();
  const foliageWind = { value: 0 };
  const sightline = new THREE.Ray();
  const sightEnd = new Vector3();
  const sightHit = new Vector3();
  const millSight = new THREE.Box3();
  const riverDistance = (x, z) => {
    let squared = Infinity;
    for (let dz = -6; dz <= 6; dz += 1.5) {
      squared = Math.min(squared, (x - river(z + dz)) ** 2 + dz ** 2);
    }
    return Math.sqrt(squared);
  };
  const flow = { value: 0 };
  const waterDetail = { value: 1 };
  const waterMaterial = new MeshStandardMaterial({
    vertexColors: true, roughness: .36, metalness: .03, side: THREE.DoubleSide
  });
  waterMaterial.onBeforeCompile = shader => {
    shader.uniforms.flow = flow;
    shader.uniforms.waterDetail = waterDetail;
    shader.vertexShader = "attribute float channelOffset; varying vec2 riverPosition; varying float acrossStream;\n"
      + shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nriverPosition = position.xz; acrossStream = channelOffset;");
    shader.fragmentShader = `
      varying vec2 riverPosition;
      varying float acrossStream;
      uniform float flow;
      uniform float waterDetail;
      float currentHash(vec2 q) { return fract(sin(dot(q, vec2(321.7, 67.1))) * 17263.31); }
      float currentNoise(vec2 q) {
        vec2 i = floor(q), f = fract(q);
        f = f*f*(3.0-2.0*f);
        return mix(mix(currentHash(i),currentHash(i+vec2(1,0)),f.x),
          mix(currentHash(i+vec2(0,1)),currentHash(i+vec2(1,1)),f.x),f.y);
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 p = riverPosition;
      float channel = acrossStream;
      float edge = smoothstep(2.18, 3.64, abs(channel));
      if (waterDetail < 0.5) {
        diffuseColor.rgb *= 0.92 + 0.09 * sin(p.y * 0.82 - flow * 0.19 + channel * 0.68);
      } else {
      vec2 drift = vec2(channel * 1.24, p.y * 0.61 - flow * 0.56);
      float silk = currentNoise(drift + vec2(currentNoise(drift * 0.55) * 0.85,0.0));
      float crossRipples = currentNoise(vec2(p.x * 0.9 + flow * 0.18, p.y * 2.8 - flow * 0.31));
      float ribbon = smoothstep(0.61, 0.96, silk * 0.74 + crossRipples * 0.26);
      float wash = currentNoise(vec2(p.x * 3.5, p.y * 4.2 - flow * .19));
      float fine = currentNoise(vec2(channel * 1.8 + silk, p.y * 8.3 - flow * 0.86));
      diffuseColor.rgb *= mix(0.86, 1.14, silk);
      diffuseColor.rgb += (ribbon * 0.066 + smoothstep(.76, .96, fine) * 0.038
        + edge * smoothstep(.57,.84,wash) * 0.036)
        * vec3(0.84, 0.97, 1.0);
        if (waterDetail > 1.5) {
          float glint = currentNoise(vec2(channel * 4.1 + silk * 2.1, p.y * 11.5 - flow * 1.2));
          float reflection = 1.0 - clamp(abs(normalize(vViewPosition).y), 0.0, 1.0);
          diffuseColor.rgb += smoothstep(.72,.93,glint) * (.034 + reflection * .08) * vec3(.79,.91,1.0);
        }
      }
    `);
  };
  const cargo = new Group();
  const cargoCover = new Group();
  const seedSacks = new Group();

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
      shader.uniforms.foliageWind = foliageWind;
      shader.uniforms.windTime = flow;
      shader.vertexShader = "varying vec3 leafInView; uniform float foliageWind; uniform float windTime;\n"
        + shader.vertexShader.replace("#include <begin_vertex>", `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
          float phase = windTime * 1.48 + dot(instanceMatrix[3].xz, vec2(.37,.28));
          transformed.x += sin(phase + position.y * 1.8) * foliageWind * 0.045;
          transformed.z += cos(phase * .82) * foliageWind * 0.028;
          #endif
        `).replace(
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
        if (geometry === grass || geometry === bloom) {
          batch.userData.fullCount = items.length;
          batch.count = Math.max(1, Math.round(items.length * grassDensity));
        }
        batch.receiveShadow = true;
        batch.castShadow = geometry === crownShape || geometry === trunkShape;
        group.add(batch);
      }
    }
  }

  const river = z => 7.3 + Math.sin(z * .135) * 2.15 + Math.sin(z * .055) * 1.1
    + Math.sin((z + 11) * .096) * 3.8 * THREE.MathUtils.smoothstep(Math.abs(z - 4), 10, 28);
  const railway = Array.from({ length: 67 }, (_, i) => [13.5 + i * .65, -26.92 - Math.sin(i * .046) * 3.13]);
  const bridges = [
    { id: "bridge", name: "Мост через Уинн", x1: 1.5, x2: 11.6, z: -2.7, width: 1.26 },
    { id: "northBridge", name: "Северная переправа", x1: river(-43) - 5.2, x2: river(-43) + 5.2, z: -43, width: 1.34 },
    { id: "southBridge", name: "Ивовая кладка", x1: river(30.4) - 5.7, x2: river(30.4) + 5.7, z: 30.4, width: 1.07 }
  ];
  const bridgeDistance = (span, x) => Math.min(x - span.x1, span.x2 - x);
  const crossing = (x, z) => bridges.find(span => Math.abs(z - span.z) < span.width && bridgeDistance(span, x) >= 0);
  const district = (x, z) => districts.find(place => Math.hypot(x - place.x, z - place.z) < place.radius);
  const bank = (x, z) => Math.abs(x - river(z));
  const hill = (x, z, cx, cz, spread, height) =>
    height * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / spread);

  const peatHollows = Array.from({ length: 4 }, (_, i) => ({
    x: -31.8 - i * 1.24, z: -51.9 - i * 1.96, rx: .83 + i * .12, rz: 1.24,
  }));
  function hollowDepth(x, z) {
    if (x > -29 || x < -38 || z > -49 || z < -61) return 0;
    let depth = 0;
    for (const hollow of peatHollows) {
      const dx = (x - hollow.x) / hollow.rx, dz = (z - hollow.z) / hollow.rz;
      const shape = dx * dx + dz * dz + Math.sin(x * 5 + z * 2) * .17;
      depth = Math.max(depth, 1 - THREE.MathUtils.smoothstep(shape, .14, 1.36));
    }
    return depth;
  }

  function ground(x, z) {
    const edge = THREE.MathUtils.smoothstep(bank(x, z), 2.1, 4.5);
    const relief = hill(x, z, 22, -9, 62, 3.65) + hill(x, z, -24, -23, 105, 3)
      + hill(x, z, 22, 18, 188, 1.8) + hill(x, z, -25, 16, 110, 1.45)
      + hill(x, z, -41, -48, 430, 6.7) + hill(x, z, -48, -74, 320, 8.5)
      + hill(x, z, 47, 24, 470, 5.5) + hill(x, z, 44, -37, 570, 6.1)
      + hill(x, z, 56, -67, 490, 10.1) + hill(x, z, -50, 37, 450, 4.8)
      + hill(x, z, -29, 22, 152, 5.3) + hill(x, z, -36, 1, 202, 5.5)
      + hill(x, z, 30, -20, 128, 7.4) - hill(x, z, 30.1, -24, 29, 4.9)
      + hill(x, z, 15, 41, 98, 3.3) + hill(x, z, 55, 34, 120, 4.8);
    return (edge - 1) * 1.4 + (relief + .14 * Math.sin(x * .5) * Math.sin(z * .38)) * edge - hollowDepth(x, z) * .29;
  }

  const bridgeside = (x, z) => Boolean(crossing(x, z));
  const dockZ = 6.5;
  const dockside = (x, z) => x >= 1.05 && x <= 6.35 && Math.abs(z - dockZ) < .57;

  function stepAt(x, z) {
    for (const house of houses) {
      const [px, pz] = houseLocal(house, x, z);
      const step = house.steps.find(step => Math.abs(px - house.door) < .77
        && pz >= step.z - step.depth / 2 && pz < step.z + step.depth / 2);
      if (step) return step;
    }
  }

  function height(x, z) {
    const step = stepAt(x, z);
    if (step) return step.y;
    const span = crossing(x, z);
    if (span) return Math.max(ground(x, z), .12 + Math.min(1.05, bridgeDistance(span, x) * .69));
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

  function canReachInside(house, x, z, target) {
    const [px, pz] = houseLocal(house, x, z);
    const [tx, tz] = houseLocal(house, target.x, target.z);
    const steps = Math.ceil(Math.hypot(tx - px, tz - pz) / .096);
    for (let i = 1; i < steps; i++) {
      const along = i / steps;
      const sx = THREE.MathUtils.lerp(px, tx, along);
      const sz = THREE.MathUtils.lerp(pz, tz, along);
      if (house.partitions.some(([x, z, w, d]) => Math.abs(sx - x) <= w / 2 && Math.abs(sz - z) <= d / 2)) return false;
    }
    return true;
  }

  function walkable(x, z, radius = .22) {
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return false;
    if (bank(x, z) < 3.85 && !bridgeside(x, z) && !dockside(x, z)) return false;
    for (const h of houses) {
      const [localX, pz] = houseLocal(h, x, z);
      const px = Math.abs(localX);
      const side = Math.abs(px - h.w / 2) < radius + .08 && Math.abs(pz) < h.d / 2 + radius;
      const rear = Math.abs(pz + h.d / 2) < radius + .08 && px < h.w / 2 + radius;
      const front = Math.abs(pz - h.d / 2) < radius + .08 && px < h.w / 2 + radius && Math.abs(localX - h.door) > .83 - radius;
      if (side || rear || front) return false;
      if (h.fixtures.some(([x, z, width, depth]) =>
        Math.abs(localX - x) < width / 2 + radius && Math.abs(pz - z) < depth / 2 + radius)) return false;
    }
    const clear = o => Math.hypot(x - o.x, z - o.z) > radius + o.radius;
    return obstacles.every(clear) && residents.every(resident => clear(resident.collision))
      && (chunks.get(chunkKey(x, z))?.obstacles.every(clear) ?? true);
  }

  function restorePosition(x, z) {
    if (walkable(x, z)) return { x, z };
    const room = insideHouse(x, z);
    for (let distance = .3; distance <= 2.4; distance += .3) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
        const px = x + Math.cos(angle) * distance;
        const pz = z + Math.sin(angle) * distance;
        if (insideHouse(px, pz) === room && walkable(px, pz)) return { x: px, z: pz };
      }
    }
    return null;
  }

  function roadKey(x, z) {
    return Math.floor(x / 4) + ":" + Math.floor(z / 4);
  }

  function roadAt(x, z) {
    for (let dz = -4; dz <= 4; dz += 4) {
      for (let dx = -4; dx <= 4; dx += 4) {
        const samples = roadSamples.get(roadKey(x + dx, z + dz));
        if (samples?.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < p.width ** 2)) return true;
      }
    }
    return false;
  }

  function stepSurface(x, z) {
    if (insideHouse(x, z) || dockside(x, z)) return "wood";
    if (stepAt(x, z)) return "stone";
    const span = crossing(x, z);
    if (span) return span.id === "northBridge" ? "stone" : "wood";
    if (roadAt(x, z)) return "gravel";
    if (bank(x, z) < 4.65 || (district(x, z)?.id === "moor" && Math.sin(x * .37 - z * .61) < -.43)) return "mud";
    return "grass";
  }

  function ribbon(points, width, offset, color) {
    const line = new THREE.CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
    const positions = [];
    const colors = [];
    const uv = [];
    const indices = [];
    const center = new Color(color);
    const segments = Math.max(28, Math.ceil(line.getLength() * 2.7));
    for (let i = 0; i <= segments; i++) {
      const p = line.getPoint(i / segments);
      const t = line.getTangent(i / segments);
      const key = roadKey(p.x, p.z);
      if (!roadSamples.has(key)) roadSamples.set(key, []);
      roadSamples.get(key).push({ x: p.x, z: p.z, width: width * .94 });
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
    const chalkColor = new Color("#b7ad93");
    const peatColor = new Color("#766756");
    const fieldColor = new Color("#a79268");
    const yardColor = new Color("#796b57");
    const wetPeat = new Color("#4b5148");
    const worn = (x, z, cx, cz, w, d) => 1 - THREE.MathUtils.smoothstep(
      ((x - cx) / w) ** 2 + ((z - cz) / d) ** 2 + Math.sin(x * 3 + z) * .19, .23, 1
    );
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, ground(x, z));
      geometry.attributes.uv.setXY(i, x / 3.2, z / 3.2);
      const shade = moss.clone().lerp(meadow, .45 + .22 * Math.sin(x * .28 + z * .085)
        + .14 * Math.cos(z * .49) + .09 * Math.sin(x * 16.3 + z * 23.8));
      const peat = THREE.MathUtils.smoothstep(-z, 28, 63) * THREE.MathUtils.smoothstep(-x, -2, 32);
      shade.lerp(peatColor, peat * (.56 + .3 * Math.sin(x * .16 - z * .51)));
      const fields = THREE.MathUtils.smoothstep(x, 30, 59) * THREE.MathUtils.smoothstep(z, 8, 24);
      shade.lerp(fieldColor, fields * (.5 + .21 * Math.sin(x * 2.8 - z * .82)));
      if (bank(x, z) < 4.7) shade.lerp(mud, .8 * (1 - THREE.MathUtils.smoothstep(bank(x, z), 3.3, 4.7)));
      const yards = Math.max(worn(x, z, -23.2, -50.7, 7.8, 4.7),
        worn(x, z, -15.1, 3.75, 4.4, 3.5), worn(x, z, 46, 23.2, 6.2, 4.7));
      shade.lerp(yardColor, yards * (.53 + .15 * Math.cos(x * 2.8 - z * 1.6)));
      const chalk = Math.exp(-((x - 30.1) ** 2 / 55 + (z + 24.4) ** 2 / 77));
      shade.lerp(chalkColor, chalk * (.54 + .25 * Math.sin(x * 3.4 - z * .61)));
      shade.lerp(wetPeat, hollowDepth(x, z) * .89);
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
    [[[14.5, -2.3], [16.5, 3.6], [17.2, 10.4], [18, 19], [26, 22], [36, 20], [42, 16], [55, 17], [66, 22]], 1.06, .075, "#bba17b"],
    [[[-8, -29], [-10,-37], [-13,-44], [-20,-47], [-24,-51], [-22,-61], [-36,-72], [-48,-84]], 1.06, .078, "#a99978"],
    [[[-13,-44], [-6,-44], [1,-43], [bridges[1].x1,-43]], 1.06, .078, "#ae9e84"],
    [[[bridges[1].x2,-43], [18,-43], [27,-42], [38,-37], [51,-44], [66,-55]], 1.1, .075, "#b7a481"],
    [[[42,16], [36,7], [32,-4], [35,-15], [38,-37]], .83, .076, "#b6a183"],
    [[[-26,-47], [-35,-42], [-43,-31], [-53,-22], [-65,-5]], .74, .079, "#9d9277"],
    [[[-39,32],[-28,23],[-22,17.4],[-21,12],[-18.7,8],[-14.8,5.1],[-9,6.6]], 1.22, .09, "#b8a387"],
    [[[-22,17.4],[-15,18.3],[-11.3,23.2],[-5.2,27.3],[bridges[2].x1,30.4]], .83, .092, "#ae9e79"],
    [[[bridges[2].x2,30.4],[14,31.0],[20.2,29],[25.5,26.8],[29,24.7],[36,20]], .93, .092, "#b6a782"],
    [[[-21,12],[-25.8,6],[-26.5,-4],[-23,-13],[-17,-19],[-9,-21],[-8,-29]], .81, .10, "#9b9278"],
    [[[25.3,-9],[31,-13.7],[34.3,-19.9],[31.9,-25.5],[31,-33],[38,-37]], .85, .095, "#b7ae91"],
    [[[37.3,-28.15],[34.3,-25.7],[23.5,-23.9],[19,-24.9],[12.1,-28.6]], .78, .096, "#a9a185"],
  ];
  const groundMaterial = new MeshStandardMaterial({ vertexColors: true, map: Surfaces.texture("grass") });
  const roadMaterial = new MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, map: Surfaces.texture("road")
  });

  // The cutaway also shows rooms from outdoors. Exclude both terrain and roads
  // under their floor plans, including where a road crosses a corner on a slope.
  function maskRoomFloors(material) {
    const floorPlans = houses.map(house => new THREE.Vector4(house.x, house.z, house.w / 2 - .045, house.d / 2 - .045));
    const orientations = houses.map(house => new THREE.Vector2(house.cos, house.sin));
    material.onBeforeCompile = shader => {
      shader.uniforms.floorPlans = { value: floorPlans };
      shader.uniforms.roomOrientations = { value: orientations };
      shader.vertexShader = "varying vec2 planPosition;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nplanPosition = position.xz;");
      shader.fragmentShader = `
        varying vec2 planPosition;
        uniform vec4 floorPlans[${floorPlans.length}];
        uniform vec2 roomOrientations[${floorPlans.length}];
      ` + shader.fragmentShader.replace("#include <clipping_planes_fragment>", `
        #include <clipping_planes_fragment>
        for (int room = 0; room < ${floorPlans.length}; room++) {
          vec4 footprint = floorPlans[room];
          vec2 orientation = roomOrientations[room];
          vec2 delta = planPosition - footprint.xy;
          vec2 local = vec2(dot(delta, vec2(orientation.x, -orientation.y)), dot(delta, orientation.yx));
          if (all(lessThan(abs(local), footprint.zw))) discard;
        }
      `);
    };
  }

  function paths() {
    for (const [points, width, height, color] of roads) ribbon(points, width, height, color);
  }

  function water(parent, x0, z0) {
    if (x0 > 15 || x0 + chunkSize < 0) return;
    const positions = [];
    const indices = [];
    const colors = [];
    const channelOffsets = [];
    const deep = new Color("#3d6267");
    const shallow = new Color("#879786");
    for (let i = 0; i <= 32; i++) {
      const z = z0 + i * chunkSize / 32;
      for (let j = 0; j <= 6; j++) {
        const x = THREE.MathUtils.clamp(river(z) + (j - 3) * 1.19, x0, x0 + chunkSize);
        positions.push(x, -.48, z);
        channelOffsets.push(x - river(z));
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
    shape.setAttribute("channelOffset", new THREE.Float32BufferAttribute(channelOffsets, 1));
    const stream = new Mesh(shape, waterMaterial);
    stream.receiveShadow = true;
    stream.userData.chunkGeometry = true;
    parent.add(stream);
  }

  function bridge(span) {
    const { x1, x2, z, width } = span;
    const stone = span.id === "northBridge";
    const stride = stone ? .34 : .24;
    for (let x = x1; x <= x2; x += stride) {
      const y = height(x, z);
      const tone = stone ? (random() > .5 ? "#96907c" : "#b0a38b")
        : (random() > .35 ? "#9a7958" : "#ae8a65");
      box(outdoors, x, y - .06, z, stride - .01, .13, width * 2 + .14, tone, stone ? "brick" : "wood");
    }
    for (const side of [-1, 1]) {
      const railZ = z + side * (width + .06);
      for (let i = 0; i <= 10; i++) {
        const x = x1 + i * (x2 - x1) / 10;
        box(outdoors, x, height(x, z) + .29, railZ, .16, .74, .16, stone ? "#837b68" : "#6d5139");
        if (i < 10) {
          const next = x1 + (i + 1) * (x2 - x1) / 10;
          const dy = height(next, z) - height(x, z);
          for (const lift of (stone ? [.35] : [.22, .58])) {
            const rail = box(outdoors, (x + next) / 2, height(x, z) + dy / 2 + lift, railZ,
              Math.hypot(next - x, dy), stone ? .42 : .10, stone ? .22 : .10, stone ? "#908875" : "#826244");
            rail.rotation.z = Math.atan2(dy, next - x);
          }
        }
        if (i === 3 || i === 7) box(outdoors, x, -.02, railZ - side * .17, stone ? .51 : .27, 2.2, .28, "#715e4c");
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
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const paint = () => {
      ctx.fillStyle = "#304637";
      ctx.fillRect(0, 0, 512, 96);
      ctx.strokeStyle = "#cbb68a";
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, 496, 80);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "42px Georgia";
      ctx.fillStyle = "#f4e3b8";
      ctx.fillText(Locale.t(label), 256, 50, 460);
      texture.needsUpdate = true;
    };
    paint();
    Locale.onChange(paint);
    const board = new Mesh(new THREE.PlaneGeometry(w, w * .1875), new THREE.MeshBasicMaterial({ map: texture }));
    board.position.set(0, y, z);
    group.add(board);
  }

  const windowGlow = new MeshStandardMaterial({
    color: "#bc9a6b", roughness: .74, emissive: "#c78042", emissiveIntensity: .16,
  });
  const smokeStacks = [];
  const smokeShape = new THREE.IcosahedronGeometry(.5, 1);

  function windowAt(parent, x, y, z, turn, style, curtains) {
    const frame = new Group();
    frame.position.set(x, y, z);
    frame.rotation.y = turn;
    const painted = style === "post" ? "#587568" : style === "cottage" ? "#8f6552" : "#c0aa8c";
    const tint = style === "scale" ? "#62706b" : "#597574";
    box(frame, 0, 0, 0, .87, .96, .13, painted);
    box(frame, 0, 0, .081, .68, .75, .052, tint);
    if (curtains) {
      const inner = new Mesh(boxShape, windowGlow);
      inner.position.set(0, .005, .112);
      inner.scale.set(.53, .69, .014);
      frame.add(inner);
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const cloth = box(frame, side * (.18 + i * .043), .022, .13, .046, .69 - i * .022, .026,
          i % 2 ? "#c7a380" : "#dfc19d");
        cloth.rotation.z = side * (.10 - i * .055);
      }
    }
    box(frame, 0, 0, .151, .045, .78, .025, painted);
    box(frame, 0, -.024, .151, .70, .045, .025, painted);
    box(frame, 0, -.49, .08, .95, .10, .20, "#a18a69");
    if (style === "cottage" || style === "barn") {
      for (const side of [-1, 1]) {
        const shutter = box(frame, side * .56, .01, .072, .24, .81, .063, style === "cottage" ? "#68765e" : "#755c47", "wood");
        shutter.rotation.y = side * .24;
        box(frame, side * .56, -.20, .099, .25, .055, .05, "#4e5546");
      }
    }
    Surfaces.batch(frame);
    parent.add(frame);
  }

  function smokeStack(house, x, y, z) {
    const puffs = new Group();
    puffs.position.set(x, y, z);
    house.exterior.add(puffs);
    for (let i = 0; i < 6; i++) {
      const surface = new THREE.MeshBasicMaterial({ color: "#a7a69a", transparent: true, depthWrite: false, opacity: 0 });
      puffs.add(new Mesh(smokeShape, surface));
    }
    smokeStacks.push(puffs);
  }

  function building(x, z, w, d, wallColor, roofColor, label, location, turn, profile) {
    const y = ground(x, z);
    const group = new Group();
    const exterior = new Group();
    const shell = new Group();
    const { h, slope, door = 0, extension, style } = profile;
    const occupied = style === "inn" || style === "cottage";
    const wallFinish = style === "scale" || style === "barn" ? "wood" : "brick";
    const rise = w * slope;
    group.position.set(x, y, z);
    group.rotation.y = turn;
    group.add(exterior, shell);
    scene.add(group);


    for (let i = 0; i < d / .25; i++) {
      box(group, 0, .182, -d / 2 + .16 + i * .25, w - .16, .025, .24, i % 3 ? "#ad8d6a" : "#9c7d60", "wood");
    }

    const front = d / 2;
    for (const side of [-1, 1]) {
      const wallEdge = door + side * .82;
      const frontEdge = side * w / 2;
      const wallCenter = (wallEdge + frontEdge) / 2;
      const frontWidth = Math.abs(frontEdge - wallEdge);
      box(exterior, wallCenter, h / 2 + .15, front, frontWidth, h, .16, wallColor, wallFinish);
      box(exterior, side * w / 2, h / 2 + .15, 0, .17, h, d, wallColor, wallFinish);
      windowAt(exterior, wallCenter, h * .58, front + .09, 0, style, occupied);
      windowAt(exterior, side * (w / 2 + .09), h * .58, side * d * .20, side * Math.PI / 2, style, occupied);
      box(shell, side * w / 2, .31, 0, .16, .4, d, wallColor, "brick");
      box(shell, wallCenter, .31, front, frontWidth, .4, .15, wallColor, "brick");

      const angle = -side * Math.atan2(rise, w / 2);
      const roofLength = Math.hypot(w / 2 + .35, rise + .22);
      const roof = box(exterior, side * (w / 4 + .12), h + .14 + rise / 2, 0, roofLength, .17, d + .62, roofColor, "slate");
      roof.rotation.z = angle;
      box(exterior, side * (w / 2 + .26), h + .01, 0, .13, .15, d + .66, "#484a42");
      box(exterior, side * (w / 2 -.06), h / 2 + .15, front + .17, .08, h, .10, "#545550");
    }
    box(exterior, 0, h / 2 + .15, -front, w, h, .16, wallColor, wallFinish);
    box(shell, 0, .31, -front, w, .4, .16, wallColor, "brick");
    box(exterior, door, (h + 2.13) / 2, front, 1.65, h - 1.83, .18, wallColor, "brick");
    box(exterior, door, 1.97, front + .11, 1.76, .12, .13, "#78644f");
    for (const side of [-1, 1]) box(exterior, door + side * .82, 1.08, front + .11, .13, 1.87, .12, "#78644f");
    gable(exterior, w, h + .15, front + .025, rise, wallColor);
    gable(exterior, w, h + .15, -front - .025, rise, wallColor);
    box(exterior, 0, h + .2 + rise, 0, .18, .16, d + .7, roofColor);
    box(exterior, -w * .27, h + rise * .57, -d * .28, .58, 1.92, .63, "#8d604e", "brick");
    box(exterior, -w * .27, h + rise * .57 + .97, -d * .28, .72, .18, .74, "#76564a");
    if (label) sign(exterior, label, h + .38, front + .048, Math.min(3.0, w / 2));
    box(shell, door, .19, front, 1.58, .08, .28, "#85765e", "brick");
    for (const side of [-1, 1]) box(shell, door + side * .82, .91, front, .15, 1.48, .17, "#6b5947", "wood");
    const lamp = new THREE.PointLight("#efbd80", 11, 5);
    lamp.position.set(-w * .27, 1.65, -d * .33);
    group.add(lamp);
    box(shell, -w * .27, .47, -d / 2 + .29, .72, .62, .40, "#71553e", "wood");
    box(shell, -w * .27, .82, -d / 2 + .29, .10, .09, .11, "#d0a268");
    const localBounds = (x, z, width, depth, top) => new THREE.Box3(
      new Vector3(x - width / 2, .35, z - depth / 2),
      new Vector3(x + width / 2, top, z + depth / 2)
    );
    const innerWalls = [];
    for (const [axis, side] of [["x", -1], ["x", 1], ["z", -1], ["z", 1]]) {
      const wall = new Group();
      shell.add(wall);
      const sideWall = axis === "x";
      const dx = sideWall ? side * (w / 2 - .075) : 0;
      const dz = sideWall ? 0 : side * (front - .08);
      if (axis === "z" && side === 1) {
        for (const wing of [-1, 1]) {
          const width = w / 2 - .82 - wing * door;
          box(wall, wing * w / 2 - wing * width / 2, 1.16, dz, width, 1.27, .096, "#a39683", wallFinish);
        }
      } else {
        box(wall, dx, 1.16, dz, sideWall ? .096 : w - .12, 1.27, sideWall ? d - .16 : .096,
          occupied ? "#ac977d" : "#96907d", wallFinish);
        if (sideWall || occupied) {
          windowAt(wall, sideWall ? dx - side * .066 : w * .16, 1.16,
            sideWall ? d * .21 : dz - side * .062, sideWall ? -side * Math.PI / 2 : 0, style, occupied);
        }
      }
      Surfaces.batch(wall);
      wall.visible = false;
      innerWalls.push({ wall, axis, side });
    }
    const cover = [localBounds(0, 0, w + .45, d + .54, h + rise)];
    const fixtures = [];
    const steps = [];
    if (extension) {
      const [side, length, depth] = extension;
      const x = side * (w + length) / 2;
      const z = -front + depth / 2 + .15;
      box(exterior, x, .94, z, length + .13, 1.8, depth, "#725b49", "wood");
      const awning = box(exterior, x, 1.91, z, length + .40, .12, depth + .38, roofColor, "slate");
      awning.rotation.z = side * -.22;
      box(exterior, x, .80, z + depth / 2 + .02, length * .56, 1.52, .06, "#4e493e", "wood");

      fixtures.push([x, z, length, depth]);
      cover.push(localBounds(x, z, length + .35, depth + .35, 2.1));
    }
    const house = {
      x, z, y, w, d, door, fixtures, partitions: [], steps, rooms: [], cover, exterior, shell, innerWalls, lamps: [lamp], location, group, turn,
      cos: Math.cos(turn), sin: Math.sin(turn)
    };
    // Footings follow the full footprint down to the downhill edge.
    const foundation = new Group();
    house.foundation = foundation;
    group.add(foundation);
    function footing(x, z, width, depth, top, color) {
      let bottom = top - .29;
      for (const dx of [-.5, 0, .5]) for (const dz of [-.5, 0, .5]) {
        const point = housePoint(house, x + width * dx, z + depth * dz);
        bottom = Math.min(bottom, ground(point.x, point.z) - y - .23);
      }
      box(foundation, x, (top + bottom) / 2, z, width, top - bottom, depth, color, "brick");
    }
    footing(0, 0, w + .14, d + .16, .164, "#7b7162");
    if (extension) {
      const [x, z, width, depth] = fixtures[0];
      footing(x, z, width + .12, depth + .04, .23, "#777065");
    }
    const landingZ = front + 1.12;
    const landing = housePoint(house, door, landingZ);
    const landingY = ground(landing.x, landing.z) - y;
    const count = 4;
    for (let i = 0; i < count; i++) {
      const depth = 1.12 / count;
      const z = front + (i + .5) * depth;
      const top = THREE.MathUtils.lerp(.186, landingY, i / count);
      const point = housePoint(house, door, z);
      if (top + y < ground(point.x, point.z) + .035) continue;
      footing(door, z, 1.54, depth + .012, top, "#918371");
      steps.push({ z, depth, y: y + top });
    }
    facade(house, style, h, rise);
    if (occupied) smokeStack(house, -w * .27, h + rise * .57 + 1.06, -d * .28);
    houses.push(house);
    return house;
  }

  function facade(house, style, h, rise) {
    const { exterior: front, w, d, door } = house;
    const z = d / 2;
    const paint = { inn: "#735947", post: "#557365", cottage: "#61765a", scale: "#77614c", barn: "#705741" }[style];
    const leaf = box(front, door + .73, 1.085, z - .29, .08, 1.77, .77, paint, "wood");
    leaf.rotation.y = -.12;
    box(front, door + .683, 1.05, z - .60, .058, .068, .08, "#c2a277");

    if (style === "inn" || style === "scale") {
      const porchWidth = style === "inn" ? w - .45 : 2.45;
      const porchZ = z + (style === "inn" ? 1.00 : .67);
      const roof = box(front, door, 2.34, (z + porchZ) / 2, porchWidth + .27, .11, porchZ - z + .37, paint, "slate");
      roof.rotation.x = .18;
      for (const side of [-1, 1]) {
        const x = door + side * (porchWidth / 2 - .16);
        const point = housePoint(house, x, porchZ);
        const bottom = ground(point.x, point.z) - house.y - .12;
        box(front, x, (2.24 + bottom) / 2, porchZ, .13, 2.24 - bottom, .14, "#64503d", "wood");
        const brace = box(front, x - side * .19, 2.05, porchZ, .085, .52, .11, "#79614a", "wood");
        brace.rotation.z = -side * .68;
        house.fixtures.push([x, porchZ, .17, .18]);
      }
    }
    if (style === "inn") {
      box(front, -w * .30, 2.43, z + .73, .064, .08, 1.32, "#594735", "wood");
      const hanging = new Group();
      hanging.position.set(-w * .30, 0, z + .95);
      hanging.rotation.y = Math.PI / 2;
      sign(hanging, "ИВА И КЛЮЧ", 2.19, 0, 1.45);
      front.add(hanging);
      for (const side of [-1, 1]) {
        const x = side * w * .32;
        const lantern = Things.model("lamp");
        lantern.position.set(x, 1.83, z + .60);
        lantern.scale.setScalar(.85);
        front.add(lantern);
        box(front, x, 2.21, z + .6, .027, .08, .027, "#514c3c");
      }
    } else if (style === "cottage") {
      for (const side of [-1, 1]) {
        const x = side * w * .34 + door * .25;
        box(front, x, .94, z + .23, .79, .19, .23, "#796950", "wood");
        for (let i = 0; i < 6; i++) {
          const sprig = new Mesh(grass, material(i % 3 ? "#778052" : "#959056"));
          sprig.position.set(x + (i - 2.5) * .112, 1.12 + Math.sin(i * 3) * .038, z + .29);
          sprig.scale.set(.08, .28, .075);
          sprig.rotation.z = Math.sin(i) * .27;
          front.add(sprig);
          if (i % 2 === 0) box(front, sprig.position.x, sprig.position.y + .125, z + .30, .077, .054, .069, "#be844f");
        }
      }
      const logShape = new THREE.CylinderGeometry(.09, .12, .48, 7);
      const logRack = new Group();
      const p = housePoint(house, -w / 2 - .35, z - .9);
      logRack.position.set(p.x, ground(p.x, p.z), p.z);
      logRack.rotation.y = house.turn;
      outdoors.add(logRack);
      for (let i = 0; i < 12; i++) {
        const log = new Mesh(logShape, material(i % 3 ? "#7f6249" : "#a48358"));
        log.position.set((i % 4 - 1.5) * .17, .14 + Math.floor(i / 4) * .16, Math.sin(i) * .043);
        log.rotation.x = Math.PI / 2 + Math.sin(i) * .07;
        log.castShadow = true;
        logRack.add(log);
      }
      obstacles.push({ x: p.x, z: p.z, radius: .38 });
    } else if (style === "post") {
      const boxModel = new Group();
      boxModel.position.set(w * .31, 0, z + .13);
      front.add(boxModel);
      box(boxModel, 0, .75, 0, .59, .82, .18, "#795342", "wood");
      box(boxModel, 0, .90, .10, .39, .061, .031, "#3d382f");
      box(front, -w * .31, .98, z + .13, .61, .65, .10, "#584f40", "wood");
      for (let i = 0; i < 3; i++) {
        box(front, -w * .31 + (i - 1) * .15, .97 + Math.cos(i * 2) * .10, z + .19, .13, .22, .025, "#d0bc93")
          .rotation.z = Math.sin(i) * .17;
      }
    } else if (style === "scale") {
      for (let i = 0; i < 4; i++) {
        box(front, w * .28 + i * .10, .53 + i * .205, z + .153, .15, .38, .11, "#887057", "wood").rotation.z = -.25;
      }
    } else {
      for (const side of [-1, 1]) {
        box(front, side * w * .31, 1.47, z + .14, .16, 2.6, .11, "#534539", "wood").rotation.z = side * .63;
      }
      box(front, 0, h + rise * .40, z + .07, .59, .63, .18, "#564938", "wood");
      box(front, 0, h + rise * .40, z + .18, .56, .10, .044, "#82705a");
    }
  }

  function observePlace(id, label, house, x, z, y) {
    const place = house ? housePoint(house, x, z) : { x, z };
    targets.push({ id, label, house, ...place, y: y + (house?.y ?? 0), observation: true });
  }

  function inspectTarget(id, label, model, house, x, z, y, collect = false) {
    const place = house ? housePoint(house, x, z) : { x, z };
    const target = { id, label, model, house, ...place, y: y + (house?.y ?? 0), collect };
    targets.push(target);
    return target;
  }

  function prop(parent, { id, type, x, y, z, house, label, turn = 0, size = 1, collect = false }) {
    const model = Things.model(type);
    model.position.set(x, y, z);
    model.rotation.y = turn;
    model.scale.setScalar(size);
    parent.add(model);
    if (id) inspectTarget(id, label ?? Things.name(type), model, house, x, z, y + .13 * size, collect);
  }

  function furniture(house, x, z, w, d, color) {
    const model = new Group();
    model.position.set(x, 0, z);
    house.group.add(model);
    box(model, 0, .91, 0, w, .12, d, color, "wood");
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) box(model, dx * (w / 2 - .11), .55, dz * (d / 2 - .09), .11, .65, .11, "#785a40");
    }
    Surfaces.batch(model);
    house.fixtures.push([x, z, w, d]);
  }

  function interiorTarget(house, id, label, x, y, z, model) {
    return inspectTarget(id, label, model, house, x, z, y);
  }

  function cabinet(house, x, z, width, layers) {
    const group = new Group();
    group.position.set(x, 0, z);
    house.group.add(group);
    const wood = "#705541";
    for (const side of [-1, 1]) box(group, side * width / 2, .23 + layers * .19, 0, .065, layers * .39, .38, wood, "wood");
    for (let i = 0; i < layers; i++) {
      const y = .29 + i * .38;
      box(group, 0, y, 0, width, .055, .39, wood, "wood");
      for (let j = 0; j < 4; j++) {
        const item = box(group, (j - 1.5) * width * .20, y + .14, 0, width * .16, .21, .22,
          ["#7d604a", "#a58b60", "#8a907c", "#b39e7f"][(i + j) % 4]);
        item.rotation.y = Math.sin(i + j * 2) * .13;
      }
    }
    Surfaces.batch(group);
    house.fixtures.push([x, z, width, .41]);
  }

  function partition(house, axis, at, from, to, doorway) {
    const group = new Group();
    house.group.add(group);
    const depth = .17;
    const halfDoor = .76;
    const put = (along, y, width, height, thick, color, surface) => axis === "x"
      ? box(group, along, y, at, width, height, thick, color, surface)
      : box(group, at, y, along, thick, height, width, color, surface);
    const bays = doorway === undefined ? [[from, to]] : [[from, doorway - halfDoor], [doorway + halfDoor, to]];
    for (const [left, right] of bays) {
      if (right <= left) continue;
      const center = (left + right) / 2;
      const width = right - left;
      put(center, .73, width, 1.07, depth, "#b2a18a", "brick");
      put(center, .42, width + .016, .43, depth + .033, "#80664e", "wood");
      put(center, 1.286, width + .027, .087, depth + .05, "#8f7358", "wood");
      const bounds = axis === "x" ? [center, at, width, depth] : [at, center, depth, width];
      house.fixtures.push(bounds);
      house.partitions.push(bounds);
      for (let x = left + .22; x < right - .1; x += .43) {
        put(x, .456, .029, .46, depth + .045, "#684f3e");
      }
    }
    if (doorway !== undefined) for (const side of [-1, 1]) {
      put(doorway + side * halfDoor, 1.06, .105, 1.74, .235, "#64503d", "wood");
    }
    Surfaces.batch(group);
  }

  function roomAt(house, x, z) {
    const [px, pz] = houseLocal(house, x, z);
    return house.rooms.find(({ area: [left, right, back, front] }) =>
      px >= left && px <= right && pz >= back && pz <= front)?.label;
  }

  function layRooms(house, rooms) {
    house.rooms = rooms.map(([label, area]) => ({ label, area }));
  }

  function chairAt(house, x, z, turn) {
    const chair = new Group();
    chair.position.set(x, .188, z);
    chair.rotation.y = turn;
    house.group.add(chair);
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const length = end > 0 ? .41 : .86;
      box(chair, side * .17, length / 2, end * .16, .055, length, .057, "#68513e", "wood");
    }
    box(chair, 0, .411, .0, .402, .062, .398, "#8e6e4d", "wood");
    for (let i = 0; i < 3; i++) box(chair, 0, .59 + i * .105, -.17, .35, .049, .045, "#846347", "wood");
    house.fixtures.push([x, z, .43, .43]);
  }

  function roomLight(house, x, y, z, intensity) {
    const light = new THREE.PointLight("#ffcc8f", intensity, 5);
    light.position.set(x, y, z);
    house.lamps.push(light);
    house.group.add(light);
  }

  function yardCrates(house, x, z) {
    prop(house.group, { type: "crate", x, z, y: .228, house, turn: .18 });
    prop(house.group, { type: "crate", x: x + .56, z: z + .16, y: .228, house, turn: -.18, size: .81 });
    prop(house.group, { type: "sack", x: x + .58, z: z + .14, y: .60, house, turn: .37, size: .76 });
    house.fixtures.push([x + .24, z + .09, 1.16, .64]);
  }

  function flagstones(house, x, z, width, depth) {
    const nx = Math.ceil(width / .53), nz = Math.ceil(depth / .44);
    const w = width / nx, d = depth / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      box(house.group, x - width / 2 + w * (i + .5), .211, z - depth / 2 + d * (j + .5),
        w - .021, .034, d - .021, ["#8a806f", "#837c6e", "#967f70", "#9d8c76"][(i * 3 + j) % 4], "brick");
    }
  }

  function bedstead(house, x, z, width, quiltColor) {
    const model = new Group();
    model.position.set(x, .188, z);
    house.group.add(model);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const h = end < 0 ? .98 : .50;
        box(model, side * (width / 2 + .02), h / 2, end * .87, .125, h, .126, "#624a38", "wood");
        box(model, side * (width / 2 + .02), h + .028, end * .87, .159, .062, .159, "#805e44", "wood");
      }
      box(model, side * width / 2, .30, 0, .092, .19, 1.74, "#76573e", "wood");
    }
    box(model, 0, .665, -.87, width, .35, .092, "#815d43", "wood");
    box(model, 0, .393, .87, width, .18, .082, "#77553e", "wood");
    box(model, 0, .407, 0, width - .075, .165, 1.67, "#bdad8e");
    box(model, -.025, .508, -.586, width * .74, .123, .43, "#d9c8a9").rotation.y = .076;
    box(model, 0, .51, .21, width - .04, .066, 1.22, quiltColor);
    box(model, 0, .423, .838, width - .038, .172, .043, quiltColor);
    for (let i = 0; i < 6; i++) {
      box(model, 0, .551, -.28 + i * .194, width - .057, .013, .023, i % 2 ? "#a48267" : "#c0a885");
    }
    house.fixtures.push([x, z, width + .15, 1.85]);
  }

  function chest(house, x, z, width) {
    box(house.group, x, .392, z, width, .40, .49, "#7b5940", "wood");
    box(house.group, x, .611, z, width + .055, .061, .524, "#917055", "wood");
    for (const side of [-1, 1]) {
      box(house.group, x + side * width * .33, .408, z + .253, .068, .29, .029, "#4e493e");
    }
    box(house.group, x, .506, z + .266, .106, .09, .038, "#b0915a");
    house.fixtures.push([x, z, width, .49]);
  }

  function coverFloor(house, x, z, width, depth, color) {
    box(house.group, x, .201, z, width, .015, depth, color);
    for (const side of [-1, 1]) box(house.group, x, .212, z + side * depth * .38, width, .012, .04, "#b19c71");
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
    const palette = autumn ? ["#806448", "#947a53", "#a48c56"] : ["#465746", "#5b694d", "#73805a"];
    scatter(trunkShape, "#675946", x, y + size * .67, z, size * .12, size * 1.34, size * .12, 0, details);
    const lean = Math.sin(x * 11.9 - z * 7.3) * .38;
    const stretch = .82 + .25 * Math.sin(x * .51 + z);
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.4;
      const dx = i ? Math.cos(angle) * size * (.28 + random() * .38) : 0;
      const dz = i ? Math.sin(angle) * size * (.28 + random() * .22) : 0;
      scatter(crownShape, palette[i % palette.length], x + dx + size * lean,
        y + size * (i ? 1.12 + random() * .48 : 1.61), z + dz,
        size * (.45 + random() * .22), size * (.52 + random() * .26) * stretch, size * .58, random() * 6, details);
    }
    collisions.push({ x, z, radius: size * .14 });
  }

  function willow(x, z, size, decoration) {
    const y = ground(x, z);
    scatter(trunkShape, "#675946", x, y + size * .61, z, size * .17, size * 1.22, size * .17, 0, decoration);
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4 + x;
      const reach = i === 0 ? 0 : .49 + .19 * Math.sin(i * .33);
      scatter(crownShape, ["#465746", "#5b694d", "#73805a"][i % 3],
        x + Math.cos(angle) * size * reach, y + size * (i === 0 ? 1.48 : 1.10 + .14 * Math.sin(i * 5)),
        z + Math.sin(angle) * size * reach, size * .41, size * (i === 0 ? .50 : .69), size * .36, angle, decoration);
    }
    obstacles.push({ x, z, radius: size * .16 });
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

  function yardProp(parent, type, x, z, options = {}) {
    const { collision, ...placement } = options;
    prop(parent, { type, x, z, y: ground(x, z) + .025, ...placement });
    if (collision) obstacles.push({ x, z, radius: collision });
  }

  function workbench(parent, x, z, turn, width, materialColor) {
    const y = ground(x, z);
    const group = new Group();
    group.position.set(x, y, z);
    group.rotation.y = turn;
    parent.add(group);
    box(group, 0, .76, 0, width, .105, .69, materialColor, "wood");
    for (const side of [-1, 1]) for (const edge of [-1, 1]) {
      const px = side * width * .40, pz = edge * .269;
      const gx = x + Math.cos(turn) * px + Math.sin(turn) * pz;
      const gz = z - Math.sin(turn) * px + Math.cos(turn) * pz;
      const bottom = Math.min(ground(gx, gz) - y - .11, -.04);
      box(group, px, (bottom + .72) / 2, pz, .095, .72 - bottom, .11, "#6e563e", "wood");
    }
    for (const side of [-1, 0, 1]) {
      const px = x + side * Math.cos(turn) * width * .31;
      const pz = z - side * Math.sin(turn) * width * .31;
      obstacles.push({ x: px, z: pz, radius: .30 });
    }
    return group;
  }

  function dryingNet(parent, x, z) {
    const net = new Group();
    net.position.set(x, ground(x, z), z);
    net.rotation.y = .34;
    parent.add(net);
    for (const [px, height] of [[-.94, 1.48], [.94, 1.24]]) {
      box(net, px, height / 2, 0, .076, height, .079, "#685440", "wood");
    }
    const threads = [];
    const point = (column, row) => {
      const t = column / 16;
      const sag = Math.sin(t * Math.PI);
      return [t * 1.88 - .94, 1.40 - t * .24 - sag * .21 - row * (.065 + sag * .025),
        sag * .08 + Math.sin(column * .8 + row * .49) * .028 * row];
    };
    for (let column = 0; column <= 16; column++) {
      const rows = 5 + Math.round(3 * Math.sin(column * Math.PI / 16));
      for (let row = 0; row < rows; row++) {
        if (column < 16) threads.push(...point(column, row), ...point(column + 1, row));
        if (row) threads.push(...point(column, row - 1), ...point(column, row));
      }
    }
    const weave = new THREE.BufferGeometry();
    weave.setAttribute("position", new THREE.Float32BufferAttribute(threads, 3));
    net.add(new THREE.LineSegments(weave, new THREE.LineBasicMaterial({ color: "#857761" })));
  }

  function roadsideStops() {
    const groups = stops.map(place => {
      const group = new Group();
      outdoors.add(group);
      zones.push({ ...place, group });
      return group;
    });
    const [orchard, hut, halt] = stops;
    const [trees, shelter, stall] = groups;
    const plants = new Map();
    for (const [dx, dz, size] of [[-1.6,-2.7,1.3],[.75,-2.85,1.1],[2.65,-2.32,1.32],[-1.85,.2,1.35],[.91,1.05,1.23],[3.1,.52,1.48],[-.75,2.7,1.15]]) {
      const x = orchard.x + dx, z = orchard.z + dz;
      tree(x, z, size, true, plants);
      for (let j = 0; j < 5; j++) {
        const angle = j * 2.4 + dx;
        const gx = x + Math.cos(angle) * (.44 + .16 * j);
        const gz = z + Math.sin(angle) * (.44 + .16 * j);
        scatter(bloom, j % 3 ? "#9a7951" : "#b66f4a", gx, ground(gx, gz) + .048, gz,
          .13, .11, .13, angle, plants);
      }
    }
    for (let i = 0; i < 13; i++) {
      if (i === 6 || i === 7) continue;
      const x = orchard.x - 3.14 + i * .57, z = orchard.z + 3.67 + Math.sin(i * .49) * .27;
      for (let j = 0; j < 2; j++) scatter(stoneShape, j ? "#8f8975" : "#77705e", x + Math.sin(i + j) * .055,
        ground(x, z) + .16 + j * .24, z, .53, .42 - j * .065, .42, i * .83 + j, plants);
      obstacles.push({ x, z, radius: .26 });
    }
    flushDecorations(trees, plants);
    const roof = new Group();
    roof.position.set(hut.x, ground(hut.x, hut.z), hut.z);
    roof.rotation.y = .28;
    shelter.add(roof);
    box(roof, 0, -.10, 0, 3.19, .45, 2.29, "#756b59", "brick");
    for (const side of [-1, 1]) {
      box(roof, side * 1.24, 1, -.94, .13, 2.16, .15, "#69533d", "wood");
      box(roof, side * 1.24, .97, .86, .14, 2.09, .14, "#755943", "wood");
      box(roof, side * .72, 1.96, 0, 1.60, .12, 2.49, "#64564a", "slate").rotation.z = side * -.22;
    }
    for (let i = 0; i < 8; i++) box(roof, (i - 3.5) * .30, .71 + Math.sin(i) * .083, -1.02, .285,
      1.60 + .22 * Math.sin(i), .085, i % 3 ? "#79674f" : "#8a7256", "wood");
    box(roof, -.58, .48, -.49, 1.12, .12, .40, "#9a7a5a", "wood");
    box(roof, -.83, .21, -.49, .10, .45, .35, "#726048", "wood");
    box(roof, -.19, .21, -.49, .10, .45, .35, "#726048", "wood");
    prop(roof, { type: "lamp", x: -.65, y: .54, z: -.49, size: .87 });
    box(roof, .92, .63, -.14, .065, 1.43, .068, "#8c6b47", "wood").rotation.z = -.37;
    Surfaces.batch(roof);

    const frame = new Group();
    frame.position.set(halt.x, ground(halt.x, halt.z), halt.z);
    frame.rotation.y = -.34;
    stall.add(frame);
    for (const x of [-1.22, 1.22]) for (const z of [-.76, .64]) {
      const height = z < 0 ? 1.93 : 2.36;
      box(frame, x, height * .42, z, .106, height * 1.16, .11, "#7b6147", "wood");
    }
    for (let i = 0; i < 6; i++) {
      const strip = box(frame, (i - 2.5) * .47, 2.13, -.025, .48, .049, 1.88,
        i === 1 ? "#b49a6c" : i % 2 ? "#b6a384" : "#a89575");
      strip.rotation.x = -.278;
    }
    box(frame, 0, .45, -.46, 1.93, .12, .47, "#8f6c43", "wood");
    for (const side of [-1, 1]) box(frame, side * .78, .23, -.46, .10, .45, .39, "#71553f", "wood");
    for (const x of [-.56, .61]) prop(frame, { type: "mug", x, y: .51, z: -.47, turn: x });
    yardProp(stall, "sack", halt.x + 1.21, halt.z + .46, { size: 1.13, turn: -.36, collision: .24 });
    yardProp(stall, "crate", halt.x + 1.35, halt.z - .39, { size: .93, collision: .30 });
    Surfaces.batch(frame);
    for (const [place, dz] of [[orchard, 2.23], [hut, 1.13], [halt, .75]]) {
      observePlace(place.id, place.name, undefined, place.x, place.z + dz, ground(place.x, place.z + dz) + .37);
    }
  }

  function workYards(moor, fields) {
    const cart = new Group();
    const cx = -27.82, cz = -53.1, cy = ground(cx, cz);
    cart.position.set(cx, cy, cz);
    cart.rotation.y = -.38;
    moor.add(cart);
    box(cart, 0, .57, 0, 1.28, .13, 1.84, "#795641", "wood");
    for (const side of [-1, 1]) {
      box(cart, side * .59, .82, 0, .12, .43, 1.84, "#856449", "wood");
      box(cart, side * .43, .49, .85, .09, .12, 1.82, "#6d563e", "wood");
      const wheel = new Group();
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        box(wheel, 0, Math.sin(a) * .46, Math.cos(a) * .46, .10, .145, .33, "#575047").rotation.x = -a;
        box(wheel, 0, 0, 0, .053, .059, .89, "#8c7355").rotation.x = -a;
      }
      wheel.position.set(side * .75, .43, -.18);
      cart.add(wheel);
    }
    for (let i = 0; i < 6; i++) {
      box(cart, (i % 3 - 1) * .32, .76, (Math.floor(i / 3) - .5) * .52, .31, .23, .42, i % 2 ? "#625041" : "#6f5842");
    }
    obstacles.push({ x: cx, z: cz, radius: .87 });

    const sorting = workbench(moor, -20.57, -55.55, .28, 1.75, "#7b6952");
    for (let i = 0; i < 5; i++) {
      box(sorting, -.59 + i * .23, .91, -.07, .19, .16, .27, i % 2 ? "#7e674e" : "#695742");
    }
    yardProp(moor, "pail", -19.72, -55.14, { turn: 1.06, collision: .19 });
    yardProp(moor, "crate", -24.8, -51.4, { turn: .23, collision: .34 });
    yardProp(moor, "crate", -25.43, -51.59, { size: .81, turn: -.32, collision: .28 });
    yardProp(moor, "lamp", -25.38, -51.57, { y: ground(-25.43, -51.59) + .36, turn: .4 });

    const repair = workbench(fields, 45.9, 25.65, -.31, 1.62, "#94754e");
    box(repair, .17, .87, .03, .86, .10, .15, "#826244", "wood").rotation.y = .22;
    yardProp(fields, "crate", 46.96, 25.23, { turn: .48, collision: .32 });
    yardProp(fields, "sack", 47.18, 24.36, { turn: -.12, size: 1.18, collision: .29 });
    yardProp(fields, "sack", 47.62, 24.6, { turn: .32, collision: .26 });
    yardProp(fields, "pail", 46.98, 26.27, { turn: .78, collision: .22 });
    for (let i = 0; i < 5; i++) {
      const x = 43.27 + i * .63, z = 25.27 + i * .19;
      const y = ground(x, z);
      box(fields, x, y + .15, z, .13, .47, .12, "#776346", "wood").rotation.z = Math.sin(i) * .22;
      box(fields, x + .24, y + .22, z + .11, .57, .10, .103, "#827051", "wood").rotation.y = -.28;
    }
  }

  function dressVillage() {
    const inn = building(-15, .55, 7.65, 7.25, "#b8977f", "#785549", "ИВА И КЛЮЧ", "Трактир «Ива и ключ»", -.14, { style: "inn", h: 3.14, slope: .27, door: .12, extension: [-1, 1.55, 2.55] });
    layRooms(inn, [
      ["Общий зал трактира", [-3.8, 3.8, -.76, 3.65]],
      ["Кухня трактира", [-3.8, 0, -3.64, -.76]],
      ["Комната постояльца", [0, 3.8, -3.64, -.76]],
    ]);
    partition(inn, "x", -.76, -3.79, 0, -1.43);
    partition(inn, "x", -.76, 0, 3.79, 1.35);
    partition(inn, "z", 0, -3.58, -.76);
    flagstones(inn, -1.89, -2.13, 3.62, 2.60);
    bedstead(inn, 2.76, -2.46, 1.15, "#687563");
    chest(inn, .58, -3.13, .80);
    coverFloor(inn, 1.63, -2.43, 1.11, 1.52, "#827253");
    furniture(inn, 2.02, 1.09, 1.73, .94, "#80583a");
    chairAt(inn, 2.11, 1.91, .08);
    chairAt(inn, 3.08, .96, -Math.PI / 2);
    chairAt(inn, -1.97, 1.56, .28);
    chairAt(inn, -2.56, .65, Math.PI / 2);
    furniture(inn, -3.27, 2.41, .68, 1.63, "#664c39");
    for (const z of [1.32, 1.48, 1.70]) {
      box(inn.group, -3.45, .47, z + .59, .08, .62, .14, "#594438", "wood");
    }
    prop(inn.group, { type: "mug", x: -3.22, y: .97, z: 2.73, house: inn });
    prop(inn.group, { type: "mug", x: -3.27, y: .97, z: 2.51, house: inn, turn: 1.2 });
    prop(inn.group, { type: "lamp", x: -3.22, y: .97, z: 1.79, house: inn, size: .88 });
    roomLight(inn, -3.20, 1.47, 1.80, 11);
    roomLight(inn, 3.04, 1.53, -3.07, 6);
    prop(inn.group, { type: "pail", x: 3.33, y: .20, z: -1.12, house: inn, size: .81 });
    furniture(inn, -1.73, .8, 1.03, .86, "#996940");
    prop(inn.group, { id: "innBook", type: "innBook", x: -1.73, y: .97, z: .79, house: inn });
    coverFloor(inn, 0, 1.35, 1.55, 2.28, "#876c4d");
    cabinet(inn, -2.35, -3.25, 1.92, 4);
    furniture(inn, -2.55, -2.31, 1.47, 1.06, "#8d6243");
    const breakfast = new Group();
    breakfast.position.set(-2.55, .972, -2.31);
    inn.group.add(breakfast);
    box(breakfast, -.29, .039, .1, .29, .08, .20, "#ba9355").rotation.y = .3;
    box(breakfast, -.19, .027, -.16, .21, .038, .21, "#bcb398");
    prop(inn.group, { type: "mug", x: -2.23, y: .97, z: -2.36, house: inn, turn: .40 });
    prop(inn.group, { type: "lamp", x: 2.34, y: .97, z: 1.01, house: inn });
    const tavernBench = workbench(outdoors, -17.48, 5.14, -.16, 1.73, "#80664a");
    const mugPoint = { x: -17.46, z: 5.16 };
    yardProp(outdoors, "mug", mugPoint.x, mugPoint.z, {
      id: "yardMug", y: tavernBench.position.y + .816, collect: true, turn: .45,
    });
    yardProp(outdoors, "pail", -18.3, 5.70, { collision: .22, turn: .68 });
    yardProp(outdoors, "crate", -18.4, -4.85, { collision: .32, turn: .25 });
    yardProp(outdoors, "sack", -12.56, 4.37, { size: 1.16, turn: -.14, collision: .24 });
    yardProp(outdoors, "pail", -12.48, -5.57, { collision: .23, turn: -.2 });
    const lx = -15.85;
    const lz = 4.2;
    letter.position.set(lx, ground(lx, lz), lz);
    box(letter, 0, .38, 0, .49, .75, .41, "#9d7347");
    const envelope = Things.model("letter");
    envelope.position.set(.02, .77, 0);
    envelope.rotation.y = .3;
    letter.add(envelope);
    outdoors.add(letter);
    letter.visible = false;
    inspectTarget("cargoLetter", Things.name("letter"), envelope, undefined, lx, lz, letter.position.y + .85);
    const station = building(-5, -10.6, 5.75, 4.8, "#c1ad8a", "#606e65", "КОНТОРА", "Почтовая контора", .22, { style: "post", h: 2.58, slope: .36 });
    layRooms(station, [
      ["Почтовый зал", [-2.88, 2.88, .22, 2.42]],
      ["Сортировочная", [-2.88, 2.88, -2.42, .22]],
    ]);
    partition(station, "x", .22, -2.86, 2.86, .04);
    chairAt(station, 2.17, 1.27, .18);
    furniture(station, 1.58, -.90, 1.49, .88, "#765b3d");
    prop(station.group, { id: "ledger", type: "ledger", x: 1.48, y: .97, z: -.87, house: station });
    furniture(station, -1.76, -.92, .91, .75, "#826445");
    prop(station.group, { id: "postBook", type: "postBook", x: -1.76, y: .97, z: -.92, house: station });
    cabinet(station, -.06, -2.04, 1.48, 4);
    prop(station.group, { id: "postShelf", type: "slip", x: .34, y: 1.44, z: -1.81, house: station, turn: .18, collect: true });
    prop(station.group, { type: "lamp", x: 1.96, y: .97, z: -1.12, house: station });
    coverFloor(station, .1, 1.22, 1.39, 1.36, "#7b775d");
    const cottage = building(-15.9, -8.3, 5.75, 5.9, "#a68373", "#695c50", "", "Дом садовницы", -.31, { style: "cottage", h: 2.29, slope: .42, door: .25, extension: [-1, .87, 1.64] });
    layRooms(cottage, [
      ["Жилая комната", [-2.87, 2.87, -.69, 2.97]],
      ["Спальня садовницы", [-2.87, 2.87, -2.97, -.69]],
    ]);
    partition(cottage, "x", -.69, -2.86, 2.86, .10);
    furniture(cottage, -1.68, .21, 1.15, .83, "#805d41");
    bedstead(cottage, 1.58, -1.96, 1.03, "#8e645d");
    chest(cottage, -1.40, -2.49, .96);
    cabinet(cottage, -2.54, -1.63, .51, 3);
    coverFloor(cottage, .27, -1.89, 1.28, 1.64, "#827456");
    chairAt(cottage, -1.63, .97, -.18);
    prop(cottage.group, { type: "mug", x: -1.65, y: .97, z: .28, house: cottage, turn: .39 });
    furniture(cottage, .22, -2.54, .62, .46, "#725640");
    prop(cottage.group, { type: "lamp", x: .23, y: .97, z: -2.56, house: cottage, size: .77 });
    roomLight(cottage, .22, 1.47, -2.52, 7);
    roomLight(cottage, 2.2, 1.21, .29, 8);

    const stove = new Group();
    stove.position.set(2.28, 0, .26);
    cottage.group.add(stove);
    box(stove, 0, .52, 0, .63, .65, .49, "#494941");
    box(stove, 0, .862, 0, .69, .071, .54, "#514e45");
    box(stove, 0, .56, .255, .36, .34, .067, "#393d36");
    box(stove, .14, .577, .30, .11, .049, .045, "#82715b");
    box(stove, -.19, 1.12, -.13, .12, .51, .12, "#595146");
    const pot = new Mesh(new THREE.CylinderGeometry(.136, .103, .134, 12), material("#5a635b"));
    pot.position.set(.13, .959, .057);
    pot.castShadow = true;
    stove.add(pot);
    box(stove, .13, 1.046, .057, .045, .031, .060, "#76634a");
    cottage.fixtures.push([2.28, .26, .63, .50]);
    flagstones(cottage, 2.23, .36, 1.06, 1.31);

    const boots = new Group();
    boots.position.set(-1.19, .20, 2.20);
    cottage.group.add(boots);
    for (const [x, z, turn] of [[-.105, .02, .10], [.11, -.057, -.22]]) {
      const boot = new Group();
      boot.position.set(x, 0, z);
      boot.rotation.y = turn;
      box(boot, 0, .054, .095, .147, .093, .296, "#645047");
      box(boot, 0, .023, .10, .152, .026, .304, "#494139");
      box(boot, 0, .152, -.018, .130, .243, .145, "#695245");
      box(boot, 0, .276, -.018, .104, .016, .113, "#3d382f");
      boots.add(boot);
    }
    coverFloor(cottage, -.25, .97, 1.5, 1.1, "#777959");
    const chair = new Group();
    chair.position.set(-1.41, 0, .76);
    cottage.group.add(chair);
    for (const x of [-.17, .17]) for (const z of [-.17, .17]) {
      box(chair, x, .32, z, .057, .32, .057, "#795940", "wood");
    }
    box(chair, 0, .47, 0, .46, .10, .45, "#856449", "wood");
    box(chair, -.20, .65, 0, .09, .43, .45, "#856449", "wood");
    box(chair, .01, .53, .02, .35, .033, .31, "#c2a678").rotation.y = -.22;
    cottage.fixtures.push([-1.41, .76, .46, .45]);
    observePlace("cottageMending", "Шитьё на стуле", cottage, -1.41, .76, .65);
    prop(cottage.group, { type: "pail", x: 1.77, y: .20, z: 1.10, house: cottage, turn: .35 });

    const lineX = -19.0, lineZ = -5.75;
    for (const x of [lineX - 1.12, lineX + 1.12]) {
      box(outdoors, x, ground(x, lineZ) + .89, lineZ, .10, 1.78, .10, "#75624a", "wood");
      obstacles.push({ x, z: lineZ, radius: .12 });
    }
    const laundryY = ground(lineX, lineZ) + 1.65;
    box(outdoors, lineX, laundryY, lineZ, 2.24, .024, .026, "#655747").rotation.z = -.035;
    for (const [offset, width, length, color] of [
      [-.63, .49, .63, "#c8b897"], [.02, .50, .47, "#8e9386"], [.57, .36, .51, "#9d7f6d"]
    ]) {
      box(outdoors, lineX + offset, laundryY - length / 2, lineZ, width, length, .027, color).rotation.z = offset * .08;
    }
    const garden = new Group();
    const gardenX = -18.15;
    outdoors.add(garden);
    for (let i = 0; i < 4; i++) {
      const x = gardenX - 1.54 + i * .82;
      const z = -3.2;
      box(garden, x - gardenX, ground(x, z) - ground(gardenX, -2.65) + .04, z + 2.65, .51, .08, 2.4, "#8d7550");
      for (let j = -4; j <= 4; j++) {
        if ((i * 3 + j + 4) % 7 === 0) continue;
        const gx = x + Math.sin(i * 3 + j) * .12;
        const gz = z + j * .25;
        const y = ground(gx, gz);
        const size = .16 + .07 * Math.cos(i * 8 + j);
        scatter(crownShape, i < 2 ? "#839153" : "#6f824e", gx, y + .13, gz, size, .18, size, j);
        if (i === 3 && j > -2) scatter(bloom, "#c78a48", gx, y + .24, gz, .08, .036, .081, i + j);
      }
    }
    garden.position.set(gardenX, ground(gardenX, -2.65), -2.65);
    observePlace("garden", "Пустая грядка", undefined, gardenX, -2.65, garden.position.y + .35);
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
    prop(outdoors, { type: "rope", x: 4.65, y: height(4.65, 6.24) + .02, z: 6.24 });
    observePlace("dockRope", "Швартов на причале", undefined, 4.65, 6.24, height(4.65, 6.24) + .22);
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
    const cairn = new Group();
    cairn.position.set(cairnX, ground(cairnX, cairnZ), cairnZ);
    outdoors.add(cairn);
    for (let i = 0; i < 4; i++) {
      const size = .81 - i * .14;
      const stone = new Mesh(stoneShape, material("#a09881"));
      stone.position.set(0, .15 + i * .23, 0);
      stone.scale.set(size, .24 - i * .015, size * .80);
      stone.rotation.y = i;
      stone.castShadow = true;
      cairn.add(stone);
    }
    observePlace("hill", "Камни на холме", undefined, cairnX, cairnZ, cairn.position.y + .65);
    const watchX = 21.67;
    const watchZ = -13.1;
    const watchGround = ground(watchX, watchZ);
    scatter(stoneShape, "#777363", watchX, watchGround + .06, watchZ, .49, .19, .40, .25);
    prop(outdoors, { id: "watch", type: "watch", x: watchX, y: watchGround + .18, z: watchZ, collect: true });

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
      if (roadAt(x, z) || obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + .45)) continue;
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
      const zone = district(x, z)?.id;
      const patch = Math.sin(x * .74 + Math.cos(z * .31)) * Math.cos(z * .52 - x * .26);
      const reeds = bank(x, z) < 4.65 && !bridgeside(x, z) && !dockside(x, z);
      if ((patch > .25 && zone) || reeds) {
        const colors = reeds ? ["#788054", "#96976a"] : zone === "moor" ? ["#74614f", "#92795c"]
          : zone === "mill" ? ["#b2a46d", "#8c875b"] : ["#78894f", "#acaa70"];
        for (let tuft = 0; tuft < 4; tuft++) {
          const angle = i * 2.4 + tuft * 1.7;
          const radius = .22 + tuft * .17;
          const gx = x + Math.cos(angle) * radius;
          const gz = z + Math.sin(angle) * radius;
          if (insideHouse(gx, gz) || dockside(gx, gz) || roadAt(gx, gz)) continue;
          const size = (reeds ? .44 : .22) + .13 * Math.sin(i + tuft);
          const base = ground(gx, gz);
          scatter(grass, colors[tuft % colors.length], gx, base + size * .44, gz, .07, size, .065, angle, details);
          if (reeds && tuft === 0) scatter(bloom, "#725a44", gx, base + size * .90, gz, .059, .16, .055, angle, details);
        }
      }
      if (i % 21 === 0 && bank(x, z) > 5 && !zone && (Math.abs(x) > 28 || Math.abs(z) > 21)) {
        tree(x, z, 1.1 + random() * 1.8, random() > .72, details, collisions);
      }
    }
  }

  function streamAround(x, z, visibleRadius = 27) {
    visibleRadius = Math.max(27, visibleRadius);
    for (const { group, x: sx, z: sz, radius } of zones) {
      group.visible = Math.hypot(x - sx, z - sz) < visibleRadius + radius;
    }
    for (const house of houses) {
      house.near = Math.hypot(x - house.x, z - house.z) < visibleRadius + 10;
      house.group.visible = activeInterior ? house === activeInterior : house.near;
    }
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

  function person(id, x, z, label, heading, route, parent = outdoors) {
    const figure = Figures.create(id, material, box);
    const { body } = figure;
    body.name = id;
    body.position.set(x, ground(x, z), z);
    body.rotation.y = heading;
    (label ? parent : scene).add(body);
    if (label) {
      const target = { id, label, x, y: ground(x, z) + 1.65, z, person: true };
      targets.push(target);
      Object.assign(figure, { target, route, home: [x, z], heading, collision: { x, z, radius: .3 } });
      residents.push(figure);
    }
    return figure;
  }

  function zoneAt(districtId) {
    const place = districts.find(site => site.id === districtId);
    const group = new Group();
    group.name = districtId;
    outdoors.add(group);
    zones.push({ ...place, group });
    return group;
  }

  function buildOutlyingDistricts() {
    const moor = zoneAt("moor");
    const moorDetails = new Map();
    const scaleOffice = building(-23.3, -54.6, 6.4, 4.7, "#8e8477", "#625954", "", "Весовая Бринтона", -.28, { style: "scale", h: 2.32, slope: .24, door: -.25 });
    layRooms(scaleOffice, [
      ["Помещение весовщика", [-3.2, 3.2, .40, 2.36]],
      ["Конторка весовой", [-3.2, 3.2, -2.36, .40]],
    ]);
    partition(scaleOffice, "x", .40, -3.18, 3.18, -.07);
    flagstones(scaleOffice, 0, 1.40, 6.10, 1.75);
    chairAt(scaleOffice, 1.98, 1.51, 1.57);
    furniture(scaleOffice, 1.60, -.62, 1.65, .92, "#665146");
    prop(scaleOffice.group, { id: "scaleBook", type: "scaleBook", x: 1.63, y: .97, z: -.61, house: scaleOffice });
    cabinet(scaleOffice, -1.21, -1.98, 1.72, 3);
    furniture(scaleOffice, -1.60, -.38, 1.38, .68, "#685243");
    const weights = new Group();
    weights.position.set(-1.62, .97, -.42);
    scaleOffice.group.add(weights);
    for (let i = 0; i < 3; i++) {
      const size = .30 - i * .065;
      box(weights, -.34 + i * .34, size / 2, 0, size, size, size, "#505651");
    }
    interiorTarget(scaleOffice, "tareWeights", "Гири весовой", -1.62, 1.24, -.42, weights);
    prop(scaleOffice.group, { type: "mug", x: -.99, y: .97, z: -.39, house: scaleOffice });
    person("mara", -19.1, -51.7, "Поговорить с Марой", -.6, [-20.3, -48.9], moor);
    for (let i = 0; i < 24; i++) {
      if (i === 6 || i === 7 || i === 15 || i === 20) continue;
      const x = -32 + i * .56;
      const z = -49.5 + Math.sin(i * .49) * .48;
      const y = ground(x, z);
      const stone = new Mesh(stoneShape, material(i % 3 ? "#726b5d" : "#908471"));
      stone.position.set(x, y + .24, z);
      stone.scale.set(.49, .43 + .12 * Math.sin(i * 3.9), .31);
      stone.rotation.y = i * 1.12;
      stone.castShadow = true;
      moor.add(stone);
      obstacles.push({ x, z, radius: .3 });
    }
    const peatX = -29.8;
    const peatZ = -56.2;
    const peatY = ground(peatX, peatZ);
    const peatPile = new Group();
    peatPile.position.set(peatX, peatY, peatZ);
    moor.add(peatPile);
    for (let i = 0; i < 15; i++) {
      const x = peatX + (i % 5 - 2) * .36;
      const z = peatZ + (Math.floor(i / 5) - 1) * .40;
      box(peatPile, x - peatX, ground(x, z) - peatY + .15 + (i % 3) * .055, z - peatZ, .32, .24, .38, i % 4 ? "#5d4c3e" : "#6f5848");
    }
    observePlace("peat", "Сырые брикеты", undefined, peatX, peatZ, peatY + .33);
    for (const { x, z, rx, rz } of peatHollows) {
      for (let i = 0; i < 21; i++) {
        const angle = i * 2.4;
        const gx = x + Math.cos(angle) * (rx + random() * .28);
        const gz = z + Math.sin(angle) * (rz + random() * .28);
        const size = .19 + random() * .37;
        scatter(grass, i % 2 ? "#89825d" : "#746c4e", gx, ground(gx, gz) + size * .29, gz,
          .043, size, .043, angle, moorDetails);
      }
    }
    const barrowX = -25.8;
    const barrowZ = -51.1;
    const barrowY = ground(barrowX, barrowZ);
    const barrow = new Group();
    barrow.position.set(barrowX, barrowY, barrowZ);
    moor.add(barrow);
    box(barrow, 0, .31, 0, .57, .15, .81, "#71553e", "wood").rotation.x = -.13;
    for (const side of [-1, 1]) {
      box(barrow, .23 * side, .26, .18, .06, .07, 1.23, "#644c39", "wood");
    }
    const wheel = new Mesh(new THREE.CylinderGeometry(.21, .21, .12, 9), material("#5b4e40"));
    barrow.add(wheel);
    wheel.rotation.z = Math.PI * .5;
    wheel.position.set(0, .19, -.43);
    obstacles.push({ x: barrowX, z: barrowZ, radius: .38 });
    for (const [x, z, lean] of [[-25.4, -56.75, -.21], [-25.7, -56.68, -.35]]) {
      const y = ground(x, z);
      box(moor, x, y + .58, z, .055, 1.10, .061, "#856342", "wood").rotation.z = lean;
      box(moor, x + .10, y + .10, z, .22, .29, .052, "#5a5348").rotation.z = lean;
    }
    flushDecorations(moor, moorDetails);

    const fields = zoneAt("mill");
    const cropDetails = new Map();
    const store = building(44.2, 20.5, 6.5, 5.3, "#a0947b", "#6a6255", "", "Кроуфордский амбар", .24, { style: "barn", h: 3.15, slope: .43, door: .2, extension: [1, 1.26, 2.05] });
    layRooms(store, [
      ["Приёмная амбара", [-3.25, 3.25, .48, 2.68]],
      ["Кладовая амбара", [-3.25, 3.25, -2.68, .48]],
    ]);
    partition(store, "x", .48, -3.23, 3.23, -.28);
    flagstones(store, 0, 1.61, 6.18, 1.85);
    yardCrates(store, 1.83, 1.57);
    furniture(store, -1.32, -.91, 1.57, .81, "#746052");
    prop(store.group, { id: "millReceipt", type: "receipt", x: -1.32, y: .97, z: -.91, house: store, collect: true });
    cabinet(store, -.06, -2.3, 1.48, 3);
    const sacks = new Group();
    sacks.position.set(2.08, .19, -1.38);
    store.group.add(sacks);
    for (let i = 0; i < 7; i++) {
      const sack = Things.model("sack");
      sack.position.set(-.50 + (i % 3) * .45, Math.floor(i / 3) * .31, Math.sin(i * 2) * .11);
      sack.rotation.set(0, i * .5, Math.sin(i) * .11);
      sacks.add(sack);
      if (i > 3) box(sacks, sack.position.x, sack.position.y + .28, sack.position.z + .24, .21, .026, .035, "#5e7691");
    }
    store.fixtures.push([2.02, -1.43, 1.56, .84]);
    observePlace("grainSacks", "Мешки у стены", store, 2.08, -1.38, .88);
    prop(store.group, { id: "spareHammer", type: "hammer", x: -.95, y: .97, z: -.65, house: store, collect: true });
    person("elias", 41.5, 15.4, "Поговорить с Элиасом", -.5, [38.4, 17], fields);
    const millX = 49.8;
    const millZ = 23.6;
    const millY = ground(millX, millZ);
    const mill = new Group();
    mill.position.set(millX, millY, millZ);
    fields.add(mill);
    landmarks.push({ x: millX, z: millZ });
    const tower = new Mesh(new THREE.CylinderGeometry(1.0, 1.55, 5.4, 10), material("#a49b84", "brick"));
    tower.position.y = 2.7;
    tower.castShadow = true;
    mill.add(tower);
    const roof = new Mesh(new THREE.ConeGeometry(1.25, 1.44, 10), material("#504d45", "slate"));
    roof.position.y = 5.9;
    roof.castShadow = true;
    mill.add(roof);
    millView = [tower, roof];
    millSight.min.set(millX - 1.17, millY + .15, millZ - 1.17);
    millSight.max.set(millX + 1.17, millY + 6.52, millZ + 1.17);
    const millGround = Math.min(...[-1.3, 0, 1.3].flatMap(x => [-1.3, 0, 1.3]
      .map(z => ground(millX + x, millZ + z) - millY))) - .22;
    const foot = new Mesh(new THREE.CylinderGeometry(1.59, 1.64, .18 - millGround, 10), material("#877968"));
    foot.position.y = (.18 + millGround) / 2;
    foot.castShadow = foot.receiveShadow = true;
    mill.add(foot);
    millSails = new Group();
    millSails.position.set(0, 4.4, 1.31);
    mill.add(millSails);
    millView.push(millSails);
    for (let i = 0; i < 4; i++) {
      const vane = new Group();
      vane.rotation.z = Math.PI * i / 2;
      millSails.add(vane);
      box(vane, 0, 1.52, 0, .13, 3.12, .17, "#655142", "wood");
      box(vane, -.27, 1.94, -.025, .48, 1.8, .055, "#b0a48a");
      for (let y = 1.07; y < 2.85; y += .28) box(vane, -.26, y, .025, .51, .039, .05, "#8b785f");
    }
    obstacles.push({ x: millX, z: millZ, radius: 1.52 });
    observePlace("mill", "Крылья мельницы", undefined, 49, 25.2, ground(49, 25.2) + .75);
    for (let i = 0; i < 8; i++) {
      const x = 35.6 + i * .82;
      const z = 24.9 + i * .22;
      const y = ground(x, z);
      const post = box(fields, x, y + .37, z, .14, .74, .15, "#695a48", "wood");
      post.rotation.z = i === 3 ? -.38 : i === 6 ? .24 : .035;
      if (i % 3 !== 2) box(fields, x + .36, y + .40, z + .10, .83, .11, .10, "#897359", "wood");
    }
    for (let row = 0; row < 7; row++) {
      for (let i = 0; i < 20; i++) {
        if (random() < .18) continue;
        const x = 33.9 + row * .57 + random() * .32 + i * .12;
        const z = 26.8 + i * .36 + random() * .31;
        const height = .14 + random() * .24;
        scatter(grass, i % 3 ? "#9d8750" : "#bd9e58", x, ground(x, z) + height * .38, z,
          .072, height, .058, i, cropDetails);
      }
    }
    for (const [x, z] of [[37.4,29.3],[40.6,32.2],[42.2,28.5]]) {
      const y = ground(x, z);
      scatter(crownShape, "#a68b51", x, y + .25, z, .55, .50, .47, x, cropDetails);
      scatter(crownShape, "#b49a5e", x + .06, y + .54, z - .07, .37, .34, .35, z, cropDetails);
    }
    const ladderX = 46.3, ladderZ = 23.8;
    const ladder = new Group();
    ladder.position.set(ladderX, ground(ladderX, ladderZ), ladderZ);
    ladder.rotation.z = -.28;
    fields.add(ladder);
    for (const side of [-1, 1]) box(ladder, side * .24, .94, 0, .08, 1.92, .08, "#7b6951", "wood");
    for (let i = 0; i < 6; i++) box(ladder, 0, .22 + i * .28, 0, .49, .064, .067, "#876f52", "wood");
    Surfaces.batch(ladder);
    obstacles.push({ x: ladderX, z: ladderZ, radius: .27 });
    workYards(moor, fields);
    const ivy = person("ivy", -26.36, -52.43, "Поговорить с Айви", -.52, [-24.74, -53.06], moor);
    const load = new Group();
    ivy.load = load;
    load.position.set(0, .86, .27);
    ivy.body.add(load);
    for (let i = 0; i < 3; i++) box(load, -.15 + i * .15, .043, 0, .145, .15, .25, i % 2 ? "#645241" : "#795e48");
    load.visible = false;
    const will = person("will", 44.16, 25.56, "Поговорить с Уиллом", .22, [44.36, 27.1], fields);
    const tool = Things.model("hammer");
    tool.position.set(0, -.41, .085);
    tool.rotation.z = Math.PI / 2;
    will.arms[1].add(tool);
    flushDecorations(fields, cropDetails);
  }

  function newValleyStops() {
    const groups = new Map(stops.slice(3).map(place => {
      const group = new Group();
      group.name = place.id;
      outdoors.add(group);
      zones.push({ ...place, group });
      return [place.id, group];
    }));
    const masonry = new Map();
    const gate = groups.get("southGate");
    for (let i = 0; i < 38; i++) {
      if (i > 12 && i < 18 || i === 27) continue;
      const x = -30.4 + i * .53, z = 13.45 + Math.sin(i * .15) * 1.15;
      const y = ground(x, z);
      for (let j = 0; j < (i % 5 === 2 ? 2 : 3); j++) {
        scatter(stoneShape, j % 2 ? "#998f79" : "#776e60", x + Math.sin(i + j) * .09,
          y + .17 + j * .23, z, .49, .37 - j * .055, .39, i * .58 + j, masonry);
      }
      obstacles.push({ x, z, radius: .26 });
    }
    for (const [x, z, size] of [[-25,18.4,2.7],[-24.5,15.6,2.2],[-29,11.3,2.65],[-16.1,14.4,2.6],[-15,20.8,2.45],[-19.0,12.85,1.8]]) {
      tree(x, z, size, true, masonry);
    }
    flushDecorations(gate, masonry);
    const threshold = new Group();
    threshold.position.set(-22.8, ground(-22.8, 15.1), 15.1);
    threshold.rotation.y = .32;
    gate.add(threshold);
    for (const x of [-1.44, 1.44]) {
      box(threshold, x, .65, 0, .63, 1.47, .57, "#91866e", "brick");
      box(threshold, x, 1.42, 0, .76, .13, .70, "#746b5c", "brick");
    }
    box(threshold, -1.05, .73, .04, .068, 1.05, .15, "#695245", "wood").rotation.z = -.18;
    observePlace("southGate", "Южная застава", undefined, -22.32, 16.8, ground(-22.32, 16.8) + .47);
    Surfaces.batch(threshold);
    const roadside = new Group();
    roadside.userData.minDetail = 2;
    gate.add(roadside);
    for (const [x, z, turn] of [[-25.3,17.92,.1],[-20.0,15.2,.39],[-17.18,20.8,-.25],[-25.2,21.5,1.05]]) {
      yardProp(roadside, "sack", x, z, { size: .96, turn });
      yardProp(roadside, "crate", x + .56, z - .43, { size: .75, turn: turn + .2 });
    }

    const east = groups.get("chalk");
    const chalk = new Map();
    for (let i = 0; i < 54; i++) {
      const a = .22 + i * .063;
      const x = 28.9 + Math.cos(a) * (4.8 + random() * 1.90);
      const z = -23.6 + Math.sin(a) * (4.05 + random() * 1.9);
      let y = ground(x, z);
      const scale = .42 + random() * .95;
      if (roadAt(x, z)) continue;
      for (let j = 0; j < (i % 3 ? 2 : 3); j++) {
        scatter(stoneShape, ["#b5ab91", "#d0c0a3", "#a29881"][(i + j) % 3],
          x + Math.sin(i) * j * .17, y + scale * (.19 + j * .31), z,
          scale * 1.24, scale * (.41 - j * .03), scale * .74, a + .15 * j, chalk);
      }
      if (scale > .82) obstacles.push({ x, z, radius: scale * .35 });
    }
    const quarryTable = workbench(east, 28.7, -25.45, .34, 1.57, "#80725c");
    yardProp(east, "lamp", 28.67, -25.41, { y: quarryTable.position.y + .83, turn: .18 });
    yardProp(east, "crate", 27.1, -25.65, { collision: .30, turn: -.18 });
    observePlace("chalk", "Меловая выработка", undefined, 29.8, -24.4, ground(29.8,-24.4) + .57);
    flushDecorations(east, chalk);

    const rail = groups.get("railCut");
    for (const [i, [x, z]] of railway.entries()) {
      const y = ground(x, z);
      box(rail, x, y + .028, z, .24, .12, 1.69, i % 4 ? "#5d5145" : "#77664e", "wood");
      if (i === railway.length - 1) continue;
      const [nextX, nextZ] = railway[i + 1];
      for (const offset of [-.50, .50]) {
        const y1 = ground(x, z + offset);
        const y2 = ground(nextX, nextZ + offset);
        const track = box(rail, (x + nextX) / 2, (y1 + y2) / 2 + .12, (z + nextZ) / 2 + offset,
          .695, .057, .065, "#555d56");
        track.rotation.z = Math.atan2(y2 - y1, .65);
        track.rotation.y = -Math.atan2(nextZ - z, .65);
      }
    }
    Surfaces.batch(rail);
    const signals = building(39.1, -31.4, 4.0, 3.6, "#a68d76", "#565d56", "", "Сигнальная будка", -.33,
      { style: "post", h: 2.45, slope: .26, door: .12 });
    furniture(signals, -1.02, -.63, 1.0, .52, "#786459");
    prop(signals.group, { type: "lamp", x: -.79, y: .97, z: -.64, house: signals });
    prop(signals.group, { id: "railMemo", type: "letter", label: "Записка путейца", x: -1.16, y: .97, z: -.67,
      house: signals, turn: .39 });
    observePlace("railCut", "Сигнальный пост", undefined, 37.6, -27.7, ground(37.6,-27.7) + .35);
    const marker = new Group();
    marker.position.set(33.8, ground(33.8, -24.9), -24.9);
    rail.add(marker);
    box(marker, 0, .54, 0, .09, 1.09, .09, "#584f43", "wood");
    prop(marker, { type: "lamp", x: 0, y: 1.02, z: 0, size: .95 });
    railLamp = new Group();
    const red = new THREE.MeshBasicMaterial({ color: "#e4a661" });
    const pane = new Mesh(new THREE.SphereGeometry(.062, 10, 7), red);
    pane.position.y = 1.215;
    railLamp.add(pane);
    const light = new THREE.PointLight("#ef9e55", 10, 3.4);
    light.position.y = 1.21;
    railLamp.add(light);
    marker.add(railLamp);
    person("ruth", 38.05, -27.3, "Поговорить с Рут", -.6, [39.0, -26.0], rail);

    const bank = groups.get("willowBank");
    const brush = new Map();
    for (const [x, z, scale] of [[-6.1,23.1,2.78],[-3.9,24.5,2.28],[-1.95,29.3,2.12],[-4.7,28.75,2.61],[-7.6,26.2,2.34],[-2.9,21.5,2.30]]) {
      willow(x, z, scale, brush);
    }
    for (let i = 0; i < 49; i++) {
      const x = -7.5 + random() * 7.0;
      const z = 23.7 + random() * 7.4;
      if (roadAt(x, z)) continue;
      scatter(grass, i % 2 ? "#83875b" : "#9b996d", x, ground(x, z) + .34, z, .094, .68, .091, i, brush);
    }
    flushDecorations(bank, brush);
    const bench = workbench(bank, -2.6, 25.13, -.28, 1.22, "#69604a");
    yardProp(bank, "knife", -2.53, 25.12, { id: "boatKnife", y: bench.position.y + .815, collect: true, turn: .42 });
    yardProp(bank, "pail", -1.66, 26.65, { collision: .20, turn: .07 });
    dryingNet(bank, -1.04, 24.36);
    observePlace("willowBank", "Ивовый берег", undefined, -3.1, 26.85, ground(-3.1, 26.85) + .26);
    const littleShed = building(-12.2, -22.6, 4.3, 3.7, "#867767", "#655b4e", "", "Садовый домик", .37,
      { style: "cottage", h: 2.14, slope: .36, door: -.25 });
    cabinet(littleShed, -1.62, -.82, .60, 2);
    furniture(littleShed, 1.16, -.89, 1.10, .63, "#76634a");
    yardProp(outdoors, "sack", -13.1, -19.58, { collision: .24, turn: -.48 });
    person("beth", -7.26, -18.9, "Поговорить с Бет", -.42, [-11.4, -18.4]);
    const repairs = new Group();
    repairs.visible = false;
    outdoors.add(repairs);
    repairedFence = repairs;
    for (let i = 0; i < 4; i++) {
      const x = 43.1 + (i % 2) * 1.1;
      const z = 27.9 + Math.floor(i / 2) * .23;
      const y = ground(x, z);
      box(repairs, x, y + .39, z, 1.32, .088, .09, i % 3 ? "#957851" : "#ad9470", "wood")
        .rotation.y = -.18;
    }
  }

  paths();
  bridges.forEach(bridge);
  dressVillage();
  const player = person("player", start.x, start.z, null, Math.PI);
  person("ada", -10.2, 4.95, "Поговорить с Адой", .6, [-12.4, 4.65]);
  person("tom", .1, 6.6, "Поговорить с Томом", -.9, [2.4, 5.5]);
  person("nell", -16.65, -2.98, "Поговорить с Нелл", .29, [-16.75, -4.9]);
  buildOutlyingDistricts();
  roadsideStops();
  newValleyStops();
  for (const material of [groundMaterial, roadMaterial]) maskRoomFloors(material);
  for (const house of houses) {
    for (const group of [house.group, house.exterior, house.shell, house.foundation]) Surfaces.batch(group);
  }
  const staticCells = new Map();
  for (const mesh of outdoors.children) {
    if (!mesh.isMesh || mesh.material.vertexColors) continue;
    const key = chunkKey(mesh.position.x, mesh.position.z);
    if (!staticCells.has(key)) staticCells.set(key, []);
    staticCells.get(key).push(mesh);
  }
  for (const pieces of staticCells.values()) Surfaces.batch(outdoors, pieces);
  flushDecorations(outdoors, decorations);
  decorations.clear();

  const collectibleProps = targets.filter(target => target.collect);

  function interiors(active) {
    activeInterior = active;
    outdoors.visible = !active;
    scene.background = active ? interiorSky : exteriorSky;
    for (const house of houses) {
      house.group.visible = active ? house === active : house.near;
      house.exterior.visible = house !== active;
      house.shell.visible = house === active;
      for (const light of house.lamps) light.visible = house === active;
      house.foundation.visible = !active;
    }
  }

  function revealPlayer(camera, player) {
    camera.getWorldDirection(sightDirection);
    let changed = false;
    function frameRoom(house, outside = false) {
      const dx = house.cos * sightDirection.x - house.sin * sightDirection.z;
      const dz = house.sin * sightDirection.x + house.cos * sightDirection.z;
      for (const { wall, axis, side } of house.innerWalls) {
        const far = !outside && side * (axis === "x" ? dx : dz) > .12;
        if (wall.visible !== far) {
          wall.visible = far;
          changed = true;
        }
      }
    }
    if (activeInterior) {
      frameRoom(activeInterior);
      return changed;
    }
    function obscures(bounds) {
      sightline.origin.copy(sightEnd).addScaledVector(sightline.direction, -51);
      return bounds.some(bound => sightline.intersectBox(bound, sightHit)
        && sightline.origin.distanceToSquared(sightHit) < 51 ** 2);
    }
    for (const house of houses) {
      if (!house.group.visible) continue;
      const [px, pz] = houseLocal(house, player.x, player.z);
      sightline.direction.set(house.cos * sightDirection.x - house.sin * sightDirection.z, sightDirection.y,
        house.sin * sightDirection.x + house.cos * sightDirection.z);
      sightEnd.set(px, player.y + .87 - house.y, pz);
      let reveal = obscures(house.cover);
      if (!reveal) {
        sightEnd.y += .55;
        reveal = obscures(house.cover);
      }
      if (reveal) frameRoom(house, true);
      if (house.exterior.visible === reveal) {
        house.exterior.visible = !reveal;
        house.shell.visible = reveal;
        house.foundation.visible = !reveal;
        changed = true;
      }
    }
    if (millSails.parent.parent.visible) {
      sightline.direction.copy(sightDirection);
      sightEnd.copy(player);
      sightEnd.y += .87;
      const reveal = obscures([millSight]);
      if (millSails.visible === reveal) {
        for (const mesh of millView) mesh.visible = !reveal;
        changed = true;
      }
    }
    return changed;
  }

  function consequences(state) {
    const [x, z] = state.cargo === "toldAda" ? [-13.35, 3.9] : [1.73, 7.36];
    cargo.position.set(x, ground(x, z), z);
    cargoCover.visible = state.cargo === "toldTom";
    seedSacks.visible = Boolean(state.seeds);
    for (const target of collectibleProps) {
      target.model.visible = !Things.taken(target.id, state);
    }
    repairedFence.visible = Boolean(state.entries.hammerReturned);
    railLamp.visible = Boolean(state.entries.railWarned);
    const [sx, sz] = state.seeds === "seedsHill" ? [-18.95, -2.05]
      : state.seeds === "seedsOrchard" ? [-8.44, -18.45] : [-15.25, -5.9];
    seedSacks.position.set(sx, ground(sx, sz), sz);
  }

  function faceResident(target, x, z) {
    const figure = residents.find(figure => figure.target === target);
    if (!figure) return;
    figure.body.rotation.y = Math.atan2(x - target.x, z - target.z);
    Figures.pose(figure, 0);
    if (figure.load) figure.load.visible = false;
  }

  function gestureResident(id, phase) {
    const figure = residents.find(person => person.target.id === id);
    if (!figure) return;
    if (phase === null) {
      figure.head.rotation.set(0, 0, 0);
      Figures.pose(figure, 0);
      return;
    }
    const gesture = Math.sin(Math.PI * Math.min(1, phase / .92));
    figure.head.rotation.x = Math.sin(phase * 9.0) * gesture * .10;
    figure.head.rotation.z = gesture * .048;
    figure.arms[1].rotation.x = -gesture * .40;
  }

  function animate(clock, dt, state, paused) {
    flow.value = clock;
    let moved = false;
    windowGlow.emissiveIntensity = .12 + .51 * (1 - Math.max(0, Math.sin((70 + clock * 1.2) * Math.PI / 720)));
    smokeStacks.forEach((smoke, stack) => {
      if (!smoke.parent.visible || !smoke.parent.parent.visible) return;
      smoke.children.forEach((puff, i) => {
        const age = ((clock * .33 + i / smoke.children.length + stack * .28) % 1);
        puff.position.set(age * 1.39 + Math.sin(age * 6 + clock * .28) * age * .28, age * 2.22, age * -.93);
        puff.scale.setScalar(.23 + age * 1.04);
        puff.material.opacity = Math.sin(age * Math.PI) * .165;
      });
      moved = true;
    });
    if (millSails.parent.parent.visible && millSails.visible) {
      millSails.rotation.z = clock * .36;
      moved = true;
    }
    residents.forEach((figure, i) => {
      const { body, legs, arms, target, route, home, heading, collision, load } = figure;
      if (paused || !body.parent.visible) return;
      const settle = () => {
        if (legs[0].rotation.x === 0) return;
        const swing = legs[0].rotation.x * Math.exp(-13 * dt);
        Figures.pose(figure, Math.abs(swing) < .003 ? 0 : swing);
        moved = true;
      };
      if (Math.hypot(body.position.x - state.x, body.position.z - state.z) < 2.3) {
        if (load?.visible) {
          load.visible = false;
          Figures.pose(figure, 0);
          moved = true;
        }
        settle();
        return;
      }
      const phase = (clock + i * 7) % (38 + i * 5);
      const fraction = Math.max(0, Math.min(1, (phase - 12) / 6, (37 - phase) / 6));
      const [rx, rz] = target.id === "tom" && state.cargo === "toldTom" ? [1.85, 6] : route;
      const goalX = THREE.MathUtils.lerp(home[0], rx, fraction);
      const goalZ = THREE.MathUtils.lerp(home[1], rz, fraction);
      const dx = goalX - body.position.x;
      const dz = goalZ - body.position.z;
      const distance = Math.hypot(dx, dz);
      const step = Math.min(distance, dt * .9);
      if (load) load.visible = phase >= 12 && phase < 24;
      if (step < .001) {
        settle();
        if (target.id === "will" && fraction === 0) {
          body.rotation.y = heading;
          arms[1].rotation.x = -.35 - .52 * Math.max(0, Math.sin(clock * 5));
          moved = true;
        }
        if (load) {
          for (const arm of arms) arm.rotation.x = load.visible ? -.87 : 0;
          moved = true;
        }
        return;
      }
      const x = body.position.x + dx / distance * step;
      const z = body.position.z + dz / distance * step;
      if (Math.hypot(x - state.x, z - state.z) < .68) return;
      const y = ground(x, z);
      body.position.set(x, y, z);
      body.rotation.y = Math.atan2(dx, dz);
      Figures.pose(figure, Math.sin(clock * 9) * .36);
      if (load?.visible) for (const arm of arms) arm.rotation.x = -.87;
      target.x = collision.x = x;
      target.z = collision.z = z;
      target.y = y + 1.65;
      moved = true;
    });
    return moved;
  }

  function captureResidents() {
    const poses = residents.map(({ body, legs, arms, load }) => [
      body.position.clone(), body.rotation.y, legs[0].rotation.x, arms.map(arm => arm.rotation.x), load?.visible,
    ]);
    return () => residents.forEach((figure, i) => {
      const { body, target, collision } = figure;
      const [position, heading, stride, arms, load] = poses[i];
      body.position.copy(position);
      body.rotation.y = heading;
      Figures.pose(figure, stride);
      figure.arms.forEach((arm, i) => { arm.rotation.x = arms[i]; });
      if (figure.load) figure.load.visible = load;
      target.x = collision.x = position.x;
      target.z = collision.z = position.z;
      target.y = position.y + 1.65;
    });
  }

  function setSceneryDensity(density, level) {
    grassDensity = density;
    sceneryLevel = level;
    waterDetail.value = level >= 3 ? 2 : level > 0 ? 1 : 0;
    foliageWind.value = level === 3 ? 1 : level === 2 ? .46 : 0;
    outdoors.traverse(mesh => {
      const count = mesh.userData.fullCount;
      if (mesh.userData.minDetail) mesh.visible = sceneryLevel >= mesh.userData.minDetail;
      if (count) {
        mesh.count = Math.max(1, Math.round(count * density));
        mesh.boundingSphere = null;
      }
    });
  }

  function showLetter(visible) {
    if (letter.visible === visible) return false;
    letter.visible = visible;
    return true;
  }

  return { scene, player, targets, height, walkable, insideHouse, interiors, bridgeside, consequences,
    streamAround, animate, faceResident, showLetter, revealPlayer, restorePosition, riverDistance, roomAt, captureResidents, setFoliageFocus, ground, river, roads, railway, houses, housePoint, dockside, bounds, districts, district, stops, stopAt, bridges, crossing, stepSurface, landmarks, setSceneryDensity, layout, start, canReachInside, gestureResident };
})();
