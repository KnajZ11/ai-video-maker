// Живые схемы ракурсов: 9:16-кадр, где камера и объект показывают движение и точку съёмки.
// Без гифок и сети — SVG с анимацией SMIL прямо в браузере.

const NS = 'http://www.w3.org/2000/svg'
const W = 180
const H = 320
const C = {
  sky: '#1e293b', sky2: '#273449', ground: '#0f172a', road: '#334155', line: '#94a3b8',
  car: '#e2e8f0', dark: '#0b1220', accent: '#f97316', glow: '#fde68a', warm: '#fde68a',
}
let uidCounter = 0

function el(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue
    node.setAttribute(key, String(value))
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child)
  }
  return node
}

function anim(type, values, dur, keyTimes) {
  const attrs = { attributeName: 'transform', type, values: values.join(';'), dur: `${dur}s`, repeatCount: 'indefinite', calcMode: 'linear' }
  if (keyTimes) attrs.keyTimes = keyTimes.join(';')
  return el('animateTransform', attrs)
}

function tween(type, from, to, dur = 3.4, hold = 0.16) {
  return anim(type, [from, from, to, to], dur, [0, hold, 1 - hold, 1])
}

function cycle(type, from, to, dur = 3.2) {
  return anim(type, [from, to, from], dur, [0, 0.5, 1])
}

function zoomWrap(contents, cx, cy, from, to, dur = 3.4) {
  return el('g', { transform: `translate(${cx} ${cy})` },
    el('g', {}, tween('scale', String(from), String(to), dur),
      el('g', { transform: `translate(${-cx} ${-cy})` }, contents)))
}

function blurFilter(id, values, keyTimes, dur) {
  const blur = el('feGaussianBlur', { stdDeviation: '0' })
  blur.appendChild(el('animate', { attributeName: 'stdDeviation', values: values.join(';'), keyTimes: keyTimes.join(';'), dur: `${dur}s`, repeatCount: 'indefinite' }))
  return el('filter', { id, x: '-30%', y: '-30%', width: '160%', height: '160%' }, blur)
}

function carShape() {
  return el('g', {},
    el('path', { d: 'M -46 8 L -40 -6 Q -34 -14 -18 -15 L 10 -15 Q 24 -14 34 -4 L 44 2 Q 48 4 46 10 L 44 14 L -44 14 Z', fill: C.car }),
    el('path', { d: 'M -22 -11 L -13 -21 L 7 -21 L 18 -11 Z', fill: C.road }),
    el('circle', { cx: -26, cy: 14, r: 8.5, fill: C.dark }),
    el('circle', { cx: -26, cy: 14, r: 3.6, fill: C.line }),
    el('circle', { cx: 26, cy: 14, r: 8.5, fill: C.dark }),
    el('circle', { cx: 26, cy: 14, r: 3.6, fill: C.line }),
    el('rect', { x: 43, y: 0, width: 5, height: 5, rx: 1.5, fill: C.glow }),
    el('rect', { x: -10, y: 3, width: 28, height: 3, rx: 1.5, fill: C.accent }),
  )
}

function personShape() {
  return el('g', {},
    el('circle', { cx: 0, cy: -26, r: 11, fill: C.car }),
    el('path', { d: 'M -17 30 L -15 4 Q -12 -11 0 -11 Q 12 -11 15 4 L 17 30 Z', fill: C.car }),
    el('rect', { x: -11, y: 8, width: 22, height: 3, rx: 1.5, fill: C.accent }),
  )
}

function roadDashes(cx, hy, strong) {
  const dashes = []
  let y = hy + 5
  for (let i = 0; i < 7 && y < H - 12; i += 1) {
    const len = 4 + i * 2.4
    const w = 0.9 + i * 0.8
    const top = Math.min(y + len, H)
    dashes.push(el('polygon', {
      points: `${cx - w},${y} ${cx + w},${y} ${cx + w * 1.35},${top} ${cx - w * 1.35},${top}`,
      fill: C.line, opacity: strong ? 0.85 : 0.5,
    }))
    y += len + 5 + i * 2.4
  }
  return dashes
}

function roadScene(p) {
  const hy = p.horizon * H
  const cx = (p.x ?? 0.5) * W
  const cy = p.y * H
  const s = p.scale ?? 0.7
  const half = p.lines ? 126 : 92
  const bg = el('g', {},
    el('rect', { x: -260, y: -60, width: 720, height: 460, fill: C.sky }),
    el('rect', { x: -260, y: hy, width: 720, height: 460 - hy, fill: C.ground }),
    el('circle', { cx: W - 34, cy: 30, r: 16, fill: C.glow, opacity: 0.16 }),
    el('circle', { cx: W - 34, cy: 30, r: 6, fill: C.glow, opacity: 0.5 }),
    el('polygon', { points: `${cx - 7},${hy} ${cx + 7},${hy} ${cx + half},${H} ${cx - half},${H}`, fill: C.road, opacity: 0.94 }),
    el('polygon', { points: `${cx - 6},${hy} ${cx - 4},${hy} ${cx - half + 8},${H} ${cx - half},${H}`, fill: C.line, opacity: p.lines ? 0.8 : 0.45 }),
    el('polygon', { points: `${cx + 4},${hy} ${cx + 6},${hy} ${cx + half},${H} ${cx + half - 8},${H}`, fill: C.line, opacity: p.lines ? 0.8 : 0.45 }),
    ...roadDashes(cx, hy, p.lines),
  )
  if (hy > 64) {
    for (const dx of [-62, 68]) {
      bg.appendChild(el('line', { x1: cx + dx, y1: hy, x2: cx + dx, y2: hy - 48, stroke: C.line, 'stroke-width': 1.6, opacity: 0.38 }))
      bg.appendChild(el('circle', { cx: cx + dx, cy: hy - 48, r: 5, fill: C.glow, opacity: 0.55 }))
    }
  }
  const shape = p.subject === 'person' ? personShape() : carShape()
  let subject = el('g', { transform: `translate(${cx} ${cy}) scale(${s})` }, shape)
  const overlays = []
  const defs = []
  let scene

  switch (p.move) {
    case 'push':
      scene = zoomWrap([bg, subject], cx, cy, 1, 1.36, 3.4)
      break
    case 'pull':
      scene = zoomWrap([bg, subject], cx, cy, 1.36, 1, 3.4)
      break
    case 'crane':
      bg.appendChild(anim('translate', ['0 0', '0 0', '0 16', '0 16'], 3.6, [0, 0.16, 0.84, 1]))
      scene = zoomWrap([bg, subject], cx, cy, 0.88, 1.2, 3.6)
      break
    case 'track':
      bg.appendChild(cycle('translate', '-18 0', '18 0', 2.8))
      scene = el('g', {}, bg, subject)
      break
    case 'orbit':
      bg.appendChild(cycle('translate', '-14 0', '14 0', 3.2))
      subject = el('g', { transform: `translate(${cx} ${cy})` },
        el('g', {}, anim('rotate', ['-7', '7', '-7'], 3.2, [0, 0.5, 1]),
          el('g', { transform: `scale(${s})` }, shape)))
      scene = el('g', {}, bg, subject)
      break
    case 'handheld': {
      const jitter = anim('translate', ['0 0', '1.4 -0.8', '-1 -1.1', '1.2 1', '-0.8 0.6', '0 0'], 0.9, [0, 0.2, 0.4, 0.6, 0.8, 1])
      const wobble = anim('rotate', ['0', '-0.5', '0.4', '-0.3', '0.2', '0'], 1.1, [0, 0.2, 0.4, 0.6, 0.8, 1])
      scene = el('g', { transform: 'translate(90 160)' },
        el('g', {}, wobble, el('g', { transform: 'translate(-90 -160)' },
          el('g', {}, jitter, el('g', {}, bg, subject)))))
      break
    }
    case 'focus': {
      defs.push(blurFilter('p-bg', ['3.2', '3.2', '0.2', '0.2', '3.2'], [0, 0.16, 0.55, 0.8, 1], 3.6))
      defs.push(blurFilter('p-fg', ['0.2', '0.2', '3.2', '3.2', '0.2'], [0, 0.16, 0.55, 0.8, 1], 3.6))
      scene = el('g', {}, el('g', { filter: 'url(#p-bg)' }, bg, subject))
      overlays.push(el('g', { filter: 'url(#p-fg)' },
        el('path', { d: 'M -4 -4 L 74 -4 Q 60 20 42 26 Q 52 46 28 52 Q 22 74 -4 80 Z', fill: C.dark }),
        el('circle', { cx: 86, cy: 20, r: 8, fill: C.dark }),
        el('circle', { cx: 64, cy: 62, r: 7, fill: C.dark })))
      break
    }
    case 'dollyzoom': {
      const bgZoom = el('g', { transform: `translate(${W / 2} ${H / 2})` },
        el('g', {}, tween('scale', '1', '1.42', 3.2),
          el('g', { transform: `translate(${-W / 2} ${-H / 2})` }, bg)))
      const subjZoom = el('g', { transform: `translate(${cx} ${cy})` },
        el('g', {}, tween('scale', String(s), String(s * 0.7), 3.2),
          el('g', {}, shape)))
      scene = el('g', {}, bgZoom, subjZoom)
      break
    }
    case 'whip': {
      defs.push(blurFilter('p-whip', ['0 0', '0 0', '9 1', '9 1', '0 0'], [0, 0.12, 0.34, 0.86, 1], 3.4))
      const swipe = anim('translate', ['0 0', '0 0', '-190 0', '-190 0', '0 0'], 3.4, [0, 0.12, 0.34, 0.86, 1])
      scene = el('g', { filter: 'url(#p-whip)' }, el('g', {}, swipe, el('g', {}, bg, subject)))
      break
    }
    default:
      scene = el('g', {}, bg, subject)
  }

  if (p.shoulder) {
    overlays.push(el('g', {},
      el('circle', { cx: 20, cy: 186, r: 30, fill: C.dark }),
      el('path', { d: 'M -4 324 L -4 214 Q 26 194 54 214 Q 72 230 76 324 Z', fill: C.dark }),
      el('path', { d: 'M 36 322 Q 44 250 66 224', fill: 'none', stroke: C.accent, 'stroke-width': 2, opacity: 0.5 })))
  }
  if (p.foliage && p.move !== 'focus') {
    overlays.push(el('path', { d: 'M -4 -4 L 74 -4 Q 60 20 42 26 Q 52 46 28 52 Q 22 74 -4 80 Z', fill: C.dark }))
  }
  if (p.window) {
    overlays.push(el('path', { d: 'M0 0 H180 V320 H0 Z M 32 54 H148 V270 H32 Z', 'fill-rule': 'evenodd', fill: C.dark, opacity: 0.95 }))
    overlays.push(el('rect', { x: 32, y: 54, width: 116, height: 216, fill: 'none', stroke: C.road, 'stroke-width': 3 }))
  }
  return { scene, overlays, defs }
}

function topScene(p) {
  const bg = el('g', {},
    el('rect', { x: -20, y: -60, width: 220, height: 440, fill: C.ground }),
    el('rect', { x: 56, y: -60, width: 68, height: 440, fill: C.road, opacity: 0.95 }),
    el('line', { x1: 58, y1: -60, x2: 58, y2: 380, stroke: C.line, 'stroke-width': 1.6, opacity: 0.45 }),
    el('line', { x1: 122, y1: -60, x2: 122, y2: 380, stroke: C.line, 'stroke-width': 1.6, opacity: 0.45 }))
  const dashes = el('g', {})
  for (let y = -58; y < 380; y += 48) {
    dashes.appendChild(el('rect', { x: 88.5, y, width: 3, height: 22, rx: 1.5, fill: C.line, opacity: 0.6 }))
  }
  dashes.appendChild(anim('translate', ['0 0', '0 48'], 2.2, [0, 1]))
  bg.appendChild(dashes)
  for (const [tx, ty] of [[28, 40], [152, 92], [32, 210], [150, 258]]) {
    bg.appendChild(el('circle', { cx: tx, cy: ty, r: 17, fill: C.sky2 }))
    bg.appendChild(el('circle', { cx: tx, cy: ty, r: 8, fill: C.sky }))
  }
  const car = el('g', { transform: 'translate(90 208)' },
    el('g', {}, cycle('translate', '0 0', '0 -14', 3.2),
      el('rect', { x: -17, y: -28, width: 34, height: 56, rx: 11, fill: C.car }),
      el('rect', { x: -12, y: -15, width: 24, height: 14, rx: 4, fill: C.road }),
      el('rect', { x: -11, y: 10, width: 22, height: 9, rx: 3, fill: C.road }),
      el('rect', { x: -5, y: -27, width: 10, height: 5, rx: 1.5, fill: C.glow }),
      el('rect', { x: -3, y: 18, width: 6, height: 3, rx: 1, fill: C.accent }),
      el('rect', { x: -22, y: -18, width: 4, height: 10, rx: 2, fill: C.dark }),
      el('rect', { x: 18, y: -18, width: 4, height: 10, rx: 2, fill: C.dark }),
      el('rect', { x: -22, y: 8, width: 4, height: 10, rx: 2, fill: C.dark }),
      el('rect', { x: 18, y: 8, width: 4, height: 10, rx: 2, fill: C.dark })))
  return { scene: el('g', {}, bg, car), overlays: [], defs: [] }
}

function interiorScene(p) {
  const road = el('g', {},
    el('rect', { x: -10, y: -10, width: 200, height: 170, fill: C.sky }),
    el('rect', { x: -10, y: 126, width: 200, height: 120, fill: C.ground }),
    el('circle', { cx: 138, cy: 30, r: 14, fill: C.glow, opacity: 0.18 }),
    el('polygon', { points: '86,126 94,126 190,260 -10,260', fill: C.road, opacity: 0.95 }),
    el('line', { x1: 81, y1: 130, x2: -10, y2: 262, stroke: C.line, 'stroke-width': 2, opacity: 0.5 }),
    el('line', { x1: 99, y1: 130, x2: 190, y2: 262, stroke: C.line, 'stroke-width': 2, opacity: 0.5 }))
  const dashes = el('g', {})
  for (let i = 0; i < 6; i += 1) {
    const y = 120 + i * 24
    const w = 1 + i * 0.9
    dashes.appendChild(el('polygon', { points: `${90 - w},${y} ${90 + w},${y} ${90 + w * 1.3},${y + 12} ${90 - w * 1.3},${y + 12}`, fill: C.line, opacity: 0.55 }))
  }
  dashes.appendChild(anim('translate', ['0 0', '0 24'], 1.6, [0, 1]))
  const cab = el('g', {},
    el('path', { d: 'M -4 324 L -4 232 Q 18 208 58 210 L 184 216 L 184 324 Z', fill: C.dark }),
    el('path', { d: 'M -4 236 Q 18 212 58 214 L 184 220', fill: 'none', stroke: C.road, 'stroke-width': 3 }),
    el('circle', { cx: 48, cy: 276, r: 38, fill: 'none', stroke: C.road, 'stroke-width': 9 }),
    el('circle', { cx: 48, cy: 276, r: 9, fill: C.road }),
    el('line', { x1: 48, y1: 247, x2: 48, y2: 305, stroke: C.road, 'stroke-width': 5 }),
    el('line', { x1: 19, y1: 276, x2: 77, y2: 276, stroke: C.road, 'stroke-width': 5 }),
    el('rect', { x: 74, y: 10, width: 32, height: 10, rx: 3, fill: C.dark }),
    el('line', { x1: 90, y1: 0, x2: 90, y2: 10, stroke: C.dark, 'stroke-width': 3 }))
  return { scene: el('g', {}, road, dashes, cab), overlays: [el('rect', { x: 0, y: 0, width: W, height: 6, fill: C.dark })], defs: [], move: 'drive' }
}

function boxScene() {
  const bg = el('rect', { x: 0, y: 0, width: W, height: H, fill: C.warm })
  const person = el('g', {},
    el('g', {}, cycle('translate', '0 0', '0 5', 2.6),
      el('circle', { cx: 90, cy: 118, r: 25, fill: '#334155' }),
      el('path', { d: 'M 48 236 Q 56 160 90 152 Q 124 160 132 236 Z', fill: '#1e293b' }),
      el('path', { d: 'M 78 112 Q 90 124 102 112', fill: 'none', stroke: C.warm, 'stroke-width': 3, opacity: 0.5 })))
  const product = el('g', {},
    el('rect', { x: 64, y: 222, width: 52, height: 44, rx: 5, fill: C.accent }),
    el('rect', { x: 64, y: 222, width: 52, height: 13, rx: 5, fill: '#fb923c' }),
    el('rect', { x: 84, y: 222, width: 12, height: 44, fill: C.car, opacity: 0.85 }))
  const frame = el('path', {
    d: 'M -4 -4 H 184 V 324 H -4 Z M 36 52 H 144 L 154 252 H 26 Z',
    'fill-rule': 'evenodd', fill: C.dark,
  })
  return { scene: el('g', {}, bg, person, product, frame), overlays: [], defs: [] }
}

function gaugeScene() {
  const ticks = []
  for (let i = 0; i <= 10; i += 1) {
    const angle = (-120 + i * 24) * Math.PI / 180
    const r1 = i % 5 === 0 ? 54 : 58
    const r2 = 64
    ticks.push(el('line', {
      x1: 90 + Math.sin(angle) * r1, y1: 168 - Math.cos(angle) * r1,
      x2: 90 + Math.sin(angle) * r2, y2: 168 - Math.cos(angle) * r2,
      stroke: i >= 8 ? C.accent : C.line, 'stroke-width': i % 5 === 0 ? 3 : 1.6, opacity: i >= 8 ? 0.95 : 0.6,
    }))
  }
  const needle = el('g', { transform: 'translate(90 168)' },
    el('g', {}, anim('rotate', ['-62', '-10', '-62'], 2.8, [0, 0.5, 1]),
      el('line', { x1: 0, y1: 6, x2: 0, y2: -48, stroke: C.accent, 'stroke-width': 3.4, 'stroke-linecap': 'round' }),
      el('circle', { cx: 0, cy: 0, r: 7, fill: C.accent })))
  return {
    scene: el('g', {},
      el('rect', { x: 0, y: 0, width: W, height: H, fill: C.dark }),
      el('circle', { cx: 90, cy: 168, r: 82, fill: C.sky, stroke: C.road, 'stroke-width': 3 }),
      el('circle', { cx: 90, cy: 168, r: 46, fill: 'none', stroke: C.road, 'stroke-width': 1 }),
      ...ticks, needle,
      el('circle', { cx: 90, cy: 168, r: 80, fill: '#fff', opacity: 0.04 })),
    overlays: [], defs: [],
  }
}

function wheelScene() {
  const spokes = []
  for (let i = 0; i < 5; i += 1) {
    const a = (i * 72 - 90) * Math.PI / 180
    spokes.push(el('line', {
      x1: 90 + Math.cos(a) * 14, y1: 160 + Math.sin(a) * 14,
      x2: 90 + Math.cos(a) * 40, y2: 160 + Math.sin(a) * 40,
      stroke: C.line, 'stroke-width': 7, 'stroke-linecap': 'round', opacity: 0.75,
    }))
  }
  const content = el('g', {},
    el('rect', { x: -60, y: -60, width: 300, height: 440, fill: C.ground }),
    el('rect', { x: -60, y: 244, width: 300, height: 140, fill: C.dark }),
    el('rect', { x: -60, y: 60, width: 300, height: 44, fill: C.sky2 }),
    el('circle', { cx: 90, cy: 160, r: 72, fill: C.dark }),
    el('circle', { cx: 90, cy: 160, r: 64, fill: 'none', stroke: C.sky2, 'stroke-width': 10 }),
    el('circle', { cx: 90, cy: 160, r: 46, fill: C.car }),
    el('circle', { cx: 90, cy: 160, r: 16, fill: C.road }),
    ...spokes,
    el('rect', { x: 133, y: 138, width: 14, height: 44, rx: 6, fill: C.accent }))
  return { scene: zoomWrap([content], 90, 160, 1, 1.14, 3.2), overlays: [], defs: [] }
}

export function renderShotPreview(type) {
  uidCounter += 1
  const uid = uidCounter
  const p = type.preview || {}
  let built
  if (p.kind === 'top') built = topScene(p)
  else if (p.kind === 'interior') built = interiorScene(p)
  else if (p.kind === 'box') built = boxScene()
  else if (p.kind === 'gauge') built = gaugeScene()
  else if (p.kind === 'wheel') built = wheelScene()
  else built = roadScene(p)

  const suffix = (defs) => defs.map((node) => {
    const id = node.getAttribute('id')
    if (id) node.setAttribute('id', `${id}-${uid}`)
    return node
  })
  const fixRefs = (node) => {
    if (node.nodeType !== 1) return
    for (const attr of ['filter', 'clip-path']) {
      const value = node.getAttribute(attr)
      if (value && value.startsWith('url(#')) node.setAttribute(attr, `${value.slice(0, -1)}-${uid})`)
    }
    for (const child of node.children) fixRefs(child)
  }
  const defs = []
  const clip = el('clipPath', { id: `clip-${uid}` }, el('rect', { x: 0, y: 0, width: W, height: H, rx: 14 }))
  defs.push(clip)
  for (const node of suffix(built.defs)) defs.push(node)

  const outer = built.scene
  const rotate = p.rotate ? `rotate(${p.rotate} 90 160)` : null
  const content = el('g', { 'clip-path': `url(#clip)` },
    el('g', { transform: rotate || undefined },
      el('g', { transform: 'scale(1.04) translate(-3.5 -6)' }, outer)),
    ...built.overlays.map((node) => {
      // фильтры и маски вынесены в defs с суффиксом uid
      return node
    }),
    el('g', { opacity: 0.5 },
      el('line', { x1: 60, y1: 0, x2: 60, y2: H, stroke: '#fff', 'stroke-width': 0.6, 'stroke-dasharray': '2 4' }),
      el('line', { x1: 120, y1: 0, x2: 120, y2: H, stroke: '#fff', 'stroke-width': 0.6, 'stroke-dasharray': '2 4' }),
      el('line', { x1: 0, y1: 107, x2: W, y2: 107, stroke: '#fff', 'stroke-width': 0.6, 'stroke-dasharray': '2 4' }),
      el('line', { x1: 0, y1: 213, x2: W, y2: 213, stroke: '#fff', 'stroke-width': 0.6, 'stroke-dasharray': '2 4' })),
    el('g', {},
      el('rect', { x: 0, y: 286, width: W, height: 34, fill: '#000', opacity: 0.34 }),
      el('rect', { x: 36, y: 297, width: 108, height: 4, rx: 2, fill: '#fff', opacity: 0.42 }),
      el('rect', { x: 54, y: 306, width: 72, height: 3, rx: 1.5, fill: '#fff', opacity: 0.26 })),
  )
  const svg = el('svg', {
    viewBox: `0 0 ${W} ${H}`, class: 'shot-preview-svg', 'aria-hidden': 'true',
    preserveAspectRatio: 'xMidYMid slice', focusable: 'false',
  }, el('defs', {}, ...defs), el('g', {}, content), el('rect', {
    x: 0.75, y: 0.75, width: W - 1.5, height: H - 1.5, rx: 13.5, fill: 'none', stroke: '#334155', 'stroke-width': 1.5,
  }))
  fixRefs(svg)
  return svg
}
