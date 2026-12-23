import { createRoot, hydrateRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { App } from './App';
import { isOrigin, isPick } from './places';

const root = document.getElementById('root')!;
const base = import.meta.env.BASE_URL;
const [kind, id] = location.pathname.slice(base.length).split('/');
const start = root.dataset.start ?? (kind === 'seongsu' ? id : undefined);
const meet = root.dataset.meet ?? (kind === 'meet' ? id : undefined);
const app = (
  <App start={isOrigin(start) ? start : 'daelim'} meet={isPick(meet) ? meet : undefined} base={base} />
);
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
