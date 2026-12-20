import { useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Modal } from './Modal'
import { exportProgress, importProgress, maxFileBytes, type Session } from './progressFile'
import type { Puzzle } from './game'
import { read, write } from './storage'

export function Transfer({
  state,
  deck,
  close,
}: {
  state: Session
  deck: Map<string, Puzzle>
  close: () => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ReturnType<typeof importProgress>>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function saveFile() {
    setError('')
    try {
      const time = read('time', { id: '', seconds: 0 })
      const name = 'Knightfall-' + new Date().toISOString().slice(0, 10) + '.json'
      const file = new File([exportProgress(state, time)], name, { type: 'application/json' })
      // The iOS share sheet offers Save to Files in a standalone web app.
      if (navigator.maxTouchPoints && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
        return
      }
      const link = document.createElement('a')
      link.download = name
      link.href = URL.createObjectURL(file)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setError('Could not save a file. Try again in this browser.')
    }
  }
  async function inspect(file: File) {
    setBusy(true)
    setError('')
    try {
      if (file.size > maxFileBytes) throw new Error('Too large')
      setPreview(importProgress(await file.text(), deck))
    } catch {
      setError('Choose a valid Knightfall progress file. Your current progress is unchanged.')
    } finally {
      setBusy(false)
    }
  }
  function restore() {
    if (!preview) return
    if (!write('session', preview.session)) {
      setError('Could not save your progress. Check the available storage on this device.')
      return
    }
    write('time', preview.time)
    location.reload()
  }
  return (
    <Modal title="Transfer progress" close={close}>
      <div className="transfer">
        {preview ? (
          <>
            <h3>Puzzle #{(preview.session.suspended ?? preview.session.round).number}</h3>
            <p>
              {preview.session.solved.toLocaleString()} solved · {preview.session.saved.length} saved · Best
              streak {preview.session.best}
            </p>
            <p>
              Restoring replaces the progress and bookmarks in this copy of Knightfall. Your settings stay
              the same.
            </p>
            <button className="primary" onClick={restore}>
              Replace progress
            </button>
            <button
              className="outline"
              onClick={() => {
                setPreview(undefined)
                setError('')
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <p>
              Save your current puzzle, stats and bookmarks in a file. On iPhone, choose{' '}
              <b>Save to Files</b> when prompted.
            </p>
            <button className="primary" onClick={saveFile} disabled={busy}>
              <Download />
              Save progress file
            </button>
            <p>
              Open <b>knightfall.goodbran.com</b> or its Home Screen app. In{' '}
              <b>Settings → Transfer progress</b>, choose the file you saved.
            </p>
            <button className="outline" onClick={() => picker.current?.click()} disabled={busy}>
              <Upload />
              {busy ? 'Checking file…' : 'Load progress file'}
            </button>
            <input
              ref={picker}
              type="file"
              accept=".json,application/json"
              aria-label="Progress file"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void inspect(file)
              }}
            />
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
