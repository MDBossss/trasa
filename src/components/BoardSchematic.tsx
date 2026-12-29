import { forwardRef } from 'react'
import { RCDS, type BoardPlan, type PanelCircuit } from '../board'
import { cableShort } from '../types'

// Single-line diagram (jednopolna shema): supply on top, the blocks or main switch as a bus, each RCD with its
// own sub-bus, one column per circuit with breaker, cable and what it feeds.

const COLW = 58, TOP = 40, BUS = 150, RCD_Y = 190, SUB = 260, MCB = 300, OUT = 360

export const BoardSchematic = forwardRef<SVGSVGElement, { plan: BoardPlan; sel: string | null; onSel: (id: string | null) => void }>(function BoardSchematic({ plan, sel, onSel }, ref) {
  const { board } = plan
  const ded = plan.circuits.filter((c) => c.rcd === 'none')
  const groups = RCDS.map((r) => ({ ...r, list: plan.circuits.filter((c) => c.rcd === r.id).sort((a, c) => +a.num.slice(1) - +c.num.slice(1)) })).filter((g) => g.list.length)
  type Col = { c: PanelCircuit; x: number }
  const cols: Col[] = []
  let x = 90
  for (const c of ded) { cols.push({ c, x }); x += COLW }
  const spans = groups.map((g) => { x += 24; const x0 = x; for (const c of g.list) { cols.push({ c, x }); x += COLW } return { g, x0, x1: x - COLW } })
  const W = Math.max(x + 40, 520), H = OUT + 300
  const busX0 = 60, busX1 = Math.max(...cols.map((c) => c.x), busX0 + 100) + 10
  const feedX = 60
  const line = (x1: number, y1: number, x2: number, y2: number, k?: string) => <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} />
  const mcb = (cx: number, y: number, label: string) => (
    <g>
      <line x1={cx} y1={y - 22} x2={cx} y2={y - 8} />
      <line x1={cx} y1={y - 8} x2={cx + 9} y2={y + 8} />
      <line x1={cx - 4} y1={y - 12} x2={cx + 4} y2={y - 4} />
      <line x1={cx} y1={y + 8} x2={cx} y2={y + 22} />
      <rect x={cx + 7} y={y - 10} width={6} height={10} className="fill" />
      <text x={cx - 6} y={y + 4} textAnchor="end" className="small">{label}</text>
    </g>
  )
  return (
    <svg ref={ref} className="schematic" viewBox={`0 0 ${W} ${H}`} width={W} height={H} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Jednopolna shema ormara">
      <style>{`line,path,rect{stroke:#222;stroke-width:1.4;fill:none}.fill{fill:#222}text{font:12px system-ui,sans-serif;fill:#222}.small{font-size:10px}.b{font-weight:700}.sel line,.sel rect{stroke:#0d7680;stroke-width:2.4}.sel text{fill:#0d7680}g.col{cursor:pointer}`}</style>
      <text x={feedX + 10} y={TOP - 18} className="b">KPMO → ormar · {cableShort(board.feedCable)}</text>
      {line(feedX, TOP - 10, feedX, BUS)}
      <text x={feedX + 6} y={TOP + 30} className="small">L, N, PE</text>
      {board.mainSwitch
        ? <g>{line(feedX, BUS - 70, feedX + 12, BUS - 50)}<text x={feedX + 16} y={BUS - 56} className="small">glavna sklopka</text></g>
        : <text x={feedX + 6} y={BUS - 10} className="small">razdjelni blokovi L i N (bez glavne sklopke)</text>}
      {board.spd && <g>{line(feedX, BUS - 30, feedX - 30, BUS - 30)}<rect x={feedX - 44} y={BUS - 40} width={14} height={20} /><text x={feedX - 50} y={BUS - 44} className="small" textAnchor="middle">SPD</text></g>}
      <line x1={busX0} y1={BUS} x2={busX1} y2={BUS} style={{ strokeWidth: 3 }} />
      {spans.map(({ g, x0, x1 }) => {
        const cx = (x0 + x1) / 2
        return (
          <g key={g.id}>
            {line(cx, BUS, cx, RCD_Y - 18)}
            <rect x={cx - 22} y={RCD_Y - 18} width={44} height={36} />
            <text x={cx} y={RCD_Y + 4} textAnchor="middle" className="b">ΔI</text>
            <text x={cx + 28} y={RCD_Y - 4} className="b">{g.label}</text>
            <text x={cx + 28} y={RCD_Y + 10} className="small">{g.desc}</text>
            {line(cx, RCD_Y + 18, cx, SUB)}
            <line x1={Math.min(x0, cx)} y1={SUB} x2={Math.max(x1, cx)} y2={SUB} style={{ strokeWidth: 2.4 }} />
          </g>
        )
      })}
      {cols.map(({ c, x: cx }) => {
        const from = c.rcd === 'none' ? BUS : SUB
        return (
          <g key={c.id} className={`col ${sel === c.id ? 'sel' : ''}`} onClick={() => onSel(sel === c.id ? null : c.id)}>
            {line(cx, from, cx, MCB - 22)}
            {mcb(cx, MCB, c.breaker)}
            {line(cx, MCB + 22, cx, OUT)}
            <path d={`M${cx - 5} ${OUT} l5 8 l5 -8`} />
            <text transform={`translate(${cx - 10} ${OUT + 16}) rotate(90)`} className="small">
              <tspan className="b">{c.num} {cableShort(c.cable)}</tspan>
              <tspan x={0} dy={-13}>{c.name.replace(/^DOLAZ (ORMAR )?/i, '')}</tspan>
              {c.rooms.length > 0 && <tspan x={0} dy={-13}>{c.rooms.join(', ').slice(0, 38)}</tspan>}
            </text>
          </g>
        )
      })}
      <text x={20} y={H - 12} className="small">Trasa · jednopolna shema iz dolaza i pravila ormara. Presjeke i osigurače potvrđuje elektro projekt.</text>
    </svg>
  )
})
