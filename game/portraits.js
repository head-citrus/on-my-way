"use strict";

const Portraits = (() => {
  const tiles = { ada: [0, 0], tom: [1, 0], nell: [2, 0], mara: [0, 1], elias: [1, 1], player: [2, 1] };
  const load = name => {
    const image = new Image();
    image.src = "game/assets/" + name + ".png";
    return image;
  };
  const main = load("portraits");
  const valley = load("valley-portraits");
  const workers = load("worker-portraits");
  const valleyTiles = { beth: [0, 0], ruth: [1, 0] };
  const workerTiles = { ivy: [0, 0], will: [1, 0] };

  function draw(canvas, id) {
    const atlas = workerTiles[id] ? workers : valleyTiles[id] ? valley : main;
    const tile = tiles[id] || valleyTiles[id] || workerTiles[id];
    canvas.dataset.person = id;
    canvas.hidden = !tile;
    if (!tile) return;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);

    function paint() {
      if (canvas.dataset.person !== id || !atlas.naturalWidth) return;
      const [x, y] = tile;
      const width = atlas.naturalWidth / (atlas === main ? 3 : 2);
      const height = atlas.naturalHeight / (atlas === main ? 2 : 1);
      context.imageSmoothingEnabled = false;
      context.drawImage(atlas, width * x, height * y, width, height, 0, 0, canvas.width, canvas.height);
    }

    if (atlas.complete) paint();
    else atlas.addEventListener("load", paint, { once: true });
  }

  return { draw };
})();
