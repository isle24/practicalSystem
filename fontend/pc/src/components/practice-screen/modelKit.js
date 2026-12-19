import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry,
  DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial,
  Object3D, PlaneGeometry, RingGeometry, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry,
} from 'three';
import { campusMaterials } from './campusMaterials';

function hipRoof() {
  const points = [
    [-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5],
    [-.37, 1, 0], [.37, 1, 0],
  ];
  const faces = [0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0, 0, 1, 3, 3, 1, 2];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(faces.flatMap(index => points[index]), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function lightPool() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const shade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [offset, alpha] of [[0, .65], [.3, .35], [.6, .12], [1, 0]]) {
    shade.addColorStop(offset, 'rgba(255,255,255,' + alpha + ')');
  }
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function facadeProfile(kind) {
  const shape = new Shape();
  shape.moveTo(-.5, 0);
  if (kind === 'arch') {
    shape.lineTo(-.5, 1);
    shape.lineTo(.5, 1);
    shape.lineTo(.5, 0);
    shape.lineTo(.37, 0);
    shape.absellipse(0, 0, .37, .78, 0, Math.PI, false);
  } else {
    const count = kind === 'gable' ? 2 : 24;
    for (let i = 1; i <= count; i++) {
      const x = i / count - .5;
      shape.lineTo(x, (1 - Math.abs(x) * 2) ** (count === 2 ? 1 : 1.65));
    }
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -.5);
}

function lettering(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 182 * name.length;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 152px STKaiti, KaiTi, "Songti SC", serif';
  ctx.fillStyle = '#fff';
  [...name].forEach((letter, i) => ctx.fillText(letter, (i + .5) * canvas.width / name.length, 102));
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return new MeshBasicMaterial({ map, alphaTest: .3, side: DoubleSide });
}

// 同类构件共用几何体，按楼栋或楼层合并绘制。
export function createModelKit() {
  const cube = new BoxGeometry(), round = new CylinderGeometry(.5, .5, 1, 32);
  const plane = new PlaneGeometry().rotateX(-Math.PI / 2);
  const plaque = new PlaneGeometry();
  let seed = 2184;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const materials = campusMaterials(random, cube, hipRoof());
  const matte = new MeshLambertMaterial({ side: DoubleSide });
  const lit = new MeshBasicMaterial({ side: DoubleSide });
  const highlight = new MeshBasicMaterial({ side: DoubleSide });
  highlight.allowOverride = false;
  const tint = new MeshBasicMaterial({ transparent: true, opacity: .51, depthWrite: false });
  tint.allowOverride = false;
  const pool = new MeshBasicMaterial({ map: lightPool(), transparent: true, depthWrite: false });
  const shade = new MeshBasicMaterial({ map: pool.map, transparent: true, depthWrite: false, opacity: .86 });
  const shapes = {
    ...materials.shapes,
    box: [cube, matte], light: [cube, lit], highlight: [cube, highlight], tint: [plane, tint],
    column: [round, matte], disk: [round, lit],
    trunk: [new CylinderGeometry(.21, .5, 1, 6), matte],
    pyramid: [new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4), matte],
    gable: [facadeProfile('gable'), matte], arch: [facadeProfile('arch'), matte],
    eaves: [facadeProfile('eaves'), matte],
    tiles: [cube, materials.shapes.roof[1]],
    dome: [new SphereGeometry(.5, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), matte],
    ball: [new SphereGeometry(.5, 8, 5), lit],
    ring: [new RingGeometry(.47, .5, 48).rotateX(-Math.PI / 2), lit],
    halo: [new TorusGeometry(.48, .018, 5, 36).rotateX(-Math.PI / 2), matte],
    pool: [plane, pool], shade: [plane, shade],
  };
  const colors = new Map();
  const temp = new Object3D();

  function batch() {
    const groups = new Map();
    function add(kind, color, x, y, z, w, h, d, yaw = 0, roll = 0, pitch = 0) {
      if (kind.startsWith('name:') && !shapes[kind]) shapes[kind] = [plaque, lettering(kind.slice(5))];
      temp.position.set(x, y, z);
      temp.rotation.set(pitch, yaw, roll, 'YXZ');
      temp.scale.set(w, h, d);
      temp.updateMatrix();
      if (!colors.has(color)) colors.set(color, new Color(color));
      if (!groups.has(kind)) groups.set(kind, []);
      groups.get(kind).push([new Matrix4().copy(temp.matrix), colors.get(color)]);
    }
    function finish() {
      const group = new Group();
      groups.forEach((items, kind) => {
        const [geo, material] = shapes[kind];
        const mesh = new InstancedMesh(geo, material, items.length);
        items.forEach(([matrix, color], index) => {
          mesh.setMatrixAt(index, matrix);
          mesh.setColorAt(index, color);
        });
        mesh.receiveShadow = !material.isMeshBasicMaterial;
        mesh.castShadow = mesh.receiveShadow && !['lawn','road','pavers'].includes(kind);
        if (material === pool || material === shade || geo === plaque) mesh.userData.detail = kind;
        group.add(mesh);
      });
      groups.clear();
      return group;
    }
    return { add, finish };
  }
  function dispose() {
    new Set(Object.values(shapes).map(([geometry]) => geometry)).forEach(geometry => geometry.dispose());
    const all = new Set(Object.values(shapes).map(([, mat]) => mat));
    new Set([...all].map(mat => mat.map)).forEach(map => map?.dispose());
    all.forEach(mat => mat.dispose());
  }
  function lighting(daylight, white) {
    materials.light(daylight, white);
    lit.color.set(daylight ? 0xc0b6a8 : 0xffffff);
    pool.opacity = daylight ? 0 : .94;
  }
  return { batch, random, dispose, lighting, day: materials.day };
}
