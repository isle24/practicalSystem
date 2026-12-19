import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, MeshBasicMaterial,
  MeshLambertMaterial, MeshPhongMaterial, RepeatWrapping, SRGBColorSpace,
} from 'three';

function paint(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function grey(tone) {
  return 'rgb(' + [tone, tone, tone].join(',') + ')';
}

// 以世界尺寸铺贴，保持不同朝向、跨距的砖缝和瓦垄连续。
function surface(random, kind, span, columns = 0, rows = 0) {
  const tile = kind === 'tile';
  const map = paint(512, (ctx, size) => {
    ctx.fillStyle = grey(columns ? 148 : 227);
    ctx.fillRect(0, 0, size, size);
    if (columns) {
      const w = size / columns, h = size / rows;
      for (let j = 0; j < rows; j++) {
        for (let i = -1; i < columns; i++) {
          const x = (i + (kind === 'brick' && j % 2 ? .5 : 0)) * w, y = j * h;
          ctx.fillStyle = grey(218 + random() * 32);
          ctx.fillRect(x + 1, y + 1, w - 1, h - 1);
          if (tile) {
            const roll = ctx.createLinearGradient(x, 0, x + w, 0);
            for (const [t, v] of [[0, 117], [.18, 254], [.33, 215], [.45, 160], [1, 208]]) {
              roll.addColorStop(t, grey(v));
            }
            ctx.fillStyle = roll;
            ctx.fillRect(x, y + 2, w, h - 3);
          }
          ctx.fillStyle = 'rgba(255,255,255,.48)';
          ctx.fillRect(x + 1, y + 1, w - 1, 1);
        }
      }
    }
    const grass = kind === 'grass';
    if (grass) {
      for (let i = 0; i < 3500; i++) {
        ctx.fillStyle = i % 2 ? '#92774a21' : '#457b401f';
        ctx.beginPath();
        ctx.ellipse(random() * size, random() * size, random() * 27, random() * 14, random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const pixels = ctx.getImageData(0, 0, size, size);
    const strength = grass ? 80 : columns ? 14 : 45;
    for (let p = 0; p < pixels.data.length; p += 4) {
      const grain = (random() - .5) * strength;
      for (let k = 0; k < 3; k++) pixels.data[p + k] += grain;
    }
    ctx.putImageData(pixels, 0, 0);
  });
  map.wrapS = map.wrapT = RepeatWrapping;
  const mat = new MeshPhongMaterial({ map, side: DoubleSide, specular: tile ? 0x333844 : 0x0b0b0b, shininess: tile ? 35 : 9 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.tileSpan = { value: span };
    shader.vertexShader = 'uniform float tileSpan;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 p = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
      vec3 n = abs(normalize(mat3(instanceMatrix) * normal));
      vMapUv = (n.y > .55 ? p.xz : vec2(n.x > n.z ? p.z : p.x, p.y)) / tileSpan;
    `);
  };
  return mat;
}

function windows(day) {
  const material = new MeshBasicMaterial();
  material.onBeforeCompile = shader => {
    shader.uniforms.daylight = day;
    shader.vertexShader = `
      varying vec3 vMirror;
      varying vec2 pane;
      varying float shade;
      varying float altitude;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      mat4 world = modelMatrix * instanceMatrix;
      vec3 viewDir = normalize((world * vec4(position, 1.)).xyz - cameraPosition);
      vMirror = reflect(viewDir, normalize(mat3(world) * normal));
      pane = uv;
      altitude = world[3].y;
      shade = fract(dot(world[3].xyz, vec3(.357, .135, .297)));
    `);
    shader.fragmentShader = `
      varying vec3 vMirror;
      varying vec2 pane;
      varying float shade;
      varying float altitude;
      uniform float daylight;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float lit = smoothstep(.43,.60,diffuseColor.r);
      float edge = smoothstep(0., .22, min(pane.x, 1. - pane.x)) * smoothstep(.0, .14, 1. - pane.y);
      float screen = .7 + .3 * smoothstep(.0, .12, fract(pane.x * 8.));
      float curtain = mix(1., screen, step(.57, shade));
      float strip = (1. - smoothstep(0., .04, abs(.79 - pane.y))) * edge;
      vec3 night = mix(diffuseColor.rgb * vec3(.44,.52,.62), diffuseColor.rgb * (.68 + pane.y * .48) +
        vec3(.55,.68,.71) * strip, lit) * (.57 + .43 * edge) * curtain;
      float horizon = .07 * sin(vMirror.x*42.) + .05 * sin(vMirror.z*25.);
      float sky = smoothstep(-.44,.36,vMirror.y + horizon + (altitude - 8.) * .009);
      vec3 reflected = mix(vec3(.012,.047,.062),vec3(.255,.481,.68), sky);
      float gleam = pow(max(0.,dot(vMirror,normalize(vec3(-.65,.6,.44)))), 38.);
      vec3 noon = reflected * (.69 + .3 * shade) * (.68 + .32 * edge) * curtain + .034 * strip
                + vec3(.057,.11,.125) * pane.y * shade + vec3(.6,.46,.22) * gleam;
      noon *= (.66 + .34 * smoothstep(.0,.32,1.-pane.y));
      noon += vec3(.095,.069,.032) * lit * (.14 + .86 * shade) * edge;
      diffuseColor.rgb = mix(night, noon, daylight);
    `);
  };
  return material;
}

function leaves(random, clay) {
  const map = paint(256, (ctx, size) => {
    for (let cluster = 0; cluster < 88; cluster++) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * .39;
      const x = size * (.5 + r * Math.sin(a)), y = size * (.5 + r * Math.cos(a));
      const shade = 112 + random() * 64 + (1 - y / size) * 60;
      for (let i = 0; i < 76; i++) {
        const t = random() * Math.PI * 2, d = Math.sqrt(random());
        ctx.fillStyle = grey(shade + random() * 60 - 22);
        ctx.beginPath();
        ctx.ellipse(x + Math.sin(t) * d * 28, y + Math.cos(t) * d * 23,
          2.5 + random() * 4.6, 1.8 + random() * 1.8, random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  const mat = new MeshLambertMaterial({ map, alphaTest: .4, vertexColors: true, side: DoubleSide });
  mat.allowOverride = false;
  mat.onBeforeCompile = shader => {
    shader.uniforms.clay = clay;
    shader.fragmentShader = 'uniform float clay;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.52,.64,.72),clay);
      `)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;');
  };
  return mat;
}

// 树冠由不同朝向的叶簇构成，法线按冠层朝外。
function canopy(random) {
  const pos = [], normal = [], colors = [], uv = [], indices = [];
  for (let i = 0; i < 28; i++) {
    const a = 2.4 * i, y = 2 * (i + .5) / 28 - 1;
    const r = Math.sqrt(1 - y * y) * (.27 + random() * .1);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    const tilt = random() * 1.4 - .45;
    const width = .18 + random() * .148;
    for (const [u, v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      const px = x + width * (Math.cos(a) * u + v * Math.sin(a) * Math.sin(tilt));
      const py = y * .32 + width * v * Math.cos(tilt);
      const pz = z + width * (-Math.sin(a) * u + v * Math.cos(a) * Math.sin(tilt));
      pos.push(px, py, pz);
      normal.push(px, py + .23, pz);
      const light = Math.min(1.25, .72 + py + random() * .22);
      colors.push(light, light, light);
      uv.push((1 + u) / 2, (1 + v) / 2);
    }
    const b = i * 4;
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geometry = new BufferGeometry();
  for (const [name, array] of Object.entries({ position: pos, normal, uv, color: colors })) {
    geometry.setAttribute(name, new Float32BufferAttribute(array, name === 'uv' ? 2 : 3));
  }
  geometry.setIndex(indices);
  geometry.normalizeNormals();
  return geometry;
}

export function campusMaterials(random, cube, hip) {
  const day = { value: 1 }, clay = { value: 0 };
  const foliage = leaves(random, clay);
  const shapes = {
    pavers: [cube, surface(random, 'stone', 9, 6, 9)],
    masonry: [cube, surface(random, 'brick', 5.4, 10, 24)],
    lawn: [cube, surface(random, 'grass', 13)],
    road: [cube, surface(random, 'asphalt', 11)],
    roof: [hip, surface(random, 'tile', 8, 24, 17)],
    glass: [cube, windows(day)],
    crown: [canopy(random), foliage],
  };
  return {
    shapes, day,
    light(value, white) {
      day.value = value ? 1 : 0;
      clay.value = white ? 1 : 0;
    },
  };
}
