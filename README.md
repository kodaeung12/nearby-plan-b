# 여기 옆, 플랜B

[여기 옆, 플랜B 열기](https://kodaeung12.github.io/nearby-plan-b/) · [대림창고](https://kodaeung12.github.io/nearby-plan-b/seongsu/daelim/) · [어니언 성수](https://kodaeung12.github.io/nearby-plan-b/seongsu/onion/) · [브루크 성수](https://kodaeung12.github.io/nearby-plan-b/seongsu/brook/)

성수에서 약속한 카페가 만석일 때 갈 만한 곳을 두 군데씩 보여줍니다. 처음 만날 카페를 고르면 AI 한 곳만 반복해서 언급한 근처 카페와 이동 순서를 볼 수 있습니다.

![성수에서 카페가 만석이라면?](public/share.jpg)

## 써 보기

1. 첫 화면에서 밑줄 친 카페 이름을 눌러 출발지를 바꿉니다. 카드의 AI 이름을 누르면 서비스별 4주 기록과 매장 정보 출처가 열립니다.
2. 대림창고에서 시작하면 해례커피까지 직선 약 390m입니다. **여기도 만석**을 누르면 해례커피에서 따우전드 성수점까지 직선 약 260m가 표시됩니다. 두 곳이 모두 어려우면 앞의 두 카페를 뺀 추가 후보와 주변 카페 검색 링크를 확인할 수 있습니다.
3. **여기서 만나자**를 누르면 친구에게 보낼 이름·주소·네이버 지도와 [약속 장소 페이지](https://kodaeung12.github.io/nearby-plan-b/meet/haerye/)가 담긴 메시지를 만듭니다. **동선 공유** 링크는 선택한 두 곳과 진행 단계를 그대로 엽니다. 저장한 카페는 현재 브라우저에만 남습니다.

좌석과 영업 상태는 실시간으로 확인하지 않습니다. 점선은 좌표 간 직선거리이며 도보 경로는 지도 앱에서 확인하세요. 거리 삽화와 메뉴 이미지는 AI로 만든 예시입니다.

## GenRank 데이터와 선정 기준

[성수 카페 추천해 줘](https://www.genrank.com/ko-kr/q/places-cafes--seoul-seongdong) 질문의 한국 지역 측정 기록을 사용합니다. 게시본은 2026년 11월 29일, 12월 6일, 13일, 20일 기준입니다.

- [수집·대조 코드](scripts/sync.mjs)는 GenRank API v2의 4주 집계 `cells_4w`를 주차별 응답에 실제 등장한 장소 ID와 대조합니다. 같은 서비스가 한 주에 여러 번 언급해도 한 번만 셉니다.
- 현재 6개 서비스 중 4곳 이상이 언급한 3곳을 출발지로 씁니다. 한 서비스에서만 2주 이상 언급된 ID는 23개이며, 추가 모델의 기록까지 확인해 21개로 좁혔습니다. 그중 지점과 위치를 대조한 카페 5곳이 공개 후보입니다. 네이버 AI탭과 네이버 AI 브리핑은 각각 별도 서비스로 집계합니다.
- [장소와 거리 계산](src/places.ts)에서 출발 지점 반경 680m 이내의 후보를 언급 주 수와 거리 순으로 정렬합니다. 두 번째 이동이 직선 800m 이내인 조합을 만들고 출발지에 가까운 순서로 보여 줍니다. 현재 3개 출발지에서 14가지 조합이 나옵니다.
- 상호가 달라 다른 ID로 수집된 매장은 집계가 나뉠 수 있습니다. 이 기록은 매장의 인기도나 실제 혼잡도를 의미하지 않습니다.

## 실행과 배포

Node.js 22.9 이상과 npm을 사용합니다. 일반 실행과 빌드에는 API 키가 필요 없습니다.

```sh
npm ci
npm run dev
```

```sh
npm run typecheck
npm test
npm run build
npm run preview -- --port 4173
```

미리보기 서버가 실행되는 동안 별도 터미널에서 `node tests/ui-smoke.mjs http://127.0.0.1:4173/`를 실행합니다. 설치된 Chrome을 사용하며 실행 경로를 지정하려면 `CHROME_PATH`를 설정합니다.

[GitHub Actions](.github/workflows/pages.yml)는 main에 푸시하면 `SITE_BASE=/nearby-plan-b/`로 빌드합니다. 메인, 출발지 3곳과 약속 장소 5곳을 정적 HTML로 만들고 데스크톱·모바일 크롬 검사를 통과하면 GitHub Pages에 배포합니다.

데이터 갱신은 `.env.local`의 `GENRANK_API_KEY`를 사용해 `npm run sync`로 실행합니다. 검토용 `data/candidates.json`은 Git에서 제외됩니다. 장소와 주차별 기록을 대조한 뒤 `data/published.json`과 장소 정보, 회귀 테스트를 함께 갱신합니다. 키와 원문 응답은 배포하지 않습니다.

[OpenStreetMap 지도 데이터 및 ODbL 안내](data/MAP.md) · [폰트와 라이브러리 라이선스](public/third-party.txt)

