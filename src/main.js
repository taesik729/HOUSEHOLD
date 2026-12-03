import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import App from './App.vue'
import router from './router'
import './assets/main.css'

// 안드로이드 하드웨어 뒤로가기 처리.
// 로그인한 상태에서 /login 으로 가면 라우터 가드가 / 로 되돌려 보내서, 처리 코드가 없으면
// 홈에서 뒤로가기를 눌러도 이전 기록(/login)으로 갔다가 다시 홈으로 튕겨 앱이 종료되지 않는다.
if (Capacitor.isNativePlatform()) {
  CapApp.addListener('backButton', () => {
    const path = router.currentRoute.value.path
    if (path === '/' || path === '/login') CapApp.exitApp()
    else if (path === '/privacy' || path === '/reset-password') router.replace('/login')
    else router.back()
  })
}

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')
