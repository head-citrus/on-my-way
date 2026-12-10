"use strict";

const Preferences = (() => {
  const key = "on-my-way.preferences.v1";
  const presets = {
    low: { level: 0, pixels: .46, shadow: 0, shadowInterval: 150, grass: .23, fog: .030, waterInterval: 120,
      hint: "Простая вода, ближний план в тумане, мало травы и деталей. Динамические тени выключены." },
    medium: { level: 1, pixels: .70, shadow: 1024, shadowInterval: 100, grass: .52, fog: .016, waterInterval: 64,
      hint: "Пониженное разрешение и тени, умеренная густота травы." },
    high: { level: 2, pixels: .91, shadow: 2048, shadowInterval: 68, grass: .80, fog: .0115, waterInterval: 44,
      hint: "Чёткие детали и динамические тени высокой чёткости." },
    ultra: { level: 3, pixels: 1.20, shadow: 3072, shadowInterval: 42, grass: 1, fog: .0085, waterInterval: 27,
      hint: "Дальний обзор, блики течения, движение крон, полный набор мелких деталей и подробные тени." }
  };
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  const level = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  const values = {
    language: saved?.language === "en" ? "en" : "ru",
    quality: Object.hasOwn(presets, saved?.quality) ? saved.quality : "medium",
    volume: level(saved?.volume),
    ambience: level(saved?.ambience),
    steps: level(saved?.steps),
    reducedMotion: saved?.reducedMotion === true,
    staminaHud: saved?.staminaHud !== false,
    brightness: Number.isFinite(saved?.brightness) ? Math.min(1.50, Math.max(.60, saved.brightness)) : 1,
    cameraSpeed: Number.isFinite(saved?.cameraSpeed) ? Math.min(1.75, Math.max(.50, saved.cameraSpeed)) : 1,
    shadows: typeof saved?.shadows === "boolean" ? saved.shadows : null,
  };
  function set(name, value) {
    values[name] = value;
    try { localStorage.setItem(key, JSON.stringify(values)); } catch {}
  }
  return { values, presets, set };
})();

const Locale = (() => {
  const texts = [];
  const labels = [];
  const changes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const source = node.nodeValue.trim();
    if (source && Object.hasOwn(English, source)) texts.push([node, source, node.nodeValue]);
  }
  for (const element of document.querySelectorAll("[aria-label], [title]")) {
    for (const attribute of ["aria-label", "title"]) {
      const source = element.getAttribute(attribute);
      if (source && Object.hasOwn(English, source)) labels.push([element, attribute, source]);
    }
  }

  function t(text) {
    if (Preferences.values.language !== "en" || !text) return text;
    const inside = "Внутри · ";
    if (text.startsWith(inside)) return English[inside] + t(text.slice(inside.length));
    return English[text] ?? text;
  }

  function apply() {
    document.documentElement.lang = Preferences.values.language;
    document.title = t("В дороге · Элдербрук");
    for (const [node, source, raw] of texts) node.nodeValue = raw.replace(source, t(source));
    for (const [element, attribute, source] of labels) element.setAttribute(attribute, t(source));
    changes.forEach(update => update());
  }

  function set(language) {
    if (language !== "ru" && language !== "en") return;
    Preferences.set("language", language);
    apply();
  }

  apply();
  return { t, set, onChange: update => changes.push(update) };
})();
