// Puts the match on screen: people, ball, cameras, slow motion and the reactions to every event.
import {
  ACESFilmicToneMapping, HalfFloatType, Matrix4, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Raycaster, RingGeometry, CircleGeometry, Group, LatheGeometry, MeshStandardMaterial, TorusGeometry, Shape, ShapeGeometry,
  Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, Plane, DoubleSide,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { AIM } from '../sim/delivery';
import { BOWLER, KEEPER, RUNUP, type Ev, type Match } from '../sim/match';
import { bestWay, LEAD } from '../sim/shot';
import { edge, PITCH } from '../sim/world';
import { Fx } from './fx';
import type { Face, Who } from '../face';
import { ball as ballGeo, merge, paint, ring } from './geo';
import { Actor, batMesh, CAST, damp, Limbs, type Anim } from './people';
import { makeStage, ripple, std, SUN, type Stage } from './stage';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** who stands where in the lobby ring, nearest the camera first (batters 0 and 1, then the crew) */
const SPOTS = [0, 1, 7, 2, 6, 3, 5, 4];
const ease = (k: number) => k * k * (3 - 2 * k);

export class View {
  renderer: WebGLRenderer; scene = new Scene(); cam = new PerspectiveCamera(56, 9 / 16, 0.1, 500);
  stage: Stage; fx: Fx;
  private composer: EffectComposer; private bloom: UnrealBloomPass; private limbs: Limbs;
  private batters: Actor[]; private crew: Actor[]; /** the same people in their usual order: a friend's face stays with its body, also when the two swap places for a catch */ private cast: Actor[]; private bats: Mesh[]; private batPos = [V(), V()]; private batDir = [V(0, -1, 0), V(0, -1, 0)];
  /** in a match between friends: the third batter, watching from the side */
  private bench: Actor;
  private ball: Mesh; ballPos = V(); private ballSq = 0; private blob: Mesh;
  private marker = new Group(); private cue = new Group(); private cueRing: Mesh; private cueDot: Mesh; /** which way to swipe */ private cueWay = new Group(); aim = { x: 0.1, z: -5, show: false };
  private camPos = V(0, 9, 14); private camLook = V(0, 1, -12); private fov = 56; private shake = 0; private view: 'bat' | 'bowl' | 'follow' | 'back' | 'menu' | 'face' | 'catch' | 'race' = 'menu';
  /** seconds of slow motion left, and how slow */
  private slow = 0; private slowK = 1; private stop = 0;
  time = 0; showCue = true; showBounce = true; private w = 0; private h = 0; private dpr = 1; private slowFrames = 0; private fastFrames = 0; private lite = false; calm = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    const s = this.scene; this.stage = makeStage(s, r); this.fx = new Fx(s, this.stage); this.limbs = new Limbs(s);
    this.batters = [new Actor(s, CAST.bunty), new Actor(s, CAST.pinky)];
    this.crew = ['aunty', 'uncle', 'dadaji', 'chintu', 'boss', 'didi'].map(k => new Actor(s, CAST[k])); this.cast = [...this.crew];
    this.bench = new Actor(s, CAST.bunty); this.bench.root.visible = false;
    this.bats = [batMesh(), batMesh()]; s.add(...this.bats);
    // a tennis ball with electrical tape round it
    this.ball = new Mesh(merge([paint(ballGeo(0.095, 26, 18), '#e2ff3d'), paint(ring(0.0935, 0.0085), '#ff3b5c'), paint(ring(0.0935, 0.0085), '#ff3b5c', { rot: [0, Math.PI / 2, 0] })]), std({ roughness: 0.5, emissive: '#b8e000', emissiveIntensity: 0.22 }));
    this.ball.castShadow = true; s.add(this.ball);
    this.blob = new Mesh(new CircleGeometry(1, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#2b1230', transparent: true, opacity: 0.35, depthWrite: false })); this.blob.renderOrder = 3; s.add(this.blob);
    const flat = (g: RingGeometry | CircleGeometry, c: string, o: number) => { const m = new Mesh(g.rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })); m.renderOrder = 4; return m; };
    this.marker.add(flat(new RingGeometry(0.3, 0.4, 40), '#ff2f5e', 0.95), flat(new RingGeometry(0.12, 0.2, 30), '#ffffff', 0.95), flat(new CircleGeometry(0.08, 20), '#ff2f5e', 1)); s.add(this.marker);
    this.cueRing = new Mesh(new RingGeometry(0.94, 1, 64), new MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, side: DoubleSide })); this.cueDot = new Mesh(new RingGeometry(0.2, 0.235, 44), new MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, side: DoubleSide }));
    this.cueRing.renderOrder = this.cueDot.renderOrder = 10; this.cue.add(this.cueRing, this.cueDot, this.cueWay); s.add(this.cue);
    { const gold = new MeshStandardMaterial({ color: '#ffc21f', roughness: 0.22, metalness: 0.45, emissive: '#a35a00', emissiveIntensity: 0.35 }), P = [[0, 0], [0.24, 0], [0.24, 0.05], [0.1, 0.1], [0.06, 0.2], [0.07, 0.3], [0.2, 0.38], [0.31, 0.55], [0.35, 0.82], [0.38, 0.85], [0.33, 0.85], [0.28, 0.58], [0, 0.42]].map(([x, y]) => new Vector2(x, y));
      const cup = new Mesh(new LatheGeometry(P, 40), gold); gold.side = DoubleSide; this.trophy.add(cup); for (const x of [-1, 1]) { const h = new Mesh(new TorusGeometry(0.14, 0.032, 10, 28), gold); h.position.set(x * 0.4, 0.64, 0); h.scale.set(1, 1.25, 1); this.trophy.add(h); } this.trophy.traverse(o => { o.castShadow = true; }); this.trophy.visible = false; s.add(this.trophy); }
    const arrow = (g: number) => { const a = new Shape(); a.moveTo(-0.055 - g, 0.29 - g); a.lineTo(0.055 + g, 0.29 - g); a.lineTo(0.055 + g, 0.5 - g); a.lineTo(0.17 + g * 2.2, 0.5 - g); a.lineTo(0, 0.72 + g * 1.7); a.lineTo(-0.17 - g * 2.2, 0.5 - g); a.lineTo(-0.055 - g, 0.5 - g); a.closePath(); return new ShapeGeometry(a); };
    for (const [g, c, o] of [[0.028, '#4a2140', 11], [0, '#ffd23f', 12]] as const) { const a = new Mesh(arrow(g), new MeshBasicMaterial({ color: c, transparent: true, depthTest: false, toneMapped: false, side: DoubleSide })); a.renderOrder = o; this.cueWay.add(a); }

    this.composer = new EffectComposer(r, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(s, this.cam));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.22, 0.65, 1.0); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.3,0.59,0.11));
        c = mix(vec3(l), c, 1.22); c = mix(c, c*c*(3.0-2.0*c), 0.28); c += vec3(0.018,0.0,0.03) * (1.0 - l); vec2 d = vUv - 0.5; c *= 1.0 - dot(d, d) * 0.3; gl_FragColor = vec4(c, 1.0); }` }));
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    if (import.meta.env.DEV || location.hostname === 'localhost') (globalThis as any).__view = this;
  }
  resize(w: number, h: number) { this.w = w; this.h = h; this.cam.aspect = w / h; this.applySize(); }
  private applySize() { this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.w, this.h, false); this.composer.setPixelRatio(this.dpr); this.composer.setSize(this.w, this.h); }
  /** Keep it smooth: drop resolution (then glow) on phones that can't hold the frame rate, win it back if they can. */
  tune(dt: number) {
    if (dt > 0.1) return;
    if (dt > 0.0215) this.slowFrames++; else this.fastFrames++;
    if (this.slowFrames + this.fastFrames < 90) return;
    const bad = this.slowFrames > 40; this.slowFrames = this.fastFrames = 0;
    if (!bad) return;
    if (this.dpr > 1.05) { this.dpr = Math.max(1, this.dpr - 0.3); this.applySize(); }
    else if (!this.lite) { this.lite = true; this.bloom.enabled = false; this.renderer.shadowMap.autoUpdate = true; this.stage.sun.shadow.mapSize.set(1024, 1024); this.stage.sun.shadow.map?.dispose(); this.stage.sun.shadow.map = null; }
    else if (this.dpr > 0.75) { this.dpr = 0.75; this.applySize(); }
  }

  /** Where on the pitch a finger points (screen pixels inside the canvas). */
  pick(x: number, y: number) {
    const rc = new Raycaster(); rc.setFromCamera(new Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.cam);
    const p = rc.ray.intersectPlane(new Plane(V(0, 1, 0), 0), V()); if (!p) return;
    this.aim.x = Math.max(-AIM.x, Math.min(AIM.x, p.x)); this.aim.z = Math.max(AIM.far, Math.min(AIM.near, p.z));
  }
  /** A world point in canvas pixels, or null when it's behind the camera. */
  project(p: { x: number; y: number; z: number }) {
    const v = V(p.x, p.y, p.z).project(this.cam); return v.z > 1 ? null : { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h };
  }
  headOf(who: 'bowler' | 'keeper' | 'striker' | number, m: Match) { const a = who === 'bowler' ? this.crew[BOWLER] : who === 'keeper' ? this.crew[KEEPER] : who === 'striker' ? this.batters[m.striker] : this.crew[who]; return V(a.pos.x, 1.85, a.pos.z); }

  /** Real time in, match time out: slow motion lives here. */
  warp(dt: number) {
    if (this.stop > 0) { this.stop -= dt; return dt * 0.02; }
    if (this.slow > 0) { this.slow -= dt; return dt * lerp(1, this.slowK, Math.min(1, this.slow / 0.25)); }
    return dt;
  }
  private slowmo(k: number, s: number, stop = 0) { this.slowK = k; this.slow = s; this.stop = stop; }
  private kick(a: number) { if (!this.calm) this.shake = Math.max(this.shake, a); }

  faces: Record<Who, Face | null> = { you: null, partner: null };
  /** faces of the people in the room, by player id; the players standing on the roof while the lobby is open */
  friends = new Map<string, Face>(); gang: string[] | null = null; private who = new Map<string, Actor>();
  /** just above a player's head, in canvas pixels */
  above(id: string) { const a = this.who.get(id); return a && this.view !== 'face' ? this.project({ x: a.pos.x, y: 1.95, z: a.pos.z }) : null; }
  /** the cup is won: dancing under the trophy */
  party = false; private trophy = new Group(); private popT = 0;
  /** A face being tried on: shown big, turning, without the pot. */
  trying: Face | null = null;
  /** Your side wears the selfies: both batters while you bat, the bowler while you bowl. */
  private wear(m: Match | null) {
    if (m?.seats && !this.trying) { // friends: every player's own head, on whoever they are this ball
      const F = (id?: string) => (id && this.friends.get(id)) || null; this.who.clear();
      const put = (a: Actor, id: string | undefined) => { if (id) this.who.set(id, a); return a.setFace(F(id)); };
      this.bench.root.visible = m.waiting.length > 1; if (m.waiting[1]) this.who.set(m.waiting[1], this.bench);
      // building a head takes a moment, so one per frame
      void (put(this.batters[0], m.batter) || put(this.cast[BOWLER], m.bowler) || put(this.batters[1], m.waiting[0]) || put(this.cast[2], m.others[0]) || put(this.cast[3], m.others[1]) || (m.waiting[1] && this.bench.setFace(F(m.waiting[1]))) || this.cast[KEEPER].setFace(null) || this.cast[4].setFace(null) || this.cast[5].setFace(null));
      return;
    }
    this.bench.root.visible = false;
    if (!m && this.gang && !this.trying) { const all = [...this.batters, ...this.cast]; this.who.clear(); let did = false; SPOTS.forEach((n, i) => { const id = this.gang![i]; if (id) this.who.set(id, all[n]); if (!did) did = all[n].setFace((id && this.friends.get(id)) || null); }); return; }
    for (const a of this.cast) if (a !== this.cast[BOWLER]) a.setFace(null);
    const bat = !m || m.userBats; this.batters[0].setFace(this.trying ?? (bat ? this.faces.you : null), !this.trying); this.batters[1].setFace(bat ? this.faces.partner : null); this.cast[BOWLER].setFace(bat ? null : this.faces.you);
  }
  /** The hero of the moment, for a close-up once the ball is dead: your striker, or you as the bowler. */
  private hero(m: Match): Actor | null {
    if (m.phase !== 'dead' || (m.stranded && m.userBats)) return null; const x = m.log[m.log.length - 1];
    if (m.userBats) return (x === '6' && m.pt > 2.0) || (x === 'W' && m.pt > 1.5) ? this.batters[m.striker] : null;
    return x === 'W' && m.pt > 1.5 ? this.crew[m.grab?.caught ? m.grab.f : BOWLER] : null;
  }

  begin(m: Match) { this.crew = [...this.cast]; this.fx.tidy(); this.fx.clearTrail(); this.view = 'menu'; void m; }

  on(e: Ev, m: Match) {
    const fx = this.fx, st = this.stage;
    switch (e.k) {
      case 'next': this.crew = [...this.cast]; fx.tidy(); fx.clearTrail(); fx.color('#ffffff'); st.settle(); break;
      case 'release': fx.color(e.d.type === 'spin' ? '#7df9ff' : '#ffffff'); break;
      case 'bounce': fx.puff(e.p, 7, 0.07 + e.speed * 0.012, '#fff0d8'); ripple(e.p.x, e.p.z, Math.min(0.16, e.speed * 0.014)); this.ballSq = Math.min(1, e.speed / 9); if (m.phase === 'flight') fx.shock({ ...e.p, y: 0.05 }, 0.7, true, '#ffffff', 0.35); break;
      case 'hit': {
        this.ballSq = 1; this.batters[m.striker].squash = 0.6;
        if (e.block) { fx.puff(e.p, 5, 0.06, '#ffffff'); break; }
        const c = e.c;
        if (c.perfect) { this.slowmo(0.22, 0.6, 0.09); fx.color('#ffd23f', true); fx.shock(e.p, 2.5, false, '#fff2b0', 0.6); fx.shock(e.p, 1.8, false, '#ff8fab', 0.45); fx.shock({ ...e.p, y: 0.06 }, 7, true, '#ffd23f', 0.8); fx.confetti(e.p, 34, 3.4); ripple(e.p.x, e.p.z, 0.3); this.kick(0.32); st.cheer(0.5); }
        else if (c.q > 0.55) { this.stop = 0.045; fx.color('#fff3a8'); fx.shock(e.p, 1.7, false); ripple(e.p.x, e.p.z, 0.15); this.kick(0.15); }
        else { fx.color(c.edge ? '#ff8fab' : '#ffffff'); fx.puff(e.p, 5, 0.08); }
        st.scare();
        const back = Math.cos(c.angle) < -0.1;
        if (!m.userBats && !back) { this.camPos.set(1.2, 4.2, 6.5); this.camLook.set(0, 1, -9); } // cut, like on TV
        if (m.userBats && back) { this.camPos.set(-1, 5, -9.5); this.camLook.set(0, 1, 2); }
        this.view = back ? 'back' : 'follow';
        break;
      }
      case 'skyer': { // whoever has to catch it runs under it in person
        const o = m.others.indexOf(e.who), c = o < 0 ? BOWLER : 2 + o; if (c !== e.f) { const a = this.crew[c]; this.crew[c] = this.crew[e.f]; this.crew[e.f] = a; const f = m.fielders[e.f], g = m.fielders[c]; a.place(f.x, f.z, 0); this.crew[c].place(g.x, g.z, 0); }
        break;
      }
      case 'wall': fx.puff(e.p, 9, 0.16, '#ffffff', 2); fx.shock(e.p, 1.6, false); ripple(e.p.x, e.p.z, 0.3); this.kick(0.12); break;
      case 'four': st.cheer(0.7); fx.confetti({ ...m.ball.p, y: 1 }, 50, 4); break;
      case 'six': st.cheer(1.2); for (const s of [-1, 1]) fx.confetti({ x: s * 3 + m.ball.p.x * 0.8, y: 1, z: m.ball.p.z * 0.85 }, 45, 6); break;
      case 'building': fx.puff(e.p, 8, 0.35, '#fff0e0', 3); if (e.speed > 5) { const w = st.smash(e.i, e.p, e.n); if (w) { fx.glass(w, e.n); this.slowmo(0.3, 0.7); this.kick(0.25); this.onSmash?.(w); } } break;
      case 'pickup': fx.puff({ ...m.ball.p, y: 0.05 }, 4, 0.12); break;
      case 'drop': if (this.view === 'catch') { this.view = 'follow'; this.snap = true; } fx.puff({ ...m.ball.p, y: 0.05 }, 9, 0.22); this.crew[e.f].squash = 1; break;
      case 'out': st.cheer(0.9); this.kick(0.28); if (e.how !== 'caught') { this.slowmo(0.25, 1.0, 0.07); fx.timber(0, m.ball.v); fx.shock({ x: 0, y: 0.5, z: 0 }, 2.4, false, '#ffd23f'); ripple(0, 0, 0.3); } else { this.slowmo(0.4, 0.5); fx.confetti({ ...m.ball.p, y: 1.8 }, 40, 3.5); } break;
    }
  }
  onSmash?: (p: Vector3) => void;

  update(dt: number, m: Match | null, simDt: number) {
    this.time += dt; const t = this.time, sd = Math.min(simDt, 0.05);
    this.trophy.visible = this.party; if (this.party) { this.trophy.position.set(0, 2.2 + Math.sin(t * 4.7) * 0.07, -5.3); this.trophy.rotation.y = t * 1.3; if ((this.popT -= dt) < 0) { this.popT = 0.55; const x = Math.random() * 5 - 2.5; this.fx.confetti({ x, y: 2.6, z: -6 }, 26, 3.6); } }
    this.wear(m); if (m) this.people(m, sd, t); else this.idle(sd, t);
    this.stage.update(sd, t);
    const live = !!m && (m.phase === 'flight' || m.phase === 'live' || m.phase === 'dead') && m.holder < 0;
    // ball
    const b = this.ball; b.visible = !!m; this.ballSq = damp(this.ballSq, 0, 14, dt);
    if (m) {
      if (m.phase === 'ready' || m.phase === 'runup' || m.phase === 'break' || m.phase === 'over') this.ballPos.copy(this.crew[BOWLER].pos).add(V(0.3, 0.75, 0.1));
      else this.ballPos.set(m.ball.p.x, m.ball.p.y + 0.035, m.ball.p.z);
      b.visible = m.phase !== 'ready' && m.phase !== 'runup' && m.phase !== 'break' && m.phase !== 'over';
      b.position.copy(this.ballPos); const v = m.ball.v, sp = Math.hypot(v.x, v.y, v.z), far = Math.min(2.1, Math.max(1, this.cam.position.distanceTo(b.position) / 15));
      b.rotation.x += sp * sd * 2.2; b.rotation.y += sd * 5; const q = 1 - this.ballSq * 0.42; b.scale.set(far / Math.sqrt(q), far * q, far / Math.sqrt(q));
      const inside = edge(b.position.x, b.position.z).d < 0; this.blob.visible = b.visible && inside; const hh = Math.max(0, b.position.y); this.blob.position.set(b.position.x, 0.045, b.position.z); this.blob.scale.setScalar(0.1 * far + hh * 0.028); (this.blob.material as MeshBasicMaterial).opacity = 0.5 / (1 + hh * 0.35);
    } else this.blob.visible = false;
    this.camera(dt, m); this.cues(m, t);
    this.fx.update(sd, t, this.cam, this.ballPos, live);
    // the shadow follows the action
    const f = m && (m.phase === 'live' || m.phase === 'dead') ? this.ballPos : this.camLook, s = this.stage.sun, g = 2;
    const fx = Math.round(Math.max(-18, Math.min(18, f.x)) / g) * g, fz = Math.round(Math.max(-34, Math.min(8, f.z)) / g) * g;
    s.target.position.set(fx, 0, fz); s.position.copy(s.target.position).addScaledVector(SUN, 42);
    this.composer.render();
  }

  // ---------------------------------------------------------------- people
  private idle(dt: number, t: number) {
    const all = [...this.batters, ...this.cast]; this.limbs.begin();
    all.forEach((a, i) => { const an = (i / all.length) * 6.283; a.pos.set(Math.sin(an) * 2.7, 0, -8 + Math.cos(an) * 2.7); a.yaw = an; a.spin = 0; a.play('dance'); a.look.copy(this.cam.position);
      if (this.trying) { if (i) a.pos.z -= 5; else { a.pos.set(0, 0, -5); a.play(t % 5 < 3.4 ? 'idle' : 'dance'); a.yaw = Math.sin(t * 0.9) * 0.95; a.look.set(Math.sin(a.yaw) * 9, 1.25, -5 + Math.cos(a.yaw) * 9); } }
      a.update(dt, t, this.limbs); });
    this.bats.forEach((b, i) => { b.position.set(i ? 1.1 : -1.1, 0.95, -8); b.rotation.set(0, t, i ? 0.3 : -0.3); }); this.limbs.end();
  }
  private people(m: Match, dt: number, t: number) {
    const L = this.limbs, bp = this.ballPos; L.begin();
    const out = m.phase === 'dead' && m.log[m.log.length - 1] === 'W', big = m.phase === 'dead' && /^[46]$/.test(m.log[m.log.length - 1] ?? '');
    m.fielders.forEach((f, i) => {
      const a = this.crew[i]; a.stare = false; const moved = Math.hypot(f.x - a.pos.x, f.z - a.pos.z); if (moved > 3) a.place(f.x, f.z, 0); a.pos.set(f.x, 0, f.z); a.look.copy(bp);
      let an: Anim = 'ready', face = Math.atan2(-f.x, -8 - f.z);
      if (i === KEEPER) { face = Math.atan2(-f.x, -12 - f.z); }
      if (i === BOWLER) { an = 'idle'; face = 0; a.stare = m.phase === 'ready' || m.phase === 'runup'; if (a.stare) { const d = m.phase === 'runup' && m.delivery ? m.delivery : m.mine && !m.userBats ? this.aim : { x: 0.1, z: -5 }; a.look.set(d.x, 0, d.z); /* at the spot they mean to hit */ } if (m.phase === 'runup' || m.phase === 'flight') { an = 'bowl'; a.bowlT = m.phase === 'runup' ? m.pt - RUNUP : m.ft; if (m.phase === 'flight' && m.ft > 0.4) an = 'ready'; } if (m.phase === 'ready' && m.pt < 0.8) an = 'idle'; }
      if (f.act === 'chase') { an = 'run'; face = Math.atan2(f.tx - f.x, f.tz - f.z); if (Math.hypot(f.tx - f.x, f.tz - f.z) < f.reach * 0.6) { an = 'ready'; face = Math.atan2(bp.x - f.x, bp.z - f.z); if (bp.y > 1.4) an = 'catch'; if (an === 'catch' && a.t > 0.6) a.t = 0.3; } }
      else if (f.act === 'pick' || f.act === 'throw' || f.act === 'catch' || f.act === 'fall') { an = f.act; const k = m.fielders[KEEPER]; if (f.act === 'throw') face = Math.atan2(k.x - f.x, k.z - f.z); else if (f.act !== 'catch') face = a.yaw; else face = Math.atan2(-f.x, -f.z); if (f.act === 'throw' && f.actT > 0.6) an = 'idle'; }
      else if (out) an = m.pt > 0.25 + (i % 3) * 0.1 ? 'dance' : an; else if (big && m.pt > 0.3) an = 'sad';
      if (m && this.hero(m) === a) { a.look.copy(this.cam.position); face = 0; }
      a.play(an); a.yaw += Math.atan2(Math.sin(face - a.yaw), Math.cos(face - a.yaw)) * (1 - Math.exp(-14 * dt)); a.update(dt, t, L);
    });
    // batters: the striker plays, both run
    this.batters.forEach((a, i) => {
      const on = m.striker === i, end = on ? 0 : 1, k = ease(m.running), run = m.running > 0, lane = on ? -0.95 : 1.15;
      const home = end ? V(1.25, 0, -PITCH + 0.9) : V(m.batterX, 0, -1.35);
      if (run) { if (m.stranded) a.squash = 0; const z = lerp(end ? -PITCH + 0.6 : -0.9, end ? -0.9 : -PITCH + 0.6, k); a.pos.set(lane, 0, z); a.play(!m.stranded ? 'run' : end && m.pt < 0.95 ? 'fall' : 'sad'); a.yaw = end ? 0 : Math.PI; a.spin = damp(a.spin, 0, 12, dt); a.look.set(lane, 1, end ? 5 : -30); }
      else {
        const far = a.pos.distanceTo(home); if (far > 4) a.place(home.x, home.z, 0); a.pos.x = damp(a.pos.x, home.x, 12, dt); a.pos.z = damp(a.pos.z, home.z, 12, dt); a.look.copy(bp);
        if (on) { a.play(out && m.pt > 0.5 ? 'sad' : big && m.pt > 0.7 ? 'dance' : 'bat'); a.yaw = Math.PI / 2 + 0.25; if (this.hero(m) === a) { a.look.copy(this.cam.position); a.spin = 0; a.yaw = -0.6; /* into the sun */ } } else { a.play(big ? 'dance' : 'idle'); a.yaw = 0; a.spin = 0; }
      }
      this.batSwing(m, a, i, on && !run && a.anim === 'bat', dt); a.update(dt, t, L);
    });
    if (this.bench.root.visible) { const a = this.bench; a.pos.set(-4.6, 0, -4.5); a.yaw = Math.PI / 2; a.look.copy(bp); a.play(big ? 'dance' : out ? 'sad' : 'idle'); a.update(dt, t, L); }
    L.end();
  }
  /** The swing: stance, back-lift, through the ball, and a big round follow-through. */
  private batSwing(m: Match, a: Actor, i: number, playing: boolean, dt: number) {
    const bat = this.bats[i], gp = this.batPos[i], gd = this.batDir[i], w = V(), d = V(); let k = 16, face = V(0, 0, -1);
    const x = a.pos.x, z = a.pos.z, sw = m.swing;
    if (!playing) { // carried in one hand
      const c = Math.cos(a.yaw), s = Math.sin(a.yaw), run = a.anim === 'run'; a.gripR = a.gripL = null;
      if (a.anim === 'dance') { w.set(x + 0.4 * c, 1.45 + Math.sin(this.time * 9.5) * 0.24, z - 0.4 * s); d.set(0.2, 1, 0); } else { w.set(x + 0.34 * c, 0.66, z - 0.34 * s); d.set(s * (run ? 0.9 : 0.35), -0.7, c * (run ? 0.9 : 0.35)); }
      d.normalize(); k = 22; a.lean = 0; a.spin = damp(a.spin, 0, 8, dt);
    } else {
      w.set(x + 0.42, 0.78 + Math.sin(this.time * 5) * 0.012, z + 0.04); d.set(0.16, -1, 0.12); a.lean = damp(a.lean, 0, 10, dt); // tap, tap
      let spin = 0;
      if (m.phase === 'runup' && m.pt > 0.7 || m.phase === 'flight') { w.set(x + 0.3, 1.02, z + 0.3); d.set(0.05, 0.75, 0.75); k = 12; }
      if (sw) {
        const T = m.phase === 'flight' ? m.ft : sw.tHit + (m.contact ? m.hitT : 0) + (m.phase === 'dead' && !m.contact ? m.pt + 0.2 : m.phase === 'dead' ? m.pt : 0) + (m.phase === 'live' && !m.contact ? m.hitT + 0.2 : 0), u = (T - sw.t0) / Math.max(0.03, sw.tHit - sw.t0), after = T - sw.tHit;
        const an = sw.input.angle, cross = sw.input.kind === 'block' ? 0 : Math.min(1, Math.max(0, (Math.abs(an) - 0.5) / 0.7)), dirX = Math.sin(an), dirZ = -Math.cos(an);
        const hd = V(0.12, -1, -0.12).lerp(V(0.95, -0.12, -0.25), cross).normalize(), hg = V(sw.p.x, sw.p.y, sw.p.z).addScaledVector(hd, -0.62);
        face.set(dirX, 0, dirZ);
        if (after <= 0) { const e = u * u; w.lerp(hg, e); d.lerp(hd, e).normalize(); k = 90; a.lean = 0.12 * e; }
        else if (sw.input.kind === 'block') { w.copy(hg); d.copy(hd); k = 40; a.lean = 0.2; }
        else {
          const f = Math.min(1, after / 0.3), side = dirX >= 0 ? 1 : -1, wild = !m.contact ? 1 : 0;
          // round and up over the shoulder; a clean miss carries the batter all the way round
          w.copy(hg).lerp(V(x + 0.1 - 0.2 * side, 1.42, z - 0.3), Math.sin((f * Math.PI) / 2)); const h2 = V(dirX * 0.6 - 0.25, 0.75, dirZ * 0.5 - 0.1).normalize(), mid = V(dirX * 0.7, 0.05, dirZ * 0.9).normalize();
          if (f < 0.5) d.copy(hd).lerp(mid, f * 2).normalize(); else d.copy(mid).lerp(h2, f * 2 - 1).normalize(); k = 60;
          spin = (wild ? Math.PI * 2 * ease(Math.min(1, after / 0.7)) : f * 0.75); a.lean = -0.1 * f;
          if (wild) { const r = V(w.x - x, 0, w.z - z).applyAxisAngle(V(0, 1, 0), spin); w.set(x + r.x, w.y, z + r.z); d.applyAxisAngle(V(0, 1, 0), spin); if (after > 0.7) spin = 0; }
          if (after > 1.5) { w.set(x + 0.42, 0.78, z + 0.04); d.set(0.16, -1, 0.12); spin = 0; k = 8; a.lean = 0; }
        }
      }
      a.spin = spin === 0 && a.spin > 3 ? 0 : damp(a.spin, spin, 40, dt); d.normalize();
    }
    gp.x = damp(gp.x, w.x, k, dt); gp.y = damp(gp.y, w.y, k, dt); gp.z = damp(gp.z, w.z, k, dt); gd.lerp(d, 1 - Math.exp(-k * dt)); if (gd.lengthSq() < 0.05) gd.copy(d); gd.normalize();
    // blade along -y, face towards the shot
    const y = gd.clone().negate(), zAx = face.addScaledVector(y, -face.dot(y)); if (zAx.lengthSq() < 1e-3) zAx.set(1, 0, 0).addScaledVector(y, -y.x); zAx.normalize(); const xAx = V().crossVectors(y, zAx);
    bat.position.copy(gp); bat.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(xAx, y, zAx));
    if (playing) { (a.gripL ??= V()).copy(gp); (a.gripR ??= V()).copy(gp).addScaledVector(gd, 0.14); }
  }

  // ---------------------------------------------------------------- helpers on the pitch
  private cues(m: Match | null, t: number) {
    this.marker.visible = this.cue.visible = false; if (!m) return;
    if (m.phase === 'ready' && !m.userBats && m.mine) { this.marker.visible = true; this.marker.position.set(this.aim.x, 0.06, this.aim.z); this.marker.scale.setScalar(1.35 + Math.sin(t * 6) * 0.1); }
    const G = m.grab;
    if (G && m.catching) { // the same ring as for batting, over the hands
      const f = m.fielders[G.f], left = G.t - m.hitT; if (this.view !== 'catch') return;
      this.cue.visible = true; this.cueWay.visible = false; this.cue.position.set(f.x, 2.05, f.z).lerp(this.cam.position, 0.12); this.cue.quaternion.copy(this.cam.quaternion); const good = Math.abs(left) < G.window * 0.6; this.cueRing.scale.setScalar(Math.min(1, 0.235 + Math.max(0, left) * 1.15));
      for (const o of [this.cueRing, this.cueDot]) { const mm = o.material as MeshBasicMaterial; mm.color.set(good ? '#4dff88' : '#ffffff'); mm.opacity = 0.95; }
      return;
    }
    if (m.phase !== 'flight' || !m.read) return;
    const r = m.read;
    if (m.ball.bounces === 0 && (this.showBounce || !m.userBats)) { this.marker.visible = true; this.marker.position.set(r.bounceX, 0.06, r.bounceZ); this.marker.scale.setScalar(0.75); }
    if (!m.userBats || !m.mine || !this.showCue || m.swing) return;
    // the ring closes on the spot where the ball will be: swipe when it shuts
    const left = r.t - LEAD - m.ft, w = m.lv.bat; if (left < -w.window * 0.7) return;
    this.cue.visible = true; this.cueWay.visible = true; this.cueWay.rotation.z = -bestWay(r); this.cue.position.set(r.x, r.y, -1.6); this.cue.quaternion.copy(this.cam.quaternion);
    const good = Math.abs(left) < w.window * 0.6; this.cueRing.scale.setScalar(Math.min(1, 0.235 + Math.max(0, left) * 1.9));
    for (const o of [this.cueRing, this.cueDot]) { const mm = o.material as MeshBasicMaterial; mm.color.set(good ? '#4dff88' : '#ffffff'); mm.opacity = Math.min(1, 0.35 + (1 - Math.min(1, left)) * 0.6); }
  }

  // ---------------------------------------------------------------- cameras
  private camera(dt: number, m: Match | null) {
    const p = V(), l = V(); let k = 4, fov = 56; const bp = this.ballPos;
    if (!m || m.phase === 'break' || m.phase === 'over') { const a = this.time * 0.13; p.set(Math.sin(a) * 2.2, 2.6, 2.6); l.set(0, 0.35, -8); if (m) p.set(Math.sin(a) * 3, 5, 9); k = 2.2; fov = 52; if (!m && (this.gang || this.party)) { p.set(Math.sin(a) * 0.6, 2.5, 2.4); l.set(0, -2.2, -8); } if (this.trying) { p.set(0, 1.42, -2.55); l.set(0, 0.98, -5); k = 6; fov = 46; } this.view = 'menu'; }
    else {
      if (m.phase === 'ready' || m.phase === 'runup') { const was = this.view; this.view = m.userBats ? 'bat' : 'bowl'; if (was !== this.view && was !== 'menu') this.snap = true; }
      if (this.view === 'bat') { p.set(0.42, 2.45, 4.5); l.set(0.12, 0.62, -8); k = 5; if (m.phase === 'flight') { l.x += Math.max(-0.4, Math.min(0.4, bp.x * 0.3)); } }
      if (this.view === 'bowl') { const b = m.fielders[BOWLER]; const go = m.phase === 'ready' ? 0 : Math.min(1, (b.z - b.hz) / 6.4); p.set(-0.75, lerp(3.5, 3.2, go), lerp(-27.4, -22.5, go)); l.set(0.05, lerp(-0.4, 0.3, go), -4); k = 6; fov = 50; }
      const G = m.grab; // a high ball: cut to the one waiting under it
      if (G && G.caught === undefined && m.phase === 'live' && this.view !== 'catch' && G.t - m.hitT < 1.05) { this.view = 'catch'; this.snap = true; }
      if (m.thrown?.stumps && this.view !== 'race') { this.view = 'race'; this.snap = true; } // who gets there first?
      const hero = this.hero(m);
      if (hero) { // cut to their face
        if (this.view !== 'face') { this.view = 'face'; this.snap = true; }
        const y = this.batters.includes(hero) ? -0.6 : 0, d = 2.9 - Math.min(0.5, (m.pt - 1.5) * 0.25);
        p.set(hero.pos.x + Math.sin(y - 0.25) * d, 1.45, hero.pos.z + Math.cos(y - 0.25) * d); l.set(hero.pos.x, 1.5, hero.pos.z); k = 12; fov = 48;
      }
      else if (this.view === 'race') { p.set(0.4, 2.15, 4.9); l.set(0.2, 0.5, -5); k = 5; fov = 54; }
      else if (this.view === 'catch' && G) {
        const f = m.fielders[G.f], n = Math.hypot(f.x, f.z + 8) || 1; p.set(f.x - (f.x / n) * 5.4, 1.75, f.z - ((f.z + 8) / n) * 5.4); l.set(f.x, 1.95, f.z); k = 8; fov = 52;
      }
      else if (this.view !== 'bat' && this.view !== 'bowl') {
        const away = Math.hypot(bp.x, bp.z), over = m.phase === 'dead' && edge(bp.x, bp.z).d > 0;
        if (this.view === 'follow') p.set(bp.x * 0.42 + 0.3, 4 + Math.min(5, away * 0.12) + bp.y * 0.08, Math.max(-24, bp.z * 0.5) + 6.5); else p.set(bp.x * 0.35 - 1, 6, -10.5);
        const e = edge(p.x, p.z); if (e.d > -1.5) { p.x -= e.nx * (e.d + 1.5); p.z -= e.nz * (e.d + 1.5); }
        l.copy(bp); l.y = Math.max(0.6, bp.y * 0.92); k = 3.2; fov = over ? 38 : lerp(58, 46, Math.min(1, away / 40));
      }
    }
    if (this.snap) { this.snap = false; this.camPos.copy(p); this.camLook.copy(l); }
    const a = 1 - Math.exp(-k * dt), b = 1 - Math.exp(-(this.view === 'follow' || this.view === 'back' ? 9 : k) * dt);
    this.camPos.lerp(p, a); this.camLook.lerp(l, b); this.fov = damp(this.fov, fov, 4, dt);
    this.shake = damp(this.shake, 0, 7, dt); const s = this.shake, t = this.time * 47;
    this.cam.position.set(this.camPos.x + Math.sin(t) * s * 0.35, this.camPos.y + Math.sin(t * 1.3 + 1) * s * 0.35, this.camPos.z); this.cam.lookAt(this.camLook); this.cam.rotateZ(Math.sin(t * 0.9) * s * 0.03);
    this.cam.fov = this.fov - (this.stop > 0 ? 4 : 0); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  private snap = false;
  get closeUp() { return this.view === 'face'; }
}
