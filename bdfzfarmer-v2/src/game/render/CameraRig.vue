<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { Box3, Raycaster, Vector2, Vector3, OrthographicCamera } from 'three'
import { useRenderLoop, useTresContext } from '@tresjs/core'
import { fieldHasPlants } from '@/game/core/plants'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { cellKey } from '@/game/core/state'
import { trialPlotAtPoint } from '@/game/core/breed'
import { cameraRef } from './cameraRef'

/**
 * 正交相机：从浮岛的对角方向俯视（yaw 45°，俯角约 40°），
 * 这样每块方岛在屏幕上呈菱形，和原型 [5,5,5] 的观感一致。
 */
const CAM_DIST_H = 16.7
const CAM_Y = 14
const CAM_YAW = Math.PI / 4
const CAM_OFF_X = Math.sin(CAM_YAW) * CAM_DIST_H
const CAM_OFF_Z = Math.cos(CAM_YAW) * CAM_DIST_H

const BASE_HALF_H = 7.2
/** 窄屏（竖屏手机）至少保留的可视世界宽度，避免只能看到半块岛 */
const MIN_HALF_W = 4.2
const MIN_ZOOM = 0.55
const MAX_ZOOM = 1.9

const NPC_POINT = new Vector3(0.66, 0.92, -0.35)

const ui = useUiStore()
const game = useGameStore()
const { camera, renderer } = useTresContext()

const ray = new Raycaster()
const ndc = new Vector2()
const pickBox = new Box3()
const pickHit = new Vector3()

let dom: HTMLCanvasElement | null = null
let ro: ResizeObserver | null = null

interface PointerSample {
  x: number
  y: number
}

const pointers = new Map<number, PointerSample>()
let pressed = false
let dragged = false
let downX = 0
let downY = 0
let lastX = 0
let lastY = 0
let pinchDist = 0
let pinchMidX = 0
let pinchMidY = 0
let panAccum = 0
let zoomAccum = 0
/** 试验田近景下的按下记录（抬手没怎么动才算点小区） */
let focusDown: { id: number; x: number; y: number } | null = null

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
}

/** 当前竖屏/横屏下正交相机的半高（世界单位） */
function effectiveHalfH(): number {
  return Math.max(BASE_HALF_H, MIN_HALF_W / Math.max(0.3, ui.aspect))
}

function setCursor(c: string) {
  if (dom && dom.style.cursor !== c) dom.style.cursor = c
}

function updateViewport() {
  if (!dom) return
  const w = dom.clientWidth || 1
  const h = dom.clientHeight || 1
  ui.aspect = w / h
}

function rayFromEvent(clientX: number, clientY: number) {
  const cam = camera.value
  if (!cam || !dom) return null
  const rect = dom.getBoundingClientRect()
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  ray.setFromCamera(ndc, cam)
  return ray.ray
}

function eventToCell(clientX: number, clientY: number): { x: number; y: number } | null {
  const r = rayFromEvent(clientX, clientY)
  if (!r) return null

  // 先按地块体积（含作物/建筑高度）做盒体拾取：点植株或建筑本体也能选中脚下地块
  let bestT = Infinity
  let bestCell: { x: number; y: number } | null = null
  for (const f of Object.values(game.fields)) {
    if (!f.unlocked) continue
    const tall = f.use === 'lab' || f.use === 'trial' || fieldHasPlants(f)
    const cx = f.x * 2
    const cz = f.y * 2
    pickBox.min.set(cx - 0.95, -0.62, cz - 0.95)
    pickBox.max.set(cx + 0.95, tall ? 1.62 : 0.48, cz + 0.95)
    const hit = r.intersectBox(pickBox, pickHit)
    if (hit) {
      const t = hit.distanceTo(r.origin)
      if (t > 0 && t < bestT) {
        bestT = t
        bestCell = { x: f.x, y: f.y }
      }
    }
  }
  if (bestCell) return bestCell

  // 兜底：地面平面（待购虚影 / 云海）
  if (Math.abs(r.direction.y) < 1e-6) return null
  const t = -r.origin.y / r.direction.y
  if (t < 0) return null
  const hit = r.origin.clone().add(r.direction.clone().multiplyScalar(t))
  if (Math.abs(hit.x) > 190 || Math.abs(hit.z) > 190) return null
  return { x: Math.round(hit.x / 2), y: Math.round(hit.z / 2) }
}

function isOverNpc(clientX: number, clientY: number): boolean {
  const r = rayFromEvent(clientX, clientY)
  if (!r) return false
  const toNpc = NPC_POINT.clone().sub(r.origin)
  const t = toNpc.dot(r.direction)
  if (t <= 0) return false
  const closest = r.origin.clone().add(r.direction.clone().multiplyScalar(t))
  return closest.distanceTo(NPC_POINT) < 0.44
}

/** 试验田近景：光线打到小区顶面，换算成小区序号（没打中返回 null） */
function trialPlotFromEvent(clientX: number, clientY: number): number | null {
  const focus = ui.trialScene
  if (!focus) return null
  const f = game.fields[cellKey(focus.x, focus.y)]
  const plots = f?.trial?.plots
  if (!f || !plots) return null
  const r = rayFromEvent(clientX, clientY)
  if (!r) return null
  const planeY = 0.47
  if (Math.abs(r.direction.y) < 1e-6) return null
  const t = (planeY - r.origin.y) / r.direction.y
  if (t <= 0) return null
  const hx = r.origin.x + r.direction.x * t
  const hz = r.origin.z + r.direction.z * t
  return trialPlotAtPoint(plots, hx - f.x * 2, hz - f.y * 2)
}

/**
 * 屏幕像素位移 → 地面平移。
 * rightH 为相机右方向在地面的投影，upH 为屏幕上方向在地面的投影；
 * 纵向除以 sin(俯角)，保证拖动时地图 1:1 跟手（斜视角下尤其重要）。
 */
function panBy(dx: number, dy: number) {
  const cam = camera.value
  if (!cam || !dom) return
  cam.updateMatrixWorld()
  const e = cam.matrixWorld.elements
  const right = new Vector3(e[0]!, 0, e[2]!)
  if (right.lengthSq() < 1e-8) return
  right.normalize()
  const upXZ = new Vector3(e[4]!, 0, e[6]!)
  const sinPitch = Math.max(0.25, upXZ.length())
  upXZ.normalize()
  const wpp = (2 * effectiveHalfH()) / Math.max(1, dom.clientHeight) / ui.zoom
  const delta = right.multiplyScalar(-dx * wpp).add(upXZ.multiplyScalar((dy * wpp) / sinPitch))
  ui.camX += delta.x
  ui.camZ += delta.z
}

function applyZoom(next: number) {
  ui.zoom = clampZoom(next)
}

function handleHover(clientX: number, clientY: number) {
  if (ui.trialScene) {
    const plot = trialPlotFromEvent(clientX, clientY)
    ui.trialHoverPlot = plot
    setCursor(plot !== null ? 'pointer' : 'default')
    return
  }
  if (isOverNpc(clientX, clientY)) {
    setCursor('pointer')
    ui.setHover(null)
    return
  }
  const cell = eventToCell(clientX, clientY)
  if (cell && (game.fields[cellKey(cell.x, cell.y)] || game.frontierSet.has(cellKey(cell.x, cell.y)))) {
    ui.setHover(cell)
    setCursor('pointer')
  } else {
    ui.setHover(null)
    setCursor('grab')
  }
}

function handleTap(clientX: number, clientY: number) {
  // 试验田近景：直接点 3D 小区
  if (ui.trialScene) {
    const plot = trialPlotFromEvent(clientX, clientY)
    if (plot !== null) ui.trialPickPlot(ui.trialScene.x, ui.trialScene.y, plot)
    return
  }
  // 点击：先判博导小人偶，再判格子
  if (isOverNpc(clientX, clientY)) {
    ui.replayMentorHint()
    return
  }
  const cell = eventToCell(clientX, clientY)
  if (!cell) {
    ui.clearSelection()
    return
  }
  const k = cellKey(cell.x, cell.y)
  if (game.fields[k] || game.frontierSet.has(k)) {
    ui.selectCell(cell.x, cell.y)
  } else {
    ui.clearSelection()
  }
}

function onPointerDown(e: PointerEvent) {
  if (ui.trialScene) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    focusDown = { id: e.pointerId, x: e.clientX, y: e.clientY }
    try {
      dom?.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    return
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (e.pointerType !== 'mouse') e.preventDefault()
  try {
    dom?.setPointerCapture(e.pointerId)
  } catch {
    /* ignore */
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

  if (pointers.size === 1) {
    pressed = true
    dragged = false
    downX = lastX = e.clientX
    downY = lastY = e.clientY
    panAccum = 0
    setCursor('grabbing')
    if (e.pointerType !== 'mouse') ui.setHover(null)
    return
  }

  if (pointers.size === 2) {
    // 第二根手指落下 → 进入双指捏合缩放 + 双指平移，本次手势不再触发点选
    dragged = true
    const pts = [...pointers.values()]
    const a = pts[0]!
    const b = pts[1]!
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
    pinchMidX = (a.x + b.x) / 2
    pinchMidY = (a.y + b.y) / 2
    zoomAccum = 0
    ui.setHover(null)
  }
}

function onPointerMove(e: PointerEvent) {
  const p = pointers.get(e.pointerId)
  if (!p) {
    // 鼠标悬停预览（触屏没有 hover）
    if (e.pointerType === 'mouse') handleHover(e.clientX, e.clientY)
    return
  }
  p.x = e.clientX
  p.y = e.clientY

  // 双指：捏合缩放 + 中点平移
  if (pointers.size >= 2) {
    const pts = [...pointers.values()]
    const a = pts[0]!
    const b = pts[1]!
    const dist = Math.hypot(a.x - b.x, a.y - b.y)
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    if (pinchDist > 0 && dist > 0) {
      applyZoom(ui.zoom * (dist / pinchDist))
      zoomAccum += Math.abs(dist - pinchDist) * 0.9
      if (zoomAccum > 24 && game.tutorial.mode === 'guided' && game.tutorial.guideStep === 'zoom') {
        game.notifyZoom()
      }
    }
    const mdx = mx - pinchMidX
    const mdy = my - pinchMidY
    if (Math.abs(mdx) + Math.abs(mdy) > 0.5) {
      panBy(mdx, mdy)
      panAccum += Math.abs(mdx) + Math.abs(mdy)
      if (panAccum > 28 && game.tutorial.mode === 'guided' && game.tutorial.guideStep === 'pan') {
        game.notifyPan()
      }
    }
    pinchDist = dist
    pinchMidX = mx
    pinchMidY = my
    return
  }

  // 单指/鼠标拖动平移
  if (pressed) {
    const dx = e.clientX - lastX
    const dy = e.clientY - lastY
    lastX = e.clientX
    lastY = e.clientY
    const threshold = e.pointerType === 'touch' ? 9 : 6
    if (!dragged && Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > threshold) dragged = true
    if (dragged) {
      panBy(dx, dy)
      panAccum += Math.abs(dx) + Math.abs(dy)
      if (panAccum > 28 && game.tutorial.mode === 'guided' && game.tutorial.guideStep === 'pan') {
        game.notifyPan()
      }
      ui.setHover(null)
    }
  }
}

function onPointerUp(e: PointerEvent) {
  if (focusDown && focusDown.id === e.pointerId) {
    const moved = Math.hypot(e.clientX - focusDown.x, e.clientY - focusDown.y)
    focusDown = null
    try {
      dom?.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    if (moved < 9) handleTap(e.clientX, e.clientY)
    if (e.pointerType === 'mouse') handleHover(e.clientX, e.clientY)
    return
  }
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  try {
    dom?.releasePointerCapture(e.pointerId)
  } catch {
    /* ignore */
  }

  // 捏合结束仍有一根手指在屏上：转为单指继续拖，但本次手势不再触发点击
  if (pointers.size > 0) {
    dragged = true
    const rest = [...pointers.values()][0]!
    lastX = rest.x
    lastY = rest.y
    downX = rest.x
    downY = rest.y
    pinchDist = 0
    return
  }

  pressed = false
  pinchDist = 0
  if (dragged) {
    setCursor('grab')
    return
  }
  handleTap(e.clientX, e.clientY)
  if (e.pointerType === 'mouse') handleHover(e.clientX, e.clientY)
  else setCursor('grab')
}

function onPointerCancel(e: PointerEvent) {
  if (focusDown && focusDown.id === e.pointerId) focusDown = null
  pointers.delete(e.pointerId)
  if (pointers.size === 0) {
    pressed = false
    dragged = false
    pinchDist = 0
    ui.setHover(null)
    setCursor('grab')
  }
}

function onPointerLeave(e: PointerEvent) {
  if (ui.trialScene) {
    ui.trialHoverPlot = null
    if (e.pointerType === 'mouse') setCursor('grab')
    return
  }
  if (pointers.size === 0) {
    ui.setHover(null)
    if (e.pointerType === 'mouse') setCursor('grab')
  }
}

function onWheel(e: WheelEvent) {
  if (ui.trialScene) return
  e.preventDefault()
  const factor = Math.exp(-e.deltaY * 0.0013)
  applyZoom(ui.zoom * factor)
  zoomAccum += Math.abs(e.deltaY)
  if (zoomAccum > 30 && game.tutorial.mode === 'guided' && game.tutorial.guideStep === 'zoom') {
    game.notifyZoom()
  }
}

function onContextMenu(e: Event) {
  e.preventDefault()
}

function attach() {
  const el = renderer.value?.domElement
  if (!el) {
    requestAnimationFrame(attach)
    return
  }
  dom = el
  cameraRef.dom = el
  dom.style.cursor = 'grab'
  dom.style.touchAction = 'none'
  dom.style.webkitUserSelect = 'none'
  dom.addEventListener('pointerdown', onPointerDown)
  dom.addEventListener('pointermove', onPointerMove)
  dom.addEventListener('pointerup', onPointerUp)
  dom.addEventListener('pointercancel', onPointerCancel)
  dom.addEventListener('pointerleave', onPointerLeave)
  dom.addEventListener('wheel', onWheel, { passive: false })
  dom.addEventListener('contextmenu', onContextMenu)
  updateViewport()
  ro = new ResizeObserver(updateViewport)
  ro.observe(dom)
}

onMounted(attach)

onBeforeUnmount(() => {
  cameraRef.camera = null
  cameraRef.dom = null
  ro?.disconnect()
  if (dom) {
    dom.removeEventListener('pointerdown', onPointerDown)
    dom.removeEventListener('pointermove', onPointerMove)
    dom.removeEventListener('pointerup', onPointerUp)
    dom.removeEventListener('pointercancel', onPointerCancel)
    dom.removeEventListener('pointerleave', onPointerLeave)
    dom.removeEventListener('wheel', onWheel)
    dom.removeEventListener('contextmenu', onContextMenu)
  }
})

const { onLoop } = useRenderLoop()
onLoop(() => {
  const cam = camera.value as OrthographicCamera | undefined
  if (!cam) return
  cameraRef.camera = cam
  // 相机平滑推进（详细查看试验田 / 返回浮岛）
  const tgt = ui.camTarget
  if (tgt) {
    const k = 0.16
    ui.camX += (tgt.x - ui.camX) * k
    ui.camZ += (tgt.z - ui.camZ) * k
    ui.zoom += (tgt.zoom - ui.zoom) * k
    const doneX = Math.abs(tgt.x - ui.camX) < 0.012
    const doneZ = Math.abs(tgt.z - ui.camZ) < 0.012
    const doneZ2 = Math.abs(tgt.zoom - ui.zoom) < 0.006
    if (doneX && doneZ && doneZ2) {
      ui.camX = tgt.x
      ui.camZ = tgt.z
      ui.zoom = tgt.zoom
      ui.camTarget = null
    }
  }
  const halfH = effectiveHalfH()
  const halfW = halfH * ui.aspect
  cam.position.set(ui.camX + CAM_OFF_X, CAM_Y, ui.camZ + CAM_OFF_Z)
  cam.lookAt(ui.camX, 0, ui.camZ)
  cam.left = -halfW
  cam.right = halfW
  cam.top = halfH
  cam.bottom = -halfH
  cam.zoom = ui.zoom
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
})
</script>

<template>
  <TresOrthographicCamera
    :args="[-10, 10, 10, -10, 0.1, 220]"
    :position="[CAM_OFF_X, CAM_Y, CAM_OFF_Z]"
    :manual="true"
  />
</template>
