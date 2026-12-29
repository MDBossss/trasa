import { useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { BREAKERS, boardFor, type PanelCircuit, type RcdId } from '../board'
import { cableShort, type Board, type BoardCircuit } from '../types'
import { Board3D } from './Board3D'
import { BoardSchematic } from './BoardSchematic'

// The board generated from the feed conduits: 3D, single-line diagram and the circuit list. Only what the user
// changes here is stored (project.board); everything else follows the rules in board.ts.

const RCD_LABEL: Record<RcdId, string> = { vani: 'FID VANI', unutra: 'FID UNUTRA', none: 'bez FID-a' }

export function BoardView() {
  const project = useStore((s) => s.project)
  const patchProject = useStore((s) => s.patchProject)
  const plan = useMemo(() => boardFor(project), [project])
  const [sel, setSel] = useState<string | null>(null)
  const [tab, setTab] = useState<'3d' | 'shema'>('3d')
  const svg = useRef<SVGSVGElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(true)

  const setBoard = (b: Partial<Board>) => patchProject({ board: { ...project.board, ...b } })
  const setCirc = (id: string, o: Partial<BoardCircuit>) => {
    const all = { ...project.board?.circuits }
    const next = { ...all[id], ...o }
    for (const k of Object.keys(next) as (keyof BoardCircuit)[]) if (next[k] === undefined) delete next[k]
    if (Object.keys(next).length) all[id] = next; else delete all[id]
    setBoard({ circuits: all })
  }
  // moving a circuit fixes the order of its whole RCD group, so the rest stays where it is
  const move = (c: PanelCircuit, d: -1 | 1) => {
    const list = plan.circuits.filter((x) => x.rcd === c.rcd)
    const i = list.indexOf(c), j = i + d
    if (j < 0 || j >= list.length) return
    const all = { ...project.board?.circuits }
    ;[list[i], list[j]] = [list[j], list[i]]
    list.forEach((x, k) => { all[x.id] = { ...all[x.id], order: k * 10 } })
    setBoard({ circuits: all })
  }
  const where = new Map<string, string>()
  plan.rows.forEach((r, ri) => r.slots.forEach((s) => { if (s.kind === 'mcb') where.set(s.c.id, `red ${ri + 1}, mod. ${s.m + 1}`) }))
  const selC = plan.circuits.find((c) => c.id === sel)
  const nBar = (c: PanelCircuit) => (c.rcd === 'none' ? 'plavi razdjelni blok' : `N ${c.rcd.toUpperCase()}`)

  const download = () => {
    if (!svg.current) return
    const blob = new Blob([new XMLSerializer().serializeToString(svg.current)], { type: 'image/svg+xml' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `jednopolna-shema-${project.name}.svg`.replace(/\s+/g, '-'); a.click(); URL.revokeObjectURL(a.href)
  }
  const print = () => {
    if (!svg.current) return
    const w = window.open('', '_blank'); if (!w) return
    w.document.write(`<!doctype html><title>Jednopolna shema · ${project.name}</title><style>@page{size:A4 landscape;margin:10mm}body{margin:0}svg{width:100%;height:auto}</style>${new XMLSerializer().serializeToString(svg.current)}<script>onload=()=>print()</script>`)
    w.document.close()
  }

  return (
    <div className="material board-view">
      <div className="room-head">
        <h2>Ormar <span className="muted">· {plan.circuits.length} krugova · {plan.rows.length}/{plan.board.rows} reda × {plan.board.modules}</span></h2>
        <nav className="segmented" aria-label="Prikaz ormara">
          <button className={tab === '3d' ? 'on' : ''} aria-pressed={tab === '3d'} onClick={() => setTab('3d')}>3D</button>
          <button className={tab === 'shema' ? 'on' : ''} aria-pressed={tab === 'shema'} onClick={() => setTab('shema')}>Jednopolna shema</button>
        </nav>
        <div className="spacer" />
        {tab === 'shema' && <><button aria-pressed={fit} onClick={() => setFit(!fit)}>{fit ? '100 %' : 'Stani u širinu'}</button><button onClick={() => wrap.current?.requestFullscreen?.()}>⛶ Cijeli zaslon</button><button onClick={download}>SVG</button><button className="primary" onClick={print}>Ispis</button></>}
      </div>
      <div className="material-body"><div className="board-inner">
        <div className="board-stage">
          {tab === '3d' ? <Board3D plan={plan} sel={sel} onSel={setSel} /> : <div ref={wrap} className={'schematic-wrap' + (fit ? ' fit' : '')}><BoardSchematic ref={svg} plan={plan} sel={sel} onSel={setSel} /></div>}
          <aside className="board-info">
            {selC ? (
              <>
                <b>{selC.num} {selC.name}</b>
                <div>{cableShort(selC.cable)} · {selC.breaker} · {RCD_LABEL[selC.rcd]} · {where.get(selC.id)}</div>
                <div>L → {selC.rcd === 'none' ? 'donja' : 'gornja'} stezaljka osigurača · N → {nBar(selC)} · PE → PE sabirnica</div>
                <div className="muted">{selC.why.join(' · ')}</div>
                {selC.loads.length > 0 && <div className="muted">Napaja: {selC.loads.map((e) => e.label).filter(Boolean).join(', ')}</div>}
              </>
            ) : sel === 'KPMO' ? <><b>Dovod iz KPMO</b><div>{cableShort(plan.board.feedCable)}, puna žica bez čahure. {plan.board.mainSwitch ? 'U glavnu sklopku odozgo.' : 'Odozdo u glavne stezaljke razdjelnih blokova (izlazi gore). PE na PE sabirnicu.'}</div></>
              : sel === 'J' ? <><b>Mostovi H07V-K 10 mm² s čahurama</b><div>Iz gornjih rupa smeđeg bloka na C32 i FID-ove (gore L), iz plavog na FID-ove (gore N). Donja L stezaljka FID-a napaja češalj svog reda; red bez FID-a dobiva most lijevim kanalom u drugu komoru stezaljke.</div></>
              : <><b>Pravila</b><div className="muted">Faze u gornje stezaljke, češalj dolje. Blokovi izlazima gore. Svaki FID počinje svoj red. Vanjsko trošilo → FID VANI. Utičnice → B16, svjetla i motori → B10, bojler do 2,2 kW → B10, 6 mm² → C32 bez FID-a. Klik na kabel ili red tablice.</div></>}
          </aside>
        </div>

        <div className="board-settings">
          <label>Redova <input type="number" min={1} max={8} value={plan.board.rows} onChange={(e) => setBoard({ rows: +e.target.value || 3 })} /></label>
          <label>Modula u redu <input type="number" min={8} max={24} value={plan.board.modules} onChange={(e) => setBoard({ modules: +e.target.value || 12 })} /></label>
          <label>Dovod <select value={plan.board.feedCable} onChange={(e) => setBoard({ feedCable: e.target.value })}>{['NYM-J 3x6', 'NYM-J 3x10', 'NYM-J 3x16', 'NYM-J 5x10'].map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="check-row"><input type="checkbox" checked={plan.board.mainSwitch} onChange={(e) => setBoard({ mainSwitch: e.target.checked })} /> Glavna sklopka</label>
          <label className="check-row"><input type="checkbox" checked={plan.board.spd} onChange={(e) => setBoard({ spd: e.target.checked })} /> SPD</label>
        </div>

        <table className="board-table">
          <thead><tr><th>#</th><th>Dolaz</th><th>Kabel</th><th>Osigurač</th><th>FID</th><th>Mjesto</th><th>Napaja</th><th /></tr></thead>
          <tbody>
            {[...plan.circuits].sort((a, b) => (where.get(a.id) ?? '').localeCompare(where.get(b.id) ?? '', 'hr', { numeric: true })).map((c) => {
              const o = project.board?.circuits?.[c.id]
              return (
                <tr key={c.id} className={sel === c.id ? 'on' : ''} onClick={() => setSel(c.id)}>
                  <td className="b">{c.num}</td>
                  <td>{c.name}</td>
                  <td>{cableShort(c.cable)}</td>
                  <td><select aria-label={`Osigurač ${c.num}`} value={c.breaker} className={o?.breaker ? 'manual' : ''} onClick={(e) => e.stopPropagation()} onChange={(e) => setCirc(c.id, { breaker: e.target.value === c.auto.breaker ? undefined : e.target.value })}>{BREAKERS.map((b) => <option key={b}>{b}</option>)}</select></td>
                  <td><select aria-label={`FID ${c.num}`} value={c.rcd} className={o?.rcd ? 'manual' : ''} onClick={(e) => e.stopPropagation()} onChange={(e) => setCirc(c.id, { rcd: e.target.value === c.auto.rcd ? undefined : e.target.value as RcdId })}>{(['vani', 'unutra', 'none'] as const).map((r) => <option key={r} value={r}>{RCD_LABEL[r]}</option>)}</select></td>
                  <td className="muted">{where.get(c.id)}</td>
                  <td className="muted">{c.rooms.join(', ') || '—'}</td>
                  <td className="row-btns" onClick={(e) => e.stopPropagation()}>
                    <button aria-label="Lijevo" title="Pomakni lijevo" onClick={() => move(c, -1)}>←</button>
                    <button aria-label="Desno" title="Pomakni desno" onClick={() => move(c, 1)}>→</button>
                    <button title="Nije u ormaru (npr. dupli bužir)" onClick={() => setCirc(c.id, { off: true })}>Makni</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {plan.hidden.length > 0 && <div className="muted">Nisu u ormaru: {plan.hidden.map((c) => <button key={c.id} className="link" onClick={() => setCirc(c.id, { off: undefined })}>{c.name} ↺</button>)}</div>}
        {project.board?.circuits && Object.keys(project.board.circuits).length > 0 && <button className="link" onClick={() => setBoard({ circuits: undefined })}>Vrati sve krugove na pravila</button>}

        <div className="checks">
          {plan.checks.map((c, i) => <div key={i} className={`check ${c.level === 'err' ? 'err' : c.level === 'warn' ? 'warn' : 'info'}`}>{c.text}</div>)}
        </div>
      </div></div>
    </div>
  )
}
