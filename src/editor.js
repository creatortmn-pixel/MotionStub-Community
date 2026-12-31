import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { TransformControls } from '../vendor/TransformControls.js';
import { curveData, curveGeometry, ribbonPaint } from './curve-blocks.js';

// This application implements static scene blocking. The viewport camera is
// used only for inspecting the scene with ordinary orbit controls.
const $ = (id) => document.getElementById(id);
const TYPES = {
  block: { label: 'Block', icon: '◇', color: '#a5b9cd' },
  wall: { label: 'Wall', icon: '▥', color: '#a7a39e' },
  road: { label: 'Road', icon: '╳', color: '#434950' },
  kerb: { label: 'Kerb', icon: '▰', color: '#a0a6a7' },
  actor: { label: 'Actor', icon: '⚇', color: '#d69769' },
  vehicle: { label: 'Vehicle', icon: '▱', color: '#5c9cca' },
  tree: { label: 'Tree', icon: '♠', color: '#548673' },
  cylinder: { label: 'Cylinder', icon: '◉', color: '#a99bbd' }
};
const viewport = $('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8b9ba9');
scene.fog = new THREE.Fog('#8b9ba9', 44, 160);
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 260);
camera.position.set(20, 16, 24);
const assets = new THREE.Group();
assets.name = 'Scene objects';
scene.add(assets);
const grid = new THREE.GridHelper(160, 160, '#7c8991', '#89979e');
grid.position.y = .014;
grid.material.transparent = true;
grid.material.opacity = .31;
scene.add(grid);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(170, 170),
  new THREE.MeshStandardMaterial({ color: '#aab5bb', roughness: 1 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

scene.add(new THREE.HemisphereLight(0xd8ecff, 0x697b86, 2.0));
const light = new THREE.DirectionalLight(0xfff0dd, 2.8);
light.position.set(18, 30, 12);
light.castShadow = true;
light.shadow.mapSize.set(2048, 2048);
Object.assign(light.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 100 });
light.shadow.normalBias = .03;
scene.add(light);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
} catch (error) {
  $('webglError').hidden = false;
  console.error('Unable to initialize the 3D viewport:', error);
}
let orbit;
let gizmo;
if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.setAttribute('aria-label', 'Interactive scene viewport');
  renderer.domElement.tabIndex = 0;
  viewport.prepend(renderer.domElement);
  orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 0.5, 0);
  orbit.enableDamping = true;
  orbit.dampingFactor = .12;
  orbit.minDistance = 2.3;
  orbit.maxDistance = 130;
  orbit.maxPolarAngle = Math.PI / 2 - .02;
  orbit.update();
  gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setSize(.8);
  gizmo.setMode('translate');
  scene.add(gizmo);
}

const entities = new Map();
let selection = null;
let projectName = 'Untitled scene';
let pointerStart = null;
let wasDragging = false;
let toastTimer;
const num = (n, min, max, fallback = 0) => Number.isFinite(Number(n)) ? Math.max(min, Math.min(max, Number(n))) : fallback;
const vec = (value, fallback, min, max) => Array.isArray(value) && value.length === 3
  ? value.map((v, i) => num(v, min, max, fallback[i])) : fallback.slice();
const safeColor = (value, fallback) => /^#[\da-f]{6}$/i.test(String(value)) ? String(value) : fallback;
const rad = THREE.MathUtils.degToRad;
const deg = THREE.MathUtils.radToDeg;
const format = n => String(Number(n.toFixed(2)));

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').classList.add('show');
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2300);
}
function standard(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .72, metalness: .05, ...extra });
}
function mesh(geometry, material, position = [0, 0, 0], tint = false) {
  const m = new THREE.Mesh(geometry, material);
  m.position.fromArray(position);
  m.castShadow = m.receiveShadow = true;
  if (tint) m.userData.tint = true;
  return m;
}
function box(w, h, d, material, position, tint = false) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, position, tint);
}
function cylinder(top, bottom, h, material, position, tint = false, segments = 20) {
  return mesh(new THREE.CylinderGeometry(top, bottom, h, segments), material, position, tint);
}
function makeModel(kind, color) {
  const root = new THREE.Group(), base = standard(color);

  if (kind === 'block') {
    root.add(box(2, 2, 2, base, [0, 1, 0], true));
  } else if (kind === 'cylinder') {
    root.add(cylinder(.8, .8, 1.8, base, [0, .9, 0], true));
  } else if (kind === 'wall') {
    root.add(box(4, 2.7, .32, base, [0, 1.35, 0], true));
    root.add(box(4.12, .12, .42, standard('#a2a6a7'), [0, .06, 0]));
  } else if (kind === 'road' || kind === 'kerb') {
    const isRoad = kind === 'road', shift = isRoad ? 0 : 2.05;
    const points = [
      [-8, isRoad ? .06 : .2, -2 + shift],
      [-3, isRoad ? .06 : .2, -2 + shift],
      [2, isRoad ? .06 : .2, 0 + shift],
      [8, isRoad ? .06 : .2, 0 + shift]
    ];
    const data = curveData('ribbon', { profile: isRoad ? 'road' : 'kerb', points, width: isRoad ? 4 : .25 });
    // Shared procedural geometry from the original scene-building library.
    // The road surface is generated entirely inside the public editor.
    if (isRoad) {
      base.onBeforeCompile = ribbonPaint;
      base.customProgramCacheKey = () => 'community-road-markings-v1';
      base.roughness = .98;
    }
    root.add(mesh(curveGeometry('ribbon', data), base, [0, 0, 0], true));
  } else if (kind === 'actor') {
    // Deliberately static, low-poly human blockout.
    const clothing = standard(color), skin = standard('#d9a98c'), pants = standard('#465365'), shoes = standard('#2a303a');
    root.add(cylinder(.25, .23, .62, clothing, [0, 1.23, 0], true));
    root.add(mesh(new THREE.SphereGeometry(.19, 18, 12), skin, [0, 1.76, .015]));
    root.add(cylinder(.075, .075, .12, skin, [0, 1.54, 0]));
    for (const side of [-1, 1]) {
      const arm = cylinder(.075, .064, .55, clothing, [side * .34, 1.18, .02], true);
      arm.rotation.z = side * .11;
      root.add(arm);
      root.add(cylinder(.1, .087, .58, pants, [side * .13, .435, 0]));
      root.add(box(.19, .15, .34, shoes, [side * .13, .085, .08]));
      root.add(mesh(new THREE.SphereGeometry(.07, 12, 10), skin, [side * .36, .89, .02]));
    }
  } else if (kind === 'vehicle') {
    // Generic static vehicle primitive; no drive system or motion data.
    const trim = standard('#252d34'), glass = standard('#75a1b3', { roughness: .25, metalness: .12 });
    root.add(box(1.8, .5, 3.35, base, [0, .57, 0], true));
    root.add(box(1.48, .62, 1.6, base, [0, 1.07, -.28], true));
    const windscreen = box(1.32, .42, .07, glass, [0, 1.15, .54]);
    windscreen.rotation.x = -.22;
    root.add(windscreen);
    root.add(box(1.34, .34, .07, glass, [0, 1.16, -1.1]));
    for (const side of [-1, 1]) {
      root.add(box(.055, .36, 1.24, glass, [side * .75, 1.13, -.29]));
      for (const z of [-1.05, 1.07]) {
        const wheel = cylinder(.39, .39, .23, trim, [side * .89, .38, z], false, 24);
        wheel.rotation.z = Math.PI / 2;
        root.add(wheel);
        const hub = cylinder(.2, .2, .24, standard('#a5afb6', { metalness: .45 }), [side * .91, .38, z], false, 20);
        hub.rotation.z = Math.PI / 2;
        root.add(hub);
      }
      root.add(box(.38, .2, .06, standard('#f7e7c5', { emissive: '#4b401b' }), [side * .6, .63, 1.69]));
      root.add(box(.34, .19, .06, standard('#cf635e'), [side * .63, .63, -1.69]));
    }
  } else if (kind === 'tree') {
    const bark = standard('#836e56');
    root.add(cylinder(.12, .19, 2.1, bark, [0, 1.05, 0]));
    root.add(mesh(new THREE.IcosahedronGeometry(1.08, 1), base, [0, 2.2, 0], true));
    root.add(mesh(new THREE.IcosahedronGeometry(.72, 1), base, [.3, 2.83, -.08], true));
  }
  // Dispose the unused material when actor geometry has its own tint.
  if (!root.children.some(c => c.material === base)) base.dispose();
  return root;
}
function uniqueId() {
  return globalThis.crypto?.randomUUID?.() || ('ms-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
}
function nextName(kind) {
  let i = 1, label = TYPES[kind].label, known = new Set([...entities.values()].map(e=>e.name));
  while (known.has(label + ' ' + i)) i++;
  return label + ' ' + i;
}
function addEntity(kind, data = {}) {
  if (!Object.hasOwn(TYPES, kind) || entities.size >= 500) return null;
  const color = safeColor(data.color, TYPES[kind].color), model = makeModel(kind, color);
  const id = typeof data.id === 'string' && data.id.length <= 128 && data.id && !entities.has(data.id) ? data.id : uniqueId();
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 80) : nextName(kind);
  model.name = name;
  model.userData.entityId = id;
  model.position.fromArray(vec(data.position, [0, 0, 0], -500, 500));
  model.rotation.fromArray([...vec(data.rotation, [0, 0, 0], -Math.PI * 360, Math.PI * 360), 'XYZ']);
  model.scale.fromArray(vec(data.scale, [1, 1, 1], .05, 100));
  assets.add(model);
  const entity = { id, kind, name, color, model };
  entities.set(id, entity);
  return entity;
}
function disposeModel(model) {
  const geometries = new Set(), materials = new Set();
  model.traverse(child => {
    if (child.geometry) geometries.add(child.geometry);
    if (Array.isArray(child.material)) child.material.forEach(m => materials.add(m));
    else if (child.material) materials.add(child.material);
  });
  geometries.forEach(g => g.dispose());
  materials.forEach(m => m.dispose());
  assets.remove(model);
}
function clearScene() {
  select(null);
  entities.forEach(e => disposeModel(e.model));
  entities.clear();
  updateOutliner();
}
function setProject(name) {
  projectName = String(name || 'Untitled scene').slice(0, 100);
  $('projectName').textContent = projectName;
}
function updateSummary() {
  const total = entities.size;
  $('objectCount').textContent = total;
  $('emptyScene').hidden = total > 0;
  $('sceneSummary').textContent = total + (total === 1 ? ' scene object' : ' scene objects');
  $('selectionStatus').textContent = selection ? 'Selected: ' + selection.name : 'No selection';
}
function updateOutliner() {
  const outliner = $('outliner');
  outliner.replaceChildren();
  entities.forEach(e => {
    const row = document.createElement('button');
    row.className = 'outliner-row' + (e === selection ? ' active' : '');
    row.setAttribute('aria-label', 'Select ' + e.name);
    row.setAttribute('aria-pressed', String(e === selection));
    const icon = document.createElement('span');
    icon.className = 'row-icon';
    icon.textContent = TYPES[e.kind].icon;
    const name = document.createElement('span');
    name.className = 'row-name';
    name.textContent = e.name;
    row.append(icon, name);
    row.addEventListener('click',()=>select(e));
    outliner.append(row);
  });
  updateSummary();
}
function refreshTransformInputs() {
  if (!selection) return;
  const o = selection.model;
  const values = {
    px:o.position.x, py:o.position.y, pz:o.position.z,
    rx:deg(o.rotation.x), ry:deg(o.rotation.y), rz:deg(o.rotation.z),
    sx:o.scale.x,sy:o.scale.y,sz:o.scale.z
  };
  Object.entries(values).forEach(([key,value]) => {
    if (document.activeElement !== $(key)) $(key).value = format(value);
  });
}
function select(entity) {
  selection = entity && entities.has(entity.id) ? entity : null;
  $('noSelection').hidden = Boolean(selection);
  $('selectedDetails').hidden = !selection;
  if (selection) {
    gizmo?.attach(selection.model);
    $('objectName').value = selection.name;
    $('selectedIcon').textContent = TYPES[selection.kind].icon;
    $('objectType').textContent = TYPES[selection.kind].label;
    $('objectColor').value = selection.color;
    refreshTransformInputs();
  } else {
    gizmo?.detach();
  }
  updateOutliner();
}
function changeSelectionColor(color) {
  if (!selection) return;
  selection.color = safeColor(color, selection.color);
  selection.model.traverse(c => {
    if (c.userData.tint && c.material?.color) c.material.color.set(selection.color);
  });
}
function home() {
  if (!renderer) return;
  camera.position.set(20, 16, 24);
  orbit.target.set(0, .5, 0);
  orbit.update();
}
function frameSelection() {
  if (!orbit) return;
  if (!selection) { home(); return; }
  const bounds = new THREE.Box3().setFromObject(selection.model);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3()), dims = bounds.getSize(new THREE.Vector3());
  const direction = camera.position.clone().sub(orbit.target).normalize();
  const distance = Math.max(3.5, Math.max(dims.x, dims.y, dims.z) * 1.65);
  orbit.target.copy(center);
  camera.position.copy(center).addScaledVector(direction, distance);
  orbit.update();
}
function addFromToolbar(kind) {
  if (!Object.hasOwn(TYPES, kind)) return;
  if (entities.size >= 500) { toast('Scene limit: 500 objects.'); return; }
  const pos = selection
    ? [selection.model.position.x + 2.5, selection.model.position.y, selection.model.position.z]
    : [0,0,0];
  const e = addEntity(kind, {position: pos});
  select(e);
  toast(TYPES[kind].label + ' added');
}
function removeSelection() {
  if (!selection) return;
  const old = selection;
  select(null);
  disposeModel(old.model);
  entities.delete(old.id);
  updateOutliner();
  toast(old.name + ' removed');
}
function duplicateSelection() {
  if (!selection) return;
  if (entities.size >= 500) { toast('Scene limit: 500 objects.'); return; }
  const old = selection, data = serializeEntity(old);
  delete data.id;
  data.name = nextName(old.kind);
  data.position = [data.position[0] + 2.4,data.position[1],data.position[2]];
  select(addEntity(old.kind, data));
  toast('Object duplicated');
}
function serializeEntity(entity) {
  const o = entity.model;
  return {
    id:entity.id, kind:entity.kind, name:entity.name, color:entity.color,
    position:o.position.toArray(), rotation:[o.rotation.x,o.rotation.y,o.rotation.z],
    scale:o.scale.toArray()
  };
}
function download(blob, name) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}
function fileSafeName(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g,'').slice(0,70) || 'motion-stub-scene';
}
function saveScene() {
  const payload = { format:'motion-stub-community', version:1, name:projectName, objects:[...entities.values()].map(serializeEntity) };
  const fileName = fileSafeName(projectName)+'.json';
  download(new Blob([JSON.stringify(payload, null, 2)],{type:'application/json'}), fileName);
  toast('Scene saved locally');
}
async function loadScene(file) {
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { toast('Scene file must be smaller than 2 MB.'); return; }
  try {
    const payload = JSON.parse(await file.text());
    if (!payload || payload.format !== 'motion-stub-community' || payload.version !== 1 || !Array.isArray(payload.objects)) throw new Error('Not a Community scene.');
    if (payload.objects.length > 500) throw new Error('A scene can contain up to 500 objects.');
    if (!payload.objects.every(o => o && typeof o === 'object' && Object.hasOwn(TYPES,o.kind))) throw new Error('Scene contains an unsupported object type.');
    clearScene();
    setProject(payload.name || file.name.replace(/\.json$/i,''));
    payload.objects.forEach(o => addEntity(o.kind,o));
    updateOutliner();
    home();
    toast('Scene opened');
  } catch(error) {
    toast('Could not open scene: ' + error.message);
  }
}
function demo() {
  clearScene();
  setProject('Crossroads blockout');
  addEntity('road',{name:'Main road',position:[0,0,0]});
  addEntity('kerb',{name:'North kerb',position:[0,0,0]});
  addEntity('kerb',{name:'South kerb',position:[0,0,-4.1]});
  addEntity('block',{name:'Office volume',position:[-5,0,-6.8],scale:[2.15,2.75,1.5],color:'#b3c1cb'});
  addEntity('block',{name:'Workshop volume',position:[-.5,0,-7],scale:[1.45,1.3,1.35],color:'#bdaea0'});
  addEntity('block',{name:'Store volume',position:[5.1,0,-6.4],scale:[1.9,1.55,1.3],color:'#96abbd'});
  addEntity('wall',{name:'Yard boundary',position:[5,0,5.2],scale:[2,.55,1],color:'#aaa9a2'});
  addEntity('tree',{name:'Tree 1',position:[-6.1,0,3.4]});
  addEntity('tree',{name:'Tree 2',position:[-.4,0,4.5],scale:[1.1,1.05,1.1]});
  addEntity('tree',{name:'Tree 3',position:[7.8,0,4.3],scale:[.8,.8,.8]});
  addEntity('vehicle',{name:'Blue vehicle',position:[-4.5,0,-1.2],rotation:[0,Math.PI/2,0],color:'#277c9e'});
  addEntity('vehicle',{name:'Red vehicle',position:[5.2,0,.7],rotation:[0,-Math.PI/2,0],color:'#b55a52'});
  addEntity('actor',{name:'Actor 1',position:[1.5,0,2.8],rotation:[0,.4,0],color:'#db9f6c'});
  addEntity('actor',{name:'Actor 2',position:[2.75,0,3],rotation:[0,-.65,0],color:'#608aa3'});
  addEntity('cylinder',{name:'Utility volume',position:[-2.6,0,3.3],scale:[.5,.65,.5],color:'#788c94'});
  select(null);
  home();
}
function setTool(mode) {
  if (!['translate','rotate','scale'].includes(mode)) return;
  gizmo?.setMode(mode);
  document.querySelectorAll('[data-mode]').forEach(button=>{
    const active = button.dataset.mode === mode;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed', String(active));
  });
}
function resize() {
  if (!renderer) return;
  const w = Math.max(1,viewport.clientWidth), h = Math.max(1,viewport.clientHeight);
  camera.aspect = w/h;
  camera.updateProjectionMatrix();
  renderer.setSize(w,h,false);
}
if (renderer) {
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();
  gizmo.addEventListener('dragging-changed',event => {
    orbit.enabled = !event.value;
    if (event.value) wasDragging = true;
  });
  gizmo.addEventListener('objectChange',refreshTransformInputs);
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    pointerStart = {x:e.clientX, y:e.clientY};
    wasDragging = Boolean(gizmo.dragging);
  });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!pointerStart || e.button !== 0) { pointerStart=null;return; }
    const distance = Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y);
    pointerStart = null;
    if (distance>4 || wasDragging || gizmo.dragging) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((e.clientX-rect.left)/rect.width*2-1, -(e.clientY-rect.top)/rect.height*2+1);
    ray.setFromCamera(pointer,camera);
    const hits = ray.intersectObjects(assets.children,true);
    let picked = null;
    for (const hit of hits) {
      let cursor=hit.object;
      while(cursor && !cursor.userData.entityId && cursor!==assets) cursor=cursor.parent;
      if(cursor?.userData.entityId && entities.has(cursor.userData.entityId)) { picked=entities.get(cursor.userData.entityId);break; }
    }
    select(picked);
  });
  // Continuous rendering supports conventional orbit damping and gizmos; it
  // does not alter scene objects or provide a camera animation system.
  const render = () => {
    requestAnimationFrame(render);
    orbit.update();
    renderer.render(scene,camera);
  };
  render();
}

$('assetGrid').addEventListener('click', e=>{
  const button = e.target.closest('[data-kind]');
  if (button) addFromToolbar(button.dataset.kind);
});
document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>setTool(button.dataset.mode)));
$('toggleGrid').addEventListener('click',()=>{
  grid.visible=!grid.visible;
  $('toggleGrid').classList.toggle('active',grid.visible);
  $('toggleGrid').setAttribute('aria-pressed',String(grid.visible));
});
$('frameSelection').addEventListener('click',frameSelection);
$('homeView').addEventListener('click',home);
$('newScene').addEventListener('click',()=>{
  if (entities.size && !confirm('Start a new empty scene? Unsaved changes will be lost.')) return;
  clearScene();setProject('Untitled scene');home();toast('New scene');
});
$('demoScene').addEventListener('click',()=>{
  if (entities.size && !confirm('Replace the current scene with the built-in demo? Unsaved changes will be lost.')) return;
  demo();toast('Demo scene loaded');
});
$('saveScene').addEventListener('click',saveScene);
$('openScene').addEventListener('click',()=>$('sceneFile').click());
$('sceneFile').addEventListener('change', async ()=>{
  const file=$('sceneFile').files?.[0];
  $('sceneFile').value='';
  if (file && (!entities.size || confirm('Open another scene? Unsaved changes will be lost.'))) await loadScene(file);
});
$('objectName').addEventListener('change',()=>{
  if (!selection) return;
  selection.name=$('objectName').value.trim().slice(0,80)||TYPES[selection.kind].label;
  selection.model.name=selection.name;
  $('objectName').value=selection.name;
  updateOutliner();
});
$('objectColor').addEventListener('input',()=>changeSelectionColor($('objectColor').value));
$('transformInputs').addEventListener('change',e=>{
  if (!selection) return;
  const field=e.target.id, axis=field[1], component=field[0], o=selection.model;
  if (!'xyz'.includes(axis)||!['p','r','s'].includes(component)) return;
  const target=component==='p'?o.position:component==='r'?o.rotation:o.scale;
  const fallback=component==='r'?deg(target[axis]):target[axis];
  if (e.target.value.trim()==='') { e.target.value=format(fallback);return; }
  const value=component==='r'?rad(num(e.target.value,-64800,64800,fallback))
    :component==='s'?num(e.target.value,.05,100,fallback)
    :num(e.target.value,-500,500,fallback);
  target[axis]=value;
  e.target.value=format(component==='r'?deg(value):value);
});
$('duplicateObject').addEventListener('click',duplicateSelection);
$('deleteObject').addEventListener('click',removeSelection);
$('snapshot').addEventListener('click',()=>{
  if (!renderer) { toast('WebGL is unavailable.');return; }
  renderer.render(scene,camera);
  renderer.domElement.toBlob(blob=>{ if(blob) { download(blob,fileSafeName(projectName)+'.png');toast('Snapshot saved locally'); } },'image/png');
});
document.addEventListener('keydown',e=>{
  if (e.target?.matches('input, textarea, select, button') || e.metaKey || e.ctrlKey || e.altKey) return;
  switch(e.key.toLowerCase()) {
    case 'g': setTool('translate');break;
    case 'r': setTool('rotate');break;
    case 's': setTool('scale');break;
    case 'f': frameSelection();break;
    case 'escape':select(null);break;
    case 'delete':case 'backspace':if(selection){e.preventDefault();removeSelection();}break;
  }
});
demo();
