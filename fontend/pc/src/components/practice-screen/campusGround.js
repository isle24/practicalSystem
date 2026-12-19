import { buildings, localPoint, northGate } from './campusPlan';
import { guangjinGate } from './facadeDetails';

const ASPHALT = 0x555f64, EDGE = 0xb3b1a8, WALK = 0xb5aea2, PARK = 0x8fb458;
const crowns = [0x4d8944, 0x467341, 0x78a445, 0x487937, 0x95ab48, 0x3a6c45];
const autumn = [0xffb736, 0xd5811c, 0xd69e27, 0xefbd3e];

export function createGround(kit) {
  const { random } = kit;
  const batch = kit.batch();
  let frame = null;
  function add(kind, color, x, y, z, width, height, depth, yaw = 0, roll = 0, pitch = 0) {
    if (frame) {
      const point = localPoint(frame, x, z);
      x = point.x;
      z = point.z;
      yaw += frame.yaw;
    }
    batch.add(kind, color, x, y, z, width, height, depth, yaw, roll, pitch);
  }
  const slab = (color, x, y, z, w, d, shape = 'box') => add(shape, color, x, y - .2, z, w, .4, d);
  function tree(x, z, size, gold = false, far = false) {
    const shades = gold ? autumn : crowns;
    const tint = shades[Math.floor(random() * shades.length)];
    const angle = random() * Math.PI;
    const spread = (.53 + random() * .35) * size;
    const tall = .57 + random() * .24;
    add('trunk', 0x69533c, x, size * .23, z, size * .056, size * .59, size * .056);
    add('crown', tint, x, size * .68, z, spread, size * tall, spread, angle);
    if (far) return;
    for (let i = 0; i < 3; i++) {
      const a = angle + 2.094 * i, dx = Math.sin(a), dz = Math.cos(a);
      add('trunk', 0x574737, x + dx * size * .07, size * .414, z + dz * size * .07,
        size * .032, size * .35, size * .032, a, 0, .57);
      if (i === 1) continue;
      add('crown', shades[Math.floor(random()*shades.length)], x + dx * spread * .28, size * (.51 + random() * .2),
        z + dz * spread * .28, spread * .63, size * .47, spread * .64, a);
    }
    add('shade', 0x1a251b, x, .12, z, spread * 2, 1, spread * 2);
  }
  function hedge(x,z,length,side = false) {
    slab(0x939389,x,.34,z,side ? 1.9 : length+1,side ? length+1 : 1.9);
    const count = Math.max(1, Math.floor(length / 1.35));
    for (let i = 0; i < count; i++) {
      const offset = ((i+.5)/count-.5)*length;
      add('crown',i % 3 ? 0x5d842f : 0x77932d,x+(side ? 0 : offset),.93,z+(side ? offset : 0),
        2.1,1.36 + random() * .65,2.1,random() * 3.14);
    }
  }
  function bench(x,z) {
    for (const sign of [-1,1]) {
      add('box',0x443c30,x+sign*1.08,.34,z,.15,.67,1.05);
      add('box',0x443c30,x+sign*1.08,.76,z-.48,.13,1.32,.13,0,0,-.1);
    }
    for (let k=0;k<4;k++) add('box',0xb27645,x,.68,z-.38+k*.25,3.16,.1,.2);
    for (let k=0;k<2;k++) add('box',0xa06937,x,1.02+k*.27,z-.52,3.16,.23,.12);
  }
  function lamp(x, z, warm = true) {
    const tint = warm ? 0xffce88 : 0xc2e8ff;
    add('column', 0x404847, x, 2.7, z, .18, 5.4, .18);
    add('column', 0x353e3d, x, .54, z, .38, 1.1, .38);
    add('column', 0x292f2c, x, 5.62, z, 1.02, .17, 1.02);
    add('disk', tint, x, 5.35, z, .63, .44, .63);
    add('pool', tint, x, .26, z, 15, 1, 15);
    add('pool', tint, x, 5.42, z, 3.4, 1, 3.4);
  }
  function road(x, z, length, across, width, major = false) {
    const place = (kind, color, along, cross, y, a, b, thickness) => add(kind, color,
      x + (across ? along : cross), y, z + (across ? cross : along),
      across ? a : b, thickness, across ? b : a);
    place('pavers', WALK, 0, 0, -.8, length, width + 5, .78);
    place('road', ASPHALT, 0, 0, across ? -.51 : -.54, length, width, .45);
    for (const side of [-1, 1]) {
      place('box', EDGE, 0, side * width / 2, -.18, length, .32, .28);
      if (major) place('box', 0xe7e4ce, 0, side * (width / 2 - 1.05), -.26, length, .17, .06);
    }
    for (let i = -length / 2 + 3; i < length / 2; i += 7) {
      place('box', major ? 0xefd783 : 0xd5d5c6, i, 0, -.235, 3.6, .16, .06);
    }
    const count = major ? Math.floor(length / 52) : 0;
    for (let i = 0; i < count; i++) {
      const side = random() > .5 ? 1 : -1;
      const t = ((i+.16+random()*.68)/count - .5) * (length - 14);
      const offset = side * width / 4;
      const paint = [0xe7ecec, 0x376290, 0xab422d, 0x697378, 0xa6b3c3][i % 5];
      for (const dx of [-1.43,1.43]) for (const dz of [-.87,.87]) {
        place('column',0x28282b,t+dx,offset+dz,.015,.63,.33,.6);
      }
      place('box',paint,t,offset,.48,4.45,1.92,.84);
      place('glass',0x304666,t,offset,1.08,2.7,1.75,.61);
      place('box',paint,t,offset,1.42,2.35,1.73,.15);
      place('light', 0xffdfb1, t + side * 2.28, offset, .39, .16, 1.6, .29);
      place('light', 0xef7b5c, t - side * 2.28, offset, .39, .16, 1.5, .25);
    }
  }

  function avenue(x, z, length, across, width, spacing = 8) {
    road(x, z, length, across, width, true);
    for (const sign of [-1, 1]) {
      const cross = sign * (width / 2 + 2.9);
      for (let t = -length / 2 + 7, i = 0; t < length / 2 - 3; t += spacing, i++) {
        const px = x + (across ? t : cross), pz = z + (across ? cross : t);
        if (!across && px < -62 && pz < 4) continue;
        tree(px, pz, 7.5 + random() * 4.3, i % 13 === 3);
        if (i % 2 === 0) lamp(px + (across ? 3.5 : 0), pz + (across ? 0 : 3.5));
      }
    }
  }

  function crossing(x, z, width, across = false) {
    for (let k = -7; k <= 7; k++) {
      add('box', 0xe0dfd3, x + (across ? 0 : k * .063 * width), -.195, z + (across ? k * .063 * width : 0),
        across ? 3.6 : width * .033, .09, across ? width * .033 : 3.6);
    }
  }

  function path(x, z, toX, toZ, w = 3, color = WALK, y = -.04) {
    add('pavers', color, (x + toX) / 2, y - .31, (z + toZ) / 2, Math.hypot(toX - x, toZ - z) + .55,
      .62, w, Math.atan2(z - toZ, toX - x));
  }

  slab(0x758261, 0, -1.8, 0, 2400, 2400, 'lawn');
  slab(0x759653, 0, -.55, 40, 1300, 1180, 'lawn');

  // 西源大道、广进门与广严大道
  frame = northGate;
  for (const sign of [-1, 1]) {
    road(84, -29 + sign * 9.7, 1100, true, 16, true);
    for (let i = -52; i <= 61; i++) {
      if (Math.abs(i) < 3) continue;
      tree(i * 8, -29 + sign * 20.8, 7.9 + random() * 5.6, false, true);
      if (i % 3 === 0) lamp(i * 8 + 4, -29 + sign * 20.2, false);
    }
    hedge(sign * 191, -29, 343);
    add('pavers', 0x928576, sign * 117, .42, -1, 196, 1.52, 1.27);
    for (let i = 21; i < 216; i += 5.1) {
      add('pavers', 0xc4ae93, sign * i, .77, -1, .68, 2.31, .74);
      add('box', 0x473c36, sign * i, 1.44, -1, 5.1, .11, .18);
    }
  }
  road(0, -123, 191, false, 15, true);
  road(0, 49, 144, false, 13.6);
  slab(0xb4b1a4, 0, -.41, 0, 37, 25, 'pavers');
  crossing(0, -11.61, 14);
  crossing(0, 83, 13);
  crossing(0, 114, 13);
  guangjinGate(add);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 15; i++) {
      const z = 8.5 + i * 7.67;
      if (i !== 10) tree(side * 10.64, z, 8.4 + random() * 5.4);
      if (i % 2 === 1) lamp(side * 8.13, z + 3.67);
      if (i < 9) tree(side * 16.6, z + 3.3, 6.55 + random() * 4.2, i === 4);
    }
    for (const z of [17, 39, 61, 103]) hedge(side * 9.2, z, 17, true);
    add('pool', 0xffc477, side * 8, 1, -2, 16, 1, 19);
  }
  path(-181, 85, -6, 85, 5.4);
  path(-105, 42, -105, 86, 9);
  path(5, 85, 64, 85, 5.3);
  path(75, 71, 75, 83, 5.3);
  path(143, -4, 143, 91, 6.2);
  path(143, 91, 98, 119, 5.2);
  path(143, 91, 189, 117, 5.2);
  path(177, 117, 265, 117, 4);
  for (const x of [-158, -142, -124, -87, -65, -51]) {
    hedge(x, 71, 14);
    for (const dx of [-5, 2]) tree(x + dx, 77, 7.4 + random() * 4.1);
  }
  for (let i = 0; i < 7; i++) {
    tree(22 + i * 7, 80, 8 + random() * 3.4, i === 1);
    tree(92 + i * 7, 78, 7 + random() * 4.3);
    tree(136, 16 + i * 10.1, 7.64 + random() * 4.9);
  }
  // 博雅广场
  slab(0xc8beaa, 0, .035, 155, 34, 69, 'pavers');
  slab(0xb4a88e, 0, .055, 137, 30, 20, 'pavers');
  for (const r of [7, 12, 19]) add('ring', 0xffdf96, 0, .091, 137, r, 1, r);
  for (let i = -7; i <= 7; i++) slab(0x9b9989, i * 2, .071, 164, .09, 32);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const clear = side < 0 && i >= 2 && i <= 6;
      if (!clear) tree(side * (20 + random() * 2), 122 + i * 7.41, 7.1 + random() * 3.4, i % 3 === 1);
      if (i % 2 === 0) lamp(side * 15.68, 130 + i * 10.5);
    }
    hedge(side * 18.13, 155, 50, true);
    for (const z of [133, 144, 158, 175]) bench(side * 16.24, z);
  }
  frame = null;
  avenue(-58, 194, 453, false, 12.9, 8.4);
  for (const z of [21, 75, 100, 123, 198, 263, 363]) crossing(-58, z, 12);
  path(-58, 82, -190, 82, 6.5);
  path(-58, 120, 81, 120, 9);
  path(83, 70, 83, 160, 7);
  path(83, 160, 55, 225, 7);
  path(55, 225, -58, 262, 6.3);
  path(55, 225, 93, 225, 6.1);
  path(83, 120, 144, 120, 6.9);
  path(133, 120, 187, 61, 7.4);
  for (let z = 91; z <= 177; z += 7.1) {
    if (Math.abs(z - 120) > 6) tree(-70, z, 8.9 + random() * 2.7);
    if (z < 160) tree(89, z, 8 + random() * 3.2);
  }
  for (const b of buildings) {
    frame = b;
    const { width: w, depth: d, wingZ = 0, id } = b;
    const isYard = id === 'S' || id === 'H' || id === 'T';
    const plazaWidth = id === 'S' ? w - 34 : id === 'H' ? 57 : id === 'L' ? 33 : 23;
    const plazaDepth = id === 'S' ? 41 : id === 'H' ? 45 : id === 'C' ? 10.4 : id === 'L' ? 20 : 24;
    slab(WALK, 0, -.025, wingZ, w + 4.2, d + 3.2, 'pavers');
    slab(0xd1c8b8, 0, .01, 9 + plazaDepth / 2, plazaWidth, plazaDepth, 'pavers');
    add('shade', 0x161b21, 0, .08, 0, w * 1.54, 1, 52);
    for (let i = 0; i < plazaDepth / 3.4; i++) slab(0x989284, 0, .038, 9 + i * 3.4, plazaWidth, .116);
    if (id === 'T') {
      slab(0x6c9846, 0, .046, -34, 47, 44, 'lawn');
      slab(WALK, 0, .095, -34, 3.5, 47, 'pavers');
      for (const z of [-44, -29]) slab(WALK, 0, .12, z, 48, 3.4, 'pavers');
      add('column', WALK, 0, -.24, -44, 13.2, .8, 13.2);
      add('column', PARK, 0, -.14, -44, 9, .87, 9);
      hedge(0, -44, 4);
    }
    for (const side of [-1, 1]) {
      const row = w / 2 + 4.45;
      for (let j = 0; j < d - 2; j += 7.8) {
        tree(side * row, wingZ - d / 2 + j + 1.6, 6.6 + random() * 4.4, j === 0);
      }
      const front = wingZ + d / 2 + 4;
      const mid = (w + plazaWidth) / 4;
      hedge(side * mid, front, Math.max(5, (w - plazaWidth) * .36));
      if (id !== 'C') {
        bench(side * (plazaWidth / 2 + 2.7), front + 1.92);
        for (let dx = plazaWidth / 2 + 6; dx < w / 2; dx += 6.67) {
          tree(side * dx, front + 3 + random() * 2, 5.2 + random() * 4, random() < .18);
        }
      }
      lamp(side * (plazaWidth / 2 + 1.5), isYard ? 34.4 : 19.5);
      lamp(side * (w / 2 - 1.5), front);
      add('pool', 0xffc674, side * 8, .37, 19, 27, 1, 19);
      add('pool', 0xffcd90, side * 6.7, 1.99, 17.5, 12, 1, 10);
      add('shade', 0x1d2024, side * w * .31, .08, 10, w * .7, 1, 15);
    }
    for (let i = -w / 2; i < w / 2; i += 6.3) {
      if ((id === 'L' || id === 'B') && Math.abs(i) < 21) continue;
      tree(i, wingZ - d / 2 - (id === 'T' ? 16 : 5.4), 6.9 + random() * 5.5);
    }
  }

  // 芬芳桥、苹果湖栈道与湖岸
  frame = null;
  for (const [x,z] of [[-115,-79],[-116,-88],[-112,-96],[-95,-105],[-75,-88],[-63,-59],[-74,-47],
    [-85,-50],[-97,-57],[-47,-9],[-45,4],[-38,13],[-30,17],[-12,18],[1,18],[16,7],[11,-6],[4,-14],
    [-33,193],[-31,217],[-23,228],[-14,236],[-5,230],[1,220],[2,205]]) {
    tree(x, z, 6 + random() * 4.7, random() < .23);
    for (let k = 0; k < 12; k++) {
      const a = k * 2.4, r = 1.3 + random() * 1.65;
      add('crown', k % 3 ? 0x80a436 : 0x518340, x + Math.cos(a) * r, 1.1 + random(),
        z + Math.sin(a) * r, 1 + random(), 2.17 + random() * 1.7, 1.54, a);
    }
  }
  function pier(x, z, u, v) {
    path(x,z,u,v,2.15,0xb89974,.94);
    const yaw = Math.atan2(z - v, u - x);
    for (const side of [-1, 1]) {
      add('box', 0x79563a, (x+u)/2 + side * Math.sin(yaw), 1.77, (z+v)/2 + side * Math.cos(yaw), Math.hypot(x-u,z-v), .14, .14, yaw);
      for (let k = 0; k <= 4; k++) add('box', 0x624830, x + (u-x)*k/4 + side*Math.sin(yaw), 1.1,
        z + (v-z)*k/4 + side*Math.cos(yaw), .16, 1.53, .16);
    }
  }
  pier(-42,-18,-23,-12);
  pier(-23,-12,-23,-8);
  pier(-23,-8,-17,-6);
  pier(-17,-6,-12,-18);
  pier(-12,-18,-6,-25);
  pier(-17,-6,-17,1);
  pier(-17,1,-10,1);
  pier(-10,1,-10,5);
  add('column',0x85603d,-17,.76,-6,5,.62,5);
  add('column',0x9f7648,-10,.76,5,4,.62,4);
  path(-104,-68,-134,-56,4.1);
  path(-134,-56,-154,-76,4.1);
  path(-154,-76,-182,-135,4.1);
  path(-134,-56,-112,-35,3.8);
  path(-112,-35,-87,-6,3.8);
  path(-134,-56,-169,-22,2.2);
  for (let i = 0; i < 8; i++) {
    tree(-148 - i * 2.7, -55 - i * 6.8, 6.2 + random() * 4.6, i % 4 === 0);
    if (i < 4) tree(-130 + i * 4.95, -46 + i * 5.88, 6.8 + random() * 3.1);
    if (i % 2 === 0) lamp(-120 + i * 4.8, -47 + i * 5.88);
  }
  path(-70,-83,-31,-60,4.1);
  frame = { x: -86, z: -76, yaw: 1.97 };
  for (let i = -13; i <= 13; i++) {
    const z = i * 1.49, y = 3.27 * (1 - (i / 13) ** 2);
    const slope = Math.atan(6.54 * i / (13 * 13 * 1.49));
    add('pavers', 0xe5e3d8, 0, y + .42, z, 5.3, .86, 1.96, 0, 0, slope);
    add('box', 0xa39f95, 0, y - .09, z, 5.32, .25, 1.95, 0, 0, slope);
    for (const sign of [-1, 1]) {
      add('column', 0xb8cddd, sign * 2.6, y + 1.3, z, .4, 1.6, .4);
      for (const offset of [-.6,0,.6]) {
        add('box', 0xf0ebe1, sign * 2.6, y + 1.37 - offset * Math.tan(slope), z+offset, .14, 1.05, .14);
      }
      add('box', 0xf6f4ee, sign * 2.6, y + 1.86, z, .33, .23, 1.98, 0, 0, slope);
      add('light', 0x8adeff, sign * 2.68, y + .4, z, .23, .21, 1.97, 0, 0, slope);
      if (i % 3 === 0) add('ball', 0xffeec9, sign * 2.6, y + 2.21, z, .62, .62, .62);
    }
    const arch = Math.abs(z) < 9 ? 2.35 * Math.sqrt(1-(z/9)**2)
      : 1.03 * Math.sqrt(Math.max(0, 1-((Math.abs(z)-14)/4.7)**2));
    const thickness = y + .18 - arch;
    add('pavers', 0xc9c9b9, 0, arch + thickness/2, z, 5.13, thickness, 1.83);
    for (const dir of [-1,1]) add('box', 0x9e9c90, dir*2.54, arch+.11,z,.18,.22,1.86);
  }

  frame = null;
  // 锦城农场
  slab(0x90734a, -116, -.28, 126, 95, 72, 'lawn');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = -152 + 24 * i, z = 99 + 18 * j;
    slab(0x684f3a, x, -.17, z, 21, 15, 'lawn');
    const crops = [0x799346, 0x54814b, 0x84a350, 0x477445][(i + 3 * j) % 4];
    for (let k = -6; k <= 6; k++) slab(crops, x, -.1 + random() * .22, z + k * 1.1, 20.6, .92, 'lawn');
  }
  for (const z of [90, 126, 162]) path(-165, z, -63, z, 2.1);
  path(-116, 85, -116, 174, 2.62);
  for (let k = 0; k < 13; k++) {
    tree(-164 + k * 7.36, 166, 8 + 3.7 * random(), k % 4 === 1);
    tree(-168.5, 82 + k * 7.64, 9 + 3.44 * random());
  }

  // 东侧体育馆和田径场
  const gym = { x: 227, z: 130, yaw: 0 };
  frame = gym;
  add('pavers', 0xe5decf, 0, 6.5, 0, 87, 14, 41);
  for (let k = -12; k <= 12; k++) {
    const a = k * .054;
    add('box', 0xd7d8d3, 0, 14 + (Math.cos(a) - .8) * 35, Math.sin(a) * 35, 89, .87, 2, 0, 0, a);
    for (let i = -5; i <= 5; i++) {
      add('box', 0x959fa0, i * 8.6, 14.61 + (Math.cos(a) - .8) * 35, Math.sin(a) * 35, .42, .54, 2.19, 0, 0, a);
    }
  }
  for (const side of [-1, 1]) for (let i = -12; i <= 12; i++) add('glass', 0x4a7c96, i * 3.36, 7.6, side * 20.6, 3.02, 8.54, .4);
  for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) {
    const x = -67 + 13 * j, z = 38 + 23 * k;
    slab(0xb87553, x, -.11, z, 13, 23);
    slab(0x418578, x, .03, z, 10.5, 20);
    slab(0xdcd9b3, x, .07, z, 10.5, .13);
    add('ring', 0xdcd9b3, x, .13, z, 2.9, 1, 2.9);
    for (const side of [-1, 1]) {
      slab(0xdcd9b3, x + side * 5.1, .13, z, .12, 20);
      slab(0xdcd9b3, x, .13, z + side * 9.9, 10.5, .12);
      slab(0xc7754e, x, .13, z + side * 8, 3.1, 3.9);
      add('box', 0x676b76, x, 1.7, z + side * 10, .13, 3.67, .13);
      add('box', 0xffffff, x, 3.22, z + side * 9.82, 1.56, .89, .14);
    }
  }
  frame = { x: 230, z: 229, yaw: 0 };
  slab(0x945045,0,.11,0,82,76);
  slab(0x549857,0,.26,0,62,76,'lawn');
  for (let i=0;i<10;i++) slab(i%2 ? 0x548e49 : 0x539554,0,.31,-44.55+i*9.9,55,9.9);
  for (const side of [-1,1]) {
    add('column',0x945045,0,-.39,side*38,82,1,82);
    add('column',0x46874b,0,-.13,side*38,62,.73,62);
    for (let i=0;i<8;i++) {
      const r = 31.9+i*1.21;
      slab(0xe2d6bd,side*r,.19,0,.114,76);
      for (let n=0;n<48;n++) {
        const a = Math.PI*(n+.5)/48;
        add('box',0xe2d6bd,Math.cos(a)*r,.16,side*(38+Math.sin(a)*r),.13,.073,r*.066,side*a);
      }
    }
    slab(0xeceadf,side*24,.45,0,.3,94);
    slab(0xeceadf,0,.45,side*47,48,.33);
    slab(0xeceadf,0,.45,side*35,28,.33);
    slab(0xeceadf,0,.45,side*42.5,14,.28);
    for (const dir of [-1,1]) {
      slab(0xeceadf,dir*14,.45,side*41,.31,12);
      slab(0xeceadf,dir*7,.45,side*44.75,.29,4.5);
      add('box',0xffffff,dir*4,1.65,side*47,.16,2.65,.16);
      add('column',0x7c827c,dir*38,8,side*51,.34,16,.34);
      add('box',0x686d6f,dir*38,16.53,side*51,4.2,1.88,.54,dir*side*.54);
    }
    add('box',0xffffff,0,2.92,side*47,8.15,.17,.19);
  }
  slab(0xeceadf,0,.45,0,48,.31);
  add('ring', 0x91b4ad, 0, .53, 0, 14, 1, 14);

  // 生活区、校外林带
  frame = null;
  function residence(x, z, w, d, floors, far = false) {
    const height = floors * 2.87;
    const hue = [0xb6a595, 0xb4b4a5, 0xafaea6, 0xb8b3a6][Math.floor(random() * 4)];
    add('masonry', hue, x, height / 2 - .36, z, w, height, d);
    add('box', 0xd5d0c7, x, height - .11, z, w + .62, .75, d + .78);
    add('box', 0x71787c, x, height + .13, z, w - .71, .69, d - .92);
    add('box', hue, x + w * .22, height + .87, z - 1, w * .19, 1.51, d * .49);
    for (let k = 1; k < height; k += 2.87) {
      add('box', 0x466071, x, k, z, w + .16, 1.74, d + .3);
      if (!far) for (let i = -4; i < 4; i++) {
        if (random() < .41) add('glass', random() < .5 ? 0x4b697f : 0xf0c088, x + (i + .5) * w / 8, k, z - d / 2 - .22, 2.1, 1.35, .13);
      }
    }
    for (let i = -4; i <= 4; i++) add('box', hue, x + i * w / 8, height / 2 - .3, z, 1.12, height, d + .57);
    if (far) return;
    for (let j = 0; j < 6; j++) tree(x + (j - 2.5) * w / 5.5, z - d / 2 - 3.25, 7 + random() * 4, false, true);
    lamp(x - 6, z - d / 2 - 4);
  }
  for (const [x, z, count, w] of [[-145,186,8,44],[-89,186,8,43],[0,282,5,52],[68,254,6,52],[155,228,3,51],[316,202,4,51]]) {
    for (let i = 0; i < count; i++) residence(x, z + i * 27, w, 12, 6);
    road(x + w / 2 + 4.3, z + (count - 1) * 13.5, count * 27, false, 4);
  }
  residence(119, 166, 39, 23, 4);
  residence(115, 208, 42, 15, 5);
  frame = northGate;
  residence(-137, 103, 42, 18, 3);
  residence(155, 28, 13, 34, 4);
  for (let i = -5; i <= 5; i++) {
    if (i === 0) continue;
    const x = i * 76;
    residence(x, -89, 48 + random() * 19, 31 + random() * 20, i < 0 ? 4 : 3, true);
    residence(x + 6, -165, 40 + random() * 19, 34 + random() * 19, 4 + Math.floor(random() * 3), true);
    path(x - 37, -213, x - 37, -56, 4.5);
    path(x - 37, -126, x + 40, -126, 5.5);
    for (let k = -4; k <= 4; k++) {
      tree(x + k * 7.4, -55, 7 + random() * 6, false, true);
      tree(x - 32, -91 + k * 6, 8 + random() * 6, false, true);
      if (k % 2 === 0) tree(x - 22, -126 + (i % 2 ? 8 : -8), 7.5 + random() * 5, false, true);
    }
  }
  frame = null;
  for (let i = 0; i < 104; i++) {
    const x = -350 + 7.7 * i;
    tree(x, 423 + random() * 36, 9 + random() * 10, false, true);
    for (let j = 0; j < 3; j++) tree(-216 - 60 * random(), -231 + i * 6.31, 9 + random() * 9, false, true);
    if (i > 76) continue;
    tree(-207 + 44 * random(), -176 + i * 3.35, 8 + random() * 7, false, true);
  }
  for (let i = -8; i < 9; i++) {
    if (Math.abs(i) < 5) continue;
    for (let k = -5; k <= 6; k++) {
      if (i > 0 && k < 3) continue;
      residence(i * 80, k * 66, 35 + random() * 23, 24, 4 + Math.floor(random() * 6), true);
    }
  }
  return batch.finish();
}
