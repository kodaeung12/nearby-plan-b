# 성수동 지도 데이터

`streets.json`은 OpenStreetMap의 도로와 지형을 성수동 주변 범위로 잘라 만든 벡터 데이터다. 범위는 서경계 127.038°E, 동경계 127.071°E, 남경계 37.535°N, 북경계 37.553°N이다. 좌표계는 WGS 84이며 배열의 순서는 `[경도, 위도]`다.

지도 화면에는 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)를 표시한다. `streets.json`은 [Open Data Commons Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)으로 배포한다.

- `roads`는 도로, 보행로와 지상의 철로다. OSM 분류를 화면의 여섯 유형으로 묶고 이름에는 한국어 이름을 우선 사용했다.
- `parks`, `water`, `buildings`는 닫힌 외곽선이다. 축척에 맞춰 작은 도형을 생략하고 건물은 약 500㎡ 이상만 포함했다. 다중 다각형은 외곽선만 사용한다.
- 좌표는 지도 범위에서 자르고 소수 여섯 자리까지 저장했다.

## 다시 생성하기

프로젝트 폴더에서 Node.js 18 이상과 `curl`을 사용한다. 아래 PowerShell 명령은 [OpenStreetMap API 0.6](https://wiki.openstreetmap.org/wiki/API_v0.6)에서 지도의 범위와 한강·중랑천·서울숲 등 범위를 가로지르는 도형의 관계 원본을 가져온다. 원본 지도는 갱신되므로 재생성한 결과에는 추가 편집이 반영될 수 있다.

```powershell
New-Item -ItemType Directory -Path tmp -Force | Out-Null
curl.exe --fail --silent --show-error --output tmp/seongsu.osm "https://api.openstreetmap.org/api/0.6/map?bbox=127.038,37.535,127.071,37.553"
if ($LASTEXITCODE -ne 0) { throw "OpenStreetMap 범위 다운로드 실패" }

$relationIds = 152336, 9721964, 16259781, 17338887
$sources = @("tmp/seongsu.osm")
foreach ($id in $relationIds) {
  $file = "tmp/seongsu-relation-$id.osm"
  curl.exe --fail --silent --show-error --output $file "https://api.openstreetmap.org/api/0.6/relation/$id/full"
  if ($LASTEXITCODE -ne 0) { throw "OpenStreetMap 관계 다운로드 실패 ($id)" }
  $sources += $file
}
node scripts/roads.mjs data/streets.json @sources
```
