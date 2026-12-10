"use strict";

const Surfaces = (() => {
  const size = 128;
  const textures = new Map();

  function texture(kind) {
    if (textures.has(kind)) return textures.get(kind);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    let seed = 30203;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    function paint(shade, x, y, w, h) {
      ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
      ctx.fillRect(x, y, w, h);
    }

    paint(kind === "land" ? 243 : kind === "grass" ? 231 : 208, 0, 0, size, size);
    if (kind === "brick" || kind === "slate") {
      const rowHeight = kind === "brick" ? 11 : 16;
      const columnWidth = kind === "brick" ? 24 : 20;
      for (let y = 0; y < size; y += rowHeight) {
        const shift = Math.floor(y / rowHeight) % 2 * columnWidth / 2;
        for (let x = -shift; x < size; x += columnWidth) {
          const value = 183 + Math.floor(random() * 64);
          paint(value, x + 1, y + 1, columnWidth - 2, rowHeight - 2);
          paint(Math.min(254, value + 15), x + 1, y + 1, columnWidth - 2, 1);
          paint(value - 25, x + 1, y + rowHeight - 2, columnWidth - 2, 2);
        }
      }
    } else if (kind === "wood") {
      for (let x = 0; x < size; x += 2) {
        paint(181 + Math.floor(random() * 70), x, 0, 1, size);
        paint(148 + Math.floor(random() * 58), x, random() * size, 1, 4 + random() * 19);
      }
    }
    const flecks = kind === "road" || kind === "grass" ? 1950 : kind === "land" ? 245 : 500;
    for (let i = 0; i < flecks; i++) {
      const value = kind === "land" ? 223 + Math.floor(random() * 28)
        : random() < .5 ? 221 + Math.floor(random() * 31) : 150 + Math.floor(random() * 65);
      paint(value, Math.floor(random() * size), Math.floor(random() * size), 1 + Math.floor(random() * 2), 1);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestMipmapLinearFilter;
    map.anisotropy = 4;
    textures.set(kind, map);
    return map;
  }

  // Bake local, solid pieces while leaving moving joints and shader-driven surfaces separate.
  function batch(parent, meshes = parent.children) {
    const groups = new Map();
    for (const mesh of meshes) {
      if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial || mesh.material.vertexColors ||
        !mesh.geometry.attributes.uv || mesh.children.length) continue;
      const m = mesh.material;
      const key = [m.map?.uuid, m.side, m.roughness, m.metalness, mesh.castShadow, mesh.receiveShadow].join(":");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mesh);
    }
    const position = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const normalsMatrix = new THREE.Matrix3();
    for (const pieces of groups.values()) {
      if (pieces.length < 2) continue;
      const positions = [], normals = [], uvs = [], colors = [], indices = [];
      for (const mesh of pieces) {
        mesh.updateMatrix();
        normalsMatrix.getNormalMatrix(mesh.matrix);
        const { position: p, normal: n, uv } = mesh.geometry.attributes;
        const index = mesh.geometry.index;
        const start = positions.length / 3;
        const { r, g, b } = mesh.material.color;
        for (let i = 0; i < p.count; i++) {
          position.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
          normal.fromBufferAttribute(n, i).applyNormalMatrix(normalsMatrix);
          positions.push(position.x, position.y, position.z);
          normals.push(normal.x, normal.y, normal.z);
          colors.push(r, g, b);
          uvs.push(uv.getX(i), uv.getY(i));
        }
        for (let i = 0; i < (index?.count ?? p.count); i++) indices.push(start + (index ? index.getX(i) : i));
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      const first = pieces[0];
      const material = first.material.clone();
      material.color.set(0xffffff);
      material.vertexColors = true;
      const batch = new THREE.Mesh(geometry, material);
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      parent.remove(...pieces);
      parent.add(batch);
    }
  }

  return { texture, batch };
})();
