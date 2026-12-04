# 심플 가계부 — CLAUDE.md

---

## 프로젝트 개요

- **이름**: 심플 가계부
- **패키지**: `com.taesik.household`
- **배포**: Vercel (`https://household-taesik.vercel.app`)
- **GitHub**: https://github.com/taesik729/HOUSEHOLD

---

## 기술 스택

| 항목 | 내용 |
|------|------|
| 프레임워크 | Vue 3 (`<script setup>`) |
| 빌드 | Vite |
| DB/Auth | Supabase |
| 광고 | Google AdMob (`@capacitor-community/admob@5.0.0`) |
| Android | Capacitor v5 |

---

## AdMob 설정

- App ID: `ca-app-pub-4592571865246292~3538251911`
- Banner ID: `ca-app-pub-4592571865246292/8487662975`
- `src/App.vue` 에서 `showAds: true/false` 로 ON/OFF 제어

---

## AdMob 배너 위치 문제 — 원인 및 해결 (2026-07-03)

### 증상
`BannerAdPosition.BOTTOM_CENTER` 설정에도 배너가 상단/중간에 표시됨. 60초 후 광고 새로고침 시 위치 리셋.

### 근본 원인 3가지

**1. `mAdView.getHeight()` 가 1600px 반환 (실제 ~150px)**
- ADAPTIVE_BANNER의 AdView 레이아웃 측정 버그
- `adSize.getHeight() * density` 로 교체해서 해결

**2. CoordinatorLayout `gravity=BOTTOM` 이 실제 화면 하단과 다름**
- CoordinatorLayout 높이가 전체 화면이 아닌 일부만 차지
- `getWindowVisibleDisplayFrame()` 으로 실제 화면 하단 측정 후 `setTranslationY` 로 정확히 이동

**3. 60초마다 광고 새로고침 시 위치 리셋**
- `onAdLoaded()` 재호출 시 `getLocationInWindow()` 가 이미 이동된 위치 반환 → `ty=0` 이 되어 초기 위치로 복귀
- `setTranslationY(0)` 리셋 후 재측정하여 해결

### 최종 해결 코드 (`BannerExecutor.java` — `onAdLoaded()`)

```java
mAdView.post(() -> {
    mAdView.setTranslationY(0); // 리셋 후 측정 (새로고침 대응)

    android.graphics.Rect frame = new android.graphics.Rect();
    activitySupplier.get().getWindow().getDecorView()
        .getWindowVisibleDisplayFrame(frame);

    int[] loc = new int[2];
    mAdView.getLocationInWindow(loc);
    int currentTop = loc[1];

    float density = contextSupplier.get().getResources().getDisplayMetrics().density;
    AdSize sz = mAdView.getAdSize();
    int adH = (sz != null && sz.getHeight() > 0)
        ? (int)(sz.getHeight() * density) : (int)(60 * density);

    mAdView.setTranslationY(frame.bottom - adH - currentTop);
});
```

### 기타 변경사항
- `mAdViewLayout`(RelativeLayout 래퍼) 제거 → `mAdView` 직접 CoordinatorLayout에 추가
- `src/App.vue`: AdMob `SizeChanged` 이벤트로 `--ad-banner-height` CSS 변수 설정 (**2026-12-04 복구** — 한동안 이 코드가 없어서 변수가 항상 0px이었음, 아래 "2026-12-04" 섹션 참고)
- `src/assets/main.css`: `.bottom-nav`, `.btn-fab`, `.modal-overlay` 에 `var(--ad-banner-height, 0px)` 적용
- `scripts/BannerExecutor.java` 저장 + `package.json` postinstall 스크립트로 `npm install` 후에도 수정 보존

---

## AdMob 배너 관련 추가 수정 (2026-07-03)

### 문제 1: 모달(내역 추가/수정) 저장 버튼이 광고 배너에 가려짐

**원인**: `.modal-overlay`의 `padding-bottom`이 `env(safe-area-inset-bottom)`만 있고 광고 높이 미반영

**해결**: `src/assets/main.css`
```css
/* 수정 전 */
.modal-overlay { padding-bottom: env(safe-area-inset-bottom, 0px); }

/* 수정 후 */
.modal-overlay { padding-bottom: calc(var(--ad-banner-height, 0px) + env(safe-area-inset-bottom, 0px)); }
```

### 문제 2: 하단 네비게이션이 광고 배너에 가려짐

**원인**: `notifyListeners(SizeChanged)` 가 `post()` 밖에서 호출되어 AdView 레이아웃 완료 전에 JS로 height가 전달됨 → `--ad-banner-height` 가 0으로 설정되어 하단 네비가 배너 뒤에 숨어버림

**해결**: `BannerExecutor.java` — `notifyListeners(SizeChanged)` 를 `post()` 안으로 이동, 실제 측정된 dp 값 전달
```java
mAdView.post(() -> {
    // ... setTranslationY 계산 ...

    // post() 안에서 실제 dp 높이로 JS에 전달
    int adHeightDp = (sz != null && sz.getHeight() > 0) ? sz.getHeight() : 60;
    final BannerAdSizeInfo sizeInfo = new BannerAdSizeInfo(adHeightDp, adHeightDp);
    notifyListeners(BannerAdPluginEvents.SizeChanged.getWebEventName(), sizeInfo);
});
```

### BannerExecutor.java 수정 보존 방법
`npm install` 시 node_modules 덮어쓰기 방지:
```json
// package.json
"postinstall": "node -e \"require('fs').copyFileSync('scripts/BannerExecutor.java','node_modules/@capacitor-community/admob/android/src/main/java/com/getcapacitor/community/admob/banner/BannerExecutor.java')\""
```

---

## ✅ 해결: 수입/지출 토글 버튼이 화면 크기 설정에 따라 안 보이는 문제 (2026-07-29)

**증상**: 설정 > 디스플레이 > 화면 크게/작게를 크게 설정하면 "내역 추가" 모달에서 수입/지출 토글 버튼이 사라짐

**근본 원인**: 화면 크기(display zoom)를 크게 하면 뷰포트가 작아지는데, `.modal`의 `max-height`가 광고 배너 padding-bottom을 고려하지 않아 모달이 화면 위로 튀어나감 → 수입/지출 버튼이 화면 밖 위쪽으로 밀려남

**해결 방법**: 수입/지출 토글을 고정 헤더(`modal-fixed-hd`)로 분리하고, 날짜~메모만 스크롤되도록 구조 변경

### 수정 파일 1: `src/components/LedgerModal.vue`

```html
<!-- 수정 전: 모달 전체가 스크롤 → 토글 버튼이 위로 밀려남 -->
<div class="modal">
  <div class="modal-hd">...</div>
  <div class="type-toggle">수입/지출</div>  ← 스크롤로 밀려남
  <div class="form-group">날짜</div>
  ...
  <div class="modal-ft">저장</div>
</div>

<!-- 수정 후: 토글은 고정, 날짜~메모만 스크롤 -->
<div class="modal">
  <div class="modal-fixed-hd">          ← 고정 (스크롤 안 됨)
    <div class="modal-hd">...</div>
    <div class="type-toggle">수입/지출</div>
  </div>
  <div class="modal-body">              ← 이 부분만 스크롤
    <div class="form-group">날짜</div>
    ...
  </div>
  <div class="modal-ft">저장</div>
</div>
```

### 수정 파일 2: `src/assets/main.css`

```css
/* 수정 전 */
.modal { padding: 24px 20px 0;
         max-height: 92dvh; overflow-y: auto;
         display: flex; flex-direction: column; gap: 14px; }

/* 수정 후 */
.modal { padding: 0;
         max-height: calc(100dvh - var(--ad-banner-height, 0px) - env(safe-area-inset-bottom, 0px) - env(safe-area-inset-top, 0px) - 16px);
         overflow: hidden;
         display: flex; flex-direction: column; }

.modal-fixed-hd { padding: 24px 20px 0; display: flex; flex-direction: column; gap: 14px;
                  background: var(--bg-card); flex-shrink: 0; }

.modal-body { flex: 1; overflow-y: auto; padding: 14px 20px 0;
              display: flex; flex-direction: column; gap: 14px; }
```

> **MY_TRAVEL에도 동일 패턴 적용 필요** — 모달 구조가 비슷하면 같은 방식으로 수정할 것 (CLAUDE.md에 기록 완료)

---

## Android 빌드 설정 (중요!)

### Gradle 버전 조합 (검증 완료)
- **Gradle**: `8.7` (`gradle-wrapper.properties`)
- **AGP**: `8.3.0` (`build.gradle`)
- **targetSdkVersion**: `36` (`variables.gradle`) — Android 16 대응 (2026-07-29)
- **Gradle JDK**: Android Studio Embedded JDK (jbr)

### 버전 코드
- `android/app/build.gradle` 의 `versionCode` 업로드마다 +1 증가 필요
- 현재: `versionCode 17` (versionName 1.0.3)
- 이력: 12(1.0.1 배너 위치 수정) → 13 → 14(모달 저장버튼 가림·하단네비 가림 수정) → 15 → 16 → 17(화면 크기 설정 시 수입/지출 버튼 가림 수정, targetSdkVersion 36, setTextZoom 100)

### 키스토어
- 경로: `C:\work\FARM\HOUSEHOLD\household-key.jks`
- Key alias: `household`

---

## Android 빌드 트러블슈팅

### 문제 1: Android resource linking failed (RES_TABLE_TYPE_TYPE)
- **원인**: Gradle 8.0.2 + AGP 8.0.0 이 SDK 35 와 호환 안 됨
- **해결**: Gradle 8.7 + AGP 8.3.0 으로 업그레이드

### 문제 2: Incompatible Gradle JVM version
- **원인**: Gradle JDK가 JVM 21로 설정됨 (Gradle 8.x는 JDK 17 필요)
- **해결**: Android Studio → Settings → Build Tools → Gradle → Gradle JDK → Embedded JDK 선택

### 문제 3: Could not move temporary workspace
- **원인**: Gradle 캐시 손상
- **해결**: `C:\Users\{user}\.gradle\caches` 삭제 후 Android Studio 재시작

### 문제 4: 버전 코드 중복
- **원인**: 이전에 업로드한 AAB와 동일한 versionCode
- **해결**: `build.gradle` 에서 `versionCode` +1 증가 후 재빌드

---

## Google Play 등록 정보

- 개발자 계정: taesik729@gmail.com
- 계정 ID: 759144036656683947
- 앱 상태: 비공개 테스트 심사 중 (2026-06-09)

---

## Supabase 테이블

- `household_ledger` — 수입/지출 내역
- `household_categories` — 사용자 카테고리 (기본 14개 자동 생성)

---

## 개인정보처리방침

- URL: `https://household-taesik.vercel.app/privacy`
- 파일: `src/views/PrivacyView.vue`

---

## Android APK Safe Area 처리 (필수!)

Capacitor 5는 기본적으로 edge-to-edge 모드로 실행됨.
WebView가 상단 Status Bar / 하단 Navigation Bar 영역까지 침범해서 UI가 겹치는 문제 발생.

### 해결 방법 (HOUSEHOLD에서 검증 완료)

**1. `index.html`** — viewport-fit=cover 추가
```html
<meta name="viewport" content="..., viewport-fit=cover" />
```

**2. `src/assets/main.css`** — safe-area CSS 적용
```css
/* 상단 */
.topbar {
  padding: env(safe-area-inset-top, 0px) 20px 0;
  height: calc(56px + env(safe-area-inset-top, 0px));
  align-items: flex-end;
  padding-bottom: 8px;
}
/* 하단 탭바 */
.bottom-nav {
  bottom: env(safe-area-inset-bottom);
  height: 64px;
}
/* 콘텐츠 영역 */
.content { padding-bottom: calc(80px + env(safe-area-inset-bottom, 0px)); }
/* FAB 버튼 */
.btn-fab { bottom: calc(80px + env(safe-area-inset-bottom, 0px)); }
```

**3. `android/app/src/main/java/.../MainActivity.java`**
```java
import android.os.Bundle;
import androidx.core.view.WindowCompat;
public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
    }
}
```

**4. `capacitor.config.json`** — StatusBar 설정
```json
"plugins": {
  "StatusBar": {
    "overlaysWebView": false,
    "style": "DEFAULT",
    "backgroundColor": "#ffffff"
  }
}
```

> safe-area-inset-bottom 값 확인: 앱에서 JS로 CSS 변수에 담아 화면에 표시  
> 삼성 갤럭시 3버튼 네비 기준 **48px** 반환 확인됨

---

## 비밀번호 재설정 흐름

- `src/views/LoginView.vue` → `resetPasswordForEmail` 에 `redirectTo: 'https://household-taesik.vercel.app/reset-password'` 하드코딩
- Supabase 대시보드 → Authentication → URL Configuration:
  - **Site URL**: `https://household-taesik.vercel.app`
  - **Redirect URLs**: `https://household-taesik.vercel.app/reset-password` 등록 필수
- `src/supabase/client.js` → `detectSessionInUrl: true` 설정
- `src/router/index.js` → `/reset-password` 경로는 가드 최상단에서 `return true` 처리
- `src/views/ResetPasswordView.vue` → 변경 완료 후 `signOut()` → "앱으로 돌아가세요" 메시지 표시 (웹 로그인 화면으로 이동 안 함)
- **이메일 링크 클릭 흐름**: 네이버/지메일 → 웹 브라우저에서 비밀번호 변경 → 브라우저 닫고 앱에서 로그인

---

## 회원 탈퇴

- `src/views/SettingsView.vue` → `withdraw()` 함수
- 순서: 데이터 삭제(`household_ledger`, `household_categories`) → `supabase.rpc('delete_user')` → `supabase.auth.signOut()` → `localStorage.removeItem('household-auth')` → `window.location.href = '/login'`
- `router.push` 대신 `window.location.href` 사용 (APK에서 router.push 미작동 이슈)

---

## 삼성 카테고리 피커 문제

- 삼성 기기에서 `<select>` 태그 → 전체화면 네이티브 피커로 표시됨
- **해결**: `<select>` 제거 후 커스텀 버튼 그리드(`cat-grid`, `cat-btn`)로 교체
- `src/components/LedgerModal.vue` 에 적용됨

---

## Supabase 인증 문제 디버깅 순서

1. Supabase 대시보드 설정 (Site URL, Redirect URLs) 확인
2. 환경변수 확인
3. 코드 확인

## 알려진 이슈: 한참 뒤 재접속하면 재로그인 요구됨 (미해결, 2026-11-24 보고)

- **증상**: 로그인해두고 며칠~몇 주 안 쓰다가 앱(가계부/여행맛집) 다시 실행하면 로그인이 풀려있어서 재로그인해야 함. 사용자는 "로그아웃 버튼 누르기 전까진 계속 유지돼야 한다"(네이버 등 타 앱 기준)고 기대함 — 정상 동작 아님, 버그로 간주.
- **확인 완료**: `src/supabase/client.js`의 `persistSession: true` 설정은 정상 — 클라이언트 코드 자체의 문제는 아님.
- **유력 용의선(TSUNDOKU에서 똑같은 증상 겪고 원인 찾은 선례)**: HOUSEHOLD·MY_TRAVEL·태식팜 MES가 공유하는 Supabase 프로젝트(`uejotsjmcjhyiitukpuv`)가 **무료 플랜 비활성 자동 일시정지(1주일 기준)**에 걸리면, 저장된 로그인 토큰은 멀쩡해도 그걸 검증해줄 서버 자체가 꺼져있어서 로그인 실패로 보임. TSUNDOKU는 이 문제를 Vercel Cron(`api/keep-alive.js`, 매일 1회 가벼운 쿼리)으로 해결함 — 같은 방식을 이 공유 프로젝트에도 적용하는 게 1순위 후보.
- **확인했으나 아닌 것**: 사용자가 처음에 "앱 데이터 삭제" 때문이라고 생각했는데, 실제로는 데이터 삭제가 아니라 단순히 "시간이 지나서" 발생하는 증상으로 재확인됨(안드로이드 데이터 삭제 후 재로그인 요구는 모든 앱에 공통되는 정상 동작이라 별개 사안).
- **해결 완료 (2026-11-24)**: TSUNDOKU와 동일하게 Vercel Cron keep-alive 적용
  - `api/keep-alive.js` — Supabase에 가벼운 쿼리 1회 실행
  - `vercel.json` — 매일 오전 9시(UTC) Cron 등록 (`"schedule": "0 9 * * *"`)
  - Android 빌드/Play Store 업데이트 불필요 (서버 측 변경만)

---

## 프로젝트 구분 (중요!)

- **심플 가계부** (`com.taesik.household`) — Android APK, Capacitor 앱
- **골프 스코어** (`C:\work\SCORE`) — Android APK, Capacitor 앱
- **AI 병해충 진단** — Android APK, Capacitor 앱
- **태식 팜 MES** — 웹앱 (PWA), APK 아님
- 앱 관련 작업(빌드, 배포, AdMob, Play Console)은 심플 가계부·골프 스코어·병해충 진단에만 해당

---

## 문제 해결 원칙

- **추측으로 코드 수정 금지** — 반드시 로그로 현재 상태를 먼저 확인
- 순서: **로그 확인 → 원인 특정 → 수정 → 로그로 검증**
- 안드로이드 네이티브 이슈는 `adb logcat` 으로 실제 값 확인 후 접근
- 같은 수정을 반복하지 않음 — 이전 시도가 실패했으면 반드시 원인을 먼저 파악

---

## 코드 수정 규칙

- 코드 수정 시 반드시 **수정 전 → 수정 후** 코드블록 형식으로 대화창에 펼쳐서 보여줌
- 터미널 명령어 실행 전 코드블록으로 명령어 먼저 표시
- "실행합니다" 하고 그냥 넘어가지 않음
- 모든 세션에 적용
- **구현 전 설계 먼저**: 새 기능 구현 전 반드시 폴더 구조·상태 흐름을 먼저 설계하고 사용자 확인 후 구현

## 2026-12-04 — 모달 저장 버튼이 광고에 가려지던 문제 (22, 1.0.7)
- **증상**: 내역 추가/수정 모달의 저장 버튼이 하단 광고 배너 밑에 가려짐 (21 배포 후 발견)
- **원인**: `main.css`는 `var(--ad-banner-height, 0px)`를 쓰는데, **이 변수를 설정하는 코드가 `App.vue`에 없었음** → 항상 0px. 위 7월 문서엔 "App.vue에서 설정"이라 적혀 있었지만 실제 코드엔 없었음(문서가 틀림)
- **헛수고**: `.modal-ft`의 padding / margin-bottom / flex-shrink만 3번 바꿨으나(`b3e99c3`, `f0f5688`, `e75eaad`) 변수가 0이라 전부 무효. CSS 수정은 이 변수를 쓰는 한 의미 없음
- **수정**: `App.vue`에서 `AdMob.addListener(BannerAdPluginEvents.SizeChanged)`로 `--ad-banner-height = 배너높이 + margin(60)` 설정. 이벤트가 안 오거나 값이 30~150 밖이면 기본값(90+60=150px) 사용. APK로 폰에서 확인 완료
- **교훈**: CSS 변수를 쓰는 수정은 먼저 **그 변수를 누가 설정하는지 grep**. 문서보다 코드를 믿기. 같은 증상을 두 번 고쳐도 안 되면 방식이 아니라 원인을 의심. 광고는 네이티브라 폰(APK)에서만 확인 가능
- **광고 테스트 주의**: debug APK로 실제 광고 ID 앱을 테스트할 때 본인이 광고를 클릭하지 말 것(무효 트래픽)
- 21(1.0.6): 하드웨어 뒤로가기 수정 / 22(1.0.7): 위 광고 가림 수정 (versionCode 22)
- 로컬 브랜치 `wip-admob`(광고 3초 지연·margin 0·adjustNothing·postinstall 패치)은 7월 최종 해결(margin 60)과 충돌해서 **적용하지 않음**, 보관만
- 공통 점검 항목은 `C:\work\FARM\앱공통체크리스트.md`

## 다음 버전(23) 계획 — AdMob(GMA) SDK 업그레이드 (기한: 2027년 3월 초)
- **상태 (2026-12-04)**: 22(1.0.7) Play 검토 중. 제출 시 "GMA SDK 22.0.0 지원 종료(2026-06-30 sunset)" 경고가 떴고, "이미 해결할 계획 있음"으로 무시하고 제출함
- **조건**: 제출 후 **90일 이내**(2027년 3월 초)에 최신 SDK로 올려야 함. 안 하면 이후 변경사항을 게시할 수 없음
- **원인**: `@capacitor-community/admob` 5.0.0이 `play-services-ads:22.0.0`을 끌어옴 (`node_modules/@capacitor-community/admob/android/build.gradle`의 `playServicesAdsVersion` 기본값). 플러그인 최신은 9.0.0, 프로젝트는 Capacitor 5.7.x
- **이미 시도한 것 (실패)**: `android/variables.gradle`에 `playServicesAdsVersion = '23.6.0'`을 추가 → `:capacitor-community-admob:compileDebugKotlin` 실패 `Unknown Kotlin JVM target: 21`. 변경은 되돌렸고 22 소스에는 없음
- **할 일 순서**
  1. 23은 **광고 SDK 업그레이드만** 한다 (한 버전에 한 가지 목적, 다른 수정 섞지 않기). 22 승인을 확인한 뒤 시작
  2. 플러그인 최신(9.0.0)이 Capacitor 5에서 되는지 확인 (peer dependency, 요구 Capacitor 버전). 안 되면 6/7로 올릴지 비용 판단
  3. 플러그인을 그대로 두는 경우: Kotlin jvmTarget 21 오류 해결 (플러그인 `build.gradle`의 `kotlin_version`/`jvmTarget` 또는 프로젝트에서 강제 지정) 후 `playServicesAdsVersion` 지정
  4. `showBanner` 옵션·이벤트 이름이 바뀌었는지 확인 (`src/App.vue`: `BannerAdPluginEvents.SizeChanged`, `hideBanner`/`resumeBanner`, `margin: 60`)
  5. 빌드: `npm install` → `npm run build` → `npx cap sync android` → **debug APK로 폰에서 확인**
- **폰에서 확인할 것 (광고는 폰에서만 확인 가능)**: 배너가 뜨는지, 22와 같은 위치·높이인지, `--ad-banner-height`가 맞게 설정돼 모달 저장 버튼·하단 메뉴바·+버튼이 안 가려지는지, 입력창 포커스 시 광고가 숨고 닫으면 돌아오는지
- **주의**: debug APK로 실제 광고 ID 앱을 테스트할 때 본인이 광고를 클릭하지 말 것 (무효 트래픽). 실제 광고 ID: 위 "AdMob 설정" 참고
- 가계부만 AdMob 사용. 천하제일걷기·여행맛집·츤도쿠는 광고 없음(2026-12-04 확인) → 해당 없음
- 업그레이드가 어려우면 임시 대안: `src/App.vue`의 `showAds: false`로 광고를 끄고 플러그인을 제거해 경고를 없애는 방법 (수익 포기)

### 23(1.0.8) 진행 결과 (2026-12-04) — 코드 완료, 폰 확인·AAB 대기
- **배경 추가**: 22 설치 후 V3 모바일이 `Adware/Android.Mobiad.1218586`(애드웨어)로 탐지. 안랩 신고는 하지 않고 SDK 업그레이드로 대응하기로 함(탐지가 사라질지는 폰에서 확인해야 앎)
- **지원 상태(Google 안내)**: 22.x는 2026-06-30 sunset, **23.x는 deprecated(2027-06-30 sunset)**, 24.x·25.x 지원 중 → 23.x가 아니라 **25.0.0**으로 올림
- **변경 (3곳)**
  - `android/variables.gradle`: `playServicesAdsVersion = '25.0.0'`, `kotlin_version = '2.2.0'` 추가 (플러그인은 변수를 읽어 SDK/Kotlin 버전을 정함. 플러그인 5.0.0 자체는 그대로)
  - `android/build.gradle` 맨 아래: admob 플러그인 Kotlin 컴파일 `jvmTarget = '17'` 강제 (JDK 21로 빌드 시 Kotlin 21 vs Java 17 "Inconsistent JVM-target" 오류 방지)
  - `android/app/build.gradle`: versionCode 23 / versionName 1.0.8
- **막혔던 과정**: SDK만 올리면 `Unknown Kotlin JVM target: 21`(Kotlin 1.8.20) → Kotlin 1.9.24로 올리니 `Inconsistent JVM-target` → jvmTarget 17 강제 → SDK 25.0.0은 Kotlin 메타데이터 2.2 요구 → Kotlin 2.2.0 → BUILD SUCCESSFUL
- **검증된 것**: `assembleDebug` 성공, 의존성 `play-services-ads:25.0.0`, 병합 매니페스트 권한은 광고용 표준(AD_ID, ACCESS_NETWORK_STATE 등)이고 `APPLICATION_ID` 유지, debug APK 11.7MB
- **아직 검증 안 됨 (폰에서 확인 필요)**: 배너 표시·위치·높이, `--ad-banner-height`로 모달 저장 버튼/메뉴바/+버튼 안 가려짐, 입력창 포커스 시 광고 숨김·복원, V3 탐지 여부. 플러그인 5.0.0(2023)의 `BannerExecutor`가 SDK 25 API로도 런타임에 정상 동작하는지는 컴파일 성공만으로 보장되지 않음
- **주의**: node_modules의 플러그인은 npm install 때 되돌아갈 수 있음(이번 변경은 node_modules를 건드리지 않고 gradle 설정만 바꿈). debug APK 테스트 시 본인이 광고를 클릭하지 말 것
- **폰 확인 결과 (debug APK, 2026-12-04)**: 광고 정상 표시 ✅, 저장 버튼·하단 메뉴바 정상 ✅, **V3 모바일 `Adware/Android.Mobiad` 탐지 사라짐** ✅ (SDK 22.0.0 → 25.0.0). 입력창 포커스 시 광고 숨김·복원은 별도 확인 안 함. **Play 배포본(AAB)에서도 V3가 안 잡는지는 배포 후 확인 필요**. 안랩 오진 신고는 하지 않음
- **AAB 상태 (2026-12-04)**: release AAB 빌드 완료(`android/app/release/app-release.aab`, 20:32, 7.2MB, versionCode 23). Play 업로드·심사 결과는 확인 전. 승인 후 **Play 설치본에서 V3 탐지 여부 재확인**, 스토어 반영 지연이 있으니 새로 설치해서 이전 버전이 오면 업데이트를 한 번 더 누를 것

### 교훈 (V3 탐지 · 광고 SDK) — 체크리스트 `C:\work\FARM\앱공통체크리스트.md`의 "광고(AdMob) 쓰는 앱" 참고
- **광고 SDK가 오래되면 Play 경고뿐 아니라 국내 백신(V3 모바일)이 애드웨어(`Adware/Android.Mobiad.1218586`)로 탐지**할 수 있음. 앱 권한은 `INTERNET` 하나뿐이라 앱 자체가 악성은 아님. 해결은 안랩 오진 신고가 아니라 **SDK 업그레이드(22.0.0 → 25.0.0)**였고, debug APK로 탐지가 사라짐을 폰에서 확인
- SDK 버전은 플러그인이 아니라 `android/variables.gradle`의 `playServicesAdsVersion`으로 정함. 플러그인(`@capacitor-community/admob` 5.0.0)은 Capacitor 메이저 버전에 묶여 있어서(6.x=Capacitor 6, 7.x=7, 8.x=8) 그대로 두고 변수만 바꿈
- Google 지원 현황: 22.x sunset(2026-06-30), 23.x deprecated(2027-06-30 sunset), **24.x·25.x 지원 중**(25.x는 2028-06-30까지). 다음 번 점검 시점: 2028년 상반기 전
- 광고 코드(`src/App.vue`)는 이번에 안 바꿈. 단 플러그인 5.0.0이 SDK 25와 컴파일은 되지만, 향후 SDK를 더 올릴 때 `BannerExecutor` 동작이 깨질 수 있으니 폰 확인 필수
