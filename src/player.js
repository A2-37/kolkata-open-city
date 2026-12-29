// You: on foot, or at the wheel.
import * as THREE from 'three';
import { M, collide, ray, nearRoad, onRoad, onBridge, inWater } from './geo.js';
import { makeVehicle, def, spin } from './vehicles.js';
import { U } from './env.js';
const cl = THREE.MathUtils.clamp,
  ang = a => Math.atan2(Math.sin(a), Math.cos(a));
export class Car {
  constructor(scene, kind, x, z, h, i = 0, v) {
    this.kind = kind;
    this.d = def(kind);
    this.v = v || makeVehicle(kind, i);
    if (!v) scene.add(this.v);
    this.scene = scene;
    Object.assign(this, {
      x,
      z,
      h,
      vf: 0,
      vl: 0,
      yr: 0,
      st: 0,
      L: this.d.L,
      W: this.d.W,
      rad: this.d.W * 0.6,
      hit: 0,
      roll: 0,
      pitch: 0,
      skid: 0,
      air: 0,
    });
    this.pose();
  }
  get vv() {
    return this.vf;
  }
  pose() {
    const v = this.v;
    v.position.set(this.x, 0, this.z);
    v.rotation.y = this.h;
    v.body.rotation.x = this.roll;
    v.body.rotation.z = this.pitch;
  }
  /** in: throttle -1..1, steer -1(left)..1, hand brake */
  step(dt, thr, ste, hb) {
    const n = Math.max(1, Math.min(5, Math.ceil(Math.max((Math.abs(this.vf) * dt) / 0.4, dt / 0.02))));
    let h = 0;
    this.feel(dt);
    for (let i = 0; i < n; i++) {
      this.sub(dt / n, thr, ste, hb);
      h = Math.max(h, this.hit);
    }
    this.hit = h;
    this.body(dt);
  }
  /** what is under the wheels: tarmac, footpath or grass, kerbs and speed breakers */
  feel(dt) {
    const s = Math.abs(this.vf);
    this.thump = 0;
    const off = !onRoad(this.x, this.z, null, 0.3) && !onBridge(this.x, this.z);
    if (off !== this.off) {
      if (this.off !== undefined && s > 2) this.kick(Math.min(1.5, 0.35 + s * 0.06));
      this.off = off;
    }
    const l = this.lb;
    this.lb = null;
    if (M.brk)
      for (const b of M.brk.get(Math.floor(this.x / 40) + ',' + Math.floor(this.z / 40)) || []) {
        const u = (this.x - b.x) * b.dx + (this.z - b.z) * b.dz,
          w = (this.z - b.z) * b.dx - (this.x - b.x) * b.dz;
        if (Math.abs(w) > b.w + 1 || Math.abs(u) > this.L * 0.32 + 2) continue;
        const c = Math.cos(this.h) * b.dx - Math.sin(this.h) * b.dz,
          F = u + c * this.L * 0.32,
          Rr = u - c * this.L * 0.32;
        if (l && l.b === b) {
          if (l.F * F < 0) this.kick(Math.min(2.6, s * 0.17), 1);
          if (l.R * Rr < 0) this.kick(Math.min(2.6, s * 0.17), -1);
        }
        this.lb = { b, F, R: Rr };
        break;
      }
  }
  kick(v, k = 0) {
    this.hv = (this.hv || 0) + v;
    this.pv = (this.pv || 0) + k * v * 0.42;
    this.thump = Math.max(this.thump, v);
    if (v > 1) this.vf *= 1 - v * 0.035;
  }
  /** the body rides on springs: it dips, leans and settles */
  body(dt) {
    const s = Math.abs(this.vf),
      n = Math.ceil(dt / 0.012) || 1,
      h = dt / n;
    this.hy ||= 0;
    this.hv ||= 0;
    this.pv ||= 0;
    this.rv ||= 0;
    const ro = cl(-this.yr * this.vf * 0.0085, -0.11, 0.11),
      pi = cl((this.acc || 0) * 0.0048, -0.06, 0.06),
      b = this.off ? 0.05 : 0.012;
    this.hv +=
      (Math.sin(this.x * 1.7 + this.z * 2.3) + Math.sin(this.x * 3.1 - this.z * 1.3)) *
      b *
      Math.min(9, s) *
      dt *
      6;
    for (let i = 0; i < n; i++) {
      this.hv += (-this.hy * 150 - this.hv * 11) * h;
      this.hy = cl(this.hy + this.hv * h, -0.1, 0.2);
      this.rv += ((ro - this.roll) * 95 - this.rv * 11) * h;
      this.roll += this.rv * h;
      this.pv += ((pi - this.pitch) * 110 - this.pv * 11) * h;
      this.pitch = cl(this.pitch + this.pv * h, -0.14, 0.14);
    }
    spin(this.v, this.vf * dt, this.st);
    this.v.body.position.y = this.hy + Math.sin(U.time.value * 31) * 0.0016 * Math.min(1, s);
    this.pose();
  }
  sub(dt, thr, ste, hb) {
    const d = this.d,
      wet = (1 - U.wet.value * 0.28) * (this.off ? 0.82 : 1);
    this.hit = 0;
    const s = Math.abs(this.vf);
    const sm = d.steer / (1 + s * 0.062);
    this.st += (-ste * sm - this.st) * Math.min(1, dt * (ste ? 7 : 10));
    let a = 0;
    if (thr > 0) a = this.vf < -0.5 ? 14 : d.acc * (1 - Math.pow(Math.max(0, this.vf) / d.max, 1.6));
    else if (thr < 0) a = this.vf > 0.5 ? -15 * wet : -(this.vf > -7 ? d.acc * 0.7 : 0);
    else a = -Math.sign(this.vf) * Math.min(s / dt, 1.5 + s * 0.05);
    a *= thr ? Math.abs(thr) : 1;
    if (hb) a += -Math.sign(this.vf) * Math.min(s / dt, 8);
    if (this.off && s > 5) a -= Math.sign(this.vf) * (s - 5) * 0.32;
    const pf = this.vf;
    this.vf += a * dt;
    const grip = (hb ? 2.1 : d.grip) * wet,
      lim = ((hb ? 19 : thr < 0 && this.vf > 4 ? 12.5 : 15.5) * wet * (d.L > 5 ? 0.72 : 1)) / Math.max(4, s),
      yt = cl((this.vf * Math.tan(this.st)) / (d.L * 0.62), -lim, lim);
    this.yr += (yt * (hb ? 1.25 : 1) - this.yr) * Math.min(1, dt * 9);
    const dh = this.yr * dt;
    this.h += dh;
    // momentum stays where it was; the car turns under it
    const c = Math.cos(dh),
      q = Math.sin(dh),
      f = this.vf * c - this.vl * q,
      l = this.vf * q + this.vl * c;
    this.vf = f;
    this.vl = l * Math.exp(-grip * dt);
    this.skid =
      Math.abs(this.vl) > 1.6 || (hb && s > 4) ? Math.min(1, Math.abs(this.vl) / 5 + (hb ? 0.4 : 0)) : 0;
    const fx = Math.cos(this.h),
      fz = -Math.sin(this.h),
      rx = -fz,
      rz = fx;
    this.x += (fx * this.vf + rx * this.vl) * dt;
    this.z += (fz * this.vf + rz * this.vl) * dt;
    const r = d.W * 0.52,
      o = d.L / 2 - r;
    for (const k of d.L > 5 ? [1, 0.33, -0.33, -1] : [1, 0, -1]) {
      const p = { x: this.x + fx * o * k, z: this.z + fz * o * k },
        n = collide(p, r);
      if (n) {
        const px = p.x - (this.x + fx * o * k),
          pz = p.z - (this.z + fz * o * k);
        this.x += px;
        this.z += pz;
        let vx = fx * this.vf + rx * this.vl,
          vz = fz * this.vf + rz * this.vl;
        const vn = vx * n[0] + vz * n[1];
        if (vn < 0) {
          this.hit = Math.max(this.hit, -vn);
          vx -= n[0] * vn * 1.25;
          vz -= n[1] * vn * 1.25;
          const fr = 1 - Math.min(0.5, -vn * 0.02);
          this.vf = (vx * fx + vz * fz) * fr;
          this.vl = (vx * rx + vz * rz) * 0.6;
          this.h += k * (n[0] * rx + n[1] * rz) * -Math.min(0.07, -vn * 0.006);
        }
      }
    }
    this.acc = (this.vf - pf) / dt;
  }
  bump(o, dt) {
    // other vehicles, as three circles against three circles
    const f = [Math.cos(this.h), -Math.sin(this.h)],
      g = [Math.cos(o.h), -Math.sin(o.h)],
      R = this.W * 0.5 + o.W * 0.5;
    for (const k of [0.62, 0, -0.62])
      for (const j of o.L > 6 ? [0.8, 0.4, 0, -0.4, -0.8] : [0.6, 0, -0.6]) {
        const ax = this.x + ((f[0] * this.L) / 2) * k,
          az = this.z + ((f[1] * this.L) / 2) * k,
          bx = o.x + ((g[0] * o.L) / 2) * j,
          bz = o.z + ((g[1] * o.L) / 2) * j,
          dx = ax - bx,
          dz = az - bz,
          D = Math.hypot(dx, dz);
        if (D < R && D > 0.01) {
          const nx = dx / D,
            nz = dz / D,
            m = o.tram || o.L > 6 ? 1 : 0.65;
          this.x += nx * (R - D) * m;
          this.z += nz * (R - D) * m;
          const rx = -f[1],
            rz = f[0];
          let vx = f[0] * this.vf + rx * this.vl,
            vz = f[1] * this.vf + rz * this.vl;
          const os = o.sp ?? o.vf ?? 0,
            vn = (vx - g[0] * os) * nx + (vz - g[1] * os) * nz;
          if (vn < 0) {
            this.hit = Math.max(this.hit, -vn);
            vx -= nx * vn * 1.05 * m;
            vz -= nz * vn * 1.05 * m;
            this.vf = vx * f[0] + vz * f[1];
            this.vl = vx * rx + vz * rz;
            this.yr += cl(k * (nx * rx + nz * rz) * vn * 0.22, -1.6, 1.6);
            if (vn < -1.5) this.hv = (this.hv || 0) + Math.min(1, -vn * 0.08);
            if (!o.tram) {
              o.bump = 0.8;
              {
                const w = Math.min(5.5, -vn * 0.55) * (o.L > 6 ? 0.25 : 1);
                o.kx = (o.kx || 0) - nx * w;
                o.kz = (o.kz || 0) - nz * w;
                o.kr = cl((o.kr || 0) + j * (nx * g[1] - nz * g[0]) * vn * 0.16, -1.3, 1.3);
              }
              if (o.sp !== undefined) o.sp *= 0.3;
              if (o.vf !== undefined) o.vf *= 0.7;
            }
          }
          return;
        }
      }
  }
  dispose() {
    this.scene.remove(this.v);
  }
}
export class Player {
  constructor(G, ppl) {
    this.G = G;
    this.ppl = ppl;
    this.x = 0;
    this.z = 0;
    this.r = 0;
    this.v = 0;
    this.car = null;
    this.tram = null;
    this.cy = 0;
    this.cp = 0.16;
    this.cd = 6.2;
    this.free = 0;
    this.cam = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.fov = 58;
    this.shake = 0;
    this.view = 0;
  }
  dress(who) {
    if (this.b) this.ppl.remove(this.b);
    this.b = this.ppl.add(
      who == 'f'
        ? { k: 2, top: '#e8b23a', bot: '#b01e3c', skin: '#c08a60', s: 0.94 }
        : { k: 0, top: '#f2ecdc', bot: '#23304a', skin: '#b0764e', s: 1.01 },
    );
    this.who = who;
  }
  get pos() {
    return this.car || this.tram?.cars[0] || this;
  }
  enter(c) {
    this.car = c;
    this.b.vis = false;
    this.cy = 0;
    this.free = 0;
  }
  leave() {
    const c = this.car;
    if (!c) return;
    const p = { x: c.x + Math.sin(c.h) * -(c.W / 2 + 0.75) * 1, z: c.z + Math.cos(c.h) * -(c.W / 2 + 0.75) };
    let best = null;
    for (const s of [-1, 1]) {
      const q = {
          x: c.x - Math.sin(c.h) * -s * (c.W / 2 + 0.75),
          z: c.z + Math.cos(c.h) * s * (c.W / 2 + 0.75),
        },
        o = { ...q };
      collide(q, 0.35);
      const m = Math.hypot(q.x - o.x, q.z - o.z);
      if (!best || m < best[0]) best = [m, q];
    }
    this.x = best[1].x;
    this.z = best[1].z;
    c.vf *= 0.0;
    c.vl = 0;
    this.car = null;
    this.r = Math.atan2(Math.cos(c.h), -Math.sin(c.h));
    this.b.vis = true;
    this.cy = 0;
  }
  walk(dt, mx, mz, run) {
    const l = Math.hypot(mx, mz);
    let tv = 0;
    if (l > 0.1) {
      const yaw = this.yaw + Math.atan2(-mx, mz);
      const d = ang(yaw - this.r);
      this.r += d * Math.min(1, dt * 11);
      tv = run ? 6 : 2.1;
      tv *= Math.min(1, l);
    }
    this.v += (tv - this.v) * Math.min(1, dt * 9);
    const p = { x: this.x + Math.sin(this.r) * this.v * dt, z: this.z + Math.cos(this.r) * this.v * dt };
    collide(p, 0.32);
    this.x = p.x;
    this.z = p.z;
    const b = this.b;
    b.x = this.x;
    b.z = this.z;
    b.r = this.r;
    b.ph += this.v * dt * (this.v > 3 ? 2.9 : 4.4);
    b.amp += ((this.v > 0.15 ? Math.min(1.5, 0.6 + this.v * 0.17) : 0) - b.amp) * Math.min(1, dt * 9);
  }
  camera(cam, dt, lx, ly) {
    const c =
      this.car || (this.tram && { ...this.tram.cars[0], vf: this.tram.sp, d: { H: 3, L: 14 }, L: 14 });
    if (lx || ly) {
      this.cy -= lx;
      this.cp = cl(this.cp + ly, -0.12, 1.1);
      this.free = 2.4;
    }
    let tx, tz, ty, dist, yaw;
    if (c) {
      this.free -= dt;
      if (this.free < 0 && Math.abs(c.vf) > 2)
        ((this.cy += ang(0 - this.cy) * Math.min(1, dt * 2.6)),
          (this.cp += (0.17 - this.cp) * Math.min(1, dt * 2)));
      const base = Math.atan2(-Math.cos(c.h), Math.sin(c.h));
      const vyaw = base + (this.car ? cl(c.vl * 0.035, -0.3, 0.3) : 0);
      this.sy = this.sy === undefined ? vyaw : this.sy + ang(vyaw - this.sy) * Math.min(1, dt * 5.5);
      yaw = this.sy + this.cy;
      const sp = Math.abs(c.vf);
      dist = (this.view == 1 ? c.L * 0.5 + 7 : c.L * 0.5 + 3.7) + sp * 0.035;
      tx = c.x;
      tz = c.z;
      ty = c.d.H * 0.72 + 0.35;
      this.fov += (56 + Math.min(20, sp * 0.62) - this.fov) * Math.min(1, dt * 3);
    } else {
      this.sy = undefined;
      yaw = this.yaw = this.yaw ?? 0;
      if (lx) this.yaw -= lx;
      yaw = this.yaw + Math.PI;
      this.cy = 0;
      dist = 3.7;
      tx = this.x - Math.cos(this.yaw) * 0.45;
      tz = this.z + Math.sin(this.yaw) * 0.45;
      ty = 1.5;
      if (this.v > 1 && !lx) {
        const d = ang(this.r - this.yaw);
        if (Math.abs(d) < 2.2) this.yaw += d * Math.min(1, dt * 0.9);
      }
      this.fov += (58 - this.fov) * Math.min(1, dt * 4);
    }
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw),
      hd = dist * Math.cos(this.cp);
    const w = ray(tx, tz, dx, dz, hd + 0.5) - 0.45,
      d = Math.max(0.9, Math.min(hd, w));
    const Y = ty + Math.sin(this.cp) * dist + (hd - d) * 0.18;
    const k = dt ? 1 - Math.exp(-dt * (c ? 16 : 20)) : 1;
    const px = tx + dx * d,
      pz = tz + dz * d;
    if (!dt || this.cam.distanceToSquared({ x: px, y: Y, z: pz }) > 900) this.cam.set(px, Y, pz);
    else {
      this.cam.x += (px - this.cam.x) * k;
      this.cam.y += (Math.max(0.35, Y) - this.cam.y) * k;
      this.cam.z += (pz - this.cam.z) * k;
    }
    cam.position.copy(this.cam);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      const s = this.shake * 0.16;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
    }
    this.look.set(tx, ty, tz);
    if (c)
      this.look.addScaledVector(new THREE.Vector3(Math.cos(c.h), 0, -Math.sin(c.h)), 1.4 * Math.cos(this.cy));
    cam.lookAt(this.look);
    if (Math.abs(cam.fov - this.fov) > 0.05) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
