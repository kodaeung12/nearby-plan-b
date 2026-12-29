import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Plus,
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  Sparkles,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Copy,
  MapPin,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shuffle,
  X,
  Footprints,
  Undo2,
} from 'lucide-react';
import {
  all,
  cafes,
  stations,
  initial,
  qualified,
  shared,
  routes,
  closest,
  select,
  compromise,
  scenario,
  resolveOrigin,
  meetingPath,
  routeChange,
  genrank,
  models,
  weeks,
  week,
  distanceText,
  type Stop,
} from './engine';
import { MeetingMap, who, lines } from './MeetingMap';
import { isStale } from '../places';
import { dotPath, miniMap } from '../dotMap';
const find = (id: string) => all.find((p) => p.id === id)!;
const methods = ['먼 친구 배려', '총거리 최소', '내게 가까운 곳'];
const groups = ['한 AI만 언급', '여러 AI 언급'];

const source = 'https://www.data.go.kr/data/15083033/fileData.do';
const planKey = 'planB:seongsu:journal-map-v1';
const dateRange = `${weeks[0].replaceAll('-', '.')}–${week.replaceAll('-', '.')}`;
const m = distanceText;
// The limit moves in 50 m steps, so it stays in metres. In km, 1,050 m and 1,100 m would read the same.
const limit = (n: number) => n.toLocaleString('ko-KR') + 'm';
const eventStats = scenario();
const norm = (v: string) => v.replace(/\s/g, '').toLowerCase();
const nameOnly = (s: Stop) => s.name.replace('클래식 해례커피 성수본점', '해례커피');
const changeText = (n: number) =>
  n === 0 ? '그대로예요' : `${m(Math.abs(n))} ${n > 0 ? '늘어요' : '줄어요'}`;
const sourceLink = (
  <span className="sourceNote">
    <a href={genrank} target="_blank" rel="noreferrer">
      출처: GenRank.com
    </a>
    <span>{dateRange}</span>
  </span>
);
const sceneBox = { w: 160, h: 100, pad: 0, span: 420 };
// The chosen cafe among Seongsu's other registered cafes, with the straight line in from each person's start.
function SpotScene({ stop, from }: { stop: Stop; from: Stop[] }) {
  const map = miniMap([stop], sceneBox);
  const [x, y] = map.project(stop);
  const near = cafes.filter((cafe) => cafe.id !== stop.id);
  const dots = (rows: Stop[]) => dotPath(rows.map(map.project).filter(map.inside));
  const said = (cafe: Stop) => !!cafe.counts?.some((count) => count > 0);
  return (
    <svg className="menu" viewBox={`0 0 ${sceneBox.w} ${sceneBox.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="rest" d={dots(near.filter((cafe) => !said(cafe)))} />
      <path className="said" d={dots(near.filter(said))} />
      {from.map((start, i) => {
        const [fx, fy] = map.project(start);
        return <path className="leg" key={i} stroke={lines[i]} d={`M${fx} ${fy}L${x} ${y}`} />;
      })}
      {from.map((start, i) => {
        const [fx, fy] = map.project(start);
        return <circle key={i} cx={fx} cy={fy} r="3.4" fill={lines[i]} />;
      })}
      <circle className="halo" cx={x} cy={y} r="11" />
      <circle className="spot" cx={x} cy={y} r="5.5" />
    </svg>
  );
}

function Dialog({ children, title, close }: { children: ReactNode; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogBody">
        <div className="row gap">
          <h2>{title}</h2>
          <button aria-label="닫기" onClick={close} className="round">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function LocationChooser({
  idx,
  people,
  onPick,
  close,
  remove,
}: {
  idx: number;
  people: Stop[];
  onPick: (s: Stop) => void;
  close: () => void;
  remove: () => void;
}) {
  const [s, set] = useState('');
  const rows = (idx ? [...stations, ...cafes] : cafes).filter((p) =>
    norm(p.name + p.addr).includes(norm(s)),
  );
  return (
    <Dialog title={idx ? who(idx) + '의 출발지' : '만석인 카페 고르기'} close={close}>
      <p>
        성수동 {idx ? '역이나 카페' : '카페'}를 골라 주세요. {idx ? '친구 위치는 직접 입력해요.' : ''}
      </p>
      <label className="search">
        <Search size={20} />
        <input
          placeholder={idx ? '예) 뚝섬역, 어니언' : '예) 대림창고, 브루크'}
          autoComplete="off"
          aria-label="위치 검색"
          value={s}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="choices">
        {rows.slice(0, 70).map((p) => (
          <button key={p.id} className="choice" onClick={() => onPick(p)}>
            <MapPin size={18} />
            <span>
              <b>{p.name}</b>
              <small>{p.addr}</small>
            </span>
            {people[idx]?.id === p.id ? <Check size={18} /> : <ChevronRight size={17} />}
          </button>
        ))}
        {!rows.length && <p>일치하는 장소가 없어요. 근처 카페 이름으로 찾아보세요.</p>}
        {rows.length > 70 && <p>검색어를 더 입력하면 후보를 좁힐 수 있어요.</p>}
      </div>
      {idx > 0 && people[idx] && people.length > 2 && (
        <button className="wide alt" onClick={remove}>
          이 친구 제외하기
        </button>
      )}
    </Dialog>
  );
}
type Plan = { ids: string[]; cap: number; mode: number; skips: string[]; pick: string; group?: number };
function stored(): Plan | null {
  try {
    const p = JSON.parse(localStorage.getItem(planKey) || 'null');
    if (
      p &&
      p.ids?.length >= 2 &&
      p.ids.length <= 5 &&
      p.ids.every((id: string) => !!find(id)) &&
      !find(p.ids[0]).station &&
      [0, 1, 2].includes(p.mode) &&
      [0, 1].includes(p.group ?? 0) &&
      Number.isFinite(p.cap) &&
      p.cap >= 100 &&
      p.cap <= 1500 &&
      Array.isArray(p.skips)
    )
      return p;
  } catch {}
  return null;
}
declare const __TOGETHER_SITE_URL__: string;

export function Together({ siteUrl = __TOGETHER_SITE_URL__ }: { siteUrl?: string }) {
  // The clock is read after the first paint so the prerendered page hydrates unchanged.
  const [stale, setStale] = useState(false);
  useEffect(() => setStale(isStale(Date.now())), []);
  const [ids, setIds] = useState(initial),
    [cap, setCap] = useState(600),
    [mode, setMode] = useState(0);
  const [skips, setSkips] = useState<string[]>([]),
    [pick, setPick] = useState(''),
    [pop, show] = useState(''),
    [idx, setIdx] = useState(0);
  const [saved, save] = useState<Plan | null>(null),
    [note, notify] = useState(''),
    [copied, copyStatus] = useState(false);
  const [group, setGroup] = useState(0);
  const pts = ids.map(find);
  const pools = [qualified, shared].map((list) => routes(pts, skips, list));
  const lists = pools.map((pool) => pool.filter((x) => x.dist[0] <= cap));
  const choices = lists.map((rows) => select(rows, mode));
  const aiMetric = ['최장 거리', '총거리', '내 거리'][mode];
  const aiDistances = choices.map((v) => (v ? [v.worst, v.total, v.dist[0]][mode] : 0));
  const difference = aiDistances[1] - aiDistances[0];
  const valid = lists[group],
    pool = pools[group];
  const near = closest(valid),
    best = choices[group];
  const r = valid.find((x) => x.stop.id === pick) || best;
  const plan = { ids, cap, mode, skips, pick, group };
  const same = JSON.stringify(saved) === JSON.stringify(plan);
  const close = () => {
    show('');
    copyStatus(false);
  };
  function load(p: Plan) {
    setIds(p.ids);
    setCap(p.cap);
    setMode(p.mode);
    setSkips(p.skips.filter((id) => id !== p.ids[0]));
    setPick(p.pick);
    setGroup(p.group ?? 0);
    close();
  }
  function switchGroup(i: number) {
    setGroup(i);
    setPick('');
  }
  function edit(i: number) {
    setIdx(i);
    show('where');
  }
  function change(q: Stop | null) {
    const next = ids.slice();
    if (q) next[idx] = q.id;
    else next.splice(idx, 1);
    setIds(next);
    if (!idx) setSkips([]);
    setPick('');
    close();
  }
  function keep() {
    try {
      localStorage.setItem(planKey, JSON.stringify(plan));
      save(plan);
      notify('이 기기에 약속을 저장했어요.');
    } catch {
      notify('저장할 수 없어요. 공유 문구를 복사해 주세요.');
    }
  }
  useEffect(() => {
    save(stored());
    const origin = resolveOrigin(new URLSearchParams(window.location.search).get('from'));
    if (origin) setIds([origin.id, ...initial.slice(1)]);
  }, []);
  useEffect(() => {
    if (note) {
      const t = setTimeout(() => notify(''), 2600);
      return () => clearTimeout(t);
    }
  }, [note]);
  const alternative = closest(pool);
  const message = r && pop === 'share'
    ? [
        `원래 가려던 곳이 만석이래. 우리 ${r.stop.name}에서 만나자!`,
        r.stop.addr,
        `네이버 지도 ${r.stop.map}`,
        `약속 장소 ${new URL(meetingPath(r.stop), siteUrl).href}`,
      ].join('\n')
    : '';
  async function send(native = false) {
    try {
      if (native && navigator.share) {
        await navigator.share({ title: '여기서 만나자', text: message });
        return;
      }
      await navigator.clipboard.writeText(message);
      copyStatus(true);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      const box = document.querySelector<HTMLTextAreaElement>('textarea');
      box?.focus();
      box?.select();
      if (document.execCommand('copy')) copyStatus(true);
      else notify('문구를 직접 복사해 주세요.');
    }
  }

  const other = r && compromise(valid, r);

  const seen = skips.map(find).filter(Boolean);
  const [tab, setTab] = useState(0);
  const [revision, bump] = useState(0);

  const reset = () => {
    load({ ids: initial, mode: 0, cap: 600, skips: [], pick: '' });
    setTab(0);
    bump((x) => x + 1);
  };
  const tabs = ['약속 지도', '카페 비교', 'AI 추천 기록'];
  const selectTab = (n: number) => {
    setTab(n);
    window.scrollTo(0, 0);
  };
  const choose = (id: string) => {
    setPick(id === best?.stop.id ? '' : id);
    if (tab !== 0) selectTab(0);
  };

  const marked = r?.stop.counts?.map((v, i) => (v ? models[i] : '')).filter(Boolean) || [];
  const mentionWeeks = r?.stop.weeks?.filter((row) => row.some(Boolean)).length || 0;
  const modes = (
    <div className="modes" role="group" aria-label="추천 기준">
      {methods.map((s, i) => (
        <button
          key={s}
          aria-pressed={i === mode}
          onClick={() => {
            setMode(i);
            setPick('');
          }}
        >
          {s}
        </button>
      ))}
    </div>
  );
  const bookmark = (
    <button className="mark" aria-label="현재 약속 저장" title="현재 약속 저장" onClick={keep}>
      <Bookmark size={21} fill={same ? 'currentColor' : 'none'} />
    </button>
  );
  const mapTitle = r?.stop.name || '약속 장소';
  const active = !!pick && r?.stop.id === pick && r !== best;
  const additional = other && r && (
    <button className="offer" onClick={() => choose(other.stop.id)}>
      <span>
        <b>{nameOnly(other.stop)}</b> · 나 {m(r.dist[0] - other.dist[0])} 덜 가고 최장 {m(other.worst - r.worst)} 늘어요
      </span>
      <ChevronRight size={15} />
    </button>
  );
  const returnBtn = active && (
    <button className="offer" onClick={() => setPick('')}>
      <Undo2 size={15} />
      {methods[mode]} 추천으로 돌아가기
    </button>
  );
  const actions = (
    <div className="actions">
      <button className="send" onClick={() => show('share')}>
        <Send size={18} />
        여기서 만나자
      </button>
      <button className="skip" onClick={() => show('skip')}>
        <Shuffle size={16} />
        여기도 만석
      </button>
    </div>
  );
  const evidence = r && (
    <button className="evidence" onClick={() => selectTab(2)}>
      <Sparkles size={15} />
      <span>
        {marked.length === 1 ? marked[0] + '만 언급' : marked.length + '개 AI가 함께 언급'} · 4주 중{' '}
        {mentionWeeks}주
      </span>
      <span className="sparks" aria-hidden="true">
        {r.stop.weeks!.map((row, i) => (
          <i key={i} className={row.some(Boolean) ? 'yes' : ''} />
        ))}
      </span>
      <ChevronRight size={15} />
    </button>
  );
  const ordered = [...valid].sort((a, b) =>
    mode === 1 ? a.total - b.total : mode === 2 ? a.dist[0] - b.dist[0] : 0,
  );
  const pageNo = r ? ordered.indexOf(r) : -1;
  const seq = (n: number) => String(n).padStart(2, '0');
  const move = (n: number) => {
    if (ordered.length < 2) return;
    const next = ordered[(pageNo + n + ordered.length) % ordered.length];
    setPick(next === best ? '' : next.stop.id);
  };
  const finger = useRef<{ x: number; y: number } | null>(null);
  const footnote = (before: number, value: number) => {
    const gap = before - value;
    return gap === 0 ? (
      <>같아요.</>
    ) : (
      <>
        <strong>{m(Math.abs(gap))}</strong> {gap > 0 ? '짧아요.' : '길어요.'}
      </>
    );
  };
  const metric = (item: NonNullable<typeof r>) =>
    mode === 1 ? item.total : mode === 2 ? item.dist[0] : item.worst;
  const title = ['최장 이동 거리', '일행 총거리', '내 이동 거리'][mode];
  const changeFromNear = r && near && routeChange(near, r);
  const story = r && near && changeFromNear && (
    <button className="insight" onClick={() => show('distances')}>
      <span>
        {near === r ? (
          <>
            내게 가장 가까운 후보 · 나 <strong>{m(r.dist[0])}</strong> · 최장 <strong>{m(r.worst)}</strong>
          </>
        ) : (
          <>
            내게 가장 가까운 {nameOnly(near.stop)}보다{' '}
            {changeFromNear.own > 0 ? <>내가 <strong>{m(changeFromNear.own)}</strong> 더 가면</> : '내 거리는 같고'}{' '}
            {changeFromNear.friend === null ? '일행 최장 거리가' : `${who(changeFromNear.friend)}의 이동 거리가`}{' '}
            <strong>{changeText(changeFromNear.longest)}</strong>.
          </>
        )}
        <small>직선거리 · 자세히</small>
      </span>
      <ChevronRight size={15} />
    </button>
  );
  const pages = r && (
    <div className="cycler">
      <button
        aria-label="이전 카페"
        title="이전 카페"
        disabled={valid.length < 2}
        onClick={() => move(-1)}
      >
        <ArrowLeft size={17} />
      </button>
      <span aria-live="polite">
        {seq(pageNo + 1)}
        <i>/</i>
        {seq(valid.length)}
      </span>
      <button
        aria-label="다음 카페"
        title="다음 카페"
        disabled={valid.length < 2}
        onClick={() => move(1)}
      >
        <ArrowRight size={17} />
      </button>
    </div>
  );
  const people = (
    <section className={'friends count' + pts.length} aria-label="일행 출발지">
      <div className="friendList">
        {pts.map((p, i) => (
          <button
            className="person"
            key={i}
            title={p.name + ' 출발지 바꾸기'}
            onClick={() => edit(i)}
          >
            <i aria-hidden="true" style={{ background: lines[i] }}>{i || '나'}</i>
            <span>
              <small>{i ? who(i) : '나 · 만석'}</small>
              <b>{nameOnly(p)}</b>
            </span>
            <ChevronDown size={15} />
          </button>
        ))}
      </div>
      {pts.length < 5 && (
        <button
          className="add"
          aria-label="친구 추가"
          title="친구 추가"
          onClick={() => edit(pts.length)}
        >
          <Plus size={17} />
          <span>친구 추가</span>
        </button>
      )}
    </section>
  );
  const photo = r && (
    <div
      className="photo"
      role="img" aria-label={r.stop.name + ' 둘레의 카페 위치'}
      onTouchStart={(e) => {
        const f = e.touches[0];
        finger.current = e.touches.length === 1 ? { x: f.clientX, y: f.clientY } : null;
      }}
      onTouchCancel={() => (finger.current = null)}
      onTouchEnd={(e) => {
        const start = finger.current;
        finger.current = null;
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x,
          dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 35 && Math.abs(dx) > 1.5 * Math.abs(dy)) move(dx < 0 ? 1 : -1);
      }}
    >
      <div className="arch">
        <SpotScene stop={r.stop} from={pts} key={r.stop.id} />
        <small>
          <span>
            <i />
            AI가 말한 카페
          </span>
          <span>
            <i />그 밖의 카페
          </span>
        </small>
      </div>
      <svg className="stamp" viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <path id="topText" d="M17,51a33,33 0 0 1 66,0" />
          <path id="bottomText" d="M8,49a42,42 0 0 0 84,0" />
        </defs>
        <circle cx="50" cy="50" r="49" fill="currentColor" />
        <circle cx="50" cy="50" r="45.7" fill="none" stroke="var(--paper)" strokeWidth=".9" />
        <g fill="var(--paper)" textAnchor="middle">
          <text>
            <textPath href="#topText" startOffset="50%">
              PLAN B
            </textPath>
          </text>
          <text>
            <textPath href="#bottomText" startOffset="50%">
              SEONGSU
            </textPath>
          </text>
          <path d="M13 44l1.5 4.4 4.5 1.6-4.5 1.6L13 56l-1.5-4.4L7 50l4.5-1.6ZM87 44l1.5 4.4 4.5 1.6-4.5 1.6L87 56l-1.5-4.4L81 50l4.5-1.6Z" />
        </g>
        <g
          fill="none"
          stroke="var(--paper)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M29 45h36q-1 20-18 20T29 45ZM65 48c15-4 9 12-5 12M26 67q22 6 44 0M45 38c-6-6 4-6-1-12M54 38c-6-6 4-6-1-12" />
        </g>
      </svg>
    </div>
  );
  const cafe = r && (
    <>
      {photo}
      <div className="copy">
        <div className="row chapter">
          <span>{active ? '고른 카페' : '오늘의 두 번째 약속'}</span>
          {pages}
        </div>
        <div className="row titleLine">
          <h2 className={r.stop.name.length > 8 ? 'long' : ''}>
            <a className="destination" href={r.stop.map} target="_blank" rel="noreferrer">
              {r.stop.name}
              <ArrowUpRight size={22} />
            </a>
          </h2>
          {bookmark}
        </div>
        <p className="address">{r.stop.addr}</p>
      </div>
      <div className="rationale">
        {story}
        {evidence}
        {sourceLink}
        <div className="quickGroups" role="group" aria-label={`AI 언급 그룹별 ${aiMetric}`}>
          {choices.map((v, i) => (
            <button key={i} aria-pressed={i === group && !active} disabled={!v} onClick={() => switchGroup(i)}>
              {groups[i]} <b>{v ? `${aiMetric} ${m(aiDistances[i])}` : '후보 없음'}</b>
            </button>
          ))}
        </div>
      </div>
      {actions}
    </>
  );
  const cover = (
    <div className="folio">
      {tab === 0 && <h1>성수동 모임 데모<span className="sr"> · 친구와 만날 카페 찾기</span></h1>}
      {tab !== 0 && <span>성수동 모임 데모</span>}
      <span className="rule" />
      <span>2–5명 출발지 비교</span>
    </div>
  );
  const comparison = r && pop === 'distances' && (
    <Dialog title="이동 거리 비교" close={close}>
      <p>출발지에서 각 카페까지의 직선거리예요.</p>
      {[near, choices[1 - group]].map(
        (before, i) =>
          before && (
            <section className="dist" key={i}>
              <h3>
                {i ? (group ? '한 AI만 언급' : '여러 AI가 언급') : '내 옆 카페'} · {nameOnly(before.stop)}
              </h3>
              {r === before ? (
                <p>지금 고른 카페가 내게 가장 가까워요.</p>
              ) : (
                <>
                  <div className="distRow">
                    <span>출발</span>
                    <b>{nameOnly(before.stop)}</b>
                    <b>{nameOnly(r.stop)}</b>
                  </div>
                  {pts.map((p, j) => (
                    <div className="distRow" key={j}>
                      <span>{who(j)}</span>
                      <span>{m(before.dist[j])}</span>
                      <span>{m(r.dist[j])}</span>
                    </div>
                  ))}
                  <div className="distRow total">
                    <b>{title}</b>
                    <b>{m(metric(before))}</b>
                    <b>{m(metric(r))}</b>
                  </div>
                  <p>
                    {nameOnly(r.stop)}의 {title}가 {footnote(metric(before), metric(r))}
                  </p>
                  <button className="wide alt" onClick={() => {
                    if (i) switchGroup(1 - group);
                    else choose(before.stop.id);
                    close();
                  }}>
                    {nameOnly(before.stop)} 고르기
                  </button>
                </>
              )}
            </section>
          ),
      )}
    </Dialog>
  );

  const remaining = seen.filter((p) => p.id !== ids[0]);
  const rangeInput = (
    <div className="rangeControl">
      <label htmlFor="limit">
        <Footprints size={17} />내 이동 한도 <b>{limit(cap)}</b>
      </label>
      <input
        id="limit"
        type="range"
        min={100}
        max={1500}
        step={50}
        value={cap}
        style={{
          backgroundImage:
            'linear-gradient(to right,var(--rust) ' +
            (cap - 100) / 14 +
            '%,var(--bd) ' +
            (cap - 100) / 14 +
            '%)',
        }}
        aria-valuetext={limit(cap)}
        onChange={(e) => {
          setCap(+e.target.value);
          setPick('');
        }}
      />
    </div>
  );
  return (
    <>
      <header>
        <div className="wrap top">
          <a className="brand" aria-label="여기 옆, 플랜B 전국 카페 찾기 화면으로 돌아가기" href={siteUrl}>
            <i>여기 옆, 플랜<b>B</b></i>{' '}
            <span>전국 카페 찾기</span>
          </a>
          <nav>
            {tabs.map((s, i) => (
              <button key={i} aria-current={tab === i ? 'page' : undefined} onClick={() => selectTab(i)}>
                {s}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button onClick={() => show('saved')} aria-label="저장한 약속">
              <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
              <span>저장한 약속</span>
            </button>
            <button title="선정 기준" aria-label="선정 기준" onClick={() => show('info')}>
              <CircleHelp size={20} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {stale && (
          <p className="staleNote" role="status">
            AI 언급 기록이 {week.replaceAll('-', '.')} 주에서 멈춰 있어요. 그 뒤의 답은{' '}
            <a href={genrank} target="_blank" rel="noreferrer">
              GenRank.com
            </a>
            에서 확인해 주세요.
          </p>
        )}
        {cover}
        {tab !== 0 && (
          <div className="innerTop">
            <h1>{tabs[tab]}</h1>
            {people}
          </div>
        )}
        {remaining.length > 0 && (
          <button
            className="restore"
            onClick={() => {
              setSkips([]);
              setPick('');
            }}
          >
            <Undo2 size={15} />
            만석으로 뺀 {remaining.length}곳 다시 넣기
          </button>
        )}
        {tab === 0 ? (
          <div className={'board' + (r ? '' : ' out')}>
            <article className="journal">
              {r ? (
                cafe
              ) : (
                <div className="empty">
                  <Coffee size={38} />
                  <h2>조건에 맞는 카페가 없어요</h2>
                  {choices[1 - group] ? (
                    <>
                      <p>
                        {groups[group]} 후보가 없어요. 다른 AI 기록에서 {lists[1 - group].length}곳을
                        찾았어요.
                      </p>
                      <button className="wide" onClick={() => switchGroup(1 - group)}>
                        {groups[1 - group]} 후보 보기
                      </button>
                    </>
                  ) : alternative && alternative.dist[0] <= 1500 ? (
                    <>
                      <p>가장 가까운 후보까지 {m(alternative.dist[0])}예요.</p>
                      <button
                        className="wide"
                        onClick={() => {
                          setCap(Math.ceil(alternative.dist[0] / 50) * 50);
                          setPick('');
                        }}
                      >
                        거리 범위 넓히기
                      </button>
                    </>
                  ) : (
                    <>
                      <p>다른 출발지를 고르거나 뺀 후보를 다시 넣어 주세요.</p>
                      <button className="wide" onClick={() => edit(0)}>
                        출발지 바꾸기
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
            <section className="atlas">
              <div className="mapFrame">
                {modes}
                <MeetingMap
                  key={revision}
                  pts={pts}
                  route={r}
                  edit={edit}
                  showPlace={() => show('place')}
                />
              </div>
              <div className="row origins">
                <h2>
                  <MapPin size={17} />
                  각자의 출발지 <small>{pts.length}명</small>
                </h2>
                <button className="seeAll" onClick={() => selectTab(1)}>
                  카페 후보 {valid.length}곳 비교
                  <ChevronRight size={15} />
                </button>
              </div>
              {people}
            </section>
            <div className="mapFoot">
              {rangeInput}
              <div className="trade">{returnBtn || additional}</div>
            </div>
          </div>
        ) : (
          <div className="more">
            {rangeInput}
            {tab === 1 && (
              <section className="panel details">
                <div className="row heading">
                  <h2>후보 {valid.length}곳</h2>
                  {modes}
                </div>
                <div className="groups">
                  {groups.map((s, i) => (
                    <button
                      key={s}
                      aria-pressed={group === i}
                      onClick={() => {
                        setGroup(i);
                        setPick('');
                      }}
                    >
                      {s} {lists[i].length}곳
                    </button>
                  ))}
                </div>
                <div className="optTable">
                  <div className="optHead">
                    <span>카페</span>
                    <span>나</span>
                    <span>최장</span>
                    <span>총거리</span>
                    <span />
                  </div>
                  {ordered.map((v) => (
                    <button
                      key={v.stop.id}
                      aria-pressed={v.stop.id === r?.stop.id}
                      onClick={() => choose(v.stop.id)}
                    >
                      <b>{v.stop.name}</b>
                      <span>{m(v.dist[0])}</span>
                      <span>{m(v.worst)}</span>
                      <span>{m(v.total)}</span>
                      {v.stop.id === r?.stop.id ? <Check /> : <ChevronRight />}
                    </button>
                  ))}
                </div>
                {!valid.length && <p>이 조건에 맞는 후보가 없어요. 내 이동 한도를 늘려 보세요.</p>}
                <p>‘최장’은 가장 멀리 이동하는 사람의 거리예요. 모든 수치는 직선거리예요.</p>
                {sourceLink}
              </section>
            )}
            {tab === 2 && (
              <section className="panel details">
                <div className="row heading">
                  <h2>“성수 카페 추천해 줘”</h2>
                  {modes}
                </div>
                <p>
                  GenRank.com에서 4주 중 2주 이상 등장한 카페를 비교했어요. 각 그룹에서 ‘{methods[mode]}’
                  기준으로 고른 결과예요.
                </p>
                <div className="aiButtons">
                  {choices.map((v, i) => (
                    <button
                      key={i}
                      aria-pressed={group === i && !pick}
                      disabled={!v}
                      onClick={() => {
                        switchGroup(i);
                        selectTab(0);
                      }}
                    >
                      <span>
                        {i ? '여러 AI가 함께 언급' : '한 AI만 언급'} · {lists[i].length}곳
                      </span>
                      <b>
                        {v?.stop.name ?? '후보 없음'}
                        {v && <ChevronRight />}
                      </b>
                      {v && (
                        <span>
                          나 {m(v.dist[0])} · 최장 {m(v.worst)} · 총 {m(v.total)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                {choices.every(Boolean) && (
                  <p className="blue">
                    {difference === 0
                      ? '두 후보의 ' + aiMetric + '가 같아요.'
                      : groups[difference > 0 ? 0 : 1] +
                        ' 후보의 ' +
                        aiMetric +
                        '가 ' +
                        m(Math.abs(difference)) +
                        ' 짧아요.'}
                  </p>
                )}
                {r && (
                  <>
                    <h3>{r.stop.name} · 4주간 AI 언급</h3>
                    <div className="matrix">
                      <div>
                        <b>AI 서비스</b>
                        {weeks.map((w) => (
                          <span key={w}>{w.slice(5).replace('-', '.')}</span>
                        ))}
                      </div>
                      {models.map((model, i) => (
                        <div key={model}>
                          <b>{model}</b>
                          {r.stop.weeks!.map((ww, j) => (
                            <span key={j} title={ww[i] ? '언급' : '언급 없음'}>
                              {ww[i] ? <Check size={18} aria-label="언급" /> : '–'}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {sourceLink}
              </section>
            )}
          </div>
        )}
        <footer>
          {sourceLink}
          <span>직선거리 기준 · 좌석과 영업 여부는 방문 전에 확인해 주세요.</span>
          <button onClick={reset}>
            <RotateCcw size={14} />
            예시로 되돌리기
          </button>
        </footer>
      </main>
      {comparison}
      {pop === 'place' && r && (
        <Dialog title={mapTitle} close={close}>
          <p>{r.stop.addr}</p>
          <a href={r.stop.map} target="_blank" rel="noreferrer" className="go">
            네이버 지도 열기 <ArrowUpRight size={16} />
          </a>
          <div className="modalActions">{actions}</div>
        </Dialog>
      )}

      {pop === 'where' && (
        <LocationChooser
          people={pts}
          idx={idx}
          onPick={change}
          close={close}
          remove={() => change(null)}
        />
      )}
      {pop === 'share' && r && (
        <Dialog title="약속 장소 보내기" close={close}>
          <p>목적지의 주소, 네이버 지도, 약속 페이지 링크를 보내요. 공유 문구에는 출발지가 없어요.</p>
          <textarea readOnly value={message} onFocus={(e) => e.target.select()} />
          <a className="go" href={r.stop.map} target="_blank" rel="noreferrer">
            네이버 지도 열기 <ArrowUpRight size={16} />
          </a>
          <div className="cmd">
            <button className="wide" onClick={() => send()}>
              {copied ? <Check /> : <Copy />}
              {copied ? '복사했어요' : '문구 복사하기'}
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button className="wide alt" onClick={() => send(true)}>
                <Share2 />
                공유
              </button>
            )}
          </div>
        </Dialog>
      )}
      {pop === 'skip' && r && (
        <Dialog title="지금 어디에 있나요?" close={close}>
          <p>{r.stop.name} 후보를 이번 약속에서 빼요. 먼저 이동한 사람에 맞게 다시 계산해요.</p>
          {['아직 이동 전', '나만 도착', '모두 도착'].map((s, i) => (
            <button
              className="choice"
              key={i}
              onClick={() => {
                const next = ids.map((q, j) => (i === 2 || (i === 1 && j === 0) ? r.stop.id : q));
                setSkips(
                  [...new Set([...skips, ids[0], r.stop.id])].filter(
                    (x) => x !== next[0] && [...qualified, ...shared].some((a) => a.id === x),
                  ),
                );
                setIds(next);
                setPick('');
                close();
              }}
            >
              {s}
              <ChevronRight />
            </button>
          ))}
        </Dialog>
      )}
      {pop === 'saved' && (
        <Dialog title="저장한 약속" close={close}>
          {saved ? (
            <>
              <p>{saved.ids.map((i) => find(i).name).join(' · ')}</p>
              <p>
                {limit(saved.cap)} 이내 · {saved.pick ? find(saved.pick)?.name : methods[saved.mode]}
              </p>
              <button
                className="wide"
                onClick={() => {
                  load(saved);
                  selectTab(0);
                }}
              >
                저장한 조건으로 다시 찾기
              </button>
            </>
          ) : (
            <p>추천 카페 옆 북마크를 누르면 이 기기에 마지막 약속 조건 한 건이 저장돼요.</p>
          )}
        </Dialog>
      )}
      {pop === 'info' && (
        <Dialog title="카페를 고르는 방법" close={close}>
          <h3>다른 AI가 놓친 카페 찾기</h3>
          <p>
            성수동 카페 {cafes.length}곳과 {models.length}개 AI의 기록을 대조했어요. 4주 중 2주 이상 등장한 곳을 한
            AI만 언급한 {qualified.length}곳과 여러 AI가 언급한 {shared.length}곳으로 나눠요. 만석으로
            표시한 곳을 빼고 내 거리 안에서 골라요. 언급 횟수로 혼잡도를 추정하지 않아요.
          </p>
          {r && (
            <>
              <h3>{r.stop.sourceName} · 언급 기록</h3>
              <p>
                {models
                  .map((name, i) => (r.stop.counts![i] ? name + ' ' + r.stop.counts![i] + '주' : ''))
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div className="weeks">
                {weeks.map((q, i) => (
                  <div key={q}>
                    {q.slice(5).replace('-', '.')}
                    <b>{r.stop.weeks![i].some((x) => x > 0) ? '언급' : '없음'}</b>
                  </div>
                ))}
              </div>
            </>
          )}
          <a className="go" href={genrank} target="_blank" rel="noreferrer">
            GenRank.com · 성수 카페 추천해 줘 ↗
          </a>
          <h3>가장 긴 거리와 합계</h3>
          <p>
            각자 출발지에서 후보까지의 직선거리를 미터 단위로 반올림해요. ‘먼 친구 배려’는 나를 포함해
            가장 긴 거리를 줄이고, 동점이면 합계를 줄여요. ‘총거리 최소’는 합계부터 비교해요. 기준점은
            내게 가장 가까운 후보예요.
          </p>
          <h3>성수동 출발지 비교</h3>
          <p>
            성수역·뚝섬역 출발 두 명을 고정한 모의 비교예요. {cafes.length}곳 중 600m 안에 후보 두 곳
            이상이 있는 {eventStats.compared}곳을 비교했어요. 최장 거리가 줄어든 곳은{' '}
            {eventStats.shorter}곳, 같은 선택으로 총거리가 줄어든 곳은 {eventStats.lessSum}곳이에요. 실제
            보행 기록과 다를 수 있어요.
          </p>
          <p>
            앞 계산은 한 AI만 언급한 후보 기준이에요. 한 AI만 언급한 후보와 여러 AI가 언급한 후보가 모두 있는 {eventStats.both}곳에서 두
            그룹의 최적지를 비교하면, 한 AI만 언급한 쪽의 최장 거리가 짧은 곳은 {eventStats.soloWins}곳, 여러 AI가 언급한 쪽은{' '}
            {eventStats.sharedWins}곳이에요. 후보 수와 위치의 영향을 받는 지역 한정 결과예요.
          </p>
          <p>
            성수동 1·2가 상가 좌표와 기존 플랜B 검토 지점을 기준으로 했어요. 역 위치는 대략적인 중심점이에요. 지점
            매칭과 영업 상태는 실제와 다를 수 있어요.
          </p>
          <a className="go" href={source} target="_blank" rel="noreferrer">
            상가정보 · 2026.09.30 ↗
          </a>
        </Dialog>
      )}
      {note && (
        <div role="status" className="toast">
          {note}
        </div>
      )}
    </>
  );
}
