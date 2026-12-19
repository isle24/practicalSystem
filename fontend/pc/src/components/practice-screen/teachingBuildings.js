import { Group } from 'three';
import { arcade, clockTower, entrance, portico, siwei } from './facadeDetails';
import { roomPosition } from './campusPlan';

const STONE = 0xd7d3c6, TRIM = 0xf6f2ea, BRICK = 0x914539, ROOF = 0x354959, GLASS = 0x25455a;
const blueGlass = [0x335f85, 0x446d99, 0x254e78, 0x448fbc, 0x75bada, 0x163653];
const warmGlass = [0xffda9c, 0xffbc6b, 0xffe9bc, 0xd18f5d];

export const storey = 4.6;
export const separation = 7.6;

export function createTeachingBuilding(kit, building) {
  const { id, width: w, depth: d, floors } = building;
  const body = kit.batch(), top = kit.batch();
  const add = body.add, roof = top.add;
  const color = id === 'S' ? 0xd4371f : id === 'B' ? 0xa86853 : id === 'A' ? 0xe4cea0 : id === 'L' || id === 'H' ? 0xfff4e3 : STONE;
  const height = floors * storey + 1.6;
  const front = 9.6;
  const cap = id === 'H' ? 0xb35848 : id === 'S' ? 0x334c60 : ROOF;
  const facadeWidth = id === 'L' ? 26 : id === 'H' ? 23 : id === 'S' ? 21 : 14;
  const windowColor = () => {
    const choices = kit.random() < .24 ? warmGlass : blueGlass;
    return choices[Math.floor(kit.random() * choices.length)];
  };

  function block(x, z, width, depth, shade, levels = floors) {
    const h = levels * storey + 1.6;
    add(id === 'L' || id === 'H' ? 'pavers' : 'masonry', shade, x, h / 2, z, width, h, depth);
    add('box', 0x778b9c, x, .75, z, width + 1, 1.5, depth + 1);
    for (const direction of [1, -1]) {
      for (const side of [false, true]) {
        const length = side ? depth : width;
        const count = Math.max(2, Math.round(length / (id === 'S' ? 4.2 : id === 'H' ? 3.6 : 3.9)));
        const pitch = length / count;
        const face = (side ? width : depth) / 2;
        const place = (kind, c, s, y, offset, a, b, e) => add(kind, c,
          x + (side ? direction * (face + offset) : s), y, z + (side ? s : direction * (face + offset)),
          side ? e : a, b, side ? a : e);
        for (let level = 0; level < levels; level++) {
          const y = 1.6 + (level + .5) * storey;
          place('box', id === 'S' ? BRICK : STONE, 0, y - 1.95, .11, length + .2, .36, .35);
          for (let n = 0; n < count; n++) {
            const s = (n + .5) * pitch - length / 2;
            const ww = pitch * (id === 'A' || id === 'C' ? .83 : id === 'S' ? .76 : id === 'H' ? .52 : .65);
            place('box', 0x18344d, s, y, .08, ww + .36, 3.14, .22);
            place('glass', windowColor(), s, y, .204, ww, 2.77, .052);
            const frame = id === 'S' ? 0x253446 : id === 'B' ? 0xe2dbca : 0x878e8d;
            for (const off of ww > 2.9 ? [-.17,.17] : [0]) place('box', frame, s + ww * off, y, .25, .104, 2.85, .095);
            place('box', frame, s, y + .72, .24, ww, .107, .08);
            place('box', id === 'S' ? 0x753c38 : 0xefeee9, s, y - 1.54, .32, ww+.46, .17, .54);
            if ((id === 'L' || id === 'H') && level === levels - 1) {
              place('box', TRIM, s, y + 1.59, .3, ww + .6, .3, .61);
            }
          }
        }
        for (let n = 0; n <= count; n++) {
          const classic = id === 'H' || id === 'L';
          place('box', id === 'S' ? BRICK : n % 3 ? shade : TRIM, n * pitch - length / 2, h / 2, classic ? .49 : .24,
            classic ? .83 : n % 3 ? .36 : .72, h, classic ? .96 : .54);
        }
      }
    }
    roof('box', id === 'S' ? 0x382e26 : TRIM, x, h + .24, z, width + 1.1, .6, depth + 1.2);
    roof('box', cap, x, h + .9, z, width + 1.7, .8, depth + 1.7);
    roof('light', 0xd8c599, x, h + .52, z, width + 1.87, .12, depth + 1.87);
    for (const side of [-1, 1]) {
      roof('box', 0x889092, x, h + 1.4, z + side * (depth / 2 + .67), width + 1.5, .16, .29);
    }
  }

  const { wing = 12, wingZ = 0 } = building;
  if (id === 'A') {
    for (const side of [-1, 1]) for (const direction of [-1, 1]) {
      block(side * 27.2, direction * 12.8, 32.1, 8.1, color);
      roof('box', 0x758493, side * 27.2, height + 1.48, direction * 12.8, 32.8, .41, 8.64);
      for (const offset of [-4.16, 4.16]) {
        roof('box', TRIM, side * 27.2, height + 1.79, direction * 12.8 + offset, 32.9, .63, .42);
      }
    }
    for (let level = 0; level < floors; level++) {
      const y = level * storey + 1.6;
      add('column', 0x51657b, 0, y, 0, 23, .85, 23);
      add('disk', 0x85d6fe, 0, y + .37, 0, 23.3, .24, 23.3);
      add('column', 0x163451, 0, y + 1.8, 0, 13, 4.5, 13);
      add('column', STONE, 0, y + .85, 0, 22.6, .39, 22.6);
      add('halo', 0x755e42, 0, y + 1.71, 0, 23.14, 3.4, 23.14);
      for (let n = 0; n < 64; n++) {
        const a = Math.PI * n / 32;
        add('box', 0x443d35, 11 * Math.cos(a), y + 1.2, 11 * Math.sin(a), .099, 1.07, .099);
      }
      for (let n = 0; n < 14; n++) {
        const a = n * Math.PI / 7;
        add('glass', (n + level) % 5 === 0 ? 0xffcc82 : 0x357390, Math.sin(a) * 6.6, y + 2.32,
          Math.cos(a) * 6.6, 2.05, 2.13, .3, a);
      }
    }
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * i / 8;
      add('column', STONE, 10.6 * Math.cos(a), height / 2, 10.6 * Math.sin(a), .58, height, .58);
    }
    roof('column', 0x22445f, 0, height + .35, 0, 22.7, .5, 22.7);
    roof('ring', 0x90e6ff, 0, height + .66, 0, 22, 1, 22);
    roof('column', STONE, 0, height + 1.85, 0, 23.4, 1.35, 23.4);
    roof('dome', 0xe7dfc8, 0, height + 2.5, 0, 23.6, 10.8, 23.6);
    roof('halo', 0xb4a586, 0, height + 2.63, 0, 24, 2.1, 24);
    roof('column', 0xaca287, 0, height + 7.98, 0, 2, .5, 2);
  } else {
    block(0, 0, w - 2 * wing, front * 2, color);
  }
  for (const sign of [-1, 1]) {
    const x = sign * (w - wing) / 2;
    block(x, wingZ, wing, d, color);
    if (['A', 'B', 'C', 'T'].includes(id)) {
      roof('box', 0x56708a, x, height + 1.45, wingZ, wing - .6, .24, d - .8);
      for (const side of [-1, 1]) {
        roof('box', TRIM, x + side * wing / 2, height + 1.69, wingZ, .38, .86, d + .4);
        roof('box', TRIM, x, height + 1.69, wingZ + side * d / 2, wing, .86, .38);
      }
      for (const n of [-1, 0, 1]) {
        roof('box', 0x88a8bb, x, height + 2.2, wingZ + n * 4 - 5, 6, 1.54, 3.7);
        for (const dx of [-1.46, 1.46]) {
          roof('column', 0x2f526c, x + dx, height + 3, wingZ + n * 4 - 5, 2.3, .28, 2.3);
          roof('ring', 0x7294b0, x + dx, height + 3.15, wingZ + n * 4 - 5, 1.7, 1, 1.7);
        }
      }
      roof('box', STONE, x, height + 2.6, wingZ + 7.5, 8, 2.1, 6);
      roof('box', 0x455777, x, height + 3.7, wingZ + 7.5, 8.4, .33, 6.5);
    } else {
      roof('roof', cap, x, height + 1.3, wingZ, d + 2, 3.2, wing + 2, Math.PI / 2);
      roof('box', 0x8194a6, x, height + 4.6, wingZ, .52, .32, d * .75);
    }
    if (id === 'H') {
      const inner = sign * 30, link = sign * 41;
      block(inner, 18.1, 6.94, 17.3, color);
      block(link, 29.5, 15.7, 7.9, color);
      roof('roof', cap, inner, height + 1.3, 18.2, 20, 2.4, 8.9, Math.PI / 2);
      roof('roof', cap, link, height + 1.3, 29.5, 17, 2.4, 9.7);
      roof('column', TRIM, link, height + 2.6, 29.5, 5.5, 2.4, 5.5);
      roof('pyramid', 0xd2b894, link, height + 6, 29.5, 6.6, 4.6, 6.6);
    }
  }
  if (['B', 'C', 'T'].includes(id)) {
    const span = w - 2 * wing;
    roof('box', 0x607992, 0, height + 1.43, 0, span, .25, 19);
    for (const side of [-1, 1]) {
      roof('box', TRIM, 0, height + 1.65, side * 9.55, span, .72, .55);
      for (let n = -4; n <= 4; n++) {
        if (id === 'T') continue;
        roof('box', 0x919a9b, n * 5.6, height + 2.12, 4.6 * side, 5.32, .73, 6.5, 0, 0, .09);
        roof('box', 0x2b4564, n * 5.6, height + 2.54, 4.6 * side, 5, .07, 6.19, 0, 0, .09);
        for (const dx of [-1.25,0,1.25]) roof('box', 0x778796, n * 5.6 + dx, height + 2.6, 4.6 * side, .074, .045, 6.22, 0, 0, .09);
        for (const dz of [-1,1]) roof('box', 0x778796, n*5.6, height + 2.6 - dz*.09, 4.6 * side + dz, 5, .045, .07);
      }
    }
  } else if (id !== 'A') {
    roof('roof', cap, 0, height + 1.2, 0, w - 2 * wing + 3, 4.5, front * 2 + 2);
    roof('box', 0x617c96, 0, height + 5.75, 0, (w - 2 * wing) * .77, .42, .64);
    for (let x = 1.35; x < (w - 2 * wing) * .365; x += 2.7) {
      for (const side of [-1, 1]) for (const slope of [-1, 1]) {
        roof('box', id === 'H' ? 0xd7876b : 0x4d6b85, x * side, height + 3.55, 5.22 * slope, .17, .14, 11.46, 0, 0, slope * .402);
      }
    }
  }

  if (['A','B','C'].includes(id)) arcade(add, roof, kit, height, id, w);
  if (id !== 'A') {
    add('box', id === 'S' ? color : STONE, 0, height / 2, front + .9, facadeWidth, height + .7, 3.3);
    add('box', GLASS, 0, height * .47, front + 2.65, facadeWidth - 3, height * .91, .8);
    for (let i=0;i<floors;i++) {
      add('glass', i === 0 ? 0xe4b376 : 0x4886aa, 0, 3.49 + i * storey * .884, front + 3.1, facadeWidth - 4, 3.76, .16);
    }
    if (id !== 'S') portico(add, id, height, facadeWidth);
  }
  entrance(add, building, height, facadeWidth);

  if (id === 'L') {
    block(0, -25, 35, 30, 0xd1c7ae, 3);
    roof('roof', 0x526372, 0, 16.6, -25, 36, 3.2, 31);
    roof('box', STONE, 0, height + 2.2, 0, 28, 5.7, 23);
    roof('box', TRIM, 0, height + 5, 0, 29, .9, 24);
    roof('column', STONE, 0, height + 7.6, 0, 19.3, 5, 19.3);
    for (let i=-5;i<=5;i++) {
      roof('box',0xa89d89,i*2.43,height+2.46,11.58,1.87,3.1,.24);
      roof('box',TRIM,i*2.43,height+2.44,11.74,1.58,2.83,.19);
      roof('glass',0x467191,i*2.43,height+2.45,11.88,1.11,2.36,.18);
    }
    add('box', TRIM, 0, height-2.57,13.21,26.7,3.5,1.58);
    add('name:锦城图书馆', 0x85583a,0,height-2.51,14.05,14,2.3,.21);
    for (let i=-6;i<=6;i++) add('box',TRIM,i*1.71,12.3,12.97,.19,16.6,.29);
    for (let i = 0; i < 22; i++) {
      const a = i * Math.PI / 11;
      roof('glass', i % 4 ? 0xffe2af : 0x67aff6, Math.sin(a) * 9.64, height + 7.5, Math.cos(a) * 9.64, 1.24, 3.2, .32, a);
    }
    roof('column', TRIM, 0, height + 10, 0, 20.6, .8, 20.6);
    roof('dome', 0x236594, 0, height + 10.4, 0, 20, 19, 20);
    for (let k = 0; k < 14; k++) {
      const a = k * Math.PI / 7;
      for (let n = 0; n < 9; n++) {
        const angle = (n + .5) * Math.PI / 18;
        const radius = Math.sin(angle) * 10.04;
        roof('box', 0x84accc, radius * Math.sin(a), height + 10.4 + Math.cos(angle) * 9.55,
          radius * Math.cos(a), .17, .19, 1.84, a, 0, angle);
      }
    }
    roof('halo', 0xc4ac71, 0, height + 19.9, 0, 3.4, 3, 3.4);
    roof('column', STONE, 0, height + 21, 0, .4, 3.1, .4);
    roof('ball', 0xffde9d, 0, height + 22.7, 0, .9, .9, .9);
    for (const dir of [-1, 1]) {
      for (let x = 16; x < 29; x += 4) {
        roof('box', STONE, dir * x, height + 2.55, front - 1.2, 2.6, 3.2, 4.5);
        roof('box', GLASS, dir * x, height + 2.4, front + 1.12, 1.65, 2.4, .14);
        roof('pyramid', TRIM, dir * x, height + 4.4, front - 1.2, 3.1, 1.7, 4.7);
      }
    }
  }
  let clock;
  if (id === 'H') {
    clock = clockTower(roof, kit, height);
    add('box', TRIM, 0, height-4.45, 12.81, 22.8, 8.75, 1.22);
    for (let i=-3;i<=3;i++) {
      add('box',0xaba898,i*2.85,height-3.65,13.44,2.34,4.69,.17);
      add('glass',0x376682,i*2.85,height-3.69,13.55,1.97,4.18,.12);
      add('box',TRIM,i*2.85,height-3.23,13.67,2.3,.15,.21);
      add('box',TRIM,i*2.85,height-3.69,13.67,.091,4.23,.21);
    }
    for (const dy of [-.45,-6.48]) add('box',STONE,0,height+dy,13.68,23.47,.59,.77);
    for (const side of [-1,1]) {
      for (let x = 13; x < 30; x += 4) {
        add('box', TRIM, x * side, height / 2, front + .8, .98, height, 1.08);
      }
    }
  }
  if (id === 'S') siwei(add, roof, height, cap);
  if (id === 'T') {
    block(0, -65, w, 13, 0xd3cbbe, 8);
    roof('box', 0x829094, 0, 39.96, -65, w, .64, 13);
    for (let x = -32; x <= 32; x += 8) {
      roof('box', 0xcad0c7, x, 41, -65, 6.6, 2.1, 7);
      for (const direction of [-1, 1]) roof('column', 0x445564, x + direction * 1.5, 42, -65, 2.3, .56, 2.3);
    }
    roof('box', STONE, 0, height+2.31, 2, 44, 2.1, 11.65);
    for (let i = -3; i <= 3; i++) {
      roof('box', GLASS, i * 6, height + 4, 2, 5.2, 1.3, 11);
      roof('box', 0x34536b, i * 6, height + 4.7, 2, 4.9, .12, 10.7);
      for (let j=-3;j<=3;j++) roof('box', 0x7c96a4, i*6,height+4.81,2+j*1.47,5,.08,.06);
    }
  }

  const group = new Group();
  const shell = body.finish(), crown = top.finish();
  if (clock) crown.add(...clock.hands);
  group.position.set(building.x, 0, building.z);
  group.rotation.y = building.yaw;
  group.scale.y = .8;
  group.add(shell, crown);
  return { group, shell, crown, height, levels: [], building, clock };
}

export function createFloorBands(kit, building, levels) {
  const band = kit.batch();
  const { width: w, depth: d, id } = building;
  const { wing = 12, wingZ = 0 } = building;
  const gap = id === 'S' ? 13 : id === 'A' ? 12 : 8;
  const span = w / 2 - wing - gap;
  for (const floor of levels) {
    const y = (floor - 1) * storey + 1.85;
    for (const side of [-1, 1]) {
      const x = side * (w - wing) / 2;
      for (const dir of [-1, 1]) {
        band.add('highlight', 0x71ffe0, x, y, wingZ + dir * (d / 2 + .6), wing + 1.4, .48, .28);
        band.add('highlight', 0x64eed6, side * (gap + span / 2), y, dir * (id === 'A' ? 17.58 : 10.62), span + .35, .44, .35);
        if (id === 'H' && dir === 1) band.add('highlight', 0x71ffe0, side * 41, y, 33.96, 15.5, .48, .28);
        band.add('highlight', 0x53ded2, x + dir * (wing / 2 + .6), y, wingZ, .37, .42, d + 1.1);
      }
    }
  }
  return band.finish();
}

export function buildSections(kit, model) {
  const { building, group, levels } = model;
  if (levels.length) return;
  const { width: w, depth: d, floors } = building;
  const columns = building.id === 'S' ? 12 : 8;
  const step = w / columns;
  const close = kit.batch();
  const tip = Math.min(d, 34);
  for (let i = 0; i < floors; i++) {
    const floor = kit.batch();
    const add = floor.add;
    add('box', 0x385577, 0, .33, 0, w + 1, .7, 21);
    add('light', 0x59bce9, 0, .69, 0, w + 1.1, .14, 21.15);
    add('pavers', 0xdcdbcf, 0, .86, 0, w, .25, 20.5);
    add('pavers', 0x839894, 0, 1.02, 0, w, .11, 3.3);
    for (const edge of [-1,1]) add('box',0xeeeacb,0,1.092,edge*1.24,w,.04,.095);
    for (const sign of [-1, 1]) {
      const wingX = sign * (w / 2 - step / 2);
      add('box', 0x385577, wingX, .33, 0, step + .8, .7, tip);
      add('light', 0x5cbeec, wingX, .69, 0, step + .9, .12, tip);
      add('pavers', 0xd9d8cc, wingX, .84, 0, step, .25, tip - .5);
      add('box', 0x55768c, sign * w / 2, 2.4, 0, .4, 3.2, tip);
      for (let j = 0; j < columns; j++) {
        const x = (j + .5) * step - w / 2;
        const endRoom = j === 0 || j === columns - 1;
        const front = sign * (endRoom ? tip / 2 : 10);
        const depth = Math.abs(front) - 1.6;
        const z = sign * (depth / 2 + 1.6);
        const left = x - step / 2;
        add('box', 0xd2d4c9, left, 2.5, z, .32, 3, depth + .15);
        add('box', 0x6d7a78, left, 4.04, z, .43, .16, depth + .2);
        add('box', 0xddd9c9, x - 1.1, 2.28, sign * 1.8, step - 2.2, 2.56, .24);
        add('box', 0x9f7348, x + step*.5 - 1.09, 2.23, sign*1.8, 1.83, 2.44, .21);
        add('box', 0x314e57, left+.23, 2.58, sign*5.8, .17, 1.78, 4.8);
        if (!i) {
          close.add('box',0x3e7379,x,2.83,sign*1.8,step-4.21,.85,.36);
          close.add('box',0x724a26,x+step*.5-1.09,3.5,sign*1.8,1.88,.21,.34);
          for (const dx of [-.45,.45]) {
            close.add('glass',0x38688e,x+step*.5-1.09+dx,2.71,sign*1.8,.71,.85,.26);
          }
          close.add('box',0xeeeeee,left+.33,1.71,sign*5.8,.25,.08,4.94);
          close.add('light',0xd5e9e1,left+.32,2.6,sign*5.8,.05,1.72,2.83);
          close.add('box',0xb88651,left+1.13,1.55,sign*5.9,1.05,1.13,2.08);
          close.add('box',0x724729,left+1.13,2.15,sign*5.9,1.26,.12,2.27);
          close.add('box',0x1d3042,left+1.04,2.45,sign*5.9,.12,.64,1.01,0,.16);
          for (const k of [-1,0,1]) close.add('box',0xe6e6df,x+step*.5-.26,1.72,sign*(5.8+k*1.1),.41,1.54,1.01);
          if (endRoom) {
            const landing = tip/2-10;
            for (let k=0;k<12;k++) {
              close.add('box',0xb1b5af,x-3.3+k*.59,1.08+k*.19,sign*(10+landing*.52),.62,.21+k*.38,landing*.55);
            }
          }
        }
        add('box', building.id === 'S' ? 0xbc4d32 : 0x8a938f, x, 1.56, front, step, 1.25, .41);
        add('box', 0x214b6d, x, 2.88, front, step, 1.66, .35);
        for (let k = 0; k < 4; k++) {
          const xx = x + ((k + .5) / 4 - .5) * step;
          add('glass', k % 3 === 0 ? 0x52a6cb : 0x376995, xx, 2.94, front + .2 * sign, step / 4 - .24, 1.65, .13);
          add('box', STONE, xx - step / 8, 2.73, front + .4 * sign, .21, 3.4, .38);
        }
        add('box', 0xc6e1eb, x, 4, front, step, .31, .67);
        for (let row = 0; row < 3; row++) {
          for (let k = -1; k <= 1; k++) {
            const xx = x - step * .19 + row * step * .24;
            const zz = sign * (5.9 + k * 2.18);
            add('box', i % 2 ? 0xdcb57a : 0xe6c793, xx, 1.86, zz, 1.03, .12, 1.85);
            add('box', 0x345977, xx + .91, 1.47, zz, .61, .14, .89);
            add('box', 0x326489, xx + 1.19, 1.84, zz, .12, .75, .86, 0, -.11);
            if (!i) {
              for (const side of [-1,1]) {
                close.add('box',0x657278,xx,1.4,zz+side*.78,.73,.82,.085);
                close.add('box',0x424d50,xx+.93,1.28,zz+side*.32,.42,.45,.067);
              }
              close.add('box',0x263340,xx-.19,2.07,zz,.13,.36,.14);
              close.add('box',0x202935,xx-.15,2.41,zz,.13,.77,1.31,0,.13);
              close.add('light',0x5087b0,xx-.076,2.42,zz,.039,.64,1.18,0,.13);
              close.add('box',0x404855,xx+.26,1.96,zz,.28,.055,1.05);
              close.add('box',0x28354a,xx+.24,1.98,zz+.71,.17,.095,.12);
            }
          }
        }
      }
    }
    const level = floor.finish();
    level.position.y = i * storey;
    levels.push(level);
    group.add(level);
  }
  model.equipment = close.finish();
}

export function createRoomLights(kit, building, lessons, activeId) {
  const marks = kit.batch();
  const positions = [];
  const score = item => item.id === activeId ? 0 : ({ live: 1, upcoming: 2, unknown: 3, finished: 4 })[item.state];
  for (const lesson of lessons.sort((a, b) => score(a) - score(b))) {
    const { x, z, width, depth } = roomPosition(building, lesson);
    if (positions.some(p => p.x === x && p.z === z)) continue;
    const color = lesson.id === activeId ? 0xffbf69 : lesson.state === 'live' ? 0x36f2c3 : lesson.state === 'finished' ? 0x8395ab : 0x70c8fd;
    const y = 1.12;
    marks.add('tint', color, x, y, z, width - .5, 1, depth - .4);
    for (const side of [-1, 1]) {
      marks.add('highlight', color, x, 4.3, z + side * depth / 2, width, .21, .21);
      marks.add('highlight', color, x + side * width / 2, 4.3, z, .18, .18, depth);
      for (const corner of [-1, 1]) {
        marks.add('highlight', color, x + side * width / 2, 2.75, z + corner * depth / 2, .17, 3.25, .17);
      }
    }
    positions.push({ id: lesson.id, x, z, width, floor: lesson.floor, color });
  }
  return { mesh: marks.finish(), positions };
}
