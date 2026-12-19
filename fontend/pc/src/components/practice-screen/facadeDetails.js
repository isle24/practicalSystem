const TRIM = 0xf3ecdb, SHADOW = 0x5f6362, METAL = 0x354452;
const HALF_PI = Math.PI / 2;

function beam(add, color, size, a, b, kind = 'box') {
  const [x, y, z] = a, dx = b[0] - x, dy = b[1] - y, dz = b[2] - z;
  add(kind, color, x + dx / 2, y + dy / 2, z + dz / 2, size, Math.hypot(dx, dy, dz), size,
    Math.atan2(dx, dz), 0, Math.atan2(Math.hypot(dx, dz), dy));
}

function skylight(add, x, z) {
  const size = 6.4, rise = 7.2, base = .75;
  add('pavers', 0xa9aba5, x, base / 2, z, size * 2 + 1.3, base, size * 2 + 1.3);
  add('pyramid', 0x4c869e, x, base + rise / 2, z, size * 2, rise, size * 2);
  for (const dir of [-1, 1]) for (const side of [false, true]) {
    const at = (u, t) => {
      const offset = (size + .05) * (1 - t) * dir;
      return [x + (side ? offset : u), base + rise * t + .04, z + (side ? u : offset)];
    };
    for (let j = -4; j <= 4; j++) {
      beam(add, METAL, .105, at(size * j / 4, 0), at(0, 1));
      if (Math.abs(j) < 4) continue;
      for (let k = 1; k < 8; k++) {
        const t = k / 8;
        beam(add, METAL, .08, at(size * (1 - t) * j / 4, t), at(0, t));
      }
    }
  }
}

export function siwei(add, roof, h, cap) {
  const plaster = 0xd63820, post = 0xc83521;
  roof('masonry', post, 0, h + 2.94, 6.6, 26, 6.55, 16.9);
  roof('eaves', METAL, 0, h + 6.18, 6.6, 29, 5.8, 17.4);
  roof('box', 0x1c394b, 0, h + 3.44, 15.3, 24, 4.8, .55);
  for (let i = -8; i <= 8; i++) {
    const x = i * 1.36;
    roof('glass', i % 3 ? 0x5693a7 : 0x3b7f97, x, h + 3.32, 15.63, 1.21, 4.22, .1);
    roof('box', 0x68909b, x, h + 3.32, 15.75, .06, 4.35, .1);
  }
  for (let i = 0; i < 5; i++) roof('box', METAL, 0, h + 1.92 + i * .78, 15.78, 23.6, .13, .15);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const profile = n => [side * n * 1.35, h + 6.17 + 5.78 * (1 - n / 12) ** 1.65];
      const [x, y] = profile(i), [x2, y2] = profile(i+1);
      const angle = Math.atan2(y2-y, Math.abs(x2-x)) * side;
      roof('tiles', cap, (x+x2)/2, (y+y2)/2+.15, 6.5, Math.hypot(x2-x, y2-y)+.14, .64, 21.4, 0, angle);
      for (const z of [-4.17,17.15]) {
        beam(roof, 0x253033, .58, [x,y,z], [x2,y2,z]);
        beam(roof, 0x899294, .15, [x,y+.45,z+.17], [x2,y2+.45,z+.17]);
        beam(roof, 0xffce82, .115, [x,y-.36,z+.14], [x2,y2-.36,z+.14], 'light');
      }
    }
    add('masonry', plaster, side * 10.55, (h + 1) / 2, 13.25, 4.72, h + 1.2, 3.5);
    add('box', 0xb02b19, side * 8.35, h / 2, 13.3, .36, h - .32, 3.56);
    add('box', METAL, side * 7.94, h / 2, 13.15, .52, h, .76);
    for (let i = 0; i < 7; i++) {
      const x = side * (13.4 + i * 4.18);
      add('masonry', plaster, x, h * .48 + 1, 10.77, 1.82, h - .58, 2.26);
      add('box', 0x972618, x + side * .9, h/2, 10.45, .2, h, 1.45);
      add('pavers', 0xb5b9b7, x, 1.72, 10.84, 2.15, 3.27, 2.42);
      for (let k = 0; k < 3; k++) {
        add('box', 0x54403a, x, h - 1.13 + k * .47, 11 + k * .34, 2.34 + k * .47, .38, 2.17 + k * .4);
      }
    }
    for (let i = 0; i < 28; i++) {
      roof('box', 0x526375, side * (13.1 + i * 1.07), h + .31, 11.97, .34, .56, 2.2);
    }
    skylight(add, side * 25, 17.4);
    add('pavers', 0xb6b1a9, side * 13.2, 1.56, 20, .92, .91, 11.2, 0, 0, .256);
    beam(add, METAL, .14, [side*10.9,3.42,15], [side*10.9,1.1,25]);
    for (let j = 0; j <= 6; j++) {
      add('box', METAL, side * 10.9, 2.87 - j * .38, 15 + j * 1.67, .105, 1.15, .105);
    }
  }
  roof('box', METAL, 0, h+12.4, 6.44, .92, .85, 21.83);
  roof('box', 0x77838d, 0, h+12.82, 6.44, .6, .18, 22.23);
  add('box', plaster, 0, h-.32, 13.86, 25.4, 2.7, 3.19);
  add('box', 0x762d1b, 0, h-1.68, 14.85, 16.12, .39, .85);
  for (let i=-6;i<=6;i++) {
    add('box', METAL, i*1.23, h*.45, 13.37, .14, h*.89, .26);
  }
  for (let i=0;i<11;i++) add('box', METAL, 0, 3.2+i*1.9, 13.36, 15.9, .11, .21);
}

export function entrance(add, b, h, width) {
  const { id, name } = b;
  const siweiHall = id === 'S';
  const count = siweiHall ? 14 : 10;
  const doorZ = id === 'A' ? 11.85 : siweiHall || id==='T' || id==='C' ? 13.75 : 13.18;
  const stepWidth = siweiHall ? 19.6 : width - 1;
  const run = siweiHall ? .82 : .72;
  const rise = siweiHall ? .165 : .175;
  const top = rise * count;
  for (let i = 0; i < count; i++) {
    const z = doorZ + 1.25 + run * i;
    const w = stepWidth + i * (siweiHall ? .55 : .43);
    add('pavers', 0xc3c5bf, 0, (count-i)*rise*.5,z,w,(count-i)*rise,run+.04);
    add('box', 0x999894, 0, (count-i)*rise-.07,z+run/2,w+.03,.108,.09);
    for (const side of [-1, 1]) {
      add('box', 0xd5d4c8, side*w*.5, (count-i)*rise, z, .52,.63,run+.2);
      if (i%2===0) add('light', 0xffd495,side*w*.5,(count-i)*rise+.36,z,.32,.14,.62);
    }
  }
  add('pavers', 0xc9c8bc, 0, top*.5, doorZ+.05, stepWidth, top, 2.45);
  for (let i = -2; i <= 2; i++) {
    const x = i * (siweiHall ? 2.7 : 2.08);
    add('box', METAL, x, top + 1.72, doorZ, 2.05, 3.45, .26);
    for (const sign of [-1, 1]) {
      add('glass', i%2===0 ? 0xffce81 : 0xb97c4b, x + sign * .49, top + 1.73, doorZ+.16, .89, 3.25, .09);
      add('box', 0xe2decd, x + sign * .15,top+1.41,doorZ+.29,.052,.94,.1);
    }
  }
  const y = siweiHall ? h-.33 : id==='A' ? 6.69 : 6.54;
  const z = siweiHall ? 15.51 : doorZ + 1.22;
  if (!siweiHall) {
    add('box', METAL,0,y-.82,z-1.17,13.6,.39,3.65);
    add('box', 0x75462e, 0,y,z-.21,10.6,1.79,.48);
    add('box', 0xebb96b,0,y+.88,z,10.85,.09,.24);
    add('light', 0xffdb88,0,y-.87,z+.18,10.53,.09,.13);
  }
  add('name:' + name, 0xffdc88, 0, y, z+.08, siweiHall ? 11.2 : 8.79, siweiHall ? 2.24 : 1.52, .1);
  for (const sign of [-1,1]) {
    add('box', METAL, sign*5.33,top+1.66,doorZ+.78,.2,3.37,.22);
    add('light',0xffbe77,sign*5.33,top+2.05,doorZ+.91,.14,1.45,.12);
  }
}

export function portico(add, id, h, width) {
  const columns = id === 'H' ? 5 : 3;
  const y = id === 'H' ? h*.61 : id === 'B' ? h*.88 : h*.72;
  const z = 14.6;
  if (id === 'C' || id === 'T') {
    const span = id === 'C' ? 12 : 16;
    add('box', 0x155985,0,h*.51,12.6,span,h,1.6);
    for (let n = 0; n < 7; n++) {
      const x = span * ((n+.5)/7-.5);
      for (let i=0;i<h/2.3-1;i++) {
        add('glass',n % 3 === 0 ? 0x31709a : 0x1e456b, x,2.5+i*2.3,13.47,span/7-.13,2.17,.1);
      }
      add('box', 0x7c8789, x-span/14,h/2,13.56,.11,h,.39);
    }
    add('box', TRIM,0,h+.17,12.8,span+1.1,.45,3.6);
    if (id==='C') {
      for (const dir of [-1,1]) {
        for (let k=0;k<6;k++) {
          add('box',0x6c463d,dir*16.05,k*4.6+1.69,10.33,18.16,.37,.65);
          add('box',0xf3edda,dir*35,k*4.6+1.69,15.51,12.37,.49,.71);
        }
        for (const x of [6.6,28.7,40.93]) {
          add('masonry',0x693f36,dir*x,h/2,x<28?10.43:15.57,1.48,h,.85);
        }
      }
    }
    return;
  }
  for (let i = 0; i <= columns; i++) {
    const x = (i/columns-.5) * (width - 2.8);
    const size = id === 'L' ? 1.98 : 1.45;
    add('column', 0xf8f0dc, x,y/2,z,size,y,size);
    for (const [height,w,depth] of [[1.9,2.13,.82],[2.4,1.89,.41],[2.75,1.58,.32],[y-1.4,1.51,.23],[y-.99,1.76,.42],[y-.54,2.05,.69]]) {
      add(w>2 ? 'box' : 'column', TRIM, x,height,z,w,depth,w);
    }
    for (let j=-2;j<=2;j++) {
      const angle = j*Math.PI/6;
      add('box',0xd7cbb9,x+Math.sin(angle)*size*.5,(y+1.3)*.5,z+Math.cos(angle)*size*.5,.061,y-4.16,.066,angle);
    }
    add('light',0xffd395,x,2.68,z+1.08,.48,.16,.32);
  }
  for (const [offset,w,d,dy,tint] of [[0,1.4,4.5,1.33,TRIM],[.7,1.9,4.75,.18,SHADOW],[1.05,2.6,5.14,.49,TRIM]]) {
    add('box',tint,0,y+offset,z-.7,width+w,dy,d);
  }
  add('light', 0xffdb91,0,y-.64,z+1.5,width+1.3,.13,.2);
  if (id === 'L') return;
  const rise = id === 'B' ? 4.93 : 5.4;
  add('gable',0xe7deca,0,y+1.17,z-.78,width+2.3,rise,4.65);
  add('gable',TRIM,0,y+1.54,z+1.6,width-1.15,rise-1.24,.36);
  for (const dir of [-1,1]) {
    for (const [offset, size, color] of [[.27,.5,SHADOW],[.68,.38,TRIM]]) {
      beam(add,color,size,[0,y+1.28+rise+offset,z+1.74],[dir*(width+3.7)*.5,y+1.01+offset,z+1.74]);
    }
  }
}

export function arcade(add, roof, kit, h, id, w) {
  const tx = id === 'A' ? 11 : id === 'B' ? 8.87 : 25;
  for (const sx of [-tx, tx]) {
    for (const z of id === 'A' ? [-9, 9] : [9]) {
      add('masonry', 0x98573a, sx, h/2, z, 5.9, h, 5.6);
      for (const s of [-1,1]) add('box',TRIM,sx+2.62*s,h/2,z+2.84,.53,h,.45);
      if (id !== 'A') {
        add('box', 0x425265,sx,h/2,z+2.86,2.65,h-.44,.34);
        for (let k=0;k<h/4.6-1;k++) {
          add('glass', 0x367da4,sx,k*4.6+3.7,z+3.07,2.33,3.75,.11);
          add('box', TRIM,sx,k*4.6+1.62,z+3.12,2.56,.39,.28);
          add('box', 0x949a96,sx,k*4.6+3.7,z+3.19,.11,3.86,.21);
        }
      }
      roof('box', TRIM,sx,h+.29,z,6.92,.72,6.92);
      roof('box', 0x54493f,sx,h+2.66,z,5.22,4.46,5.22);
      for (const side of [-1,1]) {
        roof('glass',0xe2ae71,sx,h+2.31,z+side*2.69,3.08,3.46,.19);
        for (const dir of [-1,1]) roof('box',TRIM,sx+side*2.39,h+2.54,z+dir*2.39,1.25,4.49,1.25);
        roof('arch', TRIM,sx,h+2.26,z+side*2.95,5.04,2.51,.32);
        roof('arch', TRIM,sx+side*2.95,h+2.26,z,5.04,2.51,.32,HALF_PI);
      }
      roof('box',TRIM,sx,h+4.89,z,6.87,.6,6.87);
      if (id === 'A') {
        roof('column',0x2f3b41,sx,h+5.74,z,5.76,1.31,5.76);
        roof('dome',0xffe3ab,sx,h+6.29,z,6.53,6.38,6.53);
        roof('ring',0xf9cc81,sx,h+6.39,z,7.1,1,7.1);
        for (let n=0;n<12;n++) {
          const a = Math.PI*n/6;
          roof('column',TRIM,sx+Math.sin(a)*2.93,h+5.74,z+Math.cos(a)*2.93,.27,1.27,.27);
        }
      } else {
        roof('pyramid',0x403b3a,sx,h+7.47,z,7.2,4.96,7.2);
      }
      roof('column',0xdab16f,sx,h+10.11,z,.16,2.43,.16);
      roof('ball',0xfad694,sx,h+11.36,z,.48,.48,.48);
    }
  }
  if (id === 'A' || id === 'B') {
    for (const dir of [-1,1]) {
      for (let i=0;i<(id==='A' ? 8 : 3);i++) {
        const x = dir * (14 + (w/2-15)*i/8);
        const z = id === 'A' ? 17.32 : Math.abs(x) > w/2-12 ? 15.32 : 10.18;
        const top = (id === 'A' ? 9 : 4) + kit.random()*(id==='A' ? 13 : 7);
        for (let k=0;k<top;k+=1.33) {
          add('crown',k%3>1 ? 0x68982e : 0x458728,x+Math.sin(k)*.39,k+.82,z,
            1.35+kit.random()*1.8,2.8,1.7,kit.random()*3);
        }
      }
    }
  }
}

export function clockTower(roof, kit, h) {
  const stone = 0xe0d6c0;
  for (const [width, depth, bottom, height] of [[21.5,14,1.3,4.2],[15.1,11.4,5.5,3.65],[10,9.5,9.15,8.8]]) {
    roof('pavers',stone,0,h+bottom+height/2,4,width,height,depth);
    for (const dir of [-1,1]) {
      roof('box',TRIM,dir*(width/2-.46),h+bottom+height/2,4+depth/2,.93,height,.73);
    }
    roof('box',0xa89680,0,h+bottom+height-.39,4,width+.67,.27,depth+.8);
    roof('box',TRIM,0,h+bottom+height,4,width+1.3,.52,depth+1.32);
  }
  roof('pyramid',0xc9ba9c,0,h+20.91,4,10.95,5.75,10.95);
  roof('column',0x96836a,0,h+24.08,4,.18,1.55,.18);
  for (let n=-4;n<=4;n++) {
    roof('box',0x9d907d,n*1.38,h+7.14,9.8,.86,2.16,.28);
    roof('box',TRIM,n*1.38,h+7.14,10.01,.63,1.93,.23);
  }
  const y = h+13.52;
  roof('column',0x847669,0,y,8.98,7.41,.52,7.41,0,0,HALF_PI);
  roof('disk',0xfff2cc,0,y,9.27,6.91,.22,6.91,0,0,HALF_PI);
  for (let i=0;i<12;i++) {
    const a = Math.PI*i/6;
    roof('box',0x20282f,-Math.sin(a)*2.94,y+Math.cos(a)*2.94,9.49,.16,i%3 ? .5 : .81,.1,0,a);
  }
  roof('ball',0xaf844e,0,y,9.82,.54,.54,.54);
  const hands = [1.91,2.66].map((length,i) => {
    const batch = kit.batch();
    batch.add('box',0x142332,0,length/2-.19,0,i ? .16 : .28,length+.38,.18);
    const hand = batch.finish();
    hand.position.set(0,y,9.61+i*.1);
    return hand;
  });
  return {
    hands,
    set(time) {
      const [hour, minute] = time.split(':').map(Number);
      hands[0].rotation.z = -(hour+minute/60)*Math.PI/6;
      hands[1].rotation.z = -minute*Math.PI/30;
    },
  };
}

export function guangjinGate(add) {
  const limestone = 0xe3d5be, base = 0x8f847a;
  add('pavers', limestone, 0, 9.25, 0, 18.6, 4.15, 2.4);
  for (const y of [7.26, 8.72, 10.65, 11.44]) add('box', 0xefe1cb, 0, y, 0, 19, .19, 2.74);
  add('name:成都锦城学院', 0xb42214, 0, 9.69, -1.23, 12.4, 1.99, .1, Math.PI);
  add('box', 0xb5904c, 0, 7.94, -1.34, 4.56, 1.3, .32);
  add('box', 0x105175, 0, 7.94, -1.54, 4.35, 1.12, .18);
  add('name:广进门', 0xffca67, 0, 7.94, -1.65, 3.34, 1.18, .1, Math.PI);
  for (const dir of [-1, 1]) {
    const x = dir * 10.46, arch = dir * 15.6;
    add('pavers', limestone, x, 5.81, 0, 3.35, 12.44, 3.84);
    add('pavers', base, x, .87, 0, 3.69, 2.47, 4.1);
    for (const y of [2.2, 8.71, 11.98]) add('box', 0xf7e8ce, x, y, 0, 3.98, .27, 4.21);
    for (const face of [-1, 1]) {
      add('glass', 0x21405b, x, 4.65, face * 1.95, 1.34, 5.03, .1);
      add('arch', limestone, x, 6.55, face * 2.03, 1.69, .75, .16);
      add('box', TRIM, x, 4.66, face * 2.03, .06, 4.96, .11);
      for (let y = 2.62; y < 7; y += 1.08) add('box', TRIM, x, y, face * 2.03, 1.4, .07, .09);
      add('column', 0xc4b59d, x - dir * 1.85, 3.48, face * 1.21, .49, 7.22, .49);
      add('pavers', base, x - dir * 1.85, .57, face * 1.21, .78, 1.75, .8);
    }
    add('pyramid', limestone, x, 13.35, 0, 2.56, 2.4, 2.51);
    add('ball', 0xfde1b4, x, 14.63, 0, .45, .64, .45);
    add('arch', limestone, arch, 4.05, 0, 6.93, 4.35, 3.25);
    add('pavers', limestone, arch, 8.33, 0, 7.22, .55, 3.53);
    for (const side of [-1, 1]) {
      add('pavers', limestone, arch + side * 3.01, 1.87, 0, .92, 4.47, 3.26);
      add('pavers', base, arch + side * 3.01, .4, 0, 1.01, 1.46, 3.38);
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (i + .5) / 14;
      add('box', TRIM, arch + 2.77 * Math.cos(a), 4.05 + 3.47 * Math.sin(a), -1.69, .44, .78, .34, 0, a);
    }
    for (const dx of [2.05, 6.1]) {
      add('column', 0x9b772e, dir * dx, 6.6, 0, .13, 1.21, .13);
      add('ball', 0xdc2f18, dir * dx, 6.37, 0, 1.25, .9, 1.25);
      add('disk', 0xf5bf59, dir * dx, 5.7, 0, .33, .56, .33);
    }
    for (const side of [-1, 1]) {
      add('box', base, dir * 12, .14, side * 5.42, .41, .76, 7.2);
      add('box', TRIM, dir * 12, 1.21, side * 5.42, .14, .14, 7.2);
      for (let z = 2; z < 9; z += .55) add('box', TRIM, dir * 12, .69, side * z, .08, 1.12, .08);
    }
  }
  add('box', 0x929d9e, 0, .49, -3.6, 1.9, 1.59, 2.6);
  add('glass', 0x367393, 0, 2, -3.6, 1.8, 1.6, 2.46);
  add('box', 0x2e516c, 0, 2.9, -3.6, 2.19, .31, 2.93);
}
