"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const t = Locale.t;
  const frontMenu = $("front-menu");
  const resetConfirm = $("reset-confirm");
  let hasProgress = false;
  let started = false;
  let menuPage = "actions";
  $("language").value = Preferences.values.language;
  $("language").addEventListener("change", event => Locale.set(event.target.value));
  frontMenu.showModal();
  const view = $("view");
  const journal = $("journal");
  const inventory = $("inventory");
  const inspection = $("inspection");
  const objectView = Things.viewer($("object-model"));
  const stamina = $("stamina");
  const conversation = $("conversation");
  const map = $("map");
  const developer = $("developer");
  const locationName = $("location-name");
  const interactButton = $("interact-button");
  const interaction = $("interaction");
  const quickInteract = $("quick-interact");
  const watchDisplay = $("watch-display");
  const watchTime = $("watch-time");
  const keys = new Set();
  const storageKey = "on-my-way.elderbrook.v1";
  const fresh = () => ({ layout: World.layout, level: 0, zoom: .38, survey: {}, ...World.start, clock: 0, watch: false, items: [], entries: {}, speech: 0, unread: false });
  let state = fresh();
  let persistent = true;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.z) && Number.isFinite(saved.yaw)
      && saved.entries) {
      const sameMap = saved.layout === World.layout;
      const savedLevel = sameMap && [-1, 0, 1].includes(saved.level) ? saved.level : 0;
      const position = sameMap ? World.restorePosition(saved.x, saved.z, savedLevel) : undefined;
      const items = Things.migrate(saved);
      state = { ...state, ...saved, ...(position ?? World.start), layout: World.layout, level: position ? savedLevel : 0,
        survey: sameMap ? saved.survey ?? {} : {}, items, watch: items.includes("watch") };
      hasProgress = true;
    }
  } catch {
    // Play remains available when the browser restricts storage on local files.
    persistent = false;
  }

  state.zoom = Number.isFinite(state.zoom) ? THREE.MathUtils.clamp(state.zoom, 0, 1) : .38;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  } catch {
    $("error").hidden = false;
    $("front-error").hidden = false;
    $("front-actions").hidden = true;
    frontMenu.addEventListener("cancel", event => event.preventDefault());
    return;
  }
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.07;
  view.append(renderer.domElement);
  const scene = World.scene;
  const sky = new THREE.HemisphereLight("#d6dde4", "#8d7f78", 1.40);
  scene.add(sky);
  const sun = new THREE.DirectionalLight("#f2dbc5", 1.85);
  const lightOffset = new THREE.Vector3(-23, 36, 11);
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
  scene.add(sun, sun.target);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 135);
  const look = new THREE.Vector3(state.x, 0, state.z);
  const offset = new THREE.Vector3();
  const marker = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  const bounds = new THREE.Box3();
  const range = 2.25;
  let aspect = 1;
  let zoom = state.zoom;
  let interiorBlend = 0;
  const { body, legs } = World.player;
  body.position.set(state.x, World.height(state.x, state.z), state.z);
  let nearest = null;
  let activeHouse;
  let visibleLevel;
  const streamed = new THREE.Vector3(Infinity, Infinity, Infinity);
  let thresholdAnimation;
  let currentLocation = "";
  let locationAnimation;
  let toastTimer;
  let lastTime = 0;
  let saveAt = 0;
  let dirty = false;
  let stride = 0;
  let energy = 100;
  let exhausted = false;
  let recoveryDelay = 0;
  let conversationTarget;
  let lineSince = 0;
  let needsRender = true;
  let lastWorldTick = 0;
  let lastLightMinute = -1;
  let lastWaterAt = 0;
  let lastActorsAt = 0;
  let savedClock = 0;
  let regularSession;
  let nextFootfall = Math.PI * .5;
  let lastSoundAt = 0;
  let pendingShadow = true;
  let lastShadowAt = -Infinity;
  let quality;

  function applyQuality() {
    quality = Preferences.presets[Preferences.values.quality];
    renderer.setPixelRatio(quality.pixels);
    renderer.toneMappingExposure = 1.07 * Preferences.values.brightness;
    scene.fog.density = quality.fog;
    const shadows = Preferences.values.shadows ?? quality.shadow > 0;
    renderer.shadowMap.enabled = sun.castShadow = shadows;
    const size = shadows ? Math.min(quality.shadow || 768, renderer.capabilities.maxTextureSize) : 0;
    if (!size || sun.shadow.mapSize.x !== size) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      if (size) sun.shadow.mapSize.set(size, size);
    }
    World.setSceneryQuality(quality.level);
    lastShadowAt = -Infinity;
    pendingShadow = true;
    resize();
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = view;
    if (!width || !height) return;
    aspect = width / height;
    renderer.setSize(width, height, false);
    needsRender = true;
  }
  new ResizeObserver(resize).observe(view);
  applyQuality();

  function save() {
    if (!started) return;
    if (!regularSession) hasProgress = true;
    if (persistent && !regularSession) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        persistent = false;
      }
    }
    $("save-status").textContent = persistent ? "" : t("Сохранение недоступно");
    savedClock = state.clock;
    dirty = false;
  }

  function note(id, text, quiet = false) {
    if (state.entries[id]) return;
    state.entries[id] = text;
    if (Story.practice.has(id)) state.speech += 1;
    World.consequences(state);
    sun.shadow.needsUpdate = true;
    needsRender = true;
    state.unread = true;
    $("unread").hidden = false;
    if (!quiet) {
      $("toast").textContent = t("Новая запись в дневнике");
      $("toast").hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { $("toast").hidden = true; }, 2450);
    }
    save();
  }

  const minuteOfDay = () => (430 + Math.floor(state.clock * 1.2)) % 1440;

  function exactTime() {
    const minute = minuteOfDay();
    return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  }

  function updateWatch() {
    watchDisplay.hidden = !state.watch;
    if (!state.watch) return;
    const time = exactTime();
    if (watchTime.textContent === time) return;
    watchTime.textContent = time;
    watchDisplay.dateTime = time;
  }

  function timeForJournal() {
    if (state.watch) return t("Карманные часы · ") + exactTime();
    const hour = Math.floor(minuteOfDay() / 60);
    if (hour < 5 || hour >= 21) return t("По темноте, наверное, ночь.");
    if (hour < 8) return t("По свету, похоже, раннее утро.");
    if (hour < 11) return t("Ещё утро, судя по солнцу.");
    if (hour < 14) return t("Солнце высоко. Должно быть, около полудня.");
    if (hour < 17) return t("Судя по теням, уже после полудня.");
    return t("Похоже, близится вечер.");
  }

  function showJournal() {
    if (!journal.open && modalOpen()) return;
    if (journal.open) {
      journal.close();
      return;
    }
    const items = Object.values(state.entries).reverse().map(([title, detail]) => {
      const row = document.createElement("li");
      const heading = document.createElement("b");
      const paragraph = document.createElement("p");
      heading.textContent = t(title);
      paragraph.textContent = t(detail);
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

  function showObject(model, name, detail, actions = []) {
    $("object-name").textContent = t(name);
    $("object-model").setAttribute("aria-label", t(name));
    $("object-detail").textContent = detail ? t(detail) : "";
    $("object-detail").hidden = !detail;
    $("object-actions").replaceChildren(...actions.map(([label, run]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = t(label);
      button.addEventListener("click", run);
      return button;
    }));
    objectView.show(model);
    $("object-unavailable").hidden = !$("object-model").dataset.unavailable;
  }

  for (const button of $("object-view").querySelectorAll("[data-rotate]")) {
    const [x, y] = { left: [-.30, 0], right: [.30, 0], up: [0, -.26], down: [0, .26] }[button.dataset.rotate];
    button.addEventListener("click", () => objectView.turn(x, y));
  }
  for (const button of $("object-view").querySelectorAll("[data-scale]")) {
    button.addEventListener("click", () => objectView.scale(Number(button.dataset.scale)));
  }

  let selectedItem;
  function showInventory() {
    if (inventory.open) {
      inventory.close();
      return;
    }
    if (modalOpen()) return;
    if (!state.items.includes(selectedItem)) selectedItem = state.items[0];
    const items = $("inventory-items");
    function selectItem(id) {
      selectedItem = id;
      for (const button of items.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button.dataset.item === id));
      }
      const [type, detail] = Things.carried[id];
      showObject(Things.satchelModel(type), Things.name(type), detail);
    }
    items.replaceChildren(...state.items.map(id => {
      const [type] = Things.carried[id];
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.item = id;
      button.textContent = t(Things.name(type));
      button.addEventListener("click", () => selectItem(id));
      row.append(button);
      return row;
    }));
    $("empty-inventory").hidden = Boolean(selectedItem);
    $("inventory-layout").hidden = !selectedItem;
    if (selectedItem) $("inventory-preview").append($("object-view"));
    keys.clear();
    inventory.showModal();
    if (selectedItem) selectItem(selectedItem);
  }

  function collect(id, quiet = false) {
    if (state.items.includes(id)) return;
    state.items.push(id);
    state.watch = state.items.includes("watch");
    const entry = Story.pickupNotes[id];
    if (entry) note(entry, Story.notes[entry], quiet);
    if (!quiet) {
      $("toast").textContent = t("Предмет в сумке") + " · " + t(Things.name(Things.carried[id][0]));
      $("toast").hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { $("toast").hidden = true; }, 2450);
    }
    World.consequences(state);
    pendingShadow = needsRender = true;
    save();
  }

  function inspect(target) {
    const observation = Story.notes[target.id];
    if (observation) note(target.id, observation);
    const actions = [];
    if (target.collect) {
      actions.push(["Взять", () => {
        collect(target.id);
        inspection.close();
      }]);
    }
    $("inspection-preview").append($("object-view"));
    keys.clear();
    inspection.showModal();
    showObject(target.model, target.label, observation?.[1], actions);
  }

  const rapportToggle = $("rapport-toggle");
  const rapportThought = $("rapport-thought");
  function describeRapport(show) {
    rapportThought.hidden = !show;
    rapportToggle.setAttribute("aria-expanded", String(show));
  }

  rapportToggle.addEventListener("pointerenter", event => {
    if (event.pointerType === "mouse") describeRapport(true);
  });
  rapportToggle.addEventListener("pointerleave", () => {
    if (!rapportToggle.matches(":focus-visible")) describeRapport(false);
  });
  rapportToggle.addEventListener("focus", () => {
    if (rapportToggle.matches(":focus-visible")) describeRapport(true);
  });
  rapportToggle.addEventListener("blur", () => describeRapport(false));
  rapportToggle.addEventListener("click", event => {
    if (event.pointerType !== "mouse") describeRapport(true);
  });
  conversation.addEventListener("close", () => {
    describeRapport(false);
    World.gestureResident(conversationTarget, null);
    conversationTarget = undefined;
    needsRender = true;
  });

  function renderConversation([speaker, speech, choices], spoken) {
    lineSince = performance.now();
    $("speaker").textContent = t(speaker);
    const playerLine = $("player-line");
    playerLine.textContent = spoken ? t(spoken) : "";
    playerLine.hidden = !spoken;
    $("speech").textContent = t(speech);
    const impression = Story.impression(conversationTarget, state);
    $("rapport").hidden = !impression;
    if (impression) {
      const [score, thought] = impression;
      $("rapport").dataset.score = String(score);
      rapportThought.textContent = t(thought);
    }
    $("choices").replaceChildren(...choices.map(choice => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = t(choice.label);
      button.addEventListener("click", () => {
        const next = choice.run?.();
        if (next) {
          renderConversation(next, choice.spoken ? choice.label : null);
          $("choices").firstElementChild.focus();
        } else conversation.close();
      });
      return button;
    }));
    if (!Preferences.values.reducedMotion && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const motion = [
        [playerLine, 0, 170],
        [$("portrait"), 0, 350],
        [$("speech"), spoken ? 95 : 18, 245],
        [$("choices"), spoken ? 220 : 135, 250],
      ];
      for (const [element, delay, duration] of motion) {
        if (element.hidden) continue;
        element.getAnimations().forEach(animation => animation.cancel());
        const portrait = element.id === "portrait";
        element.animate(
          [{ opacity: portrait ? .84 : .12, transform: portrait ? "scale(.986)" : "translateY(5px)" },
            { opacity: 1, transform: "none" }],
          { duration, delay, fill: "backwards", easing: "cubic-bezier(.2,.6,.35,1)" }
        );
      }
    }
  }

  const modalOpen = () => frontMenu.open || resetConfirm.open || journal.open || inventory.open
    || inspection.open || conversation.open || map.open || developer.open;

  function canInteract(target) {
    return (target.house ?? null) === (activeHouse ?? null)
      && (!target.collect || !Things.taken(target.id, state))
      && (!activeHouse || target.level === state.level)
      && Math.hypot(state.x - target.x, state.z - target.z) <= range
      && (!activeHouse || World.canReachInside(activeHouse, state.x, state.z, target));
  }

  function interact(target) {
    if (!target || modalOpen() || !canInteract(target)) return;
    if (target.stairs) {
      const step = target.stairs;
      const place = World.restorePosition(step.x, step.z, step.level);
      if (!place) return;
      keys.clear();
      relocate(place.x, place.z, step.level);
      save();
      return;
    }
    if (target.observation || target.action) {
      const entry = Story.notes[target.id];
      if (target.observation) note(target.id, entry, true);
      const pumpWasOpen = Boolean(state.entries.pumpOpen);
      const text = target.action ? Story.use(target.id, state, note) : entry[1];
      if (!text) return;
      if (!pumpWasOpen && state.entries.pumpOpen) Soundscape.mechanism(zoom);
      $("toast").textContent = t(text);
      $("toast").hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5250);
      return;
    }
    if (!target.person) {
      inspect(target);
      return;
    }
    const result = Story.interact(target.id, state, note);
    if (!result) return;
    conversationTarget = target.id;
    World.faceResident(target, state.x, state.z);
    body.rotation.y = Math.atan2(target.x - state.x, target.z - state.z);
    Figures.pose(World.player, 0);
    pendingShadow = needsRender = true;
    describeRapport(false);
    Portraits.draw($("portrait"), target.id);
    renderConversation(result);
    keys.clear();
    conversation.showModal();
  }

  $("journal-button").addEventListener("click", showJournal);
  $("inventory-button").addEventListener("click", showInventory);
  interactButton.addEventListener("click", () => interact(nearest));
  quickInteract.addEventListener("click", () => interact(nearest));
  view.addEventListener("click", event => {
    if (event.button !== 0 || modalOpen()) return;
    const rect = view.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    let targetHit;
    let distance = Infinity;
    for (const target of World.targets) {
      if (!canInteract(target)) continue;
      let depth;
      if (target.model) {
        const intersections = ray.intersectObject(target.model, true);
        if (!intersections.length) continue;
        depth = intersections[0].distance;
      } else {
        const width = target.observation ? .72 : .36;
        bounds.min.set(target.x - width, target.y - (target.person ? 1.65 : .55), target.z - width);
        bounds.max.set(target.x + width, target.y + .18, target.z + width);
        if (!ray.ray.intersectBox(bounds, hit)) continue;
        depth = ray.ray.origin.distanceTo(hit);
      }
      if (depth < distance) {
        distance = depth;
        targetHit = target;
      }
    }
    interact(targetHit);
  });
  function changeZoom(amount) {
    if (modalOpen()) return;
    state.zoom = THREE.MathUtils.clamp(state.zoom + amount, 0, 1);
    dirty = true;
  }
  view.addEventListener("wheel", event => {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 110 : 1;
    changeZoom(THREE.MathUtils.clamp(event.deltaY * scale * .0018, -.23, .23));
  }, { passive: false });
  $("zoom-in").addEventListener("click", () => changeZoom(-.2));
  $("zoom-out").addEventListener("click", () => changeZoom(.2));

  function showMap() {
    if (map.open) {
      map.close();
      return;
    }
    if (modalOpen()) return;
    keys.clear();
    map.showModal();
    FieldMap.open($("map-canvas"), state);
  }
  $("map-button").addEventListener("click", showMap);
  map.addEventListener("close", FieldMap.close);
  for (const button of map.querySelectorAll("[data-map]")) {
    button.addEventListener("click", () => FieldMap.command(button.dataset.map));
  }
  for (const button of document.querySelectorAll("[data-zoom]")) {
    button.addEventListener("click", () => changeZoom(Number(button.dataset.zoom)));
  }
  for (const dialog of [journal, inventory, inspection, conversation, map, developer]) {
    dialog.querySelector(".close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right
        || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }
  journal.addEventListener("close", () => $("journal-button").setAttribute("aria-expanded", "false"));
  function resetRun() {
    state = fresh();
    energy = 100;
    exhausted = false;
    recoveryDelay = 0;
    zoom = state.zoom;
    body.rotation.y = Math.PI;
    Figures.pose(World.player, 0);
    stride = 0;
    nextFootfall = Math.PI * .5;
    relocate(state.x, state.z);
    note("cutArrival", Story.opening, true);
  }
  $("reset").addEventListener("click", () => resetConfirm.showModal());
  $("cancel-reset").addEventListener("click", () => resetConfirm.close());
  $("confirm-reset").addEventListener("click", () => {
    resetConfirm.close();
    journal.close();
    resetRun();
  });

  function selectMenu(page) {
    menuPage = page;
    $("front-actions").hidden = page !== "actions";
    $("front-settings").hidden = page !== "settings";
    $("front-confirm").hidden = page !== "confirm";
    $("front-controls").hidden = page !== "controls";
    $("continue-game").hidden = !hasProgress && !started;
    $("continue-game").classList.toggle("front-primary", hasProgress || started);
    $("new-game").classList.toggle("front-primary", !hasProgress && !started);
    $("continue-game").textContent = t(started ? "Вернуться к игре" : "Продолжить");
    const focus = page === "settings" ? document.querySelector("[data-settings][aria-pressed=true]")
      : page === "controls" ? $("back-controls") : page === "confirm" ? $("cancel-new")
      : $("continue-game").hidden ? $("new-game") : $("continue-game");
    focus.focus();
  }

  function showFront() {
    if (modalOpen()) return;
    keys.clear();
    save();
    frontMenu.showModal();
    selectMenu("actions");
  }

  function enterGame(newGame) {
    started = true;
    currentLocation = "";
    frontMenu.close();
    keys.clear();
    if (newGame) resetRun();
    else {
      note("cutArrival", Story.opening, true);
      save();
    }
  }

  function selectSettings(panel) {
    for (const button of document.querySelectorAll("[data-settings]")) {
      const active = button.dataset.settings === panel;
      button.setAttribute("aria-pressed", String(active));
      $(button.getAttribute("aria-controls")).hidden = !active;
    }
  }
  for (const button of document.querySelectorAll("[data-settings]")) {
    button.addEventListener("click", () => selectSettings(button.dataset.settings));
  }
  selectSettings("display");

  function updateSettingsLabels() {
    $("graphics-hint").textContent = t(quality.hint);
    $("shadows").checked = renderer.shadowMap.enabled;

    $("fullscreen").textContent = t(document.fullscreenElement ? "Выйти из полноэкранного режима" : "Полноэкранный режим");
  }
  $("graphics").value = Preferences.values.quality;
  updateSettingsLabels();
  $("graphics").addEventListener("change", event => {
    Preferences.set("quality", event.target.value);
    Preferences.set("shadows", null);
    applyQuality();
    updateSettingsLabels();
  });
  for (const id of ["volume", "ambience", "steps"]) {
    const input = $(id);
    const output = $(id + "-value");
    input.value = Math.round(Preferences.values[id] * 100);
    output.value = input.value + "%";
    input.addEventListener("input", () => {
      const volume = Number(input.value) / 100;
      Preferences.set(id, volume);
      if (id === "volume") Soundscape.setVolume(volume);
      output.value = input.value + "%";
    });
  }
  for (const [id, key] of [["brightness", "brightness"], ["camera-speed", "cameraSpeed"]]) {
    const input = $(id);
    const output = $(id + "-value");
    input.value = Math.round(100 * Preferences.values[key]);
    output.value = input.value + "%";
    input.addEventListener("input", () => {
      Preferences.set(key, Number(input.value) / 100);
      output.value = input.value + "%";
      if (key === "brightness") {
        renderer.toneMappingExposure = 1.07 * Preferences.values.brightness;
        needsRender = true;
      }
    });
  }
  $("shadows").addEventListener("change", event => {
    Preferences.set("shadows", event.target.checked);
    applyQuality();
    updateSettingsLabels();
  });
  for (const [id, key] of [["reduced-motion", "reducedMotion"], ["stamina-setting", "staminaHud"]]) {
    const input = $(id);
    input.checked = Preferences.values[key];
    input.addEventListener("change", () => {
      Preferences.set(key, input.checked);
      document.body.classList.toggle("reduce-motion", Preferences.values.reducedMotion);
    });
  }
  document.body.classList.toggle("reduce-motion", Preferences.values.reducedMotion);
  $("fullscreen").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      const error = $("front-error");
      error.textContent = t("Полноэкранный режим недоступен.");
      error.hidden = false;
    }
  });
  document.addEventListener("fullscreenchange", updateSettingsLabels);
  $("open-menu").addEventListener("click", showFront);
  $("open-settings").addEventListener("click", () => selectMenu("settings"));
  $("open-controls").addEventListener("click", () => selectMenu("controls"));
  $("back-controls").addEventListener("click", () => selectMenu("actions"));
  $("back-settings").addEventListener("click", () => selectMenu("actions"));
  $("continue-game").addEventListener("click", () => enterGame(false));
  $("new-game").addEventListener("click", () => {
    if (hasProgress || started) selectMenu("confirm");
    else enterGame(true);
  });
  $("confirm-new").addEventListener("click", () => {
    if (regularSession) {
      regularSession.restoreResidents();
      regularSession = undefined;
      $("dev-status").hidden = true;
    }
    enterGame(true);
  });
  $("cancel-new").addEventListener("click", () => selectMenu("actions"));
  frontMenu.addEventListener("cancel", event => {
    event.preventDefault();
    if (menuPage !== "actions") selectMenu("actions");
    else if (started) frontMenu.close();
  });
  selectMenu("actions");

  function relocate(x, z, level = 0) {
    state.x = x;
    state.z = z;
    state.level = level;
    const house = World.insideHouse(x, z);
    const y = house ? World.floorHeight(house, level) : World.height(x, z);
    look.set(x, y + .84, z);
    body.position.set(x, y, z);
    streamed.set(Infinity, Infinity, Infinity);
    currentLocation = "";
    needsRender = true;
    sun.shadow.needsUpdate = true;
    updatePlace();
  }

  function showDeveloper() {
    if (developer.open) {
      developer.close();
      return;
    }
    if (modalOpen()) return;
    if (!regularSession) {
      save();
      regularSession = { state, restoreResidents: World.captureResidents() };
      state = structuredClone(state);
      $("dev-status").hidden = false;
    }
    keys.clear();
    developer.showModal();
  }

  const devPlaces = [
    ["Нижний Уступ", World.start],
    ...World.houses.filter(house => house.floors.length)
      .map(house => [house.location, World.housePoint(house, house.door, house.d / 2 - .65)]),
    ...World.bridges.map(span => [span.name, { x: (span.x1 + span.x2) / 2, z: span.z }]),
    ...World.stops.map(stop => [stop.name, stop]),
  ];
  for (const [label, place] of devPlaces) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t(label);
    Locale.onChange(() => { button.textContent = t(label); });
    button.addEventListener("click", () => {
      if (!regularSession) return;
      const point = World.restorePosition(place.x, place.z);
      if (point) relocate(point.x, point.z);
      developer.close();
    });
    $("dev-places").append(button);
  }
  for (const button of developer.querySelectorAll("[data-time]")) {
    button.addEventListener("click", () => {
      if (!regularSession) return;
      state.clock += Number(button.dataset.time);
        sun.shadow.needsUpdate = true;
      needsRender = true;
      developer.close();
    });
  }
  $("dev-learn").addEventListener("click", () => {
    if (!regularSession) return;
    for (const id of ["waterLedger", "jonah", "washYard", "freightCount", "lock"]) note(id, Story.notes[id], true);
    developer.close();
  });
  $("dev-watch").addEventListener("click", () => {
    if (!regularSession) return;
    collect("watch", true);
    developer.close();
  });
  $("dev-exit").addEventListener("click", () => {
    if (!regularSession) return;
    state = regularSession.state;
    regularSession.restoreResidents();
    regularSession = undefined;
    $("dev-status").hidden = true;
    $("unread").hidden = !state.unread;
    clearTimeout(toastTimer);
    $("toast").hidden = true;
    zoom = state.zoom;
    relocate(state.x, state.z, state.level);
    World.consequences(state);
    developer.close();
    save();
  });

  Locale.onChange(() => {
    updateSettingsLabels();
    if (frontMenu.open) $("continue-game").textContent = t(started ? "Вернуться к игре" : "Продолжить");
    currentLocation = "";
    needsRender = true;
    $("save-status").textContent = persistent ? "" : t("Сохранение недоступно");
    $("toast").textContent = t("Новая запись в дневнике");
    if (!$("front-error").hidden) $("front-error").textContent = t("Полноэкранный режим недоступен.");
  });
  window.addEventListener("pointerdown", Soundscape.start);
  window.addEventListener("keydown", Soundscape.start);
  const movement = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyQ", "KeyR", "ShiftLeft", "ShiftRight"]);
  window.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || frontMenu.open || resetConfirm.open) return;
    if (event.code === "Escape" && !event.repeat && !modalOpen()) {
      event.preventDefault();
      showFront();
      return;
    }
    if (event.code === "F2" && !event.repeat) {
      event.preventDefault();
      showDeveloper();
      return;
    }
    if (event.code === "KeyV" && !event.repeat) {
      Soundscape.toggle();
      return;
    }
    if (event.code === "KeyI" && !event.repeat) {
      showInventory();
      return;
    }
    if (event.code === "KeyJ" && !event.repeat) {
      showJournal();
      return;
    }
    if (event.code === "KeyM" && !event.repeat) {
      showMap();
      return;
    }
    if (map.open && FieldMap.handleKey(event.code)) {
      event.preventDefault();
      return;
    }
    if (modalOpen()) return;
    if (["Equal", "Minus", "NumpadAdd", "NumpadSubtract"].includes(event.code)) {
      event.preventDefault();
      changeZoom(event.code === "Equal" || event.code === "NumpadAdd" ? -.15 : .15);
      return;
    }
    if (movement.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    } else if (event.code === "KeyE" && !event.repeat) interact(nearest);
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => { keys.clear(); if (dirty) save(); });
  window.addEventListener("pagehide", save);
  for (const button of document.querySelectorAll("[data-key]")) {
    const key = button.dataset.key;
    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      if (modalOpen()) return;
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
      state.yaw = (yaw + turn * dt * 1.85 * Preferences.values.cameraSpeed) % (2 * Math.PI);
      dirty = true;
      needsRender = true;
    }
    let needsStep = false;
    const running = !exhausted && !activeHouse && (keys.has("ShiftLeft") || keys.has("ShiftRight"));
    if (horizontal || vertical) {
      const scale = (running ? 6.35 : 4) * dt / Math.hypot(horizontal, vertical);
      const dx = (Math.cos(yaw) * horizontal + Math.sin(yaw) * vertical) * scale;
      const dz = (Math.cos(yaw) * vertical - Math.sin(yaw) * horizontal) * scale;
      const previousX = state.x;
      const previousZ = state.z;
      if (World.walkable(state.x + dx, state.z, .23, state.level)) state.x += dx;
      if (World.walkable(state.x, state.z + dz, .23, state.level)) state.z += dz;
      const step = Math.hypot(state.x - previousX, state.z - previousZ);
      needsStep = step > .0001;
      if (needsStep) {
        body.rotation.y = Math.atan2(dx, dz);
        stride += step * Math.PI / (running ? 1.87 : 1.52);
        if (stride >= nextFootfall) {
          Soundscape.footstep(activeHouse ? (state.level === -1 ? "stone" : "wood") : World.stepSurface(state.x, state.z), zoom, running);
          nextFootfall += Math.PI;
        }
        dirty = true;
      }
    }
    if (running && needsStep) {
      energy = Math.max(0, energy - 18 * dt);
      if (energy === 0) {
        exhausted = true;
        Soundscape.breathe(zoom);
      }
      recoveryDelay = 1.05;
    } else {
      recoveryDelay = Math.max(0, recoveryDelay - dt);
      if (!recoveryDelay) {
        energy = Math.min(100, energy + (needsStep ? 8 : 13) * dt);
        if (energy >= 30 && !keys.has("ShiftLeft") && !keys.has("ShiftRight")) exhausted = false;
      }
    }
    const legAngle = horizontal || vertical
      ? (needsStep ? Math.sin(stride) * (running ? .76 : .54) : 0)
      : legs[0].rotation.x * Math.exp(-15 * dt);
    if (Math.abs(legAngle - legs[0].rotation.x) > .0001) {
      Figures.pose(World.player, legAngle);
      needsRender = true;
    }
  }

  function updatePlace() {
    const house = World.insideHouse(state.x, state.z);
    if (house !== activeHouse || visibleLevel !== state.level) {
      activeHouse = house;
      visibleLevel = state.level;
      thresholdAnimation?.cancel();
      const cut = () => {
        World.interiors(house, visibleLevel);
        sun.shadow.needsUpdate = true;
        needsRender = true;
      };
      cut();
      if (!Preferences.values.reducedMotion && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        thresholdAnimation = $("threshold").animate([
          { opacity: .8 }, { opacity: 0 }
        ], { duration: 290, easing: "ease-out" });
      }
      if (house && started) {
        const name = World.roomAt(house, state.level);
        note("house-" + house.id + "-" + state.level, Story.visit(name));
      }
    }
    const span = World.crossing(state.x, state.z);
    const stop = World.stopAt(state.x, state.z);
    if (started && span && Math.abs(state.x - (span.x1 + span.x2) / 2) < 1.5) note(span.id, Story.notes[span.id]);
    const location = (house && World.roomAt(house, state.level)) || span?.name || stop?.name
      || World.district(state.x, state.z)?.name || "";
    if (location !== currentLocation) {
      locationName.textContent = t(location);
      locationAnimation?.cancel();
      locationAnimation = locationName.animate([
        { opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .78 }, { opacity: 0 }
      ], 3400);
      currentLocation = location;
    }
  }

  function updatePrompt() {
    nearest = null;
    let distance = Infinity;
    for (const target of World.targets) {
      if (!canInteract(target)) continue;
      const separation = Math.hypot(state.x - target.x, state.z - target.z)
        - (target.collect ? .12 : 0);
      if (separation >= distance) continue;
      nearest = target;
      distance = separation;
    }
    const available = Boolean(nearest) && !modalOpen();
    quickInteract.disabled = !available;
    if (available) {
      marker.set(nearest.x, nearest.y + .27, nearest.z).project(camera);
      interaction.style.left = `${(1 + marker.x) * 50}%`;
      interaction.style.top = `${(1 - marker.y) * 50}%`;
      const label = nearest.person || nearest.stairs || nearest.action
        ? t(nearest.label) : t("Осмотреть") + " · " + t(nearest.label);
      if (interactButton.title !== label) {
        interactButton.title = label;
        interactButton.setAttribute("aria-label", label);
      }
      interaction.hidden = Math.abs(marker.x) > .96 || Math.abs(marker.y) > .93;
    } else interaction.hidden = true;
  }

  function draw(time) {
    const elapsed = Math.min((time - (lastTime || time)) / 1000, .12);
    const dt = Math.min(elapsed, .060);
    lastTime = time;
    const paused = modalOpen() || document.hidden;
    if (!paused) {
      const steps = Math.max(1, Math.ceil(elapsed / .046));
      for (let i = 0; i < steps; i++) move(elapsed / steps);
    } else if (conversation.open && time - lineSince <= 960 && !Preferences.values.reducedMotion
      && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      World.gestureResident(conversationTarget, Math.max(0, time - lineSince) / 1000);
      needsRender = true;
    }
    $("stamina-hud").hidden = paused || !Preferences.values.staminaHud || energy >= 100;
    stamina.value = Math.round(energy);
    stamina.classList.toggle("exhausted", exhausted);
    if (started && !frontMenu.open && FieldMap.survey(state)) dirty = true;
    if (!paused && time - lastWorldTick > 95) {
      const elapsed = Math.min((time - (lastWorldTick || time)) / 1000, .22);
      state.clock += elapsed;
      if (state.clock - savedClock >= 10) dirty = true;
      const minute = Math.floor(minuteOfDay() / 4) * 4;
      if (minute !== lastLightMinute) {
        const angle = (minute - 360) * Math.PI / 720;
        const daylight = Math.max(0, Math.sin(angle));
        lightOffset.set(-Math.cos(angle) * 21 - 9, 14 + daylight * 30, 16);
        const twilight = THREE.MathUtils.smoothstep(daylight, 0, .24);
        sun.intensity = .22 + twilight * .80 + daylight * 1.40;
        sky.intensity = .63 + twilight * .72 + daylight * .65;
        sun.shadow.needsUpdate = true;
        lastLightMinute = minute;
      }
      needsRender = true;
      lastWorldTick = time;
    }
    updatePlace();
    updateWatch();
    if (!activeHouse && !paused) {
      const visualClock = state.clock + Math.min((time - lastWorldTick) / 1000, .22);
      if (time - lastActorsAt >= 32) {
        const actorStep = Math.min((time - (lastActorsAt || time)) / 1000, .1);
        lastActorsAt = time;
        if (World.animate(visualClock, actorStep, state)) needsRender = true;
      }
      if (time - lastWaterAt > quality.waterInterval) {
        needsRender = true;
        lastWaterAt = time;
      }
    }
    if (time - lastSoundAt > 100) {
      Soundscape.update(state.clock, Boolean(activeHouse), World.riverDistance(state.x, state.z), frontMenu.open, zoom);
      lastSoundAt = time;
    }
    const ground = activeHouse ? World.floorHeight(activeHouse, state.level) : World.height(state.x, state.z);
    if (body.position.x !== state.x || body.position.z !== state.z || body.position.y !== ground) {
      body.position.set(state.x, ground, state.z);
      needsRender = true;
    }
    offset.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
    const zoomEase = 1 - Math.exp(-10 * dt);
    const followEase = 1 - Math.exp(-4.2 * dt);
    if (Math.abs(state.zoom - zoom) > .0005) {
      zoom += (state.zoom - zoom) * zoomEase;
      needsRender = true;
    }
    const interiorTarget = activeHouse ? 1 : 0;
    if (Math.abs(interiorTarget - interiorBlend) > .0005) {
      interiorBlend += (interiorTarget - interiorBlend) * zoomEase;
      needsRender = true;
    }
    const half = THREE.MathUtils.lerp(5.2 - 2.0 * interiorBlend, 14.2 - 6.5 * interiorBlend, zoom);
    const halfWidth = Math.max(half * aspect, 5 - 1.8 * interiorBlend);
    const halfHeight = halfWidth / aspect;
    const pitch = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(25, 74, zoom));
    const distance = THREE.MathUtils.lerp(29, 48, zoom);
    const lead = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.05, 2.35, zoom), .30, interiorBlend);
    const focusX = state.x - offset.x * lead - look.x;
    const focusZ = state.z - offset.z * lead - look.z;
    const focusY = ground + .72 - look.y;
    if (Math.abs(focusX) + Math.abs(focusZ) + Math.abs(focusY) > .001) {
      look.x += focusX * followEase;
      look.z += focusZ * followEase;
      look.y += focusY * followEase;
      needsRender = true;
    }
    if (camera.right !== halfWidth || camera.top !== halfHeight) {
      camera.left = -halfWidth;
      camera.right = halfWidth;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
    }
    const visibleRadius = Math.min(31, Math.hypot(halfWidth, halfHeight / Math.sin(pitch)) + lead + 2.5);
    if (Math.abs(state.x - streamed.x) >= .7 || Math.abs(state.z - streamed.z) >= .7
      || Math.abs(visibleRadius - streamed.y) >= .9) {
      streamed.set(state.x, visibleRadius, state.z);
      if (World.streamAround(state.x, state.z, visibleRadius)) {
        pendingShadow = true;
        needsRender = true;
      }
    }
    camera.position.copy(look).addScaledVector(offset, Math.cos(pitch) * distance);
    camera.position.y += Math.sin(pitch) * distance;
    camera.lookAt(look);
    camera.updateMatrixWorld();
    if (World.revealPlayer(camera, body.position)) {
      needsRender = true;
      pendingShadow = true;
    }
    updatePrompt();
    if (dirty && time > saveAt) {
      save();
      saveAt = time + 750;
    }
    const lightX = Math.round(state.x / 5) * 5;
    const lightZ = Math.round(state.z / 5) * 5;
    if (sun.target.position.x !== lightX || sun.target.position.z !== lightZ || sun.target.position.y !== (activeHouse ? ground : 0)) {
      sun.target.position.set(lightX, activeHouse ? ground : 0, lightZ);
      sun.shadow.needsUpdate = true;
    }
    if (sun.shadow.needsUpdate) {
      pendingShadow = true;
      sun.shadow.needsUpdate = false;
    }
    if (needsRender) {
      if (renderer.shadowMap.enabled && pendingShadow && time - lastShadowAt >= quality.shadowInterval) {
        sun.shadow.needsUpdate = true;
        lastShadowAt = time;
        pendingShadow = false;
      }
      sun.position.copy(sun.target.position).add(lightOffset);
      World.setFoliageFocus(body.position);
      World.frameFigures(state.yaw);
      renderer.render(scene, camera);
      needsRender = false;
    }
    requestAnimationFrame(draw);
  }

  World.streamAround(state.x, state.z);
  World.interiors(World.insideHouse(state.x, state.z), state.level);
  World.consequences(state);
  $("unread").hidden = !state.unread;
  requestAnimationFrame(draw);
})();
