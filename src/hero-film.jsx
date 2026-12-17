import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { image, media, useText } from './ui'

export function HeroFilm({ id, suspended, onNext }) {
  const [motion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)'))
  const [enabled, setEnabled] = useState(() => !motion.matches && !navigator.connection?.saveData)
  useEffect(() => {
    const reduce = () => {
      if (motion.matches) setEnabled(false)
    }
    motion.addEventListener('change', reduce)
    return () => motion.removeEventListener('change', reduce)
  }, [motion])

  // Keep the visitor's pause choice across slides, but only mount one decoder.
  return (
    <Film
      key={id}
      id={id}
      enabled={enabled && !suspended}
      setEnabled={setEnabled}
      onNext={onNext}
    />
  )
}

function Film({ id, enabled, setEnabled, onNext }) {
  const t = useText()
  const video = useRef(null)
  const ring = useRef(null)
  const [visible, setVisible] = useState(false)
  const autoPlay = enabled && visible
  const [state, setState] = useState('idle')
  const playing = state === 'playing'
  const label = playing ? t('Pause film', '暂停影片') : t('Play film', '播放影片')

  useEffect(() => {
    const element = video.current
    let inView = false
    const update = () => setVisible(inView && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      update()
    })
    observer.observe(element)
    document.addEventListener('visibilitychange', update)
    return () => {
      element.pause()
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  function play() {
    // A blocked autoplay leaves the poster and play button available for a tap.
    video.current.play().catch(() => {
      if (video.current?.paused) setState((s) => (s === 'playing' ? 'paused' : s))
    })
  }
  useEffect(() => {
    if (!autoPlay) video.current.pause()
    else if (video.current.paused) play()
  }, [autoPlay])

  function toggle() {
    if (playing) video.current.pause()
    else play()
    setEnabled(!playing)
  }

  return (
    <>
      <video
        ref={video}
        className={'landscape ' + id + (playing || state === 'paused' ? ' active' : '')}
        src={media('/films/' + id + '.mp4')}
        poster={image(id)}
        preload="none"
        autoPlay={autoPlay}
        muted
        playsInline
        aria-hidden="true"
        onEnded={autoPlay ? onNext : undefined}
        onPlaying={() => setState('playing')}
        onPause={() => setState((s) => (s === 'playing' ? 'paused' : s))}
        onError={() => setState('error')}
        onTimeUpdate={({ currentTarget: film }) => {
          if (!ring.current || !film.duration) return
          ring.current.style.transitionDuration = film.currentTime < 0.35 ? '0s' : '0.25s'
          ring.current.style.strokeDashoffset = 100 - (100 * film.currentTime) / film.duration
        }}
      />
      {state !== 'error' && (
        <button className="filmToggle" type="button" onClick={toggle} aria-label={label} title={label}>
          <span aria-hidden="true">
            <svg viewBox="0 0 48 48" className="filmDial">
              <circle cx="24" cy="24" r="22" />
              <circle cx="24" cy="24" r="22" pathLength="100" ref={ring} />
            </svg>
            {playing ? <Pause /> : <Play />}
          </span>
          {label}
        </button>
      )}
    </>
  )
}
