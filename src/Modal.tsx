import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const backdropPress = useRef(false)
  const start = useRef<number | null>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (dialog.closest('[data-motion=true]')) dialog.dataset.enter = ''
    dialog.showModal()
    return () => dialog.close()
  }, [])
  function dismiss() {
    const dialog = ref.current!
    if (dialog.hasAttribute('data-closing')) return
    if (!dialog.closest('[data-motion=true]')) return close()
    // Finish from the current drag offset. Keep the native modal and focus
    // trap active until the backdrop is out, even on a quick double tap.
    const sheet = getComputedStyle(dialog.querySelector('.sheet-head')!).touchAction === 'none'
    const distance = sheet ? Math.min(104, innerHeight - dialog.getBoundingClientRect().top) : 10
    dialog.dataset.closing = ''
    start.current = null
    const exit = dialog.animate(
      [
        { opacity: getComputedStyle(dialog).opacity, transform: getComputedStyle(dialog).transform },
        { opacity: 0, transform: 'translateY(' + distance + 'px)' },
      ],
      { duration: 145, easing: 'cubic-bezier(.42,0,.75,.62)', fill: 'forwards', id: 'dismiss' },
    )
    exit.onfinish = () => {
      if (ref.current === dialog) close()
    }
  }
  function end() {
    if (!ref.current || ref.current.hasAttribute('data-closing')) return
    start.current = null
    delete ref.current.dataset.dragging
    ref.current.style.removeProperty('translate')
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onAnimationEnd={(e) => {
        if (e.target === ref.current) delete ref.current!.dataset.enter
      }}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onPointerDown={(e) => {
        // Touch releases on rank eight can fire a synthetic click after
        // opening the promotion dialog. A real backdrop tap starts here.
        backdropPress.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (backdropPress.current && e.target === ref.current) dismiss()
        backdropPress.current = false
      }}
    >
      <div className="sheet">
        <div
          className="sheet-head"
          onPointerDown={(e) => {
            if (
              !e.isPrimary ||
              e.pointerType === 'mouse' ||
              (e.target as Element).closest('button') ||
              getComputedStyle(e.currentTarget).touchAction !== 'none'
            )
              return
            start.current = e.clientY
            ref.current!.dataset.dragging = ''
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (start.current === null || !e.isPrimary) return
            ref.current!.style.translate = '0 ' + Math.max(0, e.clientY - start.current) + 'px'
          }}
          onPointerUp={(e) => {
            if (start.current === null || !e.isPrimary) return
            if (e.clientY - start.current > 72) return dismiss()
            end()
          }}
          onLostPointerCapture={end}
          onPointerCancel={end}
        >
          <h2 id={id} tabIndex={-1} autoFocus>
            {title}
          </h2>
          <button className="sheet-close" aria-label="Close" onClick={dismiss}>
            <X aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
