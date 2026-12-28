import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import { SpotTile } from './DotMaps';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Copy,
  Info,
  Link2,
  MapPinned,
  MapPin,
  Send,
  Share2,
  X,
} from 'lucide-react';
import {
  dataset,
  isKey,
  place,
  sourceUrl,
  questionLink,
  verifiedDate,
  storeDate,
  registerSource,
  isLocal,
  origins,
  areas,
  questionCount,
  changeText,
  weekChange,
  weekLabel,
  type Key,
  type Pick,
  type Venue,
} from './places';

export const ext = { target: '_blank', rel: 'noopener noreferrer' };
const fmt = (date: string) => date.slice(5).replace('-', '/');

export function Dialog({
  title,
  children,
  close,
  back,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  back?: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    const style = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      node.close();
      document.body.style.overflow = style;
    };
  }, []);
  useEffect(() => {
    ref.current!.scrollTop = 0;
  }, [title]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialogTitle"
      className={wide ? 'wide' : ''}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="sheet">
        <div className="sheetHead">
          {back && (
            <button className="iconBtn" onClick={back} aria-label="이전 화면">
              <ChevronLeft />
            </button>
          )}
          <h2 id="dialogTitle">{title}</h2>
          <button className="iconBtn close" onClick={close} aria-label="닫기">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Guide() {
  return (
    <div className="guide">
      <p className="lead">
        가려던 카페가 만석일 때,
        <br />
        다음 장소를 바로 정해 보세요.
      </p>
      <ol>
        <li>
          <MapPin />
          <div>
            <strong>약속한 카페를 고르세요</strong>
            <p>
              카페 이름이나 동네를 검색해 가려던 지점을 고르세요. ‘내 주변 카페 찾기’를 누르면 현재
              위치에서 가까운 순으로 볼 수 있어요.
            </p>
          </div>
        </li>
        <li>
          <Coffee />
          <div>
            <strong>근처 카페 두 곳을 비교하세요</strong>
            <p>
              플랜 B나 C를 누르면 지도가 이동해요. ‘여기도 만석’을 누르면 플랜 B에서 C까지의 거리가
              나와요. 밑줄 친 이름을 눌러 가려던 카페를 변경할 수 있어요.
            </p>
          </div>
        </li>
        <li>
          <MapPinned />
          <div>
            <strong>둘이라면 나눠서 찾아보세요</strong>
            <p>‘둘이 나눠 찾기’를 누르고 ‘친구 몫 보내기’로 링크를 전하세요. 친구에게는 친구가 갈 카페가 먼저 나와요. 자리를 확보한 사람이 ‘자리 잡았어’로 합류할 주소를 전하면 돼요.</p>
          </div>
        </li>
        <li>
          <Send />
          <div>
            <strong>‘여기서 만나자’로 약속을 옮기세요</strong>
            <p>
              카페 이름, 주소, 지도 링크를 한 번에 복사해서 친구에게 보내세요. 자동으로 전송되지는
              않아요.
            </p>
          </div>
        </li>
      </ol>
      <p className="note">
        좌석과 영업 여부는 실시간으로 확인하지 않아요. 지도 점선은 두 지점 사이의 직선거리예요. 방문 전에
        네이버 지도에서 영업시간과 실제 이동 경로를 확인해 주세요.
      </p>
    </div>
  );
}

export function Method({ venue }: { venue: Venue }) {
  return (
    <div className="method">
      <p className="lead">
        가까운 카페를 먼저 찾고,
        <br />
        AI가 언급한 기록을 비교해요.
      </p>
      <dl>
        <div>
          <dt>선택한 지역에서 가까운 두 곳</dt>
          <dd>
            {origins.some((id) => id === venue.id)
              ? '성수동의 세 출발지에서는 직선 680m 이내에 있는 카페를 골라요. 두 후보 사이는 최대 800m예요.'
              : '직선 1.4km 안에서 같은 시군구의 카페와 인접 지역의 AI 언급 카페를 살펴봐요. 후보가 적으면 같은 시군구에서 더 멀리 찾아요. 같은 순위라면 플랜 B는 출발지에서, 플랜 C는 B에서 가까운 곳을 먼저 골라요.'}{' '}
            단독 반복 언급, 그 밖의 AI 언급, 거리 기준 순으로 우선해요. ‘차례로 가기’에서는 바로 앞 카페에서 잰 직선거리예요.
          </dd>
        </div>
        <div>
          <dt>둘이 나눠 찾는다면</dt>
          <dd>두 곳 모두 출발지에서 1.4km 안인 조합을 먼저 봐요. 서로 다른 AI가 각각 단독으로 반복 언급한 조합, 같은 질문에서 출발지를 언급한 AI가 두 후보 모두 언급하지 않은 조합을 우선해요. 조건이 같으면 AI 기록이 있는 곳을 고르고, 더 멀리 갈 사람의 거리를 줄여요. ‘차례로’는 가까운 곳부터 두 곳을 잇는 거리, ‘나눠서’는 각자 출발해 더 멀리 가는 사람의 거리예요. 합류 거리는 따로 표시해요. 링크는 보낸 시점의 배정만 담아요.</dd>
        </div>
        <div>
          <dt>한 AI만 여러 번 언급한 곳</dt>
          <dd>
            GenRank의 지역별 카페 질문 {questionCount}개에서 4주간의 응답을 비교했어요.{' '}
            {dataset.models.length}개 서비스 중 한 곳에서만 2주 이상 나온 카페를 우선하고, 추가 모델에도
            나온 곳은 단독 표시에서 제외해요. 네이버 AI탭과 AI 브리핑은 따로 세요.
          </dd>
        </div>
        <div>
          <dt>전국 {areas.length}개 시군구의 거리 기준 후보</dt>
          <dd>
            소상공인시장진흥공단 자료에서 상호가 없는 곳을 제외하고, 지역과 상호가 하나로 연결될 때 AI
            기록을 붙였어요. 기록을 연결하기 어려운 카페는 ‘거리 기준’으로 표시해요.
          </dd>
        </div>
      </dl>
      <p className="note">
        같은 이름의 다른 매장이거나 지점이 바뀌었을 수 있어요. 언급 횟수만으로 인기도나 빈자리를 알 수
        없어요.
      </p>
      <a className="source" {...ext} href={registerSource}>
        상가 정보 · {storeDate}
        <ArrowUpRight />
      </a>
      <Source venue={venue} />
    </div>
  );
}

function Source({ venue }: { venue: Venue }) {
  return (
    <a className="source" {...ext} href={questionLink(venue)}>
      {venue.slug ? 'GenRank 원본 질문 보기' : 'GenRank 둘러보기'}
      <ArrowUpRight size={16} />
    </a>
  );
}

export function Evidence({ venue: v }: { venue: Venue }) {
  if (!v.active)
    return (
      <section className="evidence">
        <h3>거리 기준으로 찾은 카페예요</h3>
        <p>
          이 매장에 연결된 AI 언급 기록이 없어 상가 정보의 주소와 좌표로 거리를 계산했어요. 좌석과 영업
          여부는 직접 확인해 주세요.
        </p>
      </section>
    );
  const change = weekChange(v);
  return (
    <section className="evidence">
      <h3>어떤 AI가 언급했나요?</h3>
      <p>
        “{v.question}” · {dataset.weeks[0].replaceAll('-', '.')} ~ {fmt(dataset.week)}
      </p>
      <table>
        <caption className="sr">{v.name} 언급 기록</caption>
        <thead>
          <tr>
            <th scope="col">AI 서비스</th>
            {v.item.weekly.length === 4 ? (
              dataset.weeks.map((d) => (
                <th scope="col" key={d}>
                  {fmt(d)}
                </th>
              ))
            ) : (
              <th scope="col">4주 합계</th>
            )}
          </tr>
        </thead>
        <tbody>
          {dataset.models.map((m, i) => (
            <tr key={m} className={v.item.counts[i] ? 'hit' : ''}>
              <th scope="row">{m}</th>
              {v.item.weekly.length === 4 ? (
                v.item.weekly.map((row, j) => (
                  <td key={j}>
                    {row[i] ? (
                      <>
                        <Check aria-hidden size={15} strokeWidth={3} />
                        <span className="sr">언급</span>
                      </>
                    ) : (
                      <span aria-label="미언급">–</span>
                    )}
                  </td>
                ))
              ) : (
                <td>{v.item.counts[i]}주</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {v.qualified
          ? v.model + '만 4주 중 ' + v.count + '주 언급했어요.'
          : dataset.models.length + '개 서비스 중 ' + v.active + '곳이 언급했어요.'}{' '}
        {v.id === 'thousand' && '지점이 불분명한 ‘따우전드 커피’ 기록은 뺐어요.'}
      </p>
      {change && (
        <p className="latestWeek">
          가장 최근인 {weekLabel()}: {changeText(change)}
        </p>
      )}
      {!isLocal(v.id) && (
        <p>GenRank 표기 ‘{v.item.name}’와 매장 상호를 지역 안에서 대조했어요. 지점이 다를 수 있어요.</p>
      )}
      <Source venue={v} />
    </section>
  );
}

export function VenueInfo({
  id,
  share,
  copy,
}: {
  id: Key;
  share: (id: Pick) => void;
  copy: (text: string, msg: string) => void;
}) {
  const v = place(id);
  return (
    <>
      <div className="detailIntro">
        <p>{v.desc}</p>
        <button className="textLink" onClick={() => copy(v.fullAddr, '주소를 복사했어요')}>
          <MapPin size={16} />
          {v.fullAddr}
          <Copy size={14} />
        </button>
      </div>
      <div className="modalActions">
        {isKey(id) && (
          <button className="btn primary" onClick={() => share(id)}>
            <Send />
            여기서 만나자
          </button>
        )}
        <a className="btn" href={v.mapUrl} {...ext}>
          네이버 지도
          <ArrowUpRight />
        </a>
      </div>
      <Evidence venue={v} />
      <div className="refLinks">
        {isLocal(id) ? verifiedDate + ' 링크 확인' : storeDate + ' 상가 자료'}
        {isLocal(id) ? (
          v.ref !== v.mapUrl && (
            <a href={v.ref} {...ext}>
              공식 안내
              <ArrowUpRight />
            </a>
          )
        ) : (
          <a {...ext} href={registerSource}>
            공공데이터
            <ArrowUpRight />
          </a>
        )}
        <a {...ext} href={sourceUrl(id)}>
          네이버 지도
          <ArrowUpRight />
        </a>
      </div>
    </>
  );
}

export function SaveButton({
  id,
  saved,
  toggle,
}: {
  id: Pick;
  saved: boolean;
  toggle: (k: Pick) => void;
}) {
  return (
    <button
      className={'save iconBtn' + (saved ? ' saved' : '')}
      aria-pressed={saved}
      aria-label={place(id).name + (saved ? ' 저장 취소' : ' 저장')}
      onClick={() => toggle(id)}
    >
      <Bookmark fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}

export function Saved({
  keys,
  open,
  toggle,
}: {
  keys: Pick[];
  open: (id: Pick) => void;
  toggle: (key: Pick) => void;
}) {
  return keys.length ? (
    <>
      <div className="savedList">
        {keys.map((id) => {
          const v = place(id);
          return (
            <div className="savedItem" key={id}>
              <button onClick={() => open(id)}>
                {isLocal(id) ? <span className={'photo pic' + v.picture} /> : <span className="photo spot"><SpotTile to={v} /></span>}
                <span>
                  {v.name}
                  <small>{v.fullAddr}</small>
                </span>
                <ChevronRight size={18} />
              </button>
              <SaveButton id={id} saved toggle={toggle} />
            </div>
          );
        })}
      </div>
      <p className="note">이 브라우저에서 저장한 카페예요.</p>
    </>
  ) : (
    <div className="empty">
      <Bookmark />
      <h3>아직 저장한 카페가 없어요</h3>
      <p>
        마음에 드는 카페의 책갈피를 누르면
        <br />
        이곳에서 다시 볼 수 있어요.
      </p>
    </div>
  );
}

function FriendPass({ url, destination }: { url: string; destination: string }) {
  const qr = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    const n = code.getModuleCount();
    let path = '';
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        if (code.isDark(y, x)) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    return { size: n + 8, path };
  }, [url]);
  return (
    <div className="friendPass">
      <svg role="img" aria-label={destination + ' 담당 지도 QR 코드'}
        viewBox={'0 0 ' + qr.size + ' ' + qr.size} shapeRendering="crispEdges">
        <rect width={qr.size} height={qr.size} fill="white" />
        <path d={qr.path} fill="#12342d" />
      </svg>
      <div><small>친구가 갈 곳</small><strong>{destination}</strong>
        <p>친구 폰으로 QR을 찍으면 이 카페가 먼저 보여요.</p>
      </div>
    </div>
  );
}

export function Share({
  title,
  content,
  url,
  copy,
  friendStop,
}: {
  title: string;
  content: string;
  url: string;
  copy: (text: string, msg: string) => void;
  friendStop?: string;
}) {
  const [error, setError] = useState(false);
  async function send() {
    try {
      await navigator.share({ title, text: content.replace(url, '').trim(), url });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError(true);
    }
  }
  return (
    <div className="sharing">
      <div className="shareTitle">
        <MapPinned />
        <strong>{title}</strong>
      </div>
      {friendStop ? <FriendPass url={url} destination={friendStop} /> :
        <p>아래 내용을 복사해 친구에게 보내세요.</p>}
      <textarea
        readOnly
        aria-label="공유할 내용"
        rows={friendStop ? 4 : 7}
        value={content}
        onFocus={(e) => e.target.select()}
      />
      <div className="modalActions">
        <button className="btn primary" onClick={() => copy(content, '보낼 내용을 복사했어요')}>
          <Copy />
          메시지 복사
        </button>
        <button className="btn" onClick={() => copy(url, '링크를 복사했어요')}>
          <Link2 />
          링크만 복사
        </button>
      </div>
      {typeof navigator.share === 'function' && (
        <button className="btn native" onClick={send}>
          <Share2 />
          다른 앱으로 공유
        </button>
      )}
      {error && (
        <p role="alert">
          <Info size={14} /> 공유 창을 열 수 없어요. 메시지를 복사해 주세요.
        </p>
      )}
    </div>
  );
}
