import { createRoot, hydrateRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import './branches.css';
import { App } from './App';
import { isOrigin, tokenCode, loadArea, registerArea, areaByCode, fromUrl } from './places';

const root = document.getElementById('root')!;
const base = import.meta.env.BASE_URL;
async function boot() {
  const [kind, id] = location.pathname.slice(base.length).split('/');
  const meet =
    root.dataset.meet ??
    (kind === 'meet' ? id || new URLSearchParams(location.search).get('id') : undefined);
  const zone = kind === 'area' ? id : kind === 'cafe' ? tokenCode(id) : meet ? tokenCode(meet) : '';
  if (zone && areaByCode.has(zone)) {
    const embedded = document.getElementById('area-data');
    if (embedded?.dataset.code === zone && embedded.textContent) {
      registerArea(zone, JSON.parse(embedded.textContent));
      embedded.remove();
    } else {
      await loadArea(base, zone);
    }
  }
  if (kind === 'meet' && !isOrigin(meet)) throw Error('약속한 카페를 찾을 수 없어요.');
  const start = root.dataset.start || fromUrl(base);
  const app = (
    <App
      home={!kind || kind === 'index.html'}
      start={isOrigin(start) ? start : 'daelim'}
      meet={isOrigin(meet) ? meet : undefined}
      base={base}
    />
  );
  if ((root.hasAttribute('data-home') || root.dataset.start) && root.hasChildNodes())
    hydrateRoot(root, app);
  else createRoot(root).render(app);
}
boot().catch(() =>
  createRoot(root).render(
    <main className="frame recover">
      <h1>카페 정보를 열지 못했어요</h1>
      <p>연결 상태나 공유 링크를 확인해 주세요.</p>
      <button className="btn primary" onClick={() => location.reload()}>
        다시 시도하기
      </button>
      <a className="textLink" href={base}>
        홈으로 돌아가기
      </a>
    </main>,
  ),
);
