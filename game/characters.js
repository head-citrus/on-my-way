"use strict";

const Figures = (() => {
  const headForm = new THREE.IcosahedronGeometry(1, 2);
  const torsoForm = new THREE.CylinderGeometry(.87, .72, 1, 8);
  const limbForm = new THREE.CylinderGeometry(1, .77, 1, 7);
  const brimForm = new THREE.CylinderGeometry(1, 1.06, 1, 12);
  const profiles = {
    player: { coat: "#505b4b", seam: "#343e36", scarf: "#9a886b", skin: "#c49473", hair: "#46382f", hat: "#514c45", pants: "#484c43", cut: "cap", bag: true },
    ada: { coat: "#63534a", seam: "#45352d", scarf: "#96604a", skin: "#d0a180", hair: "#634332", hat: "#655141", pants: "#454443", cut: "hat", robe: true },
    tom: { coat: "#445762", seam: "#2b373f", scarf: "#ae9572", skin: "#af795f", hair: "#646052", hat: "#374450", pants: "#414645", cut: "cap", beard: true, broad: true },
    nell: { coat: "#6d5346", seam: "#534237", scarf: "#b2a287", skin: "#c39675", hair: "#8c8473", hat: "#777152", pants: "#4b5044", cut: "hood", robe: true },
    mara: { coat: "#6c565b", seam: "#4b4049", scarf: "#9a9186", skin: "#c69d86", hair: "#362f2b", hat: "#586574", pants: "#484745", cut: "hood", braid: true, robe: true },
    ivy: { coat: "#6c6050", seam: "#524537", scarf: "#996b4e", skin: "#bd9276", hair: "#594338", hat: "#787c62", pants: "#514b42", cut: "hood", broad: true },
    will: { coat: "#917954", seam: "#5d5141", scarf: "#b1a181", skin: "#ca9b7a", hair: "#724c31", hat: "#6d614e", pants: "#474c43", cut: "cap", sleeves: "#666c57" },
    elias: { coat: "#6b5b4b", seam: "#494333", scarf: "#b4a38c", skin: "#8d6048", hair: "#362a24", hat: "#756653", pants: "#4b4740", cut: "cap", beard: true, sleeves: "#a89a83" }
  };

  function create(id, material, box) {
    const p = profiles[id];
    const body = new THREE.Group();
    const width = p.broad ? 1.13 : 1;
    const legs = [];
    const arms = [];
    function shape(parent, geometry, color, x, y, z, w, h, d) {
      const mesh = new THREE.Mesh(geometry, material(color));
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    shape(body, torsoForm, p.coat, 0, .96, 0, .30 * width, .59, .205);
    const hem = shape(body, torsoForm, p.coat, 0, p.robe ? .59 : .66, 0, p.robe ? .29 : .25, p.robe ? .36 : .25, .199);
    hem.rotation.z = Math.PI;
    shape(body, limbForm, p.skin, 0, 1.255, .018, .075, .14, .075);
    shape(body, headForm, p.skin, 0, 1.425, .023, .126, .165, .132);
    shape(body, headForm, p.hair, 0, 1.479, -.042, .135, .139, .120);
    shape(body, headForm, p.skin, .008, 1.406, .142, .032, .046, .044);
    shape(body, limbForm, p.scarf, 0, 1.227, .004, .12, .09, .118);
    for (const side of [-1, 1]) {
      shape(body, headForm, p.skin, side * .122, 1.412, .014, .03, .043, .031);
      box(body, side * .057, 1.462, .134, .048, .014, .013, p.hair);
      const lapel = box(body, side * .078, 1.11, .174, .058, .23, .052, p.seam);
      lapel.rotation.z = side * -.21;
      const pocket = box(body, side * .139, .879, .151, .089, .035, .043, p.seam);
      pocket.rotation.z = side * .09;

      const leg = new THREE.Group();
      leg.position.set(side * .102, .57, 0);
      shape(leg, limbForm, p.pants, 0, -.223, 0, .085, .45, .083);
      shape(leg, headForm, "#392f27", 0, -.50, .038, .09, .069, .139);
      box(leg, 0, -.542, .041, .16, .026, .203, "#302b26");
      body.add(leg);
      legs.push(leg);

      const arm = new THREE.Group();
      arm.position.set(side * .252 * width, 1.145, .01);
      arm.rotation.z = side * .14;
      shape(arm, limbForm, p.sleeves || p.coat, 0, -.16, 0, .087, .365, .081);
      shape(arm, limbForm, p.seam, 0, -.349, .006, .072, .065, .069);
      shape(arm, headForm, p.skin, 0, -.398, .013, .054, .069, .058);
      body.add(arm);
      arms.push(arm);
    }
    for (const y of [.83, .91, .99]) shape(body, headForm, "#9d866a", .024, y, .185, .015, .015, .012);
    if (p.beard) {
      shape(body, headForm, p.hair, 0, 1.365, .125, .087, .033, .036);
    }
    if (p.cut === "hood") {
      shape(body, headForm, p.hat, 0, 1.525, -.025, .154, .13, .146);
      shape(body, headForm, p.hat, 0, 1.427, -.11, .13, .176, .077);
    } else {
      shape(body, headForm, p.hat, 0, 1.567, .027, p.cut === "hat" ? .166 : .153, .10, .145);
      const brim = shape(body, brimForm, "#453b33", 0, 1.512, p.cut === "hat" ? .036 : .114,
        p.cut === "hat" ? .213 : .133, .036, p.cut === "hat" ? .201 : .113);
      brim.rotation.z = p.cut === "hat" ? .11 : 0;
    }
    if (p.braid) shape(body, limbForm, p.hair, -.10, 1.22, -.105, .055, .38, .053).rotation.z = -.13;
    if (p.bag) {
      box(body, 0, .957, .195, .037, .49, .022, "#80664e").rotation.z = -.38;
      box(body, 0, .958, -.192, .039, .48, .021, "#80664e").rotation.z = .38;
      shape(body, headForm, "#675040", -.231, .73, -.100, .138, .164, .095);
      box(body, -.226, .78, -.182, .179, .059, .026, "#896c51");
    }
    for (const joint of [body, ...legs, ...arms]) Surfaces.batch(joint);
    return { body, legs, arms };
  }

  function pose(figure, swing) {
    figure.legs[0].rotation.x = swing;
    figure.legs[1].rotation.x = -swing;
    figure.arms[0].rotation.x = -swing * .56;
    figure.arms[1].rotation.x = swing * .56;
  }

  return { create, pose };
})();
