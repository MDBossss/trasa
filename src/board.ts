import { cableEnds, circuitsOf } from './junction'
import { isData, isFeedConduit, sectionOf, type Board, type Cable, type Project, type WallElement } from './types'

// The distribution board, derived from the feed conduits and what their circuits reach. Every choice the drawing
// cannot know (breaker, RCD, order) has a rule here and an override in project.board.

export const BOARD_DEFAULT: Required<Pick<Board, 'rows' | 'modules' | 'feedCable' | 'mainSwitch' | 'spd'>> = { rows: 3, modules: 12, feedCable: 'NYM-J 3x10', mainSwitch: false, spd: false }
export const RCDS = [
  { id: 'vani', label: 'FID VANI', desc: '40 A / 30 mA tip A' },
  { id: 'unutra', label: 'FID UNUTRA', desc: '40 A / 30 mA tip A' },
] as const
export type RcdId = 'vani' | 'unutra' | 'none'
export const BREAKERS = ['B10', 'B16', 'B20', 'C16', 'C20', 'C25', 'C32'] as const

export const isOutdoorRoom = (r: { name: string; outdoor?: boolean }) => r.outdoor ?? /vani|teras|ulaz|putn|ispred|stepen|jacuzz|dvori|balkon|vrt/i.test(r.name)

export interface PanelCircuit {
  id: string // feed conduit id
  num: string // '#1' or 'K'
  name: string
  cable: string
  section: number
  breaker: string
  rcd: RcdId
  loads: WallElement[]
  rooms: string[]
  outdoor: boolean
  why: string[] // how the rule picked breaker and RCD
  auto: { breaker: string; rcd: RcdId }
  order: number
  conduitMm: number
}
export type Slot =
  | { kind: 'block'; pole: 'L' | 'N'; w: 1.5 }
  | { kind: 'main'; w: 2 }
  | { kind: 'spd'; w: 2 }
  | { kind: 'rcd'; rcd: Exclude<RcdId, 'none'>; w: 2 }
  | { kind: 'mcb'; c: PanelCircuit; w: 1 }
  | { kind: 'spare'; w: 1 }
export interface PanelRow { slots: (Slot & { m: number })[]; rcd: RcdId | null; combFrom: number | null; combTo: number | null; combFeed: 'fid' | 'jumper' | null }
export interface BoardCheck { level: 'err' | 'warn' | 'info'; text: string }
export interface BoardPlan { board: typeof BOARD_DEFAULT; circuits: PanelCircuit[]; rows: PanelRow[]; checks: BoardCheck[]; hidden: PanelCircuit[] }

const heavy = (e: WallElement) => e.type === 'boiler' || (e.type === 'appliance' && (e.appliance ?? 'hob') !== 'hood')

function loadsOf(ks: Set<string>, p: Project): WallElement[] {
  const circ = circuitsOf(p), ends = new Set<WallElement>()
  // a load wired straight from the conduit exit (no box) is on that feed too
  const fromExit = (c: Cable) => [c.from, c.to].some((x) => x.kind === 'exit' && ks.has(x.conduitId))
  for (const c of p.cables) if (ks.has(circ.byCable.get(c.id)?.id ?? '') || fromExit(c)) for (const e of cableEnds(c, p)) if (e) ends.add(e)
  for (const e of [...ends]) for (const h of p.elements) if (h.host === e.id && (h.type === 'socket' || h.type === 'relay')) ends.add(h)
  // a relay output powers what hangs on it; a gate motor only takes its pulse, power comes on its own circuit
  for (const e of p.elements) if (e.feedRelayId && e.type !== 'motor' && [...ends].some((x) => x.id === e.feedRelayId)) ends.add(e)
  return [...ends].filter((e) => ['light', 'socket', 'boiler', 'appliance', 'motor', 'ledpsu', 'ufh', 'rack', 'gong', 'kip'].includes(e.type) && !isData(e))
}

// The board is where most feed conduits end; a conduit's other end may run on into a feed-marked conduit (a TODO
// piece drawn later), whose boxes belong to the same circuit.
type P = { x: number; y: number }
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y)
export function boardFeeds(p: Project) {
  const ppm = p.pxPerMeter ?? 100
  const main = p.conduits.filter((c) => c.categoryId === 'dolaz' && c.points.length > 1)
  const ends = main.flatMap((c) => [c.points[0], c.points[c.points.length - 1]])
  const at = ends.reduce((best, e) => { const n = ends.filter((x) => dist(x, e) < 1.2 * ppm).length; return n > best.n ? { e, n } : best }, { e: ends[0], n: 0 }).e
  const extra = p.conduits.filter((c) => !main.includes(c) && isFeedConduit(c) && c.points.length > 1)
  return main.map((c) => {
    const a = c.points[0], z = c.points[c.points.length - 1]
    const far = at && dist(a, at) < dist(z, at) ? z : a
    const ids = new Set([c.id]), tips = [far]
    for (let grew = true; grew;) {
      grew = false
      for (const x of extra) if (!ids.has(x.id)) {
        const xa = x.points[0], xz = x.points[x.points.length - 1]
        const hit = tips.find((t) => dist(t, xa) < 0.4 * ppm || dist(t, xz) < 0.4 * ppm)
        if (hit) { ids.add(x.id); tips.push(dist(hit, xa) < dist(hit, xz) ? xz : xa); grew = true }
      }
    }
    return { conduit: c, ids }
  })
}

export function boardFor(p: Project): BoardPlan {
  const b = { ...BOARD_DEFAULT, ...p.board }
  const ov = p.board?.circuits ?? {}
  const circ = circuitsOf(p)
  const roomOf = new Map(p.rooms.map((r) => [r.id, r]))
  const all: PanelCircuit[] = []
  boardFeeds(p).forEach(({ conduit: cd, ids }, i) => {
    const feeds = p.cables.filter((c) => circ.feedCables.has(c.id) && ids.has(circ.byCable.get(c.id)?.id ?? ''))
    const named = /(\d)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i.exec(cd.name)
    const cable = ov[cd.id]?.cable ?? (feeds[0]?.type ?? (named ? `${named[1]}x${named[2].replace(',', '.')}` : 'NYM-J 3x2.5'))
    const section = sectionOf(cable)
    const loads = loadsOf(ids, p)
    const rooms = [...new Set(loads.map((e) => roomOf.get(e.roomId)?.name).filter((x): x is string => !!x))]
    const outdoor = loads.some((e) => { const r = roomOf.get(e.roomId); return !!r && isOutdoorRoom(r) })
    const sockets = loads.filter((e) => e.type === 'socket').length
    const why: string[] = []
    let breaker = 'B10', rcd: RcdId = outdoor ? 'vani' : 'unutra'
    if (section >= 6) { breaker = 'C32'; rcd = 'none'; why.push(`${section} mm²: dovod podormara, ide bez FID-a (ormarić ima svoj)`) }
    else if (loads.some((e) => e.type === 'boiler')) {
      const w = Math.max(...loads.filter((e) => e.type === 'boiler').map((e) => e.boilerW ?? 2000))
      breaker = w <= 2200 ? 'B10' : 'B16'; why.push(`bojler ${w} W → ${breaker}`)
    } else if (sockets || loads.some((e) => heavy(e) || e.type === 'ufh' || e.type === 'rack')) {
      breaker = section >= 2.5 ? 'B16' : 'B10'
      why.push(sockets ? `${sockets} utičnica → ${breaker}` : `trošilo → ${breaker}`)
    } else if (!loads.length) { breaker = section >= 2.5 ? 'B16' : 'B10'; why.push(`u Trasi nema trošila, ${cable} → ${breaker}`) }
    else why.push('samo svjetla / motori → B10')
    if (rcd === 'vani') why.push('ima vanjsko trošilo → FID VANI')
    else if (rcd === 'unutra') why.push('sve unutra → FID UNUTRA')
    const auto = { breaker, rcd }
    const o = ov[cd.id] ?? {}
    all.push({ id: cd.id, num: '', name: o.label ?? cd.name, cable, section, breaker: o.breaker ?? breaker, rcd: (o.rcd as RcdId | undefined) ?? rcd, loads, rooms, outdoor, why, auto, order: o.order ?? 1000 + i, conduitMm: cd.diameter })
  })
  const hidden = all.filter((c) => ov[c.id]?.off)
  const circuits = all.filter((c) => !ov[c.id]?.off)
  // heavy loads nearest the comb feed, then grouped by room
  const weight = (c: PanelCircuit) => (c.loads.some(heavy) || /pe[cć]|induk|ploč|bojler|kuhinj/i.test(c.name) ? 0 : 1)
  const auto = (c: PanelCircuit) => c.order >= 1000
  const sorted = (rcd: RcdId) => circuits.filter((c) => c.rcd === rcd).sort((a, c) => (auto(a) && auto(c) ? weight(a) - weight(c) || (a.rooms[0] ?? '~').localeCompare(c.rooms[0] ?? '~', 'hr') || a.order - c.order : a.order - c.order))
  const none = sorted('none'), vani = sorted('vani'), unutra = sorted('unutra')
  let n = 0, k = 0
  for (const c of [...vani, ...unutra]) c.num = `#${++n}`
  for (const c of none) c.num = none.length > 1 ? `K${++k}` : 'K'

  // rows: blocks (or main switch) and the no-RCD feeders first, then each FID with its circuits; a FID group
  // starts a new row, and runs on into the next one when it does not fit (that comb gets a jumper from the FID)
  const rows: PanelRow[] = []
  const cap = b.modules
  let cur: PanelRow = { slots: [], rcd: null, combFrom: null, combTo: null, combFeed: null }
  const used = () => cur.slots.reduce((s, x) => s + x.w, 0)
  const push = (s: Slot) => { if (used() + s.w > cap) { rows.push(cur); cur = { slots: [], rcd: cur.rcd, combFrom: null, combTo: null, combFeed: null } } cur.slots.push({ ...s, m: used() }) }
  if (b.mainSwitch) push({ kind: 'main', w: 2 })
  else { push({ kind: 'block', pole: 'L', w: 1.5 }); push({ kind: 'block', pole: 'N', w: 1.5 }) }
  if (b.spd) push({ kind: 'spd', w: 2 })
  for (const c of none) push({ kind: 'mcb', c, w: 1 })
  for (const [rcd, list] of [['vani', vani], ['unutra', unutra]] as const) {
    if (!list.length) continue
    if (used() + 2 + Math.min(list.length, 1) > cap || (cur.rcd && cur.rcd !== rcd)) { rows.push(cur); cur = { slots: [], rcd: null, combFrom: null, combTo: null, combFeed: null } }
    cur.rcd = rcd
    push({ kind: 'rcd', rcd, w: 2 })
    for (const c of list) push({ kind: 'mcb', c, w: 1 })
  }
  rows.push(cur)
  for (const r of rows) {
    const mcbs = r.slots.filter((s): s is Extract<Slot, { kind: 'mcb' }> & { m: number } => s.kind === 'mcb' && s.c.rcd !== 'none')
    if (mcbs.length) { r.combFrom = mcbs[0].m; r.combTo = mcbs[mcbs.length - 1].m; r.combFeed = r.slots.some((s) => s.kind === 'rcd') ? 'fid' : 'jumper' }
    let m = r.slots.reduce((s, x) => s + x.w, 0)
    while (m + 1 <= cap) { r.slots.push({ kind: 'spare', w: 1, m }); m++ }
  }

  const checks: BoardCheck[] = []
  if (rows.length > b.rows) checks.push({ level: 'err', text: `Ne stane: treba ${rows.length} redova, ormar ima ${b.rows}.` })
  for (const c of circuits) {
    const sockets = c.loads.some((e) => e.type === 'socket')
    if (sockets && c.breaker === 'B16' && c.section < 2.5 && !c.rooms.every((r) => /spava|^soba\b/i.test(r))) checks.push({ level: 'err', text: `${c.num} ${c.name}: utičnice na B16 trebaju 2,5 mm², dolaz je ${c.cable}.` })
    if (c.section < 2.5 && /16|20/.test(c.breaker)) checks.push({ level: 'warn', text: `${c.num} ${c.name}: ${c.cable} na ${c.breaker}. 1,5 mm² smije najviše B10 (u snopu).` })
    if (c.outdoor && c.rcd === 'none') checks.push({ level: 'err', text: `${c.num} ${c.name}: vanjsko trošilo bez FID-a.` })
    if (c.outdoor && c.rcd === 'unutra') checks.push({ level: 'info', text: `${c.num} ${c.name}: ima vanjsko trošilo, a stavljen je pod FID UNUTRA. Kvar vani tada gasi i kuću.` })
    if (c.rcd === 'vani' && c.loads.some((e) => { const r = roomOf.get(e.roomId); return !!r && !isOutdoorRoom(r) && e.type === 'socket' })) checks.push({ level: 'info', text: `${c.num} ${c.name}: ima i unutarnje utičnice (${c.loads.filter((e) => e.type === 'socket' && !isOutdoorRoom(roomOf.get(e.roomId) ?? { name: '' })).map((e) => e.label).join(', ')}), pa su pod FID VANI.` })
    if (!c.loads.length && c.section < 6) checks.push({ level: 'warn', text: `${c.num} ${c.name}: u Trasi ovaj dolaz ne napaja ništa. Spoji kabel ili ga sakrij iz ormara.` })
    if (c.section >= 6 && c.conduitMm && c.conduitMm < 25) checks.push({ level: 'warn', text: `${c.num} ${c.name}: ${c.cable} kroz bužir Ø${c.conduitMm} ide teško (3G6 ima ~13–15 mm). Uzmi Ø25 ili 3 jednožilne H07V-K.` })
    if (c.breaker !== c.auto.breaker || c.rcd !== c.auto.rcd) checks.push({ level: 'info', text: `${c.num} ${c.name}: ručno ${c.breaker}${c.rcd !== c.auto.rcd ? `, ${c.rcd === 'none' ? 'bez FID-a' : `FID ${c.rcd.toUpperCase()}`}` : ''} (pravilo bi dalo ${c.auto.breaker}${c.rcd !== c.auto.rcd ? `, ${c.auto.rcd}` : ''}).` })
  }
  const nUn = circuits.filter((c) => c.rcd === 'unutra').length
  if (nUn > 10) checks.push({ level: 'info', text: `FID UNUTRA ima ${nUn} krugova. Dopušteno je, ali kvar u bilo kojem gasi cijelu kuću. Drugi FID za sobe ili grijanje to dijeli.` })
  if (!b.mainSwitch) checks.push({ level: 'info', text: 'Nema glavne sklopke: KPMO ide ravno u razdjelne blokove, kuća se gasi u KPMO-u.' })
  if (!b.spd) checks.push({ level: 'info', text: 'Nema prenaponske zaštite (SPD). HD 60364-4-443 je traži osim ako procjena rizika kaže drukčije.' })
  return { board: b, circuits, rows, checks, hidden }
}
