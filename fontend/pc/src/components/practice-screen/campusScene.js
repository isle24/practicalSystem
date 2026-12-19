import {
  Box3, Color, DirectionalLight, DoubleSide, FogExp2, HemisphereLight, MeshLambertMaterial, PCFShadowMap,
  Matrix4, PerspectiveCamera, Ray, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildings, localPoint, northGate } from './campusPlan';
import { createModelKit } from './modelKit';
import { createGround } from './campusGround';
import { createOptics, createSky } from './campusOptics';
import { createLake } from './campusLake';
import { buildSections, createFloorBands, createRoomLights, createTeachingBuilding, separation, storey } from './teachingBuildings';

export function createCampusScene(canvas, callbacks) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = 'srgb';
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 1, 1900);
  const optics = createOptics(renderer, camera);
  const controls = new OrbitControls(camera, canvas);
  controls.minPolarAngle = .015;
  controls.maxPolarAngle = 1.555;
  controls.minDistance = 17;
  controls.maxDistance = 920;
  controls.enablePan = false;
  controls.rotateSpeed = .53;
  controls.zoomSpeed = .72;
  controls.autoRotateSpeed = .48;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const kit = createModelKit();
  const horizon = createSky(kit.day);
  scene.add(createGround(kit), horizon);
  const releaseLake = createLake(kit, scene);
  const models = buildings.map(building => createTeachingBuilding(kit, building));
  for (const model of models) scene.add(model.group);
  const clock = models.find(item => item.clock).clock;
  const white = new MeshLambertMaterial({ color: 0xe6f2fb, side: DoubleSide });
  white.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '');
  };
  const details = [];
  scene.traverse(o => { if (o.userData.detail) details.push(o); });
  const sky = new HemisphereLight(0xb4d9ff, 0x395072, 1.16);
  const key = new DirectionalLight(0xb9ddff, 1.93);
  key.position.set(-204, 247, 148);
  const rim = new DirectionalLight(0x6d9dfd, 1.22);
  rim.position.set(100, 110, -220);
  scene.add(sky, key, rim);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -278, right: 278, top: 265, bottom: -265, near: 5, far: 730 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = .12;
  key.shadow.radius = 2.2;
  key.shadow.bias = -.00038;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const night = new Color(0x0c1c34), day = new Color(0xa7cde5);
  const fog = new FogExp2(night, .0014);
  scene.fog = fog;
  let width = 1, height = 1, frameId = 0, animation = null, mode = 'day', swipe = .5;
  let selected = null, floor = 0, marks = [], view = 'orbit', exterior = false, room;
  let startPointer = null, disposed = false;
  const point = new Vector3(), normal = new Vector3();
  const ray = new Raycaster(), pointer = new Vector2(), box = new Box3();
  const hit = new Vector3(), inverse = new Matrix4(), localRay = new Ray();
  const gateWorld = new Matrix4().makeRotationY(northGate.yaw).setPosition(northGate.x, 0, northGate.z);

  function invalidate() {
    if (frameId || disposed || document.hidden) return;
    frameId = requestAnimationFrame(render);
  }

  function setLight(whiteModel) {
    const sun = mode === 'day';
    scene.background = whiteModel || sun ? day : night;
    scene.overrideMaterial = whiteModel ? white : null;
    horizon.visible = !whiteModel;
    kit.lighting(sun, whiteModel);
    for (const mesh of details) mesh.visible = !whiteModel && !(sun && mesh.userData.detail === 'pool');
    sky.intensity = whiteModel ? 1.76 : sun ? 1.74 : 1.08;
    key.intensity = whiteModel ? 2.32 : sun ? 3.15 : 1.82;
    sky.color.set(whiteModel ? 0xf2f9ff : sun ? 0xd4eaff : 0x91bcff);
    sky.groundColor.set(sun ? 0xb9a997 : 0x324265);
    key.color.set(whiteModel ? 0xfff9eb : sun ? 0xffe4bd : 0xb9d8ff);
    rim.color.set(sun ? 0xfff4e7 : 0x6d9dfd);
    rim.intensity = whiteModel ? .68 : sun ? .47 : 1.23;
    const distance = camera.position.distanceTo(controls.target);
    fog.color.copy(scene.background);
    fog.density = (whiteModel ? .49 : sun ? (selected ? .32 : .21) : .39) / Math.max(150, distance);
  }

  function pose() {
    if (!selected && view === 'lake') {
      const { x, z } = localPoint(northGate, 0, 200);
      return { position: new Vector3(-70, 15.4, -127), target: new Vector3(x, 6.6, z), fov: 39 };
    }
    if (!selected && view === 'entry') {
      const eye = localPoint(northGate, 0, -34);
      return { position: new Vector3(eye.x, 2.03, eye.z), target: new Vector3(northGate.x, 6.5, northGate.z),
        fov: Math.max(41, 2 * Math.atan(39 / (34 * camera.aspect)) * 180 / Math.PI) };
    }
    const top = view === 'top';
    const share = width > 1020 ? .617 : width > 780 ? .76 : .89;
    if (!selected && view === 'gate') {
      const center = localPoint(northGate, -21, 82);
      const target = new Vector3(center.x, 7, center.z);
      const distance = Math.max(308, 420 / (camera.aspect * share));
      const eye = localPoint(northGate, -21, 82 - distance * .801);
      return { position: new Vector3(eye.x, 7 + distance * .599, eye.z), target, fov: 52 };
    }
    const b = selected?.building;
    const target = selected ? selected.group.position.clone() : new Vector3(top ? 7 : -2, 7, top ? -28 : 4);
    const pitch = top && !selected ? 1.554 : top ? 1.31 : !selected ? .833 : exterior ? .26 : room ? .898 : floor ? .87 : .49;
    const yaw = top ? b?.yaw || 0 : selected ? b.yaw + (exterior ? -.23 : room ? .67 : -.31) : -.59;
    const roomHeight = exterior ? selected.height + ({ L: 22, H: 25 }[b.id] || 12)
      : floor ? 48 : (b?.floors || 0) * (storey + separation);
    if (selected) {
      target.copy(selected.group.localToWorld(point.set(room?.x || 0,
        exterior ? roomHeight * .505 : floor ? (floor - 1) * storey + (room ? 1.9 : 2.6) : roomHeight * .45,
        room ? room.z * .75 : exterior ? b.wingZ || 0 : 0)));
    }
    const extent = room ? 25 : exterior ? b.width * (b.id === 'T' ? 1.63 : 1.34) : selected ? b.width * 1.24 + 8 : 435;
    const minHeight = !selected ? top ? 628 : 370 : room ? 22 : exterior ? roomHeight * (b.id === 'T' ? 2.16 : 1.51) : floor ? 76 : roomHeight * 1.46 + 26;
    const fit = Math.max(extent / (camera.aspect * share), minHeight);
    const distance = fit / (2 * Math.tan(34 * Math.PI / 360));
    const position = new Vector3(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw))
      .multiplyScalar(distance).add(target);
    return { position, target, fov: 34 };
  }

  function move(immediate = false) {
    const to = pose();
    const duration = reduced.matches || immediate ? 0 : 850;
    animation = {
      ...to, fromFov: camera.fov, from: camera.position.clone(), center: controls.target.clone(),
      start: performance.now(), duration,
      fromLevels: selected?.levels.map(level => level.position.y) || [],
      fromCrown: selected?.crown.position.y || 0,
    };
    invalidate();
  }

  function animate(now) {
    if (!animation) return;
    const a = animation;
    const t = a.duration ? Math.max(0, Math.min(1, (now - a.start) / a.duration)) : 1;
    const k = t * t * (3 - 2 * t);
    if (a.fromFov !== a.fov) {
      camera.fov = a.fromFov + (a.fov - a.fromFov) * k;
      camera.updateProjectionMatrix();
    }
    camera.position.lerpVectors(a.from, a.position, k);
    controls.target.lerpVectors(a.center, a.target, k);
    if (selected && !exterior) {
      selected.crown.position.y = a.fromCrown + (38 - a.fromCrown) * k;
      selected.crown.visible = selected.crown.position.y < 15;
      selected.levels.forEach((level, i) => {
        const dest = i * (storey + (floor ? 0 : separation));
        level.position.y = a.fromLevels[i] * (1 - k) + dest * k;
        level.visible = !floor || i < floor;
      });
    }
    controls.maxPolarAngle = view === 'entry' ? 1.71 : view === 'lake' ? 1.63 : 1.565;
    controls.update();
    if (t >= 1) {
      animation = null;
      renderer.shadowMap.needsUpdate = true;
    }
  }

  function anchor(id, x, y, z) {
    point.set(x, y, z).project(camera);
    return { id, x: (point.x * .5 + .5) * width, y: (.5 - point.y * .5) * height, visible: Math.abs(point.z) <= 1 };
  }

  function placeLabels() {
    const pins = [];
    function pin(model, id, x, y, z) {
      const p = model.group.localToWorld(point.set(x, y, z));
      pins.push(anchor(id, p.x, p.y, p.z));
    }
    if (!selected) {
      for (const model of models) {
        const { building: b, height: h } = model;
        if (view === 'entry' || (view === 'lake' && b.id !== 'L')) continue;
        if (view === 'gate' && !['S', 'H', 'L'].includes(b.id)) continue;
        const peak = { L: 23, H: 25, S: 13, A: 12, B: 12, C: 12, T: 7 }[b.id];
        if (view === 'lake') pin(model, b.id, 0, h + 23, 0);
        else if (view === 'top') pin(model, b.id, 0, h, b.id === 'T' ? -66 : b.id === 'A' ? 17 : -14);
        else pin(model, b.id, 0, h + peak + 3, b.id === 'T' ? -54 : 0);
      }
      if (!['lake', 'entry'].includes(view)) pins.push(anchor('gate', northGate.x, 15, northGate.z));
    } else {
      const b = selected.building;
      if (exterior) {
        for (let i = 0; i < b.floors; i++) {
          pin(selected, i + 1, -b.width / 2, (i + .5) * storey + 1.6, (b.wingZ || 0) + b.depth / 2);
        }
      } else if (!floor) {
        selected.levels.forEach((level, i) => pin(selected, i + 1, -b.width / 2, level.position.y + 2.2, 10));
      } else if (marks.length) {
        for (const mark of marks[0].positions) {
          pin(selected, mark.id, mark.x, selected.levels[floor - 1].position.y + (room?.id === mark.id ? 6.3 : 5), mark.z);
        }
      }
    }
    callbacks.labels(pins, controls.getAzimuthalAngle());
  }

  function render(now) {
    frameId = 0;
    if (document.hidden || disposed) return;
    controls.maxDistance = !animation && ['lake', 'entry'].includes(view) ? 172 : Math.max(1040, 870 / camera.aspect);
    if (animation) animate(now);
    else if (controls.autoRotate) controls.update();
    if (camera.position.y < 1.3) {
      camera.position.y = 1.3;
      camera.lookAt(controls.target);
    }
    if (selected) {
      const dx = camera.position.x - controls.target.x, dz = camera.position.z - controls.target.z;
      const length = Math.hypot(dx,dz);
      for (const model of models) {
        if (model === selected) continue;
        const x = model.building.x - selected.building.x, z = model.building.z - selected.building.z;
        const nearer = (x*dx + z*dz) / length;
        const across = Math.abs(x*dz - z*dx) / length;
        const hidden = nearer > 15 && nearer < length + 18 && across < model.building.width*.57
          && (nearer - 18) * camera.position.y < (model.height + 9) * length;
        if (model.group.visible === hidden) renderer.shadowMap.needsUpdate = true;
        model.group.visible = !hidden;
      }
    }
    optics.prepare();
    if (mode === 'compare') {
      optics.clip(0, swipe);
      setLight(true);
      renderer.render(scene, camera);
      optics.clip(swipe, 1);
      setLight(false);
      renderer.render(scene, camera);
    } else {
      optics.clip(0, 1);
      setLight(mode === 'white');
      renderer.render(scene, camera);
    }
    optics.finish(controls.getDistance(), room ? 11 : exterior ? 32 : selected ? 46 : view === 'orbit' ? 85 : 141, mode, swipe);
    placeLabels();
    if (animation || controls.autoRotate) invalidate();
  }

  function releaseMeshes(group) {
    group.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    group.removeFromParent();
  }

  function refreshRooms(items, activeId) {
    marks.forEach(mark => releaseMeshes(mark.mesh));
    marks = [];
    if (!selected || exterior) return;
    selected.levels.forEach((level, index) => {
      const rows = items.filter(row => row.room && row.floor === index + 1
        && (floor ? row.floor === floor : row.state === 'live'));
      if (!rows.length) return;
      const mark = createRoomLights(kit, selected.building, rows, activeId);
      level.add(mark.mesh);
      marks.push(mark);
    });
  }

  function focus(id, level, items, lessonId, facade) {
    const changed = selected?.building.id !== (id || undefined) || floor !== level || exterior !== facade;
    exterior = facade;
    if (selected && (selected.building.id !== id || exterior)) {
      selected.shell.visible = selected.crown.visible = true;
      selected.crown.position.y = 0;
      selected.levels.forEach((o, i) => { o.visible = false; o.position.y = i * storey; });
    }
    selected = models.find(item => item.building.id === id);
    floor = level || 0;
    if (selected && !exterior) {
      buildSections(kit, selected);
      selected.shell.visible = false;
      if (floor) {
        const target = selected.levels[floor - 1];
        if (target !== selected.equipment.parent) target.add(selected.equipment);
      } else selected.equipment.removeFromParent();
    }
    for (const model of models) {
      if (!selected || model === selected) model.group.visible = true;
      const levels = [...new Set(items.filter(row => row.state === 'live' && row.floor && row.building === model.building.id)
        .map(row => row.floor))].sort();
      if ((model.active || '') === levels.join(',')) continue;
      model.active = levels.join(',');
      if (model.bands) releaseMeshes(model.bands);
      model.bands = levels.length ? createFloorBands(kit, model.building, levels) : null;
      if (model.bands) model.shell.add(model.bands);
    }
    refreshRooms(items.filter(row => row.building === id), lessonId);
    const nextRoom = floor ? marks[0]?.positions.find(p => p.id === lessonId) : undefined;
    const moved = room?.x !== nextRoom?.x || room?.z !== nextRoom?.z;
    room = nextRoom;
    if (changed || moved) {
      controls.autoRotate = false;
      view = 'orbit';
      renderer.shadowMap.needsUpdate = true;
      move();
    }
    invalidate();
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    renderer.setPixelRatio(Math.min(1.6, Math.max(1.1, window.devicePixelRatio), 2560 / width, 1680 / height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    move(true);
  }

  function pick(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(pointer, camera);
    let best = Infinity, pickId;
    function check(world, id, x, y, z, w, h, d) {
      localRay.copy(ray.ray).applyMatrix4(inverse.copy(world).invert());
      box.setFromCenterAndSize(point.set(x, y, z), normal.set(w, h, d));
      if (localRay.intersectBox(box, hit)) {
        const distance = camera.position.distanceToSquared(hit.applyMatrix4(world));
        if (distance < best) { best = distance; pickId = id; }
      }
    }
    function facade(model, id, y, h) {
      const { id: key, width, depth, wing = 12, wingZ = 0 } = model.building;
      check(model.group.matrixWorld, id, 0, y, 0, width, h, 21);
      for (const side of [-1, 1]) {
        const span = key === 'H' ? 29 : wing;
        check(model.group.matrixWorld, id, side * (width - span) / 2, y, wingZ, span, h, depth);
      }
      if (key === 'A') check(model.group.matrixWorld, id, 0, y, 0, width, h, depth);
      if (key === 'T') check(model.group.matrixWorld, id, 0, y, -65, width, h, 13);
      if (key === 'L') check(model.group.matrixWorld, id, 0, y, -25, 35, h, 30);
    }
    if (!selected) {
      if (view !== 'entry') check(gateWorld, 'gate', 0, 6, 0, 38, 12, 4);
      for (const model of models) {
        const h = model.height + 6;
        facade(model, model.building.id, h / 2, h);
        if (model.clock || model.building.id === 'L') check(model.group.matrixWorld, model.building.id, 0, h + 6, 0, 18, 20, 18);
      }
    } else {
      const b = selected.building;
      if (exterior) {
        for (let i = 0; i < b.floors; i++) facade(selected, i + 1, (i + .5) * storey + 1.6, storey);
      } else if (!floor) selected.levels.forEach((o, i) => check(selected.group.matrixWorld, i + 1, 0, o.position.y + 2, 0, b.width, 4.8, 21));
      else marks[0]?.positions.forEach(m => check(selected.group.matrixWorld, m.id, m.x, selected.levels[floor - 1].position.y + 2, m.z, m.width, 4.8, 8));
    }
    return pickId;
  }

  function onPointerDown(e) {
    startPointer = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null;
  }
  function onPointerUp(e) {
    if (!startPointer || Math.hypot(e.clientX - startPointer[0], e.clientY - startPointer[1]) > 5) return;
    startPointer = null;
    const id = pick(e);
    if (id != null) callbacks.select(id);
  }
  function onPointerMove(e) {
    if (!e.buttons && e.pointerType === 'mouse') canvas.style.cursor = pick(e) != null ? 'pointer' : 'grab';
  }
  function onDragStart() {
    if (animation) animate(animation.start + animation.duration);
    if (!['lake', 'entry', 'gate'].includes(view)) view = 'orbit';
    controls.autoRotate = false;
    callbacks.manual(view);
  }
  function lost(e) { e.preventDefault(); callbacks.unavailable(); }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener('change', invalidate);
  controls.addEventListener('start', onDragStart);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('webglcontextlost', lost);
  document.addEventListener('visibilitychange', invalidate);
  resize();
  return {
    focus,
    time(value) { clock.set(value); invalidate(); },
    mode(value, ratio) { mode = value; swipe = ratio; invalidate(); },
    rotate(value) { controls.autoRotate = value; invalidate(); },
    reset(angle) { view = angle; controls.autoRotate = false; move(); },
    zoom(delta) {
      const distance = controls.getDistance();
      camera.position.sub(controls.target).setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, distance * delta))).add(controls.target);
      controls.update();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      document.removeEventListener('visibilitychange', invalidate);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', lost);
      controls.removeEventListener('change', invalidate);
      controls.removeEventListener('start', onDragStart);
      controls.dispose();
      for (const { equipment } of models) {
        if (equipment && !equipment.parent) releaseMeshes(equipment);
      }
      releaseMeshes(scene);
      key.shadow.dispose();
      horizon.geometry.dispose();
      horizon.material.dispose();
      optics.dispose();
      releaseLake();
      kit.dispose();
      white.dispose();
      renderer.dispose();
    },
  };
}
