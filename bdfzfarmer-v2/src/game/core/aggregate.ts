/**
 * 缩略视图（相机拉远）用的地块聚合（v0.20）：
 * - 已种植且相连（四邻）的地块，若种植的作物种类（物种集合）相同，则并成一个连通区域；
 * - 每个区域输出：外边界框线段（用于画一个框）、中心点（放作物类型图标，多种则都列）、
 *   作物物种列表；试验田与普通农田同样参与聚合（试验田里的小区作物按物种计入）；
 * - 实验室（use==='lab'）不单独框选也不参与连通，而是：相邻它的试验田会在中间多一个「实验室」小标志。
 * 纯函数，不依赖 Vue/Three，便于 vitest 测试。
 */
import type { FieldState, GameState } from './state'

/** 相机缩到小于该值时切到「缩略聚合显示」：不画精确植株，只画框 + 图标 */
export const AGGREGATE_ZOOM = 0.8

/** 地块半边长（世界单位；地块间距 2，可见顶面约 1.86 宽） */
export const AGG_HALF = 0.93

export interface AggCell {
  x: number
  y: number
}

export interface AggSegment {
  x1: number
  z1: number
  x2: number
  z2: number
}

export interface LabBadge {
  x: number
  z: number
}

export interface CropAggregate {
  /** 稳定 key（取区域内最小格坐标 + 物种签名） */
  key: string
  cells: AggCell[]
  /** 区域内种植的物种（去重、排序）；多种都有种植时全部标出 */
  speciesIds: string[]
  /** 区域中心（世界坐标，= 格坐标×2 的均值） */
  cx: number
  cz: number
  /** 区域外边界线段（沿地块边缘，世界坐标） */
  segments: AggSegment[]
  /** 区域内是否含试验田 */
  hasTrial: boolean
  /** 试验田中心需要显示的实验室小标志（仅当该试验田四邻有实验室） */
  labBadges: LabBadge[]
  /** 区域格子数 */
  cellCount: number
}

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

function keyOf(x: number, y: number): string {
  return `${x},${y}`
}

/** 某地块上种植的物种集合（普通农田按株位、试验田按小区植株；空/建筑返回空数组） */
export function fieldCropSpecies(
  state: Pick<GameState, 'plants'>,
  field: FieldState | undefined,
): string[] {
  if (!field) return []
  const set = new Set<string>()
  if (field.use === 'crop' && Array.isArray(field.plantIds)) {
    for (const id of field.plantIds) {
      if (!id) continue
      const p = state.plants[id]
      if (p) set.add(p.speciesId)
    }
  } else if (field.use === 'trial' && field.trial) {
    for (const plot of field.trial.plots) {
      for (const id of plot.plantIds) {
        const p = state.plants[id]
        if (p) set.add(p.speciesId)
      }
    }
  }
  return [...set].sort()
}

/**
 * 把相连且种植相同物种集合的已种植地块聚合成区域。
 * 实验室格（use==='lab'）被排除在聚合外（不单独框选），但会作为「相邻实验室」给试验田打标志。
 */
export function buildAggregates(state: Pick<GameState, 'fields' | 'plants'>): CropAggregate[] {
  interface Node {
    field: FieldState
    sig: string
    species: string[]
  }
  const nodes = new Map<string, Node>()
  const allFields = Object.values(state.fields)
  const labKeys = new Set<string>()
  for (const f of allFields) {
    if (f.use === 'lab') {
      labKeys.add(keyOf(f.x, f.y))
      continue
    }
    if (f.use !== 'crop' && f.use !== 'trial') continue
    const species = fieldCropSpecies(state, f)
    if (!species.length) continue
    nodes.set(keyOf(f.x, f.y), { field: f, sig: species.join('|'), species })
  }

  const visited = new Set<string>()
  const out: CropAggregate[] = []

  for (const [startKey, startNode] of nodes) {
    if (visited.has(startKey)) continue
    // 4 邻接 BFS，仅连接相同物种集合的已种植地块
    const comp: Node[] = []
    const compKeys = new Set<string>()
    const queue: string[] = [startKey]
    visited.add(startKey)
    while (queue.length) {
      const k = queue.shift()!
      const node = nodes.get(k)!
      comp.push(node)
      compKeys.add(k)
      const { x, y } = node.field
      for (const [dx, dy] of DIRS) {
        const nk = keyOf(x + dx, y + dy)
        if (visited.has(nk)) continue
        const nb = nodes.get(nk)
        if (!nb || nb.sig !== startNode.sig) continue
        visited.add(nk)
        queue.push(nk)
      }
    }

    // 边界线段：某条边的邻居不在本区域内 → 画框
    const segments: AggSegment[] = []
    const labBadges: LabBadge[] = []
    let sumX = 0
    let sumZ = 0
    let hasTrial = false
    for (const node of comp) {
      const { x, y } = node.field
      const cx = x * 2
      const cz = y * 2
      sumX += cx
      sumZ += cz
      if (node.field.use === 'trial') {
        hasTrial = true
        const nearLab = DIRS.some(([dx, dy]) => labKeys.has(keyOf(x + dx, y + dy)))
        if (nearLab) labBadges.push({ x: cx, z: cz })
      }
      for (const [dx, dy] of DIRS) {
        if (compKeys.has(keyOf(x + dx, y + dy))) continue
        if (dx === 1) {
          segments.push({ x1: cx + AGG_HALF, z1: cz - AGG_HALF, x2: cx + AGG_HALF, z2: cz + AGG_HALF })
        } else if (dx === -1) {
          segments.push({ x1: cx - AGG_HALF, z1: cz - AGG_HALF, x2: cx - AGG_HALF, z2: cz + AGG_HALF })
        } else if (dy === 1) {
          segments.push({ x1: cx - AGG_HALF, z1: cz + AGG_HALF, x2: cx + AGG_HALF, z2: cz + AGG_HALF })
        } else {
          segments.push({ x1: cx - AGG_HALF, z1: cz - AGG_HALF, x2: cx + AGG_HALF, z2: cz - AGG_HALF })
        }
      }
    }

    const cells = comp
      .map((n) => ({ x: n.field.x, y: n.field.y }))
      .sort((a, b) => a.y - b.y || a.x - b.x)
    const first = cells[0]!
    out.push({
      key: `${first.x},${first.y}:${startNode.sig}`,
      cells,
      speciesIds: startNode.species,
      cx: sumX / comp.length,
      cz: sumZ / comp.length,
      segments,
      hasTrial,
      labBadges,
      cellCount: comp.length,
    })
  }

  return out.sort((a, b) => a.cells[0]!.y - b.cells[0]!.y || a.cells[0]!.x - b.cells[0]!.x)
}
