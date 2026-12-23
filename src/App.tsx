import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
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
  Share2,
} from 'lucide-react';
import { StreetMap } from './StreetMap';
import { Dialog, ext, Guide, Method, SaveButton, Saved, Share, VenueInfo } from './Details';
import {
  areaMap,
  dateLabel,
  describe,
  distance,
  genrank,
  isPick,
  metres,
  nextPair,
  options,
  origins,
  place,
  planFor,
  planUrl,
  readPlan,
  shareText,
  span,
  type Origin,
  type Pick,
  type Plan,
  type Key,
} from './places';

type Popup = 'guide' | 'saved' | 'method' | 'map' | 'route' | { info: Key } | { share: Pick };
type Props = { start: Origin; meet?: Pick; base: string };
const storageKey = 'nearby-plan-b:bookmarks';
const headline: Record<string, string> = {
  guide: '이용 방법',
  saved: '저장한 카페',
  method: '카페 선정 기준',
  map: '동선 크게 보기',
  route: '동선 공유하기',
};

function OriginChooser({ start, base }: { start: Origin; base: string }) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <span
      className="origin"
      ref={host}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false);
          host.current?.querySelector('button')?.focus();
        }
      }}
      onBlur={(e) => {
        if (!host.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        className="change"
        aria-expanded={open}
        aria-label={'출발지 변경, 현재 ' + place(start).name}
        onClick={() => setOpen(!open)}
      >
        {place(start).name}
        <ChevronDown strokeWidth={2.8} />
        <svg className="underline" viewBox="0 0 210 13" preserveAspectRatio="none" aria-hidden>
          <path d="M3 9Q80 -1 206 7Q212 9 203 10Q85 6 8 13Q1 13 3 9Z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <span className="drop">
          <span>처음 약속한 카페</span>
          {origins.map((id) => (
            <a
              key={id}
              href={base + 'seongsu/' + id + '/'}
              aria-current={start === id ? 'page' : undefined}
            >
              <span>
                {place(id).name}
                <small>{place(id).addr}</small>
              </span>
              {start === id && <Check size={18} />}
            </a>
          ))}
        </span>
      )}
    </span>
  );
}

export function App({ start, meet, base }: Props) {
  const [plan, setPlan] = useState(() => planFor(start));
  const [stack, setStack] = useState<Popup[]>([]);
  const [bookmarks, setBookmarks] = useState<Pick[]>([]);
  const [mobileMap, showMap] = useState(false);
  const [toast, setToast] = useState('');
  const [manual, setManual] = useState('');
  const [hover, setHover] = useState<Key | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const { current, left, spots, total } = describe(plan);
  const previous = place(current);
  const modal = stack.at(-1);
  const meeting = meet && place(meet);
  const step = plan.step;
  const proposed = options(start);
  const other = [...new Set(proposed.flat())].filter((id) => !plan.pair.includes(id));
  const open = (dialog: Popup) => {
    setManual('');
    setToast('');
    setStack((s) => [...s, dialog]);
  };
  const close = () => {
    setStack([]);
    setManual('');
    setToast('');
  };
  const back = () => {
    setManual('');
    setToast('');
    setStack((s) => s.slice(0, -1));
  };
  const info = (id: Key) => open({ info: id });
  const share = (id: Pick) => open({ share: id });
  function notify(message: string) {
    clearTimeout(timer.current);
    setToast(message);
    timer.current = window.setTimeout(() => setToast(''), 2300);
  }
  useEffect(() => {
    function restore() {
      setPlan(readPlan(start, location.search));
      showMap(false);
      setHover(null);
    }
    restore();
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(saved)) setBookmarks([...new Set(saved.filter(isPick))]);
    } catch {
      /* Private browsing may not provide storage. */
    }
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('popstate', restore);
      clearTimeout(timer.current);
    };
  }, [start]);
  function toggle(id: Pick) {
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
  function update(p: Plan) {
    setPlan(p);
    showMap(false);
    setHover(null);
    history.pushState(null, '', planUrl(absolute(), p));
  }
  async function copy(value: string, msg: string) {
    try {
      await navigator.clipboard.writeText(value);
      setManual('');
      notify(msg);
    } catch {
      setManual(value);
      if (!modal) setStack(['guide']);
    }
  }
  function renderMap(full: boolean) {
    return (
      <StreetMap
        key={spots.map((s) => s.id).join()}
        spots={meeting ? [meeting] : spots}
        step={step}
        active={hover || current}
        onSelect={info}
        full={full}
        onFull={full ? close : () => open('map')}
      />
    );
  }
  function popupBody(panel: Popup) {
    if (manual)
      return (
        <div className="manual">
          <p>아래 내용을 선택해 직접 복사해 주세요.</p>
          <textarea
            aria-label="직접 복사"
            onFocus={(e) => e.target.select()}
            value={manual}
            readOnly
            rows={5}
          />
        </div>
      );
    if (panel === 'map') return renderMap(true);
    if (panel === 'saved') return <Saved keys={bookmarks} open={info} toggle={toggle} />;
    if (panel === 'method') return <Method />;
    if (panel === 'guide') return <Guide />;
    if (panel === 'route') {
      const url = planUrl(absolute(), plan);
      const title = spots.map((v) => v.short).join(' → ');
      const message =
        '성수에서 이렇게 가볼까?\n' +
        spots.map((v) => v.name + ' · ' + v.addr).join('\n') +
        '\n\n카페 동선 보기 ' +
        url;
      return <Share title={title} content={message} url={url} copy={copy} />;
    }
    if ('info' in panel) return <VenueInfo id={panel.info} share={share} copy={copy} />;
    const id = panel.share;
    const url = new URL('meet/' + id + '/', absolute()).href;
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
          <nav aria-label="메뉴">
            <button className="guideLink" onClick={() => open('guide')} aria-label="이용 방법">
              <CircleHelp />
              <span>이용 방법</span>
            </button>
            <button className="bookmarks" onClick={() => open('saved')}>
              <Bookmark />
              저장한 카페{bookmarks.length > 0 && <b>{bookmarks.length}</b>}
            </button>
          </nav>
        </div>
      </header>
      <main className="frame">
        {meet && meeting ? (
          <section className="meet">
            <div className="meetIntro">
              <span className="eyebrow">
                <MapPin />
                성수동 약속 장소
              </span>
              <h1>{meeting.name}</h1>
              <button
                className="textLink"
                onClick={() => copy('서울 성동구 ' + meeting.addr, '주소를 복사했어요')}
              >
                <Copy />
                서울 성동구 {meeting.addr}
              </button>
              <p>{meeting.desc}</p>
              <div className="modalActions">
                <a className="btn primary" {...ext} href={meeting.mapUrl}>
                  네이버 지도 열기
                  <ArrowUpRight />
                </a>
                <button className="btn" onClick={() => share(meet)}>
                  <Share2 />
                  다시 공유
                </button>
              </div>
              <button className="detailLink" onClick={() => info(meet)}>
                <Info />
                카페 정보와 AI 언급 기록
              </button>
              <img className="street" src={base + 'street.webp'} alt="" />
            </div>
            <div className="mapShell">{renderMap(false)}</div>
            <a className="return" href={base}>
              성수동의 다른 카페도 둘러보기
              <ArrowRight />
            </a>
          </section>
        ) : (
          <>
            <section className="hero">
              <div className="intro">
                <span className="eyebrow">
                  <MapPin />
                  서울 성수동
                </span>
                <h1>
                  {step === 0 ? (
                    <>
                      <OriginChooser start={start} base={base} />에 <span>자리가 없다면?</span>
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
                  <p>
                    AI 6곳 중 <strong>딱 한 곳만</strong> 여러 번 언급한 근처 카페를 찾아봤어요.
                  </p>
                ) : (
                  <p>
                    {step === 1
                      ? '첫 번째 카페에서 다음 장소까지의 거리를 보여드려요.'
                      : previous.short + '에서 가까운 카페를 더 찾아보세요.'}
                  </p>
                )}
              </div>
              <img
                className="street"
                alt=""
                src={base + 'street.webp'}
                width={1420}
                height={473}
                fetchPriority="high"
              />
            </section>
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
            <div className={'workspace' + (mobileMap ? ' viewMap' : '')}>
              <section className="choices" aria-label="대안 카페">
                <div className="rowHead">
                  <h2>
                    {!step ? '근처 플랜B' : step === 1 ? '다음 플랜B' : '주변 카페'}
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
                        className={'card candidate' + n}
                        key={id + n}
                        onMouseEnter={() => setHover(id)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(id)}
                        onBlur={() => setHover(null)}
                      >
                        <button
                          className={'photo pic' + v.picture}
                          aria-label={v.name + ' 상세 정보'}
                          onClick={() => info(id)}
                        >
                          <span className="number">{n}</span>
                        </button>
                        <div className="cardInfo">
                          <div className="cardTitle">
                            <h3>
                              <button onClick={() => info(id)}>{v.name}</button>
                            </h3>
                            <SaveButton id={id} saved={bookmarks.includes(id)} toggle={toggle} />
                          </div>
                          <div className="meta">
                            <Navigation size={14} />
                            {from.short}에서 <b>{span(from.id, id)}</b>
                            <i />
                            {v.feature}
                          </div>
                          <button className="badge" onClick={() => info(id)}>
                            <span className={v.model.startsWith('네이버') ? 'naver' : 'ai'}>
                              {v.model.startsWith('네이버') ? 'N' : v.model[0]}
                            </span>
                            {v.model} 단독 <b>{v.count}/4주</b>
                            <Info />
                          </button>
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
                  {step === 1 && (
                    <div className="nextAdvice">
                      <Route />
                      <div>
                        <h3>{previous.short}에서 출발해요</h3>
                        <p>
                          점선은 직선거리예요. ‘지도 보기’에서 실제로 걷는 길과 영업시간을 확인한 뒤
                          약속을 옮기세요.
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
                      {other
                        .sort((a, b) => distance(current, a) - distance(current, b))
                        .map((id) => (
                          <button className="extra" key={id} onClick={() => info(id)}>
                            {place(id).name}
                            <small>직선 {span(current, id)}</small>
                            <ChevronRight />
                          </button>
                        ))}
                      <a className="btn primary" href={areaMap(current)} {...ext}>
                        주변 카페 검색
                        <ArrowUpRight />
                      </a>
                      <button className="textLink" onClick={() => update(planFor(start))}>
                        <RotateCcw />
                        처음부터 다시 보기
                      </button>
                    </div>
                  )}
                </div>
              </section>
              <section className="route" aria-label="카페 동선">
                <div className="rowHead">
                  <h2>
                    {left.length ? (
                      <>
                        이동 동선<small>직선거리 기준</small>
                      </>
                    ) : (
                      '마지막 장소'
                    )}
                  </h2>
                  {left.length > 0 && (
                    <button onClick={() => open('route')}>
                      <Share2 />
                      동선 공유
                    </button>
                  )}
                </div>
                <div className="mapShell">
                  {renderMap(false)}
                  <div className="legend">
                    <div className="stops">
                      {spots.map((v, i) => (
                        <button key={v.id} onClick={() => info(v.id)}>
                          {i > 0 && <ChevronRight />}
                          <span className={'dot dot' + (i ? i + step : 0)}>
                            {i ? i + step : <Coffee />}
                          </span>
                          {v.short}
                        </button>
                      ))}
                    </div>
                    {left.length > 0 && <span className="total">직선 {metres(total)}</span>}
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
          </>
        )}
      </main>
      <footer className="frame">
        <span>
          <a href={genrank} {...ext}>
            GenRank
            <ExternalLink />
          </a>{' '}
          {dateLabel} 기준 4주간의 AI 답변
        </span>
        <span>메뉴 이미지는 AI로 만든 예시입니다.</span>
      </footer>
      {modal ? (
        <Dialog
          title={
            manual
              ? '직접 복사'
              : typeof modal === 'string'
                ? headline[modal]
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
