# 대한민국 해돋이 명소 통합 가이드 (Korea Sunrise Guide)

기상청 날씨누리([해돋이·해넘이명소 안내](https://www.weather.go.kr/w/special/sunrise/sunrise-place.do)) 공식 데이터를 기반으로 전국 **해돋이 명소 134곳 · 해넘이 명소 49곳(총 183곳)**의 일출·일몰 시각, 인터랙티브 지도, 실시간 기상 관측 적합도, 교통편, 실시간 CCTV 현황, 현장 준비 도구를 한 페이지에서 제공하는 정적 원페이지 웹앱입니다.

## 주요 기능

- **실시간 일출 카운트다운 & 빠른 검색**: 한국 표준시(KST) 기준 카운트다운 및 전국 183개 명소 즉시 검색
- **전국 183개 명소 탐색기 & Leaflet 인터랙티브 지도**: 해돋이/해넘이 전환, 14개 권역 필터, 일출 빠른순·가나다순·내 위치 가까운순(Geolocation) 정렬
- **실시간 날씨 & 일출 관측 적합도**: Open-Meteo 실시간 운량·기온·체감온도·풍속 기반 관측 지수 자동 계산 + 기상청 동네예보 직링크
- **해돋이 명소 교통편 총정리**: 전국 19개 대표 명소 KTX·열차, 고속·시외버스, 자차·주차, 도심 대중교통 및 현장 통제 팁 + 주요 예매 허브
- **실시간 CCTV 현황 허브**: 선택 명소와 연동되는 해안·명소 현장, 고속도로·국도(ITS/로드플러스/UTIC), 국립공원 정상 CCTV 및 라이브 검색
- **현장 준비 체크리스트 & 연계 정보**: `localStorage` 자동 저장 체크리스트, 추천 타임라인, 선택 명소 주변 카페·식당·온천·주차장 원클릭 검색, 다크/라이트 테마 전환

## 로컬 실행 및 데이터 갱신

```bash
npm install
npm run dev
```

기상청 공식 페이지에서 최신 명소 데이터를 다시 추출하려면:

```bash
npm run sync:spots
```

프로덕션 빌드:

```bash
npm run build
```

## Cloudflare Pages 자동 배포 (GitHub Actions)

`main` 브랜치 푸시 시 `.github/workflows/deploy.yml`이 자동 빌드·배포를 실행합니다. GitHub 저장소 **Settings → Secrets and variables → Actions**에 아래 두 값을 등록하면 푸시마다 Cloudflare Pages에 자동 반영됩니다.

- `CLOUDFLARE_API_TOKEN`: Cloudflare Pages Edit 권한 API 토큰
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare Account ID
