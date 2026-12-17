import { createContext, useContext, useEffect, useRef } from 'react'
import { houses } from '../houses.mjs'
import { X } from 'lucide-react'

export const Locale = createContext(false)
export function useText() {
  const zh = useContext(Locale)
  return (en, cn) => (zh ? cn : en)
}
export function useOutside(ref, close) {
  useEffect(() => {
    function check(event) {
      if (event.key === 'Escape' || !ref.current?.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', check)
    document.addEventListener('keydown', checkEscape)
    function checkEscape(event) {
      if (event.key !== 'Escape') return
      if (ref.current?.querySelector('.popup')) event.preventDefault()
      close()
    }
    return () => {
      document.removeEventListener('pointerdown', check)
      document.removeEventListener('keydown', checkEscape)
    }
  }, [ref, close])
}
export function Drawer({ children, close, busy = false }) {
  const t = useText()
  const ref = useRef()
  useEffect(() => {
    const panel = ref.current
    panel.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      panel.close()
      document.body.style.overflow = ''
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy && !ref.current.querySelector('.popup')) close()
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current && e.clientX < ref.current.getBoundingClientRect().left)
          close()
      }}
    >
      <button className="dismiss" disabled={busy} aria-label={t('Close', '关闭')} onClick={close}>
        <X />
      </button>
      {children}
    </dialog>
  )
}

export function media(path) {
  return path
}
export function image(id) {
  return media('/images/' + id + '.webp')
}
export function useHouses() {
  const t = useText()
  const name = (id) => {
    const h = houses.find((h) => h.id === id)
    return t(h.en, h.zh)
  }
  return {
    lake: [
      name('lake'),
      t('Lakefront residence', '湖畔 · 两卧室'),
      t(
        'A glass gable frames the last light on the peaks. Step out onto the deck for a closer view of the water.',
        '暮光透过山墙的落地窗，落在客厅。走上木露台，湖面就在眼前。',
      ),
    ],
    ridge: [
      name('ridge'),
      t('Alpine retreat', '山间 · 三卧室'),
      t(
        'Gather around the long table above the lake. The open living space looks out across tussock and turquoise water.',
        '三间卧室环绕开阔的起居空间。围坐长桌，望向金色草坡下的蓝湖。',
      ),
    ],
    pine: [
      name('pine'),
      t('Forest hideaway', '林间 · 一卧室'),
      t(
        'A quiet cabin for two among the pines. Leave the lamps low and watch the southern stars appear.',
        '松树环绕的双人小屋。调暗灯光，静待南半球的星空浮现。',
      ),
    ],
  }
}

// Keep the server's clean URLs, and use fragment routes on static project sites.
export function guestHref(path) {
  return import.meta.env.MODE === 'pages' ? '#' + path : path
}
