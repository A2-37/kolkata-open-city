// Streets, footpaths, buildings and everything bolted to them.
import * as THREE from 'three';
import earcut from 'earcut';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, hash, nearRoad, onRoad, onBridge, BR, inWater, inside } from './geo.js';
import { U } from './env.js';
import { facades, signAtlas, leafTex, frondTex, glowTex } from './textures.js';
export const G = { ground: [], water: null, lamps: [], lit: null };
const flat = (polys, y, k = 1) => {
  const P = [],
    I = [];
  for (const p of polys) {
    const v = [],
      h = [];
    p.forEach((r, i) => {
      if (i) h.push(v.length / 2);
      for (const q of r) v.push(q);
    });
    const b = P.length / 3;
    for (let i = 0; i < v.length; i += 2) P.push(v[i], y, v[i + 1]);
    const t = (earcut.default || earcut)(v, h);
    for (let i = 0; i < t.length; i += 3) {
      const [a, c, d] = [t[i], t[i + 1], t[i + 2]];
      const s =
        (v[c * 2] - v[a * 2]) * (v[d * 2 + 1] - v[a * 2 + 1]) -
        (v[c * 2 + 1] - v[a * 2 + 1]) * (v[d * 2] - v[a * 2]);
      s > 0 ? I.push(b + a, b + d, b + c) : I.push(b + a, b + c, b + d);
    }
  }
  return geo(P, I);
};
const geo = (P, I, o = {}) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (o.n) g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  else {
    const n = new Float32Array(P.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  }
  for (const k in o) if (k != 'n') g.setAttribute(k, new THREE.Float32BufferAttribute(o[k][0], o[k][1]));
  if (I) g.setIndex(I);
  return g;
};
export const patch = (m, f, key) => {
  m.onBeforeCompile = s => {
    f(s);
    m.userData.s = s;
  };
  m.customProgramCacheKey = () => key;
  return m;
};
// ---- ground
const GF = {
  dirt: `
    vec3 c=mix(vec3(.30,.27,.22),vec3(.42,.38,.31),n1.r);
    c=mix(c,vec3(.24,.22,.19),smoothstep(.5,.75,n2.g)*.7);
    c*=.8+.4*n3.b;
    rg=.95;
  `,
  grass: `
    vec3 c=mix(vec3(.13,.19,.05),vec3(.30,.35,.12),n1.r*.6+n2.g*.5);
    c=mix(c,vec3(.42,.36,.22),smoothstep(.60,.78,n1.g*.55+n2.r*.5));
    c*=.65+.7*n3.b;
    rg=.97;
    pud*=.5;
  `,
  pitch: `
    vec3 c=mix(vec3(.13,.20,.06),vec3(.18,.27,.085),step(.5,fract(w.x/9.)));
    c*=.75+.5*n3.b;
    rg=.95;
    pud*=.3;
  `,
  walk: `
    vec2 t=w/.42;
    vec2 id=floor(t);
    float e=smoothstep(.0,.07,min(min(fract(t.x),fract(t.y)),min(1.-fract(t.x),1.-fract(t.y))));
    float blk=step(.5,n1.a);
    vec3 c=mix(vec3(.46,.44,.41),mod(id.x+id.y,2.)<.5?vec3(.50,.24,.17):vec3(.56,.47,.30),blk*.75);
    c*=.72+.5*fract(sin(dot(id,vec2(12.9,78.2)))*437.5)*.4+.1;
    c*=mix(.5,1.,e);
    c*=.68+.6*n2.g;
    rg=.85;
  `,
  road: `
    vec3 c=vec3(.125,.122,.12)*(.75+.5*n1.r);
    float pt=smoothstep(.61,.63,n1.g*.5+n2.r*.52);
    c=mix(c,vec3(.075,.075,.08),pt);
    c*=.72+.56*n3.b;
    c=mix(c,vec3(.26,.22,.17),smoothstep(.55,.8,n2.a)*.22);
    float ck=smoothstep(.018,.0,abs(n2.g-.5))*step(.55,n1.r);
    c*=1.-ck*.45;
    rg=.86-pt*.12;
    {
      float h=vLat.y;
      if(h>1.) {
        float n=max(1.,floor(h*2./3.3+.5)),q=(vLat.x/h*.5+.5)*n;
        float u=abs(fract(q)-.5)*h*2./n;
        float tr=smoothstep(.55,.0,abs(u-.78));
        c*=1.-tr*.20*(.5+n2.b);
        rg-=tr*.13;
        c*=1.-smoothstep(.5,.0,u)*.10*n2.g;
        float ed=smoothstep(.75,.0,h-abs(vLat.x));
        c=mix(c,vec3(.20,.175,.14),ed*(.35+.5*n2.r));
      }
    }
  `,
  deck: `vec3 c=vec3(.15,.148,.145)*(.8+.4*n1.r)*(.75+.5*n3.b);rg=.8;`,
  paint: `vec3 c=vec3(.78,.76,.70)*(.7+.5*n2.g);if(n3.b*.6+n2.g*.55<.47)discard;rg=.7;`,
  yellow: `vec3 c=vec3(.80,.56,.10)*(.7+.5*n2.g);if(n3.b*.6+n2.g*.55<.46)discard;rg=.7;`,
  iron: `
    vec3 c=vec3(.10,.095,.09)*(.6+.8*step(.5,fract((w.x+w.y)*7.))*step(.3,fract((w.x-w.y)*7.)));
    rg=.5;
  `,
  rail: `vec3 c=vec3(.42,.40,.38)*(.7+.5*n3.b);rg=.35;`,
};
export const REFL = `uniform sampler2D refl;uniform mat4 reflM;uniform float reflOn;`;
function groundMat(kind) {
  const rd = kind == 'road',
    m = G.lite
      ? new THREE.MeshLambertMaterial()
      : new THREE.MeshStandardMaterial({ roughness: 1, metalness: kind == 'rail' ? 0.7 : 0 });
  m.side = THREE.DoubleSide;
  return patch(
    m,
    s => {
      for (const k of ['noise', 'wet', 'rain', 'refl', 'reflM', 'reflOn', 'time']) s.uniforms[k] = U[k];
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 wp;' + (rd ? 'attribute vec2 lat;varying vec2 vLat;' : ''),
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;' + (rd ? 'vLat=lat;' : ''),
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `
            #include <common>
            ${rd ? 'varying vec2 vLat;' : ''}varying vec3 wp;
            uniform sampler2D noise;
            uniform float wet,rain,time;
            ${REFL}float pud,rg;
            vec3 gn;
          `,
        )
        .replace(
          '#include <map_fragment>',
          `
            vec2 w=wp.xz;
            vec4 n1=texture2D(noise,w/170.),n2=texture2D(noise,w/23.),n3=texture2D(noise,w/3.1);
            pud=smoothstep(.50,.60,n1.g*.45+n2.r*.62)*wet;
            rg=.9;
            {
              ${GF[kind]}c=pow(c,vec3(1.1));
              c*=mix(1.,.55,wet);
              c=mix(c,c*vec3(.55,.5,.45),pud*.6);
              diffuseColor.rgb=c;
            }
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(rg,rg*.42,wet);roughnessFactor=mix(roughnessFactor,.05,pud);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
            {
              vec2 e=vec2(.012,0.);
              float a=texture2D(noise,w/3.1).b;
              float dx=texture2D(noise,w/3.1+e.xy).b-a,dz=texture2D(noise,w/3.1+e.yx).b-a;
              gn=normalize(vec3(-dx*.9*(1.-pud),1.,-dz*.9*(1.-pud)));
              if(rain>.02) {
                for(int i=0;i<2;i++) {
                  vec2 q=w*(1.6+float(i));
                  vec2 id=floor(q);
                  float h=fract(sin(dot(id,vec2(41.3,289.1)))*4375.5);
                  float t=fract(time*1.5+h);
                  vec2 d=fract(q)-.5;
                  float l=length(d);
                  float r=sin((l-t*.5)*46.)*smoothstep(.07,.0,abs(l-t*.5))*(1.-t);
                  gn.xz+=d/max(l,.01)*r*.35*rain*(.35+.65*pud);
                }
                gn=normalize(gn);
              }
              normal=normalize((viewMatrix*vec4(gn,0.)).xyz);
            }
          `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
            if(reflOn>.5&&wet>.02) {
              vec4 q=reflM*vec4(wp,1.);
              vec2 uv=q.xy/q.w+gn.xz*.11;
              vec3 V=normalize(cameraPosition-wp);
              float fr=.03+.97*pow(1.-max(V.y,0.),5.);
              float k=mix(.30,1.,pud)*wet;
              vec3 r=textureLod(refl,uv,mix(4.2,.6,pud)).rgb;
              outgoingLight=mix(outgoingLight,r,clamp(fr*k*1.05+pud*.10+wet*.05,0.,.88));
            }
            #include <opaque_fragment>
          `,
        );
    },
    'g-' + kind + (G.lite ? 'l' : ''),
  );
}
const strip = (P, I, pts, off, w, ext = 0) => {
  // ribbon along a polyline
  const n = pts.length;
  if (n < 2) return;
  const b = P.length / 3;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)],
      c = pts[Math.min(n - 1, i + 1)];
    let dx = c[0] - a[0],
      dz = c[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    let mt = 1;
    if (i && i < n - 1) {
      const p = pts[i - 1],
        q = pts[i],
        ex = q[0] - p[0],
        ez = q[1] - p[1],
        el = Math.hypot(ex, ez) || 1;
      mt = 1 / Math.max(0.55, (ex * dx + ez * dz) / el);
    }
    const e = i == 0 ? -ext : i == n - 1 ? ext : 0,
      x = pts[i][0] + dx * e,
      z = pts[i][1] + dz * e;
    for (const s of [-1, 1]) {
      const o = (off + (s * w) / 2) * mt;
      P.push(x - dz * o, 0, z + dx * o);
    }
    if (i) I.push(b + i * 2 - 2, b + i * 2 - 1, b + i * 2, b + i * 2 - 1, b + i * 2 + 1, b + i * 2);
  }
};
const disc = (P, I, x, z, r, n = 10) => {
  const b = P.length / 3;
  P.push(x, 0, z);
  for (let i = 0; i < n; i++) P.push(x + Math.cos((i / n) * 6.283) * r, 0, z + Math.sin((i / n) * 6.283) * r);
  for (let i = 0; i < n; i++) I.push(b, b + 1 + ((i + 1) % n), b + 1 + i);
};
const pts = r => r.nd.map(n => [M.nodes[n * 2], M.nodes[n * 2 + 1]]);
/** rounded kerb corners wherever two streets meet at an angle */
export const FIL = [];
const FG = new Map();
const fkey = (x, z) => Math.floor(x / 16) + ',' + Math.floor(z / 16);
const nearFil = (x, z) => {
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const f of FG.get(fkey(x + i * 16, z + j * 16)) || [])
        if (Math.hypot(f.x - x, f.z - z) < f.T + 0.4) return true;
  return false;
};
function fillets(jn) {
  const at = new Map();
  for (const r of M.roads) {
    if (r.b || r.c > 4 || r.w < 4) continue;
    for (let i = 0; i < r.nd.length; i++)
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= r.nd.length) continue;
        const a = r.nd[i],
          b = r.nd[j],
          ax = M.nodes[a * 2],
          az = M.nodes[a * 2 + 1],
          dx = M.nodes[b * 2] - ax,
          dz = M.nodes[b * 2 + 1] - az,
          l = Math.hypot(dx, dz);
        if (l < 1) continue;
        (at.get(a) || at.set(a, []).get(a)).push({
          x: ax,
          z: az,
          dx: dx / l,
          dz: dz / l,
          l,
          w: r.w / 2,
          r,
          a: Math.atan2(dz, dx),
        });
      }
  }
  for (const A of at.values()) {
    if (A.length < 3) continue;
    A.sort((p, q) => p.a - q.a);
    for (let i = 0; i < A.length; i++) {
      const p = A[i],
        q = A[(i + 1) % A.length];
      let th = q.a - p.a;
      if (th <= 0) th += Math.PI * 2;
      if (th < 0.5 || th > 2.6) continue;
      const s = Math.sin(th),
        x = p.x + (p.dx * q.w + q.dx * p.w) / s,
        z = p.z + (p.dz * q.w + q.dz * p.w) / s,
        ww = Math.max(1.6, Math.min(walkW(p.r) || 2, walkW(q.r) || 2)),
        r = ww * 2,
        tn = Math.tan(th / 2);
      let T = r / tn;
      const sp = (q.w + p.w * Math.cos(th)) / s,
        sq = (p.w + q.w * Math.cos(th)) / s;
      T = Math.min(T, 8, p.l * 0.8 - sp, q.l * 0.8 - sq);
      if (T < 0.6) continue;
      const R = T * tn,
        h = R / Math.sin(th / 2),
        m = [p.dx + q.dx, p.dz + q.dz],
        ml = Math.hypot(...m),
        cx = x + (m[0] / ml) * h,
        cz = z + (m[1] / ml) * h;
      const a0 = Math.atan2(z + p.dz * T - cz, x + p.dx * T - cx);
      let da = Math.atan2(z + q.dz * T - cz, x + q.dx * T - cx) - a0;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const n = 6,
        arc = [];
      for (let k = 0; k <= n; k++) {
        const u = a0 + (da * k) / n;
        arc.push([cx + Math.cos(u) * R, cz + Math.sin(u) * R]);
      }
      const f = { x, z, T, R, cx, cz, a0, da, arc, k: p.r.c <= 2 || q.r.c <= 2 };
      FIL.push(f);
      const k = fkey(x, z);
      (FG.get(k) || FG.set(k, []).get(k)).push(f);
    }
  }
}
const arrow = (P, I, x, z, dx, dz, turn) => {
  const q = (f, s) => {
      P.push(x + dx * f - dz * s, 0, z + dz * f + dx * s);
    },
    t = (...v) => {
      const b = P.length / 3;
      for (const [f, s] of v) q(f, s);
      for (let i = 2; i < v.length; i++) I.push(b, b + i - 1, b + i);
    };
  t([0, -0.09], [0, 0.09], [2.2, 0.09], [2.2, -0.09]);
  if (!turn) t([2.1, -0.32], [2.1, 0.32], [3.3, 0]);
  else {
    t([1.9, 0], [2.2, 0], [2.2, turn * 0.75], [1.9, turn * 0.75]);
    t([1.6, turn * 0.7], [2.5, turn * 0.7], [2.05, turn * 1.4]);
  }
};
export const walkW = r => (r.c >= 4 ? 0 : r.c <= 1 ? 3.2 : 2);
/** cut a big flat mesh into tiles so only what is in view is drawn */
const tiles = (g, S = 1500) => {
  const p = g.attributes.position.array,
    I = g.index.array,
    by = new Map();
  for (let i = I.length - 3; i >= 0; i -= 3) {
    const k =
      Math.floor((p[I[i] * 3] + p[I[i + 1] * 3] + p[I[i + 2] * 3]) / 3 / S) +
      ',' +
      Math.floor((p[I[i] * 3 + 2] + p[I[i + 1] * 3 + 2] + p[I[i + 2] * 3 + 2]) / 3 / S);
    let a = by.get(k);
    if (!a) by.set(k, (a = []));
    a.push(I[i], I[i + 1], I[i + 2]);
  }
  return [...by.values()].map(a => {
    const m = new Map(),
      ix = new Uint32Array(a.length);
    a.forEach((v, i) => {
      let n = m.get(v);
      if (n === undefined) m.set(v, (n = m.size));
      ix[i] = n;
    });
    const o = new THREE.BufferGeometry();
    for (const k in g.attributes) {
      const s = g.attributes[k],
        q = new Float32Array(m.size * s.itemSize);
      for (const [v, n] of m)
        for (let j = 0; j < s.itemSize; j++) q[n * s.itemSize + j] = s.array[v * s.itemSize + j];
      o.setAttribute(k, new THREE.BufferAttribute(q, s.itemSize));
    }
    o.setIndex(new THREE.BufferAttribute(ix, 1));
    o.computeBoundingSphere();
    return o;
  });
};
// The layers all lie at street level. They go down after everything else, top layer first,
// and the stencil lets each pixel be claimed once: no overdraw, no flicker, nothing shaded behind a building.
function ground(scene) {
  let ord = -50;
  const add = (g, kind) => {
    const mt = groundMat(kind),
      o = ord++ + 50;
    mt.stencilWrite = true;
    mt.stencilRef = 0;
    mt.stencilFunc = THREE.EqualStencilFunc;
    mt.stencilZPass = THREE.IncrementStencilOp;
    for (const q of tiles(g)) {
      const m = new THREE.Mesh(q, mt);
      m.receiveShadow = true;
      m.renderOrder = 60 - o;
      m.matrixAutoUpdate = false;
      scene.add(m);
      G.ground.push(m);
    }
  };
  // water first, then the banks, then land painted over the top: no z-fighting anywhere
  const wm = patch(
    new THREE.MeshStandardMaterial({ color: 0x5b5a40, roughness: 0.12, side: THREE.DoubleSide }),
    s => {
      for (const k of ['noise', 'time', 'refl', 'reflM', 'reflOn', 'rain', 'night']) s.uniforms[k] = U[k];
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wp;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `
            #include <common>
            varying vec3 wp;
            uniform sampler2D noise;
            uniform float time,rain,night;
            ${REFL}vec3 gn;
          `,
        )
        .replace(
          '#include <map_fragment>',
          `
            {
              float a=texture2D(noise,wp.xz/420.+time*.0004).r;
              diffuseColor.rgb=mix(vec3(.13,.125,.07),vec3(.20,.185,.11),a);
            }
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
            {
              vec2 p=wp.xz;
              vec2 a=texture2D(noise,p/31.+vec2(time*.012,time*.006)).rg,b=texture2D(noise,p/9.+vec2(-time*.02,time*.017)).gb,c=texture2D(noise,p/95.-time*.004).rg;
              float D=1./(1.+distance(cameraPosition,wp)*.004);
              gn=normalize(vec3((a.x-.5)*.34+(b.x-.5)*.26+(c.x-.5)*.2,1.,(a.y-.5)*.34+(b.y-.5)*.26+(c.y-.5)*.2)*vec3(D+.25,1.,D+.25));
              normal=normalize((viewMatrix*vec4(gn,0.)).xyz);
            }
          `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
            {
              vec3 V=normalize(cameraPosition-wp);
              float fr=.03+.97*pow(1.-max(dot(V,gn),0.),5.);
              if(reflOn>.5) {
                vec4 q=reflM*vec4(wp,1.);
                vec3 r=textureLod(refl,q.xy/q.w+gn.xz*.16,1.2).rgb;
                outgoingLight=mix(outgoingLight,r,clamp(fr*1.1+.06,0.,.9));
              }
            }
            #include <opaque_fragment>
          `,
        );
    },
    'water',
  );
  const w = new THREE.Mesh(flat(M.water, 0), wm);
  w.position.y = -3.6;
  w.renderOrder = 61;
  ord++;
  w.frustumCulled = false;
  w.receiveShadow = true;
  scene.add(w);
  G.water = w;
  {
    const P = [],
      N = [],
      I = [];
    for (const q of M.water)
      for (const r of q)
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const dx = r[i] - r[j],
            dz = r[i + 1] - r[j + 1],
            l = Math.hypot(dx, dz) || 1,
            b = P.length / 3;
          for (const [x, z] of [
            [r[j], r[j + 1]],
            [r[i], r[i + 1]],
          ])
            for (const y of [0, -6]) {
              P.push(x, y, z);
              N.push(-dz / l, 0, dx / l);
            }
          I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
        }
    const m = new THREE.Mesh(
      geo(P, I, { n: N }),
      new THREE.MeshStandardMaterial({ color: 0x7d7263, roughness: 0.95, side: THREE.DoubleSide }),
    );
    m.renderOrder = 60;
    ord++;
    m.frustumCulled = false;
    scene.add(m);
  }
  add(flat(M.land, 0), 'dirt');
  {
    const e = 2600,
      [a, b, c, d] = M.b,
      P = [],
      I = [];
    const q = (x0, z0, x1, z1) => {
      const k = P.length / 3;
      P.push(x0, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1);
      I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    };
    q(a - e, b - e, c + e, b - 39);
    q(a - e, d + 39, c + e, d + e);
    q(a - e, b - 39, a - 39, d + 39);
    q(c + 39, b - 39, c + e, d + 39);
    add(geo(P, I), 'dirt');
  }
  add(flat(M.green, 0), 'grass');
  add(flat(M.pitch, 0), 'pitch');
  const wP = [],
    wI = [],
    rP = [],
    rI = [],
    pP = [],
    pI = [],
    yP = [],
    yI = [],
    tP = [],
    tI = [];
  const jn = new Map();
  const lat = [],
    tag = (v, h) => {
      while (lat.length < (rP.length / 3) * 2) lat.push(v, h);
    };
  for (const r of M.roads) {
    if (r.b) continue;
    const p = pts(r),
      ww = walkW(r);
    if (ww) strip(wP, wI, p, 0, r.w + ww * 2, 0);
    for (const e of [r.nd[0], r.nd.at(-1)]) jn.set(e, Math.max(jn.get(e) || 0, r.w));
    if (r.w > 6)
      for (let i = 1; i < r.nd.length - 1; i++)
        disc(rP, rI, M.nodes[r.nd[i] * 2], M.nodes[r.nd[i] * 2 + 1], r.w / 2, 12);
  }
  for (const [n, wd] of jn) disc(rP, rI, M.nodes[n * 2], M.nodes[n * 2 + 1], wd / 2);
  fillets(jn);
  for (const f of FIL) {
    const b = rP.length / 3;
    rP.push(f.x, 0, f.z);
    for (const q of f.arc) rP.push(q[0], 0, q[1]);
    for (let i = 1; i < f.arc.length; i++) rI.push(b, b + i, b + i + 1);
  }
  tag(99, 0);
  for (const r of M.roads) {
    if (r.b) continue;
    const h = r.w / 2,
      k = rP.length / 3;
    strip(rP, rI, pts(r), 0, r.w, 0);
    for (let i = k; i < rP.length / 3; i++) lat.push((i - k) & 1 ? h : -h, h);
  }
  // paint: centre lines, lanes, edges, stop lines, arrows, crossings
  const mk = (a, x, z, dx, dz, o, l, w) =>
      strip(
        a[0],
        a[1],
        [
          [x - dz * o, z + dx * o],
          [x + dx * l - dz * o, z + dz * l + dx * o],
        ],
        0,
        w,
      ),
    WH = [pP, pI],
    YE = [yP, yI],
    zeb = [];
  for (const r of M.roads) {
    if (r.c > 2 || r.w < 7 || r.b) continue;
    const p = pts(r),
      two = !r.o,
      big = r.w >= 10.5,
      n = two ? Math.max(1, Math.floor(r.w / 6.4)) : Math.max(1, Math.round(r.w / 3.4));
    let L = 0;
    for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    const ends = [r.nd[0], r.nd.at(-1)].map(e => (M.deg[e] >= 3 && L > 26 ? (jn.get(e) || 8) / 2 + 3 : 0));
    let S = 0,
      acc = 0;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az),
        dx = (bx - ax) / l,
        dz = (bz - az) / l;
      for (let s = 0; s < l; s += 3) {
        const D = S + s,
          x = ax + dx * s,
          z = az + dz * s,
          g = Math.min(3.04, l - s + 0.04);
        acc++;
        if (D < ends[0] + 4.5 || L - D < ends[1] + 7.5 || onRoad(x + dx * 1.5, z + dz * 1.5, r, 1.2))
          continue;
        if (two) {
          if (big) for (const o of [-0.14, 0.14]) mk(YE, x, z, dx, dz, o, g, 0.11);
          else if (acc % 3 == 0) mk(YE, x, z, dx, dz, 0, g, 0.15);
        }
        if (acc % 3 == 0)
          for (let k = 1; k < n; k++) {
            const u = ((k / n) * r.w) / (two ? 2 : 1);
            if (two) {
              mk(WH, x, z, dx, dz, u, g, 0.12);
              mk(WH, x, z, dx, dz, -u, g, 0.12);
            } else mk(WH, x, z, dx, dz, u - r.w / 2, g, 0.12);
          }
        if (r.c <= 1) for (const o of [-1, 1]) mk(WH, x, z, dx, dz, o * (r.w / 2 - 0.4), g, 0.12);
      }
      S += l;
    }
    for (const e of [0, 1]) {
      if (!ends[e]) continue;
      const o = e ? p.at(-1) : p[0],
        q = e ? p.at(-2) : p[1],
        l = Math.hypot(q[0] - o[0], q[1] - o[1]),
        D = ends[e];
      if (l < D + 4) continue;
      const dx = (q[0] - o[0]) / l,
        dz = (q[1] - o[1]) / l,
        X0 = o[0] + dx * (D + 1.5),
        Z0 = o[1] + dz * (D + 1.5),
        near = r.w / 2 + 4;
      if (
        zeb.some(
          c => Math.abs(c[3] * dx + c[4] * dz) > 0.7 && Math.hypot(c[0] - X0, c[1] - Z0) < near + c[2],
        ) ||
        onRoad(X0, Z0, r, 1)
      )
        continue;
      zeb.push([X0, Z0, r.w / 2, dx, dz]);
      for (let k = -r.w / 2 + 0.6; k < r.w / 2 - 0.3; k += 1.05)
        mk(WH, o[0] + dx * D, o[1] + dz * D, dx, dz, k, 3, 0.52);
      // traffic coming up to this end keeps left: that is the right side seen from the junction
      if (two || (e ? r.o > 0 : r.o < 0)) {
        const x = o[0] + dx * (D + 4.1),
          z = o[1] + dz * (D + 4.1),
          a = two ? 0.15 : -r.w / 2 + 0.3,
          b = r.w / 2 - 0.3;
        strip(
          pP,
          pI,
          [
            [x - dz * a, z + dx * a],
            [x - dz * b, z + dx * b],
          ],
          0,
          0.4,
        );
        if (r.w >= 8 && l > D + 14)
          for (let k = 0; k < n; k++) {
            const u = two ? (((k + 0.5) / n) * r.w) / 2 : ((k + 0.5) / n) * r.w - r.w / 2,
              X = o[0] + dx * (D + 8) - dz * u,
              Z = o[1] + dz * (D + 8) + dx * u;
            arrow(
              pP,
              pI,
              X,
              Z,
              -dx,
              -dz,
              n > 1 ? ((k == 0 && !two) || (k == n - 1 && !two) ? (k ? -1 : 1) : 0) : 0,
            );
          }
      }
    }
  }
  {
    const P = [],
      I = [];
    for (const r of M.roads) {
      if (r.c > 3 || r.b || r.w < 5) continue;
      const p = pts(r);
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1],
          [bx, bz] = p[i],
          l = Math.hypot(bx - ax, bz - az);
        if (l < 16 || hash(ax, bz) > 0.5) continue;
        const t = 0.25 + hash(bx, az) * 0.5,
          o = (hash(ax, az) - 0.5) * r.w * 0.5,
          dx = (bx - ax) / l,
          dz = (bz - az) / l;
        disc(P, I, ax + dx * l * t - dz * o, az + dz * l * t + dx * o, 0.38, 12);
      }
    }
    jn.man = [P, I];
  }
  for (const t of M.tram) {
    const p = [];
    for (let i = 0; i < t.length; i += 2) p.push([t[i], t[i + 1]]);
    for (const o of [-0.72, 0.72]) strip(tP, tI, p, o, 0.1);
  }
  const rb = [];
  {
    const bP = [];
    for (const t of M.rail) {
      const p = [];
      for (let i = 0; i < t.length; i += 2) p.push([t[i], t[i + 1]]);
      strip(bP, rb, p, 0, 3);
      for (const o of [-0.8, 0.8]) strip(tP, tI, p, o, 0.12);
    }
    add(geo(bP, rb), 'dirt');
  }
  add(geo(wP, wI), 'walk');
  add(geo(rP, rI, { lat: [lat, 2] }), 'road');
  add(geo(...jn.man), 'iron');
  {
    const P = [],
      I = [],
      d = BR.d;
    strip(
      P,
      I,
      [
        [BR.a[0] - d[0] * 14, BR.a[1] - d[1] * 14],
        [BR.b[0] + d[0] * 14, BR.b[1] + d[1] * 14],
      ],
      0,
      BR.w,
    );
    add(geo(P, I), 'walk');
    const P2 = [],
      I2 = [];
    strip(
      P2,
      I2,
      [
        [BR.a[0] - d[0] * 16, BR.a[1] - d[1] * 16],
        [BR.b[0] + d[0] * 16, BR.b[1] + d[1] * 16],
      ],
      0,
      17,
    );
    add(geo(P2, I2), 'deck');
    for (let s = 0; s < BR.len; s += 8)
      for (const o of [-4.2, 0, 4.2]) {
        const x = BR.a[0] + d[0] * s,
          z = BR.a[1] + d[1] * s;
        strip(
          o ? pP : yP,
          o ? pI : yI,
          [
            [x, z],
            [x + d[0] * (o ? 3 : 7.9), z + d[1] * (o ? 3 : 7.9)],
          ],
          o,
          0.17,
        );
      }
  }
  add(geo(pP, pI), 'paint');
  add(geo(yP, yI), 'yellow');
  add(geo(tP, tI), 'rail');
}
// ---- kerbs in the city's blue and white
function kerbs(scene) {
  const A = [];
  for (const r of M.roads) {
    if (r.c > 2 || r.b) continue;
    const p = pts(r);
    let k = 0;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az),
        dx = (bx - ax) / l,
        dz = (bz - az) / l;
      for (let s = 0.75; s < l; s += 1.5) {
        k++;
        for (const o of [-1, 1]) {
          const x = ax + dx * s - dz * o * (r.w / 2 + 0.1),
            z = az + dz * s + dx * o * (r.w / 2 + 0.1);
          if (!onRoad(x, z, r, 0.3) && !nearFil(x, z)) A.push([x, z, Math.atan2(-dz, dx), k & 1]);
        }
      }
    }
  }
  for (const f of FIL) {
    if (!f.k) continue;
    const n = Math.max(1, Math.round((Math.abs(f.da) * f.R) / 1.45));
    for (let i = 0; i < n; i++) {
      const u = f.a0 + (f.da * (i + 0.5)) / n;
      A.push([
        f.cx + Math.cos(u) * (f.R - 0.1),
        f.cz + Math.sin(u) * (f.R - 0.1),
        Math.atan2(-Math.cos(u), -Math.sin(u)),
        i & 1,
      ]);
    }
  }
  return cells(
    scene,
    A,
    new THREE.BoxGeometry(1.5, 0.22, 0.2).translate(0, 0.05, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    420,
    (a, o, c) => {
      o.position.set(a[0], 0, a[1]);
      o.rotation.set(0, a[2], 0);
      o.scale.set(1, 1, 1);
      c.set(a[3] ? '#c9cbc4' : '#4f7fae');
    },
    { cast: 0 },
  );
}
/** speed breakers on the smaller streets: striped, and felt */
function breakers(scene) {
  const A = [];
  M.brk = new Map();
  for (const r of M.roads) {
    if (r.c < 2 || r.c > 3 || r.b || r.w < 5 || r.w > 10) continue;
    const p = pts(r);
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az);
      if (l < 46 || hash(ax, az) > 0.55) continue;
      const x = (ax + bx) / 2,
        z = (az + bz) / 2;
      if (onRoad(x, z, r, 6)) continue;
      const dx = (bx - ax) / l,
        dz = (bz - az) / l,
        b = { x, z, dx, dz, w: r.w / 2 },
        ks = new Set(
          [-4, 4].flatMap(i => [-4, 4].map(j => Math.floor((x + i) / 40) + ',' + Math.floor((z + j) / 40))),
        );
      for (const k of ks) (M.brk.get(k) || M.brk.set(k, []).get(k)).push(b);
      const n = Math.round(r.w / 0.6);
      for (let j = 0; j < n; j++) {
        const o = ((j + 0.5) / n) * r.w - r.w / 2;
        A.push([x - dz * o, z + dx * o, Math.atan2(-dz, dx), j & 1, r.w / n]);
      }
    }
  }
  const g = new THREE.CylinderGeometry(1.35, 1.35, 1, 10, 1, true, Math.PI - 0.42, 0.84).rotateX(Math.PI / 2);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  if (bb.max.y - bb.min.y > 0.3) console.warn('breaker geometry');
  cells(
    scene,
    A,
    g,
    new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }),
    260,
    (a, o, c) => {
      o.position.set(a[0], 0, a[1]);
      o.rotation.set(0, a[2], 0);
      o.scale.set(1, 1, a[4]);
      c.set(a[3] ? '#d9a421' : '#26262a');
    },
    { cast: 0 },
  );
}
/** static instances, split in cells, hidden with distance */
export const CELLS = [];
export function cells(scene, list, g, mat, far, set, o = {}) {
  const S = o.size || 160,
    by = new Map();
  for (const a of list) {
    const k = Math.floor(a[0] / S) + ',' + Math.floor(a[1] / S);
    (by.get(k) || by.set(k, []).get(k)).push(a);
  }
  const O = new THREE.Object3D(),
    C = new THREE.Color();
  for (const [k, l] of by) {
    const m = new THREE.InstancedMesh(g, mat, l.length);
    l.forEach((a, i) => {
      set(a, O, C.set(1, 1, 1));
      O.updateMatrix();
      m.setMatrixAt(i, O.matrix);
      if (!o.plain) m.setColorAt(i, C);
    });
    m.castShadow = o.cast !== 0;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    const [a, b] = k.split(',').map(Number);
    CELLS.push({ m, x: (a + 0.5) * S, z: (b + 0.5) * S, far: far + S * 0.7, near: o.near || 0 });
    m.visible = false;
    if (o.order) m.renderOrder = o.order;
    scene.add(m);
  }
}
// ---- buildings
const PAL = [
  ['#e8c98a', '#d9a55c', '#c96f4a', '#e6dcc4', '#9db5a0', '#c9857a', '#ddb8a0', '#b9c4c0', '#e0b04e'],
  ['#efe6d2', '#e4cf9d', '#d7a183', '#b7c7bb', '#f0ddb0', '#cf7f62'],
  ['#cfd6cf', '#e6d9b8', '#b8cad6', '#e5b9a0', '#d8d4c8', '#a9c3b2', '#f0d27a', '#d9a0a6'],
  ['#d9d4c7', '#c5cdd0', '#e2c9a4', '#b8b2a4', '#cbb9a6'],
  ['#b8c4c8', '#9fb0b6', '#c8c6bd'],
  ['#c4b5a0', '#b5aa98'],
  ['#ffffff'],
  ['#9aa6a4', '#7f9ab0', '#b0785a', '#8fa48a'],
];
export let facMat;
function facadeMat() {
  const [A, B] = facades();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, vertexColors: true });
  m.envMapIntensity = 1;
  return patch(
    m,
    s => {
      Object.assign(s.uniforms, {
        tA: { value: A },
        tB: { value: B },
        noise: U.noise,
        night: U.night,
        wet: U.wet,
      });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `
            #include <common>
            attribute vec4 bd;
            attribute vec2 fuv;
            varying vec4 vb;
            varying vec2 vf;
            varying vec3 wp,vT;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `
            #include <begin_vertex>
            vb=bd;
            vf=fuv;
            wp=position;
            {
              vec3 T=abs(normal.y)>.5?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),normal));
              vT=normalize(normalMatrix*T);
            }
          `,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `
            #include <common>
            varying vec4 vb;
            varying vec2 vf;
            varying vec3 wp,vT;
            uniform mediump sampler2DArray tA,tB;
            uniform sampler2D noise;
            uniform float night,wet;
            vec4 fA,fB;
            vec3 emi;
            float hs(vec3 p) {
              return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);
            }
          `,
        )
        .replace(
          '#include <map_fragment>',
          `
            vec2 dx=dFdx(vf),dy=dFdy(vf);
            vec4 q=floor(vb*10.+.5)/10.;
            float fl=floor(vf.y+.001);
            float bay=floor(vf.x);
            float L=fl<.5?q.y:q.x;
            if(fl<.5&&L>7.5&&L<10.5)L=8.+floor(hs(vec3(bay,3.,q.w))*2.99);
            fA=textureGrad(tA,vec3(vf,L+.5),dx,dy);
            fB=textureGrad(tB,vec3(vf,L+.5),dx,dy);
            vec4 g1=texture2D(noise,vec2(wp.x+wp.z,wp.y)/38.),g2=texture2D(noise,vec2((wp.x-wp.z)*.7,wp.y*.25)/9.);
            float top=smoothstep(3.,0.,vb.z*3.3-wp.y)*step(L,14.5);
            float grime=smoothstep(.45,.8,g1.r*.6+g2.g*.5)*.5+top*g2.g*.75+smoothstep(2.2,0.,wp.y)*g2.r*.6;
            vec3 wall=fA.rgb*mix(vec3(1.),vColor.rgb,fB.a);
            wall=mix(wall,wall*vec3(.34,.33,.30),clamp(grime,0.,.85)*(vb.x>3.5&&vb.x<4.5?.15:1.));
            wall*=.86+.28*g1.b;
            wall*=mix(1.,.72,wet);
            diffuseColor.rgb=wall;
            float id=hs(vec3(bay,fl,q.w));
            bool tw=vb.x>3.5&&vb.x<4.5&&fl>.5;
            if(tw)id=hs(vec3(floor(vf.x*3.),floor(vf.y*2.),q.w));
            float on=step(fl<.5?.25:tw?.62:.52,id);
            vec3 lc=mix(vec3(1.,.62,.28),vec3(.85,.93,1.),step(.86,fract(id*17.3)));
            if(vb.x>3.5&&vb.x<4.5)lc=mix(lc,vec3(.9,.95,1.),.6);
            emi=fA.a*on*lc*night*(.5+.9*fract(id*7.7))*(fl<.5?1.25:tw?.38:.8);
          `,
        )
        .replace('#include <color_fragment>', '')
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(fB.b,.09,fA.a*step(fB.b,.35));',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
            {
              float D=smoothstep(170.,20.,vViewPosition.z);
              vec3 t=vec3(fB.rg*2.-1.,1.);
              t.xy*=1.25*D;
              vec3 T=vT*faceDirection;
              vec3 Bt=normalize(cross(normal,T));
              normal=normalize(T*t.x+Bt*t.y+normal*t.z);
            }
          `,
        )
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=emi;');
    },
    'facade',
  );
}
const orient = p => {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += (p[j] - p[i]) * (p[j + 1] + p[i + 1]);
  return a > 0 ? 1 : -1;
};
export function buildingGeo(list, o = {}) {
  const P = [],
    N = [],
    F = [],
    B = [],
    C = [],
    I = [];
  const c = new THREE.Color();
  for (const b of list) {
    const p = b.p,
      s = orient(p),
      n = p.length / 2,
      H = b.h,
      gf = b.f >= 8 && b.s == 4 ? 13 : 0;
    c.set(b.col || PAL[b.s][Math.floor(hash(b.i, 3) * PAL[b.s].length)]);
    const v = 0.88 + hash(b.i, 8) * 0.2;
    c.multiplyScalar(v);
    const seed = (b.i % 997) + 0.5;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      let ax = p[i * 2],
        az = p[i * 2 + 1],
        bx = p[j * 2],
        bz = p[j * 2 + 1];
      if (s > 0) {
        [ax, bx] = [bx, ax];
        [az, bz] = [bz, az];
      }
      const dx = bx - ax,
        dz = bz - az,
        l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      const nx = -dz / l,
        nz = dx / l;
      let bays = Math.round(l / 3.2),
        up = b.s,
        gl;
      if (l < 1.9) {
        up = 14;
        gl = 14;
        bays = 1;
      } else {
        const rd = b.wall?.[i];
        gl =
          gf ||
          (b.s == 7
            ? 12
            : b.s == 6
              ? 6
              : hash(b.i, i * 7 + 1) < (rd ?? 0.45)
                ? 8 + Math.floor(hash(b.i, i + 20) * 3)
                : hash(b.i, i + 40) < 0.5
                  ? 12
                  : 11);
        if (b.s != 4 && !b.st && hash(b.i, i + 60) > 0.8) up = 14;
      }
      bays = Math.max(1, bays);
      const k = P.length / 3;
      P.push(ax, 0, az, bx, 0, bz, ax, H, az, bx, H, bz);
      for (let q = 0; q < 4; q++) {
        N.push(nx, 0, nz);
        B.push(up, gl, b.f, seed + i * 3.7);
        C.push(c.r, c.g, c.b);
      }
      const t = H / 3.3;
      F.push(0, 0, bays, 0, 0, t, bays, t);
      I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    const k = P.length / 3,
      rh = H - 0.9,
      t = (earcut.default || earcut)(Array.from(p));
    for (let i = 0; i < n; i++) {
      P.push(p[i * 2], rh, p[i * 2 + 1]);
      N.push(0, 1, 0);
      F.push(p[i * 2] / 3, p[i * 2 + 1] / 3 + 400);
      B.push(15, 15, 99, seed);
      C.push(c.r * 0.55 + 0.25, c.g * 0.55 + 0.24, c.b * 0.55 + 0.22);
    }
    for (let i = 0; i < t.length; i += 3)
      s > 0 ? I.push(k + t[i], k + t[i + 1], k + t[i + 2]) : I.push(k + t[i], k + t[i + 2], k + t[i + 1]);
  }
  return geo(P, I, { n: N, fuv: [F, 2], bd: [B, 4], color: [C, 3] });
}
async function buildings(scene, prog) {
  facMat = facadeMat();
  const S = 460,
    by = new Map();
  M.bl = M.bl.filter(b => !b.dead);
  for (const b of M.bl) {
    const k = Math.floor(b.c[0] / S) + ',' + Math.floor(b.c[1] / S);
    (by.get(k) || by.set(k, []).get(k)).push(b);
    const p = b.p,
      n = p.length / 2;
    b.wall = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      b.wall[i] = 0.12;
    }
  }
  for (const r of M.roads) {
    if (r.c > 4) continue;
    const p = pts(r);
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s < l; s += 9)
        for (const b of M.bg.near(ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l, r.w / 2 + 8, T1))
          b.st = Math.max(b.st || 0, r.c <= 2 ? 0.9 : 0.6);
    }
  }
  for (const b of M.bl) if (b.st) b.wall.fill(b.st);
  let i = 0;
  for (const [k, l] of by) {
    const m = new THREE.Mesh(buildingGeo(l), facMat);
    m.castShadow = m.receiveShadow = true;
    m.geometry.computeBoundingSphere();
    scene.add(m);
    if (++i % 12 == 0) {
      prog(i / by.size);
      await new Promise(r => setTimeout(r));
    }
  }
}
const T1 = [];
// ---- things fixed to buildings, made only near the player
class Bag {
  constructor() {
    this.P = [];
    this.N = [];
    this.C = [];
    this.I = [];
  }
  box(cx, cy, cz, hx, hy, hz, ux, uz, c) {
    const { P, N, C, I } = this,
      vx = -uz,
      vz = ux;
    const f = (ox, oy, oz, ax, ay, az, bx, by, bz, nx, ny, nz) => {
      const k = P.length / 3;
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        P.push(ox + ax * a + bx * b, oy + ay * a + by * b, oz + az * a + bz * b);
        N.push(nx, ny, nz);
        C.push(c.r, c.g, c.b);
      }
      I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    };
    const X = [ux * hx, 0, uz * hx],
      Y = [0, hy, 0],
      Z = [vx * hz, 0, vz * hz];
    f(cx + Z[0], cy, cz + Z[2], ...X, ...Y, vx, 0, vz);
    f(cx - Z[0], cy, cz - Z[2], -X[0], 0, -X[2], ...Y, -vx, 0, -vz);
    f(cx + X[0], cy, cz + X[2], -Z[0], 0, -Z[2], ...Y, ux, 0, uz);
    f(cx - X[0], cy, cz - X[2], ...Z, ...Y, -ux, 0, -uz);
    f(cx, cy + hy, cz, ...X, -Z[0], 0, -Z[2], 0, 1, 0);
    f(cx, cy - hy, cz, ...X, ...Z, 0, -1, 0);
  }
  quad(a, b, c, d, n, col) {
    const k = this.P.length / 3;
    for (const p of [a, b, c, d]) {
      this.P.push(...p);
      this.N.push(...n);
      this.C.push(col.r, col.g, col.b);
    }
    this.I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  geo() {
    return geo(this.P, this.I, { n: this.N, color: [this.C, 3] });
  }
}
export { Bag };
const K = h => new THREE.Color(h);
const cW = K('#e9e2d2'),
  cG = K('#8d8a82'),
  cI = K('#26302c'),
  cT = K('#17181a'),
  cAC = K('#d3d3cc'),
  AW = ['#b8322e', '#2c6da8', '#d99a2b', '#2d7d55', '#d8d2c2', '#7b4a93'].map(K),
  CL = ['#c9423a', '#e6b93f', '#3d78b0', '#f1eee4', '#5a9a6a', '#a44b8c'].map(K);
let dMat, sMat;
const DC = 130,
  det = new Map();
function detail(ix, iz) {
  const B = new Bag(),
    S = { P: [], N: [], U: [], I: [] };
  const x0 = ix * DC,
    z0 = iz * DC;
  for (const b of M.bl0.get(ix + ',' + iz) || []) {
    const p = b.p,
      s = orient(p),
      n = p.length / 2,
      h = b.h;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      let ax = p[i * 2],
        az = p[i * 2 + 1],
        bx = p[j * 2],
        bz = p[j * 2 + 1];
      if (s > 0) {
        [ax, bx] = [bx, ax];
        [az, bz] = [bz, az];
      }
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 2.6) continue;
      const ux = (bx - ax) / l,
        uz = (bz - az) / l,
        nx = -uz,
        nz = ux,
        mx = (ax + bx) / 2,
        mz = (az + bz) / 2;
      const old = b.s == 0 || b.s == 1 || b.s == 6;
      if (b.f > 1 || b.s != 7) {
        const e = old ? 0.42 : 0.2;
        B.box(
          mx + (nx * e) / 2,
          h - 1,
          mz + (nz * e) / 2,
          l / 2 + e * 0.5,
          old ? 0.16 : 0.09,
          e / 2,
          ux,
          uz,
          b.s == 6 ? cW : old ? cW : cG,
        );
        if (old) {
          B.box(mx + nx * 0.16, h - 1.4, mz + nz * 0.16, l / 2 + 0.1, 0.1, 0.16, ux, uz, cW);
        }
      }
      if (!b.st || l < 3) continue;
      const r = nearRoad(mx + nx * 3, mz + nz * 3, 4, 22);
      if (!r || r.d > r.r.w / 2 + 9) continue;
      const face = (r.x - mx) * nx + (r.z - mz) * nz;
      if (face < 0) continue;
      const bays = Math.max(1, Math.round(l / 3.2)),
        bw = l / bays,
        room = face - r.r.w / 2;
      const isShop = hash(b.i, i * 7 + 1) < b.wall[i] && b.s != 4 && b.s != 7 && b.s != 6;
      if (isShop && room > 0.5) {
        for (let k = 0; k < bays;) {
          const w = Math.min(bays - k, 1 + ((hash(b.i * 3 + k, i) * 2.4) | 0)),
            c = ax + ux * (k + w / 2) * bw,
            d = az + uz * (k + w / 2) * bw,
            W = w * bw - 0.25,
            sg = (b.i * 13 + k * 7 + i) % 64;
          if (hash(b.i + k, i + 9) < 0.86) {
            const y = 2.72,
              H = Math.min(0.95, W * 0.25),
              q = S.P.length / 3,
              o = 0.16;
            for (const [a, v] of [
              [-1, 0],
              [1, 0],
              [-1, 1],
              [1, 1],
            ]) {
              S.P.push(
                c + ux * a * Math.min(W / 2, 2.6) + nx * o,
                y + v * H,
                d + uz * a * Math.min(W / 2, 2.6) + nz * o,
              );
              S.N.push(nx, 0, nz);
              S.U.push(((sg % 4) + (a + 1) / 2) / 4, 1 - ((sg >> 2) + 1 - v) / 16);
            }
            S.I.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
          }
          if (hash(b.i + k * 5, i + 4) < 0.62) {
            const D = Math.min(1.7, room * 0.8),
              y = 2.65,
              col = AW[(b.i + k) % 6],
              c2 = (b.i + k) % 3 ? cW : col,
              st = Math.max(2, Math.round(W / 0.55));
            for (let t = 0; t < st; t++) {
              const u0 = -W / 2 + (W * t) / st,
                u1 = u0 + W / st,
                cc = t & 1 ? c2 : col;
              const f = (u, o, Y) => [c + ux * u + nx * o, Y, d + uz * u + nz * o];
              B.quad(
                f(u0, D, y - 0.55),
                f(u1, D, y - 0.55),
                f(u0, 0.1, y),
                f(u1, 0.1, y),
                [nx * 0.3, 0.95, nz * 0.3],
                cc,
              );
              B.quad(
                f(u0, D, y - 0.75),
                f(u1, D, y - 0.75),
                f(u0, D, y - 0.55),
                f(u1, D, y - 0.55),
                [nx, 0, nz],
                cc,
              );
            }
          }
          k += w;
        }
      } else if (isShop) B.box(mx + nx * 0.1, 3.2, mz + nz * 0.1, l / 2, 0.07, 0.12, ux, uz, cG);
      for (let f = 1; f < b.f && f < 7; f++)
        for (let k = 0; k < bays; k++) {
          const H = hash(b.i * 5 + k * 11 + f * 3, i),
            cx = ax + ux * (k + 0.5) * bw,
            cz = az + uz * (k + 0.5) * bw,
            y = f * 3.3 + 0.02;
          if (
            (b.s == 0 || b.s == 2 || b.s == 1) &&
            H < (b.s == 1 ? 0.55 : 0.3) &&
            hash(b.i, k + i * 3) < 0.75
          ) {
            const D = 0.95;
            B.box(cx + (nx * D) / 2, y, cz + (nz * D) / 2, bw * 0.44, 0.07, D / 2, ux, uz, cW);
            B.box(cx + nx * D, y + 1, cz + nz * D, bw * 0.44, 0.035, 0.035, ux, uz, cI);
            B.box(cx + nx * D, y + 0.15, cz + nz * D, bw * 0.44, 0.02, 0.02, ux, uz, cI);
            for (let t = 0; t < 9; t++) {
              const u = (t / 8 - 0.5) * bw * 0.88;
              B.box(cx + ux * u + nx * D, y + 0.52, cz + uz * u + nz * D, 0.018, 0.5, 0.018, ux, uz, cI);
            }
            for (const e of [-1, 1])
              B.box(
                cx + ux * e * bw * 0.44 + (nx * D) / 2,
                y + 1,
                cz + uz * e * bw * 0.44 + (nz * D) / 2,
                0.02,
                0.03,
                D / 2,
                ux,
                uz,
                cI,
              );
            if (H < 0.14) {
              let u = -bw * 0.36;
              while (u < bw * 0.3) {
                const w = 0.25 + hash(u * 9, b.i) * 0.45,
                  c = CL[(hash(u * 3, b.i + f) * 6) | 0],
                  hh = 0.35 + hash(u, f) * 0.4;
                B.box(
                  cx + ux * (u + w / 2) + nx * (D + 0.05),
                  y + 1 - hh,
                  cz + uz * (u + w / 2) + nz * (D + 0.05),
                  w / 2,
                  hh,
                  0.012,
                  ux,
                  uz,
                  c,
                );
                u += w + 0.06;
              }
            }
          } else if (H > 0.9 && b.s != 4) {
            B.box(
              cx + ux * 0.9 + nx * 0.24,
              y + 0.75,
              cz + uz * 0.9 + nz * 0.24,
              0.42,
              0.28,
              0.24,
              ux,
              uz,
              cAC,
            );
            B.box(cx + ux * 0.9 + nx * 0.49, y + 0.75, cz + uz * 0.9 + nz * 0.49, 0.2, 0.2, 0.01, ux, uz, cG);
          }
        }
    }
    // roof: tanks, stair heads
    if (b.r > 4 && b.f > 1) {
      const q = [b.c[0] + (hash(b.i, 1) - 0.5) * b.r * 0.5, b.c[1] + (hash(b.i, 2) - 0.5) * b.r * 0.5];
      if (inside(q[0], q[1], p)) {
        const y = h - 0.9;
        if (b.r > 7 && hash(b.i, 5) < 0.6) B.box(q[0] + 2, y + 1.3, q[1], 1.5, 1.3, 1.8, 1, 0, cW);
        const nT = 1 + ((hash(b.i, 6) * 2) | 0);
        for (let k = 0; k < nT; k++) {
          const X = q[0] - 1.4 * k,
            Z = q[1] + 2.4;
          if (!inside(X, Z, p)) continue;
          for (let a = 0; a < 4; a++) {
            const t = (a * Math.PI) / 4;
            B.box(X, y + 1.1, Z, 0.62, 0.62, 0.26, Math.cos(t), Math.sin(t), cT);
          }
          B.box(X, y + 1.78, Z, 0.3, 0.08, 0.3, 1, 0, cT);
          B.box(X, y + 0.25, Z, 0.6, 0.25, 0.6, 1, 0, cG);
        }
      }
    }
  }
  const o = [];
  if (B.P.length) {
    const m = new THREE.Mesh(B.geo(), dMat);
    m.castShadow = m.receiveShadow = true;
    o.push(m);
  }
  if (S.P.length) {
    const m = new THREE.Mesh(geo(S.P, S.I, { n: S.N, uv: [S.U, 2] }), sMat);
    m.receiveShadow = true;
    o.push(m);
  }
  return o;
}
let dq = [],
  dl = '';
export function updateCity(_, x, z, R, budget = 1) {
  const scene = G.still;
  const ix = Math.floor(x / DC),
    iz = Math.floor(z / DC),
    k = ix + ',' + iz,
    n = Math.ceil(R / DC);
  if (k != dl) {
    dl = k;
    const want = new Set();
    dq = [];
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const d = Math.hypot(i, j);
        if (d > n + 0.3) continue;
        const q = ix + i + ',' + (iz + j);
        want.add(q);
        if (!det.has(q)) dq.push([d, ix + i, iz + j]);
      }
    dq.sort((a, b) => a[0] - b[0]);
    for (const [q, o] of det)
      if (!want.has(q)) {
        o.forEach(m => {
          scene.remove(m);
          m.geometry.dispose();
        });
        det.delete(q);
      }
  }
  for (let b = 0; b < budget && dq.length; b++) {
    const [, i, j] = dq.shift();
    const o = detail(i, j);
    o.forEach(m => scene.add(m));
    det.set(i + ',' + j, o);
  }
  for (const c of CELLS) {
    const d = Math.hypot(c.x - x, c.z - z);
    c.m.visible = d < c.far && d >= c.near;
  }
  return dq.length;
}
// ---- trees, lamps, wires
const quadCloud = (n, rx, ry, cy, size, seed) => {
  const P = [],
    N = [],
    T = [],
    I = [];
  const v = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const u = hash(i, seed),
      w = hash(i, seed + 1),
      r = Math.cbrt(hash(i, seed + 2) * 0.75 + 0.25),
      th = u * 6.283,
      ph = Math.acos(1 - w * 1.55);
    v.set(
      Math.sin(ph) * Math.cos(th) * rx * r,
      cy + Math.cos(ph) * ry * r,
      Math.sin(ph) * Math.sin(th) * rx * r,
    );
    const s = size * (0.7 + hash(i, seed + 3) * 0.6);
    q.setFromEuler(e.set(hash(i, 4) * 6, hash(i, 5) * 6, hash(i, 6) * 6));
    a.set(s, 0, 0).applyQuaternion(q);
    b.set(0, s, 0).applyQuaternion(q);
    const k = P.length / 3;
    for (const [X, Y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      P.push(v.x + (a.x * X + b.x * Y) / 2, v.y + (a.y * X + b.y * Y) / 2, v.z + (a.z * X + b.z * Y) / 2);
      const nn = new THREE.Vector3(v.x / rx, (v.y - cy) / ry + 0.35, v.z / rx).normalize();
      N.push(nn.x, nn.y, nn.z);
      T.push((X + 1) / 2, (Y + 1) / 2);
    }
    I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  return geo(P, I, { n: N, uv: [T, 2] });
};
const limb = (x0, y0, z0, x1, y1, z1, r0, r1) => {
  const a = new THREE.Vector3(x0, y0, z0),
    b = new THREE.Vector3(x1, y1, z1),
    l = a.distanceTo(b),
    g = new THREE.CylinderGeometry(r1, r0, l, 7, 1);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
  );
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
};
export const sway = (m, k, key) =>
  patch(
    m,
    s => {
      s.uniforms.time = U.time;
      s.uniforms.rain = U.rain;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float time,rain;')
        .replace(
          '#include <project_vertex>',
          `
            #ifdef USE_INSTANCING
            vec3 ip=instanceMatrix[3].xyz;
            transformed.xz+=sin(time*(1.1+rain)+ip.x*.3+ip.z*.2+position.y*.7+position.x)*${k}*(1.+rain*2.5)*vec2(1.,.6);
            #endif
            #include <project_vertex>
          `,
        );
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
          {
            vec3 Lw=normalize(vViewPosition);
            outgoingLight+=diffuseColor.rgb*.05;
          }
          #include <opaque_fragment>
        `,
      );
    },
    key,
  );
function trees(scene, Q) {
  const bark = new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 1 });
  const kinds = [0, 1].map(k => {
    const t = [
      limb(0, 0, 0, 0.1, 3.4, 0, 0.34, 0.24),
      limb(0.1, 3.2, 0, 1.9, 5.8, 0.6, 0.2, 0.09),
      limb(0.1, 3, 0, -1.6, 5.9, -0.8, 0.2, 0.09),
      limb(0.1, 3.3, 0, -0.1, 6.4, 1.5, 0.17, 0.08),
    ];
    const lf = new THREE.MeshStandardMaterial({
      map: leafTex(k),
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.85,
    });
    sway(lf, 0.05, 'leaf');
    return {
      trunk: mergeGeometries(t),
      near: quadCloud(Q.leaf, k ? 3.3 : 4.4, k ? 2.9 : 2.2, k ? 6.6 : 6.6, 1.75, k * 10 + 1),
      far: quadCloud(20, k ? 3 : 4, k ? 2.6 : 2, 6.5, 3.6, k * 10 + 2),
      lf,
    };
  });
  const A = [[], []],
    Pm = [];
  const put = (x, z, s, k) => {
    A[k].push([x, z, s, hash(x, z) * 6.28]);
  };
  for (const r of M.roads) {
    if (r.c > 3 || r.b) continue;
    const p = pts(r);
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az),
        dx = (bx - ax) / l,
        dz = (bz - az) / l;
      for (let s = hash(ax, az) * 14; s < l; s += 15)
        for (const o of [-1, 1]) {
          const u = hash(ax + s, az + o);
          if (u > (r.c < 2 ? 0.42 : 0.2)) continue;
          const d = r.w / 2 + walkW(r) * 0.55 + 0.5,
            x = ax + dx * s - dz * o * d,
            z = az + dz * s + dx * o * d;
          if (onRoad(x, z, r, 1) || M.wg.near(x, z, 1, T1).some(w => sd(x, z, w) < 1.7) || onBridge(x, z, 30))
            continue;
          put(x, z, 0.72 + u * 1.1, hash(z, x) < 0.35 ? 0 : 1);
        }
    }
  }
  for (const g of M.green) {
    const r = g[0];
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]);
      x1 = Math.max(x1, r[i]);
      z0 = Math.min(z0, r[i + 1]);
      z1 = Math.max(z1, r[i + 1]);
    }
    const ar = (x1 - x0) * (z1 - z0),
      n = Math.min(420, ar / (ar > 9e4 ? 620 : 210));
    for (let i = 0; i < n; i++) {
      const x = x0 + (x1 - x0) * hash(i, ar),
        z = z0 + (z1 - z0) * hash(i + 0.5, ar);
      if (!inside(x, z, r) || (ar > 9e4 && hash(Math.floor(x / 70), Math.floor(z / 70)) < 0.6)) continue;
      if (Math.hypot(x + 864, z - 2193) < 130 && Math.abs(x + 864) < 75) continue;
      const q = nearRoad(x, z, 5, 12);
      if ((q && q.d < q.r.w / 2 + 2.5) || M.wg.near(x, z, 2, T1).some(w => sd(x, z, w) < 2.5)) continue;
      hash(x, i) < 0.16
        ? Pm.push([x, z, 0.8 + hash(z, i) * 0.5, hash(x, z) * 6])
        : put(x, z, 0.8 + hash(i, z) * 0.7, hash(z, x) < 0.4 ? 0 : 1);
    }
  }
  const set = (a, o, c) => {
    o.position.set(a[0], 0, a[1]);
    o.rotation.set(0, a[3], 0);
    o.scale.setScalar(a[2]);
    c.setHSL(0.2 + hash(a[0], 1) * 0.06, 0.12, 0.78 + hash(a[1], 2) * 0.22);
  };
  G.trees = A[0].concat(A[1]);
  kinds.forEach((k, i) => {
    cells(scene, A[i], k.trunk, bark, 300, set, { plain: 1 });
    cells(scene, A[i], k.near, k.lf, Q.treeN, set);
    cells(scene, A[i], k.far, k.lf, 1500, set, { near: Q.treeN + 112, cast: 0 });
  });
  const ps = [limb(0, 0, 0, 0.35, 4, 0, 0.2, 0.15), limb(0.35, 4, 0, 0.5, 8.4, 0, 0.15, 0.11)],
    fr = [];
  for (let i = 0; i < 13; i++) {
    const g = new THREE.PlaneGeometry(3.6, 1.3, 6, 2),
      p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j) + 1.8,
        y = p.getY(j);
      p.setXYZ(j, x * Math.cos(x * 0.12), -x * x * 0.13 - Math.abs(y) * 0.35 + x * 0.32, y);
    }
    g.rotateZ(0.25 - (i % 3) * 0.38);
    g.rotateY(i * 0.483 * 2);
    g.translate(0.5, 8.4, 0);
    g.computeVertexNormals();
    fr.push(g);
  }
  const fm = sway(
    new THREE.MeshStandardMaterial({
      map: frondTex(),
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.7,
    }),
    0.08,
    'frond',
  );
  cells(scene, Pm, mergeGeometries(ps), bark, 900, set, { plain: 1 });
  cells(scene, Pm, mergeGeometries(fr), fm, 900, set);
}
const sd = (x, z, s) => {
  const dx = s.bx - s.ax,
    dz = s.bz - s.az;
  let t = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
};
function lamps(scene) {
  const L = [],
    W = [];
  for (const r of M.roads) {
    if (r.c > 3) continue;
    const p = pts(r);
    let next = 8;
    let prev = null,
      side = 1;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1],
        [bx, bz] = p[i],
        l = Math.hypot(bx - ax, bz - az),
        dx = (bx - ax) / l,
        dz = (bz - az) / l;
      while (next < l) {
        const d = r.w / 2 + (r.b ? 1.2 : 0.55),
          x = ax + dx * next - dz * side * d,
          z = az + dz * next + dx * side * d;
        if (!onRoad(x, z, r, 0.6) && !M.wg.near(x, z, 1, T1).some(w => sd(x, z, w) < 0.45)) {
          L.push([x, z, Math.atan2(-dx * side, -dz * side) + (Math.PI / 2) * 0, r.c]);
          if (prev && Math.hypot(prev[0] - x, prev[1] - z) < 60 && r.c >= 1)
            for (let k = 0; k < 4; k++) W.push([prev, [x, z], 5.7 + k * 0.28, 0.5 + hash(x, k) * 1.1]);
          prev = [x, z];
        }
        if (r.c == 0) ((side = -side), (prev = null));
        next += r.c == 0 ? 17 : 31;
      }
      next -= l;
    }
  }
  G.lamps = L;
  const pole = mergeGeometries([
      limb(0, 0, 0, 0, 7.2, 0, 0.085, 0.055),
      limb(0, 7, 0, 0, 7.55, 1.5, 0.045, 0.04),
      new THREE.CylinderGeometry(0.16, 0.2, 0.7, 8).translate(0, 0.35, 0),
    ]),
    head = new THREE.BoxGeometry(0.24, 0.1, 0.62).translate(0, 7.52, 1.75);
  const tri = mergeGeometries([
      limb(0, 0, 0, 0, 4.6, 0, 0.1, 0.06),
      new THREE.CylinderGeometry(0.2, 0.26, 0.8, 8).translate(0, 0.4, 0),
      ...[0, 1, 2].map(i =>
        limb(0, 4.2, 0, Math.cos(i * 2.09) * 0.55, 4.75, Math.sin(i * 2.09) * 0.55, 0.03, 0.03),
      ),
    ]),
    bul = mergeGeometries(
      [0, 1, 2]
        .map(i =>
          new THREE.SphereGeometry(0.2, 10, 8).translate(
            Math.cos(i * 2.09) * 0.55,
            4.95,
            Math.sin(i * 2.09) * 0.55,
          ),
        )
        .concat(new THREE.SphereGeometry(0.22, 10, 8).translate(0, 5.2, 0)),
    );
  const iron = new THREE.MeshStandardMaterial({ color: 0x6d8794, roughness: 0.5, metalness: 0.5 }),
    lit = new THREE.MeshStandardMaterial({ color: 0xfff3d8, emissive: 0xffb765, emissiveIntensity: 0 });
  G.lit = lit;
  const set = (a, o) => {
    o.position.set(a[0], 0, a[1]);
    o.rotation.set(0, a[2], 0);
    o.scale.set(1, 1, 1);
  };
  const a = L.filter(l => l[3] > 0 || hash(l[0]) < 0.55),
    b = L.filter(l => !a.includes(l));
  b.forEach(l => (l[4] = 1));
  cells(scene, a, pole, iron, 420, set, { plain: 1 });
  cells(scene, a, head, lit, 900, set, { plain: 1, cast: 0 });
  cells(scene, b, tri, iron, 420, set, { plain: 1 });
  cells(scene, b, bul, lit, 900, set, { plain: 1, cast: 0 });
  // light pools on the ground
  const gm = new THREE.MeshBasicMaterial({
    map: glowTex(),
    color: 0xff9a45,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0,
    fog: true,
  });
  G.pool = gm;
  const pl = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  cells(
    scene,
    L,
    pl,
    gm,
    700,
    (a, o) => {
      const s = a[4] ? 0 : 1.7;
      o.position.set(a[0] + Math.sin(a[2]) * s, 0.09, a[1] + Math.cos(a[2]) * s);
      o.rotation.set(0, 0, 0);
      o.scale.set(17, 1, 17);
    },
    { plain: 1, cast: 0, order: 5 },
  );
  // wires
  const by = new Map();
  for (const [a, b, y, sag] of W) {
    const k = Math.floor(a[0] / 200) + ',' + Math.floor(a[1] / 200);
    const P = by.get(k) || by.set(k, []).get(k);
    let px = a[0],
      pz = a[1],
      py = y;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6,
        x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t,
        Y = y - sag * 4 * t * (1 - t);
      P.push(px, py, pz, x, Y, z);
      px = x;
      pz = z;
      py = Y;
    }
  }
  for (const t of M.tram)
    for (let i = 2; i < t.length; i += 2) {
      const k = Math.floor(t[i] / 200) + ',' + Math.floor(t[i + 1] / 200);
      (by.get(k) || by.set(k, []).get(k)).push(t[i - 2], 6.1, t[i - 1], t[i], 6.1, t[i + 1]);
    }
  const lm = new THREE.LineBasicMaterial({ color: 0x15161a });
  for (const [k, P] of by) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const m = new THREE.LineSegments(g, lm);
    const [a, b] = k.split(',').map(Number);
    m.visible = false;
    scene.add(m);
    CELLS.push({ m, x: (a + 0.5) * 200, z: (b + 0.5) * 200, far: 360, near: 0 });
  }
}
/** the city never moves: its matrices are set once, not re-checked every frame */
const still = scene => {
  const S = new THREE.Group(),
    add = S.add;
  S.updateMatrixWorld = () => {};
  S.add = (...o) => {
    add.apply(S, o);
    for (const m of o) m.updateMatrixWorld(true);
    return S;
  };
  scene.add(S);
  return S;
};
export async function buildCity(scene0, Q, prog) {
  const scene = (G.still = still(scene0));
  G.lite = !Q.refl;
  ground(scene);
  prog(0.1);
  await 0;
  await buildings(scene, k => prog(0.1 + k * 0.5));
  M.bl0 = new Map();
  for (const b of M.bl) {
    const k = Math.floor(b.c[0] / DC) + ',' + Math.floor(b.c[1] / DC);
    (M.bl0.get(k) || M.bl0.set(k, []).get(k)).push(b);
  }
  dMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const at = signAtlas();
  sMat = new THREE.MeshStandardMaterial({
    map: at,
    emissiveMap: at,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  G.sign = sMat;
  kerbs(scene);
  breakers(scene);
  prog(0.68);
  await new Promise(r => setTimeout(r));
  trees(scene, Q);
  prog(0.78);
  await new Promise(r => setTimeout(r));
  lamps(scene);
  prog(0.85);
}
export function cityLights() {
  const n = U.night.value;
  G.lit.emissiveIntensity = n * 9;
  G.pool.opacity = n * 0.62;
  G.sign.emissiveIntensity = n * 0.85;
}
