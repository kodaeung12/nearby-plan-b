# 여기 옆, 플랜B

[전국 카페 찾기](https://kodaeung12.github.io/nearby-plan-b/) · [서울 마포구](https://kodaeung12.github.io/nearby-plan-b/area/11440/) · [부산 해운대구](https://kodaeung12.github.io/nearby-plan-b/area/26350/) · [제주 제주시](https://kodaeung12.github.io/nearby-plan-b/area/50110/)

약속한 카페에 자리가 없을 때 다음 카페를 고르고 친구에게 바로 공유할 수 있는 지도입니다.

![약속한 카페가 만석이라면?](public/share.jpg)

## 써 보기

1. 상단 검색이나 지역 이름을 눌러 지역과 카페를 찾습니다. 밑줄 친 이름을 누르면 같은 지역 안에서 출발지를 바꿀 수 있습니다.
2. 카드 사진이나 이름을 누르면 지도가 그 카페로 이동합니다. 지도에서 핀이나 하단 장소 이름을 누르면 해당 카드가 강조되고 주소와 공유 버튼이 나타납니다. PC에서는 마우스 휠로 확대하거나 축소하고 지도를 끌어 이동합니다. 모바일에서는 +, − 버튼이나 두 손가락으로 확대·축소합니다. 기본 지도에서 한 손가락으로 위아래로 쓸면 페이지가 스크롤됩니다. 지도는 두 손가락으로 옮길 수 있고, 크게 보기에서는 한 손가락으로도 옮길 수 있습니다. 키보드로는 지도에 초점을 두고 방향키와 +, −를 사용합니다.
3. [대림창고](https://kodaeung12.github.io/nearby-plan-b/seongsu/daelim/)에서 해례커피까지 직선 약 390m입니다. **여기도 만석**을 누르면 해례커피에서 따우전드 성수점까지 직선 약 260m가 표시됩니다. 두 곳 모두 어려우면 다른 후보와 주변 카페 검색 링크를 확인합니다. 처음부터 다시 볼 때는 직전에 고른 조합이 유지됩니다.
4. **여기서 만나자**를 누르면 이름, 주소, 네이버 지도와 [약속 장소 페이지](https://kodaeung12.github.io/nearby-plan-b/meet/haerye/)를 담은 메시지를 만듭니다. **동선 공유**는 선택한 두 곳과 진행 단계까지 링크로 전달합니다. 저장한 카페는 현재 브라우저에만 남습니다.

좌석과 영업 상태는 실시간으로 확인하지 않습니다. 점선은 좌표 간 직선거리입니다. 도보 경로와 현재 영업 여부는 지도 앱에서 확인하세요. 거리 삽화와 메뉴 이미지는 AI로 만든 예시입니다.

## 전국 데이터와 선정 기준

- [소상공인시장진흥공단 상가(상권)정보](https://www.data.go.kr/data/15083033/fileData.do) 2026년 9월 30일 자료에서 시군구 코드 256개를 사용합니다. 같은 상호·지점·주소가 반복된 행, 스터디카페·무인 매장 등 약속에 맞지 않는 일부 업종을 제외했습니다. 카페 업종과 AI 기록에 연결된 디저트 등 117,865개 매장을 지역별로 나눴습니다. 검색에는 광주·전남 등 익숙한 지역 이름을 병기합니다.
- [GenRank](https://www.genrank.com/ko-kr/q/places-cafes--seoul-seongdong)의 한국 카페 질문 75개에서 2026년 11월 29일과 12월 6일, 13일, 20일의 기록을 수집했습니다. API v2의 4주 집계 `cells_4w`를 주차별 장소 ID와 대조합니다. 같은 서비스가 한 주에 여러 번 언급해도 1회입니다. 네이버 AI탭과 네이버 AI 브리핑은 따로 셉니다.
- [매칭 스크립트](scripts/catalog.mjs)는 같은 지역에서 상호와 지점명을 정규화한 뒤 중복 없이 대응하는 매장에만 AI 기록을 붙입니다. 전국 데이터에는 2,066곳의 기록이 있고, 이 중 445곳은 6개 서비스 가운데 단 한 곳에서 2주 이상 언급되고 추가 모델에는 등장하지 않았습니다. 동명 매장, 표기가 다른 지점, 폐업·이전 등으로 실제 매장과 차이가 날 수 있습니다. 언급 기록을 연결하지 못한 곳은 **거리 기준**으로 구분합니다.
- 같은 시군구에서 출발지와 다른 주소의 카페를 고릅니다. 직선 1.4km 이내의 후보를 우선하고, 단독 반복 언급과 다른 AI 언급이 있는 매장에 가중치를 줍니다. 후보가 적으면 범위를 넓힙니다. 가까운 순으로 표시하며 다음 거리는 앞의 카페 기준입니다. 시군구 경계 밖의 더 가까운 곳이 누락될 수 있습니다.
- 직접 대조한 [성수동](https://kodaeung12.github.io/nearby-plan-b/) 출발지 3곳과 후보 5곳은 기존 링크·명칭·추천 순서를 유지합니다. 이곳은 680m 이내의 단독 반복 언급 매장 중 두 번째 이동이 800m 이내인 조합을 사용합니다. 카페별 배지를 누르면 AI 언급 기록이나 공공데이터 출처를 확인할 수 있습니다.

## 실행과 배포

Node.js 22.9 이상과 npm을 사용합니다. 게시된 데이터는 저장소에 포함되어 있어 일반 실행과 빌드에는 키가 필요 없습니다.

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

[GitHub Actions](.github/workflows/pages.yml)는 main에 푸시하면 `SITE_BASE=/nearby-plan-b/`로 빌드합니다. 메인, 성수 출발지 3곳, 약속 장소 5곳, 시군구 256곳을 정적 HTML로 만들고 전국 약속 공유용 페이지를 추가합니다. 홈에는 WebApplication, 지역과 출발지에는 ItemList, 고정 약속 장소에는 CafeOrCoffeeShop 구조화 데이터를 제공합니다. 데스크톱·모바일 크롬 검사를 통과하면 GitHub Pages에 배포합니다.

## 자료를 갱신하는 방법

[주간 워크플로](.github/workflows/sync.yml)는 수요일 오전 10시 17분(한국 시간) 또는 수동 실행 시 GitHub Secret `GENRANK_API_KEY`로 성동구와 전국 검토 후보만 수집합니다. 산출물은 14일 보관합니다. 공개 데이터는 검토 후 별도 커밋으로 갱신합니다.

로컬에서는 `.env.local`에 같은 이름의 키를 지정합니다. `npm run sync`는 성동구 후보를, `node scripts/regions.mjs`는 전국 4주 합계를 수집합니다. 주별 원자료를 대조하려면 아래 명령을 사용합니다. 사용량이 많아 주간 워크플로에서는 전국 4주 합계까지만 수집합니다.

```sh
node scripts/regions.mjs --weekly
python scripts/extract.py
node scripts/catalog.mjs tmp/geo/cafes.jsonl tmp/region-weekly.json
```

Python 3.11 이상이 필요합니다. 상가 자료의 원본 ZIP과 해시를 [추출 스크립트](scripts/extract.py)에 고정했습니다. 새 주차를 반영할 때는 먼저 성동구 후보를 검토해 `data/published.json`의 주차를 맞추고 후보의 지점, 주소, 기본 동선과 회귀 테스트를 확인합니다. `npm run sync -- --local <폴더>`는 지정 폴더의 regional-test.json과 앞선 세 주의 ss-YYYY-MM-DD.json으로 성동구 게시본을 재작성합니다.

[OpenStreetMap 지도 데이터 및 ODbL 안내](data/MAP.md) · [폰트와 라이브러리 라이선스](public/third-party.txt)

