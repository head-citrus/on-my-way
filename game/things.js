"use strict";

const Things = (() => {
  const boxShape = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(.5, .5, 1, 12);
  const sackShape = new THREE.IcosahedronGeometry(.5, 1);
  const materials = new Map();

  function piece(group, color, x, y, z, w, h, d, geometry = boxShape) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .8 }));
    const mesh = new THREE.Mesh(geometry, materials.get(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  const book = (group, cover, width, depth) => {
    piece(group, "#e0cb9e", .015, .048, 0, width - .034, .065, depth - .023);
    for (const y of [.015, .084]) piece(group, cover, 0, y, 0, width, .022, depth);
    piece(group, cover, -width / 2 + .019, .051, 0, .039, .086, depth);
    piece(group, "#ad9665", .051, .098, -.035, width * .44, .005, depth * .23);
  };

  const paper = (group, w, d, color) => {
    piece(group, color, 0, .014, 0, w, .021, d);
    for (let i = 0; i < 4; i++) {
      piece(group, i === 3 ? "#875745" : "#867558", -.026, .026, (i - 1.5) * d * .16, w * (i === 2 ? .46 : .68), .004, .008);
    }
  };

  const printMaterials = new Map();
  const printShape = new THREE.PlaneGeometry(1, .25);
  function writeInk(map, text) {
    const canvas = map.image;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#5b4633";
    ctx.font = "italic 46px Georgia";
    ctx.textBaseline = "middle";
    ctx.fillText(Locale.t(text), 4, 33, 248);
    map.needsUpdate = true;
  }
  Locale.onChange(() => printMaterials.forEach(({ map }, text) => writeInk(map, text)));

  function ink(group, text, x, z, width) {
    if (!printMaterials.has(text)) {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 64;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      writeInk(map, text);
      printMaterials.set(text, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    }
    const label = new THREE.Mesh(printShape, printMaterials.get(text));
    label.scale.setScalar(width);
    label.position.set(x, .033, z);
    label.rotation.x = -Math.PI / 2;
    group.add(label);
    return label;
  }

  const watchWheel = new THREE.CylinderGeometry(.5, .5, 1, 40);
  const bezelShape = new THREE.TorusGeometry(.144, .012, 8, 40);
  const brass = new THREE.MeshStandardMaterial({ color: "#bc904d", roughness: .34, metalness: .46 });
  const hourHands = [[.014, -.019, .123, -.63], [-.022, .012, .073, .30]];

  function openRegister(group, cover, width, depth, hour) {
    piece(group, cover, 0, .018, 0, width + .035, .031, depth + .033);
    for (const side of [-1, 1]) {
      const x = side * width * .26;
      piece(group, "#b69971", x, .037, 0, width * .48, .029, depth - .005);
      piece(group, "#e1c7a1", x, .058, 0, width * .48, .022, depth);
      for (let i = 1; i < 7; i++) {
        piece(group, i === 4 && side > 0 ? "#976b58" : "#b39b74",
          x, .071, (i - 3.2) * depth * .126, width * .36, .002, .005);
      }
      piece(group, "#a7856a", x - side * width * .14, .072, .008, .004, .002, depth * .75);
    }
    const label = new THREE.Group();
    label.position.y = .043;
    ink(label, hour, width * .22, -.105, width * .25);
    group.add(label);
    piece(group, "#785348", 0, .054, 0, .026, .016, depth + .02, cylinder).rotation.x = Math.PI / 2;
  }

  const types = {
    watch: ["Карманные часы", group => {
      piece(group, "#936d42", 0, .018, 0, .326, .035, .326, watchWheel);
      piece(group, "#c89b5a", 0, .039, 0, .318, .022, .318, watchWheel);
      piece(group, "#eadbbd", 0, .050, 0, .281, .012, .281, watchWheel);
      const bezel = new THREE.Mesh(bezelShape, brass);
      bezel.rotation.x = -Math.PI / 2;
      bezel.position.y = .051;
      group.add(bezel);
      for (let i = 0; i < 60; i++) {
        const a = i * Math.PI / 30;
        const major = i % 5 === 0;
        piece(group, major ? "#594633" : "#9b896d", Math.sin(a) * .119, .057, Math.cos(a) * .119,
          major ? .008 : .003, .003, major ? .017 : .008).rotation.y = a;
      }
      for (const [x, z, depth, turn] of hourHands) {
        piece(group, "#443e35", x, .061, z, .006, .004, depth).rotation.y = turn;
      }
      piece(group, "#ae7c41", 0, .068, 0, .020, .013, .020, watchWheel);
      piece(group, "#b38743", 0, .032, -.167, .043, .048, .057);
      const crown = piece(group, "#cc9757", 0, .033, -.197, .072, .032, .072, watchWheel);
      crown.rotation.x = Math.PI / 2;
      piece(group, "#73533a", -.075, .001, .023, .044, .008, .006).rotation.y = .77;
      piece(group, "#76543a", -.061, .001, .034, .032, .008, .004).rotation.y = .88;
      for (let i = 0; i < 9; i++) {
        piece(group, "#bd9147", Math.sin(i * .49) * (.02 + i * .013), .019, -.217 - i * .017,
          .021, .016, .034).rotation.y = i * .8;
      }
    }],
    slip: ["Клочок с полки", group => {
      piece(group, "#d9c79e", 0, .014, 0, .21, .021, .144);
      ink(group, "Если спросят,", -.030, -.028, .123);
      ink(group, "лодка пустая", .004, .018, .168);
    }],
    unsent: ["Письмо без подписи", group => {
      paper(group, .31, .23, "#cfbc9d");
      ink(group, "Проверьте створку", -.031, .068, .23);
    }],
    seal: ["Сорванная пломба", group => {
      piece(group, "#7b8182", -.045, .031, 0, .146, .056, .147, cylinder);
      piece(group, "#464c52", -.046, .060, .003, .099, .007, .111, cylinder);
      ink(group, "VII", -.042, .004, .071).position.y = .066;
      const link = piece(group, "#514b48", .067, .016, -.010, .15, .026, .016);
      link.rotation.y = .35;
      piece(group, "#796b61", .075, .014, .035, .168, .023, .017).rotation.y = -.27;
    }],
    tin: ["Банка для взносов", group => {
      piece(group, "#6f7a76", 0, .105, 0, .21, .22, .21, cylinder);
      piece(group, "#968b76", 0, .227, 0, .219, .032, .21, cylinder);
      piece(group, "#3d3b3b", 0, .244, 0, .074, .008, .016);
      piece(group, "#9a7a5d", 0, .097, .099, .134, .062, .013);
    }],
    receipt: ["Дубликат квитанции", group => {
      paper(group, .34, .24, "#d3b792");
      piece(group, "#985f45", .092, .029, .067, .055, .007, .057, cylinder);
      ink(group, "№ 17", -.040, -.084, .15);
    }],
    copy: ["Копия ведомости", group => {
      paper(group, .30, .32, "#e1c897");
      piece(group, "#8f7658", -.09, .029, -.066, .008, .005, .205);
      ink(group, "17", -.035, -.112, .09);
    }],
    ledger: ["Книга отправлений", group => openRegister(group, "#704433", .55, .37, "6:10")],
    scaleBook: ["Весовая ведомость", group => openRegister(group, "#86674e", .60, .41, "17")],
    innBook: ["Книга под лампой", group => book(group, "#55605b", .29, .39)],
    postBook: ["Справочник почтмейстера", group => book(group, "#8e7648", .33, .45)],
    letter: ["Письмо у трактира", group => {
      paper(group, .29, .22, "#e9cfa0");
      for (const side of [-1, 1]) {
        piece(group, "#c8ac83", side * .06, .028, 0, .013, .008, .162).rotation.y = side * .83;
      }
      piece(group, "#8b4e40", 0, .035, .01, .068, .025, .063, cylinder);
    }],
    mug: ["Жестяная кружка", group => {
      piece(group, "#929686", 0, .025, 0, .17, .05, .17, cylinder);
      for (let i = 0; i < 12; i++) {
        const a = Math.PI * i / 6;
        piece(group, "#a5a58e", Math.sin(a) * .077, .103, Math.cos(a) * .077, .046, .159, .021).rotation.y = a;
      }
      for (const y of [.081, .148]) piece(group, "#858e81", .104, y, 0, .062, .021, .031);
      piece(group, "#858e81", .132, .114, 0, .020, .080, .031);
    }],
    pail: ["Деревянное ведро", group => {
      piece(group, "#605441", 0, .035, 0, .38, .06, .38, cylinder);
      for (let i = 0; i < 12; i++) {
        const a = Math.PI * i / 6;
        const x = Math.sin(a) * .182, z = Math.cos(a) * .182;
        piece(group, i % 3 ? "#88694a" : "#a17c55", x, .172, z, .101, .312, .028).rotation.y = a;
        for (const y of [.102, .248]) piece(group, "#55564d", x * 1.06, y, z * 1.06, .106, .030, .021).rotation.y = a;
      }
      for (let i = 0; i < 9; i++) {
        const a = i * Math.PI / 8;
        piece(group, "#6a6556", Math.cos(a) * .19, .29 + Math.sin(a) * .17, 0, .078, .026, .026).rotation.z = a + Math.PI / 2;
      }
    }],
    crate: ["Дощатый ящик", group => {
      for (let j = 0; j < 5; j++) {
        const x = (j - 2) * .12;
        piece(group, j % 2 ? "#99744e" : "#a7855e", x, .218, 0, .114, .425, .55);
      }
      for (const x of [-.21, .21]) for (const z of [-.282, .282]) piece(group, "#6d563e", x, .216, z, .054, .45, .032);
    }],
    sack: ["Мешок", group => {
      piece(group, "#bc9f70", 0, .216, .03, .55, .50, .64, sackShape).rotation.y = .29;
      piece(group, "#a18359", 0, .421, -.025, .18, .13, .14, sackShape);
      piece(group, "#68624b", 0, .401, -.026, .137, .027, .11, cylinder);
    }],
    knife: ["Складной нож", group => {
      piece(group, "#544236", -.071, .044, -.007, .218, .074, .089, sackShape);
      piece(group, "#674b33", -.071, .041, 0, .187, .060, .078);
      piece(group, "#7d776d", .031, .040, 0, .103, .052, .085, cylinder);
      piece(group, "#807f74", .128, .039, -.005, .200, .019, .070);
      const point = piece(group, "#aeaca0", .223, .039, -.015, .099, .018, .035);
      point.rotation.y = .34;
      const label = new THREE.Group();
      label.position.y = .041;
      ink(label, "T.W.", -.09, -.001, .106);
      group.add(label);
    }],
    hammer: ["Молоток", group => {
      piece(group, "#936b45", 0, .035, -.064, .035, .035, .27).rotation.y = .17;
      piece(group, "#5b5e56", .018, .048, .07, .16, .062, .069);
      piece(group, "#797b70", .089, .051, .07, .035, .073, .080);
      piece(group, "#64675e", -.060, .043, .08, .045, .052, .052).rotation.y = -.22;
    }],
    lamp: ["Масляный фонарь", group => {
      piece(group, "#655644", 0, .055, 0, .24, .105, .21, cylinder);
      piece(group, "#bb9c65", 0, .195, 0, .167, .198, .152, cylinder);
      for (const x of [-.084, .084]) for (const z of [-.06, .06]) piece(group, "#625a45", x, .205, z, .019, .226, .018);
      piece(group, "#514e40", 0, .333, 0, .207, .059, .181, cylinder);
      piece(group, "#635a43", 0, .402, 0, .030, .101, .034);
    }],
    rope: ["Швартов на причале", group => {
      for (const radius of [.09, .145, .198]) for (let i = 0; i < 14; i++) {
        const a = i * Math.PI / 7;
        piece(group, i % 3 ? "#8f7752" : "#aa8f61", Math.sin(a) * radius, .033, Math.cos(a) * radius, .043, .064, .09).rotation.y = a + Math.PI / 2;
      }
    }],
  };

  function model(type) {
    const group = new THREE.Group();
    types[type][1](group);
    return group;
  }

  const name = type => types[type][0];
  const satchelModels = new Map();
  function satchelModel(type) {
    if (!satchelModels.has(type)) satchelModels.set(type, model(type));
    return satchelModels.get(type);
  }
  const carried = {
    unsignedLetter: ["unsent", "В черновике просят проверить створку. Графа для имени осталась пустой."],
    freightSeal: ["seal", "На свинце различим номер VII. Проволока обрезана с обоих концов."],
    washMug: ["mug", "Элси стянула трещину проволокой. Кружка ещё годится для чая."],
    watch: ["watch", "Латунь потемнела у заводной головки. На крышке две неглубокие царапины."],
    postShelf: ["slip", "Карандашом: «Если спросят, лодка пустая»."],
    millReceipt: ["receipt", "Накладная № 17. Партия принята сухой. Ниже стоит печать перевозчика."],
    maraCopy: ["copy", "Накладная № 17. Удержано за сырой торф. Имен на копии нет."],
    yardMug: ["mug", "На донышке остался бурый след от чая."],
    spareHammer: ["hammer", "На рукояти заметны зарубки от гвоздей."],
    boatKnife: ["knife", "На рукояти ножа вырезаны две буквы. Сталь потемнела от воды."],
  };

  function migrate(saved) {
    if (Array.isArray(saved.items)) return [...new Set(saved.items.filter(id => Object.hasOwn(carried, id)))];
    return [
      saved.watch && "watch", saved.entries?.tookSlip && "postShelf",
      saved.entries?.tookReceipt && "millReceipt", saved.entries?.maraCopy && "maraCopy",
    ].filter(Boolean);
  }

  function taken(id, state) {
    return state.items.includes(id)
      || (id === "boatKnife" && (state.entries.knifeReturned || state.entries.knifeShared))
      || (id === "spareHammer" && state.entries.hammerReturned)
      || (id === "freightSeal" && state.entries.sealReturned);
  }

  // The world and the satchel use identical models. Copies share geometry and materials.
  function viewer(host) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, .05, 100);
    const pivot = new THREE.Group();
    scene.add(pivot, new THREE.HemisphereLight("#f4e3bf", "#7d776d", 2));
    const key = new THREE.DirectionalLight("#fff1da", 2.2);
    key.position.set(-4, 5, 6);
    scene.add(key);
    let renderer, distance = 1, angle = -.38, tilt = .31, zoom = 1;
    let drag, width, height;

    function draw() {
      if (!renderer || !host.clientWidth || !host.clientHeight) return;
      if (width !== host.clientWidth || height !== host.clientHeight) {
        width = host.clientWidth;
        height = host.clientHeight;
        renderer.setSize(width, height, false);
      }
      camera.aspect = width / height;
      camera.position.z = distance / Math.min(1, camera.aspect) / zoom;
      camera.updateProjectionMatrix();
      pivot.rotation.set(tilt, angle, 0);
      renderer.render(scene, camera);
    }

    function show(source) {
      pivot.clear();
      if (!source) return;
      const copy = source.clone();
      copy.position.set(0, 0, 0);
      copy.visible = true;
      const bounds = new THREE.Box3().setFromObject(copy);
      const size = bounds.getSize(new THREE.Vector3()).length();
      copy.position.sub(bounds.getCenter(new THREE.Vector3()));
      pivot.add(copy);
      distance = Math.max(.25, size * 1.85);
      angle = -.38;
      tilt = .47;
      zoom = 1;
      if (!renderer) {
        try {
          renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        } catch {
          host.dataset.unavailable = "true";
          return;
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        host.append(renderer.domElement);
        new ResizeObserver(draw).observe(host);
      }
      delete host.dataset.unavailable;
      draw();
    }

    function turn(x, y) {
      angle += x;
      tilt = THREE.MathUtils.clamp(tilt + y, -Math.PI / 2, Math.PI / 2);
      draw();
    }
    function scale(factor) {
      zoom = THREE.MathUtils.clamp(zoom * factor, .65, 2.5);
      draw();
    }

    host.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      drag = [event.pointerId, event.clientX, event.clientY];
      host.setPointerCapture(event.pointerId);
    });
    host.addEventListener("pointermove", event => {
      if (drag?.[0] !== event.pointerId) return;
      turn((event.clientX - drag[1]) * .012, (event.clientY - drag[2]) * .012);
      drag[1] = event.clientX;
      drag[2] = event.clientY;
    });
    host.addEventListener("lostpointercapture", () => { drag = undefined; });
    host.addEventListener("wheel", event => {
      event.preventDefault();
      scale(event.deltaY < 0 ? 1.13 : 1 / 1.13);
    }, { passive: false });

    return { show, turn, scale };
  }
  return { model, name, carried, migrate, taken, viewer, satchelModel };
})();
