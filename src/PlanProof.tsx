import { ArrowUpRight, ChartNoAxesColumn, ChevronRight, ExternalLink } from 'lucide-react';
import { areaCode, areaSpread, dataset, place, questionLink, registerSource, storeDate, type Plan, type Venue } from './places';
import { ext } from './Details';
import { measured } from './DotMaps';
import study from './splitStudy.json';

const period = dataset.weeks[0].replaceAll('-', '.') + '–' + dataset.week.slice(5).replace('-', '.');

// `asked` adds the question, where two of these stand together.
export function SourceStamp({ venue, asked = false }: { venue: Venue; asked?: boolean }) {
  const text = (asked ? '‘' + venue.question + '’ · ' : '') + 'GenRank.com · ' + period;
  return venue.active && venue.slug ? (
    <a className="sourceStamp" href={questionLink(venue)} {...ext}
      aria-label={venue.name + ' 원본 질문, ' + text}>
      {text}<ExternalLink size={12} />
    </a>
  ) : (
    <a className="sourceStamp" href={registerSource} {...ext}>
      상가정보 · {storeDate}<ExternalLink size={12} />
    </a>
  );
}

// One recorded cafe for each GenRank question the cafes were named under, in the order given.
export const perQuestion = (venues: Venue[]) =>
  venues.filter((v, i) => v.active && v.slug && venues.findIndex((other) => other.slug === v.slug) === i);

export function unseenByStart(start: Venue, others: Venue[]) {
  return !!start.active && !start.item.extra && !!start.slug && others.length > 0 &&
    others.every(v => v.active && !v.item.extra && v.slug === start.slug &&
      start.item.counts.every((n, index) => !n || !v.item.counts[index]));
}

// What the GenRank record says of the whole district, as the home page says it of Seongsu.
export function AreaFinding({ start }: { start: string }) {
  const spread = areaSpread(areaCode(start));
  if (!spread) return null;
  const { label, question, link, named, solo, several } = spread;
  const every = solo === named;
  return (
    <p className="areaFinding">
      {several ? '‘' + question + '’' : 'AI'} 기록이 있는 {label} 카페 {named}곳 중{' '}
      {/* That all of them were named by one service each would read as the very same service, so it is said the other way round. */}
      {every
        ? <>AI {dataset.models.length}곳 가운데 두 곳 이상이 말한 곳은 <b>없어요</b></>
        : <><b>{solo}곳</b>은 AI {dataset.models.length}곳 중 한 곳만 말했어요</>}{' '}
      <a className="weekSource" href={link} {...ext} aria-label={label + ' 카페 원본 질문 ‘' + question + '’, GenRank · ' + measured}>
        GenRank · {measured}
      </a>
    </p>
  );
}

export function Proof({ plan, info }: { plan: Plan; info: (id: string) => void }) {
  const rows = [plan.start, ...plan.pair].map(place);
  const [start, a, b] = rows;
  const known = rows.filter(v => v.active);
  if (!known.length) return null;
  const bothMissing = unseenByStart(start, [a, b]);
  const shared = !!a.active && !!b.active && a.slug === b.slug && !!a.slug;
  const same = shared ? a.item.counts.filter((n, i) => n && b.item.counts[i]).length : 0;
  const sources = [...new Map(known.map(v => [v.slug, v])).values()];

  return (
    <section className="planProof" aria-label="카페별 추천 근거">
      <div className="proofCopy">
        <span><ChartNoAxesColumn size={17}/> 4주간의 카페 추천 기록</span>
        <h2>{bothMissing ? (
          <>‘{start.short}’ 언급 AI {start.active}곳의 답엔<br /> 두 카페 모두 없었어요</>
        ) : shared && !same ? (
          <>표에 나온 AI {dataset.models.length}곳 중<br /> 두 카페를 모두 언급한 곳은 없었어요</>
        ) : (
          <>어떤 AI가 이 카페를<br />다시 언급했을까요?</>
        )}</h2>
        <p>{bothMissing || (shared && !same)
          ? '같은 질문에 나온 다른 AI의 답에서 찾은 두 곳이에요. '
          : '매장 이름을 누르면 위치와 주별 기록을 볼 수 있어요. '}
          언급 횟수로 혼잡도를 알 수는 없어요.</p>
        {sources.map(v => <a key={v.slug} href={questionLink(v)} {...ext}>
          {v.question} <ArrowUpRight size={15} />
        </a>)}
        {study.week === dataset.week && study.paired > 0 && (
          <details className="study">
            <summary>전국 {study.paired.toLocaleString('ko-KR')}곳에서 두 방식 비교하기</summary>
            <p>가려던 카페를 언급한 AI들의 답에 <b>두 후보 모두 없던</b> 출발지를 셌어요.</p>
            <dl>
              {(['serialOutside', 'splitOutside'] as const).map((k, i) => (
                <div key={k}>
                  <dt>{i ? '둘이 나눠 찾기' : '차례로 가기'}</dt>
                  <dd><meter value={study[k]} max={study.paired} aria-label={i ? '둘이 나눠 찾기' : '차례로 가기'} />
                    <b>{study[k].toLocaleString('ko-KR')}곳</b></dd>
                </div>
              ))}
            </dl>
            <p>같은 4주 동안 AI 기록이 있는 출발지별로 첫 조합을 비교했어요. 세 매장의 질문이 같고 표 밖 서비스 언급이 없을 때만 셌어요. 나눠 찾기로 바꾸면 {study.gainedOutside}곳이 새로 해당하고 {study.lostOutside}곳은 빠져요. 빈자리나 방문 성공률은 측정하지 않았어요.</p>
            <a href="https://github.com/kodaeung12/nearby-plan-b/blob/main/scripts/split-study.ts" {...ext}>
              집계 방법 보기 <ArrowUpRight size={15}/>
            </a>
          </details>
        )}
      </div>
      <div className="proofSheet">
        <div className="proofHead"><strong>AI별 언급 주수</strong><span>{period}</span></div>
        <table>
          <caption className="sr">GenRank 서비스별 4주 중 언급한 주 수</caption>
          <thead><tr><th scope="col">AI 서비스</th>
            {rows.map(v => <th key={v.id} scope="col">
              <button onClick={() => info(v.id)} title={v.name}>
                <span>{v.short.split(' ').map((word, i) => <span key={i}>{i > 0 && ' '}<i>{word}</i></span>)}</span>
                <ChevronRight size={12}/>
              </button>
            </th>)}
          </tr></thead>
          <tbody>
            {dataset.models.map((m, i) => (
              <tr key={m}><th scope="row">{m}</th>
                {rows.map(v => {
                  const count = v.item.counts[i];
                  return <td key={v.id}>{!v.active ? <span aria-label="매장 기록 미연결">–</span>
                    : count ? <b>{count}주</b> : <span>0</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p>0은 그 질문에서 언급 없음{known.length < 3 && ' · –는 연결된 매장 기록 없음'}{sources.length > 1 && ' · 매장별 질문 지역이 달라요'}{known.some(v => v.item.extra) && ' · 표 밖 서비스의 언급은 제외했어요'}</p>
      </div>
    </section>
  );
}
