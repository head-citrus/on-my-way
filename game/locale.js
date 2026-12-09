"use strict";

const Preferences = (() => {
  const key = "on-my-way.preferences.v1";
  const presets = {
    low: { pixels: .52, shadow: 0, shadowInterval: Infinity, grass: .38,
      hint: "Минимальное разрешение, редкая растительность, динамические тени выключены." },
    medium: { pixels: .68, shadow: 1024, shadowInterval: 100, grass: .67,
      hint: "Пониженное разрешение и тени, умеренная густота травы." },
    high: { pixels: .84, shadow: 2048, shadowInterval: 68, grass: .88,
      hint: "Чёткие детали и динамические тени высокой чёткости." },
    ultra: { pixels: 1.15, shadow: 3072, shadowInterval: 42, grass: 1,
      hint: "Максимальная чёткость, самые подробные тени и густая растительность." }
  };
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  const values = {
    language: saved?.language === "en" ? "en" : "ru",
    quality: Object.hasOwn(presets, saved?.quality) ? saved.quality : "medium",
    volume: Number.isFinite(saved?.volume) ? Math.min(1, Math.max(0, saved.volume)) : 1,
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
