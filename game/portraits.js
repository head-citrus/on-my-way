"use strict";

const Portraits = (() => {
  const tiles = { ada: [0, 0], tom: [1, 0], nell: [2, 0], mara: [0, 1], elias: [1, 1], player: [2, 1] };
  const atlas = new Image();
  atlas.src = "game/assets/portraits.png";

  function draw(canvas, id) {
    const tile = tiles[id];
    canvas.dataset.person = id;
    canvas.hidden = !tile;
    if (!tile) return;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);

    function paint() {
      if (canvas.dataset.person !== id || !atlas.naturalWidth) return;
      const [x, y] = tile;
      const width = atlas.naturalWidth / 3;
      const height = atlas.naturalHeight / 2;
      context.imageSmoothingEnabled = false;
      context.drawImage(atlas, width * x, height * y, width, height, 0, 0, canvas.width, canvas.height);
    }

    if (atlas.complete) paint();
    else atlas.addEventListener("load", paint, { once: true });
  }

  return { draw };
})();
