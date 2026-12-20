import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

interface Props {
  /** The dialog's name, for screen readers. */
  label: string
  onClose: () => void
  /** What is shown, fitted to the screen (a photo, a story card…). */
  children: ReactNode
}

/** How far the photo can be zoomed in (1 = fits the screen). */
const MAX_SCALE = 5

/** Double tap / double click zooms to this. */
const DOUBLE_TAP_SCALE = 2.5

interface View {
  scale: number
  x: number
  y: number
}

const FIT: View = { scale: 1, x: 0, y: 0 }

/** A carousel photo over the whole screen, fitted whole (see ZoomLightbox). */
export function PhotoLightbox({
  src,
  alt,
  onClose,
}: {
  src: string
  alt: string
  onClose: () => void
}) {
  return (
    <ZoomLightbox label={alt} onClose={onClose}>
      <img
        src={src}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        className="max-h-[calc(100svh-2rem)] max-w-full object-contain shadow-[0_20px_60px_rgba(0,0,0,0.5)] sm:max-h-[calc(100svh-5rem)]"
      />
    </ZoomLightbox>
  )
}

/**
 * Something over the whole screen, on a dark backdrop, with a close
 * button. Pinch (two fingers, or the trackpad's pinch) zooms in and out,
 * one finger or the mouse moves the photo around once it's zoomed, and a
 * double tap zooms in or back. Esc, the button or a tap on the dark
 * backdrop closes it.
 */
export function ZoomLightbox({ label, onClose, children }: Props) {
  const { t } = useTranslation()
  const [view, setViewState] = useState<View>(FIT)
  const viewRef = useRef(view)
  const setView = (v: View) => {
    viewRef.current = v
    setViewState(v)
  }
  // While a finger or the mouse is down the photo follows it directly; the
  // double tap's zoom is animated.
  const [touching, setTouching] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)

  // Pointers on the photo right now, and where the gesture started.
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ dist: number; mid: { x: number; y: number }; view: View } | null>(null)
  const moved = useRef(false)
  const lastTap = useRef(0)

  /** Keeps the zoom within bounds and the photo from leaving the screen. */
  // It moves until its edges reach the screen's, and no further; something
  // taller than the screen (a long story card) can be moved along even
  // before any zoom.
  const clamp = (v: View): View => {
    const scale = Math.min(MAX_SCALE, Math.max(1, v.scale))
    const el = stage.current
    const box = content.current
    if (!el || !box) return { ...FIT, scale }
    const maxX = Math.max(0, (box.offsetWidth * scale - el.clientWidth) / 2 + 16)
    const maxY = Math.max(0, (box.offsetHeight * scale - el.clientHeight) / 2 + 16)
    return {
      scale,
      x: Math.min(maxX, Math.max(-maxX, v.x)),
      y: Math.min(maxY, Math.max(-maxY, v.y)),
    }
  }

  /** Fitted to the screen; something taller than it starts at its top. */
  const fit = () => clamp({ scale: 1, x: 0, y: Infinity })

  useEffect(() => {
    setView(fit())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Zooms to `scale` keeping the point (cx, cy), relative to the screen's centre, still. */
  const zoomAt = (from: View, scale: number, cx: number, cy: number): View => {
    const k = Math.min(MAX_SCALE, Math.max(1, scale)) / from.scale
    return clamp({ scale: from.scale * k, x: cx - (cx - from.x) * k, y: cy - (cy - from.y) * k })
  }

  const centre = () => {
    const r = stage.current?.getBoundingClientRect()
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 }
  }

  // Esc closes; the focus goes to the close button while open and back after.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus?.({ preventScroll: true })
    }
  }, [onClose])

  // The wheel never scrolls the page under the viewer; the trackpad's pinch
  // (a wheel event with ctrlKey) zooms. Not passive, so it can be cancelled.
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const c = centre()
      const v = viewRef.current
      if (e.ctrlKey) {
        setView(zoomAt(v, v.scale * Math.exp(-e.deltaY / 100), e.clientX - c.x, e.clientY - c.y))
      } else {
        setView(clamp({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startGesture = () => {
    const pts = [...pointers.current.values()]
    const c = centre()
    if (pts.length >= 2) {
      const [a, b] = pts
      gesture.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2 - c.x, y: (a.y + b.y) / 2 - c.y },
        view: viewRef.current,
      }
    } else if (pts.length === 1) {
      gesture.current = { dist: 0, mid: { x: pts[0].x, y: pts[0].y }, view: viewRef.current }
    } else {
      gesture.current = null
    }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // A pointer the browser no longer tracks: follow it without capture.
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) moved.current = false
    setTouching(true)
    startGesture()
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    const pts = [...pointers.current.values()]
    if (pts.length >= 2 && g.dist > 0) {
      const [a, b] = pts
      const c = centre()
      const mid = { x: (a.x + b.x) / 2 - c.x, y: (a.y + b.y) / 2 - c.y }
      // Zoom about where the fingers started, then follow them as they move.
      const zoomed = zoomAt(
        g.view,
        (g.view.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist,
        g.mid.x,
        g.mid.y
      )
      setView(clamp({ ...zoomed, x: zoomed.x + mid.x - g.mid.x, y: zoomed.y + mid.y - g.mid.y }))
      moved.current = true
    } else if (pts.length === 1) {
      const dx = pts[0].x - g.mid.x
      const dy = pts[0].y - g.mid.y
      if (Math.hypot(dx, dy) > 6) moved.current = true
      setView(clamp({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }))
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const wasPinch = pointers.current.size >= 2
    pointers.current.delete(e.pointerId)
    setTouching(pointers.current.size > 0)
    startGesture()
    if (wasPinch || moved.current || pointers.current.size > 0) return
    // A tap: twice in a row zooms in at that spot, or back out.
    const now = Date.now()
    if (now - lastTap.current < 300) {
      lastTap.current = 0
      const c = centre()
      const v = viewRef.current
      setView(v.scale > 1 ? fit() : zoomAt(v, DOUBLE_TAP_SCALE, e.clientX - c.x, e.clientY - c.y))
    } else {
      lastTap.current = now
    }
  }

  const onPointerCancel = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    setTouching(pointers.current.size > 0)
    startGesture()
  }

  const zoomed = view.scale > 1

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-[200] bg-black/90"
      // A tap on the dark around the photo closes it (only when not zoomed:
      // zoomed, the photo fills the screen and taps belong to it).
      onClick={(e) => {
        if (e.target === e.currentTarget && !zoomed) onClose()
      }}
    >
      <div
        ref={stage}
        className={`absolute inset-0 flex items-center justify-center overflow-hidden p-4 select-none sm:p-10 ${
          zoomed ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        // The page's own pinch and scroll stay off: the gestures are ours.
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={(e) => {
          if (e.target === e.currentTarget && !zoomed && !moved.current) onClose()
        }}
      >
        <div
          ref={content}
          className="flex max-w-full shrink-0 items-center justify-center"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            transition: touching ? 'none' : 'transform 0.25s ease-out',
          }}
        >
          {children}
        </div>
      </div>
      <button
        ref={closeBtn}
        type="button"
        onClick={onClose}
        aria-label={t('gifts.close')}
        className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/30 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>,
    document.body
  )
}
