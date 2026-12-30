// The sidebar, open and folded to icons: the same pages in the same order
// (Chat and the Arcade sat at the bottom of the icons but near the top of the
// open one), and the icons may get shorter before the strip has to scroll.
//
// Run: node scripts/test-sidebar.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const { createServer } = await import('vite');
const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  appType: 'custom',
  resolve: { preserveSymlinks: true },
  ssr: { external: ['react', 'react-dom', 'firebase'] },
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
// Rendered once, as text: a store with no server snapshot shows what it has now.
const React = createRequire(import.meta.url)('react');
const { useSyncExternalStore } = React;
React.useSyncExternalStore = (sub, get, atStart) => useSyncExternalStore(sub, get, atStart || get);
const { renderToStaticMarkup } = await import('react-dom/server');
try {
  const { default: Sidebar } = await server.ssrLoadModule('/src/components/shell/Sidebar.jsx');
  const none = () => {};
  const conv = { key: 'general', name: 'general', people: [] };
  const base = {
    on: ['today', 'tasks', 'milestones', 'shifts', 'chat', 'parts', 'wishlist', 'runs', 'team', 'scout', 'market'],
    page: 'market', setPage: none, convs: { channels: [conv], dms: [], teamDms: [], teamPrivate: [] }, currentConv: conv, unread: {},
    onOpenConv: none, onNewDm: none, onChatAsk: none, actor: { name: 'Sam Lee' }, onToggleRail: none, onLogo: none,
  };
  const html = (props) => renderToStaticMarkup(React.createElement(Sidebar, { ...base, ...props })).replace(/&#x27;/g, '’');
  const open = (props) => [...html(props).matchAll(/class="sb-label">([^<]+)</g)].map((m) => m[1]);
  const folded = (props) => [...html({ ...props, rail: true }).matchAll(/class="sb-rail-btn[^>]*title="([^"]+)"/g)].map((m) => m[1]);
  const v4 = { four: true, arcade: { count: 0, onOpen: none }, wrapped: { onOpen: none } };
  eq(open(v4).slice(0, 8), ['Today', 'Tasks', 'Milestones', 'Shifts', 'Chat', 'Arcade', 'Season Wrapped', 'Parts'], '4.0, open');
  eq(folded(v4), open(v4), '4.0: folded, the same order');
  eq(folded({ four: true }), open({ four: true }), '4.0 with the Arcade off');
  // Without 4.0 the open sidebar ends with a list of channels: one Chat icon there.
  eq(folded({}), [...open({}).filter((x) => x !== 'general'), 'Chat'], 'without 4.0: Chat last, where the channels are');
  const css = readFileSync(new URL('../src/shell.css', import.meta.url), 'utf8');
  ok(/\.sb-rail-btn \{[^}]*flex: 0 1 40px; min-height: 30px;/.test(css), 'the icons shrink a little before the strip scrolls');
} finally {
  await server.close();
}
done();
