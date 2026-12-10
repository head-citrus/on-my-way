"use strict";

const World = (() => {
  const {
    Group,
    Mesh,
    Color,
    Vector3,
    MathUtils: { clamp, lerp, smoothstep },
  } = THREE;
  const scene = new THREE.Scene();
  const overcast = new Color("#65717a");
  scene.background = overcast;
  scene.fog = new THREE.FogExp2(overcast, 0.0105);
  const outdoors = new Group();
  const sketches = new Group();
  const actorLayer = new Group();
  scene.add(outdoors, sketches, actorLayer);
  const layout = 3;
  const start = { x: -11.7, z: 7.65, yaw: 0.53 };
  const bounds = { minX: -45, maxX: 46, minZ: -45, maxZ: 43 };
  const districts = [
    { id: "lowerCut", name: "Нижний Уступ", x: -10, z: 3, radius: 16 },
    { id: "highBank", name: "Верхняя терраса", x: -23, z: -16, radius: 14 },
    { id: "freight", name: "Товарный двор", x: 16, z: 10, radius: 15 },
  ];
  const stops = [
    { id: "washYard", name: "Прачечный двор", x: -10.6, z: -5.3, radius: 4.7 },
    { id: "lock", name: "Старый шлюз", x: -4.1, z: -18.0, radius: 5.5 },
    { id: "steps", name: "Лестница красильщиков", x: -19, z: -12, radius: 4.0 },
    { id: "carriage", name: "Глухой тупик", x: 21.3, z: -16.9, radius: 6 },
    { id: "reedWalk", name: "Камышовая тропа", x: -4.3, z: 20.5, radius: 6.5 },
  ];
  const river = (z) => 1.8 + Math.sin(z * 0.12) * 0.85 + Math.sin(z * 0.061) * 1.2;
  const halfChannel = 3.28;
  const waterLine = -0.81;
  const bridges = [
    { id: "ironSpan", name: "Чугунный мост", z: 1.6, width: 1.52, style: "iron", reach: 4.4 },
    { id: "lockSpan", name: "Переход у шлюза", z: -18.0, width: 1.08, style: "stone", reach: 4.7 },
    { id: "plankSpan", name: "Рабочий настил", z: 21.4, width: 1.07, style: "wood", reach: 4.45 },
  ].map((span) => ({ ...span, x1: river(span.z) - span.reach, x2: river(span.z) + span.reach }));
  const roads = [
    [
      [
        [-31, 25],
        [-22, 16],
        [-14, 10],
        [-12, 4],
        [-10, -2],
        [-12, -11],
        [-8, -18],
        [-10, -28],
      ],
      1.47,
    ],
    [
      [
        [-17, 7],
        [-13, 5],
        [-8, 3.8],
        [-4.3, 1.6],
        [bridges[0].x1, 1.6],
      ],
      1.14,
    ],
    [
      [
        [bridges[0].x2, 1.6],
        [9, 1.3],
        [13, 2.4],
        [12, 7],
        [10, 11],
        [10, 17],
        [13, 24],
        [16, 36],
      ],
      1.62,
    ],
    [
      [
        [-12, -11],
        [-16.4, -12.1],
        [-19.0, -11.2],
        [-23, -13.7],
        [-26, -19],
        [-31, -29],
      ],
      1.18,
    ],
    [
      [
        [-14, 10],
        [-16, 15],
        [-12, 21],
        [-7, 22.5],
        [bridges[2].x1, 21.4],
      ],
      1.15,
    ],
    [
      [
        [bridges[2].x2, 21.4],
        [10, 22],
        [14, 20],
        [20, 18],
        [31, 22],
        [36, 25],
      ],
      1.1,
    ],
    [
      [
        [-8, -18],
        [bridges[1].x1, -18],
      ],
      1.01,
    ],
    [
      [
        [bridges[1].x2, -18],
        [11, -18.5],
        [18, -17],
        [22, -15],
        [22, -8],
        [17, -3],
        [13, 2.4],
      ],
      1.14,
    ],
    [
      [
        [9, 1.3],
        [8, -2.5],
        [11, -3.3],
        [16, -4.0],
        [18, -8],
        [19, -13],
      ],
      0.93,
    ],
  ];
  const railway = Array.from({ length: 60 }, (_, i) => [23.9 + Math.cos(i * 0.05) * 1.6, -29 + i * 0.92]);
  const houses = [];
  const targets = [];
  const residents = [];
  const landmarks = [
    { x: -8.6, z: -22, kind: "chimney" },
    { x: 22.4, z: -16.5, kind: "waterTank" },
  ];
  const cells = new Map();
  const loaded = new Map();
  let activeInterior = null;
  let interiorLevel = 0;
  let lastRange = "";
  let waterOpen = false;
  let latestState;
  let detail = 1;
  const gaugeMaterial = new THREE.MeshBasicMaterial({ color: "#777061" });
  const chunkSize = 12;
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const trunkForm = new THREE.CylinderGeometry(0.57, 1, 1, 5);
  const leafForm = new THREE.IcosahedronGeometry(1, 0);
  const rockForm = new THREE.DodecahedronGeometry(1, 0);
  const materials = new Map();
  const sight = new Vector3();
  const sightPoint = new Vector3();
  const sightHit = new Vector3();
  const ray = new THREE.Ray();
  const viewPosition = { value: new Vector3() };
  const waterTime = { value: 0 };
  const waterDetail = { value: 1 };

  function randomness(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  const ridge = (x, z, px, pz, rx, rz) => Math.exp(-(((x - px) / rx) ** 2 + ((z - pz) / rz) ** 2));
  function ground(x, z) {
    const bank = Math.abs(x - river(z));
    const gentle = 0.13 + Math.sin(x * 0.2 + z * 0.15) * 0.14 + Math.cos(z * 0.38 - x * 0.06) * 0.09;
    const terrace = smoothstep(-x, 13.9, 22.8) * (1 - smoothstep(z, -13.0, -0.5)) * 2.92;
    const east = smoothstep(x, 21, 37) * (1 - smoothstep(z, -18, 11)) * 2.2;
    const far = ridge(x, z, -32, 29, 13, 12) * 1.35 + ridge(x, z, 37, 32, 13, 11) * 0.84;
    const slope = gentle + terrace + east + far;
    const wall = 1 - smoothstep(Math.abs(z), 17, 26);
    const edge = lerp(1.05, 0.34, wall);
    return lerp(-1.28, slope, smoothstep(bank, halfChannel - edge, halfChannel + 0.23));
  }

  const crossing = (x, z) => bridges.find((span) => Math.abs(z - span.z) < span.width && span.x1 <= x && x <= span.x2);
  const district = (x, z) => districts.find((place) => Math.hypot(x - place.x, z - place.z) < place.radius);
  const stopAt = (x, z) => stops.find((place) => Math.hypot(x - place.x, z - place.z) < place.radius);
  const riverDistance = (x, z) => Math.abs(x - river(z));
  const indexAt = (x, z) => [Math.floor(x / chunkSize), Math.floor(z / chunkSize)];
  const keyAt = (x, z) => indexAt(x, z).join(":");
  const areaKey = (column, row) => column + ":" + row;

  function cell(x, z) {
    const key = keyAt(x, z);
    if (!cells.has(key)) cells.set(key, { site: new Group(), details: new Group(), trees: new Group(), blockers: [] });
    return cells.get(key);
  }

  const yard = (x, z, cx, cz, w, d) => ((x - cx) / w) ** 2 + ((z - cz) / d) ** 2;
  function segmentDistance(x, z, [ax, az], [bx, bz]) {
    const dx = bx - ax,
      dz = bz - az;
    const portion = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(x - ax - dx * portion, z - az - dz * portion);
  }
  const streetBuckets = new Map();
  for (const [points, width] of roads) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const reach = width * 1.16;
      const [left, top] = indexAt(Math.min(a[0], b[0]) - reach, Math.min(a[1], b[1]) - reach);
      const [right, bottom] = indexAt(Math.max(a[0], b[0]) + reach, Math.max(a[1], b[1]) + reach);
      for (let row = top; row <= bottom; row++)
        for (let col = left; col <= right; col++) {
          const key = areaKey(col, row);
          if (!streetBuckets.has(key)) streetBuckets.set(key, []);
          streetBuckets.get(key).push([a, b, width]);
        }
    }
  }
  const emptyStreet = [];
  function paving(x, z) {
    let edge = Math.min(
      yard(x, z, -12.7, 5.3, 6.0, 4.2),
      yard(x, z, -8.6, -7.2, 4.7, 4.3),
      yard(x, z, 13.4, 10.1, 7.1, 4.8),
      yard(x, z, 13.3, -4.25, 4.4, 2.9)
    );
    const quay = Math.abs(Math.abs(x - river(z)) - 4.32);
    if (Math.abs(z) <= 17.5) edge = Math.min(edge, (quay / 1.03) ** 2);
    for (const [a, b, width] of streetBuckets.get(keyAt(x, z)) ?? emptyStreet) {
      edge = Math.min(edge, (segmentDistance(x, z, a, b) / width) ** 2);
    }
    return 1 - smoothstep(edge, 0.54, 1.32);
  }

  function material(color, surface) {
    const key = color + (surface || "");
    if (!materials.has(key)) {
      materials.set(
        key,
        new THREE.MeshStandardMaterial({ color, map: surface ? Surfaces.texture(surface) : null, roughness: 0.88 })
      );
    }
    return materials.get(key);
  }

  function part(group, x, y, z, w, h, d, color, surface, form = cube) {
    const piece = new Mesh(form, material(color, surface));
    piece.position.set(x, y, z);
    piece.scale.set(w, h, d);
    piece.castShadow = true;
    piece.receiveShadow = true;
    group.add(piece);
    return piece;
  }

  function siteBox(x, z, w, h, d, color, surface, turn = 0, collision = false, offset = 0) {
    const plot = cell(x, z);
    const piece = part(plot.site, x, ground(x, z) + h / 2 + offset, z, w, h, d, color, surface);
    piece.rotation.y = turn;
    if (collision) plot.blockers.push({ x, z, w, d, cos: Math.cos(turn), sin: Math.sin(turn) });
    return piece;
  }

  const groundMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, map: Surfaces.texture("land") });
  groundMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float pavement; varying float street;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nstreet = pavement;");
    shader.fragmentShader =
      "varying float street;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      vec2 p = vMapUv * 13.0;
      float row = floor(p.y);
      p.x += mod(row, 2.0) * 0.5;
      vec2 stone = fract(p);
      float joint = min(min(stone.x, 1.0-stone.x), min(stone.y, 1.0-stone.y));
      float grained = fract(sin(dot(floor(p),vec2(125.1,38.7))) * 4820.31);
      float detail = 1.0 - smoothstep(0.13,0.37,max(length(dFdx(p)),length(dFdy(p))));
      float wet = .5+.5*sin(p.x*.095+cos(p.y*.171))*sin(p.y*.161+cos(p.x*.123));
      diffuseColor.rgb *= mix(1.0, (0.89 + 0.18 * grained) * mix(.67,1.12,smoothstep(.05,.13,joint)), detail * street);
      diffuseColor.rgb *= 1.0 - .145*smoothstep(.62,.95,wet)*street;
    `
      );
  };

  const waterMaterial = new THREE.MeshStandardMaterial({ color: "#3d646a", roughness: 0.55, metalness: 0.14 });
  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = waterTime;
    shader.uniforms.waterDetail = waterDetail;
    shader.vertexShader =
      "varying vec2 worldWater;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nworldWater=position.xz;");
    shader.fragmentShader =
      "varying vec2 worldWater; uniform float waterTime; uniform float waterDetail;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
        #include <color_fragment>
        vec2 p = worldWater;
        float ribbons = sin(p.y*1.22 - waterTime*.81 + sin(p.x*3.71 + p.y*.19));
        float shimmer = (sin(p.y*15.0-waterTime*1.31 + sin(p.x*4.3)*2.1)*.5+.5)
          * (sin(p.x*10.1 - p.y*.7 + waterTime*.53)*.5+.5);
        diffuseColor.rgb *= .93 + .14 * ribbons;
        if (waterDetail > .5) diffuseColor.rgb += vec3(.38,.57,.60)*smoothstep(.76,1.0,shimmer) * (.11+.08*waterDetail);
      `
      );
  };

  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  leafMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.heroCenter = viewPosition;
    shader.vertexShader =
      "varying vec3 leafEye;\n" +
      shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nleafEye=mvPosition.xyz;");
    shader.fragmentShader =
      "varying vec3 leafEye; uniform vec3 heroCenter;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `
        #include <clipping_planes_fragment>
        vec3 hero = (viewMatrix * vec4(heroCenter,1.0)).xyz;
        vec2 d = (leafEye.xy - hero.xy - vec2(0.0,.92)) / vec2(.80,1.13);
        if (leafEye.z > hero.z + 0.095 && dot(d,d) < 1.0) discard;
      `
      );
  };
  const colors = {
    moss: new Color("#62674e"),
    shade: new Color("#515949"),
    mud: new Color("#59584e"),
    terrace: new Color("#78766a"),
    clay: new Color("#72726d"),
    slate: new Color("#595c61"),
    street: new Color("#8d826f"),
    yard: new Color("#796b60"),
  };

  function land(parent, column, row) {
    const x0 = column * chunkSize,
      z0 = row * chunkSize;
    const mesh = new THREE.PlaneGeometry(chunkSize, chunkSize, 20, 20);
    mesh.rotateX(-Math.PI / 2);
    mesh.translate(x0 + chunkSize / 2, 0, z0 + chunkSize / 2);
    const { position, uv } = mesh.attributes;
    const rgb = [],
      streetAt = [];
    const grain = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i);
      position.setY(i, ground(x, z));
      uv.setXY(i, x / 3.2, z / 2.4);
      const str = paving(x, z);
      const marsh = smoothstep(Math.abs(z), 15, 25) * (1 - smoothstep(riverDistance(x, z), 3.5, 6));
      const bank = smoothstep(x, 5, 25);
      grain
        .copy(colors.moss)
        .lerp(colors.shade, 0.5 + Math.sin(x * 0.71 + z * 0.31) * 0.3)
        .lerp(colors.clay, bank * 0.64)
        .lerp(colors.terrace, smoothstep(-x, 16, 30) * (1 - smoothstep(z, -14, -9)) * 0.82)
        .lerp(colors.mud, marsh * 0.85)
        .lerp(colors.street, str * 0.99)
        .lerp(colors.yard, str * smoothstep(x, 7, 21) * 0.72)
        .multiplyScalar(1 + 0.042 * Math.sin(x * 5.7 + z * 6.37));
      rgb.push(grain.r, grain.g, grain.b);
      streetAt.push(str);
    }
    mesh.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
    mesh.setAttribute("pavement", new THREE.Float32BufferAttribute(streetAt, 1));
    mesh.computeVertexNormals();
    const groundMesh = new Mesh(mesh, groundMaterial);
    groundMesh.receiveShadow = true;
    parent.add(groundMesh);
    const current = [];
    for (let step = 0; step < 12; step++) {
      const z = z0 + step,
        a = river(z),
        b = river(z + 1);
      const left = Math.max(x0, a - halfChannel),
        right = Math.min(x0 + chunkSize, a + halfChannel);
      const nleft = Math.max(x0, b - halfChannel),
        nright = Math.min(x0 + chunkSize, b + halfChannel);
      if (right <= left || nright <= nleft) continue;
      current.push(
        left,
        waterLine,
        z,
        nleft,
        waterLine,
        z + 1,
        right,
        waterLine,
        z,
        right,
        waterLine,
        z,
        nleft,
        waterLine,
        z + 1,
        nright,
        waterLine,
        z + 1
      );
    }
    if (!current.length) return;
    const surface = new THREE.BufferGeometry();
    surface.setAttribute("position", new THREE.Float32BufferAttribute(current, 3));
    surface.computeVertexNormals();
    const sheet = new Mesh(surface, waterMaterial);
    sheet.name = "canal";
    sheet.position.y = waterOpen ? -0.12 : 0;
    parent.add(sheet);
  }

  const plans = [
    {
      id: "lodging",
      location: "Ночлежка «Шов»",
      x: -18.5,
      z: 5.0,
      w: 7.8,
      d: 6.4,
      turn: -0.17,
      skin: "lodging",
      floors: [-1, 0, 1],
      door: 0.9,
      rooms: { "-1": "Подвал ночлежки", 0: "Общий зал", 1: "Верхний этаж ночлежки" },
    },
    {
      id: "laundry",
      location: "Прачечная",
      x: -9.0,
      z: -5.5,
      w: 6.9,
      d: 5.9,
      turn: 0.09,
      skin: "laundry",
      floors: [0],
      door: -0.9,
    },
    {
      id: "telegraph",
      location: "Телеграф",
      x: 12.0,
      z: -6.3,
      w: 6.9,
      d: 5.2,
      turn: 0.12,
      skin: "telegraph",
      floors: [0],
      door: 0.78,
    },
    {
      id: "depot",
      location: "Товарный пакгауз",
      x: 16.5,
      z: 12.7,
      w: 10.4,
      d: 6.2,
      turn: 0.16,
      skin: "depot",
      floors: [0, -1],
      door: -1.6,
      rooms: { "-1": "Погреб пакгауза", 0: "Зал приёмки" },
    },
    {
      id: "kitchen",
      location: "Кухня на террасе",
      x: -24.2,
      z: -14.9,
      w: 7.0,
      d: 6.1,
      turn: -0.21,
      skin: "kitchen",
      floors: [0],
      door: 0.43,
    },
    {
      id: "pump",
      location: "Шлюзовая будка",
      x: -8.4,
      z: -21.5,
      w: 5.8,
      d: 4.7,
      turn: 0.1,
      skin: "pump",
      floors: [0],
      door: 0.12,
    },
    {
      id: "rowhouses",
      location: "Дома красильщиков",
      x: -27.6,
      z: 0.8,
      w: 9.4,
      d: 5.3,
      turn: -0.33,
      skin: "row",
      floors: [],
      door: 0,
    },
    {
      id: "warehouse",
      location: "Угольный сарай",
      x: 23.0,
      z: 16.1,
      w: 7.9,
      d: 4.6,
      turn: 0.16,
      skin: "depot",
      floors: [],
      door: 0,
    },
    {
      id: "terraces",
      location: "Террасный ряд",
      x: -26.9,
      z: -22.8,
      w: 8.7,
      d: 5.1,
      turn: 0.03,
      skin: "row",
      floors: [],
      door: 0,
    },
  ];
  const skins = {
    lodging: ["#956b5f", "#675662", "#53495b", "#ae9276", 2, 3],
    laundry: ["#a5a38c", "#596965", "#55575e", "#a98c65", 1, 3],
    telegraph: ["#928476", "#536471", "#4e5368", "#bdaa83", 1, 2],
    depot: ["#80645c", "#664f50", "#565361", "#9c8b73", 1, 4],
    kitchen: ["#a6998a", "#77736e", "#5c5865", "#a4845e", 1, 2],
    pump: ["#75665c", "#56666a", "#625764", "#8d8874", 1, 1],
    row: ["#8b746e", "#614f52", "#5b5460", "#ab927b", 2, 4],
  };
  const lowerWall = "#594f50";
  const planks = "#746459";
  const roomColors = { "-1": "#665f5a", 0: "#9d896b", 1: "#a19380" };
  const levelOffset = (level) => (level === -1 ? -2.52 : level === 1 ? 2.77 : 0.13);
  for (const plan of plans) {
    const { x, z, turn, skin, floors } = plan;
    const house = {
      ...plan,
      y: ground(x, z),
      cos: Math.cos(turn),
      sin: Math.sin(turn),
      levels: new Map(),
      exterior: null,
      shell: null,
      group: null,
      height: skins[skin][4] * 2.62 + 1.13,
    };
    for (const level of floors) house.levels.set(level, { fixtures: [], walls: [], props: null });
    houses.push(house);
  }
  function housePoint(h, x, z) {
    return { x: h.x + h.cos * x + h.sin * z, z: h.z - h.sin * x + h.cos * z };
  }
  function local(h, x, z) {
    return [(x - h.x) * h.cos - (z - h.z) * h.sin, (x - h.x) * h.sin + (z - h.z) * h.cos];
  }
  function insideHouse(x, z) {
    return houses.find((h) => {
      if (!h.floors.length) return false;
      const [a, b] = local(h, x, z);
      return Math.abs(a) < h.w / 2 - 0.06 && Math.abs(b) < h.d / 2 - 0.06;
    });
  }
  function floorHeight(house, level) {
    return house.y + levelOffset(level);
  }
  function roomAt(house, level) {
    return house.rooms?.[level] ?? house.location;
  }
  function height(x, z) {
    const span = crossing(x, z);
    if (!span) {
      const porch = houses.find((h) => {
        if (!h.floors.length || Math.abs(h.x - x) > 7 || Math.abs(h.z - z) > 6) return false;
        const [px, pz] = local(h, x, z);
        return Math.abs(px - h.door) < 0.94 && pz >= h.d / 2 - 0.06 && pz < h.d / 2 + 1.15;
      });
      if (!porch) return ground(x, z);
      const [, pz] = local(porch, x, z);
      return lerp(porch.y + 0.13, ground(x, z), smoothstep(pz - porch.d / 2, 0.14, 1.1));
    }
    const side = x < river(z) ? span.x1 : span.x2;
    return lerp(ground(side, z), deckHeight(span), smoothstep(Math.abs(x - side), 0, 1.05));
  }
  const deckHeight = (span) => Math.max(ground(span.x1, span.z), ground(span.x2, span.z)) + 0.29;
  function blockedBy(a, b, block, radius) {
    return Math.abs(a - block.x) < block.w / 2 + radius && Math.abs(b - block.z) < block.d / 2 + radius;
  }
  function walkable(x, z, radius = 0.23, level = 0) {
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return false;
    if (level && !insideHouse(x, z)) return false;
    if (riverDistance(x, z) < halfChannel + 0.1 && !crossing(x, z)) return false;
    for (const house of houses) {
      if (Math.abs(x - house.x) > house.w / 2 + house.d / 2 || Math.abs(z - house.z) > house.w / 2 + house.d / 2)
        continue;
      const [a, b] = local(house, x, z);
      const w = house.w / 2,
        d = house.d / 2;
      if (!house.floors.length) {
        if (Math.abs(a) < w + radius && Math.abs(b) < d + radius) return false;
        continue;
      }
      const sides = Math.abs(Math.abs(a) - w) < radius + 0.065 && Math.abs(b) < d + radius;
      const back = Math.abs(b + d) < radius + 0.065 && Math.abs(a) < w + radius;
      const front =
        Math.abs(b - d) < radius + 0.065 &&
        Math.abs(a) < w + radius &&
        (level || Math.abs(a - house.door) > 0.89 - radius);
      if (sides || back || front) return false;
      const room = house.levels.get(level);
      if (room && Math.abs(a) < w && Math.abs(b) < d && room.fixtures.some((box) => blockedBy(a, b, box, radius)))
        return false;
    }
    const [col, row] = indexAt(x, z);
    for (let j = row - 1; j <= row + 1; j++)
      for (let i = col - 1; i <= col + 1; i++) {
        const blocks = cells.get(areaKey(i, j))?.blockers;
        if (level || !blocks?.length) continue;
        for (const b of blocks) {
          const a = x - b.x,
            d = z - b.z;
          if (Math.abs(a * b.cos - d * b.sin) < b.w / 2 + radius && Math.abs(a * b.sin + d * b.cos) < b.d / 2 + radius)
            return false;
        }
      }
    if (level) return true;
    return residents.every((npc) => Math.hypot(npc.body.position.x - x, npc.body.position.z - z) > radius + npc.radius);
  }
  function restorePosition(x, z, level = 0) {
    const room = insideHouse(x, z);
    if (room) buildHouse(room);
    if (level && !room?.levels.has(level)) return undefined;
    if (walkable(x, z, 0.23, level)) return { x, z };
    for (let distance = 0.32; distance < 2.8; distance += 0.32)
      for (let i = 0; i < 10; i++) {
        const px = x + Math.sin((i * Math.PI) / 5) * distance,
          pz = z + Math.cos((i * Math.PI) / 5) * distance;
        if (insideHouse(px, pz) === room && walkable(px, pz, 0.23, level)) return { x: px, z: pz };
      }
    return undefined;
  }
  function canReachInside(house, x, z, target) {
    const [a, b] = local(house, x, z),
      [c, d] = local(house, target.x, target.z);
    const room = house.levels.get(target.level);
    if (!room) return false;
    return !room.fixtures.some(
      (box) => box.partition && [0.2, 0.4, 0.6, 0.8].some((t) => blockedBy(lerp(a, c, t), lerp(b, d, t), box, 0))
    );
  }
  const stepSurface = (x, z) =>
    crossing(x, z)?.style === "wood"
      ? "wood"
      : crossing(x, z) || paving(x, z) > 0.58
        ? "stone"
        : riverDistance(x, z) < 5.4
          ? "mud"
          : "grass";

  function groupOfHouse(house) {
    const group = new Group();
    group.position.set(house.x, house.y, house.z);
    group.rotation.y = house.turn;
    return group;
  }
  function windowAt(parent, x, y, z, turn, w = 1.05, h = 1.18, glow = false) {
    const group = new Group();
    group.position.set(x, y, z);
    group.rotation.y = turn;
    part(group, 0, 0, 0, w + 0.12, h + 0.12, 0.105, "#4d494b");
    part(group, 0, 0, 0.061, w - 0.04, h - 0.05, 0.028, glow ? "#c9a877" : "#777f82");
    part(group, 0, -h / 2 - 0.12, 0.1, w + 0.24, 0.105, 0.17, "#948375");
    part(group, 0, 0, 0.09, 0.056, h, 0.028, "#514b4c");
    part(group, 0, 0.12, 0.09, w, 0.062, 0.025, "#564d4d");
    part(group, 0, h / 2 + 0.065, 0.044, w + 0.25, 0.093, 0.13, "#af9c86");
    for (const dx of [-0.25, 0.25]) part(group, w * dx, 0.33, 0.083, 0.15, 0.25, 0.015, glow ? "#d5bb88" : "#919d9b");
    if (parent) {
      group.updateMatrix();
      for (const tile of [...group.children]) {
        tile.applyMatrix4(group.matrix);
        parent.add(tile);
      }
    }
  }
  function roof(house, parent, bottom, color) {
    const w = house.w / 2 + 0.23,
      d = house.d / 2 + 0.29;
    const rise = house.skin === "depot" ? 0.86 : house.skin === "lodging" ? 1.43 : 1.04;
    const length = Math.hypot(w, rise);
    for (const side of [-1, 1]) {
      const roof = part(parent, (w * side) / 2, bottom + rise / 2, 0, length + 0.12, 0.155, d * 2, color, "slate");
      roof.rotation.z = -side * Math.atan2(rise, w);
      part(parent, side * w, bottom - 0.055, 0, 0.12, 0.15, d * 2, "#494a55");
    }
    part(parent, 0, bottom + rise + 0.03, 0, 0.19, 0.16, d * 2, "#66606b");
    const amount = house.skin === "lodging" ? 2 : 1;
    for (let i = 0; i < amount; i++) {
      const x = -w * 0.47 + i * w * 0.84,
        z = -d * 0.56 + i * 0.46;
      part(parent, x, bottom + rise * 0.78 + 0.35, z, 0.48, 1.65, 0.53, "#776164", "brick");
      part(parent, x, bottom + rise * 0.78 + 1.17, z, 0.62, 0.2, 0.63, "#66565c", "brick");
      part(parent, x, bottom + rise * 0.78 + 1.32, z, 0.31, 0.16, 0.29, "#514a52");
    }
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute("position", new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, 0, rise, 0], 3));
    triangle.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 1, 0.62], 2));
    triangle.computeVertexNormals();
    for (const side of [-1, 1]) {
      const fill = part(
        parent,
        0,
        bottom,
        (house.d / 2 - 0.03) * side,
        1,
        1,
        1,
        skins[house.skin][0],
        "brick",
        triangle
      );
      fill.rotation.y = side === 1 ? 0 : Math.PI;
    }
  }
  function wall(parent, x, y, z, w, h, d, color, texture = "brick") {
    return part(parent, x, y, z, w, h, d, color, texture);
  }
  function table(group, x, z, w, d, color) {
    part(group, x, 0.79, z, w, 0.135, d, color, "wood");
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        part(group, x + dx * (w * 0.43), 0.35, z + dz * (d * 0.4), 0.09, 0.73, 0.11, "#635651", "wood");
  }
  function article(group, id, type, x, y, z, house, level = 0, angle = 0.23, label = Things.name(type)) {
    const model = Things.model(type);
    model.position.set(x, y, z);
    model.rotation.y = angle;
    group.add(model);
    const world = house ? housePoint(house, x, z) : { x, z };
    const collect = Object.hasOwn(Things.carried, id);
    if (collect && latestState) model.visible = !Things.taken(id, latestState);
    targets.push({
      id,
      label,
      model,
      house,
      level,
      ...world,
      y: (house ? floorHeight(house, level) : 0) + y + 0.15,
      collect,
    });
    return model;
  }
  function observe(id, label, x, z, house, level = 0, y = 0.82, action = false) {
    const world = house ? housePoint(house, x, z) : { x, z };
    targets.push({
      id,
      label,
      house,
      level,
      ...world,
      y: (house ? floorHeight(house, level) : ground(x, z)) + y,
      observation: !action,
      action,
    });
  }
  function bed(group, x, z, theBlanket) {
    part(group, x, 0.26, z, 1.12, 0.28, 2.1, "#68584c", "wood");
    part(group, x, 0.44, z, 1.05, 0.17, 1.9, "#b7a792");
    part(group, x, 0.55, z + 0.31, 1.04, 0.12, 1.11, theBlanket, "cloth");
    part(group, x, 0.56, z - 0.65, 0.71, 0.18, 0.49, "#c0ae97", "cloth");
    part(group, x, 0.59, z - 1.02, 1.18, 1.03, 0.12, "#6d564b", "wood");
    part(group, x, 0.38, z + 1.02, 1.18, 0.68, 0.11, "#6d564b", "wood");
  }
  function furniture(group, floor, x, z, w, d, color) {
    table(group, x, z, w, d, color);
    floor.fixtures.push({ x, z, w, d });
  }
  function stair(group, house, level, to, sx, sz, tx, tz) {
    const goingUp = to > level;
    if (goingUp) {
      for (let i = 0; i < 9; i++) {
        part(group, sx, 0.095 + i * 0.205, sz - i * 0.185, 1.03, 0.115, 0.22, i % 2 ? "#8b7161" : "#967b66", "wood");
      }
      for (const x of [sx - 0.54, sx + 0.54]) {
        part(group, x, 1.12, sz - 0.74, 0.12, 0.19, 2.4, "#604f4d", "wood").rotation.x = 0.84;
        part(group, x, 0.53, sz, 0.093, 0.99, 0.1, "#6b5450", "wood");
        part(group, x, 1.41, sz - 0.79, 0.069, 0.11, 2.43, "#695753", "wood").rotation.x = 0.83;
      }
      house.levels.get(level).fixtures.push({ x: sx, z: sz - 0.8, w: 1.04, d: 1.2 });
    } else {
      part(group, sx, 0.043, sz, 1.26, 0.055, 1.47, "#55494b", "wood");
      part(group, sx, 0.079, sz, 1.18, 0.065, 1.36, "#79645b", "wood");
      part(group, sx + 0.26, 0.12, sz - 0.35, 0.2, 0.042, 0.087, "#b09a7d");
      for (const x of [sx - 0.64, sx + 0.64]) {
        part(group, x, 0.34, sz - 0.5, 0.1, 0.65, 0.107, "#6d5853", "wood");
      }
    }
    const pos = housePoint(house, sx, sz);
    const destino = housePoint(house, tx, tz);
    const label =
      to === -1 ? "Спуститься в подвал" : to === 1 ? "Подняться на второй этаж" : "Вернуться на первый этаж";
    targets.push({
      id: house.id + "-stairs-" + level + "-" + to,
      label,
      house,
      level,
      ...pos,
      y: floorHeight(house, level) + 0.6,
      stairs: { level: to, ...destino },
    });
  }
  function furnish(house, level, floor) {
    const g = floor.props;
    const add = (id, type, x, y, z, label) => article(g, id, type, x, y, z, house, level, 0.27, label);
    const desk = (x, z, w, d, color = "#8d735e") => furniture(g, floor, x, z, w, d, color);
    switch (house.id) {
      case "lodging":
        if (level === -1) {
          desk(-2.28, -1.58, 1.66, 0.57);
          add("waterLedger", "ledger", -2.32, 0.9, -1.57, "Журнал насоса");
          part(g, 2.53, 0.39, -1.78, 1.03, 0.79, 1.2, "#77665d", "wood");
          part(g, 2.53, 0.82, -1.78, 1.06, 0.12, 1.24, "#92806e", "wood");
          floor.fixtures.push({ x: 2.53, z: -1.78, w: 1.03, d: 1.2 });
          part(g, -0.24, 0.43, -2.62, 0.76, 0.83, 0.44, "#78644e", "wood");
          for (let i = 0; i < 5; i++)
            part(g, -0.49 + i * 0.13, 0.88, -2.63, 0.081, 0.15, 0.082, "#687472", undefined, trunkForm);
          part(g, 0.46, 1.16, -2.81, 3.8, 0.075, 0.09, "#878477");
          part(g, 2.37, 1.49, -2.81, 0.08, 0.74, 0.089, "#878477");
          part(g, 0.82, 0.16, -1.98, 0.83, 0.27, 0.68, "#7f7062", "cloth", rockForm);
          observe("wetCask", "Ящик на кирпичах", 2.57, -1.68, house, level, 0.85);
          stair(g, house, level, 0, 2.35, 1.26, 2.1, 1.48);
        } else if (level === 1) {
          bed(g, -2.36, -1.03, "#705964");
          floor.fixtures.push({ x: -2.36, z: -1.03, w: 1.11, d: 2 });
          desk(2.15, -1.52, 1.38, 0.55);
          add("unsignedLetter", "unsent", 2.16, 0.9, -1.5, "Письмо без подписи");
          part(g, 0, 0.035, 0.23, 1.68, 0.04, 2.68, "#6c5964", "cloth");
          for (const x of [-0.78, 0.78]) part(g, x, 0.065, 0.23, 0.054, 0.019, 2.62, "#a18a78");
          furniture(g, floor, 2.79, 1.88, 1.19, 0.57, "#796658");
          part(g, 2.81, 0.87, 1.82, 0.38, 0.16, 0.31, "#ae9b81", "cloth");
          part(g, 2.83, 0.98, 1.83, 0.35, 0.091, 0.3, "#8d7376", "cloth");
          part(g, -0.74, 0.81, -1.96, 0.102, 1.62, 1.78, "#76615e", "wood");
          part(g, -0.74, 1.64, -1.96, 0.14, 0.12, 1.87, "#a28a74", "wood");
          floor.fixtures.push({ x: -0.74, z: -1.96, w: 0.12, d: 1.78, partition: true });
          stair(g, house, level, 0, -2.42, 1.18, -2.17, 1.32);
        } else {
          desk(-0.25, -1.05, 2.65, 1.14);
          add("roomBook", "innBook", -0.64, 0.9, -1.14, "Книга постояльцев");
          add("washMug", "mug", 0.51, 0.91, -0.8, "Кружка из ночлежки");
          part(g, -0.24, 0.31, -2.14, 2.26, 0.62, 0.48, "#7c6452", "wood");
          floor.fixtures.push({ x: -0.24, z: -2.14, w: 2.26, d: 0.48 });
          for (const x of [-1.17, 0.77]) {
            part(g, x, 0.29, -0.1, 0.43, 0.075, 0.47, "#a38467", "wood");
            part(g, x, 0.13, -0.1, 0.14, 0.26, 0.15, "#5a514f", "wood");
          }
          part(g, 2.74, 0.91, -1.41, 1.17, 0.14, 0.62, "#918071", "wood");
          part(g, 2.74, 0.87, -1.41, 1.1, 1.64, 0.55, "#695a5c", "wood");
          for (let i = 0; i < 3; i++)
            part(g, 2.38 + i * 0.36, 1.74, -1.41, 0.22, 0.21, 0.23, i % 2 ? "#8f767b" : "#b3a68e", "cloth");
          stair(g, house, level, 1, -2.42, 1.18, -2.05, 1.29);
          stair(g, house, level, -1, 2.35, 1.26, 1.91, 1.31);
        }
        break;
      case "laundry":
        desk(1.7, -0.83, 1.92, 0.93);
        add("laundryTag", "receipt", 1.58, 0.9, -0.82, "Бирка прачечной");
        for (const x of [-2.4, -1.65]) part(g, x, 0.32, -1.56, 0.64, 0.65, 0.65, "#7a675e", "wood", trunkForm);
        for (const x of [1.01, 2.31]) part(g, x, 0.68, 1.4, 0.09, 1.27, 0.1, "#796859", "wood");
        part(g, 1.65, 1.3, 1.44, 1.49, 0.082, 0.08, "#a28773", "wood");
        for (const x of [1.17, 1.65, 2.0]) part(g, x, 1.15, 1.46, 0.267, 0.33, 0.045, "#b3a891", "cloth");
        observe("washLines", "Сушильная рама", 1.68, 1.37, house, level, 0.84);
        break;
      case "telegraph":
        desk(1.64, -0.97, 1.84, 0.85);
        add("dispatch", "ledger", 1.54, 0.9, -1.01, "Бланк телеграммы");
        add("telegraphInk", "lamp", 2.21, 0.89, -0.95, "Фонарь телеграфиста");
        desk(-1.48, -1.52, 1.62, 0.65);
        observe("wire", "Ключ телеграфа", -1.48, -1.49, house, level, 0.93);
        part(g, -1.43, 0.93, -1.48, 0.61, 0.09, 0.3, "#423c42");
        for (let i = 0; i < 4; i++) part(g, -1.63 + i * 0.13, 1.0, -1.48, 0.057, 0.12, 0.08, "#928067");
        break;
      case "depot":
        desk(0.36, -1.68, 2.38, 0.79);
        if (!level) {
          add("freightCount", "scaleBook", 0.36, 0.91, -1.66, "Доска учёта грузов");
          stair(g, house, level, -1, 2.78, 1.12, 2.37, 1.19);
          part(g, -0.52, 0.23, -0.47, 0.66, 0.46, 0.58, "#625852", "wood");
          floor.fixtures.push({ x: -0.52, z: -0.47, w: 0.66, d: 0.58 });
        } else {
          add("freightSeal", "seal", 0.36, 0.91, -1.66, "Сорванная пломба");
          observe("storeCrates", "Перебитые номера", 1.71, -1.74, house, level);
          stair(g, house, level, 0, 2.78, 1.12, 2.37, 1.19);
        }
        break;
      case "kitchen":
        desk(0.02, -0.64, 2.14, 0.91);
        add("kitchenTin", "tin", -0.45, 0.9, -0.67, "Банка для взносов");
        observe("kitchenNames", "Лист на стене", 1.54, -1.35, house, level, 1.2);
        part(g, -2.05, 0.45, -1.58, 1.13, 0.91, 0.85, "#514c51", "brick");
        part(g, -2.05, 0.94, -1.58, 0.83, 0.09, 0.55, "#897160");
        break;
      case "pump":
        desk(-1.19, -0.66, 1.44, 0.68);
        add("watch", "watch", -1.18, 0.91, -0.65, "Карманные часы");
        part(g, 1.58, 0.53, -1.12, 0.91, 1.04, 0.64, "#536568");
        part(g, 1.58, 1.02, -1.12, 0.72, 0.43, 0.095, "#956745");
        const gauge = new Mesh(cube, gaugeMaterial);
        gauge.position.set(1.58, 1.1, -1.063);
        gauge.scale.set(0.32, 0.047, 0.031);
        g.add(gauge);
        observe("pumpLever", "Рычаг обводного канала", 1.55, -1.13, house, level, 0.92, true);
        break;
    }
    Surfaces.batch(g);
  }

  function buildHouse(house) {
    if (house.group) return;
    const { w, d, skin, floors, door } = house;
    const [brick, trim, tile, sandstone, n, windows] = skins[skin];
    const h = n * 2.62;
    const exterior = groupOfHouse(house);
    const shell = groupOfHouse(house);
    const group = new Group();
    house.group = group;
    house.exterior = exterior;
    house.shell = shell;
    group.add(exterior, shell);
    const base = ground(house.x, house.z);
    const foundation = Math.max(
      0.56,
      base -
        Math.min(
          ...[-1, 1].flatMap((a) =>
            [-1, 1].map((b) => {
              const corner = housePoint(house, (a * w) / 2, (b * d) / 2);
              return ground(corner.x, corner.z);
            })
          )
        ) +
        0.28
    );
    wall(exterior, 0, -foundation / 2 + 0.085, 0, w + 0.32, foundation, d + 0.3, lowerWall);
    wall(shell, 0, -foundation / 2 + 0.085, 0, w + 0.28, foundation, d + 0.27, lowerWall);
    wall(exterior, 0, h / 2, 0, w, h, d, brick);
    wall(exterior, 0, 0.31, 0, w + 0.12, 0.49, d + 0.13, sandstone);
    wall(shell, 0, 0.13, 0, w + 0.25, 0.22, d + 0.25, sandstone);
    wall(exterior, 0, h - 0.06, 0, w + 0.14, 0.12, d + 0.19, trim);
    if (n === 2) wall(exterior, 0, 2.6, 0, w + 0.19, 0.14, d + 0.19, sandstone);
    for (const s of [-1, 1]) {
      for (const z of [-d / 2, d / 2]) wall(exterior, s * (w / 2 - 0.18), h * 0.49, z, 0.29, h - 0.12, 0.14, sandstone);
      wall(shell, 0, 0.45, (s * d) / 2, w, 0.58, 0.13, brick);
      wall(shell, (s * w) / 2, 0.45, 0, 0.14, 0.58, d, brick);
      for (let floor = 0; floor < n; floor++) {
        for (let i = 0; i < windows; i++) {
          const x = (i - (windows - 1) / 2) * (w / (windows + 0.28));
          if (floor === 0 && s === 1 && Math.abs(x - door) < (skin === "depot" ? 1.6 : 1.05)) continue;
          windowAt(
            exterior,
            x,
            floor * 2.62 + 1.52,
            s * (d / 2 + 0.058),
            s === 1 ? 0 : Math.PI,
            skin === "depot" ? 1.14 : 0.88,
            skin === "laundry" ? 1.33 : 1.07,
            s === 1 && (i + floor) % 3 !== 1
          );
        }
        windowAt(exterior, s * (w / 2 + 0.054), floor * 2.62 + 1.57, -d * 0.2, (s * Math.PI) / 2, 0.8, 1.05, false);
      }
    }
    const doorWidth = skin === "depot" ? 2.0 : 1.47;
    wall(exterior, door, 1.19, d / 2 + 0.015, doorWidth + 0.38, 2.27, 0.146, "#4f4a52");
    wall(exterior, door, 1.12, d / 2 + 0.111, doorWidth, 2.1, 0.065, trim, "wood");
    wall(exterior, door, 2.27, d / 2 + 0.155, doorWidth + 0.43, 0.19, 0.17, sandstone);
    wall(exterior, door + 0.31, 1.05, d / 2 + 0.17, 0.082, 0.135, 0.049, "#c29b6d");
    wall(exterior, door, 0.14, d / 2 + 0.22, doorWidth + 0.18, 0.26, 0.45, "#83776e");
    if (skin === "lodging" || skin === "laundry" || skin === "telegraph") {
      const canopy = wall(exterior, door + 0.14, 2.5, d / 2 + 0.47, doorWidth + 1.44, 0.13, 0.99, trim, "slate");
      canopy.rotation.x = 0.16;
      for (const a of [-1, 1]) wall(exterior, door + a * 0.58, 2.25, d / 2 + 0.32, 0.105, 0.46, 0.105, sandstone);
      wall(
        exterior,
        door + 0.08,
        2.7,
        d / 2 + 0.11,
        1.23,
        0.2,
        0.072,
        skin === "lodging" ? "#bba181" : "#928e77",
        "wood"
      );
    }
    roof(house, exterior, h, tile);
    Surfaces.batch(exterior);
    Surfaces.batch(shell);
    shell.visible = false;
    for (const level of floors) {
      const room = house.levels.get(level);
      const floor = groupOfHouse(house);
      floor.position.y += levelOffset(level);
      room.group = floor;
      room.props = new Group();
      floor.add(room.props);
      wall(room.props, 0, -0.068, 0, w, 0.14, d, roomColors[level], level === -1 ? "brick" : "wood");
      const halfW = w / 2,
        halfD = d / 2;
      const wallColor = level === -1 ? "#776f65" : brick;
      for (const side of [-1, 1])
        for (const axis of ["x", "z"]) {
          const faces = new Group();
          const isX = axis === "x";
          const px = isX ? side * halfW : 0,
            pz = isX ? 0 : side * halfD;
          wall(faces, px, 1.19, pz, isX ? 0.16 : w, 2.39, isX ? d : 0.16, wallColor);
          wall(faces, px, 0.27, pz, isX ? 0.19 : w, 0.42, isX ? d : 0.19, level === -1 ? "#5c5b54" : trim);
          if (level !== -1) {
            windowAt(
              faces,
              isX ? px - side * 0.11 : -w * 0.22,
              1.5,
              isX ? -d * 0.21 : pz - side * 0.1,
              isX ? (-side * Math.PI) / 2 : side === 1 ? Math.PI : 0,
              0.86,
              1.0,
              true
            );
          }
          Surfaces.batch(faces);
          floor.add(faces);
          room.walls.push({ faces, side, axis });
          if (isX || side < 0 || level) wall(room.props, px, 0.19, pz, isX ? 0.14 : w, 0.37, isX ? d : 0.14, wallColor);
          else
            for (const [from, to] of [
              [-halfW, door - 0.9],
              [door + 0.9, halfW],
            ]) {
              wall(room.props, (from + to) / 2, 0.19, pz, to - from, 0.37, 0.14, wallColor);
            }
        }
      furnish(house, level, room);
    }
    sketches.add(group);
  }

  function makeBridge(span) {
    const center = (span.x1 + span.x2) / 2,
      deck = deckHeight(span);
    const metal = span.style === "iron",
      wooden = span.style === "wood";
    const plot = cell(center, span.z).site;
    const run = span.x2 - span.x1;
    part(
      plot,
      center,
      deck - 0.11,
      span.z,
      run,
      0.25,
      span.width * 2 + 0.16,
      metal ? "#746e67" : wooden ? "#85705b" : "#8c8376",
      metal || wooden ? "wood" : "brick"
    );
    for (const side of [-1, 1]) {
      const rail = span.z + side * (span.width + 0.051);
      if (span.style === "stone") {
        part(plot, center, deck + 0.28, rail, run, 0.59, 0.22, "#82796e", "brick");
        part(plot, center, deck + 0.61, rail, run, 0.1, 0.29, "#a09683");
      } else {
        for (let x = span.x1 + 0.27; x < span.x2; x += metal ? 0.58 : 1.04) {
          part(plot, x, deck + 0.43, rail, metal ? 0.049 : 0.096, 0.85, 0.085, metal ? "#4c565f" : "#675955");
          if (metal) part(plot, x, deck + 0.76, rail, 0.064, 0.3, 0.043, "#69747b").rotation.z = 0.28;
        }
        part(plot, center, deck + 0.87, rail, run, 0.082, 0.11, metal ? "#63717b" : "#8f7863");
        part(plot, center, deck + 0.24, rail, run, 0.058, 0.078, metal ? "#4c565f" : "#7d695b");
      }
      const x = side < 0 ? span.x1 : span.x2;
      part(plot, x, deck - 0.41, span.z, 0.7, 0.81, span.width * 2 + 0.26, "#8c8173", "brick");
    }
  }

  function lampAt(x, z, lit = true) {
    const plot = cell(x, z).site,
      y = ground(x, z);
    part(plot, x, y + 0.1, z, 0.26, 0.23, 0.27, "#55515a");
    part(plot, x, y + 1.23, z, 0.069, 2.38, 0.074, "#4c565b", undefined, trunkForm);
    part(plot, x, y + 2.49, z, 0.24, 0.31, 0.25, lit ? "#d8ae6f" : "#778183", undefined, trunkForm);
    part(plot, x, y + 2.67, z, 0.29, 0.12, 0.29, "#515761", undefined, trunkForm);
  }

  function railYard() {
    for (let i = 0; i < railway.length; i++) {
      const [x, z] = railway[i];
      const y = ground(x, z);
      const plot = cell(x, z).site;
      part(plot, x, y + 0.035, z, 1.58, 0.079, 0.17, "#675d5a", "wood");
      if (i === railway.length - 1) continue;
      const [nx, nz] = railway[i + 1];
      for (const side of [-0.5, 0.5]) {
        const rail = part(
          plot,
          (x + nx) / 2 + side,
          (y + ground(nx, nz)) / 2 + 0.11,
          (z + nz) / 2,
          0.063,
          0.071,
          Math.hypot(nx - x, nz - z) + 0.06,
          "#646d75"
        );
        rail.rotation.y = Math.atan2(nx - x, nz - z);
      }
    }
    const x = 22.3,
      z = -16.3,
      y = ground(x, z),
      g = cell(x, z).site;
    for (const dx of [-0.82, 0.82])
      for (const dz of [-0.72, 0.72]) {
        part(g, x + dx, y + 1.42, z + dz, 0.17, 2.94, 0.18, "#695351", "wood");
      }
    for (const dy of [0.74, 2.5])
      for (const dz of [-0.72, 0.72]) part(g, x, y + dy, z + dz, 1.86, 0.13, 0.15, "#715956", "wood");
    part(g, x, y + 3.16, z, 2.11, 1.35, 2.08, "#5b6266", undefined, trunkForm);
    part(g, x, y + 3.71, z, 2.28, 0.19, 2.21, "#818076", undefined, trunkForm);
    cell(x, z).blockers.push({ x, z, w: 1.8, d: 1.72, cos: 1, sin: 0 });
    const wagonX = 24.29,
      wagonZ = -17.4,
      wagonY = ground(wagonX, wagonZ);
    const wagon = cell(wagonX, wagonZ).site;
    part(wagon, wagonX, wagonY + 0.48, wagonZ, 1.89, 0.23, 4.35, "#545158");
    part(wagon, wagonX, wagonY + 1.24, wagonZ, 1.77, 1.41, 4.13, "#796261", "wood");
    part(wagon, wagonX, wagonY + 1.97, wagonZ, 1.98, 0.14, 4.33, "#66646b", "slate");
    for (const z of [-1.46, 1.46])
      for (const i of [-0.59, 0.59]) {
        part(
          wagon,
          wagonX + i,
          wagonY + 0.31,
          wagonZ + z,
          0.59,
          0.22,
          0.59,
          "#595960",
          undefined,
          trunkForm
        ).rotation.z = Math.PI / 2;
      }
    for (const side of [-0.91, 0.91])
      for (const z of [-1.91, -0.41, 0.46, 1.91]) {
        part(wagon, wagonX + side, wagonY + 1.21, wagonZ + z, 0.095, 1.49, 0.12, "#646068");
      }
    cell(wagonX, wagonZ).blockers.push({ x: wagonX, z: wagonZ, w: 1.9, d: 4.2, cos: 1, sin: 0 });
  }

  function dressStreets() {
    bridges.forEach(makeBridge);
    railYard();
    for (let z = -16.5; z <= 17.5; z += 0.91)
      for (const side of [-1, 1]) {
        if (bridges.some((span) => Math.abs(span.z - z) < span.width + 0.07)) continue;
        const x = river(z) + side * (halfChannel + 0.16);
        const base = ground(x + side * 0.31, z),
          site = cell(x, z).site;
        const bank = part(
          site,
          x,
          (base + waterLine) / 2 - 0.12,
          z,
          0.245,
          base - waterLine + 0.36,
          1.09,
          "#746e67",
          "brick"
        );
        bank.rotation.y = Math.atan2(river(z + 0.5) - river(z - 0.5), 1);
        const lip = part(site, x + side * 0.085, base - 0.035, z, 0.31, 0.15, 1.025, "#979489", "brick");
        lip.rotation.y = bank.rotation.y;
        if (Math.round((z + 17) / 0.91) % 4 === 0) {
          part(site, x + side * 0.24, base + 0.29, z, 0.16, 0.58, 0.17, "#4c555b", undefined, trunkForm);
          part(site, x + side * 0.24, base + 0.6, z, 0.21, 0.091, 0.2, "#5d686b", undefined, trunkForm);
        }
      }

    for (const [x, z] of [
      [-13.6, 6.0],
      [-10, 1.7],
      [-7, -1.7],
      [-6.3, -10.4],
      [9.1, 2.6],
      [11.3, -2.14],
      [10.9, 10.4],
      [19.9, 10.4],
      [-20.8, -11.7],
      [-7.4, -17.4],
      [12.6, 20.8],
      [17.9, -12.1],
    ])
      lampAt(x, z);
    for (const [x, z, a] of [
      [-17.41, 8.91, 0.1],
      [-14.85, 13.63, -0.16],
      [-6.63, -3.3, 0.15],
      [16.4, 8.39, 0.1],
      [19.5, 8.95, -0.22],
      [12.4, 18.96, 0.14],
      [22.08, -13.6, -0.14],
      [-9.75, -18.31, 0.1],
      [-24.7, -10.58, -0.12],
    ]) {
      siteBox(x, z, 0.51, 0.61, 0.52, "#8c7661", "wood", a);
      siteBox(x + 0.54, z + 0.16, 0.63, 0.44, 0.6, "#756661", "wood", a + 0.24);
      siteBox(x - 0.13, z - 0.43, 0.45, 0.37, 0.45, "#837674", "wood", a - 0.12);
    }
    for (let i = 0; i < 22; i++) {
      const z = 4.63 + i * 0.23,
        x = -21.85 + Math.sin(i * 0.22) * 0.39;
      if (i < 9 || i > 14) siteBox(x, z, 0.21, 0.72, 0.26, i % 2 ? "#8e8279" : "#7b726a", "brick", -0.06, true);
    }
    for (let i = 0; i < 9; i++) {
      const z = -10.2 - i * 0.23,
        x = -19.2 + i * 0.14;
      siteBox(x, z, 2.04, 0.105, 0.27, "#91867a", "brick", -0.52, false, 0.035);
    }
    for (const [x, z, a] of [
      [-11.53, -2.49, -0.13],
      [-11.25, -8.6, 0.14],
      [-15.98, 7.77, -0.53],
      [-23.11, -10.53, 0.39],
      [14.08, 11.02, 0.16],
      [8.65, 7.35, -0.18],
      [9.54, -8.48, 0.46],
      [-6.8, -16.0, 0.07],
      [-5.28, 19.65, 0.21],
    ]) {
      const g = cell(x, z).site,
        y = ground(x, z);
      const beam = part(g, x, y + 0.52, z, 1.4, 0.11, 0.44, "#8d7765", "wood");
      beam.rotation.y = a;
      for (const offset of [-0.5, 0.5])
        part(g, x + Math.cos(a) * offset, y + 0.25, z - Math.sin(a) * offset, 0.102, 0.52, 0.33, "#62595b");
    }
    // Awnings and work bays have open edges, so the player remains visible in them.
    const laundry = cell(-10, -2.1).site;
    part(laundry, -9.41, ground(-9.4, -2) + 1.85, -2.15, 3.8, 0.12, 1.53, "#817382", "cloth").rotation.x = 0.2;
    for (const x of [-11.2, -7.7])
      part(laundry, x, ground(x, -1.5) + 0.87, -1.51, 0.091, 1.76, 0.11, "#63534e", "wood");
    for (let i = 0; i < 4; i++)
      part(laundry, -11.0 + i * 0.76, ground(-10, -2) + 1.62, -1.49, 0.21, 0.26, 0.05, "#a29483", "cloth");
    const boat = cell(1.0, 12.0).site;
    part(boat, 0.97, waterLine + 0.15, 12.35, 1.25, 0.36, 3.85, "#665a58", "wood").rotation.y = 0.12;
    part(boat, 1.07, waterLine + 0.34, 12.24, 0.91, 0.095, 3.08, "#91755f", "wood").rotation.y = 0.12;
    part(boat, 1.03, waterLine + 0.56, 12.86, 0.86, 0.54, 1.38, "#59686b", "wood");
    part(boat, 1.03, waterLine + 0.85, 12.86, 0.99, 0.14, 1.62, "#665d63", "slate");
    const barge = cell(2.4, -12.2).site;
    part(barge, 2.4, waterLine + 0.13, -12.2, 1.55, 0.37, 4.49, "#565459", "wood").rotation.y = -0.09;
    part(barge, 2.4, waterLine + 0.44, -11.9, 1.29, 0.29, 2.5, "#777269", "wood").rotation.y = -0.09;
    observe("washYard", "Меловая метка на столбе", -9.8, -1.15);
    observe("lock", "Застрявшая створка", -3.3, -18.9);
    observe("steps", "Мокрые ступени", -18.0, -11.7);
    observe("carriage", "Застывший вагон", 20.8, -16.3);
    observe("reedWalk", "Следы на глине", -4.1, 19.55);
    observe("dockMark", "Красная черта на стене", -2.96, 9.3);
    const signalX = 9.14,
      signalZ = 3.68;
    const signal = cell(signalX, signalZ).site;
    part(signal, signalX, ground(signalX, signalZ) + 0.66, signalZ, 0.12, 1.34, 0.12, "#5e5354", "wood");
    part(signal, signalX, ground(signalX, signalZ) + 1.28, signalZ, 0.23, 0.29, 0.29, "#6e6c6d");
    signalGlass = new Mesh(new THREE.BoxGeometry(0.196, 0.13, 0.296), signalMaterial);
    signalGlass.position.set(signalX, ground(signalX, signalZ) + 1.3, signalZ);
    signal.add(signalGlass);
  }

  const signalMaterial = new THREE.MeshBasicMaterial({ color: "#777061" });
  let signalGlass;
  const twigMatrix = new THREE.Object3D();
  const leafShade = new Color();
  function plotTrees(column, row, parent) {
    const rnd = randomness(Math.imul(column, 58631) ^ Math.imul(row, 30103));
    const crowns = [],
      stems = [];
    for (let i = 0; i < 8; i++) {
      const x = column * chunkSize + rnd() * chunkSize,
        z = row * chunkSize + rnd() * chunkSize;
      const outside = Math.hypot((x + 3) / 29, (z + 1) / 27) > 1.05;
      const pocket = (x < -29 && z > 1) || (x < -10 && x > -20 && z > 17) || (x > 8 && x < 18 && z < -23);
      if ((!outside && !pocket) || riverDistance(x, z) < 4.0 || paving(x, z) > 0.3) continue;
      if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < 5.4)) continue;
      const size = 0.68 + rnd() * 0.49,
        y = ground(x, z);
      const sparse = i % 3 === 0;
      stems.push([x, y + 0.79 * size, z, 0.15 * size, 1.58 * size, 0.16 * size, 0, sparse ? "#6f655e" : "#5d5954"]);
      for (let j = 0; j < 5; j++) {
        const turn = j * 2.39 + i,
          offset = j === 0 ? 0 : 0.45 + rnd() * 0.25;
        crowns.push([
          x + Math.cos(turn) * offset * size,
          y + (j === 0 ? 2.54 : 1.79 + rnd() * 0.46) * size,
          z + Math.sin(turn) * offset * size,
          (0.76 + rnd() * 0.17) * size,
          (sparse ? 0.78 : 0.51) * size,
          (0.67 + rnd() * 0.23) * size,
          turn,
          (sparse ? ["#6d704e", "#777b5c", "#60654c"] : ["#4c635b", "#5b7063", "#617660"])[j % 3],
        ]);
      }
    }
    for (const [form, paint, sets] of [
      [leafForm, leafMaterial, crowns],
      [trunkForm, material("#ffffff"), stems],
    ]) {
      if (!sets.length) continue;
      const mesh = new THREE.InstancedMesh(form, paint, sets.length);
      sets.forEach(([x, y, z, w, h, d, yaw, color], index) => {
        twigMatrix.position.set(x, y, z);
        twigMatrix.scale.set(w, h, d);
        twigMatrix.rotation.y = yaw;
        twigMatrix.updateMatrix();
        mesh.setMatrixAt(index, twigMatrix.matrix);
        mesh.setColorAt(index, leafShade.set(color));
      });
      // Smaller peripheral trees use ground contact shading and never enter the shadow pass.
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  function plotDetail(column, row, parent) {
    const rnd = randomness(Math.imul(column, 19801) ^ Math.imul(row, 95957) ^ 610);
    for (let i = 0; i < 28; i++) {
      const x = column * chunkSize + rnd() * chunkSize,
        z = row * chunkSize + rnd() * chunkSize;
      const riverBank = riverDistance(x, z);
      if (
        riverBank < halfChannel + 0.29 ||
        paving(x, z) > 0.32 ||
        houses.some((h) => Math.hypot(x - h.x, z - h.z) < 4.8)
      )
        continue;
      const y = ground(x, z);
      if (i % 3 === 0) {
        const w = 0.08 + rnd() * 0.21;
        part(parent, x, y + 0.033, z, w, 0.09, w * 0.6, i % 2 ? "#8f8b7c" : "#69675f", undefined, rockForm).castShadow =
          false;
      } else if (Math.abs(z) > 15 || riverBank > 12) {
        const size = 0.2 + rnd() * 0.11;
        for (let s = -1; s < 2; s++) {
          const piece = part(
            parent,
            x + s * 0.094,
            y + 0.09,
            z + s * 0.038,
            0.036,
            size,
            0.024,
            s ? "#778065" : "#99937a"
          );
          piece.rotation.z = s * 0.4;
          piece.castShadow = false;
        }
      }
    }
    Surfaces.batch(parent);
  }

  function streamAround(x, z, radius = 18) {
    if (activeInterior) return false;
    for (const house of houses) {
      const near = Math.hypot(x - house.x, z - house.z) < radius + 6;
      if (near) buildHouse(house);
      if (house.group) house.group.visible = near;
    }
    const width = Math.max(16, Math.min(31, radius));
    const [left, top] = indexAt(x - width, z - width),
      [right, bottom] = indexAt(x + width, z + width);
    const region = [left, top, right, bottom].join(":");
    if (region === lastRange) return false;
    lastRange = region;
    for (let row = top; row <= bottom; row++)
      for (let col = left; col <= right; col++) {
        const key = areaKey(col, row);
        if (loaded.has(key)) continue;
        if (
          col * chunkSize > bounds.maxX + 13 ||
          (col + 1) * chunkSize < bounds.minX - 13 ||
          row * chunkSize > bounds.maxZ + 13 ||
          (row + 1) * chunkSize < bounds.minZ - 13
        )
          continue;
        const geometry = new Group(),
          plant = new Group(),
          small = new Group();
        land(geometry, col, row);
        plotTrees(col, row, plant);
        const authored = cells.get(key);
        if (authored) geometry.add(authored.site);
        geometry.add(plant, small);
        if (detail >= 2) plotDetail(col, row, small);
        outdoors.add(geometry);
        loaded.set(key, { geometry, plant, small, authored, col, row });
      }
    for (const [key, section] of loaded) {
      const { geometry, authored, small, col, row } = section;
      if (col >= left - 1 && col <= right + 1 && row >= top - 1 && row <= bottom + 1) {
        const visible = col >= left && col <= right && row >= top && row <= bottom;
        geometry.visible = visible;
        small.visible = detail >= 2;
        continue;
      }
      if (authored) geometry.remove(authored.site);
      disposePlot(geometry);
      outdoors.remove(geometry);
      loaded.delete(key);
    }
    return true;
  }

  function disposePlot(group) {
    group.traverse((object) => {
      if (!object.isMesh) return;
      if (object.isInstancedMesh) {
        object.dispose();
        return;
      }
      if (object.geometry !== cube && object.geometry !== rockForm && object.geometry !== trunkForm)
        object.geometry.dispose();
      if (object.material.vertexColors && object.material !== groundMaterial && object.material !== leafMaterial)
        object.material.dispose();
    });
  }

  function createResident(id, x, z, heading, route, label) {
    const figure = Figures.create(id);
    figure.body.position.set(x, height(x, z), z);
    figure.body.rotation.y = heading;
    actorLayer.add(figure.body);
    const target = { id, label, person: true, x, z, y: height(x, z) + 1.5, level: 0 };
    const resident = { ...figure, target, home: [x, z], heading, route };
    targets.push(target);
    residents.push(resident);
    return resident;
  }
  const player = Figures.create("player");
  actorLayer.add(player.body);
  dressStreets();
  for (const plot of cells.values()) Surfaces.batch(plot.site);
  createResident("elsie", -13.49, 8.32, 1.29, [-15.04, 7.44], "Поговорить с Элси");
  createResident("jonah", -5.95, -17.05, 0.48, [-6.5, -19.9], "Поговорить с Джоной");
  createResident("mabel", 11.65, -2.65, -0.65, [10.7, -2.5], "Поговорить с Мейбл");
  createResident("len", 11.11, 9.45, -1.22, [9.19, 7.35], "Поговорить с Леном");
  createResident("vera", -21.51, -10.95, 0.68, [-21.7, -10.0], "Поговорить с Верой");

  function interiors(house, level = 0) {
    if (house) buildHouse(house);
    activeInterior = house || null;
    interiorLevel = level;
    actorLayer.visible = true;
    outdoors.visible = !house;
    sketches.visible = !house;
    scene.background = house ? new Color("#38363e") : overcast;
    for (const npc of residents) npc.body.visible = !house && npc.near;
    for (const building of houses)
      for (const [index, room] of building.levels) {
        if (!room.group) continue;
        const show = building === house && index === level;
        room.group.visible = show;
        if (show) scene.add(room.group);
        else room.group.removeFromParent();
      }
  }

  function revealPlayer(camera, playerPosition) {
    camera.getWorldDirection(sight);
    let redraw = false;
    if (activeInterior) {
      const house = activeInterior;
      const dx = house.cos * sight.x - house.sin * sight.z,
        dz = house.sin * sight.x + house.cos * sight.z;
      for (const { faces, side, axis } of house.levels.get(interiorLevel).walls) {
        const visible = side * (axis === "x" ? dx : dz) > 0.19;
        if (faces.visible !== visible) {
          faces.visible = visible;
          redraw = true;
        }
      }
      return redraw;
    }
    for (const house of houses) {
      if (!house.group?.visible) continue;
      const [a, b] = local(house, playerPosition.x, playerPosition.z);
      sightPoint.set(a, playerPosition.y - house.y + 0.94, b);
      ray.direction.set(house.cos * sight.x - house.sin * sight.z, sight.y, house.sin * sight.x + house.cos * sight.z);
      ray.origin.copy(sightPoint).addScaledVector(ray.direction, -48);
      house.cover ??= new THREE.Box3(
        new Vector3(-house.w / 2 - 0.23, -0.52, -house.d / 2 - 0.33),
        new Vector3(house.w / 2 + 0.23, house.height + 0.31, house.d / 2 + 0.33)
      );
      const hides = ray.intersectBox(house.cover, sightHit) && sightHit.distanceToSquared(ray.origin) < 48 ** 2;
      const shouldHide = Boolean(hides);
      if (house.exterior.visible === shouldHide) {
        house.exterior.visible = !shouldHide;
        house.shell.visible = shouldHide;
        redraw = true;
      }
    }
    return redraw;
  }

  function animate(clock, dt, state) {
    waterTime.value = clock;
    let moved = false;
    for (const [i, npc] of residents.entries()) {
      npc.near = Math.hypot(npc.body.position.x - state.x, npc.body.position.z - state.z) < 32;
      npc.body.visible = npc.near;
      if (!npc.near) continue;
      const phase = (clock + i * 9) % 44;
      const fraction = clamp(Math.min((phase - 13) / 6, (35 - phase) / 6), 0, 1);
      const [x, z] = npc.home,
        [a, b] = npc.route;
      const dx = lerp(x, a, fraction) - npc.body.position.x,
        dz = lerp(z, b, fraction) - npc.body.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.018 || Math.hypot(npc.target.x - state.x, npc.target.z - state.z) < 2.9) {
        if (npc.legs[0].rotation.x) {
          Figures.pose(npc, 0);
          moved = true;
        }
        continue;
      }
      const step = Math.min(dt * 0.69, distance),
        px = npc.target.x + (dx / distance) * step,
        pz = npc.target.z + (dz / distance) * step;
      npc.body.position.set(px, height(px, pz), pz);
      npc.body.rotation.y = Math.atan2(dx, dz);
      npc.target.x = px;
      npc.target.z = pz;
      npc.target.y = npc.body.position.y + 1.5;
      Figures.pose(npc, Math.sin(clock * 10) * 0.64);
      moved = true;
    }
    return moved;
  }
  function frameFigures(yaw) {
    Figures.frame(player, yaw);
    for (const npc of residents) if (npc.body.visible) Figures.frame(npc, yaw);
  }
  function faceResident(target, x, z) {
    const npc = residents.find((n) => n.target === target);
    npc.body.rotation.y = Math.atan2(x - target.x, z - target.z);
    Figures.pose(npc, 0);
  }
  function gestureResident(id, phase) {
    const npc = residents.find((n) => n.target.id === id);
    if (npc) npc.gesture = phase !== null && phase > 0.14 && phase < 0.61;
  }
  function captureResidents() {
    const snapshot = residents.map((npc) => ({ x: npc.target.x, z: npc.target.z, yaw: npc.body.rotation.y }));
    return () =>
      residents.forEach((npc, index) => {
        const { x, z, yaw } = snapshot[index];
        npc.body.position.set(x, height(x, z), z);
        npc.body.rotation.y = yaw;
        Object.assign(npc.target, { x, z, y: npc.body.position.y + 1.5 });
        Figures.pose(npc, 0);
        npc.gesture = false;
      });
  }

  function consequences(state) {
    latestState = state;
    for (const target of targets) if (target.collect) target.model.visible = !Things.taken(target.id, state);
    waterOpen = Boolean(state.entries.pumpOpen);
    gaugeMaterial.color.set(waterOpen ? "#dbc69f" : "#777061");
    for (const { geometry } of loaded.values()) {
      const canal = geometry.children.find((child) => child.name === "canal");
      if (canal) canal.position.y = waterOpen ? -0.12 : 0;
    }
    signalGlass.material.color.set(
      state.entries.sentDispatch ? "#ecb978" : state.entries.lenOwes ? "#98a98b" : "#777061"
    );
  }
  function setSceneryQuality(level) {
    detail = level;
    waterDetail.value = level;
    for (const section of loaded.values()) {
      if (level >= 2 && !section.small.children.length) plotDetail(section.col, section.row, section.small);
      section.small.visible = level >= 2;
    }
  }
  function setFoliageFocus(position) {
    viewPosition.value.copy(position);
  }

  return {
    scene,
    player,
    targets,
    layout,
    start,
    bounds,
    districts,
    stops,
    roads,
    railway,
    bridges,
    houses,
    landmarks,
    river,
    crossing,
    district,
    stopAt,
    riverDistance,
    ground,
    height,
    floorHeight,
    housePoint,
    insideHouse,
    roomAt,
    stepSurface,
    walkable,
    restorePosition,
    canReachInside,
    streamAround,
    interiors,
    revealPlayer,
    animate,
    frameFigures,
    faceResident,
    gestureResident,
    captureResidents,
    consequences,
    setSceneryQuality,
    setFoliageFocus,
  };
})();
