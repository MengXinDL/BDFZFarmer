import type { OrthographicCamera } from 'three'

/** 相机与画布 DOM 的共享引用（由 CameraRig 写入，DOM 叠加层用来把 3D 位置投到屏幕） */
export const cameraRef: {
  camera: OrthographicCamera | null
  dom: HTMLCanvasElement | null
} = {
  camera: null,
  dom: null,
}
