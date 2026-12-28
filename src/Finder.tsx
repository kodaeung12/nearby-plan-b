import { useEffect, useRef, useState, useDeferredValue, useMemo } from 'react';
import { Search, MapPin, Coffee, ChevronRight, X, Check } from 'lucide-react';
import {
  areas,
  areaByCode,
  areaCode,
  areaVenues,
  place,
  origins,
  picks,
  loadArea,
  originPath,
  type Area,
} from './places';
import { hasCafeName } from './cafeName';
import { scoutPath, unseenSplit } from './scout';
import { SourceStamp } from './PlanProof';
import type { NearbyResult } from './nearMe';
import {
  buildSearchIndex,
  normalize,
  searchIndex,
  createCafeSearchFields,
  matchCafeQuery,
  matchesRegion,
  regionAreaCode,
  parseCafeQuery,
  searchShard,
  searchShards,
  type SearchIndex,
} from './searchIndex';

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
// The national index arrives in regional pieces. A search that names a region only needs its piece.
type Directory = { index: SearchIndex; shards: ReadonlySet<string> };
const shardCount = new Set(areas.map(({ code }) => searchShard(code))).size;
const shardRows: Record<string, [string, string, string][]> = {};
const shardRequests = new Map<string, Promise<void>>();
const shardsLoaded = new Set<string>();
let built: Directory | undefined;
function loadShards(base: string, shards: string[]) {
  const requests = shards.map((shard) => {
    let request = shardRequests.get(shard);
    if (!request) {
      request = fetch(base + 'korea/search-' + shard + '.json')
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((rows) => {
          Object.assign(shardRows, rows);
          shardsLoaded.add(shard);
        })
        .catch((e) => {
          shardRequests.delete(shard);
          throw e;
        });
      shardRequests.set(shard, request);
    }
    return request;
  });
  return Promise.all(requests).then(async () => {
    if (built && shards.every((shard) => built!.shards.has(shard))) return built;
    const included = new Set(shardsLoaded);
    const next = { index: await buildSearchIndex(shardRows, areas), shards: included };
    if (!built || next.shards.size >= built.shards.size) built = next;
    return next;
  });
}
const featuredCafes = [...origins, ...picks].map((id) => {
  const v = place(id);
  return {
    id,
    name: v.name,
    label: v.fullAddr,
    search: createCafeSearchFields(areaByCode.get('11200')!, v.name, v.dong, v.fullAddr),
  };
});
const regions = areas.map((area) => ({
  area,
  keys: [area.label, ...area.aliases, area.city + area.label.split(' ').at(-1)].map(normalize),
}));

type CafeHit = {
  id: string;
  name: string;
  label: string;
  distance?: string;
  needsAddress?: boolean;
  // Opens the split plan, where the first sentence says the start's AI services named neither stop.
  split?: string;
};
type Selection = {
  base: string;
  loading: boolean;
  choose: (id: string, split?: boolean) => void;
};
export type FinderSnapshot = {
  input: string;
  city: string;
  page: number;
  scroll: number;
  expanded?: boolean;
};
type FinderProps = Selection & {
  snapshot?: FinderSnapshot;
  clearInline?: () => void;
  start?: string;
  region?: string;
  home?: boolean;
  // Set when the list was opened by browsing a region from the home page.
  discover?: boolean;
  error?: string;
  browse: (region: string) => void;
};

const quick = ['11200', '11440', '11680', '26350', '50110', '51150', '28185', '41135']
  .map((code) => areaByCode.get(code))
  .filter((area): area is Area => !!area);
function CafeLinks({
  hits,
  start,
  base,
  loading,
  choose,
}: Selection & { hits: CafeHit[]; start?: string }) {
  // The national index flags duplicates before both pagination and the 45-result cap.
  const [resolved, setResolved] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const codes = [...new Set(hits.filter((h) => h.needsAddress).map((h) => areaCode(h.id)))]
    .sort()
    .join(',');
  useEffect(() => {
    setFailed(false);
    if (!codes) return;
    let live = true;
    const districts = codes.split(',');
    Promise.allSettled(districts.map((code) => loadArea(base, code))).then((results) => {
      if (!live) return;
      const ready = districts.filter((_, i) => results[i].status === 'fulfilled');
      setResolved(new Set(ready));
      setFailed(ready.length !== districts.length);
    });
    return () => {
      live = false;
    };
  }, [codes, base, retry]);
  return (
    <div className="hitList">
      {failed && (
        <button className="textLink" onClick={() => setRetry((n) => n + 1)}>
          같은 이름의 카페 주소 다시 불러오기
        </button>
      )}
      {hits.map((hit) => {
        const ambiguous = hit.needsAddress && !resolved.has(areaCode(hit.id));
        return (
          <a
            key={hit.id}
            aria-current={hit.id === start ? 'page' : undefined}
            aria-disabled={ambiguous || loading || undefined}
            href={ambiguous ? undefined : base + (hit.split ?? originPath(hit.id))}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              if (!ambiguous && !loading) choose(hit.id, !!hit.split);
            }}
          >
            <Coffee />
            <span>
              {hit.name}
              <small>
                {ambiguous
                  ? failed
                    ? '주소를 확인할 수 없어요'
                    : '지점 주소 확인 중…'
                  : hit.needsAddress
                    ? place(hit.id).fullAddr
                    : hit.label}
              </small>
            </span>
            {hit.distance && <b>{hit.distance}</b>}
            {hit.id === start ? <Check /> : <ChevronRight />}
          </a>
        );
      })}
    </div>
  );
}

export type NearbyState = { result?: NearbyResult; pending?: boolean; error?: string };
export function NearbyFinder({
  browse,
  result,
  pending,
  error,
  retry,
  ...props
}: FinderProps & NearbyState & { retry: () => void }) {
  const items = result?.hits;
  const missing = result?.failedAreaCodes.length ?? 0;
  return (
    <div className="finder aroundMe">
      {pending && (
        <p role="status">
          {result
            ? '불러오지 못한 지역을 다시 확인하고 있어요…'
            : '현재 위치에서 가까운 카페를 찾고 있어요…'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!!missing && !pending && (
        <div className="nearWarning">
          <p role="status">
            {result?.allAreasFailed
              ? '주변 지역 정보를 불러오지 못했어요.'
              : '주변 ' + missing + '개 지역을 불러오지 못해 일부 카페가 빠질 수 있어요.'}
          </p>
          <button className="textLink" onClick={retry} disabled={props.loading}>
            실패한 지역만 다시 불러오기
          </button>
        </div>
      )}
      {items?.length === 0 && !missing && <p>직선 3km 안에 등록된 카페가 없어요.</p>}
      {!!items?.length && (
        <>
          <p>
            지금 계신 곳에서 가까운 순서예요.
            <br />
            가려던 카페를 고르면 근처 두 곳을 찾아드려요.
          </p>
          <CafeLinks {...props} hits={items} />
        </>
      )}
      {props.loading && <p role="status">근처 카페를 찾고 있어요…</p>}
      <div className="nearLinks">
        {!result && !pending && (
          <button className="btn" onClick={retry}>
            {error ? '다시 시도하기' : '내 위치 확인하기'}
          </button>
        )}
        <button className="btn primary" onClick={() => browse('')}>
          이름이나 지역으로 찾기
        </button>
      </div>
      <p className="note">직선거리 기준이에요. 위치 좌표는 기기에서만 사용하고 저장하지 않아요.</p>
    </div>
  );
}

export function Finder({
  start,
  region = '',
  home = false,
  discover = false,
  snapshot,
  clearInline,
  error,
  browse,
  base,
  choose,
  loading,
}: FinderProps) {
  const [input, setInput] = useState(snapshot?.input ?? '');
  const [city, setCity] = useState(snapshot?.city ?? (cities.includes(region) ? region : ''));
  const [directory, setDirectory] = useState(built);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [page, setPage] = useState(snapshot?.page ?? 1);
  const [expanded, setExpanded] = useState(snapshot?.expanded ?? !!snapshot?.input);
  const restoreScroll = useRef(snapshot?.scroll || 0);
  const delayed = useDeferredValue(input);
  const q = normalize(delayed);
  const ref = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const code = regionAreaCode(region);
  const zone = areaByCode.get(code);
  const local = !!zone;
  const areaName = region === '홍대' || region === '성수' ? region : zone?.label;
  const need = useMemo(() => (local ? [] : searchShards(delayed, city)), [local, delayed, city]);
  const needKey = need.join();
  const ready = !!directory && need.every((shard) => directory.shards.has(shard));
  useEffect(() => {
    if (home || snapshot || !window.matchMedia('(pointer:fine)').matches) return;
    const id = window.setTimeout(() => ref.current?.focus(), 0);
    return () => clearTimeout(id);
  }, [home]);
  useEffect(() => {
    if (!home || !expanded) return;
    const closeOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) changeExpansion(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [home, expanded]);
  useEffect(() => {
    let live = true;
    let wait: number | undefined;
    const onError = () => {
      if (live) setFailed(true);
    };
    if (local)
      loadArea(base, code)
        .then(() => {
          if (live) setLoaded((n) => n + 1);
        })
        .catch(onError);
    else if (need.length && !ready) {
      const start = () =>
        loadShards(base, need)
          .then((data) => {
            if (live) setDirectory(data);
          })
          .catch(onError);
      // A name without a region needs every piece. Wait for a pause so that
      // typing a region name does not fetch the whole country on its first letter.
      if (need.length < shardCount) start();
      else wait = window.setTimeout(start, 400);
    }
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [base, code, local, needKey, ready, retry]);
  const localCafes = useMemo(
    () =>
      local
        ? areaVenues(code)
            .filter((id) => hasCafeName(place(id).name) && matchesRegion(region, code, place(id).dong))
            .map((id) => {
              const v = place(id);
              return {
                id,
                name: v.name,
                label: v.fullAddr,
                search: createCafeSearchFields(zone!, v.name, v.dong, v.fullAddr),
              };
            })
        : [],
    [local, code, region, loaded],
  );
  const query = useMemo(() => parseCafeQuery(delayed), [delayed]);
  const featured = featuredCafes.filter(
    (v) =>
      (!local || (code === '11200' && matchesRegion(region, code, place(v.id).dong))) &&
      (!city || city === '서울') &&
      matchCafeQuery(query, v.search, local || !!city) !== null,
  );
  const scoped = useMemo(
    () =>
      local
        ? localCafes.filter((v) => matchCafeQuery(query, v.search, true) !== null)
        : searchIndex(delayed, city, ready ? directory.index : undefined),
    [local, localCafes, query, delayed, city, directory, ready],
  );
  // In a district list, starts whose own AI services named neither candidate come first.
  const unseen = useMemo(() => {
    const paths = new Map<string, string>();
    if (!local || !discover) return paths;
    for (const { id } of [...featuredCafes, ...localCafes]) {
      const plan = unseenSplit(id);
      if (plan) paths.set(id, scoutPath(plan));
    }
    return paths;
  }, [local, discover, localCafes]);
  const found: CafeHit[] = local || q ? [...featured, ...scoped] : [];
  // Only a few go on top, so the rest of the list keeps its usual order.
  const lead = found.filter(({ id }) => unseen.has(id));
  const top = lead.slice(0, 5).map((hit) => ({ ...hit, split: unseen.get(hit.id) }));
  const hits = [...top, ...found.filter(({ id }) => !top.some((hit) => hit.id === id))];
  // Exact place names use the same geographic scope as the results below the buttons.
  const areaOnly = !query.remaining.length ? query.codes : undefined;
  const neighborhoodOnly = !query.remaining.length ? query.scope : undefined;
  const hongdaeQuery = !local && neighborhoodOnly?.code === '11440' && (!city || city === '서울');
  const seongsuQuery = neighborhoodOnly?.code === '11200';
  const zones =
    local || hongdaeQuery
      ? []
      : !city && !q
        ? quick
        : regions
            .filter(
              ({ area, keys }) =>
                (!city || area.city === city) &&
                (seongsuQuery
                  ? area.code === '11200'
                  : areaOnly
                    ? areaOnly.has(area.code)
                    : !q || keys.some((key) => key.includes(q))),
            )
            .map(({ area }) => area);
  const busy = local ? !areaVenues(code).length : !!q && !ready;
  // Keep the search on its own navigation entry. No queries or coordinates go into share URLs.
  function listElement() {
    return home ? root.current?.querySelector('.suggestions') : root.current?.closest('dialog');
  }
  const remember = () => {
    const form: FinderSnapshot = { input, city, page, scroll: listElement()?.scrollTop ?? 0, expanded };
    history.replaceState({ ...history.state, form }, '');
  };
  function changeExpansion(next: boolean) {
    setExpanded(next);
    const state = history.state;
    if (home && state?.inlineSearch && state.form && state.form.expanded !== next) {
      history.replaceState({ ...state, form: { ...state.form, expanded: next } }, '');
    }
  }
  // Give the inline list one Back step, regardless of how many characters were typed.
  function editQuery(value: string) {
    if (home && value.trim() && !history.state?.inlineSearch) {
      history.pushState({ inlineSearch: true }, '');
    }
    if (history.state?.form || history.state?.inlineSearch) {
      const { form, ...entry } = history.state;
      if (home && value.trim()) entry.form = { input: value, city, page: 1, scroll: 0, expanded: true };
      history.replaceState(entry, '');
      if (home && !value.trim() && entry.inlineSearch) clearInline?.();
    }
    setInput(value);
    setPage(1);
  }
  useEffect(() => {
    if (!restoreScroll.current || busy || (!hits.length && !zones.length)) return;
    const frame = requestAnimationFrame(() => {
      const list = listElement();
      if (list) list.scrollTop = restoreScroll.current;
      restoreScroll.current = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [busy, hits.length, zones.length, home]);
  const selectCafe = (id: string, split?: boolean) => {
    remember();
    choose(id, split);
  };
  const goArea = (region: string) => {
    if (loading) return;
    remember();
    setExpanded(false);
    browse(region);
  };
  const search = () => {
    if (loading) return;
    if (!input.trim() && home) {
      goArea('');
      return;
    }
    changeExpansion(true);
    if (!q || normalize(input) !== q) return;
    if (hongdaeQuery) return goArea('홍대');
    if (zones.length === 1) return goArea(seongsuQuery ? '성수' : zones[0].code);
    if (!busy && !zones.length && hits.length === 1) selectCafe(hits[0].id, !!hits[0].split);
    else ref.current?.focus();
  };

  const show = !home || (expanded && !!input.trim());
  useEffect(() => {
    if (!home || !show || !root.current) return;
    const box = root.current;
    // Keep the field and the results together above phone keyboards.
    const fit = () => {
      const viewport = window.visualViewport;
      const height = viewport?.height || window.innerHeight;
      const top = box.getBoundingClientRect().top - (viewport?.offsetTop || 0);
      if (top + 275 > height) box.scrollIntoView({ block: 'start', behavior: 'instant' });
      box.style.setProperty('--results-height', Math.max(128, height - 105) + 'px');
    };
    fit();
    window.visualViewport?.addEventListener('resize', fit);
    return () => window.visualViewport?.removeEventListener('resize', fit);
  }, [home, show]);
  const displayed = hits.slice(0, 20 * page);
  const discoveries = displayed.filter((hit) => hit.split);
  const ordinary = displayed.filter((hit) => !hit.split);
  const move = (e: React.KeyboardEvent) => {
    if (home && e.key === 'Escape') {
      ref.current?.focus();
      changeExpansion(false);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const nodes = Array.from(
      root.current!.querySelectorAll<HTMLElement>('.zones button,.hitList a[href]'),
    );
    if (!nodes.length) return;
    const at = nodes.indexOf(e.target as HTMLElement);
    if (e.target !== ref.current && at === -1) return;
    e.preventDefault();
    const next = at + (e.key === 'ArrowDown' ? 1 : -1);
    (nodes[next] || ref.current)?.focus();
  };
  return (
    <div ref={root} role="search" className={'finder' + (home ? ' homeFinder' : '')} onKeyDown={move}>
      <div className="searchField">
        {!home && <Search />}
        <input
          type="text"
          ref={ref}
          aria-label="지역 또는 카페 이름 검색"
          placeholder={
            local
              ? areaName + ' 카페, 동네, 도로명 검색'
              : home
                ? '가려던 카페 이름이나 지역을 입력해 주세요'
                : '지역이나 카페 이름을 입력해 주세요'
          }
          autoComplete="off"
          enterKeyHint="search"
          value={input}
          onFocus={() => {
            changeExpansion(true);
          }}
          onClick={() => {
            if (input) changeExpansion(true);
          }}
          onChange={(e) => {
            editQuery(e.target.value);
            setExpanded(true);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            // The new dialog takes focus immediately. Don't activate its close button with this Enter.
            e.preventDefault();
            search();
          }}
        />
        {input && (
          <button
            className="clearField"
            onClick={() => {
              editQuery('');
              ref.current?.focus();
            }}
            aria-label="검색어 지우기"
          >
            <X />
          </button>
        )}
        {home && (
          <button className="launchSearch" onClick={search} aria-label="검색">
            <Search />
          </button>
        )}
      </div>
      {show && (
        <div className={home ? 'suggestions' : 'finderBody'} key={home ? delayed : 'filters'}>
          {!local && !home && (
            <div className="cities">
              {['', ...cities].map((name) => (
                <button
                  key={name}
                  aria-pressed={city === name}
                  onClick={() => {
                    setCity(name);
                    editQuery('');
                  }}
                >
                  {name || '전국'}
                </button>
              ))}
            </div>
          )}
          {error && (
            <p className="findError" role="alert">
              {error}
            </p>
          )}
          {loading && <p role="status">근처 카페를 찾고 있어요…</p>}
          {failed && (
            <>
              <p className="findError" role="alert">
                카페 목록을 불러오지 못했어요. 연결을 확인한 뒤 다시 불러와 주세요.
              </p>
              <button
                className="textLink"
                onClick={() => {
                  setFailed(false);
                  setRetry((n) => n + 1);
                }}
              >
                카페 정보를 다시 불러오기
              </button>
            </>
          )}
          {(zones.length > 0 || hongdaeQuery) && (
            <>
              <h3>
                {q ? '지역 검색 결과' : city || '바로 가기'}
                <small>
                  {!q && !city ? '전국 ' + areas.length + '개 시군구' : '지역에서 카페 고르기'}
                </small>
              </h3>
              <div className="zones">
                {hongdaeQuery && (
                  <button onClick={() => goArea('홍대')}>
                    <MapPin />
                    서울 마포구 · 홍대
                    <ChevronRight />
                  </button>
                )}
                {zones.map((a) => (
                  <button key={a.code} onClick={() => goArea(seongsuQuery ? '성수' : a.code)}>
                    <MapPin />
                    <span>{a.code === '11200' ? '서울 성동구 · 성수' : a.label}</span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            </>
          )}
          {discoveries.length > 0 && (
            <>
              <h3>
                나눠 찾을 출발 카페
                <small>
                  {lead.length > top.length ? lead.length + '곳 중 ' : ''}
                  {top.length}곳
                </small>
              </h3>
              <p className="leadNote">
                여기서 나눠 찾으면 언급한 AI의 답엔 없던 두 곳이 나와요.
              </p>
              <SourceStamp venue={place(discoveries[0].id)} />
              <CafeLinks
                hits={discoveries}
                base={base}
                start={start}
                choose={selectCafe}
                loading={loading}
              />
            </>
          )}
          {hits.length > 0 && (
            <>
              {ordinary.length > 0 && (
                <>
                  <h3>
                    {local ? areaName + ' 카페' : '카페 검색 결과'}
                    <small>가려던 카페를 골라 주세요</small>
                  </h3>
                  <CafeLinks
                    hits={ordinary}
                    base={base}
                    start={start}
                    choose={selectCafe}
                    loading={loading}
                  />
                </>
              )}
              {hits.length > displayed.length && (
                <button className="btn showAll" onClick={() => setPage((n) => n + 1)}>
                  더 보기
                </button>
              )}
            </>
          )}
          {busy && !failed && (
            <p className="note" role="status">
              카페 목록을 불러오고 있어요.
            </p>
          )}
          {!busy && !failed && !hits.length && !zones.length && !hongdaeQuery && (
            <p className="note" role="status">
              검색 결과가 없어요. 지역을 바꾸거나 이름을 짧게 입력해 보세요.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
