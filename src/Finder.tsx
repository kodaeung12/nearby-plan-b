import { useEffect, useRef, useState, useDeferredValue, useMemo } from 'react';
import { Search, MapPin, Coffee, ChevronRight, X, Check } from 'lucide-react';
import {
  areas,
  areaByCode,
  areaCode,
  areaVenues,
  place,
  origins,
  loadArea,
  originPath,
  type Area,
} from './places';
import { buildSearchIndex, normalize, searchIndex, type SearchIndex } from './searchIndex';

const cities = [
  '서울',
  '경기',
  '인천',
  '부산',
  '대구',
  '광주',
  '대전',
  '울산',
  '세종',
  '강원',
  '충북',
  '충남',
  '전북',
  '전남',
  '경북',
  '경남',
  '제주',
];
let index: SearchIndex | undefined;
let download: Promise<SearchIndex> | undefined;
const featuredCafes = origins.map((id) => {
  const v = place(id);
  return { id, name: v.name, label: v.fullAddr, key: normalize('서울 성수동' + v.name + v.addr) };
});
const regions = areas.map((area) => ({
  area,
  keys: [area.label, ...area.aliases, area.city + area.label.split(' ').at(-1)].map(normalize),
}));

export function Finder({
  start,
  choose,
  base,
  loading,
  local = false,
}: {
  start: string;
  choose: (id: string) => void;
  base: string;
  loading: boolean;
  local?: boolean;
}) {
  const [input, setInput] = useState('');
  const [city, setCity] = useState('');
  const [directory, setDirectory] = useState(index);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [page, setPage] = useState(1);
  const delayed = useDeferredValue(input);
  const q = normalize(delayed);
  const ref = useRef<HTMLInputElement>(null);
  const current = areaCode(start);
  const zone = areaByCode.get(current)!;
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!local || window.matchMedia('(pointer:fine)').matches) ref.current?.focus();
    }, 0);
    return () => clearTimeout(id);
  }, [local]);
  useEffect(() => {
    let live = true;
    const onError = () => {
      if (live) setFailed(true);
    };
    if (local)
      loadArea(base, current)
        .then(() => {
          if (live) setLoaded((n) => n + 1);
        })
        .catch(onError);
    else if (!directory) {
      download ??= fetch(base + 'korea/search.json')
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((data) => buildSearchIndex(data, areas))
        .then((data) => (index = data))
        .catch((e) => {
          download = undefined;
          throw e;
        });
      download
        .then((data) => {
          if (live) setDirectory(data);
        })
        .catch(onError);
    }
    return () => {
      live = false;
    };
  }, [local, retry, base, current, directory]);
  const localCafes = useMemo(
    () =>
      local
        ? areaVenues(current).map((id) => {
            const v = place(id);
            return { id, name: v.name, label: v.fullAddr, key: normalize(v.name + v.fullAddr + v.dong) };
          })
        : [],
    [local, current, loaded],
  );
  const scoped = useMemo(
    () =>
      local ? localCafes.filter((v) => !q || v.key.includes(q)) : searchIndex(delayed, city, directory),
    [local, localCafes, q, delayed, city, directory],
  );
  const featured = featuredCafes.filter(
    (v) => (!local || current === '11200') && (!city || city === '서울') && (!q || v.key.includes(q)),
  );
  const hits = local || q ? [...featured, ...scoped] : [];
  const resultAreas = local
    ? []
    : regions
        .filter(
          ({ area, keys }) => (!city || area.city === city) && (!q || keys.some((x) => x.includes(q))),
        )
        .map(({ area }) => area);
  const quick = ['11200', '11440', '11680', '26350', '50110', '51150', '28185', '41135']
    .map((c) => areaByCode.get(c))
    .filter((a): a is Area => !!a);
  const zones = !q && !city ? quick : resultAreas;
  const go = (id: string) => {
    if (!loading) choose(id);
  };
  const busy = local ? !areaVenues(current).length : !directory;
  return (
    <div className="finder">
      <div className="searchField">
        <Search />
        <input
          type="text"
          ref={ref}
          aria-label="지역 또는 카페 이름 검색"
          placeholder={
            local ? zone.label + ' 카페, 동네, 도로명 검색' : '지역이나 카페 이름을 입력하세요'
          }
          autoComplete="off"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setPage(1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && q && normalize(input) === q) {
              const id = zones[0]?.start || hits[0]?.id;
              if (id) go(id);
            }
          }}
        />
        {input && (
          <button
            onClick={() => {
              setInput('');
              ref.current?.focus();
            }}
            aria-label="검색어 지우기"
          >
            <X />
          </button>
        )}
      </div>
      {!local && (
        <div className="cities">
          {['', ...cities].map((name) => (
            <button
              key={name}
              aria-pressed={city === name}
              onClick={() => {
                setCity(name);
                setInput('');
                setPage(1);
              }}
            >
              {name || '전국'}
            </button>
          ))}
        </div>
      )}
      {loading && <p role="status">지도를 불러오고 있어요…</p>}
      {failed && (
        <button
          className="textLink"
          onClick={() => {
            setFailed(false);
            setRetry((n) => n + 1);
          }}
        >
          카페 정보를 다시 불러오기
        </button>
      )}
      {!local && zones.length > 0 && (
        <>
          <h3>
            {q ? '지역 검색 결과' : city || '바로 가기'}
            <small>
              {!q && !city ? '전국 ' + areas.length + '개 시군구' : zones.length + '개 지역'}
            </small>
          </h3>
          <div className="zones">
            {zones.map((a) => (
              <button key={a.code} onClick={() => go(a.start)}>
                <MapPin />
                <span>{a.code === '11200' ? '서울 성동구 · 성수' : a.label}</span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </>
      )}
      {hits.length > 0 && (
        <>
          <h3>
            {local ? zone.label + ' 카페' : '카페 검색 결과'}
            <small>누르면 바로 출발지로 바뀌어요</small>
          </h3>
          <div className="hitList">
            {hits.slice(0, 20 * page).map((hit) => (
              <a
                key={hit.id}
                aria-current={hit.id === start ? 'page' : undefined}
                href={base + originPath(hit.id)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  go(hit.id);
                }}
              >
                <Coffee />
                <span>
                  {hit.name}
                  <small>{hit.label}</small>
                </span>
                {hit.id === start ? <Check /> : <ChevronRight />}
              </a>
            ))}
          </div>
          {hits.length > 20 * page && (
            <button className="btn showAll" onClick={() => setPage((n) => n + 1)}>
              더 보기
            </button>
          )}
        </>
      )}
      {(local || q) && busy && !failed && (
        <p className="note" role="status">
          카페 목록을 불러오고 있어요.
        </p>
      )}
      {!busy && hits.length === 0 && zones.length === 0 && (
        <p className="note">검색 결과가 없어요. 지역을 바꾸거나 이름을 짧게 입력해 보세요.</p>
      )}
    </div>
  );
}
