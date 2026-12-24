import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import catalog from '../data/areas.json';
import {
  buildSearchIndex,
  createCafeSearchFields,
  matchCafeQuery,
  matchesRegion,
  parseCafeQuery,
  regionAreaCode,
  searchIndex,
  searchShard,
  searchShards,
} from '../src/searchIndex';
import { splitSearch } from '../scripts/build-search';

const areas = [
  { code: '11200', city: '서울', label: '서울 성동구', aliases: ['성수'] },
  { code: '26350', city: '부산', label: '부산 해운대구', aliases: ['해운대'] },
];

test('지역, 별칭, 동, 공백 없는 도시명과 전각 문자를 함께 검색한다', async () => {
  const index = await buildSearchIndex(
    {
      '11200': [
        ['a', 'Cafe B', '성수동'],
        ['b', 'Cafe', '송정동'],
      ],
      '26350': [['c', 'Ｃａｆｅ', '중동']],
    },
    areas,
  );
  const ids = (q: string, city = '') => searchIndex(q, city, index).map((hit) => hit.id);
  assert.deepEqual(ids('  성수  ｃＡｆＥ '), ['11200-a']);
  assert.deepEqual(ids('중동 cafe'), ['26350-c']);
  assert.deepEqual(ids('부산cafe'), ['26350-c']);
  assert.deepEqual(ids('cafe', '부산'), ['26350-c']);
  assert.deepEqual(ids('cafe'), ['11200-b', '26350-c', '11200-a']);
  assert.deepEqual(ids(' - '), []);
  assert.deepEqual(searchIndex('서울', '', undefined), []);
});

test('부분 일치가 먼저 45건을 넘더라도 나중에 나온 정확한 상호가 우선한다', async () => {
  const index = await buildSearchIndex(
    {
      '11200': Array.from({ length: 60 }, (_, i) => [String(i), '여름 카페', '성수동']),
      '26350': [['a', '여름', '중동']],
    },
    areas,
  );
  const hits = searchIndex('여름', '', index);
  assert.equal(hits.length, 45);
  assert.deepEqual(hits[0], { id: '26350-a', name: '여름', label: '부산 해운대구 중동' });
  assert.equal(hits.at(-1)?.id, '11200-43');
});

test('정확히 일치하는 45곳을 찾으면 다음 지역을 읽지 않는다', async () => {
  const index = await buildSearchIndex(
    {
      '11200': Array.from({ length: 45 }, (_, i) => [String(i), '카페', '성수동']),
    },
    areas,
  );
  Object.defineProperty(index[1], 'rows', {
    get() {
      assert.fail('불필요한 다음 지역 조회');
    },
  });
  assert.equal(searchIndex('카페', '', index).length, 45);
});

test('홍대 검색과 홍대 칩은 같은 동의 카페를 찾는다', async () => {
  const area = { code: '11440', city: '서울', label: '서울 마포구', aliases: ['마포'] };
  const cafes = [
    ['a', '아지트', '서교동'],
    ['b', '코너아지트', '서교동'],
    ['c', '아지트', '동교동'],
    ['d', '아지트', '합정동'],
  ] satisfies [string, string, string][];
  const index = await buildSearchIndex({ [area.code]: cafes }, [...areas, area]);
  const local = cafes
    .filter(([, , dong]) => matchesRegion('홍대', area.code, dong))
    .filter(([, name, dong]) =>
      matchCafeQuery(parseCafeQuery('아지트'), createCafeSearchFields(area, name, dong)),
    )
    .map(([token]) => area.code + '-' + token);
  const national = searchIndex('홍대 아지트', '', index).map(({ id }) => id);
  assert.equal(regionAreaCode('홍대'), area.code);
  assert.deepEqual(national, ['11440-a', '11440-c', '11440-b']);
  assert.deepEqual([...national].sort(), [...local].sort());
  assert.deepEqual(searchIndex('홍대 아지트', '부산', index), []);
});

test('도시, 지역과 여러 단어로 된 상호를 함께 검색한다', async () => {
  const gangnam = { code: '11680', city: '서울', label: '서울 강남구', aliases: ['강남'] };
  const index = await buildSearchIndex(
    {
      '11200': [
        ['a', '투썸플레이스 하왕십리점', '하왕십리동'],
        ['b', '투썸플레이스 성수낙낙점', '성수동2가'],
        ['c', '투썸플레이스서울숲역점', '성수동1가'],
        ['d', '어니언 성수', '성수동1가'],
        ['e', '브루잉 세레모니', '성수동2가'],
        ['f', '업소명없음', '성수동2가'],
        ['g', '강남커피', '성수동1가'],
      ],
      '26350': [['a', '비비비당', '중동']],
      '11680': [
        ['a', '커피 한 잔', '신사동'],
        ['b', '커피', '역삼동'],
      ],
    },
    [...areas, gangnam],
  );
  const ids = (query: string) => searchIndex(query, '', index).map(({ id }) => id);
  assert.deepEqual(ids('성수 투썸플레이스'), ['11200-b', '11200-c']);
  assert.deepEqual(ids('성동구 투썸플레이스'), ['11200-a', '11200-b', '11200-c']);
  assert.deepEqual(ids('투썸플레이스 성수낙낙점'), ['11200-b']);
  assert.deepEqual(ids('어니언 성수'), ['11200-d']);
  assert.deepEqual(ids('서울 성수 브루잉 세레모니'), ['11200-e']);
  assert.deepEqual(ids('강남 커피'), ['11680-b', '11680-a']);
  assert.deepEqual(ids('강남커피'), ['11200-g']);
  assert.deepEqual(ids('부산 비비비당'), ['26350-a']);
  assert.deepEqual(ids('업소명없음'), []);
  assert.equal(regionAreaCode('성수'), '11200');
  assert.equal(
    matchCafeQuery(
      parseCafeQuery('서울 성수 대림창고'),
      createCafeSearchFields(areas[0], '대림창고', '성수동'),
    ),
    'exact',
  );
});

test('전국 시군구의 정식 이름과 줄인 이름이 같은 행정구역을 검색한다', async () => {
  const fixtureAreas = catalog.areas.filter(({ label }) =>
    /성남시|화성시|속초시|고양시|대전 |울산 |서울 강남구|강원 고성군|경남 고성군/.test(label),
  );
  const index = await buildSearchIndex(
    Object.fromEntries(fixtureAreas.map(({ code }) => [code, [['a', '스타벅스', '']]])),
    fixtureAreas,
  );
  const ids = (q: string) => searchIndex(q, '', index).map(({ id }) => id);
  const cases = [
    { queries: ['성남', '성남시', '경기도 성남시'], code: /^4113/ },
    { queries: ['고양', '고양시'], code: /^4128/ },
    { queries: ['속초', '속초시', '강원특별자치도 속초'], code: /^51210/ },
    { queries: ['서울시 강남구', '서울특별시 강남구'], code: /^11680/ },
    { queries: ['경상남도 고성', '경남 고성군'], code: /^48820/ },
  ];
  for (const { queries, code } of cases) {
    const expected = fixtureAreas
      .filter(({ code: id }) => code.test(id))
      .map(({ code: id }) => id + '-a');
    assert.ok(expected.length);
    for (const query of queries) assert.deepEqual(ids(query + ' 스타벅스'), expected, query);
  }
});

test('명시적으로 선택한 지역에서 지역명과 같은 상호와 여러 단어 상호를 찾는다', async () => {
  const busanNorth = { code: '26320', city: '부산', label: '부산 북구', aliases: [] };
  const gangnam = { code: '11680', city: '서울', label: '서울 강남구', aliases: [] };
  const busanRows = [
    ['a', '강남', '구포동'],
    ['b', '강남 로스터스', '구포동'],
    ['c', '로스터스', '구포동'],
  ] satisfies [string, string, string][];
  const index = await buildSearchIndex(
    { [busanNorth.code]: busanRows, [gangnam.code]: [['a', '로스터스', '역삼동']] },
    [busanNorth, gangnam],
  );
  const ids = (q: string, city = '') => searchIndex(q, city, index).map(({ id }) => id);
  assert.deepEqual(ids('강남', '부산'), ['26320-a', '26320-b']);
  assert.deepEqual(ids('강남 로스터스', '부산'), ['26320-b']);
  assert.deepEqual(ids('강남 로스', '부산'), ['26320-b']);
  assert.deepEqual(ids('강남 로스터스'), ['11680-a']);
  for (const [, name, dong] of busanRows.slice(0, 2)) {
    const query = parseCafeQuery(name);
    const fields = createCafeSearchFields(busanNorth, name, dong);
    assert.equal(matchCafeQuery(query, fields), null);
    assert.equal(matchCafeQuery(query, fields, true), 'exact');
  }
});

test('동일 상호와 동의 지점이 화면 결과 한도를 벗어나도 주소가 필요하다고 표시한다', async () => {
  const index = await buildSearchIndex(
    {
      '11200': [
        ['a', '카페', '성수동'],
        ...Array.from({ length: 44 }, (_, i): [string, string, string] => [String(i), '카페', '동' + i]),
        ['b', '카페', '성수동'],
      ],
      '26350': [['c', '카페', '성수동']],
    },
    areas,
  );
  const hits = searchIndex('카페', '', index);
  assert.equal(hits.length, 45);
  assert.deepEqual(
    hits.filter(({ needsAddress }) => needsAddress).map(({ id }) => id),
    ['11200-a'],
  );
  assert.equal(searchIndex('카페', '부산', index)[0].needsAddress, undefined);
});

test('검색어와 도시에 맞는 색인 조각만 고른다', () => {
  const gangnam = { code: '11680', city: '서울', label: '서울 강남구', aliases: ['강남'] };
  const all = [...areas, gangnam];
  assert.equal(searchShard('26350'), '26');
  assert.deepEqual(searchShards('성수 투썸', '', all), ['11']);
  assert.deepEqual(searchShards('해운대', '', all), ['26']);
  assert.deepEqual(searchShards('부산 비비비당', '', all), ['26']);
  assert.deepEqual(searchShards('카페', '부산', all), ['26']);
  assert.deepEqual(searchShards('강남', '부산', all), ['26']);
  assert.deepEqual(searchShards('스타벅스', '', all), ['11', '26']);
  assert.deepEqual(searchShards('강남커피', '', all), ['11', '26']);
  assert.deepEqual(searchShards(' - ', '', all), []);
});

test('나눈 색인을 합치면 원래 색인과 같고, 필요한 조각만으로도 검색 결과가 같다', async () => {
  const whole: Record<string, [string, string, string][]> = JSON.parse(
    readFileSync(new URL('../public/korea/search.json', import.meta.url), 'utf8'),
  );
  const shards = splitSearch(whole);
  const merged = Object.assign({}, ...Object.values(shards));
  assert.deepEqual(merged, whole);
  assert.deepEqual(Object.keys(merged).sort(), catalog.areas.map(({ code }) => code).sort());
  for (const [shard, part] of Object.entries(shards)) {
    assert.match(shard, /^\d\d$/);
    for (const code of Object.keys(part)) assert.equal(searchShard(code), shard);
  }
  assert.deepEqual(
    Object.keys(shards).sort(),
    [...new Set(catalog.areas.map(({ code }) => searchShard(code)))].sort(),
  );

  const full = await buildSearchIndex(whole, catalog.areas);
  const cases: [string, string][] = [
    ['성수 투썸플레이스', ''],
    ['홍대 아지트', ''],
    ['부산 비비비당', ''],
    ['성남 스타벅스', ''],
    ['서울특별시 강남구', ''],
    ['강원 춘천시 온의동', ''],
    ['경남 고성군 카페', ''],
    ['중구 스타벅스', ''],
    ['강남', '부산'],
    ['스타벅스', '제주'],
    ['스타벅스', ''],
    ['강남커피', ''],
    ['업소명없음', ''],
  ];
  for (const [query, city] of cases) {
    const need = searchShards(query, city);
    assert.ok(need.length, query);
    const partial = await buildSearchIndex(
      Object.assign({}, ...need.map((shard) => shards[shard])),
      catalog.areas,
    );
    assert.deepEqual(searchIndex(query, city, partial), searchIndex(query, city, full), query + '|' + city);
  }
  assert.equal(searchShards('성수 투썸플레이스', '').length, 1);
  assert.equal(searchShards('스타벅스', '').length, Object.keys(shards).length);
});
