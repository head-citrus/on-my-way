"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const view = $("view");
  const journal = $("journal");
  const conversation = $("conversation");
  const interaction = $("interaction");
  const keys = new Set();
  const storageKey = "on-my-way.elderbrook.v1";
  const fresh = () => ({ x: -8, z: 7.6, yaw: .45, clock: 0, watch: false, entries: {}, cargo: null, cargoAt: 0, adaSource: null, seeds: null, speech: 0, unread: false });
  let state = fresh();
  let persistent = true;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.z) && Number.isFinite(saved.yaw)
      && saved.entries && World.walkable(saved.x, saved.z)) state = { ...state, ...saved };
  } catch {
    // Play remains available when the browser restricts storage on local files.
    persistent = false;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch {
    $("error").hidden = false;
    return;
  }
  renderer.setPixelRatio(.64);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.26;
  view.append(renderer.domElement);
  const scene = World.scene;
  const sky = new THREE.HemisphereLight("#ffedc7", "#889474", 1.62);
  scene.add(sky);
  const sun = new THREE.DirectionalLight("#fff0cf", 2.45);
  sun.position.set(-23, 36, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 33;
  sun.shadow.camera.bottom = -31;
  sun.shadow.camera.far = 93;
  sun.shadow.normalBias = .045;
  sun.shadow.bias = -.00012;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  scene.add(sun);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 135);
  const look = new THREE.Vector3(state.x, 0, state.z);
  const offset = new THREE.Vector3();
  const marker = new THREE.Vector3();
  const { body, legs } = World.player;
  body.position.set(state.x, World.height(state.x, state.z), state.z);
  let nearest = null;
  let activeHouse = null;
  let currentLocation = "";
  let toastTimer;
  let lastTime = 0;
  let saveAt = 0;
  let dirty = false;
  let stride = 0;
  let needsRender = true;
  let lastWorldTick = 0;
  let lastLightMinute = -1;
  let savedClock = 0;

  function resize() {
    const { clientWidth: width, clientHeight: height } = view;
    if (!width || !height) return;
    const aspect = width / height;
    const half = Math.max(12.1, 10.1 / aspect);
    camera.top = half;
    camera.bottom = -half;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    needsRender = true;
  }
  new ResizeObserver(resize).observe(view);
  resize();

  function save() {
    if (persistent) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        persistent = false;
      }
    }
    $("save-status").textContent = persistent ? "" : "Сохранение недоступно";
    savedClock = state.clock;
    dirty = false;
  }

  function note(id, text, quiet = false) {
    if (state.entries[id]) return;
    state.entries[id] = text;
    if (Story.practice.has(id)) state.speech += 1;
    World.consequences(state);
    World.showLetter(Story.letterArrived(state));
    sun.shadow.needsUpdate = true;
    needsRender = true;
    state.unread = true;
    $("unread").hidden = false;
    if (!quiet) {
      $("toast").textContent = "Новая запись в дневнике";
      $("toast").hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { $("toast").hidden = true; }, 2450);
    }
    save();
  }

  const minuteOfDay = () => (430 + Math.floor(state.clock * 1.2)) % 1440;

  function timeForJournal() {
    const minute = minuteOfDay();
    const hour = Math.floor(minute / 60);
    if (state.watch) return `Карманные часы · ${String(hour).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    if (hour < 5 || hour >= 21) return "По темноте, наверное, ночь.";
    if (hour < 8) return "По свету, похоже, раннее утро.";
    if (hour < 11) return "Ещё утро, судя по солнцу.";
    if (hour < 14) return "Солнце высоко. Должно быть, около полудня.";
    if (hour < 17) return "Судя по теням, уже после полудня.";
    return "Похоже, близится вечер.";
  }

  function showJournal() {
    if (conversation.open) return;
    if (journal.open) {
      journal.close();
      return;
    }
    const items = Object.values(state.entries).reverse().map(([title, detail]) => {
      const row = document.createElement("li");
      const heading = document.createElement("b");
      const paragraph = document.createElement("p");
      heading.textContent = title;
      paragraph.textContent = detail;
      row.append(heading, paragraph);
      return row;
    });
    $("entries").replaceChildren(...items);
    $("journal-time").textContent = timeForJournal();
    $("empty-journal").hidden = items.length > 0;
    state.unread = false;
    $("unread").hidden = true;
    save();
    keys.clear();
    journal.showModal();
    $("journal-button").setAttribute("aria-expanded", "true");
  }

  function renderConversation([speaker, speech, choices]) {
    $("speaker").textContent = speaker;
    $("speech").textContent = speech;
    $("choices").replaceChildren(...choices.map(choice => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = choice.label;
      button.addEventListener("click", () => {
        const next = choice.run?.();
        if (next) {
          renderConversation(next);
          $("choices").firstElementChild.focus();
        } else conversation.close();
      });
      return button;
    }));
  }

  function interact() {
    if (!nearest || journal.open || conversation.open) return;
    const result = Story.interact(nearest.id, state, note);
    if (!result) return;
    Portraits.draw($("portrait"), nearest.id);
    renderConversation(result);
    keys.clear();
    conversation.showModal();
  }

  $("journal-button").addEventListener("click", showJournal);
  $("interact-button").addEventListener("click", interact);
  for (const dialog of [journal, conversation]) {
    dialog.querySelector(".close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right
        || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }
  journal.addEventListener("close", () => $("journal-button").setAttribute("aria-expanded", "false"));
  $("reset").addEventListener("click", () => {
    if (!window.confirm("Удалить записи и вернуться к началу?")) return;
    state = fresh();
    body.position.set(state.x, World.height(state.x, state.z), state.z);
    body.rotation.y = Math.PI;
    look.set(state.x, 0, state.z);
    for (const leg of legs) leg.rotation.x = 0;
    journal.close();
    note("arrival", Story.opening, true);
  });

  const movement = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyQ", "KeyR"]);
  window.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === "KeyJ" && !event.repeat) {
      showJournal();
      return;
    }
    if (conversation.open || journal.open) return;
    if (movement.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    } else if (event.code === "KeyE" && !event.repeat) interact();
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => { keys.clear(); if (dirty) save(); });
  window.addEventListener("pagehide", save);
  for (const button of document.querySelectorAll("[data-key]")) {
    const key = button.dataset.key;
    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      keys.add(key);
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
      button.addEventListener(event, () => keys.delete(key));
    }
  }

  function move(dt) {
    const yaw = state.yaw;
    const horizontal = Number(keys.has("KeyD") || keys.has("ArrowRight"))
      - Number(keys.has("KeyA") || keys.has("ArrowLeft"));
    const vertical = Number(keys.has("KeyS") || keys.has("ArrowDown"))
      - Number(keys.has("KeyW") || keys.has("ArrowUp"));
    const turn = Number(keys.has("KeyR")) - Number(keys.has("KeyQ"));
    if (turn) {
      state.yaw = (yaw + turn * dt * 1.85) % (2 * Math.PI);
      dirty = true;
      needsRender = true;
    }
    let needsStep = false;
    if (horizontal || vertical) {
      const scale = 5.1 * dt / Math.hypot(horizontal, vertical);
      const dx = (Math.cos(yaw) * horizontal + Math.sin(yaw) * vertical) * scale;
      const dz = (Math.cos(yaw) * vertical - Math.sin(yaw) * horizontal) * scale;
      const previousX = state.x;
      const previousZ = state.z;
      if (World.walkable(state.x + dx, state.z)) state.x += dx;
      if (World.walkable(state.x, state.z + dz)) state.z += dz;
      const step = Math.hypot(state.x - previousX, state.z - previousZ);
      needsStep = step > .0001;
      if (needsStep) {
        body.rotation.y = Math.atan2(dx, dz);
        stride += step * 6.5;
        dirty = true;
      }
    }
    const legAngle = horizontal || vertical
      ? (needsStep ? Math.sin(stride) * .54 : 0)
      : legs[0].rotation.x * Math.exp(-15 * dt);
    if (Math.abs(legAngle - legs[0].rotation.x) > .0001) {
      legs[0].rotation.x = legAngle;
      legs[1].rotation.x = -legAngle;
      sun.shadow.needsUpdate = true;
      needsRender = true;
    }
  }

  function updatePlace() {
    const house = World.insideHouse(state.x, state.z);
    if (house !== activeHouse) {
      World.interiors(house);
      sun.shadow.needsUpdate = true;
      needsRender = true;
      activeHouse = house;
      if (house) note("house-" + house.location, Story.visit(house.location));
    }
    const onBridge = World.bridgeside(state.x, state.z);
    if (onBridge && state.x > 4 && state.x < 9) note("bridge", Story.notes.bridge);
    const location = house?.location ?? (onBridge ? "Мост через Уинн"
      : state.x > 16 && state.z < -3 ? "Восточный холм"
      : state.x > -2 && state.x < 3 && state.z > 3 && state.z < 12 ? "Старый причал" : "Элдербрук");
    if (location !== currentLocation) {
      $("location-name").textContent = location;
      currentLocation = location;
    }
  }

  function updatePrompt() {
    nearest = null;
    let range = 2.25;
    for (const target of World.targets) {
      if (target.house && target.house !== activeHouse) continue;
      if (target.id === "watch" && state.watch) continue;
      if (target.id === "cargoLetter" && !Story.letterArrived(state)) continue;
      const distance = Math.hypot(state.x - target.x, state.z - target.z);
      if (distance < range) {
        nearest = target;
        range = distance;
      }
    }
    if (nearest && !journal.open && !conversation.open) {
      marker.set(nearest.x, nearest.y + .40, nearest.z).project(camera);
      interaction.style.left = `${(1 + marker.x) * 50}%`;
      interaction.style.top = `${(1 - marker.y) * 50}%`;
      $("interact-button").lastElementChild.textContent = nearest.label;
      interaction.hidden = false;
    } else interaction.hidden = true;
  }

  function draw(time) {
    const dt = Math.min((time - (lastTime || time)) / 1000, .05);
    lastTime = time;
    move(dt);
    if (World.streamAround(state.x, state.z)) {
      sun.shadow.needsUpdate = true;
      needsRender = true;
    }
    const paused = journal.open || conversation.open || document.hidden;
    if (!paused && time - lastWorldTick > 95) {
      const elapsed = Math.min((time - (lastWorldTick || time)) / 1000, .22);
      state.clock += elapsed;
      if (World.animate(state.clock, elapsed, state, paused)) sun.shadow.needsUpdate = true;
      if (World.showLetter(Story.letterArrived(state))) sun.shadow.needsUpdate = true;
      if (state.clock - savedClock >= 10) dirty = true;
      const minute = Math.floor(minuteOfDay() / 4) * 4;
      if (minute !== lastLightMinute) {
        const angle = (minute - 360) * Math.PI / 720;
        const daylight = Math.max(0, Math.sin(angle));
        sun.position.set(-Math.cos(angle) * 27, 8 + daylight * 36, 12);
        const twilight = THREE.MathUtils.smoothstep(daylight, 0, .24);
        sun.intensity = .16 + twilight * .65 + daylight * 2.35;
        sky.intensity = .38 + twilight * .72 + daylight * 1.03;
        sun.shadow.needsUpdate = true;
        lastLightMinute = minute;
      }
      needsRender = true;
      lastWorldTick = time;
    }
    updatePlace();
    const ground = World.height(state.x, state.z) + (activeHouse ? .19 : 0);
    if (body.position.x !== state.x || body.position.z !== state.z || body.position.y !== ground) {
      body.position.set(state.x, ground, state.z);
      sun.shadow.needsUpdate = true;
      needsRender = true;
    }
    offset.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
    const smoothing = 1 - Math.exp(-10 * dt);
    const focusX = state.x - offset.x * 3.75 - look.x;
    const focusZ = state.z - offset.z * 3.75 - look.z;
    const focusY = ground * .75 - look.y;
    if (Math.abs(focusX) + Math.abs(focusZ) + Math.abs(focusY) > .001) {
      look.x += focusX * smoothing;
      look.z += focusZ * smoothing;
      look.y += focusY * smoothing;
      needsRender = true;
    }
    camera.position.copy(look).addScaledVector(offset, 29);
    camera.position.y += 25.5;
    camera.lookAt(look);
    camera.updateMatrixWorld();
    $("compass-rose").style.transform = `rotate(${-state.yaw}rad)`;
    updatePrompt();
    if (dirty && time > saveAt) {
      save();
      saveAt = time + 750;
    }
    if (needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
    requestAnimationFrame(draw);
  }

  World.streamAround(state.x, state.z);
  World.interiors(null);
  World.consequences(state);
  note("arrival", Story.opening, true);
  $("unread").hidden = !state.unread;
  save();
  requestAnimationFrame(draw);
})();
