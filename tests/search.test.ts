import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSearchIndex,
  createCafeSearchFields,
  matchCafeQuery,
  matchesRegion,
  parseCafeQuery,
  regionAreaCode,
  searchIndex,
} from '../src/searchIndex';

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
