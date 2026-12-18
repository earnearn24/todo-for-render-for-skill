#!/usr/bin/env node
// 할일접속 터미널 명령 (todo)
// 앱 코드는 그대로 두고, server.js의 저장소(createSqliteStore)와 암호화(makeCipher)를 그대로 불러 씁니다.
// 데이터는 웹앱과 같은 data/todo.db, 암호화 키도 같은 .env의 TODO_ENC_KEY를 씁니다.
//
// 쓰는 법
//   todo add "할 일" [YYYY-MM-DD] [HH:MM]   할 일 추가 (마감일·마감 시각은 선택)
//   todo list                               목록 (안 한 일 먼저, 마감 빠른 순)
//   todo done <번호>                         완료 처리
//   todo summary                            오늘 완료한 일 요약

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSqliteStore, makeCipher, isValidDate, MAX_TITLE } from '../server.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_PATH = path.join(ROOT, '.env');
const DB_PATH = path.join(ROOT, 'data', 'todo.db');

const USAGE = `쓰는 법:
  todo add "할 일" [YYYY-MM-DD] [HH:MM]   할 일 추가 (마감일·마감 시각은 선택)
  todo list                               목록 보기
  todo done <번호>                         완료 처리
  todo summary                            오늘 완료한 일 요약`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

// 오늘 날짜(내 컴퓨터 시간 기준) YYYY-MM-DD
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function openStore() {
  // 키가 없을 때 새로 만들면 기존 할 일을 못 읽게 되므로, 터미널 명령은 .env를 새로 만들지 않습니다.
  if (!fs.existsSync(ENV_PATH)) fail('.env 파일이 없습니다. 먼저 npm.cmd start로 앱을 한 번 실행해 주세요.');
  process.loadEnvFile(ENV_PATH);
  const cipher = makeCipher(Buffer.from(process.env.TODO_ENC_KEY ?? '', 'base64'));
  const store = createSqliteStore(DB_PATH);
  return { store, cipher };
}

function readTitle(cipher, row) {
  try {
    return cipher.decrypt(row.title_enc);
  } catch {
    return '(읽을 수 없음: 암호화 키가 다릅니다)';
  }
}

function formatRow(cipher, row) {
  const mark = row.done ? '[x]' : '[ ]';
  const due = row.due_date ? `  (마감 ${row.due_date}${row.due_time ? ' ' + row.due_time : ''})` : '';
  const late = !row.done && row.due_date && row.due_date < today() ? '  ← 마감 지남' : '';
  return `${String(row.id).padStart(3)}  ${mark} ${readTitle(cipher, row)}${due}${late}`;
}

async function main(argv) {
  const [command, ...args] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(USAGE);
    return;
  }
  if (!['add', 'list', 'done', 'summary'].includes(command)) fail(`모르는 명령입니다: ${command}\n\n${USAGE}`);

  const { store, cipher } = openStore();
  try {
    if (command === 'add') {
      // 웹앱 백엔드와 같은 규칙으로 검사합니다.
      const title = (args[0] ?? '').trim();
      if (!title || title.length > MAX_TITLE) fail(`할 일은 1~${MAX_TITLE}자로 적어 주세요.`);
      const dueDate = args[1] ?? null;
      if (dueDate !== null && !isValidDate(dueDate)) fail('마감일은 YYYY-MM-DD 형식이어야 합니다.');
      const dueTime = args[2] ?? null;
      if (dueTime !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) fail('마감 시각은 00:00~23:59 형식이어야 합니다.');
      const row = await store.add(null, cipher.encrypt(title), dueDate, dueTime);
      console.log(`추가했어요.\n${formatRow(cipher, row)}`);
    } else if (command === 'list') {
      const rows = await store.list(null);
      if (!rows.length) return console.log('할 일이 없어요. todo add "할 일"로 추가해 보세요.');
      rows.forEach((row) => console.log(formatRow(cipher, row)));
      const left = rows.filter((r) => !r.done).length;
      console.log(`\n남은 일 ${left}개 / 전체 ${rows.length}개`);
    } else if (command === 'done') {
      const id = args[0];
      if (!/^\d{1,15}$/.test(id ?? '')) fail('완료할 할 일의 번호를 적어 주세요. 예: todo done 3 (번호는 todo list에서 확인)');
      const row = await store.setDone(null, Number(id), true);
      if (!row) fail(`${id}번 할 일이 없어요. todo list로 번호를 확인해 주세요.`);
      console.log(`완료했어요.\n${formatRow(cipher, row)}`);
    } else if (command === 'summary') {
      // 완료 시각(done_at, UTC)을 내 컴퓨터 시간으로 바꿔 오늘 것만 고릅니다.
      const rows = store.db
        .prepare(
          `SELECT id, title_enc, due_date, due_time, done, done_at FROM todos
           WHERE done = 1 AND date(done_at, 'localtime') = date('now', 'localtime')
           ORDER BY done_at ASC`,
        )
        .all();
      const left = (await store.list(null)).filter((r) => !r.done).length;
      console.log(`오늘(${today()}) 완료 ${rows.length}개 · 남은 일 ${left}개`);
      rows.forEach((row) => {
        const time = new Date(row.done_at.replace(' ', 'T') + 'Z').toTimeString().slice(0, 5);
        console.log(`  ${time}  ${readTitle(cipher, row)}`);
      });
      if (!rows.length) console.log('  아직 오늘 완료한 일이 없어요.');
    }
  } finally {
    store.close();
  }
}

main(process.argv.slice(2)).catch((err) => fail(`실행하지 못했어요: ${err.message}`));
