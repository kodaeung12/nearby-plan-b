import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Search,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Coffee,
  Copy,
  ExternalLink,
  Info,
  List,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  RotateCcw,
  Route,
  Send,
  Split,
  Users,
  Share2,
} from 'lucide-react';
import { Finder, NearbyFinder, type NearbyState, type FinderSnapshot } from './Finder';
import { findNearby } from './nearMe';
import { Home } from './Home';
import { StreetMap } from './StreetMap';
import { AreaMap, measured, numbered, SpotTile, useLastStops } from './DotMaps';
import { finding, resultText } from './finding';
import { Branches } from './Branches';
import { AreaFinding, perQuestion, Proof, SourceStamp, unseenByStart } from './PlanProof';
import { assignments, invite, joinHere, readRoute, routeUrl, splitPlan, type RoutePlan } from './scout';
import { splitFacts } from './split';
import { Dialog, ext, Guide, Method, SaveButton, Saved, Share, VenueInfo } from './Details';
import {
  areaMap,
  dataset,
  dateLabel,
  describe,
  distance,
  farLegs,
  loadArea,
  areaCode,
  validCode,
  tokenCode,
  isKey,
  isLocal,
  isStale,
  lastStart,
  lastStartKey,
  origins,
  originPath,
  meetPath,
  fromUrl,
  lostStart,
  questionLink,
  registerSource,
  storeDate,
  metres,
  nearestCafe,
  lonelyLimit,
  nextPair,
  options,
  place,
  planFor,
  planUrl,
  shareText,
  span,
  type Origin,
  type Pick,
  type Key,
} from './places';

type Popup =
  | 'find'
  | 'local'
  | 'nearby'
  | { region: string }
  | 'guide'
  | 'saved'
  | 'method'
  | 'map'
  | 'route'
  | 'invite'
  | 'join'
  | { info: Key }
  | { share: Pick };
type Props = { home?: boolean; start: Origin; meet?: Pick; base: string };
const storageKey = 'nearby-plan-b:bookmarks';
const headline: Record<string, string> = {
  find: '지역과 카페 검색',
  nearby: '내 주변 카페 찾기',
  local: '출발 카페 바꾸기',
  guide: '이용 방법',
  saved: '저장한 카페',
  method: '카페 선정 기준',
  map: '동선 크게 보기',
  route: '동선 공유하기',
  invite: '친구 몫 보내기',
  join: '자리 잡은 곳으로 부르기',
};

function OriginChooser({ start, choose }: { start: Origin; choose: () => void }) {
  const name = place(start).name;
  return (
    <span className="origin">
      <button
        className="change"
        aria-haspopup="dialog"
        aria-label={'출발지 바꾸기, 지금 ' + name}
        onClick={choose}
      >
        <span>{name}</span>
        <ChevronDown strokeWidth={2.8} />
        <svg className="underline" viewBox="0 0 210 13" preserveAspectRatio="none" aria-hidden>
          <path d="M3 9Q80 -1 206 7Q212 9 203 10Q85 6 8 13Q1 13 3 9Z" fill="currentColor" />
        </svg>
      </button>
    </span>
  );
}

export function App({ home: initialHome = false, start: initial, meet, base }: Props) {
  const [home, setHome] = useState(initialHome);
  const [plan, setPlan] = useState<RoutePlan>(() => planFor(initial));
  const start = plan.start;
  const source = place(start);
  const [around, setAround] = useState<NearbyState>({});
  const locationId = useRef(0);
  // A single in-memory return path. History gets an opaque key, never GPS coordinates.
  const lastNearby = useRef<{ key: string; state: NearbyState } | null>(null);
  const [restored, setRestored] = useState<{ key: number; form?: FinderSnapshot }>({ key: 0 });
  const [loading, setLoading] = useState(false);
  const [focus, setFocus] = useState<{ id: string; seq: number }>();
  const [loadError, setLoadError] = useState('');
  // Set when a shared link named a start that could not be found, until another start is chosen.
  const [lost, setLost] = useState(false);
  const changeId = useRef(0);
  const activeRoute = useRef('');
  const pendingBack = useRef<'clear' | 'panel' | null>(null);
  const focusId = useRef(0);
  const entryTitle = useRef('');
  const routeRef = useRef<HTMLElement>(null);
  const [stack, setStack] = useState<Popup[]>([]);
  const [bookmarks, setBookmarks] = useState<Pick[]>([]);
  const visibleBookmarks = bookmarks.filter(isKey);
  const [mobileMap, showMap] = useState(false);
  const [toast, setToast] = useState('');
  const [manual, setManual] = useState('');
  const [hover, setHover] = useState<Key | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const { current, left, spots: serialSpots, total } = describe(plan);
  const split = !!plan.scout;
  const { mine, friend } = assignments(plan);
  const spots = split ? [source, mine, friend] : serialSpots;
  const facts = split ? splitFacts(start, plan.pair) : null;
  const fork = !home && !meet && !plan.step ? splitPlan(start) : null;
  const previous = place(current);
  const modal = stack.at(-1);
  const meeting = meet && place(meet);
  const step = plan.step;
  const proposed = options(start);
  const other = useLastStops(plan), marks = step === 2 ? numbered(current, other) : [];
  const selected = focus && spots.find((v) => v.id === focus.id);
  const strict = left.length > 0 && left.every((id) => place(id).qualified);
  const distant = left.some((id, i) => distance(id, spots[i].id) > 1700);
  // Past the limit the copy gives the straight-line distance instead of calling the stop nearby.
  const far = split ? [] : farLegs(current, left);
  const farText = far
    .map((leg) => (leg.from === start ? '플랜 B까지' : '플랜 B에서 C까지') + ' 직선 ' + metres(leg.metres))
    .join(', ');
  function jump(id: string) {
    if (meet) {
      info(meet);
      return;
    }
    setFocus({ id, seq: ++focusId.current });
    setHover(null);
    if (window.matchMedia('(max-width:880px)').matches && modal !== 'map') {
      showMap(true);
      requestAnimationFrame(() =>
        routeRef.current?.scrollIntoView({ behavior: 'instant', block: 'nearest' }),
      );
    }
  }
  async function choose(id: string, asSplit = false) {
    const version = ++changeId.current;
    setLoading(true);
    setLoadError('');
    try {
      if (!origins.some((key) => key === id)) await loadArea(base, areaCode(id));
      if (version !== changeId.current) return;
      const next: RoutePlan = ((split || asSplit) && splitPlan(id)) || planFor(id);
      const url = next.scout ? routeUrl(absolute(), next) : base + originPath(id);
      if (meet) {
        location.assign(url);
        return;
      }
      const parsed = new URL(url, location.href);
      const nextPath = parsed.pathname + parsed.search;
      const samePage = location.pathname + location.search === nextPath;
      if (samePage && stack.length) {
        close();
        return;
      }
      if (!samePage) history.pushState(null, '', nextPath);
      activeRoute.current = location.pathname + location.search;
      setHome(false);
      setPlan(next);
      setLost(false);
      setHover(null);
      setFocus(undefined);
      showMap(false);
      clearPopup();
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      if (version === changeId.current)
        setLoadError('카페 정보를 불러오지 못했어요. 다른 장소를 고르거나 다시 시도해 주세요.');
    } finally {
      if (version === changeId.current) setLoading(false);
    }
  }
  const open = (dialog: Popup) => {
    // Include map, details and share sheets so Back returns to the underlying view.
    const nearbyKey = dialog === 'nearby' ? String(Date.now()) : history.state?.nearbyKey;
    if (dialog === 'nearby') lastNearby.current = null;
    const panels = [...stack, dialog];
    history.pushState({ panels, nearbyKey }, '');
    setRestored((prev) => ({ key: prev.key + 1 }));
    setLoadError('');
    setManual('');
    setToast('');
    setStack(panels);
  };
  const browse = (region: string) => open(region ? { region } : 'find');
  const locate = () => {
    const version = ++locationId.current;
    const retry = around.result?.retry;
    if (modal !== 'nearby') open('nearby');
    const key: string = history.state.nearbyKey;
    setAround({ result: around.result, pending: true });
    (retry ? retry() : findNearby(base))
      .then((result) => {
        if (version !== locationId.current) return;
        lastNearby.current = { key, state: { result } };
        setAround({ result });
      })
      .catch((err) => {
        if (version === locationId.current) setAround({ error: err.message });
      });
  };
  const clearPopup = (keepLocation = false) => {
    changeId.current++;
    setLoading(false);
    setLoadError('');
    setStack([]);
    if (!keepLocation) {
      locationId.current++;
      setAround({});
    }
    setManual('');
    setToast('');
  };
  function goBack(depth: number, reason: 'panel' | 'clear') {
    if (pendingBack.current) return;
    pendingBack.current = reason;
    history.go(-depth);
  }
  const close = () => {
    const depth = history.state?.panels?.length ?? history.state?.searchPanels?.length;
    if (history.state?.nearbyKey) lastNearby.current = null;
    if (depth) goBack(depth, 'panel');
    else clearPopup();
  };
  const back = () => goBack(1, 'panel');
  const info = (id: Key) => open({ info: id });
  const share = (id: Pick) => open({ share: id });
  function notify(message: string) {
    clearTimeout(timer.current);
    setToast(message);
    timer.current = window.setTimeout(() => setToast(''), 2300);
  }
  useEffect(() => {
    let alive = true;
    async function restore() {
      const clearing = pendingBack.current === 'clear';
      pendingBack.current = null;
      const route = location.pathname + location.search;
      // Preserve focus and caret when the last character was erased.
      if (clearing && activeRoute.current === route && !history.state?.panels) return;
      const savedPanels: Popup[] = history.state?.panels ?? history.state?.searchPanels ?? [];
      // After a reload, a bookmarked venue from another district may not be loaded yet.
      const panels = savedPanels.filter(
        (p) => typeof p === 'string' || 'region' in p || isKey('info' in p ? p.info : p.share),
      );
      const form: FinderSnapshot | undefined = history.state?.form;
      const nearby = panels.includes('nearby');
      clearPopup(nearby);
      const saved = lastNearby.current;
      if (nearby && saved && saved.key === history.state?.nearbyKey) {
        setAround((current) => (current.pending ? current : saved.state));
      }
      setRestored((prev) => ({ key: prev.key + 1, form }));
      setStack(panels);
      // A dialog transition on the same route must not reset map zoom, pins or the mobile tab.
      if (meet || activeRoute.current === route) return;
      const version = changeId.current;
      const [kind, code] = location.pathname.slice(base.length).split('/');
      try {
        if (kind === 'area' && validCode(code)) await loadArea(base, code);
        else if (kind === 'cafe' && tokenCode(code)) await loadArea(base, tokenCode(code));
        if (!alive || version !== changeId.current) return;
        activeRoute.current = route;
        setHome(!kind || kind === 'index.html');
        const origin = fromUrl(base);
        setPlan(readRoute(origin, location.search));
        setLost(lostStart(base));
        setFocus(undefined);
        showMap(false);
        setHover(null);
      } catch {
        if (alive && version === changeId.current) location.reload();
      }
    }
    restore();
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(saved)) {
        const ids = [
          ...new Set(
            saved.filter(
              (id): id is string => typeof id === 'string' && (isKey(id) || !!tokenCode(id)),
            ),
          ),
        ];
        setBookmarks(ids);
        Promise.allSettled(
          [...new Set(ids.map(tokenCode).filter(Boolean))].map((code) => loadArea(base, code)),
        ).then(() => {
          if (alive) setBookmarks((current) => current.slice());
        });
      }
    } catch {
      /* Private browsing may not provide storage. */
    }
    window.addEventListener('popstate', restore);
    return () => {
      alive = false;
      window.removeEventListener('popstate', restore);
      clearTimeout(timer.current);
    };
  }, [base, meet]);
  const farStart = farLegs(start, plan.pair).length > 0;
  // Looked up after the first paint. The preset Seongsu starts need the district list for it.
  const [closest, setClosest] = useState<{ start: string; id: string; metres: number }>();
  useEffect(() => {
    if (home || meet) return;
    let alive = true;
    loadArea(base, areaCode(start)).then(
      () => {
        const found = nearestCafe(start);
        if (alive && found) setClosest({ start, ...found });
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [base, home, meet, start]);
  const nearest = closest?.start === start ? closest : undefined;
  // Every candidate is at least as far as the closest one, so past the limit none of them is nearby.
  const lonely = !!nearest && nearest.metres > lonelyLimit;
  const found = finding({
    lonely,
    limitKm: lonelyLimit / 1000,
    split,
    outside: !!facts?.outside,
    distinct: !!facts?.distinct,
    distant,
    strict,
    unseen: unseenByStart(source, spots.slice(1)),
    named: left.map((id) => place(id).item.counts),
    near: !far.length,
    speakers: source.active,
    models: dataset.models.length,
  });
  // The two cafes of the result with their straight-line distance, as the card under the heading and the message name them.
  const stops =
    spots.length === 3
      ? spots.slice(1).map((v, i) => ({
          mark: split ? (i ? '친구' : '나') : i ? 'C' : 'B',
          label: split ? '' : i ? '플랜 C' : '플랜 B',
          name: v.name,
          // The card names a cafe as its pin does. A short name that was cut to fit is not one to show, so the whole name goes there.
          brief: v.short.endsWith('…') ? v.name : v.short,
          away: (split || !i ? '' : 'B에서 ') + '직선 ' + span((split || !i ? source : spots[1]).id, v.id),
        }))
      : [];
  const sendable = !home && !meet && !step && !lonely && stops.length === 2;
  // The records of B and C the finding rests on, for the weeks and the GenRank question beside it. Two questions are told apart by plan.
  const cited = perQuestion(spots.slice(1)).map((v, i, all) => ({ v, plan: all.length > 1 ? '플랜 ' + 'BC'[i] + ' ' : '' }));
  async function sendResult() {
    const url = routeUrl(absolute(), plan);
    const head = source.name + (split ? ' 앞에서 나눠 찾기' : '에 자리가 없다면?');
    const text = resultText({
      head,
      found,
      stops: stops.map((stop) => ({ ...stop, away: stop.away.replace(/^B에서/, '플랜 B에서') })),
      sources: cited.map(({ v, plan }) => ({ weeks: measured, plan, link: questionLink(v) })),
      url,
    });
    if (navigator.share) {
      try {
        await navigator.share({ title: head, text: text.replace(url, '').trim(), url });
        return;
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return;
      }
    }
    copy(text, '보낼 내용을 복사했어요');
  }
  // The clock is read after the first paint so the prerendered pages hydrate unchanged.
  const [stale, setStale] = useState(false);
  useEffect(() => setStale(isStale(Date.now())), []);
  useEffect(() => {
    if (home || meet) return;
    try {
      localStorage.setItem(lastStartKey, JSON.stringify(lastStart(start)));
    } catch {
      /* Private browsing may not provide storage. */
    }
  }, [home, meet, start]);
  useEffect(() => {
    if (!entryTitle.current) entryTitle.current = document.title;
    if (home) document.title = '가려던 카페가 만석이라면? | 여기 옆, 플랜B';
    else if (meeting) document.title = meeting.name + '에서 만나요 | 여기 옆, 플랜B';
    else if (plan.scout) document.title = mine.name + ' 확인하기 | 여기 옆, 플랜B';
    else
      document.title =
        !initialHome && start === initial
          ? entryTitle.current
          : source.name + (farStart ? ' 대신 갈 카페' : ' 근처 카페') + ' | 여기 옆, 플랜B';
  }, [home, initialHome, start, meeting, initial, source.name, plan.scout, mine.name, farStart]);
  function toggle(id: Pick) {
    if (!isKey(id)) return;
    const saved = bookmarks.includes(id);
    const values = saved ? bookmarks.filter((v) => v !== id) : [id, ...bookmarks];
    setBookmarks(values);
    try {
      localStorage.setItem(storageKey, JSON.stringify(values));
      notify(saved ? '저장을 취소했어요' : '저장한 카페에 담았어요');
    } catch {
      notify('현재 화면에서만 저장돼요');
    }
  }
  const absolute = () => new URL(base, location.origin).href;
  function update(p: RoutePlan) {
    setFocus(undefined);
    setPlan(p);
    showMap(false);
    setHover(null);
    history.pushState(null, '', routeUrl(absolute(), p));
    activeRoute.current = location.pathname + location.search;
  }
  async function copy(value: string, msg: string) {
    try {
      await navigator.clipboard.writeText(value);
      setManual('');
      notify(msg);
    } catch {
      if (!modal) open('guide');
      setManual(value);
    }
  }
  function renderMap(full: boolean) {
    return (
      <StreetMap
        key={spots.map((s) => s.id).join()}
        spots={meeting ? [meeting] : spots}
        split={split}
        step={step}
        active={focus?.id || hover || current}
        focus={focus}
        onReset={() => setFocus(undefined)}
        onSelect={jump}
        full={full}
        onFull={full ? close : () => open('map')}
      />
    );
  }
  function focusBar() {
    if (!selected || meet) return null;
    return (
      <div className="inspect" aria-live="polite">
        <button className="inspectName" onClick={() => info(selected.id)}>
          <strong>
            {selected.name}
            <ChevronRight />
          </strong>
          <span>{selected.fullAddr}</span>
        </button>
        <a className="inspectMap" href={selected.mapUrl} {...ext}>
          네이버 지도
          <ArrowUpRight />
        </a>
        {isKey(selected.id) && (
          <button className="inspectShare" onClick={() => share(selected.id)}>
            <Send />
            여기서 만나자
          </button>
        )}
        <button className="allStops" onClick={() => setFocus(undefined)}>
          <RotateCcw />
          전체 동선
        </button>
      </div>
    );
  }
  function popupBody(panel: Popup) {
    if (manual)
      return (
        <div className="manual">
          <p>아래 내용을 직접 복사해 주세요.</p>
          <textarea
            aria-label="직접 복사"
            onFocus={(e) => e.target.select()}
            value={manual}
            readOnly
            rows={5}
          />
        </div>
      );
    if (panel === 'nearby')
      return (
        <>
          <NearbyFinder
            {...around}
            retry={locate}
            base={base}
            loading={loading}
            choose={choose}
            browse={browse}
          />
          {loadError && <p role="alert">{loadError}</p>}
        </>
      );
    if (panel === 'find' || panel === 'local' || (typeof panel === 'object' && 'region' in panel))
      return (
        <>
          <Finder
            key={restored.key}
            snapshot={restored.form}
            start={home ? undefined : start}
            base={base}
            browse={browse}
            region={panel === 'local' ? areaCode(start) : typeof panel === 'object' ? panel.region : ''}
            discover={home && typeof panel === 'object'}
            choose={choose}
            loading={loading}
          />
          {loadError && <p role="alert">{loadError}</p>}
        </>
      );
    if (panel === 'map')
      return (
        <>
          {renderMap(true)}
          {focusBar()}
        </>
      );
    if (panel === 'saved') return <Saved keys={visibleBookmarks} open={info} toggle={toggle} />;
    if (panel === 'method') return <Method venue={source} />;
    if (panel === 'guide') return <Guide />;
    if (panel === 'invite' || panel === 'join') {
      const message = panel === 'join' ? joinHere(absolute(), plan) : invite(absolute(), plan);
      return <Share {...message} copy={copy} friendStop={panel === 'invite' ? friend.name : undefined} />;
    }
    if (panel === 'route') {
      const url = planUrl(absolute(), plan);
      const title = spots.map((v) => v.short).join(' → ');
      const message =
        source.areaLabel +
        '에서 이렇게 가볼까?\n' +
        spots.map((v) => v.name + ' · ' + v.fullAddr).join('\n') +
        '\n\n카페 동선 보기 ' +
        url;
      return <Share title={title} content={message} url={url} copy={copy} />;
    }
    if ('info' in panel) return <VenueInfo id={panel.info} share={share} copy={copy} />;
    const id = panel.share;
    const url = new URL(meetPath(id), absolute()).href;
    return <Share title={place(id).name} content={shareText(id, url)} url={url} copy={copy} />;
  }
  const status = toast && (
    <span className="toast" role="status">
      <Check size={17} />
      {toast}
    </span>
  );
  return (
    <>
      <header>
        <div className="frame topbar">
          <a className="brand" href={base}>
            <img src={base + 'mark.svg'} width="40" height="40" alt="" />
            여기 옆, 플랜<span>B</span>
          </a>
          {!home && (
            <button className="findBar" aria-label="지역과 카페 검색" onClick={() => open('find')}>
              <Search />
              <span>지역이나 카페 이름으로 검색</span>
            </button>
          )}
          <nav aria-label="메뉴">
            <button className="guideLink" onClick={() => open('guide')} aria-label="이용 방법">
              <CircleHelp />
              <span>이용 방법</span>
            </button>
            <button className="bookmarks" onClick={() => open('saved')}>
              <Bookmark />
              <span>저장한 카페</span>
              {visibleBookmarks.length > 0 && <b>{visibleBookmarks.length}</b>}
            </button>
          </nav>
        </div>
      </header>
      <main className="frame">
        {stale && (
          <p className="staleNote" role="status">
            <Info />
            <span>
              AI 언급 기록이 {dateLabel} 주에서 멈춰 있어요. 그 뒤의 답은{' '}
              <a href={questionLink(home ? place('daelim') : meeting || spots.find((v) => v.active) || source)} {...ext}>
                GenRank.com
              </a>
              에서 확인해 주세요.
            </span>
          </p>
        )}
        {lost && !home && !meet && (
          <p className="staleNote" role="status">
            <Info />
            <span>
              링크의 카페를 찾지 못했어요. {source.areaLabel}의 기본 출발지 <b>{source.name}</b>에서 시작해요.
            </span>
          </p>
        )}
        {home ? (
          <Home
            key={restored.key}
            snapshot={!stack.length ? restored.form : undefined}
            clearInline={() => goBack(1, 'clear')}
            base={base}
            choose={choose}
            browse={browse}
            locate={locate}
            loading={loading}
            error={loadError}
            saved={visibleBookmarks}
            info={info}
          />
        ) : meet && meeting ? (
          <section className="meet">
            <div className="meetIntro">
              <span className="eyebrow">
                <MapPin />
                {meeting.areaLabel} 약속 장소
              </span>
              <div className="meetName">
                <h1>{meeting.name}</h1>
                <SaveButton id={meet} saved={visibleBookmarks.includes(meet)} toggle={toggle} />
              </div>
              <button className="textLink" onClick={() => copy(meeting.fullAddr, '주소를 복사했어요')}>
                <Copy />
                {meeting.fullAddr}
              </button>
              <p>{meeting.desc}</p>
              <div className="modalActions">
                <a className="btn primary" {...ext} href={meeting.mapUrl}>
                  네이버 지도 열기
                  <ArrowUpRight />
                </a>
                <button className="btn" onClick={() => share(meet)}>
                  <Share2 />
                  다시 공유하기
                </button>
              </div>
              <button className="detailLink" onClick={() => info(meet)}>
                <Info />
                {meeting.active ? '카페 정보와 AI 언급 기록' : '카페 정보와 출처'}
              </button>
              <SourceStamp venue={meeting} />
            </div>
            <div className="mapShell">{renderMap(false)}</div>
            <a className="return" href={isLocal(meet) ? base : base + originPath(meet)}>
              {isLocal(meet) ? '다른 카페로 시작하기' : meeting.areaLabel + '의 다른 카페도 둘러보기'}
              <ArrowRight />
            </a>
          </section>
        ) : (
          <>
            <section className={'hero' + (split ? ' splitHero' : '')}>
              <div className="intro">
                <button
                  className="eyebrow regionSelect"
                  aria-label={'지역 바꾸기, 지금 ' + source.areaLabel}
                  onClick={() => open('find')}
                >
                  <MapPin />
                  {source.areaLabel}
                  <ChevronDown />
                </button>
                <h1>
                  {step === 0 ? (
                    <>
                      <OriginChooser start={start} choose={() => open('local')} />{split ? ' 앞에서' : '에'}{' '}
                      <span>{split ? '나눠 찾기' : '자리가 없다면?'}</span>
                    </>
                  ) : step === 1 ? (
                    <>
                      {previous.short}도 <span>만석인가요?</span>
                    </>
                  ) : (
                    <>
                      다른 카페를 <span>찾아볼까요?</span>
                    </>
                  )}
                </h1>
                {step === 0 ? (
                  <>
                    <p>
                      {found.parts[0]}
                      {found.parts[1] && <strong>{found.parts[1]}</strong>}
                      {found.parts[2]}
                      {found.counted && cited.map(({ v, plan }) => (
                        <span key={v.slug}>
                          {' '}
                          <a className="weekSource" href={questionLink(v)} {...ext} aria-label={v.name + ' 원본 질문, ' + plan + 'GenRank · ' + measured}>
                            {plan}GenRank · {measured}
                          </a>
                        </span>
                      ))}
                      {found.onScreen}
                      {far.length > 0 && ' ' + farText + '예요.'}
                    </p>
                    {sendable && (
                      <div className="findCard">
                        <ul>
                          {stops.map((stop, i) => (
                            <li key={i}>
                              <b>{stop.mark}</b>
                              <span>{stop.brief}</span>
                              <small>{stop.away}</small>
                            </li>
                          ))}
                        </ul>
                        <button className="btn" onClick={sendResult}>
                          <Send />이 결과 보내기
                        </button>
                      </div>
                    )}
                    {!split && <AreaFinding start={start} />}
                  </>
                ) : (
                  <p>
                    {step === 1
                      ? '첫 번째 카페에서 다음 장소까지의 거리를 보여드려요.'
                      : previous.short + '에서 가까운 카페를 더 찾아보세요.'}
                  </p>
                )}
              </div>
              <AreaMap spots={spots} next={other} around={start} split={split} bare={sendable} labels={split ? ['나', '친구'] : [step ? 'C' : 'B', 'C']} />
            </section>
            {fork && (
              <div className="routeModes">
                <div role="group" aria-label="카페 찾는 방법">
                  <button aria-pressed={!split} onClick={() => { if (split) update(planFor(start)); }}>
                    <Route size={17}/> 차례로 가기
                  </button>
                  <button aria-pressed={split} onClick={() => { if (!split) update(fork); }}>
                    <Split size={17}/> 둘이 나눠 찾기
                  </button>
                </div>
                {facts ? (
                  <span><small>같은 두 곳 · 합류 전 직선거리</small>
                    <strong>차례로 {metres(facts.serial)}</strong>
                    <strong>나눠서 먼 쪽 {metres(facts.parallel)}</strong>
                  </span>
                ) : (isLocal(start) || source.dong.startsWith('성수')) && (
                  <a href={base+'together/?from='+start}><Users size={16}/>따로 오는 친구가 있다면? <b>성수에서 중간 지점 찾기</b><ChevronRight size={15}/></a>
                )}
              </div>
            )}
            <div className="mobileTabs">
              <button aria-pressed={!mobileMap} onClick={() => showMap(false)}>
                <List />
                카페 목록
              </button>
              <button aria-pressed={mobileMap} onClick={() => showMap(true)}>
                <MapIcon />
                지도 보기
              </button>
            </div>
            <div className={'workspace' + (mobileMap ? ' viewMap' : '') + (split ? ' withBranches' : '')}>
              {split ? <Branches plan={plan} update={update} info={info} jump={jump}
                saved={visibleBookmarks} toggle={toggle} focused={selected?.id}
                openInvite={() => open('invite')} openJoin={() => open('join')} /> : (
              <section className="choices" aria-label="대안 카페">
                <div className="rowHead">
                  <h2>
                    {!step ? (far.length ? '플랜 B · C' : '근처 플랜 B · C') : step === 1 ? '다음 플랜 C' : '주변 카페'}
                    {step < 2 && <span>{left.length}곳</span>}
                  </h2>
                  {step > 0 ? (
                    <button onClick={() => update({ ...plan, step: step - 1 })}>
                      <RotateCcw />
                      이전으로
                    </button>
                  ) : (
                    proposed.length > 1 && (
                      <button onClick={() => update(nextPair(plan))}>
                        <RefreshCw />
                        다른 조합 보기
                      </button>
                    )
                  )}
                </div>
                <div className="cardList" aria-live="polite">
                  {left.map((id, index) => {
                    const v = place(id),
                      n = index + step + 1,
                      from = spots[index];
                    return (
                      <article
                        className={'card candidate' + n + (selected?.id === id ? ' chosen' : '')}
                        onClick={(e) => {
                          if (!(e.target as HTMLElement).closest('a,button')) jump(id);
                        }}
                        key={id + n}
                        onMouseEnter={() => setHover(id)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(id)}
                        onBlur={() => setHover(null)}
                      >
                        <button
                          className="photo spot"
                          aria-label={v.name + ' 지도에서 보기'}
                          onClick={() => jump(id)}
                        >
                          <span className="number" aria-label={'플랜 ' + (n === 1 ? 'B' : 'C')}>
                            {n === 1 ? 'B' : 'C'}
                          </span>
                          <SpotTile to={v} from={from} around={start} />
                        </button>
                        <div className="cardInfo">
                          <div className="cardTitle">
                            <h3>
                              <button
                                aria-pressed={selected?.id === id}
                                onClick={() => jump(id)}
                                title={v.name + ' 지도에서 보기'}
                              >
                                {v.name}
                              </button>
                            </h3>
                            <SaveButton id={id} saved={bookmarks.includes(id)} toggle={toggle} />
                          </div>
                          <div className="meta">
                            <Navigation size={14} />
                            {from.short}에서 <b>{span(from.id, id)}</b>
                            <i />
                            {v.feature}
                          </div>
                          <button
                            className={'badge' + (v.active ? '' : ' nearBadge')}
                            onClick={() => info(id)}
                          >
                            <Mention venue={v} more />
                            <Info />
                          </button>
                          {v.active > 0 && <SourceStamp venue={v}/>}
                          <div className="actions">
                            <button
                              className="btn primary"
                              aria-haspopup="dialog"
                              title="친구에게 보낼 약속 메시지 만들기"
                              onClick={() => share(id)}
                            >
                              <Send />
                              여기서 만나자
                            </button>
                            <a
                              className="btn"
                              href={v.mapUrl}
                              title="네이버 지도에서 위치와 영업시간 확인"
                              {...ext}
                            >
                              지도 보기
                              <ArrowUpRight />
                            </a>
                            {index === 0 && (
                              <button
                                className="skip"
                                onClick={() => update({ ...plan, step: step + 1 })}
                              >
                                여기도 만석
                                <ChevronRight />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  {step === 0 &&
                    nearest &&
                    (plan.pair.includes(nearest.id) ? (
                      <p className="nearest">
                        직선거리로는 플랜 {plan.pair[0] === nearest.id ? 'B' : 'C'}가 가장 가까워요.
                      </p>
                    ) : (
                      <button className="extra nearest" onClick={() => info(nearest.id)}>
                        <span>
                          가장 가까운 곳 <b>{place(nearest.id).name}</b>
                        </span>
                        <small>직선 {metres(nearest.metres)}</small>
                        <ChevronRight />
                      </button>
                    ))}
                  {step === 1 && (
                    <div className="nextAdvice">
                      <Route />
                      <div>
                        <h3>{previous.short}에서 출발해요</h3>
                        <p>
                          점선은 직선거리예요. ‘지도 보기’에서 실제로 걷는 길과 영업시간을 확인한 뒤
                          약속을 옮겨 주세요.
                        </p>
                        <button className="textLink" onClick={() => update({ ...plan, step: 0 })}>
                          처음 동선 다시 보기
                          <ChevronRight />
                        </button>
                      </div>
                    </div>
                  )}
                  {step === 2 && (
                    <div className="end">
                      <h3>
                        {other.length ? '아직 가보지 않은 후보예요' : '준비한 두 곳을 모두 확인했어요'}
                      </h3>
                      <p>{previous.short} 주변은 네이버 지도에서도 찾아볼 수 있어요.</p>
                      {perQuestion(other.map(place)).map((v, _, all) => (
                        <SourceStamp key={v.slug} venue={v} asked={all.length > 1} />
                      ))}
                      {other.map((id) => (
                        <button className="extra" key={id} onClick={() => info(id)}>
                          {marks.includes(id) && <b className="order">{marks.indexOf(id) + 1}</b>}
                          <span>
                            {place(id).name}
                            <span className={'badge' + (place(id).active ? '' : ' nearBadge')}>
                              <Mention venue={place(id)} />
                            </span>
                          </span>
                          <small>직선 {span(current, id)}</small>
                          <ChevronRight />
                        </button>
                      ))}
                      <a className="btn primary" href={areaMap(current)} {...ext}>
                        주변 카페 검색
                        <ArrowUpRight />
                      </a>
                      <button className="textLink" onClick={() => update({ ...plan, step: 0 })}>
                        <RotateCcw />
                        처음부터 다시 보기
                      </button>
                    </div>
                  )}
                </div>
              </section>)}
              <section ref={routeRef} className="route" aria-label="카페 동선">
                <div className="rowHead">
                  <h2>
                    {left.length ? (
                      <>
                        {split ? '각자 갈 곳' : '이동 동선'}<small>직선거리 기준</small>
                      </>
                    ) : (
                      '마지막 장소'
                    )}
                  </h2>
                  {left.length > 0 && (
                    <button onClick={() => open(split ? 'invite' : 'route')}>
                      <Share2 />
                      {split ? '친구 몫 보내기' : '동선 공유하기'}
                    </button>
                  )}
                </div>
                <div className="mapShell">
                  {renderMap(false)}
                  {focusBar()}
                  <div className="legend">
                    <div className="stops">
                      {spots.map((v, i) => (
                        <button
                          key={v.id}
                          onClick={() => jump(v.id)}
                          aria-pressed={selected?.id === v.id}
                        >
                          {i > 0 && !split && <ChevronRight />}
                          <span className={'dot dot' + (i ? i + step : 0) + (split && i === 2 ? ' friendDot' : '')}>
                            {i ? split ? i === 1 ? '나' : '친구' : i + step === 1 ? 'B' : 'C' : <Coffee />}
                          </span>
                          {v.short}
                        </button>
                      ))}
                    </div>
                    {left.length > 0 && !split && <span className="total">직선 {metres(total)}</span>}
                  </div>
                </div>
                <button className="btn mobileReturn" onClick={() => showMap(false)}>
                  카페 목록 보기
                  <ArrowRight />
                </button>
              </section>
            </div>
            <div className="disclaimer">
              <span>
                <Info />
                거리는 직선 기준이에요. 빈자리와 영업 여부는 방문 전에 따로 확인해 주세요.
              </span>
              <button onClick={() => open('method')}>
                카페 선정 기준
                <ChevronRight />
              </button>
            </div>
            {step < 2 && <Proof plan={plan} info={info}/>}
          </>
        )}
      </main>
      <footer className="frame">
        <span>
          <a
            href={
              home
                ? questionLink(place('daelim'))
                : questionLink(meeting || spots.find((v) => v.active) || source)
            }
            {...ext}
          >
            출처: GenRank.com
            <ExternalLink />
          </a>{' '}
          {dateLabel} 기준 4주간의 AI 답변
        </span>
        <span>
          <a href={registerSource} {...ext}>
            소상공인시장진흥공단
            <ExternalLink />
          </a>
          {storeDate} 상가 정보
        </span>
      </footer>
      {modal ? (
        <Dialog
          title={
            manual
              ? '직접 복사'
              : typeof modal === 'string'
                ? headline[modal]
                : 'region' in modal
                  ? '가려던 카페 고르기'
                  : 'info' in modal
                    ? place(modal.info).name
                    : '여기서 만나자'
          }
          close={close}
          back={stack.length > 1 ? back : undefined}
          wide={modal === 'map'}
        >
          {popupBody(modal)}
          {status}
        </Dialog>
      ) : (
        status
      )}
    </>
  );
}

// What the AI records say of a cafe, as its badge puts it. `more` adds what pressing the badge opens.
function Mention({ venue: v, more = false }: { venue: ReturnType<typeof place>; more?: boolean }) {
  return v.qualified ? (
    <>
      <span className={v.model.startsWith('네이버') ? 'naver' : 'ai'}>
        {v.model.startsWith('네이버') ? 'N' : v.model[0]}
      </span>
      {v.model}만 언급 <b>{v.count}/4주</b>
    </>
  ) : v.active ? (
    <>
      <Coffee />
      AI {v.active}곳 언급{more && ' · 기록 보기'}
    </>
  ) : (
    <>
      <MapPin />
      거리 기준{more && ' · 매장 정보'}
    </>
  );
}
