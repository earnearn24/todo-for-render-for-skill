// 터미널 todo 명령이 쓰는 '완료 시각(done_at)' 기록 확인
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteStore } from '../server.js';

test('완료하면 done_at이 남고, 완료를 취소하면 지워진다 (todo summary용)', async () => {
  const store = createSqliteStore(':memory:');
  const row = await store.add(null, 'v1:x:y:z', null, null);
  await store.setDone(null, row.id, true);
  const first = store.db.prepare('SELECT done_at FROM todos WHERE id = ?').get(row.id).done_at;
  assert.match(first, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  await store.setDone(null, row.id, true); // 다시 완료해도 처음 완료 시각 유지
  assert.equal(store.db.prepare('SELECT done_at FROM todos WHERE id = ?').get(row.id).done_at, first);
  await store.setDone(null, row.id, false);
  assert.equal(store.db.prepare('SELECT done_at FROM todos WHERE id = ?').get(row.id).done_at, null);
  store.close();
});
