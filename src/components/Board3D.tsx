import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { BoardPlan, PanelCircuit } from '../board'
import { sectionOf } from '../types'

// The board in 3D, every core at its real diameter: entries on top, L round the side walls into the top
// terminals, N flat on the back plate to its RCD's bar, combs on the bottom terminals, blocks with outputs up.

const M = 17.8, ROW = 125, ZT = 70
const coreR = (s: number) => (s >= 10 ? 3.15 : s >= 6 ? 2.4 : s >= 4 ? 2.1 : s >= 2.5 ? 1.8 : 1.5)
const COL = { L: 0x7a4a2a, N: 0x2a63c9, S: 0xd4d2cb, JL: 0x4a2a14, JN: 0x173f8a } as const
type Kind = keyof typeof COL | 'PE'

interface Placed { c: PanelCircuit; r: number; m: number; side: 'L' | 'R'; ex: number; ez: number; sx: number; sz: number; lane: number; bx: number; bar: string; hole: number | string; px: number; ph: number }

function build(scene: THREE.Scene, plan: BoardPlan, slack: boolean) {
  const cap = plan.board.modules, nRows = Math.max(plan.rows.length, plan.board.rows)
  const W = cap * M + 126, H = 150 + nRows * ROW + 115, X = W / 2
  const YR = (r: number) => -150 - r * ROW
  const mx = (m: number) => -cap / 2 * M + (m + 0.5) * M
  const xc = (m: number, w: number) => -cap / 2 * M + (m + w / 2) * M
  const groups = new Map<string, THREE.Mesh[]>()
  const mats: THREE.Material[] = []
  const mat = (c: number, o: THREE.MeshStandardMaterialParameters = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o }); mats.push(m); return m }
  const box = (w: number, h: number, d: number, c: number | THREE.Material[], x: number, y: number, z: number, o?: THREE.MeshStandardMaterialParameters) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), Array.isArray(c) ? c : mat(c, o)); m.position.set(x, y, z); scene.add(m); return m }
  const tex = (t1: string, t2: string, t3: string, bg: string) => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 512; const g = cv.getContext('2d')!
    g.fillStyle = bg; g.fillRect(0, 0, 128, 512); g.fillStyle = '#1d1d1d'; g.textAlign = 'center'
    g.font = '800 44px system-ui, sans-serif'; g.fillText(t1, 64, 150); g.font = '600 34px system-ui, sans-serif'; g.fillText(t2, 64, 215)
    g.font = '26px system-ui, sans-serif'; t3.split('|').forEach((s, i) => g.fillText(s, 64, 300 + i * 32)); g.fillStyle = '#333'; g.fillRect(34, 250, 60, 10)
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t
  }
  const face = (t1: string, t2: string, t3: string, bg: string) => { const s = mat(0xe8e8e4); const f = new THREE.MeshStandardMaterial({ map: tex(t1, t2, t3, bg), roughness: 0.6 }); mats.push(f); return [s, s, s, s, f, s] }
  const lbl = (s: string, x: number, y: number, z: number) => { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; const g = cv.getContext('2d')!; g.fillStyle = '#333'; g.font = '600 34px system-ui, sans-serif'; g.fillText(s, 4, 44); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); sp.scale.set(96, 12, 1); sp.position.set(x, y, z); scene.add(sp) }

  // enclosure and rails
  box(W, H, 4, 0xf2f0ec, 0, -H / 2 + 20, -2)
  box(10, H, 100, 0xe9e6e1, -X, -H / 2 + 20, 48); box(10, H, 100, 0xe9e6e1, X, -H / 2 + 20, 48)
  box(W, 10, 100, 0xe9e6e1, 0, 15, 48); box(W, 10, 100, 0xe9e6e1, 0, -H + 25, 48)
  for (let r = 0; r < nRows; r++) box(cap * M + widen(cap), 35, 7.5, 0xb9bcc0, 0, YR(r), 24, { metalness: 0.6, roughness: 0.35 })

  // devices
  const fidAt = new Map<string, { r: number; m: number }>()
  let blockL = 0, blockN = 0, mainAt: { r: number; m: number } | null = null
  const placed: Placed[] = []
  plan.rows.forEach((row, r) => {
    for (const s of row.slots) {
      if (s.kind === 'block') { const x = xc(s.m, 1.5); if (s.pole === 'L') blockL = x; else blockN = x; box(1.5 * M - 0.6, 85, 60, face(s.pole, 'blok', 'razdjelni', s.pole === 'L' ? '#c08a62' : '#86a6e6'), x, YR(r), 58) }
      else if (s.kind === 'main') { mainAt = { r, m: s.m }; box(2 * M - 0.6, 85, 70, face('GS', 'glavna', '40 A', '#f0e3b5'), xc(s.m, 2), YR(r), 63) }
      else if (s.kind === 'spd') box(2 * M - 0.6, 85, 70, face('SPD', 'T1+T2', '', '#f5d6d6'), xc(s.m, 2), YR(r), 63)
      else if (s.kind === 'rcd') { fidAt.set(s.rcd, { r, m: s.m }); box(2 * M - 0.6, 85, 70, face('FID', s.rcd.toUpperCase(), '40A|30mA', s.rcd === 'vani' ? '#e9f1e2' : '#e2eef0'), xc(s.m, 2), YR(r), 63) }
      else if (s.kind === 'mcb') { box(M - 0.6, 85, 70, face(s.c.num, s.c.breaker, '', '#f4f4f2'), mx(s.m), YR(r), 63); placed.push({ c: s.c, r, m: s.m, side: s.m < cap / 2 ? 'L' : 'R' } as Placed) }
      else box(M - 0.6, 85, 40, 0xd9d6d0, mx(s.m), YR(r), 48)
    }
    if (row.combFrom !== null && row.combTo !== null) box((row.combTo - row.combFrom + 1) * M - 4, 9, 10, 0xd98c2b, (mx(row.combFrom) + mx(row.combTo)) / 2, YR(r) - 47, ZT)
  })

  // entries along the top slot, wall → centre = lowest row, farthest breaker first, so nothing crosses
  const half = (side: 'L' | 'R') => placed.filter((p) => p.side === side).sort((a, b) => a.r - b.r || (side === 'L' ? b.m - a.m : a.m - b.m))
  const Ls = half('L'), Rs = half('R')
  for (const [arr, side] of [[Ls, 'L'], [Rs, 'R']] as const) {
    const n = arr.length, step = Math.min(11.5, (X - 20) / Math.max(1, n))
    arr.forEach((p, i) => { const k = n - 1 - i; p.ex = side === 'L' ? -X + 20 + k * step : X - 10 - k * step; p.ez = k % 2 ? 62 : 38; p.sx = (side === 'L' ? -1 : 1) * (X - 4 - (i % 4) * 3.8); p.sz = 26 + Math.floor(i / 4) * 3.8 })
  }
  for (const side of ['L', 'R'] as const) for (let r = 0; r < nRows; r++) {
    placed.filter((p) => p.side === side && p.r === r && p.c.rcd !== 'none').sort((a, b) => (side === 'L' ? a.m - b.m : b.m - a.m)).forEach((p, k) => { p.lane = YR(r) + 52 + k * 3.6 })
    placed.filter((p) => p.side === side && p.r === r && p.c.rcd === 'none').forEach((p, k) => { p.lane = YR(r) - 50 - k * 3.6 })
  }

  // N bars: one per RCD, hole 0 for the RCD's own N; a no-RCD feeder takes its N from the blue block
  const NB_Y = -H + 65, NB_Z = 24, PE_Y = -42, PE_Z = 22
  const bars = (['unutra', 'vani'] as const).filter((k) => placed.some((p) => p.c.rcd === k))
  let bx0 = -X + 50
  const barX = new Map<string, (i: number) => number>()
  for (const k of bars) {
    const mine = placed.filter((p) => p.c.rcd === k).sort((a, b) => a.ex - b.ex), n = mine.length + 3, x0 = bx0
    const hx = (i: number) => x0 + i * 6.2
    barX.set(k, hx)
    mine.forEach((p, i) => { p.bar = `N ${k.toUpperCase()}`; p.hole = i + 1; p.bx = hx(i + 1) })
    box(n * 6.2 + 8, 12, 12, 0x2a63c9, hx((n - 1) / 2), NB_Y, NB_Z)
    for (let i = 0; i < n; i++) box(3, 2, 6, 0x999999, hx(i), NB_Y + 6.5, NB_Z + 2)
    lbl(`N ${k.toUpperCase()}`, hx(2), NB_Y - 20, 70)
    // stick-on tie mounts holding the flat N bundle on the back plate
    const xs = mine.map((p) => p.bx)
    if (xs.length) for (let y = -110; y > NB_Y + 60; y -= 110) { box(Math.max(...xs) - Math.min(...xs) + 16, 12, 2.5, 0x9a9a96, (Math.max(...xs) + Math.min(...xs)) / 2, y, 1.5); box(Math.max(...xs) - Math.min(...xs) + 14, 3, 8, 0x222222, (Math.max(...xs) + Math.min(...xs)) / 2, y, 6) }
    bx0 += n * 6.2 + 18
  }
  for (const p of placed.filter((p) => p.c.rcd === 'none')) { p.bar = 'plavi razdjelni blok'; p.hole = 'izlaz' }
  const byX = [...placed].sort((a, b) => a.ex - b.ex)
  byX.forEach((p, i) => { p.px = -X + 70 + i * ((W - 150) / Math.max(1, byX.length)); p.ph = i + 3 })
  box(W - 130, 12, 12, 0x8fbf2f, 0, PE_Y, PE_Z); lbl('PE', -X + 45, PE_Y + 2, 30)

  // wires: a polyline with rounded corners as a tube
  const stripe = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8; const g = cv.getContext('2d')!; for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#e6cf1f' : '#3f9e3a'; g.fillRect(i * 8, 0, 8, 8) } const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t })()
  const curve = (pts: THREE.Vector3[], rad: number) => {
    const cp = new THREE.CurvePath<THREE.Vector3>(); let prev = pts[0].clone()
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], d1 = b.clone().sub(a), d2 = c.clone().sub(b)
      const r = Math.min(rad, d1.length() / 2, d2.length() / 2), p1 = b.clone().sub(d1.normalize().multiplyScalar(r)), p2 = b.clone().add(d2.normalize().multiplyScalar(r))
      if (prev.distanceTo(p1) > 0.01) cp.add(new THREE.LineCurve3(prev, p1))
      cp.add(new THREE.QuadraticBezierCurve3(p1, b, p2)); prev = p2
    }
    cp.add(new THREE.LineCurve3(prev, pts[pts.length - 1])); return cp
  }
  const wire = (id: string, kind: Kind, r: number, pts: number[][]) => {
    const p = curve(pts.map((a) => new THREE.Vector3(a[0], a[1], a[2])), Math.max(5, r * 2.5)), len = p.getLength()
    const g = new THREE.TubeGeometry(p, Math.max(16, Math.ceil(len / 3)), r, 10, false)
    let m: THREE.MeshStandardMaterial
    if (kind === 'PE') { const t = stripe.clone(); t.needsUpdate = true; t.repeat.set(len / 40, 1); m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }) }
    else m = new THREE.MeshStandardMaterial({ color: COL[kind], roughness: kind === 'S' ? 0.8 : 0.4 })
    const mesh = new THREE.Mesh(g, m); mesh.userData.id = id; scene.add(mesh)
    if (!groups.has(id)) groups.set(id, []); groups.get(id)!.push(mesh)
  }
  const top = 40, strip = -16
  for (const p of placed) {
    const s = sectionOf(p.c.cable) || 2.5, cr = coreR(s), sr = cr * 2.9, xb = mx(p.m), id = p.c.id, d = p.side === 'L' ? 12 : -12
    wire(id, 'S', sr, [[p.ex, top, p.ez], [p.ex, strip, p.ez]])
    wire(id, 'PE', cr, [[p.ex, strip, p.ez], [p.ex, strip - 6, p.ez], [p.px, PE_Y + 20, PE_Z], [p.px, PE_Y + 3, PE_Z]])
    if (p.c.rcd === 'none') wire(id, 'N', cr, [[p.ex - 1.5, strip, p.ez], [p.ex - 1.5, strip - 8, p.ez], [-X + 48, -60, 30], [-X + 48, YR(0) + 66, 30], [blockN + 5, YR(0) + 66, ZT], [blockN + 5, YR(0) + 36, ZT]])
    else wire(id, 'N', cr, [[p.ex - 1.5, strip, p.ez], [p.ex - 1.5, strip - 8, p.ez], [p.bx, -64, 5], [p.bx, NB_Y + 22, 5], [p.bx, NB_Y + 12, NB_Z], [p.bx, NB_Y + 5, NB_Z]])
    const x0 = p.sx + (p.side === 'L' ? 14 : -14)
    const run = slack && p.c.rcd !== 'none' ? [[x0, p.lane, ZT], [x0 + d, p.lane, ZT + 18], [xb - d, p.lane, ZT + 18], [xb, p.lane, ZT]] : [[x0, p.lane, ZT], [xb, p.lane, ZT]]
    // feeders of a sub-board leave from the bottom terminal; their top is fed from the L block
    wire(id, 'L', cr, [[p.ex + 1.5, strip, p.ez], [p.ex + 1.5, strip - 8, p.ez], [p.sx, -62, p.sz], [p.sx, p.lane, p.sz], ...run, [xb, YR(p.r) + (p.c.rcd === 'none' ? -36 : 36), ZT]])
  }

  // supply: KPMO into the blocks from below (or into the main switch on top)
  const fx = -X + 15, feedS = sectionOf(plan.board.feedCable) || 10, fr = coreR(feedS)
  wire('KPMO', 'S', fr * 2.7, [[fx, top, 50], [fx, strip, 50]])
  wire('KPMO', 'PE', fr, [[fx, strip, 50], [fx, -30, 40], [-X + 66, PE_Y + 18, PE_Z], [-X + 66, PE_Y + 3, PE_Z]])
  const yt = (r: number) => YR(r) + 36, yb = (r: number) => YR(r) - 36
  let srcL: [number, number], srcN: [number, number]
  if (mainAt) {
    const { r, m } = mainAt as { r: number; m: number }
    wire('KPMO', 'L', fr, [[fx + 3, strip, 50], [fx + 3, yt(r) + 20, 52], [mx(m), yt(r) + 20, ZT], [mx(m), yt(r), ZT]])
    wire('KPMO', 'N', fr, [[fx - 3, strip, 50], [fx - 3, yt(r) + 28, 48], [mx(m + 1), yt(r) + 28, ZT], [mx(m + 1), yt(r), ZT]])
    srcL = [mx(m), yb(r)]; srcN = [mx(m + 1), yb(r)]
  } else {
    wire('KPMO', 'L', fr, [[fx + 3, strip, 50], [fx + 3, -30, 52], [fx + 3, YR(0) - 58, 52], [blockL, YR(0) - 58, ZT], [blockL, YR(0) - 36, ZT]])
    wire('KPMO', 'N', fr, [[fx - 3, strip, 50], [fx - 3, -36, 48], [fx - 3, YR(0) - 66, 48], [blockN, YR(0) - 66, ZT], [blockN, YR(0) - 36, ZT]])
    srcL = [blockL, yt(0)]; srcN = [blockN, yt(0)]
  }
  const J = (kind: 'JL' | 'JN', pts: number[][]) => wire('J', kind, coreR(10), pts)
  // from the source: short hop above its own row, or down the left channel to another row
  let k = 0
  const jump = (kind: 'JL' | 'JN', src: [number, number], dx: number, xt: number, rt: number, rs: number) => {
    const xs = src[0] + dx, up = src[1] > YR(rs), y1 = src[1] + (up ? 6 + k * 3 : -(6 + k * 3))
    if (rt === rs && up) J(kind, [[xs, src[1], ZT], [xs, y1, ZT + 4], [xt, y1, ZT + 4], [xt, yt(rt), ZT]])
    else { const xw = -X + 42 + k, ys = yt(rt) + 5 + k * 2; J(kind, [[xs, src[1], ZT], [xs, y1, ZT + 4], [xw, y1, 34], [xw, ys, 34], [xt, ys, ZT], [xt, yt(rt), ZT]]) }
    k++
  }
  const rs = mainAt ? (mainAt as { r: number }).r : 0
  for (const p of placed.filter((p) => p.c.rcd === 'none')) jump('JL', srcL, -4 + (k % 3) * 4, mx(p.m), p.r, rs)
  let n = 0
  for (const [rcd, at] of fidAt) { jump('JL', srcL, -4 + (n % 3) * 4, mx(at.m), at.r, rs); jump('JN', srcN, -4 + (n % 3) * 4, mx(at.m + 1), at.r, rs); n++
    // FID's own N to hole 0 of its bar
    const hx = barX.get(rcd)
    if (hx) J('JN', [[mx(at.m + 1), yb(at.r), ZT], [mx(at.m + 1), yb(at.r) - 14, ZT + 14], [-X + 58 + n * 6, yb(at.r) - 14, 20], [-X + 58 + n * 6, NB_Y + 90 - n * 6, 20], [hx(0), NB_Y + 90 - n * 6, 8], [hx(0), NB_Y + 12, NB_Z], [hx(0), NB_Y + 5, NB_Z]])
  }
  // each comb: a short jumper from its FID's bottom L, or (a row the FID group ran on into) down the left channel
  plan.rows.forEach((row, r) => {
    if (row.combFrom === null || !row.rcd || row.rcd === 'none') return
    const at = fidAt.get(row.rcd); if (!at) return
    const xs = mx(at.m), xt = mx(row.combFrom) - 4
    if (at.r === r) J('JL', [[xs, yb(r), ZT], [xs, YR(r) - 54, ZT + 6], [xt, YR(r) - 54, ZT + 6], [xt, YR(r) - 47, ZT]])
    else J('JL', [[xs - 4, yb(at.r), ZT - 4], [xs - 4, YR(at.r) - 62, ZT + 6], [-X + 52, YR(at.r) - 62, 34], [-X + 52, YR(r) - 60, 34], [xt, YR(r) - 60, ZT], [xt, YR(r) - 47, ZT]])
  })
  // cable rings on the side bundles
  for (const x of [-X + 30, X - 30]) for (let y = -90; y > YR(nRows - 1); y -= 55) { const t = new THREE.Mesh(new THREE.TorusGeometry(11, 0.9, 6, 20), mat(0x1a1a1a)); t.rotation.x = Math.PI / 2; t.scale.set(1, 1.6, 1); t.position.set(x, y, 36); scene.add(t) }
  return { groups, placed, H }
}
const widen = (cap: number) => Math.max(0, 300 - cap * M)

export function Board3D({ plan, sel, onSel }: { plan: BoardPlan; sel: string | null; onSel: (id: string | null) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<{ highlight: (id: string | null) => void; go: (v: 'F' | 'A') => void } | null>(null)
  const [slack, setSlack] = useState(true)
  const [fs, setFs] = useState(false)
  const selRef = useRef(sel); selRef.current = sel
  const onSelRef = useRef(onSel); onSelRef.current = onSel

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); el.prepend(renderer.domElement)
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 5, 5000)
    const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = true; ctl.zoomToCursor = true; ctl.zoomSpeed = 2.2; ctl.minDistance = 120; ctl.maxDistance = 2600
    scene.add(new THREE.HemisphereLight(0xffffff, 0x887766, 1.6))
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(200, 300, 600); scene.add(dl)
    const { groups, H } = build(scene, plan, slack)
    const cy = -H / 2 + 60
    const views = { F: [[0, cy, 1450], [0, cy, 40]], A: [[600, cy + 190, 1350], [0, cy, 40]] } as const
    const go = (v: 'F' | 'A') => { cam.position.set(...(views[v][0] as [number, number, number])); ctl.target.set(...(views[v][1] as [number, number, number])); ctl.update() }
    const highlight = (id: string | null) => { for (const [k, ms] of groups) for (const m of ms) { const on = !id || k === id, mm = m.material as THREE.MeshStandardMaterial; mm.transparent = !on; mm.opacity = on ? 1 : 0.12; mm.depthWrite = on; mm.needsUpdate = true } }
    api.current = { highlight, go }
    go('A'); highlight(selRef.current)
    const ray = new THREE.Raycaster(), pt = new THREE.Vector2(); let down: [number, number] | null = null
    const pd = (e: PointerEvent) => { down = [e.clientX, e.clientY] }
    const pu = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return
      const r = renderer.domElement.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(pt, cam)
      const hit = ray.intersectObjects([...groups.values()].flat().filter((m) => (m.material as THREE.Material).opacity === 1))[0]
      onSelRef.current(hit ? (hit.object.userData.id === selRef.current ? null : hit.object.userData.id) : null)
    }
    renderer.domElement.addEventListener('pointerdown', pd); renderer.domElement.addEventListener('pointerup', pu)
    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix() }); ro.observe(el)
    renderer.setAnimationLoop(() => { ctl.update(); renderer.render(scene, cam) })
    return () => {
      renderer.setAnimationLoop(null); ro.disconnect(); ctl.dispose()
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const ms = m.material; if (ms) (Array.isArray(ms) ? ms : [ms]).forEach((x) => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose() }) })
      renderer.dispose(); renderer.domElement.remove(); api.current = null
    }
  }, [plan, slack])
  useEffect(() => { api.current?.highlight(sel) }, [sel])
  useEffect(() => { const f = () => setFs(document.fullscreenElement === host.current); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])

  return (
    <div className={`board3d ${fs ? 'fs' : ''}`} ref={host} data-testid="board3d">
      <div className="board3d-btns">
        <button onClick={() => api.current?.go('F')}>Sprijeda</button>
        <button onClick={() => api.current?.go('A')}>Iskosa</button>
        <button className={slack ? 'on' : ''} aria-pressed={slack} onClick={() => setSlack(!slack)}>Rezerva žica</button>
        <button onClick={() => onSel(null)}>Svi kabeli</button>
        <button aria-pressed={fs} onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else host.current?.requestFullscreen().catch(() => setFs((v) => !v)) }}>{fs ? '✕ Zatvori' : '⛶ Cijeli zaslon'}</button>
      </div>
      <div className="board3d-hint">Kotačić: zum · vuci: okreni · desni klik: pomakni · klik na kabel: njegov put</div>
    </div>
  )
}
