import { ArrowLeftRight, ArrowUpRight, Check, ChevronRight, QrCode, RefreshCw, Signpost } from 'lucide-react';
import { ext, SaveButton } from './Details';
import { type RoutePlan, assignments, splitPlan } from './scout';
import { type Venue, isLocal, metres, place, span } from './places';
import { SpotTile } from './DotMaps';
import { splitFacts, splitOptions } from './split';
import { SourceStamp } from './PlanProof';

export function Branches({
  plan, update, openInvite, openJoin, info, jump, saved, toggle, focused,
}: {
  plan: RoutePlan;
  update: (plan: RoutePlan) => void;
  openInvite: () => void;
  openJoin: () => void;
  info: (id: string) => void;
  jump: (id: string) => void;
  saved: string[];
  toggle: (id: string) => void;
  focused?: string;
}) {
  const { mine, friend } = assignments(plan);
  const start = place(plan.start);
  const drawn = !isLocal(plan.start);
  const facts = splitFacts(plan.start, plan.pair);
  const pairs = splitOptions(plan.start);
  const next = (pairs.findIndex(p => p.join() === plan.pair.join()) + 1) % pairs.length;
  const name = (venue: Venue) => venue.qualified
    ? venue.model + ' 단독 · ' + venue.count + '/4주'
    : venue.active ? 'AI ' + venue.active + '곳 언급' : '거리 기준';
  return (
    <section className="choices scouting" aria-label="둘이 나눠 찾는 카페">
      <div className="rowHead">
        <h2>한 곳씩 확인하기</h2>
        {pairs.length > 1 && <button onClick={() => update(splitPlan(start.id, plan.scout, next)!)}>
          <RefreshCw/> 다른 조합 보기
        </button>}
      </div>
      <div className="pairTicket">
        <div className="halves" aria-live="polite">
          {[mine, friend].map((v, i) => (
            <div className={'half' + (v.id === focused ? ' checking' : '')} key={v.id}>
              <button className={drawn ? 'photo spot' : 'photo pic' + v.picture} onClick={() => jump(v.id)} aria-label={v.name+' 지도에서 보기'}>
                <span>{i ? '친구' : '나'}</span>
                {drawn ? <SpotTile to={v} from={start} around={start.id} /> : <small className="sample">예시 이미지</small>}
              </button>
              <div className="branchBody">
                <div className="cardTitle">
                  <h3><button onClick={() => jump(v.id)}>{v.name}</button></h3>
                  <SaveButton id={v.id} saved={saved.includes(v.id)} toggle={toggle}/>
                </div>
                <div className="branchMeta">
                  <b>직선 {span(start.id,v.id)}</b>
                  <button onClick={() => info(v.id)}>{name(v)}<ChevronRight size={14}/></button>
                </div>
                <div className="branchLinks">
                  <SourceStamp venue={v}/>
                  <a className="branchMap" {...ext} href={v.mapUrl}>지도 열기<ArrowUpRight size={14}/></a>
                </div>
              </div>
            </div>
          ))}
          <button className="swapWho" onClick={() => update({...plan, scout: plan.scout === 1 ? 2 : 1})}>
            <ArrowLeftRight size={15}/> 역할 바꾸기
          </button>
        </div>
        <div className="pairSend">
          <button className="btn primary" onClick={openInvite}><QrCode size={17}/>친구 몫 보내기</button>
          <button className="btn" onClick={openJoin}><Check size={18}/>자리 잡았어</button>
        </div>
        <p>친구에겐 <b>{friend.short}</b>부터 보여요. ‘자리 잡았어’로 <b>{mine.short}</b>에 초대해요.</p>
      </div>
      <div className="legNote">
        <Signpost size={20}/>
        <span>두 곳 사이 직선 <b>{metres(facts.reunion)}</b> · 변경 시 새 링크를 보내세요.</span>
      </div>
    </section>
  );
}
