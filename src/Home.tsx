import { ArrowRight, ChevronDown, LocateFixed, MapPin, Route } from 'lucide-react';
import { Finder, type FinderSnapshot } from './Finder';
import { areas, planFor, place, span, originPath } from './places';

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
  choose: (id: string) => void;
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
            카페 한 곳만 고르세요.
            <br />
            AI 추천 기록과 거리를 비교해 근처 두 곳을 찾아드려요.
          </p>
        </div>
        <img
          className="cafeScene"
          src={base + 'alleys.webp'}
          width="1536"
          height="1024"
          alt=""
          fetchPriority="high"
        />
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
          <button className="fromHere" onClick={locate} aria-haspopup="dialog">
            <LocateFixed />내 주변 카페 찾기
          </button>
          <a href={base+'together/'} className="groupEntry">
            <Route size={21}/> 성수동에서 친구와 만날 곳 찾기 <ArrowRight size={18}/>
          </a>
        </div>
      </section>
      <section className="routeDemo" aria-labelledby="demoTitle">
        <div className="demoIntro">
          <h2 id="demoTitle">
            <Route />
            이렇게 추천해요
          </h2>
          <span>서울 성수동 예시</span>
        </div>
        <a
          className="exampleRoute"
          href={base + originPath(demo.start)}
          aria-label="성수동 예시로 체험하기"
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
            성수동 예시로 체험하기 <ArrowRight />
          </span>
        </a>
        <p className="demoNote">
          4주 중 2주 이상 AI 한 곳만 언급한 카페를 우선해요. AI 기록이 없는 곳은 ‘거리 기준’으로
          표시해요.
        </p>
      </section>
    </div>
  );
}
