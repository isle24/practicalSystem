import { BackSide, DepthTexture, Mesh, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector2, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// 深度采样只影响三维画面，楼层和课表文字单独投影。
export function createOptics(renderer, camera) {
  const size = new Vector2();
  const frame = new WebGLRenderTarget(1, 1, {
    depthTexture: new DepthTexture(1, 1), samples: Math.min(4, renderer.capabilities.maxSamples),
    colorSpace: SRGBColorSpace,
  });
  const uniforms = {
    sceneMap: { value: frame.texture }, depthMap: { value: frame.depthTexture },
    resolution: { value: size }, limits: { value: new Vector2(camera.near, camera.far) },
    focal: { value: 1 }, focus: { value: 0 }, zone: { value: 0 },
    day: { value: 1 }, white: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms, depthWrite: false, depthTest: false,
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D sceneMap;
      uniform sampler2D depthMap;
      uniform vec2 resolution;
      uniform vec2 limits;
      uniform float focal;
      uniform float focus;
      uniform float zone;
      uniform float day;
      uniform float white;
      varying vec2 coord;
      float distanceAt(vec2 point) {
        float d = texture2D(depthMap, point).x;
        return limits.x * limits.y / (limits.y - d * (limits.y - limits.x));
      }
      float horizon(vec2 at, float z, float span) {
        float diff = z - distanceAt(at);
        return diff * inversesqrt(span * span + diff * diff) * (1. - smoothstep(3., 10., abs(diff)));
      }
      void main() {
        vec3 rgb = texture2D(sceneMap, coord).rgb;
        float z = distanceAt(coord);
        float pixel = z / focal;
        float angle = fract(sin(dot(floor(gl_FragCoord.xy), vec2(41.31, 83.31))) * 684.31) * 3.14159;
        vec2 dir = vec2(cos(angle), sin(angle));
        mat2 turn = mat2(-.73737, .67549, -.67549, -.73737);
        float occlusion = 0.;
        float radius = clamp(2.6 / pixel, 3., 28.);
        vec3 glow = vec3(0.);
        for (int i=0; i<7; i++) {
          float r = .85 + radius * pow((float(i)+1.) / 7., 1.5);
          vec2 offset = dir * r / resolution;
          float shadow = horizon(coord + offset,z,r*pixel) + horizon(coord - offset,z,r*pixel);
          occlusion += clamp(shadow - .06, .0, 1.2);
          if (day < .5 && coord.x > white) {
            vec3 nearby = texture2D(sceneMap, coord+dir*(2.+float(i)*1.4)/resolution).rgb;
            glow += nearby * smoothstep(.24,.87,max(nearby.r,nearby.g));
          }
          dir = turn * dir;
        }
        float blur = smoothstep(zone, zone * 1.63 + 30., abs(z-focus));
        if (blur > .01) {
          vec3 sum = rgb;
          vec2 spread = vec2(resolution.y * .0051) * blur / resolution;
          for (int i=0; i<12; i++) {
            sum += texture2D(sceneMap,coord+dir*spread*sqrt((float(i)+1.)/12.)).rgb;
            dir = turn * dir;
          }
          rgb = sum / 13.;
        }
        rgb *= 1. - (.066 - .051 * blur) * occlusion;
        rgb += .072 * glow;
        rgb = max(vec3(0.), (rgb - .114) * 1.078 + .114);
        rgb *= mix(vec3(1.03,1.035,1.07),vec3(1.035,1.027,1.02),day);
        gl_FragColor = vec4(rgb, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const quad = new FullScreenQuad(material);
  return {
    prepare() {
      renderer.getDrawingBufferSize(size);
      frame.setSize(size.x, size.y);
      renderer.setRenderTarget(frame);
    },
    clip(start, end) {
      frame.scissorTest = end - start < 1;
      frame.scissor.set(Math.round(size.x * start), 0, Math.round(size.x * end) - Math.round(size.x * start), size.y);
      renderer.setRenderTarget(frame);
    },
    finish(distance, zone, mode, split) {
      renderer.setRenderTarget(null);
      uniforms.focal.value = size.y * camera.projectionMatrix.elements[5] * .5;
      uniforms.focus.value = distance;
      uniforms.zone.value = zone;
      uniforms.day.value = mode === 'day' ? 1 : 0;
      uniforms.white.value = mode === 'white' ? 1 : mode === 'compare' ? split : 0;
      quad.render(renderer);
    },
    dispose() {
      quad.dispose();
      material.dispose();
      frame.dispose();
    },
  };
}

export function createSky(day) {
  const sky = new Mesh(new SphereGeometry(1,32,16), new ShaderMaterial({
    uniforms: { daylight: day }, depthWrite: false, side: BackSide,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: `
      uniform float daylight;
      varying vec3 direction;
      float hash(vec2 uv) {
        vec3 p = fract(uv.xyx * vec3(.1031,.103,.0973));
        p += dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float haze(vec2 uv) {
        vec2 i = floor(uv), f = fract(uv);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)), hash(i+1.),f.x),f.y);
      }
      void main() {
        vec3 ray = normalize(direction);
        vec2 p = ray.xz * 3.7 / max(.08,ray.y + .16);
        float cloud = .48*haze(p) + .27*haze(p*2.25) + .16*haze(p*5.1) + .09*haze(p*12.);
        float wisps = smoothstep(.46,.79,cloud) * smoothstep(-.08,.19,ray.y);
        float high = smoothstep(-.09,.84,ray.y);
        vec3 noon = mix(vec3(.68,.806,.85),vec3(.063,.308,.655),high);
        noon = mix(noon,vec3(.99,.93,.86),wisps*.78);
        vec3 evening = mix(vec3(.032,.058,.122),vec3(.004,.011,.047),high) + vec3(.012,.019,.028)*wisps;
        gl_FragColor = vec4(mix(evening,noon,daylight),1.);
        #include <colorspace_fragment>
      }
    `,
  }));
  sky.material.allowOverride = false;
  sky.frustumCulled = false;
  sky.renderOrder = 1;
  return sky;
}
