import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { templateCompilerOptions } from '@tresjs/core'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 两种产物：
//   vite build                     → dist/        （多文件，部署 GitHub Pages / Render 用）
//   vite build --mode singlefile   → dist-single/ （全部内联成 1 个 index.html，双击即玩）
export default defineConfig(({ mode }) => {
  const single = mode === 'singlefile'
  return {
    plugins: [vue({ ...templateCompilerOptions }), ...(single ? [viteSingleFile()] : [])],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: single
      ? {
          outDir: 'dist-single',
          copyPublicDir: false,
          // 让所有被引用的资源（模型/贴图/音频/字体）都内联成 data URI
          assetsInlineLimit: 100_000_000,
          cssCodeSplit: false,
          chunkSizeWarningLimit: 100_000,
          rollupOptions: {
            output: { inlineDynamicImports: true },
          },
        }
      : {},
  }
})
