# 치앙마이 2026 여행 앱

부부 2명이 12/9~15 치앙마이 여행 중 휴대폰으로 같이 쓰는 여행 일정 웹앱입니다.
빌드 없이 GitHub Pages에서 바로 열리는 정적 사이트입니다.

- 예상 주소: https://youfy2025.github.io/chiangmai2026/
- 여행 정보의 유일한 출처: [`docs/planning/trip-plan.md`](docs/planning/trip-plan.md)

## 화면

하단 탭: **오늘 / 일정 / 장소 / 쇼핑 / 더보기**

| 탭 | 내용 |
|---|---|
| 오늘 | 오늘 날짜 일정 자동 표시 (여행 전이면 D-day + 12/9 일정, 준비 체크 요약), 다음 일정 강조, 날씨 |
| 일정 | 12/9~15 타임라인, 12/10 A안·B안 탭과 "이 안으로 정하기"(공유), 가게 배치 순서와 구글맵 링크, 방문 체크 |
| 장소 | 카페·신상 카페·맛집·주스·마사지·재즈바·소품샵·향기 쇼핑. 종류·날짜·지역 필터, 휴무일 표시, 방문 체크(공유) |
| 쇼핑 | 선물 대상별(회사 동료, 지인, 양가 부모님, 우리) 체크와 직접 추가·삭제(공유) |
| 더보기 | 예약 정보, 그랩 주소 카드, 투어, 날씨, 환율 계산기, 긴급 연락처, 여행 준비(TDAC QR 링크), 여행 팁, 간단 태국어, 여행 앨범, 공유 설정 |

trip-plan.md에 없는 정보(편명, 숙소 전화번호, 태국어 주소, 대사관 번호, 일부 영업시간 등)는 지어내지 않고
화면에 **확인 필요 / 입력 필요**로 표시합니다. 이런 칸 대부분은 앱에서 바로 입력할 수 있고, 입력값은 두 사람에게 공유됩니다.

## 파일 구조

```
index.html            화면 틀과 하단 탭
css/style.css         디자인
js/app.js             화면 그리기, 라우팅, 날씨, 환율
js/store.js           공유 상태 저장 (Firebase 또는 localStorage)
data/trip.json        여행 데이터 (trip-plan.md를 옮긴 것)
config.js             Firebase 설정 (비어 있으면 이 기기에만 저장)
config.example.js     설정 예시
sw.js                 오프라인 캐시 (서비스 워커)
manifest.webmanifest  홈 화면에 추가용
docs/planning/        여행 계획(trip-plan.md)과 개발 지시사항
```

## 로컬에서 실행

```bash
cd chiangmai2026
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000 열기
```

`index.html`을 파일로 직접 열면(file://) 데이터 파일을 못 읽으니 꼭 로컬 서버로 여세요.

날짜를 바꿔서 확인하고 싶으면 주소 뒤에 `?now=2026-12-12T15:00` 처럼 붙이면 그 시각 기준으로 "오늘" 화면이 나옵니다.

## GitHub Pages 배포

1. GitHub 저장소 → **Settings → Pages**
2. Source: **Deploy from a branch**, Branch: **main**, 폴더: **/(root)** → Save
3. 1~2분 뒤 https://youfy2025.github.io/chiangmai2026/ 에서 열립니다.
4. 휴대폰에서 열고 공유 메뉴 → **홈 화면에 추가** 하면 앱처럼 쓸 수 있습니다.

브랜치: 작업은 `develop`, 배포는 `main`. 확인이 끝나면 `develop`을 `main`에 합쳐서 푸시합니다.

## Firebase 설정 (두 사람 공유)

설정이 없으면 방문 체크·쇼핑 리스트·준비 체크가 **각자 휴대폰에만** 저장됩니다.
두 사람이 같이 보려면 무료 Firebase Realtime Database를 연결하세요. (10분 정도)

1. https://console.firebase.google.com 접속 → **프로젝트 추가** → 이름 예: `chiangmai2026` → Google 애널리틱스는 꺼도 됨 → 만들기
2. 왼쪽 메뉴 **빌드 → Realtime Database** → **데이터베이스 만들기**
   - 위치: **싱가포르(asia-southeast1)** 추천
   - 보안 규칙: **테스트 모드에서 시작** (30일 동안 읽기·쓰기 허용, 여행 기간에 충분)
3. 프로젝트 개요 옆 ⚙️ **프로젝트 설정** → 아래 **내 앱** → 웹 아이콘 `</>` → 앱 닉네임 입력 → 등록
   (Firebase 호스팅은 체크하지 않아도 됨)
4. 화면에 나온 `firebaseConfig` 값을 `config.js`에 붙여넣기:

   ```js
   window.APP_CONFIG = {
     firebase: {
       apiKey: "AIza...",
       authDomain: "chiangmai2026-xxxx.firebaseapp.com",
       databaseURL: "https://chiangmai2026-xxxx-default-rtdb.asia-southeast1.firebasedatabase.app",
       projectId: "chiangmai2026-xxxx",
       appId: "1:...:web:..."
     },
     roomId: "chiangmai2026-원하는-영문숫자"
   };
   ```

   - `databaseURL`이 firebaseConfig에 없으면 Realtime Database 화면 맨 위의 주소를 복사해 넣으세요.
   - `roomId`는 데이터가 저장되는 방 이름입니다. 남이 추측하기 어려운 값으로 바꾸면 좋습니다.
5. `config.js`를 커밋하고 `main`까지 푸시 → 두 휴대폰에서 앱을 새로고침
6. 오른쪽 위 표시가 **공유 중**(초록 점)이면 성공입니다.

참고
- Firebase 웹 설정값(apiKey 등)은 비밀번호가 아니라 공개돼도 되는 값입니다. 대신 데이터는 규칙으로 보호합니다.
- 테스트 모드 30일이 지나면 쓰기가 막힙니다. 계속 쓰려면 Realtime Database → **규칙**을 아래처럼 바꾸세요(방 이름을 아는 사람만 쓰는 수준):

  ```json
  {
    "rules": {
      "trips": {
        "$room": { ".read": true, ".write": true }
      }
    }
  }
  ```
- 공유 연결 전에 한 휴대폰에서 체크해 둔 내용은, 처음 연결할 때 서버가 비어 있으면 자동으로 올라갑니다.
- 인터넷이 끊겨도 마지막으로 본 내용은 보이고, 다시 연결되면 자동으로 맞춰집니다.

## 데이터 수정 (계획이 바뀌었을 때)

여행 정보는 모두 `data/trip.json` 한 파일에 있습니다. 화면 코드는 고치지 않아도 됩니다.

- 일정: `days` → 날짜별 `plans` → `items`(시간표)와 `route`(가게 배치 순서)
  - `"q": "검색어"` 를 넣으면 구글맵 링크가 생깁니다.
  - `"places": ["장소id"]` 로 장소를 연결하면 방문 체크 버튼이 생깁니다.
- 숙소: `stays` → 예약하면 `booked: true`, `status`, `address`, `addressTh`(태국어 주소), `phone`, `booking`(예약번호) 채우기
- 항공 편명: `flights` → `flightNo`
- 장소: `places` → `cat`(종류), `areas`(지역 필터), `days`(추천 날짜), `hours`(영업시간), `closed`(휴무 요일, 0=일 ~ 6=토)
- 쇼핑 기본 품목: `shopping.groups[].items`
- 긴급 연락처: `emergency` → `phone`
- 빈 문자열(`""`)로 두면 화면에 "확인 필요"로 표시됩니다.

순서: `docs/planning/trip-plan.md`가 바뀌면 → `data/trip.json`에 반영 → 로컬 확인 → `develop` 커밋 → `main` 반영.

데이터를 바꾼 뒤 휴대폰에 예전 내용이 보이면 앱을 한 번 닫았다 다시 열거나 새로고침하세요(오프라인 캐시가 다음 접속 때 갱신됩니다).
화면 파일(css/js)을 크게 바꿨다면 `sw.js`의 `CACHE` 이름(`cm2026-v1` → `v2`)을 올려 주세요.

## 날씨·외부 서비스

- 날씨: [Open-Meteo](https://open-meteo.com) 무료 API (키 불필요), 치앙마이 좌표 기준 현재 날씨 + 10일 예보. 마지막 결과는 휴대폰에 저장돼 오프라인에서도 보입니다.
- 지도: 구글맵 검색 링크
- 환율: 기본 1바트 = 40원, 환율 계산기에서 바꿀 수 있음(각 휴대폰에 저장)
