import { CatmullRomCurve3, Shape, ShapeGeometry, UnsignedByteType, Vector3 } from 'three';
import { lakes } from './campusPlan';
import { Reflector } from 'three/addons/objects/Reflector.js';

const water = {
  name: 'CampusWater',
  uniforms: { ...Reflector.ReflectorShader.uniforms, daylight: { value: 1 } },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 projected;
    varying vec3 worldPos;
    void main() {
      projected = textureMatrix * vec4(position, 1.);
      worldPos = (modelMatrix * vec4(position, 1.)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }
  `,
  fragmentShader: `
    uniform float daylight;
    uniform sampler2D tDiffuse;
    varying vec4 projected;
    varying vec3 worldPos;
    float wave(vec2 p) {
      return sin(1.7 * p.y + .94 * sin(.76 * p.x)) + .6 * sin(3.33 * p.y - p.x * .67) +
        .22 * sin(6.48 * p.y + 1.2 * p.x) + .16 * sin(p.x * 3.5 + 11.13 * p.y);
    }
    void main() {
      vec3 eye = normalize(cameraPosition - worldPos);
      vec2 p = worldPos.xz;
      vec2 n = vec2(wave(p.yx * .8 + .24 * sin(1.2*p)), wave(p + .27*sin(p.yx)));
      vec2 uv = projected.xy / projected.w + n * vec2(.0013,.0036);
      vec3 mirror = texture2D(tDiffuse,uv).rgb;
      vec3 lake = mix(vec3(.011,.105,.185),vec3(.023,.19,.154),daylight);
      float glint = pow(max(0.,dot(reflect(-eye,normalize(vec3(n.x*.056,1.,n.y*.09))),
        normalize(vec3(-.45,.7,-.48)))),48.);
      vec3 hue = mix(lake, mirror, .32 + .55 * pow(1.-abs(eye.y),2.));
      hue += lake * (.06*n.y + .03*n.x) + vec3(.32,.35,.31)*glint*daylight;
      gl_FragColor = vec4(hue,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createLake(kit, scene) {
  const rim = kit.batch();
  const shapes = lakes.map((boundary, index) => {
    const shape = new Shape();
    const curve = new CatmullRomCurve3(boundary.map(([x, z]) => new Vector3(x, 0, z)), true);
    const path = curve.getSpacedPoints(index === 2 ? 48 : 80);
    shape.moveTo(path[0].x, -path[0].z);
    for (let i = 1; i < path.length; i++) {
      const { x, z } = path[i], prev = path[i - 1];
      shape.lineTo(x, -z);
      const length = prev.distanceTo(path[i]), angle = Math.atan2(prev.z - z, x - prev.x);
      const mx = (x + prev.x) / 2, mz = (z + prev.z) / 2;
      rim.add('box', 0xa59a83, mx, .12, mz, length + .16, .82, 1.05, angle);
      rim.add('box', 0xd3c9b6, mx, .56, mz, length + .08, .14, 1.17, angle);
      if (index === 0 && Math.abs((mx + 86) * .422 + mz + 76) < 3.7) continue;
      if (index === 1 && ((mx < -30 && Math.abs(mz + 17) < 4) || (mx > -20 && Math.abs(mz + 24) < 4))) continue;
      if (i % 3 === 0) {
        rim.add('column', 0x574b39, x, 1.12, z, .21, 1.03, .21);
        rim.add('ball', 0xffd7a2, x, 1.72, z, .43, .43, .43);
        rim.add('pool', 0xffbd64, x, .25, z, 4.5, 1, 5);
      }
      for (const y of [1.08, 1.53]) rim.add('box', 0x685841, mx, y, mz, length + .09, .105, .13, angle);
    }
    return shape;
  });
  const lake = new Reflector(new ShapeGeometry(shapes), {
    textureWidth: 768, textureHeight: 480, multisample: 0, clipBias: .001, shader: water,
  });
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = .13;
  lake.material.uniforms.daylight = kit.day;
  lake.getRenderTarget().texture.type = UnsignedByteType;
  const reflect = lake.onBeforeRender.bind(lake);
  lake.onBeforeRender = (renderer, scene, camera) => {
    if (!scene.overrideMaterial) reflect(renderer, scene, camera);
  };
  scene.add(lake, rim.finish());
  return () => { lake.geometry.dispose(); lake.dispose(); };
}
