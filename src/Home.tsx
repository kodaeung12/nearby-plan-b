import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, History, LocateFixed, MapPin, Route, Split, Users } from 'lucide-react';
import { scoutPath, splitPlan } from './scout';
import { SourceStamp, unseenByStart } from './PlanProof';
import { Finder, type FinderSnapshot } from './Finder';
import study from './splitStudy.json';
import { areas, dataset, planFor, place, span, originPath, lastStartKey, readLastStart, type LastStart } from './places';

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
};

export function Home({
  base,
  choose,
  browse,
  locate,
  loading,
  error,
  snapshot,
  clearInline,
}: HomeProps) {
  const demo = planFor('daelim');
  const cafes = [demo.start, ...demo.pair].map(place);
  const fork = splitPlan(demo.start);
  const team = fork?.pair.map(place) || [];
  // Storage is read after the first paint so the prerendered home page hydrates unchanged.
  const [last, setLast] = useState<LastStart>();
  useEffect(() => {
    try {
      setLast(readLastStart(localStorage.getItem(lastStartKey)));
    } catch {
      /* Private browsing may not provide storage. */
    }
  }, []);
  return (
    <div className="landing">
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
            AI의 4주 추천 기록과 거리로 두 곳을 골라요.
            <br />
            같이 가거나, 둘이 한 곳씩 확인하고 만나요.
          </p>
        </div>
        <div className="illustratedFork">
          <img className="cafeScene" src={base+'alleys.webp'} width="1536" height="1024" alt="" fetchPriority="high"/>
          {fork && (
            <a className="forkDemo" aria-label="대림창고에서 둘이 나눠 찾기 체험"
              href={base + scoutPath(fork)}>
              {team.map((v,i) => <span key={v.id} className={'forkCallout flag'+i}>
                <b>{i ? '친구' : '나'}</b>{span(fork.start,v.id)}
              </span>)}
              <span className="forkLaunch"><Split size={18} /> 둘이 나눠 찾기 <small>성수 예시</small><ArrowRight size={17}/></span>
            </a>
          )}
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
            <a href={base+'together/'} className="groupEntry">
              <Users size={18}/> 성수 모임 장소 찾기 <ArrowRight size={16}/>
            </a>
          </div>
        </div>
      </section>
      <section className="routeDemo" aria-labelledby="demoTitle">
        <div className="demoIntro">
          <h2 id="demoTitle">
            <Route />
            {unseenByStart(cafes[0],cafes.slice(1)) ?
              <>대림창고를 언급한 AI {cafes[0].active}곳의 답에 없던 카페</> : '한 곳씩 차례로 둘러보기'}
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
                <span className={'photo pic' + v.picture} aria-hidden="true" />
                <div className="demoName">
                  <span>{['가려던 카페', '플랜 B', '플랜 C'][i]}</span>
                  <strong>{v.short}</strong>
                  <small>{i ? v.model + ' 단독 · ' + v.count + '/4주' : v.addr}</small>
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
          {study.week === dataset.week && study.splitOutside > 0 && (
            <>
              {' '}
              전국 {study.splitOutside.toLocaleString('ko-KR')}곳의 출발지에서는 둘이 나눠 찾을 때 그 카페를
              언급한 AI의 답엔 없던 두 곳이 나와요. 지역을 고르면 그 출발지부터 보여요.
            </>
          )}
          <SourceStamp venue={cafes[0]}/>
        </p>
      </section>
    </div>
  );
}
