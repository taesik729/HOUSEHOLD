<template>
  <RouterView />
</template>

<script setup>
import { RouterView } from 'vue-router'
import { onMounted } from 'vue'
import { Capacitor } from '@capacitor/core'

// AdMob 설정 (서버값으로 ON/OFF 제어 가능하도록 분리)
const ADMOB_CONFIG = {
  appId:    'ca-app-pub-4592571865246292~3538251911',
  bannerId: 'ca-app-pub-4592571865246292/8487662975',
  showAds:  true,   // ← 여기서 광고 ON/OFF 제어 (true로 바꾸면 광고 노출)
}

onMounted(async () => {
  // 네이티브 앱(Android/iOS)에서만 AdMob 초기화
  if (!Capacitor.isNativePlatform()) return

  if (!ADMOB_CONFIG.showAds) return

  try {
    const { AdMob, BannerAdSize, BannerAdPosition, BannerAdPluginEvents } = await import('@capacitor-community/admob')
    await AdMob.initialize({
      requestTrackingAuthorization: false,
      testingDevices: [],
      initializeForTesting: false
    })

    // 배너가 차지하는 하단 높이(px)를 CSS 변수로 알려서 모달 저장 버튼·하단 네비가 가려지지 않게 한다.
    // (main.css의 var(--ad-banner-height) 가 이 값을 쓴다. 설정하는 코드가 없으면 항상 0이 되어 효과가 없다)
    const MARGIN = 60          // showBanner margin 과 같은 값
    const FALLBACK_H = 90      // 이벤트 값이 이상할 때 쓰는 적응형 배너 높이 여유값
    const setAdHeight = h => document.documentElement.style.setProperty('--ad-banner-height', h + 'px')
    let reserve = FALLBACK_H + MARGIN
    let kbOpen = false
    setAdHeight(reserve)  // 이벤트가 안 와도 일단 가려지지 않도록 기본값 적용
    AdMob.addListener(BannerAdPluginEvents.SizeChanged, info => {
      const h = Number(info?.height)
      // 플러그인이 레이아웃 전/버그로 0 또는 비정상적으로 큰 값을 줄 수 있어 범위 밖이면 기본값 유지
      reserve = (h >= 30 && h <= 150 ? h : FALLBACK_H) + MARGIN
      if (!kbOpen) setAdHeight(reserve)
    })

    // 키보드가 올라오면 광고 배너가 같이 올라와 입력 화면을 가린다.
    // 입력창에 포커스가 있는 동안은 배너를 숨기고(여백도 0), 끝나면 다시 보여준다.
    const isField = el => !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
    document.addEventListener('focusin', e => {
      if (!isField(e.target) || kbOpen) return
      kbOpen = true
      setAdHeight(0)
      AdMob.hideBanner().catch(() => {})
    })
    document.addEventListener('focusout', () => {
      setTimeout(() => {   // 입력창 → 입력창 이동 중에는 깜빡이지 않도록 잠깐 기다린 뒤 판단
        if (!kbOpen || isField(document.activeElement)) return
        kbOpen = false
        setAdHeight(reserve)
        AdMob.resumeBanner().catch(() => {})
      }, 250)
    })

    await AdMob.showBanner({
      adId:     ADMOB_CONFIG.bannerId,
      adSize:   BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin:   MARGIN,
    })
  } catch (e) {
    console.warn('AdMob error:', e)
  }
})
</script>
