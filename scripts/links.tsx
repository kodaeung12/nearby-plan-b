import { ChevronRight, ExternalLink } from 'lucide-react';
import { Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  areaByCode,
  areaCode,
  areas,
  cafePath,
  dateLabel,
  meetPath,
  origins,
  picks,
  place,
  registerSource,
  storeDate,
  type Area,
  type Origin,
  type Pick,
} from '../src/places';
import {
  areaSources,
  areasPage,
  base,
  brand,
  breadcrumbs,
  cafeNeighbors,
  cafePageServices,
  escapeMarkup,
  measured,
} from './page-meta';

// What a search robot follows from one built page to the next. None of it is part of the app:
// the app is hydrated inside #root, and these stand beside it or on pages that load no script.
const ext = { target: '_blank', rel: 'noopener noreferrer' };
const count = (value: number) => value.toLocaleString('ko-KR');
const everyArea = `전국 ${areas.length}개 시군구`;

function Top({ base }: { base: string }) {
  return (
    <header className="plainTop">
      <div className="frame topbar">
        <a className="brand" href={base}>
          <img src={base + 'mark.svg'} width="40" height="40" alt="" />
          여기 옆, 플랜<span>B</span>
        </a>
      </div>
    </header>
  );
}

// The districts of each province, in the order the catalogue lists them.
export function provinces() {
  const groups = new Map<string, typeof areas>();
  for (const area of areas) groups.set(area.city, [...(groups.get(area.city) || []), area]);
  return [...groups].map(([city, list], index) => ({ city, id: 'sido-' + (index + 1), list }));
}

// Every district's rows have to be registered before this is rendered.
export function AreaIndex({ base }: { base: string }) {
  const groups = provinces();
  return (
    <>
      <Top base={base} />
      <main className="frame areaIndex">
        <h1>{everyArea}</h1>
        <p className="lead">약속한 카페가 있는 지역을 골라 보세요. 그 카페가 만석일 때 갈 두 곳을 찾아요.</p>
        <p className="lead">
          카페 수는{' '}
          <a href={registerSource} {...ext}>
            소상공인시장진흥공단
          </a>{' '}
          {storeDate} 상가 정보에서, AI 기록이 있는 카페 수는 GenRank의 {measured} 4주 집계에서 셌어요.
        </p>
        <a className="back" href={base}>
          카페 이름으로 찾기
          <ChevronRight />
        </a>
        <nav aria-label="시도">
          <ul className="jumps">
            {groups.map(({ city, id }) => (
              <li key={id}>
                <a href={'#' + id}>{city}</a>
              </li>
            ))}
          </ul>
        </nav>
        {groups.map(({ city, id, list }) => (
          <section key={id} id={id} aria-labelledby={id + '-title'}>
            <h2 id={id + '-title'}>
              {city} <small>{list.length}곳</small>
            </h2>
            <ul>
              {list.map((area) => {
                // A district with two questions shows each with its own count, so every number is the linked one's.
                const sources = area.ai ? areaSources(area.code) : [];
                return (
                  <li key={area.code}>
                    <a className="place" href={base + 'area/' + area.code + '/'}>
                      <b>{area.label}</b>
                      <span>카페 {count(area.count)}곳</span>
                    </a>
                    {sources.map((source) => (
                      <a key={source.question} className="record" href={source.link} {...ext}>
                        <b>AI 기록 {count(source.cafes)}곳</b>
                        {sources.length > 1 && <span>‘{source.question}’</span>}
                        <span>
                          GenRank · {measured}
                          <ExternalLink />
                        </span>
                      </a>
                    ))}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
      <footer className="frame">
        <span>
          <a href="https://www.genrank.com/ko-kr/" {...ext}>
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
    </>
  );
}

// Below the app on every built page: the way to the list of districts, and around a district or a cafe
// the cafes of that district that have a page of their own.
// `zone` is the district the page belongs to and `cafes` its cafes to link, without the page's own.
// `here` says the page is that district's own. The heading names the district itself, so it stays true
// when the app above moves to another start without loading a new page.
// `starts` are the Seongsu starts and `meets` its meeting places, each with a page of its own.
// Either list comes without the page's own, and then says the others.
export function MoreLinks({
  base,
  zone,
  cafes = [],
  here = false,
  starts = [],
  meets = [],
}: {
  base: string;
  zone?: Area;
  cafes?: Origin[];
  here?: boolean;
  starts?: Origin[];
  meets?: Pick[];
}) {
  const sources = zone && cafes.length ? areaSources(zone.code) : [];
  return (
    <nav className="frame moreLinks" aria-label="다른 지역과 카페">
      {zone && cafes.length > 0 && (
        <>
          <h2>
            {zone.label}에서 AI {cafePageServices}곳 이상이 말한 {here ? '' : '다른 '}카페
          </h2>
          <p className="cited">
            AI 수는 {measured} 4주 집계예요.
            {/* Each link stays on one line, so the space before it is where a narrow phone breaks. */}
            {sources.map(({ question, link }) => (
              <Fragment key={question}>
                {' '}
                <a href={link} {...ext}>
                  GenRank ‘{question}’
                </a>
              </Fragment>
            ))}
          </p>
          <ul>
            {cafes.map((id) => (
              <li key={id}>
                <a href={base + cafePath(id)}>
                  {place(id).name}
                  <span>AI {place(id).active}곳</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {starts.length > 0 && (
        <>
          <h2>성수에서 시작할 {starts.length < origins.length ? '다른 ' : ''}카페</h2>
          <ul>
            {starts.map((id) => (
              <li key={id}>
                <a href={base + 'seongsu/' + id + '/'}>{place(id).name}</a>
              </li>
            ))}
          </ul>
        </>
      )}
      {meets.length > 0 && (
        <>
          <h2>성수에서 만날 {meets.length < picks.length ? '다른 ' : ''}카페</h2>
          <ul>
            {meets.map((id) => (
              <li key={id}>
                <a href={base + meetPath(id)}>{place(id).name}</a>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="onward">
        {zone && !here && (
          <a href={base + 'area/' + zone.code + '/'}>
            {zone.label} 카페 {count(zone.count)}곳에서 찾기
            <ChevronRight />
          </a>
        )}
        <a href={base + areasPage.path}>
          {everyArea} 모두 보기
          <ChevronRight />
        </a>
      </p>
    </nav>
  );
}

export function NotFound({ base }: { base: string }) {
  return (
    <>
      <Top base={base} />
      <main className="frame lost">
        <h1>페이지를 찾을 수 없어요</h1>
        <p>주소가 바뀌었거나 없는 페이지예요. 홈이나 지역 목록, 성수의 출발지에서 다시 시작해 보세요.</p>
        <ul>
          <li>
            <a className="btn primary" href={base}>
              홈에서 카페 찾기
            </a>
          </li>
          <li>
            <a className="btn" href={base + areasPage.path}>
              {everyArea} 보기
            </a>
          </li>
          {origins.map((start) => (
            <li key={start}>
              <a className="btn" href={base + 'seongsu/' + start + '/'}>
                {place(start).name}에서 시작하기
              </a>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

// What prerender knows of a page: its address, the cafe it starts from or meets at, and whether it is
// a district's page (`areaCode`) or a cafe's own (`cafe`).
type Built = { path: string; start?: Origin; meet?: Pick; areaCode?: string; cafe?: boolean };

// The markup that follows #root on a page the app is rendered into. `featured` is what cafePages() returned.
// Seongsu's own pages belong to 성동구. The home page links one of its starts and none of its meeting places,
// so the pages of 성동구, of the starts and of the meeting places link every start and meeting place but their own.
export function moreLinks(page: Built, featured: Origin[]) {
  const zone = page.start && page.path ? areaByCode.get(areaCode(page.start)) : undefined;
  const here = !!page.areaCode;
  const cafes = !zone
    ? []
    : here
      ? featured.filter((id) => areaCode(id) === zone.code)
      : page.cafe
        ? cafeNeighbors(page.start!, featured)
        : [];
  const seongsu = zone?.code === areaCode(origins[0]) && !page.cafe;
  const starts = seongsu ? origins.filter((id) => `seongsu/${id}/` !== page.path) : [];
  const meets = seongsu ? picks.filter((id) => id !== page.meet) : [];
  return renderToStaticMarkup(
    <MoreLinks base={base} zone={zone} cafes={cafes} here={here} starts={starts} meets={meets} />,
  );
}

// The steps from the home page to the list of districts, a district's page or a cafe's, as structured data.
export function trail(page: Built) {
  const steps: [string, string][] = [
    [brand, ''],
    ['전국 지역', areasPage.path],
  ];
  const zone = page.start && (page.areaCode || page.cafe) ? areaByCode.get(areaCode(page.start)) : undefined;
  if (zone) steps.push([zone.label, `area/${zone.code}/`]);
  else if (page.path !== areasPage.path) return;
  if (page.cafe) steps.push([place(page.start!).name, page.path]);
  return breadcrumbs(steps);
}

// A page that is the same for every visitor and needs none of the app: the stylesheet stays, the script goes.
export function plain(template: string) {
  const page = template
    .replace(/\s*<script type="module"[^>]*><\/script>/, '')
    .replace(/\s*<link rel="modulepreload"[^>]*>/g, '');
  if (/<script|modulepreload/.test(page) || !page.includes('rel="stylesheet"')) {
    throw new Error('Vite에서 생성한 HTML에서 스크립트를 뺀 정적 페이지를 만들지 못했습니다.');
  }
  return page;
}

export const areaIndex = () => `<div id="root">${renderToStaticMarkup(<AreaIndex base={base} />)}</div>`;

export const notFound = () => `<script>
      // A cafe page that is no longer built still opens that cafe from its district page.
      (function () {
        var match = location.pathname.match(/[/]cafe[/](([0-9]{5})-[0-9a-f]{10})[/]?$/);
        if (match) location.replace('${escapeMarkup(base)}area/' + match[2] + '/?from=' + match[1]);
      })();
    </script>
    <div id="root">${renderToStaticMarkup(<NotFound base={base} />)}</div>`;
