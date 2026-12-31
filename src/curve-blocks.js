import { BufferGeometry, CatmullRomCurve3, Curve, Float32BufferAttribute, Vector3 } from 'three';

export const curveProfiles = {pipe: 'Труба', road: 'Дорога', kerb: 'Бордюр', wall: 'Стена', rail: 'Перила'};
const defaultPoints = [[-3,0,-1],[-1,0,-1],[1,0,1],[3,0,1]];
const limit = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
export function curveData(type, data = {}) {
  const points = (Array.isArray(data.points) ? data.points.slice(0, 64) : [])
    .filter(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))
    .filter((p,i,all) => !i || p.some((v,j) => Math.abs(v-all[i-1][j]) > .001));
  const width = limit(data.width, .05, 100, type === 'elbow' ? 1 : 2);
  return type === 'elbow'
    ? {width, radius: limit(data.radius, width / 2 + .01, 100, Math.max(1.5, width / 2 + .01)), angle: limit(data.angle, 0, 180, 90),
      thickness: limit(data.thickness, .05, .95, .25)}
    : {width, profile: Object.hasOwn(curveProfiles, data.profile) ? data.profile : 'road',
      points: (points.length >= 2 ? points : defaultPoints).map(p => p.slice())};
}

class Elbow extends Curve {
  constructor(radius, angle) { super(); this.radius = radius; this.angle = angle * Math.PI / 180; }
  getPoint(t, target = new Vector3()) {
    const a = t * this.angle, r = this.radius;
    return target.set(this.angle ? -r * Math.sin(a / 2) ** 2 * 2 : 0, r * (this.angle ? Math.sin(a) : t), 0);
  }
  getTangent(t, target = new Vector3()) {
    const a = t * this.angle;
    return target.set(-Math.sin(a), Math.cos(a), 0);
  }
}

export function pipeGeometry(thickness, segments = 48) {
  return curveGeometry('elbow', {width: 1, radius: 1, angle: 0, thickness}, segments).translate(0, -.5, 0);
}

export function curveGeometry(type, data, segments = 48) {
  const elbow = type === 'elbow', profile = elbow ? 'pipe' : data.profile;
  const path = elbow ? new Elbow(data.radius, data.angle) :
    new CatmullRomCurve3(data.points.map(p => new Vector3(...p)));
  const steps = elbow ? Math.max(1, Math.ceil(data.angle / 3)) : Math.max(24, (data.points.length - 1) * 16);
  const frames = path.computeFrenetFrames(steps);
  const vertices = [], triangles = [];
  const radius = data.width / 2;
  const circle = r => Array.from({length: segments}, (_, i) => [r * Math.cos(i * Math.PI * 2 / segments), r * Math.sin(i * Math.PI * 2 / segments)]);
  const ring = (section, n, b, center) => {
    for (const [u,v] of section) vertices.push(...center.clone().addScaledVector(n,u).addScaledVector(b,v).toArray());
  };
  const quad = (a,b,c,d,flip = false) => triangles.push(...(flip ? [a,c,b,a,d,c] : [a,b,c,a,c,d]));
  if (profile === 'pipe' || profile === 'rail') {
    const outer = circle(radius), inner = circle(radius * (1 - (data.thickness ?? .25))), stride = 2 * segments;
    for (let i = 0; i <= steps; i++) {
      const center = path.getPointAt(i / steps);
      ring(outer, frames.normals[i], frames.binormals[i], center);
      ring(inner, frames.normals[i], frames.binormals[i], center);
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < segments; j++) {
      const a = i * stride + j, b = i * stride + (j + 1) % segments;
      quad(a,b,b+stride,a+stride); quad(a+segments,b+segments,b+stride+segments,a+stride+segments,true);
    }
    for (const end of [0, steps]) {
      const start = vertices.length / 3;
      vertices.push(...vertices.slice(end * stride * 3, (end + 1) * stride * 3));
      for (let j = 0; j < segments; j++) {
        const a = start + j, b = start + (j + 1) % segments;
        quad(a,a+segments,b+segments,b,end === steps);
      }
    }
  } else {
    const depth = {road: .12, kerb: .23, wall: 2.5}[profile];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, forward = frames.tangents[i];
      const across = new Vector3(-forward.z, 0, forward.x);
      if (across.lengthSq() < 1e-8) across.copy(frames.normals[i]);
      else across.normalize();
      const up = new Vector3().crossVectors(across, forward).normalize();
      ring([[-radius,0],[radius,0],[radius,-depth],[-radius,-depth]], across, up, path.getPointAt(t));
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < 4; j++) {
      const a = 4 * i + j, b = 4 * i + (j + 1) % 4;
      quad(a,b,b+4,a+4);
    }
    quad(0,1,2,3,true);
    quad(steps*4,steps*4+1,steps*4+2,steps*4+3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  if(type==='ribbon'){
    // Store normalised transverse position and distance along the curve.
    // The paint is part of the top surface, with no overlapping polygons.
    const uv=new Float32Array(vertices.length/3*2);
    if(profile==='road'){
      const d=path.getLength(),period=Math.min(6,Math.max(.35,d/2.5));
      const scale=radius/Math.min(.094,radius*.068);
      for(let i=0;i<=steps;i++){
        const t=i*d/(steps*period);
        uv.set([-scale,t,scale,t,scale,-1,-scale,-1],i*8);
      }
    }else uv.fill(-1);
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  }
  g.setIndex(triangles);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

// Runs on legacy editable ribbons too. Changing the profile only needs
// the normal geometry refresh. Other profiles have negative UV.y.
export function ribbonPaint(shader){
  shader.vertexShader='varying vec2 vPaint;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nvPaint = uv;');
  shader.fragmentShader='varying vec2 vPaint;\n'+shader.fragmentShader.replace(
    '#include <color_fragment>', `#include <color_fragment>
    float edge=max(.001,fwidth(vPaint.x));
    float aa=clamp(fwidth(vPaint.y),.002,.24);
    float stripe=1.-smoothstep(1.-edge,1.+edge,abs(vPaint.x));
    float dash=1.-smoothstep(.25-aa,.25+aa,abs(fract(vPaint.y)-.5));
    if(vPaint.y>=0.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93),stripe*dash);`);
}
