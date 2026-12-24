<script setup lang="ts">
/** 农场风图标：统一用内联 SVG，单文件离线版不依赖 emoji 字体或外部资源 */
export type IconName =
  | 'coin'
  | 'book'
  | 'seed'
  | 'ticket'
  | 'task'
  | 'gear'
  | 'sprout'
  | 'star'
  | 'lock'
  | 'check'
  | 'clock'
  | 'close'
  | 'arrow'
  | 'help'
  | 'flask'

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 24 })
</script>

<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <template v-if="name === 'coin'">
      <circle cx="12" cy="12" r="10" fill="#e89000" />
      <circle cx="12" cy="11.4" r="8.1" fill="#ffd23f" />
      <circle cx="12" cy="11.4" r="6.2" fill="none" stroke="#fff0a8" stroke-width="1.2" />
      <path
        d="M8.6 7.8 12 11.8l3.4-4M12 11.8v5M9 12.6h6M9 14.8h6"
        stroke="#9c5a00"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </template>

    <template v-else-if="name === 'book'">
      <path d="M3.5 5.2c2.8-.9 5.6-.9 8.5 0v13.2c-2.9-.9-5.7-.9-8.5 0z" fill="#3d8fe2" />
      <path d="M20.5 5.2c-2.8-.9-5.6-.9-8.5 0v13.2c2.9-.9 5.7-.9 8.5 0z" fill="#6fb8ff" />
      <path
        d="M3.5 5.2c2.8-.9 5.6-.9 8.5 0v13.2c-2.9-.9-5.7-.9-8.5 0zM20.5 5.2c-2.8-.9-5.6-.9-8.5 0v13.2c2.9-.9 5.7-.9 8.5 0z"
        stroke="#225a9f"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
      <path d="M6.4 8.8h3M6.4 11.6h3M14.6 8.8h3M14.6 11.6h3" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" />
    </template>

    <template v-else-if="name === 'seed'">
      <path d="M12 4.2c0-1.4.8-2.5 2.4-2.9-.1 1.7-1 2.7-2.4 2.9z" fill="#57b62f" />
      <path d="M12 4.2c0-1.3-.8-2.3-2.2-2.7.1 1.5.9 2.5 2.2 2.7z" fill="#86d94c" />
      <path d="M8.2 6.8c0-1.8 1.5-2.8 3.8-2.8s3.8 1 3.8 2.8l1.8 9.4c.4 2.3-1 4.1-3.3 4.1H9.7c-2.3 0-3.7-1.8-3.3-4.1z" fill="#e9b66a" stroke="#8a5528" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M8.4 7.4c2.3.7 4.9.7 7.2 0" stroke="#8a5528" stroke-width="2" stroke-linecap="round" />
      <circle cx="12" cy="13.4" r="2.6" fill="#fff3cf" stroke="#c98a3a" stroke-width="1.2" />
      <path d="M12 11.8v3.2" stroke="#c98a3a" stroke-width="1.2" stroke-linecap="round" />
    </template>

    <template v-else-if="name === 'ticket'">
      <path
        d="M2.8 8.2a2 2 0 0 1 2-2h14.4a2 2 0 0 1 2 2v1.3a2.4 2.4 0 0 0 0 4.8v1.5a2 2 0 0 1-2 2H4.8a2 2 0 0 1-2-2v-1.5a2.4 2.4 0 0 0 0-4.8z"
        fill="#ff8a3c"
        stroke="#a4470f"
        stroke-width="1.4"
      />
      <path d="M8.6 6.8v10.4" stroke="#ffe9c9" stroke-width="1.5" stroke-dasharray="2 2" stroke-linecap="round" />
      <path d="M14.2 8.8 12 11.9h2.9l-2.3 3.4" stroke="#fff8e6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </template>

    <template v-else-if="name === 'task'">
      <rect x="4.5" y="4" width="15" height="17.5" rx="3" fill="#b56b2d" stroke="#6b3b16" stroke-width="1.4" />
      <rect x="7" y="6.6" width="10" height="12.4" rx="1.8" fill="#fffaf0" />
      <rect x="8.5" y="2.2" width="7" height="4" rx="1.8" fill="#ffcf4a" stroke="#8a5528" stroke-width="1.3" />
      <path d="M9.2 10.2h5.6M9.2 12.8h5.6" stroke="#c9a57a" stroke-width="1.5" stroke-linecap="round" />
      <path d="m9.4 15.9 1.6 1.6 3.2-3.3" stroke="#3f9a27" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </template>

    <template v-else-if="name === 'gear'">
      <circle cx="12" cy="12" r="6.2" fill="none" stroke="#8a5528" stroke-width="4.2" stroke-dasharray="2.7 2.15" />
      <circle cx="12" cy="12" r="5.9" fill="#b8743a" stroke="#6b3b16" stroke-width="1.3" />
      <circle cx="12" cy="12" r="2.4" fill="#fff3d6" stroke="#6b3b16" stroke-width="1.2" />
    </template>

    <template v-else-if="name === 'sprout'">
      <path d="M12 21v-8.6" stroke="#2f7d1c" stroke-width="2.4" stroke-linecap="round" />
      <path d="M12 14.6C6.8 14.8 4.4 12.2 4.4 8.2c4.8-.3 7.4 2 7.6 6.4z" fill="#62c534" stroke="#2f7d1c" stroke-width="1.2" />
      <path d="M12 11.8c.2-4.4 2.6-6.8 7.2-7 .1 4.6-2.4 6.9-7.2 7z" fill="#8bdc4d" stroke="#2f7d1c" stroke-width="1.2" />
      <path d="M5 21h14" stroke="#8a5528" stroke-width="2.2" stroke-linecap="round" />
    </template>

    <template v-else-if="name === 'star'">
      <path
        d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
        fill="#ffd23f"
        stroke="#b8730c"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M12 5.8v5" stroke="#fff3b0" stroke-width="1.6" stroke-linecap="round" />
    </template>

    <template v-else-if="name === 'lock'">
      <path d="M7.4 10.5V8a4.6 4.6 0 0 1 9.2 0v2.5" fill="none" stroke="#9a7b5c" stroke-width="2.2" stroke-linecap="round" />
      <rect x="4.8" y="10" width="14.4" height="11" rx="3" fill="#d9b382" stroke="#7a4a22" stroke-width="1.6" />
      <circle cx="12" cy="14.8" r="1.9" fill="#7a4a22" />
      <path d="M12 15.8v2.4" stroke="#7a4a22" stroke-width="1.8" stroke-linecap="round" />
    </template>

    <template v-else-if="name === 'check'">
      <circle cx="12" cy="12" r="10" fill="#4fae2d" />
      <path d="m7 12.4 3.3 3.3L17 8.8" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
    </template>

    <template v-else-if="name === 'clock'">
      <circle cx="12" cy="12" r="9.4" fill="#fff6dc" stroke="#8a5528" stroke-width="2" />
      <path d="M12 7v5.4l3.6 2.2" fill="none" stroke="#7a4a22" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </template>

    <template v-else-if="name === 'flask'">
      <path d="M9.2 3.4h5.6" stroke="#6b4a8a" stroke-width="2.2" stroke-linecap="round" />
      <path
        d="M10.4 3.8v5.1L5.5 17c-.9 1.7.3 3.7 2.2 3.7h8.6c1.9 0 3.1-2 2.2-3.7l-4.9-8.1V3.8z"
        fill="#e6f6ff"
        stroke="#5a3b80"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M8.2 14.6h7.6l2.1 3.4c.2.6-.2 1.2-.8 1.2H6.9c-.6 0-1-.6-.8-1.2z" fill="#7ddc6c" />
      <circle cx="10.4" cy="13.2" r="0.9" fill="#b8f0ff" />
      <circle cx="13.6" cy="15.4" r="0.7" fill="#b8f0ff" />
    </template>

    <template v-else-if="name === 'close'">
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    </template>

    <template v-else-if="name === 'arrow'">
      <path d="M4 12h14M12.5 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    </template>

    <template v-else>
      <circle cx="12" cy="12" r="9.4" fill="#fff6dc" stroke="#8a5528" stroke-width="2" />
      <path d="M9.4 9.3a2.7 2.7 0 1 1 4 2.4c-1 .6-1.4 1.2-1.4 2.2" fill="none" stroke="#7a4a22" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="12" cy="17" r="1.3" fill="#7a4a22" />
    </template>
  </svg>
</template>

<style scoped>
.app-icon {
  display: block;
  flex: none;
  overflow: visible;
}
</style>
