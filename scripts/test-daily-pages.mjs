// Fix batch E2: the logic behind the everyday pages (tasks to pick up, a parts row's words, checklists, the check-in's New day).
// Run: node scripts/test-daily-pages.mjs
import { checks } from './assert.mjs';
import { clearOf } from '../src/toast.js';
import { partLine } from '../src/parts.js';
import * as CL from '../functions/shared/checklists.js';
import * as K from '../functions/shared/tasks.js';

const { eq, ok, done } = checks();

// ---------- Tasks: some to pick up when you have none ----------
{
  const t = (id, x = {}) => ({ id, title: id, status: 'todo', assignees: [], ...x });
  const list = [
    t('mine', { assignees: ['Me'] }),
    t('free-late', { dueDate: '2026-12-20' }),
    t('free'),
    t('free-soon', { dueDate: '2026-12-10' }),
    t('done', { status: 'done' }),
    t('gone', { deletedAt: 5 }),
    t('theirs-soon', { assignees: ['Sam'], dueDate: '2026-12-01' }),
    t('theirs', { assignees: ['Sam'] }),
  ];
  eq(K.grabTasks(list, 'Me', 4).map((x) => x.id), ['free-soon', 'free-late', 'free', 'theirs-soon'], 'tasks nobody has first, soonest due first, then other people’s');
  eq(K.grabTasks(list, 'Me', 2).map((x) => x.id), ['free-soon', 'free-late'], 'only a few');
  eq(K.grabTasks([t('mine', { assignees: ['Me'] })], 'Me'), [], 'never your own');
}

// ---------- Parts: the second line of a row ----------
{
  eq(partLine({ vendor: 'Amazon', qty: 8, unitCost: 0.05 }), 'Amazon · 8 for $0.40', 'who sells it, how many, the total');
  eq(partLine({ vendor: 'goBILDA', qty: 1, unitCost: 39.99 }), 'goBILDA · $39.99', 'one: just its price');
  eq(partLine({ vendor: '', qty: 3, unitCost: 0 }), 'Qty 3', 'no store, no price yet');
  eq(partLine({ vendor: '', qty: 1, unitCost: 0 }), 'No price yet', 'nothing known: says so');
  eq(partLine({ vendor: 'REV', qty: 1000, unitCost: 1234.5 }), 'REV · 1,000 for $1,234,500.00', 'big numbers get commas');
  eq(partLine({ vendor: 'REV' }), 'REV', 'an old part with no numbers');
}

// ---------- Checklists: finished items at the bottom ----------
{
  const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  eq(CL.doneLast(items, new Set(['a', 'c'])).map((i) => i.id), ['b', 'd', 'a', 'c'], 'done ones go under the rest, each part in its order');
  eq(CL.doneLast(items, new Set()).map((i) => i.id), ['a', 'b', 'c', 'd'], 'nothing done: the list’s own order');
}

// ---------- the Undo message over a pop-up's bottom button ----------
{
  const at = { left: 40, right: 350, top: 770, bottom: 832 };
  const btn = (top, bottom, left = 16, right = 374) => ({ left, right, top, bottom });
  eq(clearOf(at, []), 0, 'no buttons: it stays at the bottom');
  eq(clearOf(at, [btn(400, 440)]), 0, 'a button further up: it stays');
  eq(clearOf(at, [btn(790, 828)]), 50, 'over the button at the bottom: 8 above it');
  eq(clearOf(at, [btn(790, 828), btn(730, 775)]), 110, 'two rows of buttons: above both');
  eq(clearOf(at, Array.from({ length: 12 }, (_, i) => btn(790 - i * 60, 828 - i * 60))) <= 170, true, 'a page of buttons: not chased to the top');
  eq(clearOf(at, [btn(790, 828, 360, 380)]), 0, 'a button beside it doesn’t count');
}

done();
