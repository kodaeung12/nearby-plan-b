import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSearchIndex, searchIndex } from '../src/searchIndex';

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
  assert.deepEqual(ids('  성수  ｃＡｆＥ '), ['11200-b', '11200-a']);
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
