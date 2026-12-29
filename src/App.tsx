import { useEffect, useState } from 'react'
import { loadPersisted, redo, undo, useStore } from './store'
import { Header } from './components/Header'
import { ToolRail } from './components/ToolRail'
import { Sidebar } from './components/Sidebar'
import { PlanCanvas } from './components/PlanCanvas'
import { RoomView } from './components/RoomView'
import { JunctionsView } from './components/JunctionsView'
import { MaterialView } from './components/MaterialView'
import { BoardView } from './components/BoardView'
import { PrintView } from './components/PrintView'
import { PrintBoxView } from './components/PrintBoxView'
import { fileToDataUrl } from './images'
import { open, save } from './persistence'
import { consumeLoginHash } from './github'
import { useMobile } from './mobile'
import { Sheet } from './components/Sheet'
import { TabBar } from './components/TabBar'
import { Tooltip } from './components/Tooltip'

export default function App() {
  const view = useStore((s) => s.view)
  const loaded = useStore((s) => s.loaded)
  const mobile = useMobile()
  const [sheet, setSheet] = useState(false)

  // field mode: no drawing tools on a phone, only select + pan
  useEffect(() => {
    if (!mobile) return
    useStore.getState().setTool('select')
    useStore.getState().setWallTool('select')
  }, [mobile])

  useEffect(() => {
    if (consumeLoginHash()) useStore.setState({ openGitHub: true })
    void loadPersisted()
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()
      if (k === 's') { e.preventDefault(); void save(e.shiftKey) }
      if (k === 'o') { e.preventDefault(); void open() }
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
    }
    const onUnload = (e: BeforeUnloadEvent) => { if (useStore.getState().dirty) e.preventDefault() }
    window.addEventListener('beforeunload', onUnload)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onUnload) }
  }, [])

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const f = e.dataTransfer.files?.[0]
    if (!f || !f.type.startsWith('image/') || view.kind !== 'plan') return
    const { url, w, h } = await fileToDataUrl(f, 3000)
    useStore.getState().patchProject({ planImage: url, planSize: { w, h }, planRotation: 0 })
  }

  if (!loaded) return null
  return (
    <div className={`app ${mobile ? 'mobile' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => void onDrop(e)}>
      <Header />
      <div className="main">
        {view.kind === 'plan' ? (
          mobile ? (
            <>
              <PlanCanvas />
              <Sheet title="Bužiri i sobe" open={sheet} onOpenChange={setSheet}><Sidebar /></Sheet>
            </>
          ) : (
            <>
              <ToolRail />
              <PlanCanvas />
              <Sidebar />
            </>
          )
        ) : view.kind === 'room' ? (
          <RoomView roomId={view.roomId} wall={view.wall} />
        ) : view.kind === 'junctions' ? (
          <JunctionsView elementId={view.elementId} />
        ) : view.kind === 'bom' ? (
          <MaterialView />
        ) : view.kind === 'board' ? (
          <BoardView />
        ) : view.kind === 'print' ? (
          <PrintView roomId={view.roomId} />
        ) : (
          <PrintBoxView elementId={view.elementId} />
        )}
      </div>
      {mobile && <TabBar />}
      <Tooltip />
    </div>
  )
}
