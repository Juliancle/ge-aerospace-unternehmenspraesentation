/* =====================================================
   3D-Renderings (Three.js): Turbofan-Triebwerk, Verkehrsflugzeug, Kampfjet
   Ersetzt die gezeichneten SVG-Illustrationen durch echte 3D-Modelle.
   ===================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(2, window.devicePixelRatio || 1);

/* ---------- gemeinsame Umgebung für Reflexionen ---------- */
let envTex = null;
function getEnv(renderer){
  if(envTex) return envTex;
  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  return envTex;
}

/* ---------- Materialien ---------- */
const M = {
  titanium: () => new THREE.MeshPhysicalMaterial({ color:0x9aa6ba, metalness:1, roughness:.34, side:THREE.DoubleSide, transparent:true }),
  nacelle:  () => new THREE.MeshPhysicalMaterial({ color:0xc9d3e2, metalness:.15, roughness:.35, clearcoat:1, clearcoatRoughness:.15, side:THREE.DoubleSide }),
  lip:      () => new THREE.MeshPhysicalMaterial({ color:0xd7dde6, metalness:1, roughness:.18 }),
  duct:     () => new THREE.MeshStandardMaterial({ color:0x0f1a2e, metalness:.6, roughness:.55, side:THREE.BackSide }),
  core:     () => new THREE.MeshStandardMaterial({ color:0x0c1528, metalness:.7, roughness:.5 }),
  stator:   () => new THREE.MeshStandardMaterial({ color:0x2a3a58, metalness:.8, roughness:.4, side:THREE.DoubleSide }),
  paint:    () => new THREE.MeshPhysicalMaterial({ color:0xf4f7fc, metalness:.1, roughness:.3, clearcoat:1, clearcoatRoughness:.1, transparent:true }),
  wing:     () => new THREE.MeshPhysicalMaterial({ color:0xd5dfef, metalness:.25, roughness:.35, clearcoat:.6, transparent:true }),
  orange:   () => new THREE.MeshPhysicalMaterial({ color:0xe8793a, metalness:.3, roughness:.3, clearcoat:1, transparent:true }),
  glass:    () => new THREE.MeshPhysicalMaterial({ color:0x0b1a33, metalness:.2, roughness:.05, clearcoat:1, transparent:true, opacity:.9 }),
  canopy:   () => new THREE.MeshPhysicalMaterial({ color:0x3b8bff, metalness:.4, roughness:.05, clearcoat:1, transparent:true, opacity:.85 }),
  gray:     () => new THREE.MeshPhysicalMaterial({ color:0x9aa9c2, metalness:.55, roughness:.38, clearcoat:.4, transparent:true }),
  grayDark: () => new THREE.MeshPhysicalMaterial({ color:0x6f7f9b, metalness:.6, roughness:.4, transparent:true }),
};

/* ---------- Spinner-Textur mit GE-typischer Spirale ---------- */
function spinnerTexture(){
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0,0,0,512);
  grd.addColorStop(0,'#1d3561'); grd.addColorStop(1,'#0e1d3a');
  g.fillStyle = grd; g.fillRect(0,0,1024,512);
  // u = Umfang, v = Profil (0 = Spitze, 1 = Basis): Spirale von der Spitze nach außen
  g.strokeStyle = '#eef4ff'; g.lineWidth = 34; g.lineCap = 'round';
  for(const off of [0, 512]){
    g.beginPath();
    for(let i=0;i<=60;i++){
      const v = i/60, u = off + v*520;
      const x = ((u % 1024) + 1024) % 1024, y = 40 + v*430;
      if(i===0) g.moveTo(x,y); else g.lineTo(x,y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/* ---------- Fan-Schaufel: verwundene, gekrümmte Fläche ---------- */
function bladeGeometry(rIn, rOut){
  const segR = 22, segC = 8;
  const geo = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = [];
  for(let i=0;i<=segR;i++){
    const t = i/segR;
    const r = rIn + (rOut-rIn)*t;
    const chord = 0.30 + 0.22*Math.sin(Math.PI*Math.min(1,t*1.1))*0.9 + 0.08*t;   // Schaufeltiefe
    const twist = THREE.MathUtils.degToRad(62 - 38*t);                              // Verwindung
    const sweep = 0.20*t*t;                                                         // Pfeilung
    for(let j=0;j<=segC;j++){
      const s = j/segC - .5;
      const camber = 0.05*(1 - 4*s*s);                                              // Wölbung
      const lc = s*chord, ln = camber;
      // lokale Sehne in Umfangsrichtung (x) / Achsrichtung (z), um "twist" gedreht
      const cx = lc*Math.cos(twist) - ln*Math.sin(twist);
      const cz = lc*Math.sin(twist) + ln*Math.cos(twist) - sweep;
      pos.push(cx, r, cz);
      uv.push(j/segC, t);
    }
  }
  for(let i=0;i<segR;i++) for(let j=0;j<segC;j++){
    const a = i*(segC+1)+j, b = a+segC+1;
    idx.push(a,b,a+1, b,b+1,a+1);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

/* ---------- Triebwerk (Frontansicht, Achse = z zum Betrachter) ---------- */
function buildEngine(opts = {}){
  const root = new THREE.Group();
  const R = 1;                                    // Innenradius des Einlaufs
  const blades = opts.blades || 22;

  // Gondel: Profil gedreht (Lathe) – runde Einlauflippe, außen leicht bauchig
  const lipR = 0.075;
  // Profil läuft innen (hinten) → Lippe vorn → außen nach hinten
  const outer = [];
  for(let i=1;i<=16;i++){
    const t = i/16;
    outer.push(new THREE.Vector2(R + 2*lipR + 0.09*Math.sin(t*Math.PI*.8), -t*1.6));
  }
  const lipPts = [];
  for(let i=0;i<=28;i++){
    const a = Math.PI*i/28;                        // 0 = innen, PI = außen
    lipPts.push(new THREE.Vector2(R + lipR - lipR*Math.cos(a), lipR*Math.sin(a) - lipR*.2));
  }
  const nacProf = [new THREE.Vector2(R, -0.25), ...lipPts, ...outer];
  const nac = new THREE.Mesh(new THREE.LatheGeometry(nacProf, 128), M.nacelle());
  nac.rotation.x = Math.PI/2;
  root.add(nac);
  // polierte Metalllippe vorn
  const lipRing = new THREE.Mesh(new THREE.TorusGeometry(R + lipR, lipR*1.02, 24, 160), M.lip());
  lipRing.position.z = -lipR*.2 + 0.001;
  lipRing.scale.z = 1;
  root.add(lipRing);

  // Konstruktionslinien (Blaupause) auf der Gondel: Meridiane + Spanten
  const bp = new THREE.LineBasicMaterial({ color:0x2f6fd6, transparent:true, opacity:.6, depthWrite:false });
  const bpPts = [];
  const outerProf = [...lipPts.slice(14), ...outer];
  for(let k=0;k<36;k++){
    const a = k/36*Math.PI*2, c = Math.cos(a), s = Math.sin(a);
    for(let i=0;i<outerProf.length-1;i++){
      const p = outerProf[i], q = outerProf[i+1], o = 1.002;
      bpPts.push(c*p.x*o, s*p.x*o, p.y, c*q.x*o, s*q.x*o, q.y);
    }
  }
  for(const idx of [0, 5, 10, 16]){
    const p = outer[Math.min(idx, outer.length-1)];
    for(let k=0;k<96;k++){
      const a1 = k/96*Math.PI*2, a2 = (k+1)/96*Math.PI*2, r = p.x*1.003;
      bpPts.push(Math.cos(a1)*r, Math.sin(a1)*r, p.y, Math.cos(a2)*r, Math.sin(a2)*r, p.y);
    }
  }
  const bpGeo = new THREE.BufferGeometry(); bpGeo.setAttribute('position', new THREE.Float32BufferAttribute(bpPts, 3));
  root.add(new THREE.LineSegments(bpGeo, bp));

  // Innenkanal (dunkel)
  const duct = new THREE.Mesh(new THREE.CylinderGeometry(R, R*.96, 1.6, 128, 1, true), M.duct());
  duct.rotation.x = Math.PI/2; duct.position.z = -0.95;
  root.add(duct);
  // Rückwand / Kern
  const back = new THREE.Mesh(new THREE.CircleGeometry(R*.98, 96), M.core());
  back.position.z = -1.5; root.add(back);
  // Leitschaufeln (Stator) hinter dem Fan
  const stators = new THREE.Group();
  const sg = new THREE.PlaneGeometry(0.06, R*.62);
  for(let i=0;i<40;i++){
    const m = new THREE.Mesh(sg, M.stator());
    const a = i/40*Math.PI*2;
    m.position.set(Math.cos(a)*R*.66, Math.sin(a)*R*.66, -0.85);
    m.rotation.z = a - Math.PI/2; m.rotation.y = .5;
    stators.add(m);
  }
  root.add(stators);

  // Rotor
  const rotor = new THREE.Group(); root.add(rotor);
  const bladeMat = M.titanium();
  const bg = bladeGeometry(0.27, R*.985);
  for(let i=0;i<blades;i++){
    const b = new THREE.Mesh(bg, bladeMat);
    b.rotation.z = i/blades*Math.PI*2;
    b.position.z = -0.32;
    rotor.add(b);
  }
  // Spinner (Nabe) mit Spirale
  const sp = [];
  for(let i=0;i<=32;i++){
    const t = i/32;
    sp.push(new THREE.Vector2(0.30*Math.pow(Math.sin(t*Math.PI/2), .75) + 0.0001, 0.36 - t*0.62));
  }
  const spinMat = new THREE.MeshPhysicalMaterial({ map:spinnerTexture(), metalness:.35, roughness:.25, clearcoat:1, clearcoatRoughness:.08, side:THREE.DoubleSide });
  const spinner = new THREE.Mesh(new THREE.LatheGeometry(sp, 96), spinMat);
  spinner.rotation.x = Math.PI/2;
  spinner.position.z = -0.25;
  rotor.add(spinner);

  // Bewegungsunschärfe-Scheibe (für hohe Drehzahl)
  const blurMat = new THREE.MeshBasicMaterial({ color:0xaecdff, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide });
  const blurDisc = new THREE.Mesh(new THREE.RingGeometry(0.28, R*.985, 96), blurMat);
  blurDisc.position.z = -0.3; root.add(blurDisc);

  // inneres Glühen
  const glow = new THREE.PointLight(0x6aa8ff, 0, 4, 1.5);
  glow.position.set(0,0,-.6); root.add(glow);

  return { root, rotor, bladeMat, blurMat, glow };
}

/* ---------- Verkehrsflugzeug (Nase = +x, Flügel = ±y, oben = +z) ---------- */
function buildAirliner(){
  const g = new THREE.Group();
  const paint = M.paint(), wingM = M.wing(), orange = M.orange(), glass = M.glass();
  // Rumpf (Lathe entlang x)
  const fp = [];
  for(let i=0;i<=40;i++){
    const t = i/40, x = -36 + t*72;
    let r = 4.2;
    if(t > .82) r = 4.2*Math.sqrt(Math.max(0, 1 - Math.pow((t-.82)/.18, 2)));
    if(t < .22) r = 1.2 + 3.0*Math.pow(t/.22, .8);
    fp.push(new THREE.Vector2(Math.max(r,.05), x));
  }
  const fus = new THREE.Mesh(new THREE.LatheGeometry(fp, 48), paint);
  fus.rotation.z = -Math.PI/2; g.add(fus);
  // Cockpitfenster
  const cock = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 12, 0, Math.PI*2, 0, Math.PI/2.4), glass);
  cock.scale.set(1.4, 1.1, .7); cock.position.set(30, 0, 1.9); g.add(cock);
  // Flügel (gepfeilt)
  const ws = new THREE.Shape();
  ws.moveTo(8, 0); ws.lineTo(-8, 34); ws.lineTo(-17, 34); ws.lineTo(-9, 0); ws.lineTo(-17,-34); ws.lineTo(-8,-34); ws.closePath();
  const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(ws, { depth:1.1, bevelEnabled:true, bevelSize:.5, bevelThickness:.4, bevelSegments:3 }), wingM);
  wing.position.z = -1.2; g.add(wing);
  // Höhenleitwerk
  const ts = new THREE.Shape();
  ts.moveTo(-24, 0); ts.lineTo(-33, 13); ts.lineTo(-37, 13); ts.lineTo(-32, 0); ts.lineTo(-37,-13); ts.lineTo(-33,-13); ts.closePath();
  const tail = new THREE.Mesh(new THREE.ExtrudeGeometry(ts, { depth:.6, bevelEnabled:true, bevelSize:.3, bevelThickness:.3, bevelSegments:2 }), wingM);
  tail.position.z = .4; g.add(tail);
  // Seitenleitwerk
  const fs = new THREE.Shape();
  fs.moveTo(-22, 0); fs.lineTo(-33, 11); fs.lineTo(-37, 11); fs.lineTo(-35, 0); fs.closePath();
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(fs, { depth:.6, bevelEnabled:true, bevelSize:.3, bevelThickness:.3, bevelSegments:2 }), paint);
  fin.rotation.x = Math.PI/2; fin.position.set(0,.3,2.5); g.add(fin);
  // Triebwerke unter den Flügeln (orange, wie im Original)
  for(const y of [-15, 15]){
    const n = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.3, 10, 32), orange);
    n.rotation.z = Math.PI/2; n.position.set(1, y, -2.8); g.add(n);
    const inlet = new THREE.Mesh(new THREE.CircleGeometry(2.3, 32), new THREE.MeshStandardMaterial({ color:0x111a2c, metalness:.8, roughness:.4, transparent:true }));
    inlet.rotation.y = Math.PI/2; inlet.position.set(6.05, y, -2.8); g.add(inlet);
  }
  return g;
}

/* ---------- Kampfjet ---------- */
function buildFighter(){
  const g = new THREE.Group();
  const body = M.gray(), dark = M.grayDark(), canopy = M.canopy();
  const fp = [];
  for(let i=0;i<=40;i++){
    const t = i/40, x = -34 + t*72;
    let r = 3.6;
    if(t > .7) r = 3.6*Math.pow(Math.max(0, 1-(t-.7)/.3), .9);
    if(t < .08) r = 2.6 + 1.0*t/.08;
    fp.push(new THREE.Vector2(Math.max(r,.05), x));
  }
  const fus = new THREE.Mesh(new THREE.LatheGeometry(fp, 40), body);
  fus.rotation.z = -Math.PI/2; fus.scale.set(1,1,.75); g.add(fus);
  // Cockpithaube
  const cp = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 12), canopy);
  cp.scale.set(3, .85, .9); cp.position.set(16, 0, 2.1); g.add(cp);
  // Deltaflügel
  const ws = new THREE.Shape();
  ws.moveTo(8, 3); ws.lineTo(-14, 24); ws.lineTo(-22, 24); ws.lineTo(-17, 3);
  ws.lineTo(-17, -3); ws.lineTo(-22,-24); ws.lineTo(-14,-24); ws.lineTo(8,-3); ws.closePath();
  const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(ws, { depth:.8, bevelEnabled:true, bevelSize:.35, bevelThickness:.3, bevelSegments:2 }), body);
  wing.position.z = -.6; g.add(wing);
  // Höhenleitwerk
  const ts = new THREE.Shape();
  ts.moveTo(-22, 3.5); ts.lineTo(-31, 12); ts.lineTo(-35, 12); ts.lineTo(-30, 3.5);
  ts.lineTo(-30,-3.5); ts.lineTo(-35,-12); ts.lineTo(-31,-12); ts.lineTo(-22,-3.5); ts.closePath();
  const tail = new THREE.Mesh(new THREE.ExtrudeGeometry(ts, { depth:.5, bevelEnabled:true, bevelSize:.2, bevelThickness:.2, bevelSegments:2 }), dark);
  tail.position.z = -.4; g.add(tail);
  // zwei schräge Seitenleitwerke
  const fs = new THREE.Shape();
  fs.moveTo(-20, 0); fs.lineTo(-29, 8); fs.lineTo(-33, 8); fs.lineTo(-32, 0); fs.closePath();
  for(const s of [-1, 1]){
    const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(fs, { depth:.4, bevelEnabled:true, bevelSize:.2, bevelThickness:.2, bevelSegments:2 }), dark);
    fin.rotation.x = Math.PI/2 + s*.35; fin.position.set(0, s*2.6, 1.6); g.add(fin);
  }
  // Nachbrenner
  const ab = new THREE.Group();
  const flameMat = new THREE.MeshBasicMaterial({ color:0xffb15e, transparent:true, opacity:.9, blending:THREE.AdditiveBlending, depthWrite:false });
  const coreMat = new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:.95, blending:THREE.AdditiveBlending, depthWrite:false });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(2.2, 12, 20, 1, true), flameMat);
  flame.rotation.z = Math.PI/2; flame.position.x = -40; ab.add(flame);
  const core = new THREE.Mesh(new THREE.ConeGeometry(1.1, 6, 16, 1, true), coreMat);
  core.rotation.z = Math.PI/2; core.position.x = -37; ab.add(core);
  g.add(ab); g.userData.flame = ab;
  return g;
}

/* ---------- Basis: ein Canvas mit eigenem Renderer ---------- */
const views = [];
function makeRenderer(canvas){
  const r = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true, powerPreference:'high-performance' });
  r.setPixelRatio(DPR);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .95;
  return r;
}
function isShown(el){
  if(!el.isConnected || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}
function lights(scene){
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x0b1a33, .9));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 4, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6aa8ff, 2.2); rim.position.set(5, -2, -2); scene.add(rim);
  const warm = new THREE.DirectionalLight(0xffb07a, .7); warm.position.set(4, 3, 2); scene.add(warm);
}

/* ---------- Technische Zeichnung über dem 3D-Modell ---------- */
const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent){
  const e = document.createElementNS(SVGNS, tag);
  for(const k in attrs) e.setAttribute(k, attrs[k]);
  if(parent) parent.appendChild(e);
  return e;
}
class CadOverlay {
  constructor(view, mode){
    this.v = view; this.mode = mode;
    this.svg = el('svg', { class:'cad' + (mode === 'full' ? '' : ' cad-lite'), 'aria-hidden':'true' });
    view.host.appendChild(this.svg);
    const defs = el('defs', {}, this.svg);
    const mk = el('marker', { id:'cadArr'+(CadOverlay.n = (CadOverlay.n||0)+1), viewBox:'0 0 10 10', refX:'9', refY:'5', markerWidth:'7', markerHeight:'7', orient:'auto-start-reverse' }, defs);
    el('path', { d:'M0 1 L10 5 L0 9 Z', fill:'rgba(159,195,255,.7)' }, mk);
    this.arr = `url(#${mk.id})`;
    this.ticks = el('path', { class:'ln tick' }, this.svg);
    this.ticksMajor = el('path', { class:'ln', style:'stroke:rgba(159,195,255,.6)' }, this.svg);
    this.deg = [0,90,180].map(d => { const t = el('text', { 'text-anchor':'middle', 'dominant-baseline':'middle' }, this.svg); t.textContent = d + '°'; t.style.fontSize = '9px'; t.style.fill = 'rgba(159,195,255,.55)'; return t; });
    this.clH = el('line', { class:'ln cl' }, this.svg);
    this.clV = el('line', { class:'ln cl' }, this.svg);
    if(mode !== 'ring'){
      this.extL = el('line', { class:'ln dim' }, this.svg);
      this.extR = el('line', { class:'ln dim' }, this.svg);
      this.dim = el('line', { class:'ln', 'marker-start':this.arr, 'marker-end':this.arr }, this.svg);
      this.dimT = el('text', { 'text-anchor':'middle', class:'big' }, this.svg); this.dimT.textContent = 'Ø 3 400';
      this.dimK = el('text', { 'text-anchor':'middle', class:'k' }, this.svg); this.dimK.textContent = 'Fan-Durchmesser · mm';
    }
    this.callouts = [];
    if(mode === 'full'){
      const R = 1, lip = R + .075;
      this.callout(new THREE.Vector3(lip*Math.cos(.8), lip*Math.sin(.8), .06), 'tr', 'Einlauflippe', 'Pos. 01');
      this.callout(new THREE.Vector3(0, 0, .11), 'tl', 'Spinner', 'Pos. 02');
      this.callout(new THREE.Vector3(.62*Math.cos(-2.4), .62*Math.sin(-2.4), -.3), 'bl', '22 Fan-Schaufeln', 'Pos. 03 · Ti-6Al-4V');
    }
    this.tmp = new THREE.Vector3();
  }
  callout(p, corner, label, key){
    const g = el('g', {}, this.svg);
    const c = {
      p, corner,
      path: el('path', { class:'ln' }, g),
      dot: el('circle', { r:'3', class:'dot' }, g),
      ring: el('circle', { r:'7', class:'ln', style:'stroke:rgba(232,121,58,.6)' }, g),
      t: el('text', {}, g), k: el('text', { class:'k' }, g),
    };
    c.t.textContent = label; c.k.textContent = key;
    this.callouts.push(c);
  }
  proj(x, y, z){
    const v = this.tmp.set(x, y, z).applyMatrix4(this.v.eng.root.matrixWorld).project(this.v.camera);
    return [(v.x + 1)/2*this.v.size[0], (1 - v.y)/2*this.v.size[1]];
  }
  update(){
    const [w, h] = this.v.size; if(!w) return;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.v.eng.root.updateMatrixWorld();
    const s = w/600;                                             // Bezug: 600px-Ansicht
    const O = 1.075 + .075;                                      // Außenradius Lippe
    const L = this.proj(-O,0,0), Rr = this.proj(O,0,0), T = this.proj(0,O,0), B = this.proj(0,-O,0);
    // Gradring (folgt der Neigung)
    let d1 = '', d2 = '';
    const rT = 1.27;
    for(let i=0;i<72;i++){
      const a = i/72*Math.PI*2, major = i % 9 === 0;
      const r2 = rT + (major ? .07 : .035);
      const [x1,y1] = this.proj(Math.cos(a)*rT, Math.sin(a)*rT, 0);
      const [x2,y2] = this.proj(Math.cos(a)*r2, Math.sin(a)*r2, 0);
      const seg = `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
      if(major) d2 += seg; else d1 += seg;
    }
    this.ticks.setAttribute('d', d1); this.ticksMajor.setAttribute('d', d2);
    [0,90,180].forEach((dg, i) => {
      const a = dg*Math.PI/180, [x,y] = this.proj(Math.cos(a)*(rT+.17), Math.sin(a)*(rT+.17), 0);
      this.deg[i].setAttribute('x', x); this.deg[i].setAttribute('y', y);
    });
    // Mittellinien
    const ext = 34*s;
    const set = (e, a) => { for(const k in a) if(typeof a[k] !== "number" || isFinite(a[k])) e.setAttribute(k, typeof a[k] === 'number' ? a[k].toFixed(1) : a[k]); };
    set(this.clH, { x1: L[0] - ext, y1: L[1], x2: Rr[0] + ext, y2: Rr[1] });
    set(this.clV, { x1: T[0], y1: T[1] - ext, x2: B[0], y2: B[1] + ext });
    // Durchmesser-Bemaßung unterhalb
    if(this.dim){
      const dy = this.proj(0, -(rT + .2), 0)[1] + 4*s;
      set(this.extL, { x1:L[0], y1:L[1] + 6*s, x2:L[0], y2:dy + 6*s });
      set(this.extR, { x1:Rr[0], y1:Rr[1] + 6*s, x2:Rr[0], y2:dy + 6*s });
      set(this.dim, { x1:L[0] + 1, y1:dy, x2:Rr[0] - 1, y2:dy });
      set(this.dimT, { x:(L[0]+Rr[0])/2, y:dy - 7*s });
      set(this.dimK, { x:(L[0]+Rr[0])/2, y:dy + 16*s });
      this.dimT.style.fontSize = Math.max(9, 12*s) + 'px'; this.dimK.style.fontSize = Math.max(8, 9.5*s) + 'px';
    }
    // Positionsnummern mit Hinweislinien
    const pad = 8*s;
    for(const c of this.callouts){
      const [ax, ay] = this.proj(c.p.x, c.p.y, c.p.z);
      const right = c.corner[1] === 'r', top = c.corner[0] === 't';
      const ty = top ? 40*s : h - 120*s;
      const tx = right ? w - pad : pad;
      const ex = right ? w - 110*s : 110*s;                  // Knick
      set(c.path, { d:`M${ax.toFixed(1)} ${ay.toFixed(1)}L${ex.toFixed(1)} ${ty.toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}` });
      set(c.dot, { cx:ax, cy:ay }); set(c.ring, { cx:ax, cy:ay });
      const anchor = right ? 'end' : 'start';
      set(c.t, { x:tx, y:ty - 7*s, 'text-anchor':anchor });
      set(c.k, { x:tx, y:ty + 15*s, 'text-anchor':anchor });
      c.t.style.fontSize = Math.max(9, 11*s) + 'px'; c.k.style.fontSize = Math.max(8, 9.5*s) + 'px';
    }
    if(this.read){
      const n1 = Math.round(this.v._sp / 3.6);
      this.read.textContent = `ROT ${String(this.v.angle.toFixed(1)).padStart(5,'0')}°`;
      this.read2.textContent = `N1 ${String(Math.min(99, n1)).padStart(2,'0')} % · Leerlauf`;
      set(this.read, { x:w/2, y:14*s, "text-anchor":"middle" }); set(this.read2, { x:w/2, y:28*s, "text-anchor":"middle" });
      this.read.style.fontSize = Math.max(9, 11*s) + 'px'; this.read2.style.fontSize = Math.max(8, 9.5*s) + 'px';
    }
  }
}

/* ---------- Triebwerks-Ansicht ---------- */
class EngineView {
  constructor(host, cfg){
    this.host = host; this.cfg = cfg;
    this.canvas = document.createElement('canvas');
    host.appendChild(this.canvas);
    this.renderer = makeRenderer(this.canvas);
    if(cfg.dpr) this.renderer.setPixelRatio(cfg.dpr);
    this.scene = new THREE.Scene();
    this.scene.environment = getEnv(this.renderer);
    lights(this.scene);
    this.camera = new THREE.PerspectiveCamera(cfg.fov || 30, 1, .1, 50);
    this.camera.position.set(0, 0, cfg.dist || 4.9);
    this.eng = cfg.model === 'cutaway' ? buildCutaway() : buildEngine();
    if(this.eng.cutaway){                                     // Schnittmodell: helles Studiolicht von vorn oben
      this.renderer.toneMappingExposure = 1.35;
      const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(-4, 5, 7); this.scene.add(k);
      const f = new THREE.DirectionalLight(0xcfe0ff, 1.0); f.position.set(5, 1, 4); this.scene.add(f);
    }
    this.scene.add(this.eng.root);
    this.angle = Math.random()*360;           // Grad, im Uhrzeigersinn wie das Original
    this.speed = cfg.speed || 25;             // Grad pro Sekunde
    this.external = false;
    this.tilt = { x:0, y:0, tx:0, ty:0 };
    this.baseTilt = cfg.baseTilt || { x:-.1, y:.26 };
    this.tiltAmount = cfg.tiltAmount ?? 1;
    this.blur = 0; this.glowLevel = 0;
    this.size = [0,0];
    if(cfg.mouse){
      const area = cfg.mouseArea || host;
      area.addEventListener('pointermove', e=>{
        const r = host.getBoundingClientRect();
        this.tilt.ty = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width/2)) / r.width)) * .45;
        this.tilt.tx = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height/2)) / r.height)) * .35;
      });
      area.addEventListener('pointerleave', ()=>{ this.tilt.tx = 0; this.tilt.ty = 0; });
    }
    if(cfg.cad) this.cad = new CadOverlay(this, cfg.cad);
    views.push(this);
  }
  resize(){
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if(!w || !h || (w === this.size[0] && h === this.size[1])) return;
    this.size = [w,h];
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w/h; this.camera.updateProjectionMatrix();
  }
  frame(dt){
    if(!isShown(this.host)) return;
    this.resize();
    let sp = this.speed;
    if(this.cfg.hoverEl && this.cfg.hoverEl.matches(':hover')) sp = this.cfg.hoverSpeed;
    this._sp = (this._sp ?? sp) + (sp - (this._sp ?? sp)) * Math.min(1, dt*3);
    if(!this.external && !REDUCE) this.angle = (this.angle + this._sp*dt) % 360;
    this.eng.rotor.rotation.z = -THREE.MathUtils.degToRad(this.angle);
    if(this.eng.hp) this.eng.hp.rotation.z = -THREE.MathUtils.degToRad(this.angle*2.6);   // Hochdruckwelle dreht schneller
    // sanftes Nachführen der Neigung
    this.tilt.x += (this.tilt.tx - this.tilt.x) * Math.min(1, dt*4);
    this.tilt.y += (this.tilt.ty - this.tilt.y) * Math.min(1, dt*4);
    const k = this.tiltAmount;
    this.eng.root.rotation.x = (this.baseTilt.x + this.tilt.x) * k;
    this.eng.root.rotation.y = (this.baseTilt.y + this.tilt.y) * k;
    // Drehzahl-Effekte
    this.eng.blurMat.opacity = .55*this.blur;
    this.eng.bladeMat.opacity = 1 - .5*this.blur;
    this.eng.glow.intensity = 6*this.glowLevel;
    if(this.cad) this.cad.update();
    if(this.eng.assemble){ const a = this.assembleP ?? 1; if(a !== this._asm){ this.eng.assemble(a); this._asm = a; } }
    this.renderer.render(this.scene, this.camera);
  }
}

/* ---------- Himmel: 3D-Flugzeuge auf den vorhandenen SVG-Flugbahnen ---------- */
class SkyView {
  constructor(svg){
    this.svg = svg;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'sky3d';
    this.canvas.setAttribute('aria-hidden','true');
    svg.after(this.canvas);
    this.renderer = makeRenderer(this.canvas);
    this.scene = new THREE.Scene();
    this.scene.environment = getEnv(this.renderer);
    lights(this.scene);
    this.camera = new THREE.OrthographicCamera(0, 1, 0, -1, -2000, 2000);
    this.camera.position.z = 1000;
    this.size = [0,0];
    this.planes = [];
    svg.querySelectorAll('animateMotion').forEach(am => this.adopt(am));
    views.push(this);
  }
  adopt(am){
    const group = am.parentElement;
    const mp = am.querySelector('mpath');
    const path = mp && this.svg.querySelector(mp.getAttribute('href'));
    if(!path) return;
    const num = v => parseFloat(v) || 0;
    const kp = (am.getAttribute('keyPoints') || '0;1').split(';').map(Number);
    const kt = (am.getAttribute('keyTimes') || '0;1').split(';').map(Number);
    const uses = [...group.querySelectorAll('use')];
    const isJet = uses.some(u => /jet/i.test(u.getAttribute('href')));
    // Skalierung aus dem inneren transform="scale(..)"
    const inner = group.querySelector('[transform*="scale"]');
    const sc = inner ? num((inner.getAttribute('transform').match(/scale\(([\d.]+)/) || [])[1]) || 1 : 1;
    // Deckkraft der Vorfahren (z. B. entferntes Flugzeug)
    let op = 1; for(let e = group; e && e !== this.svg; e = e.parentElement){ const o = e.getAttribute('opacity'); if(o) op *= num(o); }

    const obj = new THREE.Group();
    const members = [];
    if(isJet){
      const offs = [[0,0,1], [-58,-42,.9], [-58,42,.9]];
      for(const [x,y,s] of offs){
        const j = buildFighter(); j.scale.setScalar(s); j.position.set(x, -y, 0);
        obj.add(j); members.push(j);
      }
    } else {
      const a = buildAirliner(); obj.add(a); members.push(a);
    }
    obj.traverse(o => { if(o.material && o.material.transparent) { o.material = o.material.clone(); o.material.opacity *= op; } });
    obj.visible = false;
    this.scene.add(obj);
    group.style.visibility = 'hidden';                    // gezeichnetes Flugzeug ausblenden
    this.planes.push({ obj, members, path, len: path.getTotalLength(), dur: num(am.getAttribute('dur')),
      begin: num(am.getAttribute('begin')), kp, kt, sc, isJet, bank: 0, lastHead: null });
  }
  resize(){
    const r = this.svg.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    if(!w || !h || (w === this.size[0] && h === this.size[1])) return;
    this.size = [w,h];
    this.renderer.setSize(w, h, false);
    Object.assign(this.canvas.style, { width: w+'px', height: h+'px' });
    this.camera.left = 0; this.camera.right = w; this.camera.top = 0; this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();
  }
  frame(dt, now){
    if(!isShown(this.svg)) return;
    this.resize();
    const T = this.svg.getCurrentTime ? this.svg.getCurrentTime() : now/1000;
    const svgRect = this.svg.getBoundingClientRect();
    const ctm = this.svg.getScreenCTM(); if(!ctm) return;
    const toPx = (x, y) => [ctm.a*x + ctm.c*y + ctm.e - svgRect.left, ctm.b*x + ctm.d*y + ctm.f - svgRect.top];
    for(const p of this.planes){
      const lt = T - p.begin;
      if(lt < 0 || !p.dur){ p.obj.visible = false; continue; }
      const u = (lt % p.dur) / p.dur;
      // keyTimes/keyPoints linear interpolieren
      let f = p.kp[p.kp.length-1];
      for(let i=0;i<p.kt.length-1;i++){
        if(u >= p.kt[i] && u <= p.kt[i+1]){
          const s = (u - p.kt[i]) / Math.max(1e-6, p.kt[i+1]-p.kt[i]);
          f = p.kp[i] + (p.kp[i+1]-p.kp[i])*s; break;
        }
      }
      if(f <= 0 || f >= 1){ p.obj.visible = false; p.lastHead = null; continue; }
      const L = f*p.len;
      const a = p.path.getPointAtLength(Math.max(0, L-2)), b = p.path.getPointAtLength(Math.min(p.len, L+2));
      const c = p.path.getPointAtLength(L);
      const [px, py] = toPx(c.x, c.y);
      const [ax, ay] = toPx(a.x, a.y), [bx, by] = toPx(b.x, b.y);
      const head = Math.atan2(by-ay, bx-ax);              // Bildschirmwinkel (y nach unten)
      // Querneigung aus der Kurvenänderung
      if(p.lastHead !== null){
        let dh = head - p.lastHead; while(dh > Math.PI) dh -= 2*Math.PI; while(dh < -Math.PI) dh += 2*Math.PI;
        const target = THREE.MathUtils.clamp(dh / Math.max(dt, 1e-3) * .9, -.7, .7);
        p.bank += (target - p.bank) * Math.min(1, dt*3);
      }
      p.lastHead = head;
      const k = ctm.a * p.sc;                              // SVG-Einheiten -> Pixel
      p.obj.visible = true;
      p.obj.position.set(px, -py, 0);
      p.obj.rotation.set(0, 0, -head);
      p.obj.scale.setScalar(k);
      for(const m of p.members){
        m.rotation.x = p.bank;                             // um die Längsachse rollen
        const fl = m.userData.flame;
        if(fl) fl.scale.x = .8 + Math.random()*.5;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }
}

/* ---------- Aufbau ---------- */
const byKey = {};
function init(){
  document.querySelectorAll('[data-e3d]').forEach(host => {
    const k = host.dataset.e3d;
    const cfg = {
      standby: { cad:"full", dist:6.6, speed:360/14, hoverEl: host.closest('.standby'), hoverSpeed:360/6, mouse:true, mouseArea: host.closest('.home-right') || host },
      mini:    { speed:360/10, hoverEl: host.closest('.engine-btn'), hoverSpeed:360/1.2, dist:4.2, baseTilt:{x:-.1,y:.25}, dpr:2 },
      ignite:  { cad:"ring", speed:30, baseTilt:{x:0,y:0}, tiltAmount:1 },
      hero:    { model:'cutaway', speed:360/9, mouse:true, mouseArea: host.closest('.hero') || host, baseTilt:{x:.24,y:-.78}, dist:9.6, fov:30 },
      finale:  { cad:"lite", speed:360/22, baseTilt:{x:-.06,y:.18}, dist:5 },
    }[k] || {};
    byKey[k] = new EngineView(host, cfg);
  });
  if(!REDUCE) document.querySelectorAll('svg.sky, svg.finale-sky').forEach(svg => new SkyView(svg));

  let last = performance.now();
  function loop(now){
    const dt = Math.min(.05, (now - last)/1000); last = now;
    for(const v of views) v.frame(dt, now);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  document.documentElement.classList.add('e3d-ready');
}

/* API für die vorhandene Startanimation */
window.E3D = {
  angleOf: k => byKey[k] ? byKey[k].angle : 0,
  set(k, o){
    const v = byKey[k]; if(!v) return;
    if('angle' in o){ v.external = true; v.angle = o.angle; }
    if('blur' in o) v.blur = Math.max(0, Math.min(1, o.blur));
    if('glow' in o) v.glowLevel = Math.max(0, Math.min(1, o.glow));
  },
  release(k){ const v = byKey[k]; if(v){ v.external = false; v.blur = 0; v.glowLevel = 0; } },
  flight: () => runFlight(),
};

/* =====================================================
   Detailliertes Verkehrsflugzeug für Nahaufnahmen
   Koordinaten: Nase = +x, rechte Fläche = +y, oben = +z, Länge ≈ 72 (≈ 72 m)
   ===================================================== */
function glowTexture(){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64,64,0,64,64,64);
  r.addColorStop(0,'rgba(255,255,255,1)'); r.addColorStop(.25,'rgba(255,255,255,.55)'); r.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0,0,128,128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function fuselageTexture(){
  const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const X = u => u*W, Y = v => (1-v)*H;                 // u = Umfang (0 = oben), v = Länge (0 = Heck, 1 = Nase)
  g.fillStyle = '#f2f5fa'; g.fillRect(0,0,W,H);
  g.fillStyle = '#d9dfe8'; g.fillRect(X(.36),0,X(.28),H);                         // Bauch
  // Zierstreifen
  for(const [a,b] of [[.262,.276],[.724,.738]]){
    g.fillStyle = '#1f4fa8'; g.fillRect(X(a), Y(.93), X(b-a), Y(.06)-Y(.93));
    g.fillStyle = '#e8793a'; g.fillRect(X(a<.5 ? b : a-.004), Y(.9), X(.004), Y(.1)-Y(.9));
  }
  // Fensterreihen
  g.fillStyle = '#16233a';
  for(const uc of [.222,.778]){
    for(let v=.2; v<.84; v+=.0105){
      if(Math.abs(v-.55) < .012 || Math.abs(v-.33) < .012) continue;               // Türen
      const x = X(uc-.006), y = Y(v+.0032);
      g.beginPath(); g.roundRect(x, y, X(.012), Y(v)-Y(v+.0064), 5); g.fill();
    }
  }
  // Türen
  g.strokeStyle = '#9aa6b8'; g.lineWidth = 3;
  for(const uc of [.222,.778]) for(const v of [.86,.55,.33,.16]){
    g.beginPath(); g.roundRect(X(uc-.014), Y(v+.01), X(.034), Y(v-.01)-Y(v+.01), 8); g.stroke();
  }
  // Cockpitfenster
  g.fillStyle = '#0b1424';
  // u = 0 ist die Oberseite → Mittelpfosten genau vorn oben, je eine große Frontscheibe links/rechts, dahinter je ein Seitenfenster
  const pane = (pts) => { g.beginPath(); pts.forEach(([u,v],i) => i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v))); g.closePath(); g.fill(); };
  for(const m of [1, -1]){
    const U = u => m > 0 ? u : 1 - u;
    pane([[U(.006),.966],[U(.098),.963],[U(.104),.94],[U(.006),.935]]);           // Frontscheibe
    pane([[U(.112),.961],[U(.178),.955],[U(.18),.936],[U(.114),.939]]);           // Seitenfenster
  }
  // Ränder der Scheiben
  g.strokeStyle = 'rgba(120,135,160,.6)'; g.lineWidth = 2;
  // Blechstöße (feine Linien)
  g.strokeStyle = 'rgba(80,95,120,.18)'; g.lineWidth = 2;
  for(let v=.1; v<.95; v+=.06){ g.beginPath(); g.moveTo(0, Y(v)); g.lineTo(W, Y(v)); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/* Flügel/Leitwerk als Loft echter Profile (NACA-ähnlich): secs = [{le, c, t}], thick = Dickenrichtung */
function loftWing(secs, thick, mat, camber = 0){
  const M = 18, ring = [];
  for(let k=0;k<=M;k++){ const b = k/M*Math.PI; ring.push([(1+Math.cos(b))/2, 1]); }        // Oberseite: Hinterkante → Nase
  for(let k=1;k<M;k++){ const b = k/M*Math.PI; ring.push([(1-Math.cos(b))/2, -1]); }        // Unterseite: Nase → Hinterkante
  const yt = (x, t) => 5*t*(.2969*Math.sqrt(x) - .126*x - .3516*x*x + .2843*x*x*x - .1036*x*x*x*x);
  const pos = [], idx = [], n = ring.length;
  for(const s of secs){
    for(const [xc, sg] of ring){
      const off = s.c*(camber*4*xc*(1-xc) + sg*yt(xc, s.t));
      pos.push(s.le.x - xc*s.c + thick.x*off, s.le.y + thick.y*off, s.le.z + thick.z*off);
    }
  }
  for(let i=0;i<secs.length-1;i++) for(let k=0;k<n;k++){
    const a = i*n + k, b = i*n + (k+1)%n, c = a + n, d = b + n;
    idx.push(a, c, b, b, c, d);
  }
  // Endkappen
  for(const si of [0, secs.length-1]){
    let cx=0, cy=0, cz=0;
    for(let k=0;k<n;k++){ cx += pos[(si*n+k)*3]; cy += pos[(si*n+k)*3+1]; cz += pos[(si*n+k)*3+2]; }
    const ci = pos.length/3; pos.push(cx/n, cy/n, cz/n);
    for(let k=0;k<n;k++) idx.push(ci, si*n+k, si*n+(k+1)%n);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* Turbofan-Gondel im Stil moderner Großtriebwerke (Achse +z = vorn) */
function buildNacelle(paint, metal, dark){
  const root = new THREE.Group();
  const prof = [V2(1.6,-1.6), V2(1.64,-.6), V2(1.7,-.12)];
  for(let i=0;i<=16;i++){ const a = Math.PI - Math.PI*i/16; prof.push(V2(1.85 + .15*Math.cos(a), -.1 + .15*Math.sin(a))); }
  prof.push(V2(2.0,-.35), V2(2.06,-1.1), V2(2.05,-2.3), V2(1.96,-3.6), V2(1.8,-4.8), V2(1.6,-5.65));
  const ng = new THREE.LatheGeometry(prof, 96); ng.rotateX(Math.PI/2);
  root.add(new THREE.Mesh(ng, paint));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.85, .152, 20, 120), metal); lip.position.z = -.1; lip.scale.z = .9; root.add(lip);
  const duct = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.55, 3, 64, 1, true), new THREE.MeshStandardMaterial({ color:0x111827, metalness:.6, roughness:.55, side:THREE.BackSide }));
  duct.rotation.x = Math.PI/2; duct.position.z = -2.2; root.add(duct);
  // Fan
  const rotor = new THREE.Group(); rotor.position.z = -.95; root.add(rotor);
  const bladeMat = new THREE.MeshPhysicalMaterial({ color:0x8e9bb0, metalness:1, roughness:.3, side:THREE.DoubleSide });
  const bg = bladeGeometry(.27, .985);
  for(let i=0;i<22;i++){ const b = new THREE.Mesh(bg, bladeMat); b.rotation.z = i/22*Math.PI*2; b.scale.setScalar(1.6); rotor.add(b); }
  const sp = []; for(let i=0;i<=24;i++){ const t = i/24; sp.push(V2(.3*Math.pow(Math.sin(t*Math.PI/2), .75) + .0001, .36 - t*.62)); }
  const spin = new THREE.Mesh(new THREE.LatheGeometry(sp, 64), new THREE.MeshPhysicalMaterial({ map:spinnerTexture(), metalness:.4, roughness:.25, clearcoat:1, side:THREE.DoubleSide }));
  spin.rotation.x = Math.PI/2; spin.scale.setScalar(1.6); spin.position.z = .25; rotor.add(spin);
  const back = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48), new THREE.MeshStandardMaterial({ color:0x05080f })); back.position.z = -3.4; root.add(back);
  // Kern mit Düse und Abgaskegel
  const cp = [V2(1.3,-5.0), V2(1.25,-5.9), V2(1.06,-6.9), V2(.9,-7.35)];
  const cg = new THREE.LatheGeometry(cp, 64); cg.rotateX(Math.PI/2);
  root.add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color:0x9aa3b1, metalness:.85, roughness:.3, side:THREE.DoubleSide })));
  const plug = new THREE.Mesh(new THREE.ConeGeometry(.62, 1.5, 40), dark); plug.rotation.x = -Math.PI/2; plug.position.z = -8.1; root.add(plug);
  const bypass = new THREE.Mesh(new THREE.RingGeometry(1.28, 1.6, 64), new THREE.MeshBasicMaterial({ color:0x020306, side:THREE.DoubleSide }));
  bypass.position.z = -5.62; root.add(bypass);
  return { root, rotor };
}
const V2 = (x, y) => new THREE.Vector2(x, y);

function buildAirlinerHD(){
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ map:fuselageTexture(), metalness:.12, roughness:.32, clearcoat:1, clearcoatRoughness:.06, side:THREE.DoubleSide });
  const white = new THREE.MeshPhysicalMaterial({ color:0xf1f4f9, metalness:.1, roughness:.3, clearcoat:1, clearcoatRoughness:.06, side:THREE.DoubleSide });
  const belly = new THREE.MeshPhysicalMaterial({ color:0xd5dbe4, metalness:.15, roughness:.35, clearcoat:.8 });
  const wingM = new THREE.MeshPhysicalMaterial({ color:0xdde2ea, metalness:.35, roughness:.36, clearcoat:.5, side:THREE.DoubleSide });
  const finM = new THREE.MeshPhysicalMaterial({ color:0x16336e, metalness:.25, roughness:.3, clearcoat:1, clearcoatRoughness:.06, side:THREE.DoubleSide });
  const metal = new THREE.MeshPhysicalMaterial({ color:0xdfe5ee, metalness:1, roughness:.16 });
  const dark = new THREE.MeshStandardMaterial({ color:0x2b313b, metalness:.85, roughness:.35 });

  // Rumpf: leicht ovaler Querschnitt, abgesenkte Nase, hochgezogener Heckkonus
  const R = 3.1, prof = [];
  for(let i=0;i<=120;i++){
    const x = -36 + 72*i/120;
    let r = R;
    if(x > 24) r = R*Math.pow(Math.max(0, 1 - Math.pow((x-24)/12, 2)), .55);
    if(x < -12) r = R*(.1 + .9*Math.pow((x+36)/24, .9));
    prof.push(V2(Math.max(r, .02), x));
  }
  const fg = new THREE.LatheGeometry(prof, 128);
  fg.rotateZ(-Math.PI/2);
  const pa = fg.attributes.position;
  for(let i=0;i<pa.count;i++){
    const x = pa.getX(i); let z = pa.getZ(i)*1.05;
    if(x > 24) z -= Math.pow((x-24)/12, 2)*.95;
    if(x < -12) z += Math.pow((-12 - x)/24, 1.5)*2.3;
    pa.setZ(i, z);
  }
  fg.computeVertexNormals();
  g.add(new THREE.Mesh(fg, paint));
  // Flügel-Rumpf-Verkleidung
  const bf = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), belly);
  bf.scale.set(14, 2.95, 1.7); bf.position.set(1, 0, -2.45); g.add(bf);

  // Tragflächen: Profil-Loft mit Knick, Pfeilung, V-Stellung, nach außen dünner
  const engines = [];
  for(const s of [1, -1]){
    const w = loftWing([
      { le:V3(12.5, 2.6*s, -1.7), c:15.5, t:.14 },
      { le:V3(5.6, 11.5*s, -1.05), c:9.2, t:.115 },
      { le:V3(-8.4, 31*s, .55), c:3.0, t:.09 },
    ], V3(0,0,1), wingM, .018);
    g.add(w);
    // Winglet (nach oben geschwungen)
    g.add(loftWing([
      { le:V3(-8.5, 31.05*s, .5), c:2.9, t:.09 },
      { le:V3(-10.2, 31.5*s, 2.2), c:1.9, t:.09 },
      { le:V3(-11.8, 31.75*s, 4.3), c:1.1, t:.09 },
    ], V3(0,1,0), finM));
    // Klappenführungs-Verkleidungen unter dem Flügel
    for(const f of [.3, .52, .74]){
      const y = 11.5 + (31-11.5)*f, le = 5.6 + (-8.4-5.6)*f, c = 9.2 + (3.0-9.2)*f, z = -1.05 + (.55+1.05)*f;
      const ft = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), wingM);
      ft.scale.set(c*.42, .32, .42); ft.position.set(le - c*.85, y*s, z - .38); g.add(ft);
    }
    // Triebwerk + Pylon
    const e = buildNacelle(white, metal, dark);
    e.root.rotation.y = Math.PI/2; e.root.position.set(12.4, 11.5*s, -4.35);
    g.add(e.root); engines.push(e);
    g.add(loftWing([
      { le:V3(11.6, 11.5*s, -2.45), c:8.6, t:.13 },
      { le:V3(6.6, 11.5*s, -1.2), c:8.8, t:.12 },
    ], V3(0,1,0), white));
    // Positionslichter
    const tip = V3(-9.4, 31.15*s, .6);
    const nav = new THREE.Mesh(new THREE.SphereGeometry(.22, 12, 8), new THREE.MeshBasicMaterial({ color: s > 0 ? 0x3cff8f : 0xff3b3b }));
    nav.position.copy(tip); g.add(nav);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTexture(), color: s > 0 ? 0x3cff8f : 0xff4040, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true }));
    sp.scale.setScalar(3.5); sp.position.copy(tip); g.add(sp);
  }
  // Höhenleitwerk
  for(const s of [1, -1]){
    g.add(loftWing([
      { le:V3(-24.2, 1.1*s, 1.55), c:7.2, t:.1 },
      { le:V3(-32.6, 11.6*s, 2.7), c:2.6, t:.09 },
    ], V3(0,0,1), wingM));
  }
  // Seitenleitwerk
  g.add(loftWing([
    { le:V3(-20.5, 0, 2.2), c:12, t:.11 },
    { le:V3(-24.5, 0, 6), c:9.2, t:.105 },
    { le:V3(-31.6, 0, 14.8), c:3.8, t:.1 },
  ], V3(0,1,0), finM));
  // Blitzlicht am Heck
  const strobe = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTexture(), color:0xffffff, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true }));
  strobe.position.set(-36.3, 0, 2.35); strobe.scale.setScalar(4.5); g.add(strobe);
  // Landescheinwerfer (nur von vorn sichtbar)
  const land = [];
  for(const s of [1, -1]){
    const l = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTexture(), color:0xfff4dc, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true }));
    l.position.set(11.8, 4.3*s, -1.7); l.scale.setScalar(8); g.add(l); land.push(l);
  }
  // Kondensstreifen hinter den Triebwerken
  const trails = [];
  const ac = document.createElement('canvas'); ac.width = 4; ac.height = 128;
  const acg = ac.getContext('2d'), grd = acg.createLinearGradient(0,0,0,128);
  grd.addColorStop(0,'#fff'); grd.addColorStop(.25,'#888'); grd.addColorStop(1,'#000');
  acg.fillStyle = grd; acg.fillRect(0,0,4,128);
  const trailMat = new THREE.MeshBasicMaterial({ color:0xdfe9ff, alphaMap:new THREE.CanvasTexture(ac), transparent:true, opacity:.3, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide });
  for(const s of [1, -1]){
    const tg = new THREE.CylinderGeometry(.4, 1.3, 1, 16, 1, true);
    tg.translate(0, -.5, 0); tg.rotateZ(-Math.PI/2);
    const t = new THREE.Mesh(tg, trailMat);
    t.position.set(3.4, 11.5*s, -4.35); g.add(t); trails.push(t);
  }
  g.userData = { engines, land, strobe, trails, trailMat };
  return g;
}

/* =====================================================
   Schnittmodell eines Turbofans (Cutaway): Fan vorn, Gehäuse aufgeschnitten,
   Verdichterstufen, Brennkammer, Turbine und Abgaskegel sichtbar. Achse +z = vorn.
   ===================================================== */
function buildCutaway(){
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.z = 1.75; root.add(body);   // Drehpunkt in die Mitte legen
  const ti    = new THREE.MeshPhysicalMaterial({ color:0xa9b3c2, metalness:1, roughness:.28, side:THREE.DoubleSide, transparent:true });
  const steel = new THREE.MeshPhysicalMaterial({ color:0xc3c9d2, metalness:1, roughness:.22, side:THREE.DoubleSide });
  const alu   = new THREE.MeshPhysicalMaterial({ color:0xd4d9e0, metalness:.9, roughness:.32, side:THREE.DoubleSide });
  const inner = new THREE.MeshStandardMaterial({ color:0x4b5361, metalness:.85, roughness:.42, side:THREE.DoubleSide });
  const hot   = new THREE.MeshPhysicalMaterial({ color:0xb39468, metalness:1, roughness:.3, side:THREE.DoubleSide });
  const nickel= new THREE.MeshPhysicalMaterial({ color:0x8a8f99, metalness:1, roughness:.34, side:THREE.DoubleSide });
  const dark  = new THREE.MeshStandardMaterial({ color:0x2a2f38, metalness:.8, roughness:.45, side:THREE.DoubleSide });
  const lathe = (pts, mat, phiStart = 0, phiLen = Math.PI*2, seg = 96) => {
    const g = new THREE.LatheGeometry(pts.map(([r, z]) => V2(r, z)), seg, phiStart, phiLen);
    g.rotateX(Math.PI/2); const m = new THREE.Mesh(g, mat); body.add(m); return m;
  };
  // Schnitt: Gehäuse auf der Betrachterseite offen (oben links) – sichtbar bleiben ~230°
  const CUT0 = Math.PI*.95, CUTL = Math.PI*1.3;

  // --- Fan (Niederdruckwelle) ---
  const lp = new THREE.Group(); body.add(lp); lp.position.z = .06;
  const bg = bladeGeometry(.27, .985);
  const fan = new THREE.Group(); lp.add(fan);                 // Fan als eine Baugruppe (Schaufeln + Spinner)
  for(let i=0;i<22;i++){ const b = new THREE.Mesh(bg, ti); b.rotation.z = i/22*Math.PI*2; fan.add(b); }
  const sp = []; for(let i=0;i<=24;i++){ const t = i/24; sp.push(V2(.3*Math.pow(Math.sin(t*Math.PI/2), .75) + .0001, .36 - t*.62)); }
  const spin = new THREE.Mesh(new THREE.LatheGeometry(sp, 64), new THREE.MeshPhysicalMaterial({ map:spinnerTexture(), metalness:.4, roughness:.25, clearcoat:1, side:THREE.DoubleSide }));
  spin.rotation.x = Math.PI/2; spin.position.z = .1; fan.add(spin);
  // Booster (Niederdruckverdichter) auf der Fanwelle
  const bladeRing = (group, z, rIn, rOut, n, mat, chord = .07, twist = .7) => {
    const g = new THREE.BoxGeometry(chord, rOut - rIn, .012);
    g.translate(0, (rIn + rOut)/2, 0);
    const im = new THREE.InstancedMesh(g, mat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for(let i=0;i<n;i++){
      e.set(0, twist, i/n*Math.PI*2, 'ZYX'); q.setFromEuler(e);
      m4.compose(V3(0,0,z), q, V3(1,1,1)); im.setMatrixAt(i, m4);
    }
    group.add(im);
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(rIn, rIn, .05, 48), mat === ti ? steel : mat);
    disk.rotation.x = Math.PI/2; disk.position.z = z; group.add(disk);
  };
  for(let k=0;k<3;k++) bladeRing(lp, -.42 - k*.13, .3, .5 - k*.02, 40, ti, .06, .6);

  // --- Fangehäuse: vorderer Ring komplett, dahinter aufgeschnitten ---
  lathe([[1.0,.1],[1.035,.13],[1.065,.09],[1.065,-.12],[1.02,-.15],[1.0,.1]], alu);               // schlanker Einlaufring
  lathe([[1.0,-.15],[1.0,-.75],[1.05,-.95],[1.06,-.15]], alu, CUT0, CUTL);                         // Fangehäuse (offen)
  // Leitschaufeln hinter dem Fan (Stator) im sichtbaren Bereich
  const ogv = new THREE.Group(); body.add(ogv);
  for(let i=0;i<34;i++){
    const a = i/34*Math.PI*2;
    const v = new THREE.Mesh(new THREE.BoxGeometry(.05, .42, .01), inner);
    v.position.set(Math.cos(a)*.78, Math.sin(a)*.78, -.62); v.rotation.z = a - Math.PI/2; v.rotation.y = .35; ogv.add(v);
  }
  // Nebenstromkanal-Innenwand / Kerngehäuse vorne (aufgeschnitten)
  lathe([[.52,-.3],[.58,-.55],[.6,-.95],[.56,-1.3]], inner, CUT0, CUTL);

  // --- Hochdruckwelle: Verdichter 9 Stufen ---
  const hp = new THREE.Group(); body.add(hp);
  for(let k=0;k<9;k++){
    const z = -1.0 - k*.095, rO = .5 - k*.016, rI = .26 + k*.01;
    bladeRing(hp, z, rI, rO, 46 - k*2, steel, .045, .75);
  }
  const hpShaft = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 3.2, 24), steel);
  hpShaft.rotation.x = Math.PI/2; hpShaft.position.z = -1.9; body.add(hpShaft);
  // Verdichtergehäuse (konisch, aufgeschnitten)
  lathe([[.56,-.95],[.52,-1.3],[.4,-1.85],[.42,-1.95]], alu, CUT0, CUTL);

  // --- Brennkammer ---
  lathe([[.24,-1.95],[.44,-1.98],[.5,-2.1],[.5,-2.35],[.44,-2.42],[.24,-2.42]], hot, CUT0, CUTL);
  const inj = new THREE.Group(); body.add(inj);
  for(let i=0;i<20;i++){
    const a = i/20*Math.PI*2; if(a > CUT0 - .2 && a < CUT0 + .1) continue;
    const n = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .16, 8), steel);
    n.rotation.x = Math.PI/2; n.position.set(Math.cos(a)*.36, Math.sin(a)*.36, -2.0); inj.add(n);
  }
  lathe([[.53,-1.9],[.56,-2.1],[.56,-2.4],[.5,-2.5]], nickel, CUT0, CUTL);                       // Brennkammergehäuse

  // --- Turbine: 2 HP + 5 LP Stufen, nach hinten größer ---
  for(let k=0;k<2;k++) bladeRing(hp, -2.55 - k*.11, .3, .47 + k*.02, 60, hot, .05, -.8);
  for(let k=0;k<5;k++) bladeRing(lp, -2.82 - k*.12, .32, .52 + k*.035, 70, nickel, .055, -.7);
  lathe([[.5,-2.48],[.56,-2.7],[.72,-3.4],[.74,-3.45]], nickel, CUT0, CUTL);                      // Turbinengehäuse

  // --- Abgasdüse und Abgaskegel ---
  lathe([[.74,-3.45],[.72,-3.7],[.66,-4.05]], alu, CUT0, CUTL);
  const plug = new THREE.Mesh(new THREE.ConeGeometry(.34, .9, 40), dark);
  plug.rotation.x = -Math.PI/2; plug.position.z = -3.95; body.add(plug);
  const lpShaft = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, 3.8, 16), steel);
  lpShaft.rotation.x = Math.PI/2; lpShaft.position.z = -1.6; lp.add(lpShaft);

  // --- Anbauteile: Rohrleitungen, Getriebe, Aufhängung ---
  const pipeMat = new THREE.MeshPhysicalMaterial({ color:0xb88d5a, metalness:1, roughness:.3 });
  const pipe = (pts, r, mat = pipeMat) => {
    const c = new THREE.CatmullRomCurve3(pts.map(p => V3(...p)));
    body.add(new THREE.Mesh(new THREE.TubeGeometry(c, 60, r, 8, false), mat));
  };
  pipe([[.2,-.6,-1.05],[.45,-.42,-1.5],[.5,-.3,-2.0],[.48,-.3,-2.6],[.62,-.26,-3.1]], .022);
  pipe([[-.3,-.55,-1.1],[-.5,-.35,-1.7],[-.55,-.2,-2.3],[-.6,-.25,-3.0]], .018, steel);
  pipe([[0,-.62,-1.2],[.05,-.62,-1.8],[.25,-.55,-2.3]], .028, steel);
  const gb = new THREE.Mesh(new THREE.BoxGeometry(.5, .16, .42), inner); gb.position.set(0, -.68, -1.5); body.add(gb);

  // Schnittkanten orange hervorheben (typisch für Schnittmodelle)
  const edgeMat = new THREE.LineBasicMaterial({ color:0xe8793a, transparent:true, opacity:.8 });
  for(const [r, z0, z1] of [[1.06,-.15,-.95],[.6,-.3,-1.3],[.56,-.95,-1.95],[.56,-1.9,-2.5],[.74,-2.48,-4.05]]){
    for(const a of [CUT0, CUT0 + CUTL]){
      const g = new THREE.BufferGeometry().setFromPoints([V3(Math.cos(a)*r, Math.sin(a)*r, z0), V3(Math.cos(a)*r, Math.sin(a)*r, z1)]);
      body.add(new THREE.Line(g, edgeMat));
    }
  }

  const blurMat = new THREE.MeshBasicMaterial({ color:0xaecdff, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide });
  const glow = new THREE.PointLight(0xffa65a, 0, 3, 1.5); glow.position.set(0, 0, -2.2); body.add(glow);
  // --- Montage: Bauteile gleiten entlang der Achse zusammen, innen beginnend (Welle → Verdichter → Brennkammer → Turbine → Gehäuse → Fan) ---
  const parts = [];
  const collect = (grp) => grp.children.forEach(c => { if(c !== lp && c !== hp && !c.isLight) parts.push({ o:c }); });
  collect(body); collect(lp); collect(hp);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), ctr = new THREE.Vector3(), sz = new THREE.Vector3();
  for(const p of parts){
    box.setFromObject(p.o); box.getCenter(ctr); box.getSize(sz);
    p.r = Math.max(sz.x, sz.y)/2; p.cz = ctr.z; p.base = p.o.position.clone();
    const gt = p.o.geometry?.type;
    p.late = (p.o.isLine || gt === 'TubeGeometry' || (gt === 'BoxGeometry' && !p.o.isInstancedMesh)) ? 1 : 0;   // Anbauteile zuletzt
    p.fan = p.o === fan ? 1 : 0;
  }
  parts.sort((a, b) => (a.late - b.late) || (a.fan - b.fan) || (a.r - b.r) || (b.cz - a.cz));
  parts.forEach((p, i) => {
    p.d = i/parts.length*.7;                                   // Startzeitpunkt innerhalb der Montage
    const dir = p.cz > 0 ? 1 : -1;                             // vordere Teile kommen von vorn, hintere von hinten
    p.off = V3(0, 0, dir*(2.4 + p.r*2.2));
  });
  function assemble(a){
    for(const p of parts){
      const e = Math.min(1, Math.max(0, (a - p.d)/.3));
      const k = 1 - Math.pow(1 - e, 3);
      p.o.visible = e > 0;
      p.o.position.copy(p.base).addScaledVector(p.off, 1 - k);
    }
  }
  return { root, rotor:lp, hp, bladeMat:ti, blurMat, glow, cutaway:true, assemble };
}

/* =====================================================
   Startsequenz: Flugzeug fliegt an → Kamera taucht in die Nase ein →
   Zeitreise → Kamera kommt am Heck heraus, Flugzeug sinkt nach unten weg
   ===================================================== */
let flying = false;
function bez(a, b, c, d, t){
  const u = 1 - t;
  return new THREE.Vector3(
    u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t*t*t*d.x,
    u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t*t*t*d.y,
    u*u*u*a.z + 3*u*u*t*b.z + 3*u*t*t*c.z + t*t*t*d.z);
}
function runFlight(){
  if(flying) return;
  const goTab = () => window.showTab ? window.showTab('zeitreise', { reset:true }) : document.querySelector('.tab[data-tab="zeitreise"]')?.click();
  if(REDUCE){ goTab(); return; }
  flying = true;
  document.body.classList.add('is-flying');

  // Overlay mit HUD
  const ov = document.createElement('div'); ov.className = 'fl'; ov.setAttribute('aria-hidden','true');
  ov.innerHTML = `
    <div class="fl-dim"></div><canvas></canvas>
    <div class="fl-tl"><span>SEQ 01 · Flugbahn</span><span class="fl-co">X 0000 · Y 0000 · Z 0000</span></div>
    <div class="fl-hud"><div class="fl-stage">Anflug</div>
      <div class="fl-vals"><span>ALT <b class="v-alt">0</b> ft</span><span>SPD <b class="v-spd">0</b> kt</span><span>DIST <b class="v-dist">0</b> m</span></div>
      <div class="fl-bar"><i></i></div></div>
    <div class="fl-skip">Klicken zum Überspringen</div>
    <div class="fl-black"></div>`;
  document.body.appendChild(ov);
  const $o = s => ov.querySelector(s);
  const canvas = $o('canvas'), dim = $o('.fl-dim'), black = $o('.fl-black'), stage = $o('.fl-stage'), bar = $o('.fl-bar i'),
        vAlt = $o('.v-alt'), vSpd = $o('.v-spd'), vDist = $o('.v-dist'), co = $o('.fl-co');
  requestAnimationFrame(() => ov.classList.add('on'));

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene(); scene.environment = getEnv(renderer);
  lights(scene);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0, 10, 4); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(42, 1, .3, 5000);
  function size(){ renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); }
  size(); addEventListener('resize', size);

  // Modell: Nase (+x) → Objekt +z, oben (+z) → Objekt +y, damit lookAt() die Nase ausrichtet
  const plane = buildAirlinerHD();
  const inner = new THREE.Group(); inner.add(plane);
  inner.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0,0,1), new THREE.Vector3(1,0,0), new THREE.Vector3(0,1,0)));
  const outer = new THREE.Group(); outer.add(inner); scene.add(outer);
  const U = plane.userData;

  // Flugbahnen (Kamera steht im Ursprung und blickt nach -z)
  const A = [new THREE.Vector3(-150, 470, -1050), new THREE.Vector3(-70, 150, -520), new THREE.Vector3(10, 14, -190), new THREE.Vector3(0, 0, -32)];
  const B = [new THREE.Vector3(0, 0, -32), new THREE.Vector3(0, -3, -170), new THREE.Vector3(-25, -90, -600), new THREE.Vector3(-170, -780, -1500)];
  const DA = 4200, DB = 4200;
  const dummy = new THREE.Object3D(), smoothQ = new THREE.Quaternion();
  let qInit = false;
  // Lage weich nachführen (keine ruckartigen Drehungen)
  function aim(p, q, roll, dt){
    dummy.position.copy(p); dummy.lookAt(q.clone().add(q.clone().sub(p).multiplyScalar(50))); dummy.rotateZ(roll);
    if(!qInit){ smoothQ.copy(dummy.quaternion); qInit = true; }
    else smoothQ.slerp(dummy.quaternion, 1 - Math.exp(-dt*6));
    outer.position.copy(p); outer.quaternion.copy(smoothQ);
  }
  let phase = 'A', t0 = performance.now(), last = t0, switched = false;

  // Kamera im Ursprung, Blick nach −z. z nähert sich logarithmisch (gleichmäßiges Größerwerden),
  // das Flugzeug kommt von oben ins Bild und schwenkt in die Bildmitte – Nase direkt auf die Kamera
  function pathA(t){
    const e = .82*t + .18*t*t;
    const z = -820*Math.pow(32/820, e);
    const up = THREE.MathUtils.degToRad(25*Math.pow(1 - e, 1.5));
    const side = THREE.MathUtils.degToRad(-7*Math.pow(1 - e, 1.8));
    return new THREE.Vector3(-z*Math.tan(side), -z*Math.tan(up), z);
  }
  // Zeitpunkt (0..1) in Phase B, an dem das Flugzeug komplett unten/seitlich aus dem Bild ist
  let tExit = .9;
  function exitTime(){
    const v = new THREE.Vector3();
    for(let i=0;i<=200;i++){
      const t = i/200, s = .22*t + .78*(1 - Math.cos(Math.PI*t))/2;
      const p = bez(...B, s);
      const half = 40/Math.max(1, -p.z);                       // halbe Spannweite in NDC-Näherung
      v.copy(p).project(camera);
      if(v.y < -1 - half*2 || v.x < -1 - half*2 || v.x > 1 + half*2) return Math.max(.4, t);
    }
    return .95;
  }
  function setStage(s){ if(stage.textContent !== s){ stage.textContent = s; stage.classList.remove('flip'); void stage.offsetWidth; stage.classList.add('flip'); } }
  function frame(now){
    const dt = Math.min(.05, (now - last)/1000); last = now;
    for(const e of U.engines) e.rotor.rotation.z -= dt*38;
    U.strobe.material.opacity = (now % 1100) < 90 ? 1 : 0;

    if(phase === 'A'){
      const t = Math.min(1, (now - t0)/DA);
      const p = pathA(t), q = pathA(Math.min(1, t + .003));
      aim(p, q, .3*Math.sin(t*Math.PI*1.1)*(1 - t), dt);             // Nase in Flugrichtung → zur Kamera
      const dist = Math.max(0, -p.z - 36);
      camera.position.set(Math.sin(now/37)*.04*t*t, Math.cos(now/41)*.04*t*t, 0);
      U.land.forEach(l => l.material.opacity = Math.min(1, t*2));
      U.trails.forEach(tr => tr.visible = false);                     // im Anflug keine Streifen (würden zur Kamera zeigen)
      dim.style.opacity = (.7*Math.min(1, t*2.5)).toFixed(3);
      black.style.opacity = Math.max(0, (t - .9)/.1).toFixed(3);
      bar.style.transform = `scaleX(${(t*.5).toFixed(3)})`;
      vAlt.textContent = Math.round(Math.max(0, p.y)*9 + 2400).toLocaleString('de-DE');
      vSpd.textContent = Math.round(180 + 110*t);
      vDist.textContent = Math.round(dist).toLocaleString('de-DE');
      co.textContent = `X ${f4(p.x)} · Y ${f4(p.y)} · Z ${f4(p.z)}`;
      setStage(t < .84 ? 'Anflug' : 'Durchflug');
      if(t >= 1){ phase = 'H'; t0 = now; }
    } else if(phase === 'H'){
      black.style.opacity = 1;
      if(!switched){ switched = true; if(byKey.hero) byKey.hero.assembleP = 0; goTab(); }
      if(now - t0 > 220){ phase = 'B'; t0 = now; qInit = false; ov.classList.add('out'); document.body.classList.add('fl-assemble'); tExit = exitTime(); }
    } else if(phase === 'B'){
      const t = Math.min(1, (now - t0)/DB);
      const s = .22*t + .78*(1 - Math.cos(Math.PI*t))/2;             // sanft aus dem Heck, weich beschleunigen und auslaufen
      const p = bez(...B, s), q = bez(...B, Math.min(1, s + .004));
      aim(p, q, -.22*Math.sin(s*Math.PI*.5), dt);                      // Nase zeigt weg, Heck zur Kamera
      camera.position.set(0, 0, 0);
      U.land.forEach(l => l.material.opacity = 0);
      const travelled = p.distanceTo(B[0]);
      U.trails.forEach(tr => tr.visible = true);
      if(byKey.hero) byKey.hero.assembleP = Math.min(1, t/tExit);  // gleichmäßig, fertig genau wenn das Flugzeug aus dem Bild ist
      U.trails.forEach(tr => tr.scale.x = Math.max(.01, Math.min(travelled*.6, 180)));
      U.trailMat.opacity = .22*Math.min(1, t*3)*(1 - t*.5);
      dim.style.opacity = (.62*Math.pow(1 - t, 1.4)).toFixed(3);
      black.style.opacity = Math.max(0, 1 - (now - t0)/520).toFixed(3);
      bar.style.transform = `scaleX(${(.5 + t*.5).toFixed(3)})`;
      setStage('Abflug');
      vDist.textContent = Math.round(Math.max(0, -p.z - 36)).toLocaleString('de-DE');
      vAlt.textContent = Math.round(2400 + Math.min(0, p.y)*4).toLocaleString('de-DE');
      co.textContent = `X ${f4(p.x)} · Y ${f4(p.y)} · Z ${f4(p.z)}`;
      if(t >= 1) return finish();
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  const f4 = v => (v < 0 ? '−' : '+') + String(Math.abs(Math.round(v))).padStart(4,'0');
  let raf = requestAnimationFrame(frame);

  function finish(){
    cancelAnimationFrame(raf);
    removeEventListener('resize', size);
    ov.classList.add('done');
    if(byKey.hero) byKey.hero.assembleP = 1;
    document.body.classList.remove('fl-assemble');
    setTimeout(() => {
      ov.remove();
      renderer.dispose(); renderer.forceContextLoss?.();
      scene.traverse(o => { o.geometry?.dispose?.(); });
      flying = false;
      document.body.classList.remove('is-flying');
    }, 300);
  }
  // Klick überspringt: in Phase A sofort in die Nase, in Phase B sofort fertig
  ov.addEventListener('click', () => {
    if(phase === 'A'){ t0 = performance.now() - DA*.9; }
    else if(phase === 'B'){ if(!switched) goTab(); finish(); }
  });
}

init();

/* ---------- Lineale + Fadenkreuz (CAD-Arbeitsfläche) ---------- */
(function(){
  if(matchMedia('(pointer:coarse)').matches) return;
  const rx = document.createElement('div'); rx.className = 'ruler ruler-x';
  const ry = document.createElement('div'); ry.className = 'ruler ruler-y';
  const mx = document.createElement('i'), my = document.createElement('i');
  const xh = document.createElement('div'); xh.className = 'xhair';
  xh.innerHTML = '<b></b><em></em><s></s>';
  [rx, ry, xh].forEach(e => { e.setAttribute('aria-hidden','true'); document.body.appendChild(e); });
  document.body.classList.add('has-rulers');
  const hb = xh.querySelector('b'), ve = xh.querySelector('em'), lab = xh.querySelector('s');

  function layout(){
    const top = (document.querySelector('.topbar')?.offsetHeight || 68);
    document.documentElement.style.setProperty('--ruler-top', top + 'px');
    rx.innerHTML = ''; ry.innerHTML = '';
    for(let x = 0; x < innerWidth; x += 100){ const s = document.createElement('span'); s.style.left = x + 'px'; s.textContent = x; rx.appendChild(s); }
    for(let y = 0; y < innerHeight; y += 100){ const s = document.createElement('span'); s.style.top = (y + 14) + 'px'; s.textContent = y; ry.appendChild(s); }
    rx.appendChild(mx); ry.appendChild(my);
  }
  layout(); addEventListener('resize', layout);

  let idle;
  addEventListener('pointermove', e => {
    const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ruler-top')) || 68;
    const x = e.clientX - 18, y = e.clientY - top - 16;
    mx.style.left = x + 'px'; my.style.top = (y + 16) + 'px';
    hb.style.top = e.clientY + 'px'; ve.style.left = e.clientX + 'px';
    lab.style.left = e.clientX + 'px'; lab.style.top = e.clientY + 'px';
    lab.textContent = `X ${String(Math.max(0, Math.round(x))).padStart(4,'0')}  Y ${String(Math.max(0, Math.round(y + scrollY))).padStart(4,'0')}`;
    const flip = e.clientX > innerWidth - 170;
    lab.style.transform = flip ? 'translate(calc(-100% - 14px),14px)' : 'translate(14px,14px)';
    xh.classList.toggle('on', e.clientY > top + 16);
    clearTimeout(idle); idle = setTimeout(() => xh.classList.remove('on'), 2500);
  });
  document.addEventListener('pointerleave', () => xh.classList.remove('on'));
})();
