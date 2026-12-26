import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Tres from '@tresjs/core'
import App from './App.vue'

createApp(App).use(createPinia()).use(Tres).mount('#app')
