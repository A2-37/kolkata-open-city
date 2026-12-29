import * as Geo from './geo.js';
import * as THREE from 'three';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  BloomEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  Effect,
  EffectAttribute,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import '@fontsource/galada/bengali-400.css';
import '@fontsource/galada/latin-400.css';
import '@fontsource/baloo-da-2/bengali-700.css';
import '@fontsource/baloo-da-2/latin-700.css';
import '@fontsource/hind-siliguri/latin-400.css';
import '@fontsource/hind-siliguri/latin-600.css';
import '@fontsource/hind-siliguri/latin-700.css';
import '@fontsource/hind-siliguri/bengali-600.css';
import './style.css';
import { loadMap, M } from './geo.js';
import { makeEnv, U } from './env.js';
import { noiseTex } from './textures.js';
import { buildCity, updateCity, cityLights, G as CG } from './city.js';
import { buildLandmarks, landLights, L } from './landmarks.js';
import { vehLights } from './vehicles.js';
import { Game } from './game.js';
import { $ } from './ui.js';
const q = new URLSearchParams(location.search);
const LEVEL = {
  low: {
    shadow: 1024,
    shadowR: 90,
    rain: 2500,
    refl: 0,
    leaf: 70,
    treeN: 70,
    people: 46,
    cars: 20,
    lamps: 0,
    dpr: 1,
    ao: 0,
    det: 260,
    smaa: 0,
  },
  mid: {
    shadow: 2048,
    shadowR: 120,
    rain: 5000,
    refl: 640,
    leaf: 110,
    treeN: 110,
    people: 90,
    cars: 32,
    lamps: 4,
    dpr: 1.25,
    ao: 1,
    det: 390,
    smaa: 1,
  },
  high: {
    shadow: 4096,
    shadowR: 170,
    rain: 9000,
    refl: 1024,
    leaf: 150,
    treeN: 170,
    people: 150,
    cars: 44,
    lamps: 6,
    dpr: 1.5,
    ao: 2,
    det: 520,
    smaa: 1,
  },
};
class Grade extends Effect {
  constructor() {
    super(
      'Grade',
      `
        uniform float n,flash;
        void mainImage(const in vec4 i,const in vec2 uv,out vec4 o) {
          vec3 c=i.rgb;
          float l=dot(c,vec3(.2126,.7152,.0722));
          c=mix(vec3(l),c,1.16);
          c+=vec3(.022,.006,-.018)*smoothstep(.2,.9,l)*(1.-n)+vec3(-.008,0.,.016)*(1.-smoothstep(0.,.4,l));
          c=mix(c,c*c*(3.-2.*c),.10);
          vec2 d=(uv-.5)*vec2(1.,.82);
          c*=1.-smoothstep(.32,.85,length(d))*.42;
          float g=fract(sin(dot(uv*resolution+time*61.,vec2(12.9898,78.233)))*43758.5453)-.5;
          c+=g*.014;
          c=c*.965+.018;
          o=vec4(c,i.a);
        }
      `,
      {
        uniforms: new Map([
          ['n', U.night],
          ['flash', new THREE.Uniform(0)],
        ]),
      },
    );
  }
}
class Speed extends Effect {
  constructor() {
    super(
      'Speed',
      `
        uniform float k;
        void mainImage(const in vec4 i,const in vec2 uv,out vec4 o) {
          vec2 d=uv-vec2(.5,.54);
          float r=smoothstep(.16,.8,length(d));
          vec3 c=i.rgb;
          float w=1.;
          for(int s=1;s<8;s++) {
            c+=texture2D(inputBuffer,uv-d*r*k*float(s)/8.).rgb;
            w+=1.;
          }
          o=vec4(c/w,i.a);
        }
      `,
      { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map([['k', new THREE.Uniform(0)]]) },
    );
  }
}
let pt = performance.now();
window.PT = [];
const prog = k => {
    PT.push([+k.toFixed(2), Math.round(performance.now() - pt)]);
    $('#bar').style.transform = `scaleX(${k})`;
  },
  pause = () => new Promise(r => setTimeout(r));
async function boot() {
  const renderer = new THREE.WebGLRenderer({
    canvas: $('#view'),
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: q.has('film'),
  });
  const gl = renderer.getContext(),
    ex = gl.getExtension('WEBGL_debug_renderer_info'),
    gpu = ex ? gl.getParameter(ex.UNMASKED_RENDERER_WEBGL) : '';
  const mob = matchMedia('(pointer:coarse)').matches;
  const lv =
    q.get('q') ||
    (mob
      ? 'low'
      : /RTX|GTX 1[06]|Radeon RX|Apple M|Arc/i.test(gpu)
        ? 'high'
        : /Intel|SwiftShader|Mali|Adreno/i.test(gpu)
          ? 'low'
          : 'mid');
  const Q = { ...(LEVEL[lv] || LEVEL.mid) };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  let dpr = Math.min(devicePixelRatio, Q.dpr);
  if (q.has('film')) dpr = 1;
  renderer.setPixelRatio(dpr);
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(58, 1, 0.25, 6000);
  await Promise.all([
    loadMap(),
    ...['700 40px "Baloo Da 2"', '400 40px Galada', '600 20px "Hind Siliguri"'].flatMap(f => [
      document.fonts.load(f, 'কলকাতা'),
      document.fonts.load(f, 'Kolkata'),
    ]),
  ]);
  prog(0.12);
  await pause();
  U.noise.value = noiseTex();
  const env = makeEnv(renderer, scene, Q);
  await pause();
  buildLandmarksFirst();
  function buildLandmarksFirst() {
    buildLandmarks(scene);
    Geo.markBlocked();
  }
  prog(0.2);
  await pause();
  await buildCity(scene, Q, k => prog(0.2 + k * 0.7));
  PT.push(['city', Math.round(performance.now() - pt)]);
  const g = new Game(scene, cam, env, Q);
  g.lamps = CG.lamps;
  g.init();
  prog(0.95);
  await pause();
  const comp = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: 0,
    stencilBuffer: true,
  });
  const rp = new RenderPass(scene, cam);
  rp.clearPass.setClearFlags(true, true, true);
  comp.addPass(rp);
  let ao = null;
  if (Q.ao) {
    ao = new N8AOPostPass(scene, cam, innerWidth, innerHeight);
    Object.assign(ao.configuration, {
      aoRadius: 2.4,
      distanceFalloff: 1.1,
      intensity: 1.9,
      halfRes: true,
      transparencyAware: false,
      depthAwareUpsampling: true,
      gammaCorrection: false,
      screenSpaceRadius: false,
    });
    ao.autoDetectTransparency = false;
    ao.configuration.autoDetectTransparency = false;
    ao.setQualityMode(Q.ao > 1 ? 'Low' : 'Performance');
    comp.addPass(ao);
  }
  const spd = new Speed(),
    sp = new EffectPass(cam, spd);
  comp.addPass(sp);
  const bloom = new BloomEffect({
    mipmapBlur: true,
    intensity: 0.62,
    luminanceThreshold: 1.05,
    luminanceSmoothing: 0.35,
    radius: 0.72,
  });
  const tm = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const fx = [bloom, tm, new Grade()];
  if (Q.smaa) fx.push(new SMAAEffect({ preset: Q.smaa > 1 ? SMAAPreset.HIGH : SMAAPreset.MEDIUM }));
  comp.addPass(new EffectPass(cam, ...fx));
  const size = () => {
    const w = innerWidth,
      h = innerHeight;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    comp.setSize(w, h);
    if (g.mapOpen) g.map.size();
  };
  addEventListener('resize', size);
  size();
  // title view: slow drift past the river and the bridge
  let tt = 0;
  const views = [
    [
      [-150, 26, -2115],
      [-470, 30, -2300],
    ],
    [
      [-864, 9, 2085],
      [-864, 30, 2193],
    ],
    null,
  ];
  const title = dt => {
    tt += dt;
    const a = tt * 0.02;
    cam.position.set(-70 - Math.sin(a) * 26, 13 + Math.sin(a * 1.7) * 2, -2075 + Math.cos(a) * 18);
    cam.lookAt(-430, 34, -2290);
    if (cam.fov != 44) {
      cam.fov = 44;
      cam.updateProjectionMatrix();
    }
  };
  const foc = new THREE.Vector3(),
    f3 = new THREE.Vector3();
  let nf = 0;
  function frame(dt, o = {}) {
    if ((!g.paused && !g.mapOpen) || o.film) {
      g.update(dt);
      if (g.running || g.shot) g.camera(dt);
      else title(dt);
    } else {
      g.lx = g.ly = 0;
    }
    cam.getWorldDirection(f3);
    const sr = Q.shadowR;
    foc.set(cam.position.x + f3.x * sr * 0.62, 0, cam.position.z + f3.z * sr * 0.62);
    env.set(dt, cam, foc);
    cityLights();
    landLights();
    vehLights();
    updateCity(
      scene,
      cam.position.x + f3.x * Q.det * 0.35,
      cam.position.z + f3.z * Q.det * 0.35,
      Q.det,
      o.film ? 40 : 1,
    );
    g.hud(dt);
    g.sound();
    bloom.intensity = 0.42 + U.night.value * 0.45;
    tm.adaptive = false;
    renderer.toneMappingExposure = 1.75;
    const v = Math.abs(g.p.car?.vf || 0);
    spd.uniforms.get('k').value = g.shot || g.cine ? 0 : Math.max(0, v - 12) * 0.0042;
    sp.enabled = spd.uniforms.get('k').value > 0.001;
    renderer.info.reset();
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = !!o.film || nf % 2 == 0;
    const rv = nearRiver(cam.position);
    if (Q.refl && (U.wet.value > 0.03 || rv)) {
      env.mirror(cam, U.wet.value > 0.25 ? 0 : rv ? -3.6 : 0, [
        ...CG.ground,
        CG.water,
        g.beacon,
        g.arrows,
        g.smoke,
      ]);
    } else U.reflOn.value = 0;
    comp.render(dt);
    nf++;
  }
  const nearRiver = p => {
    const x = p.x,
      z = p.z;
    return (
      (x < -700 && z < 2700 && x > -2673) ||
      (z < -1700 && x < 200) ||
      Math.hypot(x - L.pandal.x, z - L.pandal.z) < 220 ||
      Math.hypot(x + 864, z - 2193) < 300
    );
  };
  Object.assign(window, {
    K: { geo: Geo, ao, sp, CG, g, env, scene, cam, renderer, frame, U, L, M, Q, lv, gpu, comp, size },
  });
  title(0);
  env.set(0, cam, new THREE.Vector3());
  prog(0.97);
  await pause();
  {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    renderer.setRenderTarget(rt);
    await renderer.compileAsync(scene, cam);
    renderer.setRenderTarget(null);
    rt.dispose();
  }
  PT.push(['compiled', Math.round(performance.now() - pt)]);
  updateCity(scene, cam.position.x, cam.position.z, Q.det, q.has('film') ? 99 : 6);
  PT.push(['detail', Math.round(performance.now() - pt)]);
  frame(1 / 60);
  PT.push(['frame', Math.round(performance.now() - pt)]);
  prog(1);
  document.body.classList.add('ready');
  $('#go').hidden = false;
  if (g.saved) {
    $('#cont').hidden = false;
  }
  for (const b of document.querySelectorAll('[data-who]'))
    b.onclick = () => {
      g.snd.start();
      $('#sndbtn').textContent = 'Sound on';
      start(b.dataset.who);
    };
  $('#cont').onclick = () => {
    g.snd.start();
    $('#sndbtn').textContent = 'Sound on';
    start(null, true);
  };
  function start(w, c) {
    $('#title').classList.add('off');
    setTimeout(() => ($('#title').hidden = true), 700);
    g.begin(w, c);
  }
  K.start = start;
  if (q.has('film') || q.has('test')) return;
  let last = performance.now(),
    slow = 1 / 60,
    cnt = 0;
  const dpr0 = dpr;
  const loop = t => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - last) / 1000);
    const raw = (t - last) / 1000;
    last = t;
    frame(dt);
    if (g.running && !document.hidden) {
      if (raw < 0.25) slow = slow * 0.98 + raw * 0.02;
      if (++cnt > 120 && slow > 1 / 45 && dpr > 0.6) {
        dpr = Math.max(0.6, dpr * 0.86);
        renderer.setPixelRatio(dpr);
        size();
        cnt = 30;
        slow = 1 / 60;
      } else if (cnt > 900 && slow < 1 / 57 && dpr < dpr0) {
        dpr = Math.min(dpr0, dpr * 1.12);
        renderer.setPixelRatio(dpr);
        size();
        cnt = 0;
      }
    }
  };
  requestAnimationFrame(loop);
}
boot().catch(e => {
  console.error(e);
  $('#lt').textContent = 'This browser could not open the city: ' + e.message;
});
