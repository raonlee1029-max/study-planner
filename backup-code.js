// =========================================================
// backup-code.js — 백업 내용을 아주 짧은 글자 한 줄(백업 코드)로 줄이고, 다시 푸는 파일
//
// app.js가 쓰는 것은 두 개뿐이에요.
//   packBackup(백업 내용)  → 짧은 글자
//   unpackBackup(짧은 글자) → 백업 내용 (잘렸거나 한 글자라도 바뀌었으면 null)
//
// 줄이는 방법 (위에서부터 차례로)
//   1. 필요한 것만 담기: 'title' 같은 이름표, 길고 뜻 없는 id, 화면에 안 나오는 시각은 빼요.
//   2. 다음에 올 글자를 짐작하기: 잘 맞히는 글자일수록 자리를 적게 써요. (흔한 공부 낱말을 미리 익혀 둬요)
//   3. 한글·한자로 적기: 영어 글자 하나에는 6비트, 한글·한자 하나에는 15비트를 담을 수 있어요.
//
// ⚠️ 이 파일의 숫자, 낱말, 색, 순서를 하나라도 바꾸면 전에 복사해 둔 코드를 못 읽어요.
//    바꿔야 하면 지금 것을 남겨 두고 새 방식을 따로 만들어야 해요. (app.js의 방식 글자 'k'도 새로)
// ⚠️ 기기마다 결과가 똑같아야 해서 Math.exp, Math.log는 쓰지 않아요. (브라우저마다 끝자리가 달라요)
// =========================================================

const PACK_VERSION = 1;
const PACK_READING = '@reading'; // app.js의 READING과 같은 글자
// 자주 쓰는 색 12개는 번호로 적어요. (config.js의 색을 바꿔도 예전 코드를 읽을 수 있게 따로 적어 둬요)
const PACK_COLORS = ['#fab005', '#f76707', '#fa5252', '#e64980', '#ae3ec9', '#7048e8', '#1c7ed6', '#15aabf', '#37b24d', '#82c91e', '#8d6e63', '#868e96'];
// 미리 익혀 두는 낱말
const PACK_WORDS = [
  '국어', '문학', '독서와 작문', '화법과 언어', '수학', '공통수학', '대수', '미적분', '확률과 통계', '기하', '영어', '영어 독해와 작문',
  '한국사', '통합사회', '통합과학', '과학탐구', '물리학', '화학', '생명과학', '지구과학', '사회', '세계사', '한국지리', '생활과 윤리', '정보', '기술·가정', '한문', '일본어', '중국어', '음악', '미술', '체육',
  '문제집 10쪽 풀기', '문제 풀기', '오답 노트 정리', '오답 정리하기', '단어 외우기', '영단어 30개 외우기', '단어장 복습하기', '단어 시험 준비', '개념 정리하기', '개념 강의 듣기', '인강 1강 듣기', '인강 2강 복습',
  '교과서 읽기', '교과서 1단원 복습', '프린트 정리', '학습지 풀기', '모의고사 풀기', '모의고사 오답', '기출문제 풀기', '작품 분석하기', '지문 분석', '본문 해석하기', '본문 암기', '문법 정리', '듣기 평가 연습',
  '수행평가 준비', '수행평가 자료 조사', '발표 준비', '발표 대본 쓰기', '보고서 작성하기', '실험 보고서 쓰기', '독후감 쓰기', '소설 30쪽 읽기', '책 읽기', '글쓰기', '숙제하기', '학원 숙제', '과제 제출하기',
  '예습하기', '복습하기', '공식 외우기', '필기 정리', '노트 필기 다시 보기', '중간고사 대비', '기말고사', '중간고사', '수능', '6월 모의평가', '시험 범위 확인', '1회 풀고 채점하기', '틀린 문제 다시 풀기', '2단원까지', '1~3번', 'p.10~15',
];

// ---------------------------------------------------------
// 1. 0과 1을 아주 촘촘하게 적기 (산술 부호화)
//    '1이 나올 짐작'이 잘 맞을수록 거의 자리를 쓰지 않아요.
//    encode와 decode가 똑같은 순서로 똑같이 짐작해야 해서, 두 일을 한 함수(bit)가 같이 해요.
// ---------------------------------------------------------
// bytes가 없으면 적기, 있으면 읽기
function createBitCoder(bytes) {
  const out = [];
  let low = 0;
  let high = 0xffffffff;
  let pos = 0;
  let value = 0;
  const readByte = () => (pos < bytes.length ? bytes[pos] : 0) + 0 * pos++;
  if (bytes) for (let i = 0; i < 4; i++) value = value * 256 + readByte();

  return {
    isReading: Boolean(bytes),
    // p: 1이 나올 짐작 (0~1). 적을 때는 b를 적고, 읽을 때는 읽은 값을 돌려줘요.
    bit(b, p) {
      const share = Math.min(65535, Math.max(1, Math.floor(p * 65536)));
      const mid = low + Math.floor(((high - low) * share) / 65536);
      const result = bytes ? (value <= mid ? 1 : 0) : b;
      if (result) high = mid;
      else low = mid + 1;
      while (Math.floor(low / 0x1000000) === Math.floor(high / 0x1000000)) {
        const top = Math.floor(low / 0x1000000) * 0x1000000;
        if (!bytes) out.push(top / 0x1000000);
        else value = (value - top) * 256 + readByte();
        low = (low - top) * 256;
        high = (high - top) * 256 + 255;
      }
      return result;
    },
    // 다 적은 뒤: 마지막 자리를 채워서 바이트 목록으로
    finish() {
      if (low > 0) out.push(Math.floor(low / 0x1000000) + 1);
      while (out[out.length - 1] === 0) out.pop(); // 끝의 0은 읽을 때 저절로 채워져요
      return out;
    },
  };
}

// ---------------------------------------------------------
// 2. 숫자와 글 적기
// ---------------------------------------------------------
// 0~1의 짐작 ↔ 더하기 좋은 점수 (로지스틱 함수. 곱하기와 나누기만 써서 모든 기기에서 똑같아요)
function squash(x) {
  let e = 1 - Math.min(12, Math.max(-12, x)) / 1024;
  for (let i = 0; i < 10; i++) e *= e;
  return 1 / (1 + e);
}

const STRETCH_TABLE = (() => {
  const table = new Float64Array(4096);
  let next = 0;
  for (let i = -3072; i <= 3072; i++) {
    const end = Math.floor(squash(i / 256) * 4096);
    while (next <= end && next < 4096) table[next++] = i / 256;
  }
  while (next < 4096) table[next++] = 12;
  return table;
})();

const TEXT_MODELS = 9; // 짐작하는 방법의 수
const TEXT_SLOT_BITS = 22;

function createPacker(bytes) {
  const coder = createBitCoder(bytes);
  const counts = new Map(); // 숫자용 짐작: 이름 → [1이 나온 짐작, 본 횟수]

  // 이름(key)이 같은 자리끼리 지금까지 나온 0과 1을 세어 짐작해요.
  function smartBit(key, b) {
    let c = counts.get(key);
    if (!c) counts.set(key, (c = [0.5, 0]));
    const result = coder.bit(b, c[0]);
    c[1] = Math.min(c[1] + 1, 30);
    c[0] += ((result ? 1 : 0) - c[0]) / (c[1] + 1);
    return result;
  }

  const flag = (key, value) => smartBit(key, value ? 1 : 0) === 1;

  // 0 ~ count-1 중 하나
  function pick(key, value, count) {
    let node = 1;
    let result = 0;
    for (let size = 1; size < count; size *= 2) {
      const b = smartBit(`${key}/${node}`, Math.floor(value / size) % 2);
      result += b * size;
      node = node * 2 + b;
    }
    return result;
  }

  // 0 이상의 정수 (작을수록 짧아요): 자릿수를 먼저 적고 나머지 자리를 적어요.
  function number(key, value) {
    let digits = 0;
    if (!coder.isReading) while (2 ** (digits + 1) <= value + 1) digits++;
    let n = 0;
    while (smartBit(`${key}#${n}`, n < digits ? 1 : 0)) n++;
    let result = 1;
    for (let i = n - 1; i >= 0; i--) {
      const b = Math.floor((value + 1) / 2 ** i) % 2;
      result = result * 2 + (result < 512 ? smartBit(`${key}=${result}`, b) : coder.bit(b, 0.5));
    }
    return result - 1;
  }

  // 음수도 되는 정수
  function signed(key, value) {
    const isMinus = flag(`${key}-`, value < 0);
    const size = number(key, isMinus ? -value - 1 : value);
    return isMinus ? -size - 1 : size;
  }

  // 글: 앞에 나온 글자들을 여러 방법으로 보고 다음 글자를 짐작한 뒤, 잘 맞히는 방법의 말을 더 많이 들어요.
  const slotP = new Float32Array(2 ** TEXT_SLOT_BITS).fill(0.5);
  const slotN = new Uint8Array(2 ** TEXT_SLOT_BITS);
  const weights = new Map();
  const slots = new Int32Array(TEXT_MODELS);
  const inputs = new Float64Array(TEXT_MODELS);
  const hashes = new Int32Array(TEXT_MODELS);
  let isTraining = false; // 낱말을 미리 익히는 중 (적거나 읽지 않고 짐작만 고쳐요)

  function textBit(b, node, weightKey) {
    let w = weights.get(weightKey);
    if (!w) weights.set(weightKey, (w = new Float64Array(TEXT_MODELS).fill(0.3)));
    let sum = 0;
    for (let i = 0; i < TEXT_MODELS; i++) {
      let h = Math.imul(hashes[i] ^ Math.imul(node, 0x2f0b4c47), 0x5bd1e995);
      h = Math.imul(h ^ (h >>> 15), 0x27d4eb2d);
      const slot = (h ^ (h >>> 13)) >>> (32 - TEXT_SLOT_BITS);
      slots[i] = slot;
      const n = slotN[slot];
      inputs[i] = n === 0 ? 0 : STRETCH_TABLE[Math.floor(slotP[slot] * 4095.99)] * (n / (n + 0.1));
      sum += inputs[i] * w[i];
    }
    const p = Math.min(0.9998, Math.max(0.0002, squash(sum)));
    const result = isTraining ? b : coder.bit(b, p);
    const miss = (result - p) * 0.01;
    for (let i = 0; i < TEXT_MODELS; i++) {
      w[i] += miss * inputs[i];
      const slot = slots[i];
      if (slotN[slot] < 30) slotN[slot]++;
      slotP[slot] += (result - slotP[slot]) / (slotN[slot] + 0.4);
    }
    return result;
  }

  // 글 하나. topic: 과목 번호처럼 글의 내용과 관계있는 숫자
  function text(value, kind, topic) {
    const symbols = coder.isReading && !isTraining ? null : textToSymbols(value);
    const read = [];
    let start = Math.imul(kind + 1, 0x3c6ef372);
    let whole = start;
    let word = start;
    let c1 = 0, c2 = 0, c3 = 0, c4 = 0, c5 = 0, c6 = 0;
    let raw = 0; // 특수한 글자의 남은 바이트 수
    for (;;) {
      // 지금 자리의 종류: 첫소리(또는 다른 글자) / 가운뎃소리 / 끝소리 / 특수 글자
      const place = raw ? 3 : c1 >= 128 && c1 < 160 ? 1 : c1 >= 160 && c1 < 192 ? 2 : 0;
      const mix = (n, a, b, c) => Math.imul(Math.imul(Math.imul(n * 8 + place + 1, 0x9e3779b1) ^ a, 0x85ebca6b) ^ b, 0xc2b2ae35) ^ c;
      hashes[0] = mix(0, 0, 0, 0);
      hashes[1] = mix(1, c1, 0, 0);
      hashes[2] = mix(2, c1 | (c2 << 8), 0, 0);
      hashes[3] = mix(3, c1 | (c2 << 8) | (c3 << 16), 0, 0);
      hashes[4] = mix(4, c1 | (c2 << 8) | (c3 << 16), c4, 0);
      hashes[5] = mix(5, c1 | (c2 << 8) | (c3 << 16), c4 | (c5 << 8) | (c6 << 16), 0);
      hashes[6] = mix(6, word, 0, 0);
      hashes[7] = mix(7, whole, 0, 0);
      hashes[8] = mix(8, topic, word, 0);

      const symbol = symbols ? symbols[read.length] : 0;
      let node = 1;
      for (let i = 7; i >= 0; i--) node = node * 2 + textBit((symbol >> i) & 1, node, place);
      const c = node - 256;
      if (c === 0 && !raw) break; // 글의 끝
      read.push(c);
      raw = raw ? raw - 1 : c === 255 ? 2 : 0;
      c6 = c5; c5 = c4; c4 = c3; c3 = c2; c2 = c1; c1 = c;
      whole = Math.imul(whole ^ c, 0x01000193) + 0x1b;
      word = c === 32 || c === 10 ? 0x55 : Math.imul(word ^ c, 0x01000193) + 0x1b;
    }
    return symbols ? value : symbolsToText(read);
  }

  isTraining = true;
  PACK_WORDS.forEach((wordText) => text(wordText, 0, 0));
  isTraining = false;

  return { isReading: coder.isReading, flag, pick, number, signed, text, finish: coder.finish };
}

// 글자를 0~255의 숫자로: 한글은 첫소리·가운뎃소리·끝소리로 나누면 다음을 짐작하기 쉬워요.
//   1~127 영어·숫자·기호 / 128~ 첫소리 / 160~ 가운뎃소리 / 192~ 끝소리 / 255 + 숫자 2개는 그 밖의 글자 / 0은 글의 끝
function textToSymbols(value) {
  const list = [];
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const hangul = code - 0xac00;
    if (code > 0 && code < 128) list.push(code);
    else if (hangul >= 0 && hangul < 11172) list.push(128 + Math.floor(hangul / 588), 160 + (Math.floor(hangul / 28) % 21), 192 + (hangul % 28));
    else list.push(255, code >> 8, code & 255);
  }
  list.push(0);
  return list;
}

function symbolsToText(list) {
  let value = '';
  for (let i = 0; i < list.length; i++) {
    if (list[i] < 128) value += String.fromCharCode(list[i]);
    else if (list[i] === 255) value += String.fromCharCode(list[i + 1] * 256 + list[i + 2]);
    else value += String.fromCharCode(0xac00 + (list[i] - 128) * 588 + (list[i + 1] - 160) * 28 + list[i + 2] - 192);
    if (list[i] >= 128) i += 2;
  }
  return value;
}

// ---------------------------------------------------------
// 3. 백업 내용에서 필요한 것만 차례로 적기 / 읽기
//    적을 때와 읽을 때 같은 함수를 지나가요. 적을 때는 준 값이 그대로 돌아오고, 읽을 때는 읽은 값이 나와요.
// ---------------------------------------------------------
const DAY_SECONDS = 86400;
const PACK_START_MINUTE = Date.UTC(2026, 0, 1) / 60000;

const dateToDay = (key) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8))) / 86400000;
const dayToDate = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 적기 전에: 화면에 보이는 순서대로 줄 세우기 (그러면 순서 번호를 따로 적지 않아도 돼요)
function sortForPack(data) {
  return {
    ...data,
    todos: [...data.todos].sort((a, b) => compareText(a.date, b.date) || a.order - b.order || a.createdAt - b.createdAt),
    sessions: [...data.sessions].sort((a, b) => compareText(a.date, b.date) || a.startedAt - b.startedAt)
      .map((item) => ({ ...item, pauses: item.pauses.filter((pause) => pause.to - pause.from >= 1000) })), // 1초도 안 되는 일시정지는 빼요
    ddays: [...data.ddays].sort((a, b) => (a.pinnedAt === null) - (b.pinnedAt === null) || a.pinnedAt - b.pinnedAt || a.createdAt - b.createdAt),
  };
}

function walkBackup(io, src) {
  // 목록: 개수를 적고 하나씩
  const list = (key, items, each) => {
    const result = [];
    const count = io.number(key, items && items.length);
    for (let i = 0; i < count; i++) result.push(each(items ? items[i] : null, i, result));
    return result;
  };

  const minute = PACK_START_MINUTE + io.signed('made', src && Math.floor(Date.parse(src.exportedAt) / 60000) - PACK_START_MINUTE);
  const madeAt = minute * 60000;
  const zone = 15 * io.signed('zone', src && Math.round(-new Date(src.exportedAt).getTimezoneOffset() / 15)); // 우리나라는 540분
  const today = Math.floor((minute + zone) / 1440);

  const set = src ? src.settings : {};
  const settings = {
    focusMinutes: io.flag('focus', set.focusMinutes === 25) ? 25 : io.number('minutes', set.focusMinutes),
    breakMinutes: io.flag('break', set.breakMinutes === 5) ? 5 : io.number('minutes', set.breakMinutes),
    timerMode: io.flag('mode', set.timerMode === 'pomodoro') ? 'pomodoro' : 'normal',
    statsView: io.flag('stats', set.statsView === 'today') ? 'today' : 'week',
    sessionView: io.flag('view', set.sessionView === 'graph') ? 'graph' : 'list',
  };

  const subjects = list('subjects', src && src.subjects, (s) => {
    const name = io.text(s && s.name, 0, 0);
    const index = io.pick('color', s && PACK_COLORS.indexOf(s.color) + 1, PACK_COLORS.length + 1);
    if (index > 0) return { name, color: PACK_COLORS[index - 1] };
    let hex = '#';
    for (let i = 1; i < 7; i++) hex += io.pick(`hex${i}`, s && parseInt(s.color[i], 16), 16).toString(16);
    return { name, color: hex };
  });

  // 과목은 번호로: 0 없음, 1 독서, 2부터 과목 목록, 마지막 번호는 목록에 없는(삭제한) 과목
  const names = [null, PACK_READING, ...subjects.map((s) => s.name)];
  const subject = (key, item) => {
    const index = item ? names.indexOf(item.subject) : 0;
    const picked = io.pick(`${key}${names.length > 63}`, index < 0 ? names.length : index, names.length > 63 ? names.length + 1 : 64);
    if (picked === names.length) names.push(io.text(item && item.subject, 0, 0));
    return names[picked];
  };
  const topicOf = (name) => names.indexOf(name);

  // 할 일
  const indexById = new Map(src ? src.todos.map((todo, i) => [todo.id, i]) : []);
  let day = today;
  const todos = list('todos', src && src.todos, (todo, i, before) => {
    const lastDay = day;
    day += i === 0 ? io.signed('firstDay', todo && dateToDay(todo.date) - day) : io.number('day', todo && dateToDay(todo.date) - day);
    const prev = i > 0 && day === lastDay ? before[i - 1] : null;
    const when = day < today ? 0 : day === today ? 1 : 2;
    const done = io.flag(`done${when}${prev ? prev.done : ''}`, todo && todo.done);

    // 지난 날 못 한 일을 오늘에 추가한 것: 원래 할 일의 번호. 내용이 같으면 내용은 적지 않아요.
    const origin = todo && todo.copiedFrom !== null && indexById.has(todo.copiedFrom) ? indexById.get(todo.copiedFrom) : null;
    const from = io.flag('copied', origin !== null) ? i + io.signed('copyFrom', origin - i) : null;
    const same = from !== null && from < i ? before[from] : null;
    const isSame = same !== null
      && io.flag('copySame', todo && todo.title === same.title && todo.memo === same.memo && todo.subject === same.subject);
    const target = isSame ? same.subject : subject('todoSubject', todo);
    return {
      id: createId(),
      date: dayToDate(day),
      subject: target,
      title: isSame ? same.title : io.text(todo && todo.title, 1, topicOf(target)),
      memo: isSame ? same.memo : io.flag('memo', todo && todo.memo !== '') ? io.text(todo && todo.memo, 2, topicOf(target)) : '',
      done,
      doneAt: null,
      order: prev ? prev.order + 1 : 0,
      createdAt: madeAt,
      copiedFrom: from,
    };
  });
  todos.forEach((todo) => { if (todo.copiedFrom !== null) todo.copiedFrom = todos[todo.copiedFrom].id; });

  // 공부 기록. 시각은 초까지만 적어요. (화면에는 분까지만 나와요)
  const gone = []; // 지운 할 일로 잰 기록: 할 일의 id와 이름
  const firstOfDay = new Map();
  const countOfDay = new Map();
  todos.forEach((todo, i) => {
    const key = dateToDay(todo.date);
    if (!firstOfDay.has(key)) firstOfDay.set(key, i);
    countOfDay.set(key, (countOfDay.get(key) || 0) + 1);
  });
  // 초: 딱 떨어지는 분인지 먼저 적어요.
  const seconds = (key, value) => {
    const minutes = io.number(`${key}m`, value === null ? 0 : Math.floor(value / 60));
    return minutes * 60 + (io.flag(`${key}0`, value % 60 === 0) ? 0 : io.pick(`${key}s`, value % 60, 60));
  };
  day = today;
  let lastEnd = 0;
  const sessions = list('sessions', src && src.sessions, (item, i) => {
    const lastDay = day;
    day += i === 0 ? io.signed('firstDay2', item && dateToDay(item.date) - day) : io.number('day2', item && dateToDay(item.date) - day);
    if (i === 0 || day !== lastDay) lastEnd = 0;

    // 무엇을 공부했는지: 0 할 일 없음, 1 그날의 할 일, 2 다른 날의 할 일, 3 지운 할 일
    const todoIndex = item && item.todoId !== null ? indexById.get(item.todoId) : undefined;
    const first = firstOfDay.get(day);
    const isToday = todoIndex !== undefined && first !== undefined && todoIndex >= first && todoIndex < first + countOfDay.get(day);
    const kind = io.pick('kind', !item || item.todoId === null ? 0 : isToday ? 1 : todoIndex !== undefined ? 2 : 3, 4);
    let target = { subject: null, todoId: null, todoTitle: null };
    if (kind === 1 || kind === 2) {
      const todo = todos[kind === 1 ? first + io.pick(`which${countOfDay.get(day)}`, todoIndex - first, countOfDay.get(day)) : io.number('other', todoIndex)];
      const isSame = io.flag('sameTodo', item && item.subject === todo.subject && item.todoTitle === todo.title);
      target = isSame
        ? { subject: todo.subject, todoId: todo.id, todoTitle: todo.title }
        : { subject: subject('subject', item), todoId: todo.id, todoTitle: io.text(item && item.todoTitle, 1, 0) };
    } else if (kind === 3) {
      const found = item ? gone.findIndex((g) => g.was === item.todoId && g.title === item.todoTitle) : 0;
      const index = io.number('gone', found < 0 ? gone.length : found);
      target.subject = subject('subject', item);
      if (index === gone.length) gone.push({ was: item && item.todoId, id: createId(), title: io.text(item && item.todoTitle, 1, topicOf(target.subject)) });
      target.todoId = gone[index].id;
      target.todoTitle = gone[index].title;
    } else target.subject = subject('subject', item);

    const base = day * DAY_SECONDS - zone * 60; // 그날 0시
    const startSec = item && Math.floor(item.startedAt / 1000);
    const isAfter = io.flag('after', item && startSec - base >= lastEnd);
    const start = isAfter
      ? lastEnd + seconds(lastEnd ? 'gap' : 'start', item && startSec - base - lastEnd)
      : io.signed('early', item && startSec - base);
    const studied = seconds('long', item && item.seconds);

    let at = 0;
    const pauses = list('pauses', item && item.pauses, (pause) => {
      const fromSec = pause && Math.floor(pause.from / 1000);
      const from = at + io.number('pauseFrom', pause && fromSec - at);
      at = from + io.number('pauseLong', pause && Math.floor((pause.to - pause.from) / 1000));
      return { from: from * 1000, to: at * 1000 };
    });
    const paused = pauses.reduce((sum, pause) => sum + pause.to - pause.from, 0) / 1000;
    const rest = io.number('rest', item && Math.floor(item.endedAt / 1000) - startSec - item.seconds - paused);
    const length = studied + paused + rest;
    lastEnd = Math.max(0, start + length);
    return {
      id: createId(),
      date: dayToDate(day),
      ...target,
      startedAt: (base + start) * 1000,
      endedAt: (base + start + length) * 1000,
      seconds: studied,
      pauses,
    };
  });

  const ddays = list('ddays', src && src.ddays, (dday, i) => {
    const target = subject('ddaySubject', dday);
    return {
      id: createId(),
      title: io.text(dday && dday.title, 1, topicOf(target)),
      date: dayToDate(today + io.signed('dday', dday && dateToDay(dday.date) - today)),
      subject: target,
      pinnedAt: io.flag('pin', dday && dday.pinnedAt !== null) ? madeAt + i : null,
      createdAt: madeAt + i,
    };
  });

  return { exportedAt: new Date(madeAt).toISOString(), subjects, todos, sessions, ddays, settings };
}

// ---------------------------------------------------------
// 4. 바이트 ↔ 한글·한자 (한 글자에 15비트)
//    한글 11172자 + 한자 20992자 + 드문 한자 604자 = 32768자
// ---------------------------------------------------------
const CODE_RANGES = [[0xac00, 11172], [0x4e00, 20992], [0x3400, 604]];

function valueToChar(value) {
  for (const [first, size] of CODE_RANGES) {
    if (value < size) return String.fromCharCode(first + value);
    value -= size;
  }
  return '';
}

// 코드에 쓰지 않는 글자면 -1
function charToValue(ch) {
  let before = 0;
  for (const [first, size] of CODE_RANGES) {
    const value = ch.charCodeAt(0) - first;
    if (value >= 0 && value < size) return before + value;
    before += size;
  }
  return -1;
}

// 검사 숫자 (30비트): 한 글자라도 바뀌거나 잘리면 달라져요.
function getCheckValue(values) {
  let h = 0x811c9dc5;
  values.forEach((value) => {
    h = Math.imul(h ^ value, 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x5bd1e995);
  });
  h = Math.imul(h ^ (h >>> 13) ^ values.length, 0xc2b2ae35);
  return (h ^ (h >>> 16)) & 0x3fffffff;
}

function packBackup(data) {
  const io = createPacker(null);
  io.number('version', PACK_VERSION);
  walkBackup(io, sortForPack(data));

  const values = [];
  let buffer = 0;
  let size = 0;
  io.finish().forEach((byte) => {
    buffer = buffer * 256 + byte;
    size += 8;
    if (size >= 15) {
      size -= 15;
      values.push(Math.floor(buffer / 2 ** size));
      buffer %= 2 ** size;
    }
  });
  if (size > 0) values.push(buffer * 2 ** (15 - size));
  const check = getCheckValue(values);
  return [check >> 15, check & 0x7fff, ...values].map(valueToChar).join('');
}

function unpackBackup(code) {
  const all = Array.from(code, charToValue);
  const values = all.slice(2);
  if (all.length < 3 || all.includes(-1) || getCheckValue(values) !== all[0] * 32768 + all[1]) return null;

  const bytes = [];
  let buffer = 0;
  let size = 0;
  values.forEach((value) => {
    buffer = buffer * 32768 + value;
    size += 15;
    while (size >= 8) {
      size -= 8;
      bytes.push(Math.floor(buffer / 2 ** size));
      buffer %= 2 ** size;
    }
  });
  const io = createPacker(bytes);
  if (io.number('version', 0) !== PACK_VERSION) return null;
  return walkBackup(io, null);
}
