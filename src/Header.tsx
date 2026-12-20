import {
  BookMarked,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  CloudOff,
  LoaderCircle,
  Moon,
  Settings,
  Sun,
  SunMoon,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import type { useOffline } from './offline'
import { useAppearance } from './appearance'
import { Modal } from './Modal'

export type Sheet =
  | 'more'
  | 'filters'
  | 'transfer'
  | 'settings'
  | 'saved'
  | 'stats'
  | 'offline'
  | 'about'
  | 'grades'
  | null

const appearances = [
  ['system', 'System', SunMoon],
  ['light', 'Light', Sun],
  ['dark', 'Dark', Moon],
] as const

export function Header({
  status,
  audio,
  open,
  toggle,
  home,
  review,
  menu,
}: {
  status: ReturnType<typeof useOffline>['status']
  audio: boolean
  open: (s: Sheet) => void
  toggle: () => void
  home: () => void
  review: boolean
  menu: boolean
}) {
  const { mode, change } = useAppearance()
  const ready = status === 'Offline ready'
  const saving = status === 'Saving offline'
  return (
    <>
      <header className="bar">
        <button
          className="round"
          onClick={home}
          aria-label={review ? 'Return to active puzzle' : 'Choose puzzles'}
          aria-haspopup={review ? undefined : 'dialog'}
        >
          {review ? (
            <ChevronLeft />
          ) : (
            <svg viewBox="0 0 22 22" className="lucide" fill="none" stroke="currentColor" aria-hidden>
              {[2, 13].map((x) =>
                [2, 13].map((y) => <rect key={x + ':' + y} x={x} y={y} rx="1.8" width="7" height="7" />),
              )}
            </svg>
          )}
        </button>
        <b>
          <svg
            className="brand-mark"
            width="20"
            height="20"
            viewBox="0 0 96 96"
            fill="currentColor"
            aria-hidden
          >
            <use href="/knight.svg#mark" />
          </svg>
          Knightfall
        </b>
        <button
          className="round more"
          onClick={() => open('more')}
          aria-haspopup="dialog"
          aria-expanded={menu}
          aria-label="More"
          title={status}
          aria-description={status}
          data-ready={ready}
          data-saving={saving}
        >
          <svg viewBox="0 0 22 22" className="lucide" fill="currentColor" aria-hidden>
            <circle cx="4" cy="11" r="2" />
            <circle cx="11" cy="11" r="2" />
            <circle cx="18" cy="11" r="2" />
          </svg>
        </button>
      </header>
      {menu && (
        <Modal title="Knightfall" close={() => open(null)}>
          <div className="menu">
            <h3 id="appearance">Appearance</h3>
            <div
              className="segmented"
              role="group"
              aria-labelledby="appearance"
              style={{ '--selected': appearances.findIndex(([value]) => value === mode) } as CSSProperties}
            >
              {appearances.map(([value, label, Icon]) => (
                <button key={value} onClick={() => change(value)} aria-pressed={value === mode}>
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
            <div className="menu-group">
              <button onClick={() => open('saved')}>
                <BookMarked />
                Saved puzzles
                <ChevronRight />
              </button>
              <button onClick={() => open('stats')}>
                <ChartColumn />
                Statistics
                <ChevronRight />
              </button>
            </div>
            <div className="menu-group">
              <label className="setting">
                {audio ? <Volume2 /> : <VolumeX />}Sound effects
                <input type="checkbox" role="switch" checked={audio} onChange={toggle} />
              </label>
              <button onClick={() => open('settings')}>
                <Settings />
                Settings
                <ChevronRight />
              </button>
              <button
                onClick={() => open('offline')}
                className="offline-link"
                data-ready={ready}
                aria-label={status}
              >
                {ready ? <CloudCheck /> : saving ? <LoaderCircle className="spin" /> : <CloudOff />}
                {status}
                <ChevronRight />
              </button>
            </div>
            <p role="status">
              {ready
                ? '30,000 puzzles available offline'
                : saving
                  ? 'Saving puzzles and Stockfish on this device…'
                  : 'Check the offline download before your flight.'}
            </p>
          </div>
        </Modal>
      )}
    </>
  )
}
