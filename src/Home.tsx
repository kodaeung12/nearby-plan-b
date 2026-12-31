import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarCheck, CalendarPlus, ChevronDown, ChevronRight, History, LocateFixed, MapPin, Route, Split, Users } from 'lucide-react';
import { scoutPath, splitPlan } from './scout';
import { SourceStamp, unseenByStart } from './PlanProof';
import { Finder, type FinderSnapshot } from './Finder';
import { ForkScene } from './HomeScene';
import { SpotTile } from './DotMaps';
import study from './splitStudy.json';
import { ext } from './Details';
import {
  answerSpread, areas, dataset, planFor, place, span, originPath, lastStartKey, readLastStart, areaCode, changeText, isLocal,
  isOrigin, loadArea, questionLink, sinceChange, weekChange, weekLabel, weekNews, type LastStart, type Venue,
} from './places';

// The four measured weeks the mentions on this page come from, first to last.
const measured = dataset.weeks[0].slice(5).replace('-', '.') + '–' + dataset.week.slice(5).replace('-', '.');

const neighborhoods = [
  ['성수', '성수'],
  ['홍대', '홍대'],
  ['강남', '11680'],
  ['부산', '부산'],
  ['제주', '제주'],
];

type HomeProps = {
  snapshot?: FinderSnapshot;
  clearInline: () => void;
  base: string;
  choose: (id: string, split?: boolean) => void;
  browse: (area: string) => void;
  locate: () => void;
  loading: boolean;
  error: string;
  saved: string[];
  info: (id: string) => void;
};

// What changed for the cafes this visitor opened or saved, read from the published weekly table.
function WeekNote({ last, seen, saved, base, loading, choose, info }: {
  last?: LastStart;
  seen?: Venue;
  saved: string[];
  base: string;
  loading: boolean;
  choose: (id: string) => void;
  info: (id: string) => void;
}) {
  const newer = !!last?.week && !!last.now && last.week < dataset.week;
  const live = seen && weekChange(seen);
  const kept = saved.filter((id) => id !== seen?.id).map(place).filter(weekChange);
  if (!live && !kept.length) return null;
  const source = (v: Venue) => (
    <a className="weekSource" href={questionLink(v)} {...ext} aria-label={v.name + ' 원본 질문, GenRank · ' + measured}>
      GenRank · {measured}
    </a>
  );
  return (
    <section className="weekNote" aria-labelledby="weekNoteTitle">
      <h2 id="weekNoteTitle">
        <CalendarCheck size={17} />
        {newer ? weekLabel() + ' 자료가 올라왔어요' : weekLabel() + ' AI 언급'}
      </h2>
      <ul>
        {seen && live && last && (
          <li>
            <a
              href={base + originPath(seen.id)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                if (!loading) choose(seen.id);
              }}
            >
              <small>지난번 출발지</small>
              <b>{seen.name}</b>
              <ChevronRight size={15} />
            </a>
            <span>
              {newer
                ? changeText(sinceChange(last.now!, live.now), '지난번(' + weekLabel(last.week) + ')')
                : changeText(live)}{' '}
              {source(seen)}
            </span>
          </li>
        )}
        {kept.slice(0, 3).map((v) => (
          <li key={v.id}>
            <button onClick={() => info(v.id)}>
              <small>저장한 카페</small>
              <b>{v.name}</b>
              <ChevronRight size={15} />
            </button>
            <span>
              {changeText(weekChange(v)!)} {source(v)}
            </span>
          </li>
        ))}
      </ul>
      {kept.length > 3 && <p>저장한 카페 {kept.length - 3}곳이 더 있어요.</p>}
    </section>
  );
}

export function Home({
  base,
  choose,
  browse,
  locate,
  loading,
  error,
  snapshot,
  clearInline,
  saved,
  info,
}: HomeProps) {
  const demo = planFor('daelim');
  const cafes = [demo.start, ...demo.pair].map(place);
  const fork = splitPlan(demo.start);
  const team = (fork?.pair || demo.pair).map(place);
  const news = weekNews();
  const spread = answerSpread();
  // Storage is read after the first paint so the prerendered home page hydrates unchanged.
  const [last, setLast] = useState<LastStart>();
  const [seen, setSeen] = useState<Venue>();
  useEffect(() => {
    let alive = true;
    let stored: LastStart | undefined;
    try {
      stored = readLastStart(localStorage.getItem(lastStartKey));
    } catch {
      /* Private browsing may not provide storage. */
    }
    if (!stored) return;
    const { id } = stored;
    setLast(stored);
    // The weekly record of a nationwide start is in its district file.
    (isLocal(id) ? Promise.resolve() : loadArea(base, areaCode(id))).then(
      () => {
        if (alive && isOrigin(id)) setSeen(place(id));
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [base]);
  return (
    <div className="landing">
      <WeekNote last={last} seen={seen} saved={saved} base={base} loading={loading} choose={choose} info={info} />
      <section className="welcome" aria-labelledby="welcomeTitle">
        <div className="welcomeCopy">
          <p className="nation">
            <MapPin />
            전국 {areas.length}개 시군구
          </p>
          <h1 id="welcomeTitle">
            가려던 카페가
            <br />
            <em>
              만석이라면
              <svg aria-hidden="true" viewBox="0 0 295 18" preserveAspectRatio="none">
                <path d="M4 14C84 1 210 1 289 8Q297 11 289 14C175 9 97 10 6 18Q-3 18 4 14Z" />
              </svg>
            </em>
            ?
          </h1>
          <p className="pitch">
            친구와 약속한 카페 앞, 자리가 없을 때 열어요.
            <br />
            AI 추천 기록과 거리로 근처 두 곳을 골라 줘요.
          </p>
          <p className="spread">
            AI {dataset.models.length}곳이 말한 성수 카페 {spread.named}곳 중 <b>{spread.solo}곳</b>은 AI 한 곳만 말했어요{' '}
            <a className="weekSource" href={questionLink(cafes[0])} {...ext} aria-label={'성수 카페 원본 질문, GenRank · ' + measured}>
              GenRank · {measured}
            </a>
          </p>
        </div>
        <div className="searchDock">
          <Finder
            home
            base={base}
            loading={loading}
            choose={choose}
            browse={browse}
            error={error}
            snapshot={snapshot}
            clearInline={clearInline}
          />
          {error && (
            <p className="findError" role="alert">
              {error}
            </p>
          )}
          {loading && (
            <p className="findProgress" role="status">
              근처 카페를 찾고 있어요…
            </p>
          )}
          <div className="areaJumps" aria-label="지역별 카페">
            {neighborhoods.map(([name, code]) => (
              <button key={code} onClick={() => browse(code)}>
                {name}
              </button>
            ))}
            <button className="browseAll" onClick={() => browse('')}>
              전국 <ChevronDown />
            </button>
          </div>
          <div className="quickStarts">
            {last && (
              <a
                className="groupEntry resume"
                href={base + originPath(last.id)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  if (!loading) choose(last.id);
                }}
              >
                <History size={18} /> 지난번 출발지 <b>{last.name}</b> 이어 보기 <ArrowRight size={16} />
              </a>
            )}
            <button className="fromHere" onClick={locate} aria-haspopup="dialog">
              <LocateFixed />내 주변 카페 찾기
            </button>
          </div>
        </div>
        <ForkScene start={cafes[0]} team={team} href={base + (fork ? scoutPath(fork) : originPath(demo.start))} />
      </section>
      <nav className="ways" aria-labelledby="waysTitle">
        <h2 id="waysTitle">
          누구와 있는지에 따라 골라요 <span>성수 예시</span>
        </h2>
        <a
          href={base + originPath(demo.start)}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            if (!loading) choose(demo.start);
          }}
        >
          <Route size={20} />
          <span>
            <small>같이 움직일 때</small>
            <b>차례로 가기</b>
            <i>플랜 B가 만석이면 C로 이어 가요</i>
          </span>
          <ChevronRight size={17} />
        </a>
        {fork && (
          <a href={base + scoutPath(fork)}>
            <Split size={20} />
            <span>
              <small>둘이 왔을 때</small>
              <b>둘이 나눠 찾기</b>
              <i>한 곳씩 맡아 확인하고 자리 난 곳에서 만나요</i>
            </span>
            <ChevronRight size={17} />
          </a>
        )}
        <a href={base + 'together/'}>
          <Users size={20} />
          <span>
            <small>서로 다른 곳에서 올 때</small>
            <b>모임 장소 찾기</b>
            <i>2~5명 출발지에서 거리를 견줘요</i>
          </span>
          <ChevronRight size={17} />
        </a>
      </nav>
      {study.week === dataset.week && study.splitOutside > 0 && (
        <section className="finding" aria-labelledby="findingTitle">
          <div className="findingCopy">
            <h2 id="findingTitle">
              AI 하나의 답만 보면 적어도 {spread.named - spread.widest}곳이 빠져요
            </h2>
            <p>
              GenRank가 AI {dataset.models.length}곳의 답을 4주 동안 모은 기록이에요. 가장 많이 말한 {spread.widestModel}의
              답에도 성수 카페 {spread.named}곳 중 {spread.widest}곳뿐이에요.
            </p>
            <p>
              그래서 한 AI만 꾸준히 말한 곳을 먼저 골라요. 전국 출발지 {study.paired.toLocaleString('ko-KR')}곳 중{' '}
              {study.splitOutside.toLocaleString('ko-KR')}곳에서는 둘이 나눠 찾으면 가려던 카페를 말한 AI의 답엔 없던
              두 곳이 나와요. 지역을 고르면 그 출발지부터 보여요.
            </p>
            <p>
              {weekLabel()}에 AI {dataset.models.length}곳이 말한 성수 카페 {news.now}곳 중 {news.fresh}곳은
              한 주 전 답에 없던 곳이에요. 한 주 전에 있던 {news.gone}곳은 빠졌어요. 그래서 4주 기록을 함께
              봐요.
            </p>
            <p className="nextWeek">
              새 주 자료는 수요일 오전에 받아 검토한 뒤 올려요.
              <a href={base + 'weekly.ics'} download="plan-b-weekly.ics">
                <CalendarPlus size={15} /> 달력에 넣기
              </a>
            </p>
          </div>
          <div className="findingSheet">
            <h3>성수 카페 {spread.named}곳 · 4주 동안 말한 AI 수</h3>
            <dl>
              {[spread.named - spread.solo, spread.solo].map((count, i) => (
                <div key={i}>
                  <dt>{i ? 'AI 한 곳만' : '여러 AI가'}</dt>
                  <dd>
                    <meter value={count} max={spread.named} aria-label={i ? 'AI 한 곳만 말한 카페' : '여러 AI가 말한 카페'} />
                    <b>{count}곳</b>
                  </dd>
                </div>
              ))}
            </dl>
            <h3>전국 출발지 {study.paired.toLocaleString('ko-KR')}곳 · AI 답에 없던 두 곳이 나오는 곳</h3>
            <dl>
              {(['serialOutside', 'splitOutside'] as const).map((k, i) => (
                <div key={k}>
                  <dt>{i ? '둘이 나눠 찾기' : '차례로 가기'}</dt>
                  <dd>
                    <meter value={study[k]} max={study.paired} aria-label={i ? '둘이 나눠 찾기' : '차례로 가기'} />
                    <b>{study[k].toLocaleString('ko-KR')}곳</b>
                  </dd>
                </div>
              ))}
            </dl>
            <div className="findingLinks">
              <SourceStamp venue={cafes[0]} />
              <a href="https://github.com/kodaeung12/nearby-plan-b/blob/main/scripts/split-study.ts" {...ext}>
                집계 방법 보기 <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
        </section>
      )}
      <section className="routeDemo" aria-labelledby="demoTitle">
        <div className="demoIntro">
          <h2 id="demoTitle">
            <Route />
            {unseenByStart(cafes[0],cafes.slice(1)) ?
              <>대림창고를 말한 AI {cafes[0].active}곳이 말하지 않은 두 곳</> : '한 곳씩 차례로 둘러보기'}
          </h2>
          <span>성수 예시</span>
        </div>
        <a
          className="exampleRoute"
          href={base + originPath(demo.start)}
          aria-label="차례로 가기 · 성수동 예시로 체험하기"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            if (!loading) choose(demo.start);
          }}
        >
          <ol>
            {cafes.map((v, i) => (
              <li key={v.id}>
                {i > 0 && (
                  <span className="demoDistance">
                    {span(cafes[i - 1].id, v.id)}
                    <i />
                  </span>
                )}
                <span className="photo spot" aria-hidden="true">
                  <SpotTile to={v} from={cafes[i - 1]} around={demo.start} beyond={false} />
                </span>
                <div className="demoName">
                  <span>{['가려던 카페', '플랜 B', '플랜 C'][i]}</span>
                  <strong>{v.short}</strong>
                  <small>{i ? v.model + '만 언급 · ' + v.count + '/4주' : v.addr}</small>
                </div>
              </li>
            ))}
          </ol>
          <span className="demoAction">
            차례로 가기 <ArrowRight />
          </span>
        </a>
        <p className="demoNote">
          한 AI만 4주 중 2주 이상 언급한 카페를 우선해요. 빈자리는 직접 확인해 주세요.
          <SourceStamp venue={cafes[0]}/>
        </p>
      </section>
    </div>
  );
}
