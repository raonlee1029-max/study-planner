// =========================================================
// app.js — 스터디 플래너 화면을 그리고 버튼 동작을 처리하는 파일
//
// 섹션 번호 (나중에 기능을 덧붙일 때 알맞은 자리를 찾기 쉽게)
//   1. localStorage 도우미   2. 날짜 도우미 (2-1. 공휴일)
//   3. 과목 도우미 (3-1. 끌어서 순서 바꾸기, 3-2. 고르는 칸, 3-3. 창 바깥 클릭)
//   4. 화면 상태             5. 주간 보기
//   6. 과목 목록 (6-0. 과목 추가/수정/삭제 창, 6-1. D-day)
//   7. 할 일 목록 (7-1. 할 일 추가/수정 창, 7-1-1. 못 한 일 오늘에 추가하기, 7-2. 되돌리기와 안내 알림,
//      7-3. 공부 타이머, 7-4. 공부 기록, 7-5. 통계)
//   8. 백업 파일 (8-1. 백업 코드)
//   9. 날짜 선택과 주 이동 (9-1. 시계)
//   10. 라이트/다크 모드 (10-1. 단축키)   11. 시작하기
// =========================================================

// ---------------------------------------------------------
// 1. localStorage 도우미
//    브라우저 설정에 따라 저장소를 쓸 수 없을 때도 앱이 멈추지 않도록
//    try/catch로 감싸 둡니다.
//    ⚠️ 달력 앱(studentCalendar.*)과 저장 공간을 함께 쓸 수 있어요.
//       아래 studyPlanner.* 키만 쓰고, localStorage.clear()는 절대 쓰지 않아요.
// ---------------------------------------------------------
const STORAGE_KEYS = {
  theme: 'studyPlanner.theme', // 'light' 또는 'dark'
  subjects: 'studyPlanner.subjects', // 과목 목록 (JSON 문자열)
  todos: 'studyPlanner.todos', // 할 일 목록 (JSON 문자열)
  sessions: 'studyPlanner.sessions', // 공부 기록 (JSON 문자열)
  timer: 'studyPlanner.timer', // 진행 중인 타이머 (JSON 문자열, 타이머가 없으면 키도 없음)
  ddays: 'studyPlanner.ddays', // D-day 목록 (JSON 문자열)
  settings: 'studyPlanner.settings', // 타이머 설정: 뽀모도로 시간과 타이머 방식 (JSON 문자열)
};

function loadSetting(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

// 저장에 성공하면 true, 실패하면 false를 돌려줍니다.
function saveSetting(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

function removeSetting(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    // 저장소를 쓸 수 없는 환경이면 그냥 넘어가요.
  }
}

// 독서: 과목 목록에는 없지만, 할 일과 공부 기록의 subject 자리에 이 글자를 적어서 구분해요.
// (사용자가 '독서'라는 과목을 따로 만들어도 섞이지 않게 다른 글자를 써요. 화면에는 getSubjectName이 '독서'로 바꿔 보여 줘요)
const READING = '@reading';

// 과목 하나가 올바른 모양인지 검사하고 다듬기 (이름 + #RRGGBB 색). 틀리면 null
function normalizeSubject(raw) {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim() === READING) return null;
  if (typeof raw.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(raw.color)) return null;
  return { name: raw.name.trim().slice(0, 20), color: raw.color.toLowerCase() };
}

// 과목 목록 여러 개를 검사 (잘못된 것과 이름이 겹치는 것은 빼요)
function normalizeSubjectList(list) {
  const seen = new Set();
  return list.map(normalizeSubject).filter((s) => s && !seen.has(s.name) && seen.add(s.name));
}

// 저장된 과목 목록 불러오기 (없거나 망가져 있으면 빈 목록 = 과목 없이 시작)
function loadSubjects() {
  const raw = loadSetting(STORAGE_KEYS.subjects);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? normalizeSubjectList(data) : [];
  } catch (e) {
    return [];
  }
}

function saveSubjects() {
  const ok = saveSetting(STORAGE_KEYS.subjects, JSON.stringify(subjects));
  if (!ok) {
    alert('과목을 저장하지 못했어요. 브라우저의 저장소 설정(사이트 데이터 차단, 시크릿 모드 등)을 확인해 주세요.');
  }
}

// 할 일 하나가 올바른 모양인지 검사하고 앱이 쓰는 모양으로 다듬기. 날짜나 내용이 틀리면 null
// usedIds: 이미 쓴 id 모음 (겹치면 새로 만들어 줘요)
const TODO_TITLE_MAX = 100;
const TODO_MEMO_MAX = 1000;

function normalizeTodo(raw, usedIds) {
  if (!raw || typeof raw !== 'object' || !isValidDateKey(raw.date)) return null;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;

  let id = typeof raw.id === 'string' && raw.id ? raw.id : createId();
  while (usedIds.has(id)) id = createId();
  usedIds.add(id);

  const done = raw.done === true;
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  return {
    id,
    date: raw.date,
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject.trim().slice(0, 20) : null,
    title: raw.title.trim().slice(0, TODO_TITLE_MAX),
    memo: typeof raw.memo === 'string' ? raw.memo.trim().slice(0, TODO_MEMO_MAX) : '',
    done,
    doneAt: done && Number.isFinite(raw.doneAt) ? raw.doneAt : null,
    order: Number.isFinite(raw.order) ? raw.order : createdAt, // 순서가 없으면 만든 순서대로
    createdAt,
    // 지난 날 못 한 일을 오늘에 추가한 것이면 원래 할 일의 id (직접 추가했거나 예전 데이터면 null)
    copiedFrom: typeof raw.copiedFrom === 'string' && raw.copiedFrom ? raw.copiedFrom : null,
  };
}

function normalizeTodoList(list) {
  const usedIds = new Set();
  return list.map((raw) => normalizeTodo(raw, usedIds)).filter(Boolean);
}

// 저장된 할 일 불러오기 (없거나 망가져 있으면 빈 목록)
function loadTodos() {
  const raw = loadSetting(STORAGE_KEYS.todos);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? normalizeTodoList(data) : [];
  } catch (e) {
    return [];
  }
}

function saveTodos() {
  const ok = saveSetting(STORAGE_KEYS.todos, JSON.stringify(todos));
  if (!ok) {
    alert('할 일을 저장하지 못했어요. 브라우저의 저장소 설정(사이트 데이터 차단, 시크릿 모드 등)을 확인해 주세요.');
  }
}

// 공부 기록 하나가 올바른 모양인지 검사하고 다듬기. 날짜나 시간이 틀리면 null
//   seconds: 일시정지를 뺀 실제 공부 시간(초), startedAt·endedAt: 시작·끝 시각(ms)
//   todoTitle: 할 일을 나중에 지워도 무엇을 공부했는지 알 수 있게 이름도 함께 적어 둬요.
//   pauses: 일시정지한 구간들. 그래프에서 비워 그려요. (예전 기록에는 없어서 빈 목록이 돼요)
const MIN_SESSION_SECONDS = 60; // 1분 미만은 기록하지 않아요

function normalizeSession(raw, usedIds) {
  if (!raw || typeof raw !== 'object' || !isValidDateKey(raw.date)) return null;
  if (!Number.isFinite(raw.seconds) || raw.seconds < MIN_SESSION_SECONDS || !Number.isFinite(raw.startedAt)) return null;

  let id = typeof raw.id === 'string' && raw.id ? raw.id : createId();
  while (usedIds.has(id)) id = createId();
  usedIds.add(id);

  const seconds = Math.floor(raw.seconds);
  const earliestEnd = raw.startedAt + seconds * 1000; // 끝 시각은 적어도 공부한 시간만큼 뒤여야 해요
  const endedAt = Number.isFinite(raw.endedAt) ? Math.max(raw.endedAt, earliestEnd) : earliestEnd;
  return {
    id,
    date: raw.date,
    ...normalizeStudyTarget(raw),
    startedAt: raw.startedAt,
    endedAt,
    seconds,
    pauses: normalizePauses(raw.pauses, endedAt - raw.startedAt),
  };
}

// 일시정지한 구간 목록 검사: [{ from, to }] (시작한 뒤 몇 ms째부터 몇 ms째까지)
// 시각이 아니라 '시작한 뒤 얼마'로 적어서, 기록의 시작 시각을 고쳐도 그대로 쓸 수 있어요.
function normalizePauses(list, lengthMs = Infinity) {
  if (!Array.isArray(list)) return [];
  let lastEnd = 0;
  return list.filter((pause) => {
    const isOk = pause && Number.isFinite(pause.from) && Number.isFinite(pause.to)
      && pause.from >= lastEnd && pause.to > pause.from && pause.to <= lengthMs;
    if (isOk) lastEnd = pause.to;
    return isOk;
  }).map(({ from, to }) => ({ from, to }));
}

function sumPauses(pauses) {
  return pauses.reduce((sum, pause) => sum + pause.to - pause.from, 0);
}

// 무엇을 공부하는지: 과목(없으면 null), 할 일의 id와 이름(할 일을 고르지 않았으면 null)
function normalizeStudyTarget(raw) {
  const hasTodo = typeof raw.todoId === 'string' && raw.todoId && typeof raw.todoTitle === 'string' && raw.todoTitle.trim();
  return {
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject.trim().slice(0, 20) : null,
    todoId: hasTodo ? raw.todoId : null,
    todoTitle: hasTodo ? raw.todoTitle.trim().slice(0, TODO_TITLE_MAX) : null,
  };
}

function normalizeSessionList(list) {
  const usedIds = new Set();
  return list.map((raw) => normalizeSession(raw, usedIds)).filter(Boolean);
}

function loadSessions() {
  const data = loadJson(STORAGE_KEYS.sessions);
  return Array.isArray(data) ? normalizeSessionList(data) : [];
}

function saveSessions() {
  if (!saveSetting(STORAGE_KEYS.sessions, JSON.stringify(sessions))) {
    alert('공부 기록을 저장하지 못했어요. 브라우저의 저장소 설정(사이트 데이터 차단, 시크릿 모드 등)을 확인해 주세요.');
  }
}

// D-day 하나가 올바른 모양인지 검사하고 다듬기. 날짜나 이름이 틀리면 null
//   pinnedAt: 맨 위에 고정한 시각 (고정하지 않았으면 null)
const DDAY_TITLE_MAX = 50;

function normalizeDday(raw, usedIds) {
  if (!raw || typeof raw !== 'object' || !isValidDateKey(raw.date)) return null;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;

  let id = typeof raw.id === 'string' && raw.id ? raw.id : createId();
  while (usedIds.has(id)) id = createId();
  usedIds.add(id);

  return {
    id,
    title: raw.title.trim().slice(0, DDAY_TITLE_MAX),
    date: raw.date,
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject.trim().slice(0, 20) : null,
    pinnedAt: Number.isFinite(raw.pinnedAt) ? raw.pinnedAt : null,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
  };
}

function normalizeDdayList(list) {
  const usedIds = new Set();
  return list.map((raw) => normalizeDday(raw, usedIds)).filter(Boolean);
}

function loadDdays() {
  const data = loadJson(STORAGE_KEYS.ddays);
  return Array.isArray(data) ? normalizeDdayList(data) : [];
}

function saveDdays() {
  if (!saveSetting(STORAGE_KEYS.ddays, JSON.stringify(ddays))) {
    alert('D-day를 저장하지 못했어요. 브라우저의 저장소 설정(사이트 데이터 차단, 시크릿 모드 등)을 확인해 주세요.');
  }
}
// 타이머 설정: 뽀모도로 집중·휴식 시간(분), 마지막에 고른 타이머 방식
const FOCUS_MINUTES_MAX = 180;
const BREAK_MINUTES_MAX = 60;

function isMinutes(value, max) {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

function normalizeSettings(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  return {
    focusMinutes: isMinutes(data.focusMinutes, FOCUS_MINUTES_MAX) ? data.focusMinutes : DEFAULT_FOCUS_MINUTES,
    breakMinutes: isMinutes(data.breakMinutes, BREAK_MINUTES_MAX) ? data.breakMinutes : DEFAULT_BREAK_MINUTES,
    timerMode: data.timerMode === 'pomodoro' ? 'pomodoro' : 'normal',
    statsView: data.statsView === 'today' ? 'today' : 'week', // 통계에서 마지막에 고른 탭
    sessionView: data.sessionView === 'graph' ? 'graph' : 'list', // 공부 기록에서 마지막에 고른 탭
  };
}

function saveSettings() {
  saveSetting(STORAGE_KEYS.settings, JSON.stringify(settings));
}

// 진행 중인 타이머 검사. 틀리면 null (= 타이머 없음)
//   id: 이 집중(또는 휴식)의 이름표. 기록의 id로도 써서, 두 탭이 동시에 저장해도 기록이 하나만 남아요.
//   mode: 'normal'(일반) / 'pomodoro',  phase: 'focus'(공부) / 'break'(휴식)
//   startedAt: 시작 시각, pausedAt: 일시정지한 시각(아니면 null), pausedMs: 지금까지 일시정지한 시간의 합
//   pauses: 일시정지했다가 다시 시작한 구간들 (공부 기록의 pauses가 돼요)
//   targetMs: 뽀모도로에서 정한 시간(일반은 null), isDone: 정한 시간이 끝나 버튼을 기다리는 중
function normalizeTimer(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  if (!Number.isFinite(raw.startedAt)) return null;
  const isPomodoro = raw.mode === 'pomodoro';
  if (isPomodoro && !(raw.targetMs > 0)) return null;
  return {
    id: raw.id,
    mode: isPomodoro ? 'pomodoro' : 'normal',
    phase: isPomodoro && raw.phase === 'break' ? 'break' : 'focus',
    ...normalizeStudyTarget(raw),
    startedAt: raw.startedAt,
    pausedAt: Number.isFinite(raw.pausedAt) ? raw.pausedAt : null,
    pausedMs: raw.pausedMs > 0 ? raw.pausedMs : 0,
    pauses: normalizePauses(raw.pauses),
    targetMs: isPomodoro ? raw.targetMs : null,
    isDone: isPomodoro && raw.isDone === true,
  };
}

function loadTimer() {
  return normalizeTimer(loadJson(STORAGE_KEYS.timer));
}

// 저장된 JSON 글자를 읽어서 값으로 (없거나 망가져 있으면 null)
function loadJson(key) {
  try {
    return JSON.parse(loadSetting(key));
  } catch (e) {
    return null;
  }
}

// 겹치지 않는 id 만들기
function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------------------------------------------------------
// 2. 날짜 도우미
// ---------------------------------------------------------

// 플래너에서 쓸 수 있는 연도 범위 (연·월 입력칸의 범위와 같아요)
const YEAR_MIN = 1900;
const YEAR_MAX = 2100;

// 진짜 있는 날짜인지 검사 ('2026-13-45'처럼 모양만 맞는 날짜도 걸러내요)
function isValidDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const year = Number(key.slice(0, 4));
  return year >= YEAR_MIN && year <= YEAR_MAX && toDateKey(parseDateKey(key)) === key;
}

const WEEKDAY_NAMES = '일월화수목금토';

// Date 객체를 'YYYY-MM-DD' 문자열로 바꿉니다. (예: 2026-10-29)
// 이 형식은 문자열끼리 크기 비교를 해도 날짜 순서와 같아서 편리합니다.
function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 'YYYY-MM-DD' 문자열을 Date 객체로 바꿉니다.
function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// '2026-10-29' → '2026년 10월 29일 (목)'
function formatDateLabel(key) {
  const d = parseDateKey(key);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY_NAMES[d.getDay()]})`;
}

// '2026-10-29' → '10월 29일 (목)' (올해가 아니면 앞에 연도도 붙여요)
function formatShortDate(key) {
  const d = parseDateKey(key);
  const yearPart = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}년 `;
  return `${yearPart}${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY_NAMES[d.getDay()]})`;
}

// 오늘 날짜 문자열
function getTodayKey() {
  return toDateKey(new Date());
}

// 오늘부터 그 날짜까지 며칠 남았는지 (지난 날짜면 음수)
function getDaysUntil(dateKey) {
  const ONE_DAY = 24 * 60 * 60 * 1000;
  // Math.round: 서머타임이 있는 지역에서도 하루가 23/25시간이 되는 오차를 없애 줘요.
  return Math.round((parseDateKey(dateKey) - parseDateKey(getTodayKey())) / ONE_DAY);
}

// 남은 날 수 → 'D-5' / 'D-DAY' / 'D+3'
function formatDday(days) {
  if (days > 0) return `D-${days}`;
  if (days === 0) return 'D-DAY';
  return `D+${-days}`;
}
// 날짜를 며칠 옮기기 (예: 7이면 다음 주 같은 요일, -1이면 전날)
function shiftDateKey(dateKey, days) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

// 그 날짜가 들어 있는 주의 일요일 (주간 보기의 첫 칸)
function getWeekStart(dateKey) {
  return shiftDateKey(dateKey, -parseDateKey(dateKey).getDay());
}

// 공부 시간(초) → '45분', '2시간', '2시간 30분' (1분이 안 되는 나머지는 버려요)
function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

// 시각(ms) → '14:05'
function formatTime(ms) {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// ---------------------------------------------------------
// 2-1. 공휴일 찾기표 만들기
//    holidays.js의 HOLIDAYS에서 '올해 ± HOLIDAY_YEAR_RANGE년'만 골라
//    { '2026-10-03': ['개천절'], ... } 모양으로 바꿔 둡니다.
//    하루에 공휴일이 두 개일 수도 있어서(예: 추석 + 개천절) 이름을 배열로 모읍니다.
// ---------------------------------------------------------
function buildHolidayMap() {
  const map = {};
  const thisYear = new Date().getFullYear();

  for (let year = thisYear - HOLIDAY_YEAR_RANGE; year <= thisYear + HOLIDAY_YEAR_RANGE; year++) {
    const list = HOLIDAYS[year] || []; // 데이터가 없는 연도는 그냥 건너뜀
    list.forEach((holiday) => {
      if (!map[holiday.date]) map[holiday.date] = [];
      map[holiday.date].push(holiday.name);
    });
  }
  return map;
}

let holidayMap = buildHolidayMap();

// ---------------------------------------------------------
// 3. 과목 도우미
// ---------------------------------------------------------
const UNKNOWN_SUBJECT_COLOR = '#868e96'; // 과목이 없거나, 목록에 없는(삭제된) 과목의 색 (회색)

function getSubjectColor(subjectName) {
  if (subjectName === READING) return READING_COLOR;
  const subject = subjects.find((s) => s.name === subjectName);
  return subject ? subject.color : UNKNOWN_SUBJECT_COLOR;
}

// 화면에 보여 줄 과목 이름
function getSubjectName(subject) {
  if (subject === READING) return '독서';
  return subject || '과목 없음';
}

// 색칠된 막대 위의 글자색 고르기
// 노란색처럼 밝은 바탕엔 검은 글자, 파란색처럼 어두운 바탕엔 흰 글자가 잘 보여요.
// (밝기를 계산해서 두 글자색 중 더 또렷하게 보이는 쪽을 고릅니다)
const BAR_TEXT_DARK = '#1f2937';
const BAR_TEXT_LIGHT = '#ffffff';

function getLuminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getBarTextColor(backgroundHex) {
  const bg = getLuminance(backgroundHex);
  const contrastWithWhite = 1.05 / (bg + 0.05);
  const contrastWithDark = (bg + 0.05) / (getLuminance(BAR_TEXT_DARK) + 0.05);
  return contrastWithWhite >= contrastWithDark ? BAR_TEXT_LIGHT : BAR_TEXT_DARK;
}

// 과목 색 동그라미를 만듭니다. 색은 CSS 변수 --event-color로 넘겨요.
function createSubjectDot(color) {
  const dot = document.createElement('span');
  dot.className = 'marker marker-dot';
  dot.style.setProperty('--event-color', color);
  dot.setAttribute('aria-hidden', 'true');
  return dot;
}

// 이름 앞에 붙는 표시: 과목이면 색 동그라미, 독서면 책 아이콘
function createSubjectMark(subject) {
  if (subject !== READING) return createSubjectDot(getSubjectColor(subject));
  const icon = createBookIcon();
  icon.classList.add('marker-book'); // 색은 style.css에 있어요
  return icon;
}

// ---------------------------------------------------------
// 3-1. 끌어서 순서 바꾸기 (과목 목록, 할 일 목록에서 함께 사용)
//    목록의 각 줄(li)에 data-key(이름표)와 손잡이(⋮⋮ 버튼)를 붙여 두면,
//    손잡이를 누른 채 위아래로 끌어서 순서를 바꿀 수 있어요.
//    마우스·손가락(터치) 모두 되고, 손잡이에서 키보드 ↑ ↓ 로도 옮길 수 있어요.
// ---------------------------------------------------------
const GRIP_ICON =
  '<svg viewBox="0 0 12 16" aria-hidden="true">' +
  '<circle cx="3" cy="3" r="1.5"/><circle cx="9" cy="3" r="1.5"/>' +
  '<circle cx="3" cy="8" r="1.5"/><circle cx="9" cy="8" r="1.5"/>' +
  '<circle cx="3" cy="13" r="1.5"/><circle cx="9" cy="13" r="1.5"/></svg>';

function createDragHandle(label) {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'drag-handle';
  handle.innerHTML = GRIP_ICON;
  handle.setAttribute('aria-label', `${label} 순서 바꾸기 (위아래 화살표 키)`);
  handle.title = '끌어서 순서 바꾸기';
  return handle;
}

function getListOrder(list) {
  return [...list.children].map((li) => li.dataset.key);
}

// 움직이는 연출 시간 (운영체제에서 '애니메이션 줄이기'를 켰으면 0 = 연출 없음)
const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
function getMotionMs() {
  return reduceMotionQuery.matches ? 0 : 200;
}

// 다른 줄들이 자리를 비켜 줄 때 '툭' 하고 바뀌지 않고 부드럽게 미끄러지게 하는 연출
// (줄 순서를 바꾸기 전 위치를 기억해 두었다가, 바꾼 뒤 원래 위치에서 새 위치로 움직여 보여 줘요)
function animateSiblings(items, beforeTops) {
  const ms = getMotionMs();
  items.forEach((li) => {
    const delta = beforeTops.get(li) - li.offsetTop;
    if (!delta || !ms) return;
    // 원래 자리(delta만큼 떨어진 곳)에서 시작해 새 자리(0)로 미끄러지는 애니메이션
    li.animate(
      [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
      { duration: ms, easing: 'ease' }
    );
  });
}

// list: 순서를 바꿀 목록(ul), onChange: 순서가 바뀌면 새 이름표 배열을 받아 저장하는 함수
function makeSortable(list, onChange) {
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || e.button !== 0) return; // 왼쪽 버튼(또는 손가락)만
    e.preventDefault();

    const item = handle.closest('li');
    const startOrder = getListOrder(list).join('\n');

    // 잡은 순간의 위치를 기억해 둬요.
    //   grabOffset: 줄의 윗변에서 손가락까지 거리 (줄이 손가락을 그대로 따라오게)
    //   startTop/startOffsetTop: 화면 기준 위치와 목록 안 위치 (줄이 다른 자리로 옮겨 가도 계산하려고)
    const startTop = item.getBoundingClientRect().top;
    const startOffsetTop = item.offsetTop;
    const grabOffset = e.clientY - startTop;
    let pointerY = e.clientY;

    // 들어올리기: 살짝 커지고 그림자가 생겨요 (CSS의 li.dragging)
    item.classList.add('dragging');
    document.body.classList.add('is-dragging');

    // 잡은 줄을 손가락 위치에 맞춰 위아래로 옮겨 그려요.
    const followPointer = () => {
      const layoutTop = startTop + (item.offsetTop - startOffsetTop); // 지금 자리(줄 순서 기준)의 화면 위치
      item.style.translate = `0 ${pointerY - grabOffset - layoutTop}px`;
    };

    // 잡은 줄의 가장자리가 다른 줄의 가운데를 넘어가면 그 줄과 자리를 바꿔요.
    //   아래로 끌 때: 잡은 줄의 아랫변이 아래 줄의 가운데를 넘으면
    //   위로 끌 때: 잡은 줄의 윗변이 위 줄의 가운데를 넘으면
    const onMove = (ev) => {
      pointerY = ev.clientY;
      const all = [...list.children];
      const myIndex = all.indexOf(item);
      const others = all.filter((li) => li !== item);
      const draggedTop = startOffsetTop + (pointerY - grabOffset - startTop); // 목록 안 기준 위치
      const draggedBottom = draggedTop + item.offsetHeight;

      // 잡은 줄보다 위에 있어야 할 줄이 몇 개인지 세요.
      const aboveCount = others.filter((li) => {
        const middle = li.offsetTop + li.offsetHeight / 2;
        const isAboveNow = all.indexOf(li) < myIndex;
        return isAboveNow ? draggedTop > middle : draggedBottom > middle;
      }).length;
      const next = others[aboveCount]; // 이 줄 바로 앞에 들어가요 (없으면 맨 끝)
      const needsMove = next ? item.nextElementSibling !== next : list.lastElementChild !== item;

      if (needsMove) {
        const beforeTops = new Map(others.map((li) => [li, li.offsetTop]));
        if (next) list.insertBefore(item, next);
        else list.appendChild(item);
        animateSiblings(others, beforeTops);
      }
      followPointer();
    };

    const onEnd = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onEnd);
      document.removeEventListener('pointercancel', onEnd);
      document.body.classList.remove('is-dragging');

      // 내려놓기: 손가락 위치에서 정해진 자리로 부드럽게 내려앉아요.
      const ms = getMotionMs();
      const from = item.style.translate || '0 0';
      item.style.translate = '';
      item.classList.remove('dragging'); // 커진 크기·그림자도 CSS 전환으로 부드럽게 원래대로
      if (ms) item.animate([{ translate: from }, { translate: '0 0' }], { duration: ms, easing: 'ease' });

      // 내려앉는 연출이 끝난 뒤에 저장하고 목록을 다시 그려요. (먼저 그리면 연출이 끊겨요)
      const order = getListOrder(list);
      setTimeout(() => {
        if (order.join('\n') !== startOrder) onChange(order);
      }, ms);
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
  });

  // 키보드: 손잡이에 초점이 있을 때 ↑ ↓ 로 한 칸씩 옮기기
  list.addEventListener('keydown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const item = handle.closest('li');
    const sibling = e.key === 'ArrowUp' ? item.previousElementSibling : item.nextElementSibling;
    if (!sibling) return;
    if (e.key === 'ArrowUp') list.insertBefore(item, sibling);
    else list.insertBefore(sibling, item);

    const key = item.dataset.key;
    onChange(getListOrder(list)); // 저장하면서 목록이 새로 그려져요
    // 새로 그려진 목록에서 같은 줄의 손잡이에 다시 초점을 맞춰 계속 옮길 수 있게
    const again = [...list.children].find((li) => li.dataset.key === key);
    if (again) again.querySelector('.drag-handle').focus();
  });
}

// ---------------------------------------------------------
// 3-2. 색이 보이는 고르는 칸 (과목, 공부할 할 일)
//    브라우저 기본 선택 상자는 목록에 색 동그라미를 넣을 수 없는 경우가 있어서 버튼과 목록으로 직접 만들었어요.
//    root: <div class="subject-picker"> 안에 <button>과 <ul>이 있는 묶음
//    getOptions(): 목록에 보여 줄 것들. { value, name, subject, note } 또는 소제목 { heading }
//    onPick(option): 사용자가 새로 골랐을 때 실행할 일
//    고른 것은 picker.selected에 통째로, 버튼의 value에는 그 이름표(value)가 들어 있어요.
// ---------------------------------------------------------
let openPicker = null; // 지금 목록이 펼쳐진 칸 (한 번에 하나만)
let pickerClosedByPress = false; // 방금 누른 것으로 목록을 닫았는지 (이때는 창까지 닫지 않아요)

function makePicker(root, getOptions, onPick) {
  const button = root.querySelector('button');
  const menu = root.querySelector('ul');
  const getItems = () => [...menu.querySelectorAll('.subject-option')];

  const picker = {
    root,
    selected: null,
    set(option) {
      picker.selected = option;
      button.value = option.value;
      button.replaceChildren(...createOptionLabel(option));
    },
    open() {
      if (openPicker) openPicker.close();
      const options = getOptions();
      menu.replaceChildren(
        ...options.map((option) => {
          const li = document.createElement('li');
          if (option.heading) {
            li.className = 'picker-heading';
            li.setAttribute('role', 'presentation');
            li.textContent = option.heading;
            return li;
          }
          li.className = 'subject-option';
          li.tabIndex = -1;
          li.dataset.value = option.value;
          li.setAttribute('role', 'option');
          li.setAttribute('aria-selected', option.value === button.value ? 'true' : 'false');
          li.append(...createOptionLabel(option));
          li.addEventListener('click', () => choose(option));
          return li;
        })
      );
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      openPicker = picker;
      menu.scrollIntoView({ block: 'nearest' }); // 낮은 화면에서 목록이 아래로 가려지지 않게
      const items = getItems();
      // 고른 것이 있으면 그 자리부터, '과목 없음'이면 맨 위부터 보여 줘요.
      const current = picker.selected.isNone ? null : items.find((li) => li.dataset.value === button.value);
      menu.scrollTop = 0;
      (current || items[0]).focus();
    },
    close() {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (openPicker === picker) openPicker = null;
    },
  };

  function choose(option) {
    picker.set(option);
    picker.close();
    button.focus();
    if (onPick) onPick(option);
  }

  button.addEventListener('click', () => (menu.hidden ? picker.open() : picker.close()));
  button.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    picker.open();
  });

  // 목록이 펼쳐져 있을 때의 키보드: ↑ ↓ Home End로 옮기고, Enter나 Space로 고르고, Esc로 목록만 닫아요.
  menu.addEventListener('keydown', (e) => {
    const items = getItems();
    const index = items.indexOf(document.activeElement);
    const last = items.length - 1;
    const targets = { ArrowDown: Math.min(index + 1, last), ArrowUp: Math.max(index - 1, 0), Home: 0, End: last };

    if (e.key in targets) {
      items[targets[e.key]].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (index >= 0) items[index].click();
    } else if (e.key === 'Escape') {
      picker.close();
      button.focus();
    } else {
      return;
    }
    e.preventDefault(); // 화면이 스크롤되거나, Esc로 창까지 닫히지 않게
  });

  // Tab으로 다른 칸에 가면 목록을 닫아요.
  root.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !root.contains(e.relatedTarget)) picker.close();
  });
  return picker;
}

// 목록 바깥을 누르면 목록을 닫아요.
document.addEventListener('pointerdown', (e) => {
  pickerClosedByPress = Boolean(openPicker && !openPicker.root.contains(e.target));
  if (pickerClosedByPress) openPicker.close();
}, true);

// [과목 색] [이름] [작은 설명]
function createOptionLabel({ name, subject, note }) {
  const text = document.createElement('span');
  text.className = 'subject-name';
  text.textContent = name;
  const parts = [createSubjectMark(subject), text];
  if (note) {
    const small = document.createElement('span');
    small.className = 'option-note';
    small.textContent = note;
    parts.push(small);
  }
  return parts;
}

// 과목 하나를 고르는 칸의 항목으로 ('' 또는 null = 과목 없음)
function createSubjectOption(name) {
  return { value: name || '', name: getSubjectName(name), subject: name || null, isNone: !name };
}

// 과목 목록: '과목 없음' + 과목들
// (고른 과목이 목록에 없으면(삭제된 과목) 그 이름도 넣어서, 다시 고를 수 있게 해요)
// withReading: 맨 아래에 '독서'도 넣을지 (할 일 창에서만)
function getSubjectOptions(selected, withReading = false) {
  const names = ['', ...subjects.map((s) => s.name)];
  if (withReading) names.push(READING);
  if (selected && !names.includes(selected)) names.push(selected);
  return names.map(createSubjectOption);
}

// 공부할 것(과목 또는 할 일)을 고르는 칸의 항목으로. target에는 기록에 저장할 값이 들어 있어요.
function createStudyOption(target) {
  const { subject, todoId, todoTitle } = target;
  if (todoId) return { value: `todo:${todoId}`, name: todoTitle, note: subject ? getSubjectName(subject) : '', subject, target: { subject, todoId, todoTitle } };
  return { ...createSubjectOption(subject), value: `subject:${subject || ''}`, target: { subject: subject || null, todoId: null, todoTitle: null } };
}

function getTodoTarget(todo) {
  return { subject: todo.subject, todoId: todo.id, todoTitle: todo.title };
}

// 공부 기록이나 타이머를 부르는 이름: 할 일 이름, 없으면 과목 이름
function getStudyName(target) {
  return target.todoTitle || getSubjectName(target.subject);
}

// 공부할 것 목록: 그날의 할 일(대부분 할 일을 재니까 맨 위) + 과목들과 독서. 지금 골라 둔 것이 목록에 없으면 맨 아래에 넣어요.
function getStudyOptions(dateKey, selected) {
  const subjectOptions = ['', ...subjects.map((s) => s.name), READING].map((name) => createStudyOption({ subject: name || null }));
  const todoOptions = getTodosOn(dateKey).map((todo) => createStudyOption(getTodoTarget(todo)));
  const all = [...todoOptions, ...subjectOptions];
  const options = [];
  if (todoOptions.length > 0) options.push({ heading: `${formatShortDate(dateKey)} 할 일` }, ...todoOptions);
  options.push({ heading: '과목' }, ...subjectOptions);
  if (selected && !all.some((o) => o.value === selected.value)) options.push({ heading: '지금 고른 것' }, selected);
  return options;
}

// ---------------------------------------------------------
// 3-3. 입력 창을 바깥 클릭으로 닫기 (할 일, 공부 기록, D-day 창에서 함께 사용)
//    바뀐 내용이 있으면 먼저 물어봐요. 누르기 시작한 곳과 뗀 곳이 모두 바깥일 때만 닫아요.
//    getValues(): 창에 적혀 있는 값들. 창을 열 때 돌려받은 remember()를 불러 처음 값을 기억해 둬요.
// ---------------------------------------------------------
function closeOnOutsideClick(dialog, getValues) {
  let firstValues = '';
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = !pickerClosedByPress && isOutsideDialog(dialog, e);
  });
  dialog.addEventListener('click', (e) => {
    const isOutside = pressedOutside && isOutsideDialog(dialog, e);
    pressedOutside = false;
    if (!isOutside) return;
    if (JSON.stringify(getValues()) !== firstValues && !confirm('작성 중인 내용이 사라져요. 창을 닫을까요?')) return;
    dialog.close();
  });
  return { remember: () => { firstValues = JSON.stringify(getValues()); } };
}

// ---------------------------------------------------------
// 4. 화면 상태
//    고른 날짜 하나만 기억하면, 보여 줄 주와 연·월도 거기서 정해져요.
// ---------------------------------------------------------
const state = {
  selectedKey: getTodayKey(), // 선택한 날 (처음엔 오늘)
};

let subjects = loadSubjects(); // 과목 목록 (화면에 보이는 순서 그대로)
let knownTodayKey = state.selectedKey; // 앱이 '오늘'로 알고 있는 날 (자정이 지났는지 refreshIfNewDay가 이것으로 알아채요)
let editingSubjectName = null; // 수정 중인 과목 이름 (새 과목이면 null)
let todos = loadTodos(); // 모든 날의 할 일
let addFormSubject = ''; // 지난번에 할 일을 추가할 때 고른 과목 이름 ('' = 과목 없음)
let editingTodoId = null; // 수정 중인 할 일의 id (새 할 일이면 null)
const expandedMemoIds = new Set(); // 펼쳐 둔 메모의 할 일 id (다른 날로 가면 다시 접혀요)
let sessions = loadSessions(); // 모든 날의 공부 기록
let editingSessionId = null; // 수정 중인 공부 기록의 id (새 기록이면 null)
let ddays = loadDdays(); // D-day 목록
let editingDdayId = null; // 수정 중인 D-day의 id (새 D-day면 null)
let settings = normalizeSettings(loadJson(STORAGE_KEYS.settings)); // 뽀모도로 시간, 타이머 방식, 통계 탭
let timer = loadTimer(); // 진행 중인 타이머 (없으면 null)
let timerTarget = { subject: null, todoId: null, todoTitle: null }; // 타이머를 시작하기 전에 골라 둔 과목·할 일
// 되돌릴 수 있는 가장 최근 일: { kind: UNDO_KINDS의 이름, item: 삭제 직전의 복사본(오늘에 추가한 것이면 { id }), timer }
let pendingUndo = null;
// 되돌리기 알림이 내려가는 중일 때의 애니메이션과 타이머 (그사이 또 삭제하면 취소하려고 기억해요)
let undoToastExit = null;

// 자주 쓰는 화면 요소를 미리 찾아 둡니다.
const els = {
  grid: document.getElementById('weekGrid'),
  yearInput: document.getElementById('yearInput'),
  monthInput: document.getElementById('monthInput'),
  prev: document.getElementById('prevWeek'),
  next: document.getElementById('nextWeek'),
  today: document.getElementById('todayBtn'),
  theme: document.getElementById('themeToggle'),
  now: document.getElementById('now'),
  todayDate: document.getElementById('todayDate'),
  clock: document.getElementById('clock'),
  clockHM: document.getElementById('clockHM'),
  clockSec: document.getElementById('clockSec'),
  // 할 일 목록
  todoDay: document.getElementById('todoDay'),
  todoHoliday: document.getElementById('todoHoliday'),
  todoCount: document.getElementById('todoCount'),
  todoProgress: document.getElementById('todoProgress'),
  todoProgressBar: document.getElementById('todoProgressBar'),
  todoList: document.getElementById('todoList'),
  todoEmpty: document.getElementById('todoEmpty'),
  addTodo: document.getElementById('addTodoBtn'),
  // 할 일 추가/수정 창
  todoDialog: document.getElementById('todoDialog'),
  todoForm: document.getElementById('todoForm'),
  todoDialogTitle: document.getElementById('todoDialogTitle'),
  formDate: document.getElementById('todoDate'),
  formSubject: document.getElementById('todoSubject'), // 과목 고르는 버튼
  subjectMenu: document.getElementById('subjectMenu'), // 버튼을 누르면 펼쳐지는 목록
  formTitle: document.getElementById('todoName'),
  formMemo: document.getElementById('todoMemo'),
  formError: document.getElementById('todoError'),
  formCancel: document.getElementById('todoCancel'),
  formSave: document.getElementById('todoSave'),
  // 아래에서 올라오는 알림: 삭제 되돌리기, 안내
  undoToast: document.getElementById('undoToast'),
  undoText: document.getElementById('undoText'),
  undoBtn: document.getElementById('undoBtn'),
  infoToast: document.getElementById('infoToast'),
  // 공부 타이머
  timerPanel: document.getElementById('timerPanel'),
  timerModes: document.getElementById('timerModes'),
  timerState: document.getElementById('timerState'),
  timerTime: document.getElementById('timerTime'),
  timerPicker: document.getElementById('timerPicker'),
  timerTarget: document.getElementById('timerTarget'),
  timerMain: document.getElementById('timerMainBtn'),
  timerFinish: document.getElementById('timerFinishBtn'),
  pomodoroTimes: document.getElementById('pomodoroTimes'),
  focusMinutes: document.getElementById('focusMinutes'),
  breakMinutes: document.getElementById('breakMinutes'),
  // 집중·휴식이 끝났을 때 화면 위쪽에 뜨는 알림
  timerAlert: document.getElementById('timerAlert'),
  timerAlertText: document.getElementById('timerAlertText'),
  timerAlertNext: document.getElementById('timerAlertNext'),
  timerAlertClose: document.getElementById('timerAlertClose'),
  // 3시간 넘게 잰 타이머를 끝낼 때 묻는 창
  longDialog: document.getElementById('longDialog'),
  longForm: document.getElementById('longForm'),
  longText: document.getElementById('longText'),
  longHours: document.getElementById('longHours'),
  longMinutes: document.getElementById('longMinutes'),
  longError: document.getElementById('longError'),
  longCancel: document.getElementById('longCancel'),
  // 공부 기록 목록
  sessionViews: document.getElementById('sessionViews'),
  sessionDay: document.getElementById('sessionDay'),
  sessionTotal: document.getElementById('sessionTotal'),
  sessionList: document.getElementById('sessionList'),
  sessionEmpty: document.getElementById('sessionEmpty'),
  addSession: document.getElementById('addSessionBtn'),
  sessionListView: document.getElementById('sessionListView'),
  sessionGraphView: document.getElementById('sessionGraphView'),
  hourChart: document.getElementById('hourChart'),
  hourNote: document.getElementById('hourNote'),
  // 통계
  statsViews: document.getElementById('statsViews'),
  statsRange: document.getElementById('statsRange'),
  statsTotal: document.getElementById('statsTotal'),
  statsCompare: document.getElementById('statsCompare'),
  statsRunning: document.getElementById('statsRunning'),
  statsRate: document.getElementById('statsRate'),
  statsRateNote: document.getElementById('statsRateNote'),
  statsReadingMark: document.getElementById('statsReadingMark'),
  statsReading: document.getElementById('statsReading'),
  statsReadingRunning: document.getElementById('statsReadingRunning'),
  statsReadingDays: document.getElementById('statsReadingDays'),
  statsSubjects: document.getElementById('statsSubjects'),
  statsSubjectEmpty: document.getElementById('statsSubjectEmpty'),
  statsWeekdays: document.getElementById('statsWeekdays'),
  statsDays: document.getElementById('statsDays'),
  statsRates: document.getElementById('statsRates'),
  // 공부 기록 추가/수정 창
  sessionDialog: document.getElementById('sessionDialog'),
  sessionForm: document.getElementById('sessionForm'),
  sessionDialogTitle: document.getElementById('sessionDialogTitle'),
  sessionDate: document.getElementById('sessionDate'),
  sessionPicker: document.getElementById('sessionPicker'),
  sessionStart: document.getElementById('sessionStart'),
  sessionHours: document.getElementById('sessionHours'),
  sessionMinutes: document.getElementById('sessionMinutes'),
  sessionError: document.getElementById('sessionError'),
  sessionCancel: document.getElementById('sessionCancel'),
  sessionSave: document.getElementById('sessionSave'),
  // D-day 목록과 추가/수정 창
  ddayList: document.getElementById('ddayList'),
  ddayEmpty: document.getElementById('ddayEmpty'),
  addDday: document.getElementById('addDdayBtn'),
  ddayDialog: document.getElementById('ddayDialog'),
  ddayForm: document.getElementById('ddayForm'),
  ddayDialogTitle: document.getElementById('ddayDialogTitle'),
  ddayName: document.getElementById('ddayName'),
  ddayDate: document.getElementById('ddayDate'),
  ddayError: document.getElementById('ddayError'),
  ddayDelete: document.getElementById('ddayDelete'),
  ddayCancel: document.getElementById('ddayCancel'),
  ddaySave: document.getElementById('ddaySave'),
  // 과목 목록
  subjectList: document.getElementById('subjectList'),
  subjectEmpty: document.getElementById('subjectEmpty'),
  addSubject: document.getElementById('addSubjectBtn'),
  // 과목 추가/수정 창
  subjectDialog: document.getElementById('subjectDialog'),
  subjectForm: document.getElementById('subjectForm'),
  subjectDialogTitle: document.getElementById('subjectDialogTitle'),
  subjectName: document.getElementById('subjectName'),
  subjectColor: document.getElementById('subjectColor'),
  subjectColorOptions: document.getElementById('subjectColorOptions'),
  subjectError: document.getElementById('subjectError'),
  subjectDelete: document.getElementById('subjectDelete'),
  subjectCancel: document.getElementById('subjectCancel'),
  // 백업 칸과 백업 코드 창
  copyCodeBtn: document.getElementById('copyCodeBtn'),
  pasteCodeBtn: document.getElementById('pasteCodeBtn'),
  exportBtn: document.getElementById('exportBtn'),
  importBtn: document.getElementById('importBtn'),
  importFile: document.getElementById('importFile'),
  codeDialog: document.getElementById('codeDialog'),
  codeDialogTitle: document.getElementById('codeDialogTitle'),
  codeDialogHint: document.getElementById('codeDialogHint'),
  codeForm: document.getElementById('codeForm'),
  codeText: document.getElementById('codeText'),
  codeError: document.getElementById('codeError'),
  codeCancel: document.getElementById('codeCancel'),
  codeSubmit: document.getElementById('codeSubmit'),
  // 단축키 안내 창
  shortcutDialog: document.getElementById('shortcutDialog'),
  shortcutClose: document.getElementById('shortcutClose'),
};

// ---------------------------------------------------------
// 5. 주간 보기 그리기
// ---------------------------------------------------------
function renderWeek() {
  const todayKey = getTodayKey();

  // 연도·월 입력칸에는 선택한 날의 연·월을 넣어요. (한 주가 두 달에 걸쳐도 헷갈리지 않게)
  const selected = parseDateKey(state.selectedKey);
  els.yearInput.value = selected.getFullYear();
  els.monthInput.value = selected.getMonth() + 1;

  // 칸을 새로 그리면 키보드 초점이 사라지니, 칸에 초점이 있었는지 기억해 둬요.
  const hadFocus = els.grid.contains(document.activeElement);

  const weekStart = getWeekStart(state.selectedKey);
  const cells = [];
  for (let i = 0; i < 7; i++) {
    cells.push(createDayCell(shiftDateKey(weekStart, i), todayKey));
  }
  els.grid.replaceChildren(...cells);

  if (hadFocus) els.grid.querySelector('.selected').focus();
}

// 날짜 칸 하나 만들기
function createDayCell(key, todayKey) {
  const date = parseDateKey(key);
  const weekday = date.getDay();
  const holidayNames = holidayMap[key]; // 공휴일이 아니면 undefined
  const isSelected = key === state.selectedKey;

  const cell = document.createElement('div');
  cell.className = 'day';
  cell.dataset.date = key;
  // 키보드(Tab → Enter)로도 날짜를 누를 수 있게
  cell.tabIndex = 0;
  cell.setAttribute('role', 'button');
  cell.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

  if (weekday === 0) cell.classList.add('sun');
  if (weekday === 6) cell.classList.add('sat');
  if (holidayNames) cell.classList.add('holiday'); // 공휴일은 일요일처럼 빨간색
  if (key < todayKey) cell.classList.add('past');
  if (key === todayKey) cell.classList.add('today');
  if (isSelected) cell.classList.add('selected');

  // 칸 맨 윗줄: [날짜 숫자] [공휴일 이름]
  const top = document.createElement('div');
  top.className = 'day-top';

  // 매달 1일은 '1/1'처럼 달도 함께 적어서, 한 주 안에서 달이 바뀌는 곳을 알 수 있게 해요.
  const number = document.createElement('span');
  number.className = 'day-number';
  number.textContent = date.getDate() === 1 ? `${date.getMonth() + 1}/1` : date.getDate();
  top.appendChild(number);

  // 공휴일 이름은 날짜 오른쪽에 작게 (두 개면 "추석 · 개천절"처럼 이어서 표시)
  if (holidayNames) {
    const holidayText = holidayNames.join(' · ');
    const name = document.createElement('span');
    name.className = 'holiday-name';
    name.textContent = holidayText;
    name.title = holidayText; // 칸이 좁아 잘려도 마우스를 올리면 전체 이름이 보여요
    top.appendChild(name);
  }
  cell.appendChild(top);

  // 그날의 할 일 막대와 완료 개수
  const dayTodos = getTodosOn(key);
  const doneCount = dayTodos.filter((todo) => todo.done).length;
  const isComplete = dayTodos.length > 0 && doneCount === dayTodos.length;
  cell.classList.toggle('complete', isComplete); // 다 끝낸 날은 초록색 (style.css의 .day.complete)
  if (dayTodos.length > 0) cell.append(createDayBars(dayTodos), createDayFoot(doneCount, dayTodos.length));

  // 화면 읽기 프로그램을 위한 설명 (예: "12월 26일 토요일, 오늘")
  let label = `${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAY_NAMES[weekday]}요일`;
  if (holidayNames) label += `, ${holidayNames.join(', ')}`;
  if (key === todayKey) label += ', 오늘';
  if (dayTodos.length > 0) label += `, 할 일 ${dayTodos.length}개 중 ${doneCount}개 완료`;
  if (isComplete) label += ', 모두 완료';
  cell.setAttribute('aria-label', label);
  return cell;
}

const MAX_DAY_BARS = 5; // 날짜 칸 하나에 보여 줄 최대 막대 수 (늘리면 style.css의 .day 높이도 같이 늘려요)

// 할 일 막대들: 아래 목록과 같은 순서로 최대 5개
function createDayBars(dayTodos) {
  const box = document.createElement('div');
  box.className = 'day-bars';
  box.append(...dayTodos.slice(0, MAX_DAY_BARS).map(createTodoBar));
  return box;
}
// 할 일 막대 하나: 과목 색으로 칠한 끝이 둥근 막대 안에 내용 (완료한 일은 흐리게 + 취소선)
function createTodoBar(todo) {
  const color = getSubjectColor(todo.subject);
  const bar = document.createElement('div');
  bar.className = 'todo-bar';
  bar.classList.toggle('done', todo.done);
  bar.style.setProperty('--event-color', color);
  bar.style.color = getBarTextColor(color);
  if (todo.subject === READING) bar.appendChild(createBookIcon());
  bar.append(todo.title);
  // 칸이 좁아 잘려도 마우스를 올리면 전체 내용이 보여요 (예: "문학 · 작품 정리 (완료)")
  bar.title = `${todo.subject ? `${getSubjectName(todo.subject)} · ` : ''}${todo.title}${todo.done ? ' (완료)' : ''}`;
  return bar;
}

// 칸 맨 아랫줄: 왼쪽에 막대로 못 보여 준 할 일 "+N개", 오른쪽에 완료 개수 (예: 3/5). 다 끝낸 날은 style.css가 ✓를 붙여요.
function createDayFoot(doneCount, total) {
  const foot = document.createElement('div');
  foot.className = 'day-foot';
  if (total > MAX_DAY_BARS) {
    const more = document.createElement('span');
    more.className = 'more-todos';
    more.textContent = `+${total - MAX_DAY_BARS}개`;
    foot.appendChild(more);
  }
  const count = document.createElement('span');
  count.className = 'day-count';
  count.textContent = `${doneCount}/${total}`;
  count.title = `할 일 ${total}개 중 ${doneCount}개 완료`;
  foot.appendChild(count);
  return foot;
}
// ---------------------------------------------------------
// 6. 과목 목록 그리기
// ---------------------------------------------------------

// 과목마다 한 줄: [⋮⋮ 손잡이] [큰 동그라미(과목 색)] [과목 이름] [수정]
function renderSubjects() {
  els.subjectEmpty.hidden = subjects.length > 0;
  els.subjectList.replaceChildren(
    ...subjects.map((subject) => {
      const li = document.createElement('li');
      li.className = 'subject-row';
      li.dataset.key = subject.name; // 끌어서 순서 바꿀 때 쓰는 이름표

      const label = document.createElement('span');
      label.className = 'subject-name';
      label.textContent = subject.name;

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'small-btn subject-edit';
      editBtn.textContent = '수정';
      editBtn.setAttribute('aria-label', `${subject.name} 수정`);
      editBtn.addEventListener('click', () => openSubjectForm(subject));

      li.append(createDragHandle(subject.name), createSubjectDot(subject.color), label, editBtn);
      return li;
    })
  );
}

// 과목 목록에서 끌어서 순서를 바꿨을 때: 새 순서대로 저장
function reorderSubjects(names) {
  subjects = names.map((name) => subjects.find((s) => s.name === name));
  saveSubjects();
  renderSubjects();
}

// ---------------------------------------------------------
// 6-0. 과목 추가/수정/삭제 창
// ---------------------------------------------------------

// 색 견본 버튼 만들기 (config.js의 SUBJECT_COLOR_PRESETS)
function buildColorOptions() {
  els.subjectColorOptions.replaceChildren(
    ...SUBJECT_COLOR_PRESETS.map((color) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'color-swatch';
      swatch.dataset.color = color;
      swatch.style.setProperty('--swatch', color);
      swatch.setAttribute('aria-label', `색 ${color}`);
      swatch.addEventListener('click', () => {
        els.subjectColor.value = color;
        updateColorSelection();
      });
      return swatch;
    })
  );
}

// 지금 고른 색과 같은 견본에 표시(테두리)를 해 줘요.
function updateColorSelection() {
  const current = els.subjectColor.value.toLowerCase();
  els.subjectColorOptions.querySelectorAll('.color-swatch').forEach((swatch) => {
    swatch.setAttribute('aria-pressed', swatch.dataset.color === current ? 'true' : 'false');
  });
}

// subject가 있으면 수정, 없으면 새 과목 추가
function openSubjectForm(subject) {
  editingSubjectName = subject ? subject.name : null;
  els.subjectDialogTitle.textContent = subject ? '과목 수정' : '과목 추가';
  els.subjectError.textContent = '';
  els.subjectName.value = subject ? subject.name : '';
  els.subjectDelete.hidden = !subject; // 삭제 버튼은 수정할 때만

  // 새 과목은 아직 아무 과목도 쓰지 않는 색으로 미리 골라 둬요.
  const usedColors = subjects.map((s) => s.color);
  const freeColor = SUBJECT_COLOR_PRESETS.find((c) => !usedColors.includes(c)) || SUBJECT_COLOR_PRESETS[0];
  els.subjectColor.value = subject ? subject.color : freeColor;
  updateColorSelection();

  els.subjectDialog.showModal();
  els.subjectName.focus();
}

// 추가·수정·삭제가 끝나면 저장하고, 창을 닫고, 과목이 보이는 곳을 다시 그려요.
function finishSubjectChange() {
  saveSubjects();
  els.subjectDialog.close();
  renderSubjects();
  renderAll();
}

// 과목 이름을 바꾸면 그 과목으로 적은 할 일, 공부 기록, 진행 중인 타이머의 과목 이름도 같이 바꿔 줘요.
function renameSubjectEverywhere(oldName, newName) {
  // 다음에 추가할 때 미리 골라 둘 과목이면 새 이름으로 기억해요.
  if (addFormSubject === oldName) addFormSubject = newName;
  const targets = [...todos, ...sessions, ...ddays, timerTarget];
  if (timer) targets.push(timer);
  if (pendingUndo) targets.push(pendingUndo.item); // 되돌리기를 기다리는 것도 같이
  targets.forEach((item) => {
    if (item.subject === oldName) item.subject = newName;
  });
  saveTodos();
  saveSessions();
  saveDdays();
  saveTimer();
}

function handleSubjectSubmit(e) {
  e.preventDefault();
  const name = els.subjectName.value.trim();
  const color = els.subjectColor.value.toLowerCase();

  let error = '';
  if (!name) error = '과목 이름을 입력해 주세요.';
  else if (name === READING) error = '이 이름은 쓸 수 없어요.';
  else if (subjects.some((s) => s.name === name && s.name !== editingSubjectName)) {
    error = `'${name}' 과목이 이미 있어요.`;
  }
  if (error) {
    els.subjectError.textContent = error;
    return;
  }

  const target = subjects.find((s) => s.name === editingSubjectName);
  if (target) {
    if (name !== editingSubjectName) renameSubjectEverywhere(editingSubjectName, name);
    Object.assign(target, { name, color });
  } else {
    subjects.push({ name, color });
  }
  finishSubjectChange();
}

function deleteSubject() {
  const name = editingSubjectName;
  const todoCount = todos.filter((todo) => todo.subject === name).length;
  const sessionCount = sessions.filter((session) => session.subject === name).length;
  const left = [];
  if (todoCount > 0) left.push(`할 일 ${todoCount}개`);
  if (sessionCount > 0) left.push(`공부 기록 ${sessionCount}개`);
  const ddayCount = ddays.filter((dday) => dday.subject === name).length;
  if (ddayCount > 0) left.push(`D-day ${ddayCount}개`);
  let message = `'${name}' 과목을 삭제할까요?`;
  if (left.length > 0) message += `\n\n이 과목의 ${left.join('와 ')}는 지워지지 않고 회색으로 표시돼요.`;
  if (!confirm(message)) return;
  subjects = subjects.filter((s) => s.name !== name);
  finishSubjectChange();
}

// ---------------------------------------------------------
// 6-1. D-day 목록 (표시, 색, 순서는 달력 앱과 같아요)
// ---------------------------------------------------------
const DDAY_URGENT_DAYS = 7; // D-7(같은 요일 일주일 전)부터 D-DAY까지 빨간색

// D-day 목록 순서 (항상 이 순서예요)
//   1) 맨 위에 고정한 것: 먼저 고정한 순서 (날짜가 지나도 맨 위)
//   2) 아직 안 지난 것: 가까운 순서
//   3) 지난 것: 맨 아래, 최근에 지난 것 먼저 (D+1 → D+3 → D+10)
//   날짜가 같으면 만든 순서
function sortDdays(list) {
  const rank = (dday) => {
    if (dday.pinnedAt !== null) return [0, dday.pinnedAt];
    const days = getDaysUntil(dday.date);
    return days < 0 ? [2, -days] : [1, days];
  };
  return list
    .map((dday) => ({ dday, key: rank(dday) }))
    .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.dday.createdAt - b.dday.createdAt)
    .map((item) => item.dday);
}

function renderDdays() {
  // 목록을 새로 그리면 키보드 초점이 사라지니, 어느 버튼에 있었는지 기억했다가 돌려놓아요.
  const focused = els.ddayList.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = focused && focused.closest('li').dataset.key;

  els.ddayEmpty.hidden = ddays.length > 0;
  els.ddayList.replaceChildren(...sortDdays(ddays).map(createDdayItem));

  const li = focused && [...els.ddayList.children].find((item) => item.dataset.key === focusKey);
  if (li) li.querySelector(`.${focused.className}`).focus({ preventScroll: true });
}

// 한 줄: [D-5] [과목 색 · 이름 / 날짜 · 과목] [압정] [연필]
function createDdayItem(dday) {
  const days = getDaysUntil(dday.date);
  const isPinned = dday.pinnedAt !== null;
  const li = document.createElement('li');
  li.className = 'dday-item';
  li.dataset.key = dday.id;
  if (days < 0) li.classList.add('passed');
  else if (days <= DDAY_URGENT_DAYS) li.classList.add('urgent');

  // 누르면 그 날짜가 있는 주로 이동하는 버튼
  const goBtn = document.createElement('button');
  goBtn.type = 'button';
  goBtn.className = 'dday-go';
  goBtn.title = `${dday.title} · 이 날짜로 이동`;
  goBtn.addEventListener('click', () => selectDate(dday.date));

  const badge = document.createElement('span');
  badge.className = 'dday-badge';
  badge.textContent = formatDday(days);

  const body = document.createElement('span');
  body.className = 'dday-body';
  const title = document.createElement('span');
  title.className = 'dday-title';
  const titleText = document.createElement('span');
  titleText.className = 'dday-title-text';
  titleText.textContent = dday.title;
  title.append(createSubjectDot(getSubjectColor(dday.subject)), titleText);
  const date = document.createElement('span');
  date.className = 'dday-date';
  date.textContent = `${formatShortDate(dday.date)}${dday.subject ? ` · ${dday.subject}` : ''}`;
  body.append(title, date);
  goBtn.append(badge, body);

  const pinBtn = createDdayButton('dday-pin', isPinned ? '고정 해제' : '맨 위에 고정', createPinIcon(), dday, () => toggleDdayPin(dday.id));
  pinBtn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
  const editBtn = createDdayButton('dday-edit', '수정', createEditIcon(), dday, () => openDdayForm(dday.id));
  li.append(goBtn, pinBtn, editBtn);
  return li;
}

function createDdayButton(className, title, icon, dday, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.title = title;
  button.setAttribute('aria-label', `${dday.title} ${title}`);
  button.appendChild(icon);
  button.addEventListener('click', onClick);
  return button;
}

// 압정 모양 아이콘 (윤곽선 SVG, 고정하면 CSS에서 안을 채워요)
function createPinIcon() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  // 압정 머리와 몸통, 바늘
  ['M9 3h6l-1 6 3 3v2H7v-2l3-3z', 'M12 14v7'].forEach((d) => {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  });
  return svg;
}

// 맨 위에 고정 ↔ 해제 (고정한 시각을 저장해서 먼저 고정한 것이 위로 와요)
function toggleDdayPin(id) {
  const dday = ddays.find((d) => d.id === id);
  if (!dday) return;
  dday.pinnedAt = dday.pinnedAt === null ? Date.now() : null;
  saveDdays();
  renderDdays();
}

// --- D-day 추가/수정 창 (이름·날짜·과목) ---
const ddayPicker = makePicker(document.getElementById('ddayPicker'), () => getSubjectOptions(ddayPicker.selected.value));
const ddayDialogGuard = closeOnOutsideClick(els.ddayDialog, () =>
  [els.ddayName.value, els.ddayDate.value, ddayPicker.selected.value]);

// 창 열기. id가 null이면 새 D-day 추가, 있으면 그 D-day 수정
function openDdayForm(id) {
  const dday = ddays.find((d) => d.id === id);
  if (id !== null && !dday) return;
  editingDdayId = id;

  els.ddayDialogTitle.textContent = dday ? 'D-day 수정' : 'D-day 추가';
  els.ddaySave.textContent = dday ? '저장' : '추가';
  els.ddayDelete.hidden = !dday;
  els.ddayError.textContent = '';
  els.ddayName.value = dday ? dday.title : '';
  els.ddayDate.value = dday ? dday.date : state.selectedKey;
  ddayPicker.set(createSubjectOption(dday ? dday.subject : null));
  ddayPicker.close();
  ddayDialogGuard.remember();
  els.ddayDialog.showModal();
  els.ddayName.focus();
}

function handleDdaySubmit(e) {
  e.preventDefault();
  const title = els.ddayName.value.trim();
  const date = els.ddayDate.value;

  let error = '';
  if (!title) error = '이름을 입력해 주세요.';
  else if (!isValidDateKey(date)) error = '날짜를 선택해 주세요.';
  if (error) {
    els.ddayError.textContent = error;
    return;
  }

  els.ddayDialog.close();
  const fields = { title: title.slice(0, DDAY_TITLE_MAX), date, subject: ddayPicker.selected.value || null };
  if (editingDdayId === null) {
    ddays.push({ id: createId(), ...fields, pinnedAt: null, createdAt: Date.now() });
  } else {
    const dday = ddays.find((d) => d.id === editingDdayId);
    if (!dday) return; // 창을 연 사이 다른 탭에서 지워진 D-day
    Object.assign(dday, fields);
  }
  saveDdays();
  renderDdays();
}

// 수정 창의 '삭제': 바로 지우고, 약 5초 동안 되돌릴 수 있어요.
function deleteDday() {
  const dday = ddays.find((d) => d.id === editingDdayId);
  els.ddayDialog.close();
  if (!dday) return;
  ddays = ddays.filter((d) => d.id !== dday.id);
  saveDdays();
  renderDdays();
  showUndoToast('dday', { ...dday });
}

function restoreDday(dday) {
  ddays.push(dday);
  saveDdays();
}
// ---------------------------------------------------------
// 7. 선택한 날의 할 일 목록
// ---------------------------------------------------------

// 그날의 할 일을 정해 둔 순서대로 (순서 번호가 같으면 먼저 만든 것부터)
function getTodosOn(dateKey) {
  return todos
    .filter((todo) => todo.date === dateKey)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

// 그날 맨 아래에 놓일 순서 번호
function getNextOrder(dateKey) {
  return Math.max(-1, ...getTodosOn(dateKey).map((todo) => todo.order)) + 1;
}

function renderTodos() {
  const dayTodos = getTodosOn(state.selectedKey);

  els.todoDay.textContent = formatDateLabel(state.selectedKey);
  const holidayNames = holidayMap[state.selectedKey];
  els.todoHoliday.textContent = holidayNames ? holidayNames.join(' · ') : '';
  els.todoHoliday.hidden = !holidayNames;

  // '3/5 완료'와 진행 막대 (할 일이 없는 날에는 숨겨요)
  const doneCount = dayTodos.filter((todo) => todo.done).length;
  els.todoCount.hidden = els.todoProgress.hidden = dayTodos.length === 0;
  els.todoCount.textContent = `${doneCount}/${dayTodos.length} 완료`;
  const percent = dayTodos.length ? Math.round((doneCount / dayTodos.length) * 100) : 0;
  els.todoProgressBar.style.width = `${percent}%`;
  els.todoProgress.setAttribute('aria-valuenow', percent);

  els.todoEmpty.hidden = dayTodos.length > 0;
  const studySeconds = getTodoSeconds();
  els.todoList.replaceChildren(...dayTodos.map((todo) => createTodoItem(todo, studySeconds.get(todo.id) || 0)));
  updateMemoToggles();
}

// 할 일마다 지금까지 공부한 시간(초)의 합: { 할 일 id → 초 }. 저장하지 않고 그릴 때마다 공부 기록에서 계산해요.
// (못 한 일을 오늘에 추가한 것은 id가 달라서 원래 할 일과 따로 세어져요)
function getTodoSeconds() {
  const totals = new Map();
  sessions.forEach(({ todoId, seconds }) => {
    if (todoId) totals.set(todoId, (totals.get(todoId) || 0) + seconds);
  });
  return totals;
}

// 할 일 한 줄: [⋮⋮ 손잡이] [완료 체크] [과목 색] [과목 · 총 공부 시간 / 내용 / 메모] [타이머 시작 또는 오늘에 추가] [수정] [삭제]
function createTodoItem(todo, studySeconds) {
  const li = document.createElement('li');
  li.className = 'todo-item';
  li.classList.toggle('done', todo.done);
  li.dataset.key = todo.id; // 끌어서 순서 바꿀 때 쓰는 이름표

  const check = document.createElement('input');
  check.type = 'checkbox';
  check.className = 'todo-check';
  check.checked = todo.done;
  check.setAttribute('aria-label', `${todo.title} 완료`);
  check.addEventListener('change', () => toggleTodo(todo.id));

  const body = document.createElement('div');
  body.className = 'todo-body';
  // 작은 윗줄: '영어 · 1시간 9분' (과목이나 공부 기록이 없으면 있는 것만, 둘 다 없으면 줄을 안 만들어요)
  if (todo.subject || studySeconds > 0) {
    const top = createStatPart('div', 'todo-subject', todo.subject ? getSubjectName(todo.subject) : '');
    if (studySeconds > 0) {
      const time = createStatPart('span', 'todo-study-time', formatDuration(studySeconds));
      time.title = `이 할 일을 ${todo.subject === READING ? '읽은' : '공부한'} 시간을 모두 더한 거예요`;
      top.append(todo.subject ? ' · ' : '', time);
    }
    body.appendChild(top);
  }
  const title = document.createElement('div');
  title.className = 'todo-title';
  title.textContent = todo.title;
  body.appendChild(title);
  if (todo.memo) body.append(...createMemoBlock(todo));

  const actions = document.createElement('div');
  actions.className = 'todo-actions';
  // ▶ 버튼은 오늘 할 일에만. 끝낸 일에는 안 보여요.
  if (isViewingToday() && (!todo.done || isTimerOnTodo(todo.id))) actions.appendChild(createTodoTimerButton(todo));
  // '오늘 할 일로 추가' 버튼은 지난 날의 못 끝낸 일에만. (며칠 전이든 보여요)
  if (todo.date < getTodayKey() && !todo.done) {
    const button = createIconButton('오늘 할 일로 추가', createAgainIcon(), `${todo.title} 오늘 할 일로 추가`, () => copyTodoToToday(todo.id));
    button.classList.add('todo-again');
    actions.appendChild(button);
  }
  actions.append(
    createIconButton('수정', createEditIcon(), `${todo.title} 수정`, () => openTodoForm(todo.id)),
    createIconButton('삭제', createDeleteIcon(), `${todo.title} 삭제`, () => deleteTodo(todo.id))
  );
  actions.lastChild.classList.add('danger');

  li.append(createDragHandle(todo.title), check, createSubjectMark(todo.subject), body, actions);
  return li;
}

// 글자 대신 그림이 들어간 작은 버튼. title: 마우스를 올리면 보이는 말, label: 화면 읽기 프로그램용 설명
function createIconButton(title, icon, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'small-btn icon-action';
  button.title = title;
  button.setAttribute('aria-label', label);
  button.appendChild(icon);
  button.addEventListener('click', onClick);
  return button;
}

// 윤곽선 그림(SVG) 만들기. shapes: [['path', { d: ... }], ['rect', { ... }]] 처럼 모양 목록
// (선 색은 CSS에서 글자색을 따라가요)
function createLineIcon(shapes) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  shapes.forEach(([tag, attrs]) => {
    const el = document.createElementNS(svgNS, tag);
    Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
    svg.appendChild(el);
  });
  return svg;
}

// 수정 버튼 그림: 연필
function createEditIcon() {
  return createLineIcon([
    ['path', { d: 'M4 20h4L18.5 9.5a2.12 2.12 0 0 0-3-3L5 17v3z' }], // 연필 몸통과 심
    ['path', { d: 'M13.5 8.5l3 3' }], // 연필 띠
  ]);
}

// '오늘 할 일로 추가' 버튼 그림: 달력 안에 오른쪽 화살표
function createAgainIcon() {
  return createLineIcon([
    ['rect', { x: 3.5, y: 5, width: 17, height: 16, rx: 2.5 }], // 달력 테두리
    ['path', { d: 'M8 2.5V6M16 2.5V6' }], // 달력 고리
    ['path', { d: 'M8 13h8M12.8 9.8L16 13l-3.2 3.2' }], // 화살표
  ]);
}

// 독서 그림: 펼친 책
function createBookIcon() {
  return createLineIcon([
    ['path', { d: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z' }],
    ['path', { d: 'M12 6.5v13' }],
  ]);
}

// 타이머 시작 버튼 그림: ▶, 일시정지 버튼 그림: ⏸
function createPlayIcon() {
  return createLineIcon([['path', { d: 'M8 5l11 7-11 7z' }]]);
}

function createPauseIcon() {
  return createLineIcon([['path', { d: 'M9 5v14M15 5v14' }]]);
}

// 삭제 버튼 그림: ×
function createDeleteIcon() {
  return createLineIcon([['path', { d: 'M6 6l12 12M18 6L6 18' }]]);
}

// 메모 글과 '더 보기' 버튼 만들기 (내용은 textContent로만 넣어요)
function createMemoBlock(todo) {
  const memo = document.createElement('div');
  memo.className = 'todo-memo';
  memo.dataset.todoId = todo.id;
  memo.textContent = todo.memo;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'memo-toggle';
  toggle.addEventListener('click', () => {
    if (expandedMemoIds.has(todo.id)) expandedMemoIds.delete(todo.id);
    else expandedMemoIds.add(todo.id);
    updateMemoToggles();
  });
  return [memo, toggle];
}

// 메모마다 3줄이 넘는지 재서, 넘을 때만 '더 보기 / 접기' 버튼을 보여 줘요.
function updateMemoToggles() {
  els.todoList.querySelectorAll('.todo-memo').forEach((memo) => {
    const toggle = memo.nextElementSibling;
    memo.classList.add('collapsed'); // 일단 접은 상태로 재요
    const isLong = memo.scrollHeight > memo.clientHeight + 1;
    const isExpanded = isLong && expandedMemoIds.has(memo.dataset.todoId);

    memo.classList.toggle('collapsed', !isExpanded);
    toggle.hidden = !isLong;
    toggle.textContent = isExpanded ? '접기' : '더 보기';
    toggle.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
  });
}

// 완료 체크 / 해제 (자리는 그대로 두고 흐리게만 해요)
function toggleTodo(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return;
  todo.done = !todo.done;
  todo.doneAt = todo.done ? Date.now() : null;
  saveTodos();

  // 목록을 새로 그리면 키보드 초점이 사라지니, 체크 칸에 초점이 있었으면 다시 맞춰요.
  const hadFocus = document.activeElement.classList.contains('todo-check');
  renderAll();
  if (hadFocus) {
    const li = [...els.todoList.children].find((item) => item.dataset.key === id);
    if (li) li.querySelector('.todo-check').focus();
  }
}

// 끌어서 순서를 바꿨을 때: 위에서부터 0, 1, 2… 번호를 다시 붙여요.
function reorderTodos(ids) {
  ids.forEach((id, index) => {
    const todo = todos.find((t) => t.id === id);
    if (todo) todo.order = index;
  });
  saveTodos();
  renderAll();
}

// ---------------------------------------------------------
// 7-1. 할 일 추가/수정 창 (날짜·과목·내용·메모)
// ---------------------------------------------------------

// 과목 고르는 칸, 바깥 클릭으로 닫기
const todoSubjectPicker = makePicker(document.getElementById('subjectPicker'), () => getSubjectOptions(els.formSubject.value, true));
const todoDialogGuard = closeOnOutsideClick(els.todoDialog, () =>
  [els.formDate.value, els.formSubject.value, els.formTitle.value, els.formMemo.value]);

function setFormSubject(name) {
  todoSubjectPicker.set(createSubjectOption(name));
}
// 창 열기. id가 null이면 새 할 일 추가, 있으면 그 할 일 수정
function openTodoForm(id) {
  const todo = todos.find((t) => t.id === id);
  if (id !== null && !todo) return;
  editingTodoId = id;

  // 새 할 일에는 지난번에 고른 과목을 미리 골라 둬요. (그사이 삭제된 과목이면 '과목 없음')
  if (addFormSubject !== READING && !subjects.some((s) => s.name === addFormSubject)) addFormSubject = '';

  els.todoDialogTitle.textContent = todo ? '할 일 수정' : '할 일 추가';
  els.formSave.textContent = todo ? '저장' : '추가';
  els.formError.textContent = '';
  els.formDate.value = todo ? todo.date : state.selectedKey;
  setFormSubject(todo ? todo.subject : addFormSubject);
  els.formTitle.value = todo ? todo.title : '';
  els.formMemo.value = todo ? todo.memo : '';
  todoSubjectPicker.close();
  todoDialogGuard.remember();
  els.todoDialog.showModal();
  els.formTitle.focus();
}

function handleTodoSubmit(e) {
  e.preventDefault(); // 페이지가 새로고침되지 않도록
  const date = els.formDate.value;
  const title = els.formTitle.value.trim();

  let error = '';
  if (!isValidDateKey(date)) error = '날짜를 선택해 주세요.';
  else if (!title) error = '내용을 입력해 주세요.';
  if (error) {
    els.formError.textContent = error;
    return;
  }

  const fields = {
    date,
    subject: els.formSubject.value || null,
    title: title.slice(0, TODO_TITLE_MAX),
    memo: els.formMemo.value.trim(), // 앞뒤 공백만 지우고 가운데 줄바꿈은 그대로
  };
  els.todoDialog.close();
  if (editingTodoId === null) addTodo(fields);
  else updateTodo(editingTodoId, fields);
}

// 그날의 맨 아래에 놓일 새 할 일 만들기. copiedFrom: 지난 날 못 한 일을 오늘에 추가할 때만, 원래 할 일의 id
function createTodo({ date, subject, title, memo, copiedFrom = null }) {
  return {
    id: createId(),
    date,
    subject,
    title,
    memo,
    done: false,
    doneAt: null,
    order: getNextOrder(date),
    createdAt: Date.now(),
    copiedFrom,
  };
}

// 새 할 일을 그날의 맨 아래에 넣어요.
function addTodo(fields) {
  const { date, subject } = fields;
  addFormSubject = subject || ''; // 다음에 추가할 때 미리 골라 둘 과목
  todos.push(createTodo(fields));
  saveTodos();
  renderAll();
  // 보고 있던 날이면 새 할 일이 보이게 하고, 다른 날이면 어디에 추가했는지 알려 줘요.
  if (date === state.selectedKey) els.todoList.lastElementChild.scrollIntoView({ block: 'nearest' });
  else showInfoToast(`${formatShortDate(date)}에 추가했어요`);
}

function updateTodo(id, fields) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return; // 창을 연 사이 다른 탭에서 지워진 할 일

  // 다른 날로 옮기면 그날 목록의 맨 아래에 놓아요.
  const isMoved = fields.date !== todo.date;
  if (isMoved) todo.order = getNextOrder(fields.date);
  Object.assign(todo, fields);
  saveTodos();
  syncTodoRecords(todo);
  renderAll();
  // 보고 있던 날은 그대로 두고, 어디로 옮겼는지 알려 줘요.
  if (isMoved) showInfoToast(`${formatShortDate(fields.date)}로 옮겼어요`);
}

// ---------------------------------------------------------
// 7-1-1. 지난 날 못 한 일을 오늘 할 일로 추가하기 (지난 날 할 일 줄의 버튼)
//    옮기는 것이 아니라 복사예요. 원래 할 일은 건드리지 않으니 지난 날의 완료 개수와 달성률도 그대로예요.
//    복사본에는 원래 할 일의 id(copiedFrom)를 적어 둬서, 실수로 두 번 추가하는 것을 막아요.
// ---------------------------------------------------------

// 오늘 목록 맨 아래에 새 할 일로 추가 (과목, 내용, 메모만 복사해요). 보고 있던 날은 그대로 둬요.
function copyTodoToToday(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return;
  const date = getTodayKey();
  if (todos.some((t) => t.copiedFrom === id && t.date === date && !t.done)) {
    showInfoToast('이미 오늘 할 일에 있어요');
    return;
  }

  const copy = createTodo({ date, subject: todo.subject, title: todo.title, memo: todo.memo, copiedFrom: id });
  todos.push(copy);
  saveTodos();
  renderAll();
  // 목록을 새로 그리면 키보드 초점이 사라지니, 누른 버튼에 다시 맞춰요.
  const li = [...els.todoList.children].find((item) => item.dataset.key === id);
  const button = li && li.querySelector('.todo-again');
  if (button) button.focus();
  showUndoToast('copy', { id: copy.id });
}
// ---------------------------------------------------------
// 7-2. 되돌리기(삭제, 못 한 일 오늘에 추가)와 안내 알림
// ---------------------------------------------------------

// 할 일 삭제: 확인 창 없이 바로 지우고, 약 5초 동안 되돌릴 수 있는 알림을 보여 줘요.
function deleteTodo(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return;
  todos = todos.filter((t) => t.id !== id);
  saveTodos();
  renderAll();
  showUndoToast('todo', { ...todo });
}

// 되돌릴 수 있는 것의 종류: 알림에 쓸 말과 되돌리는 방법
const UNDO_KINDS = {
  todo: { getText: () => '할 일을 삭제했어요', restore: restoreTodo },
  session: { getText: () => '공부 기록을 삭제했어요', restore: restoreSession },
  dday: { getText: () => 'D-day를 삭제했어요', restore: restoreDday },
  copy: { getText: () => '오늘 할 일로 추가했어요', restore: removeCopy },
};
const UNDO_TOAST_MS = 5000; // 되돌리기 알림을 보여 주는 시간

// 알림 띄우기: 이미 떠 있으면 앞의 일은 확정되고, 가장 최근 일만 되돌릴 수 있어요. 5초도 새로 시작해요.
function showUndoToast(kind, item) {
  if (pendingUndo) clearTimeout(pendingUndo.timer);
  cancelUndoToastExit(); // 알림이 내려가던 중이면 멈추고 다시 띄워요
  pendingUndo = { kind, item, timer: setTimeout(hideUndoToast, UNDO_TOAST_MS) };
  els.undoText.textContent = `${UNDO_KINDS[kind].getText(item)} ·`;
  els.undoToast.hidden = false;
  const ms = getMotionMs();
  if (ms) {
    els.undoToast.animate(
      [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
      { duration: ms, easing: 'ease' }
    );
  }
}

// 알림 내리기: 올라올 때와 반대로 아래로 내려가며 사라져요. (시간이 다 되면 삭제가 확정돼요)
function hideUndoToast() {
  if (pendingUndo) clearTimeout(pendingUndo.timer);
  pendingUndo = null; // 내려가는 중에 버튼을 눌러도 되돌려지지 않아요
  if (els.undoToast.hidden || undoToastExit) return;

  const ms = getMotionMs();
  if (!ms) {
    els.undoToast.hidden = true;
    return;
  }
  const animation = els.undoToast.animate(
    [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 12px' }],
    { duration: ms, easing: 'ease', fill: 'forwards' } // 끝난 모습을 유지해야 사라지기 직전에 깜빡이지 않아요
  );
  const timer = setTimeout(() => {
    cancelUndoToastExit();
    els.undoToast.hidden = true;
  }, ms);
  undoToastExit = { animation, timer };
}

function cancelUndoToastExit() {
  if (!undoToastExit) return;
  clearTimeout(undoToastExit.timer);
  undoToastExit.animation.cancel();
  undoToastExit = null;
}

// 되돌리기: 지운 것은 원래 자리에 그대로 되살리고, 오늘에 추가한 것은 빼요. (다른 날을 보고 있어도 화면은 옮기지 않아요)
function undoLast() {
  if (!pendingUndo) return;
  const { kind, item } = pendingUndo;
  hideUndoToast();
  UNDO_KINDS[kind].restore(item);
  renderAll();
}

// 오늘에 추가한 할 일만 빼요. (원래 할 일은 그대로)
function removeCopy({ id }) {
  todos = todos.filter((todo) => todo.id !== id);
  saveTodos();
}

function restoreTodo(todo) {
  // 5초 안에 순서를 바꾸거나 새로 추가해서 번호가 겹치면, 뒤의 할 일들을 한 칸씩 밀어요.
  const sameDay = todos.filter((t) => t.date === todo.date);
  if (sameDay.some((t) => t.order === todo.order)) {
    sameDay.filter((t) => t.order >= todo.order).forEach((t) => t.order++);
  }
  todos.push(todo);
  saveTodos();
}

function restoreSession(session) {
  sessions.push(session);
  saveSessions();
}
const INFO_TOAST_MS = 2500; // 안내 알림을 보여 주는 시간

// 잠깐 떴다가 사라지는 안내 알림 (아래에서 올라왔다가 내려가며 사라져요)
let infoToastTimer = null;
function showInfoToast(text) {
  clearTimeout(infoToastTimer);
  els.infoToast.getAnimations().forEach((a) => a.cancel());
  els.infoToast.textContent = text;
  els.infoToast.hidden = false;
  // 삭제 되돌리기 알림이 떠 있으면 그 위에 보이게 올려요.
  els.infoToast.classList.toggle('raised', !els.undoToast.hidden && els.undoToast.parentElement === document.body);
  const ms = getMotionMs();
  if (ms) {
    els.infoToast.animate(
      [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
      { duration: ms, easing: 'ease' }
    );
  }
  infoToastTimer = setTimeout(() => {
    if (!ms) {
      els.infoToast.hidden = true;
      return;
    }
    els.infoToast.animate(
      [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 12px' }],
      { duration: ms, easing: 'ease', fill: 'forwards' }
    );
    infoToastTimer = setTimeout(() => {
      els.infoToast.hidden = true;
      els.infoToast.getAnimations().forEach((a) => a.cancel());
    }, ms);
  }, INFO_TOAST_MS);
}

// ---------------------------------------------------------
// 7-3. 공부 타이머
//    1초씩 더하지 않고 '지금 시각 - 시작 시각 - 일시정지한 시간'으로 계산해요.
//    그래서 새로고침하거나 창을 닫았다 열어도 시간이 이어져요. (타이머 상태는 바뀔 때마다 저장)
// ---------------------------------------------------------
const LONG_SESSION_SECONDS = 3 * 60 * 60; // 일반 모드에서 이보다 길면 끝낼 때 실제 공부 시간을 물어봐요
const APP_TITLE = document.title;

// 지금까지 잰 시간(ms). 뽀모도로는 정한 시간을 넘지 않아요.
function getTimerElapsed() {
  if (!timer) return 0;
  const until = timer.pausedAt === null ? Date.now() : timer.pausedAt;
  const ms = Math.max(0, until - timer.startedAt - timer.pausedMs);
  return timer.targetMs === null ? ms : Math.min(ms, timer.targetMs);
}

function isTimerRunning() {
  return Boolean(timer && timer.pausedAt === null && !timer.isDone);
}

// 이 할 일을 지금 재고 있는지 (일시정지 포함)
function isTimerOnTodo(todoId) {
  return Boolean(timer && !timer.isDone && timer.phase === 'focus' && timer.todoId === todoId);
}

function saveTimer() {
  if (timer) saveSetting(STORAGE_KEYS.timer, JSON.stringify(timer));
  else removeSetting(STORAGE_KEYS.timer);
}

// 타이머가 바뀔 때마다: 저장하고, 시간 표시를 다시 맞추고, 화면을 그려요.
function finishTimerChange() {
  saveTimer();
  scheduleTimer();
  renderAll();
}

// 다른 탭에서 타이머가 바뀌었으면 그 상태를 가져와요. 바뀌었으면 true.
// (두 탭이 같은 타이머를 두 번 끝내거나, 예전 상태로 덮어쓰지 않게 버튼을 누를 때마다 확인해요)
let timerSnapshotFailed = false; // 저장소를 쓸 수 없는 브라우저인지 (이때는 메모리에 있는 타이머만 써요)
function syncTimer() {
  if (timerSnapshotFailed) return false;
  const stored = loadTimer();
  if (JSON.stringify(stored) === JSON.stringify(timer)) return false;
  timer = stored;
  scheduleTimer();
  renderAll();
  return true;
}

// 새 집중(또는 휴식) 시작
function startPhase(mode, phase, target) {
  const minutes = phase === 'break' ? settings.breakMinutes : settings.focusMinutes;
  timer = normalizeTimer({
    id: createId(),
    mode,
    phase,
    ...normalizeStudyTarget(target), // 과목과 할 일만 가져와요
    startedAt: Date.now(),
    targetMs: mode === 'pomodoro' ? minutes * 60 * 1000 : null,
  });
  timerSnapshotFailed = !saveSetting(STORAGE_KEYS.timer, JSON.stringify(timer));
  finishTimerChange();
}

function togglePause() {
  if (timer.pausedAt === null) {
    timer.pausedAt = Date.now();
  } else {
    const now = Date.now();
    timer.pausedMs += Math.max(0, now - timer.pausedAt);
    timer.pauses = normalizePauses([...timer.pauses, { from: timer.pausedAt - timer.startedAt, to: now - timer.startedAt }]);
    timer.pausedAt = null;
  }
  finishTimerChange();
}

// 큰 버튼: 시작 → 일시정지 ↔ 다시 시작 (뽀모도로에서 시간이 끝났으면 다음 단계 시작)
function handleTimerMain() {
  if (syncTimer()) return;
  unlockAlarm();
  if (!timer) startPhase(settings.timerMode, 'focus', timerTarget);
  else if (timer.isDone) startPhase('pomodoro', timer.phase === 'focus' ? 'break' : 'focus', timer);
  else togglePause();
}

// 할 일 줄의 ▶ 버튼: 그 할 일로 바로 시작. 이미 그 할 일을 재고 있으면 일시정지 / 다시 시작
function handleTodoTimer(todoId) {
  if (syncTimer()) return;
  unlockAlarm();
  const todo = todos.find((t) => t.id === todoId);
  if (isTimerOnTodo(todoId)) {
    togglePause();
  } else if (timer && !timer.isDone) {
    showInfoToast('타이머는 한 번에 하나만 쓸 수 있어요. 지금 타이머를 먼저 끝내 주세요');
  } else if (todo) {
    startPhase(settings.timerMode, 'focus', getTodoTarget(todo));
    showInfoToast('타이머를 시작했어요');
  }
}

function createTodoTimerButton(todo) {
  const isOn = isTimerOnTodo(todo.id);
  const isRunning = isOn && isTimerRunning();
  const text = isRunning ? '일시정지' : isOn ? '다시 시작' : '타이머 시작';
  const button = createIconButton(
    text, isRunning ? createPauseIcon() : createPlayIcon(), `${todo.title} ${text}`, () => handleTodoTimer(todo.id));
  button.classList.add('todo-timer');
  button.classList.toggle('active', isOn);
  return button;
}

// 끝내기 버튼
let longSession = null; // 3시간 넘은 타이머를 끝내는 중: { timerId, seconds, endedAt }
function handleTimerFinish() {
  if (syncTimer() || !timer) return;
  // 휴식 시간은 기록하지 않고, 시간이 다 된 집중은 이미 기록했어요.
  if (timer.phase === 'break' || timer.isDone) {
    stopTimer();
    return;
  }
  const seconds = Math.floor(getTimerElapsed() / 1000);
  const endedAt = getTimerEnd();
  if (timer.mode === 'normal' && seconds > LONG_SESSION_SECONDS) openLongDialog(seconds, endedAt);
  else finishSession(seconds, endedAt);
}

// 공부가 끝난 시각: 일시정지 중이면 멈춘 때, 뽀모도로는 정한 시간이 다 된 때를 넘지 않아요.
function getTimerEnd() {
  const end = timer.pausedAt === null ? Date.now() : timer.pausedAt;
  return timer.targetMs === null ? end : Math.min(end, timer.startedAt + timer.pausedMs + timer.targetMs);
}

function stopTimer() {
  timerTarget = normalizeStudyTarget(timer); // 다음에도 같은 것을 이어서 하기 쉽게 골라 둬요
  timer = null;
  finishTimerChange();
}

function finishSession(seconds, endedAt) {
  const isSaved = recordSession(seconds, endedAt);
  const date = toDateKey(new Date(timer.startedAt));
  stopTimer();
  if (!isSaved) showInfoToast('1분이 안 돼서 기록하지 않았어요');
  else showInfoToast(`${date === state.selectedKey ? '' : `${formatShortDate(date)}에 `}${formatDuration(seconds)}을 기록했어요`);
}

// 지금 타이머로 공부 기록 만들기. 1분 미만이면 만들지 않고 false.
// 자정을 넘겨도 시작한 날의 기록이 돼요.
function recordSession(seconds, endedAt) {
  const session = normalizeSession({
    ...timer,
    date: toDateKey(new Date(timer.startedAt)),
    seconds,
    endedAt: Math.max(endedAt, timer.startedAt + seconds * 1000),
  }, new Set());
  if (!session) return false;
  sessions = [...sessions.filter((s) => s.id !== session.id), session];
  saveSessions();
  return true;
}

// 뽀모도로에서 정한 시간이 다 됐을 때: 집중이면 기록하고, 다음 단계 버튼을 기다려요.
// (창이 닫혀 있었다면 다시 열 때 실행돼요. 그래도 정한 시간까지만 기록해요)
function completePhase() {
  if (syncTimer()) return; // 다른 탭이 먼저 처리했어요
  if (timer.phase === 'focus') recordSession(timer.targetMs / 1000, getTimerEnd());
  timer.isDone = true;
  finishTimerChange();
  playAlarm();
}

// --- 시간 표시 ---
let timerTick = null; // 1초마다 숫자를 바꾸는 예약
const tickWorker = createTickWorker(); // 다른 탭을 보는 동안에도 1초를 세어 주는 보조 일꾼 (못 만들면 null)
let timerEnd = null; // 뽀모도로가 끝나는 때의 예약 (다른 탭을 보고 있어도 덜 늦게 울리도록 따로 둬요)

function scheduleTimer() {
  clearTimeout(timerEnd);
  if (isTimerRunning() && timer.targetMs !== null) {
    timerEnd = setTimeout(updateTimer, timer.targetMs - getTimerElapsed() + 20);
  }
  scheduleTick();
}

// 브라우저는 오래 가려진 탭의 setTimeout을 1분에 한 번쯤으로 늦춰요. 그러면 탭 제목의 시간이 멈춘 것처럼 보여서,
// 늦춰지지 않는 웹 워커에게도 같은 때를 알려 달라고 해요. (파일을 더블클릭해서 열어도 되게 코드를 글자로 넣어 만들어요)
function createTickWorker() {
  const code = `let tick = null;
    onmessage = (e) => {
      clearTimeout(tick);
      if (e.data !== null) tick = setTimeout(() => postMessage(null), e.data);
    };`;
  try {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = handleTick;
    return worker;
  } catch (e) {
    return null; // 워커를 못 쓰는 브라우저에서는 setTimeout만 써요
  }
}

// 시작한 시각에 맞춰, 다음 1초가 되는 때에 다시 그려요. 둘 중 먼저 알려 준 쪽이 그리고, 다음 1초를 새로 예약해요.
function scheduleTick() {
  const wait = isTimerRunning() ? 1000 - (getTimerElapsed() % 1000) + 5 : null; // null이면 예약만 취소
  clearTimeout(timerTick);
  if (wait !== null) timerTick = setTimeout(handleTick, wait);
  if (tickWorker) tickWorker.postMessage(wait);
}

function handleTick() {
  updateTimer();
  scheduleTick();
}

function updateTimer() {
  if (isTimerRunning() && timer.targetMs !== null && getTimerElapsed() >= timer.targetMs) completePhase();
  else renderTimerTime();
}

// 일반은 지금까지 잰 시간, 뽀모도로는 남은 시간 (1시간이 넘으면 1:05:09처럼)
function renderTimerTime() {
  let seconds;
  if (timer && timer.targetMs !== null) seconds = Math.ceil((timer.targetMs - getTimerElapsed()) / 1000);
  else if (timer) seconds = Math.floor(getTimerElapsed() / 1000);
  else seconds = settings.timerMode === 'pomodoro' ? settings.focusMinutes * 60 : 0;

  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
  const time = h > 0 ? `${h}:${rest}` : rest;
  els.timerTime.textContent = time;
  updateTabTitle(time);
}

// 탭 제목: 재는 중이면 '12:34 · 단어 OT' (일시정지 중에는 앞에 ⏸), 뽀모도로가 끝났으면 ⏰ 알림, 타이머가 없으면 앱 이름
function updateTabTitle(time) {
  let title = APP_TITLE;
  if (timer && timer.isDone) {
    title = `⏰ ${timer.phase === 'focus' ? '집중 끝!' : '휴식 끝!'} · ${APP_TITLE}`;
  } else if (timer) {
    title = `${timer.pausedAt !== null ? '⏸ ' : ''}${time} · ${timer.phase === 'break' ? '휴식' : getStudyName(timer)}`;
  }
  if (document.title !== title) document.title = title;
}

// 타이머 칸 전체 그리기 (오늘을 보고 있을 때만 보여요. 숨겨져 있어도 재던 시간은 계속 흘러요)
function renderTimer() {
  els.timerPanel.hidden = !isViewingToday();
  const mode = timer ? timer.mode : settings.timerMode;
  const isPomodoro = mode === 'pomodoro';
  const isWaiting = !timer || timer.isDone; // 시작 버튼을 기다리는 중 (이때만 과목·할 일과 시간을 바꿀 수 있어요)
  const isPaused = Boolean(timer && timer.pausedAt !== null);

  els.timerModes.querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.mode === mode ? 'true' : 'false');
    button.disabled = Boolean(timer);
  });

  let text = '준비';
  let next = '시작';
  if (timer && timer.isDone) {
    text = timer.phase === 'focus' ? '집중 시간이 끝났어요' : '휴식 시간이 끝났어요';
    next = timer.phase === 'focus' ? '휴식 시작' : '집중 시작';
  } else if (timer) {
    text = isPaused ? '일시정지' : timer.phase === 'break' ? '휴식 중' : isPomodoro ? '집중 중' : timer.subject === READING ? '독서 중' : '공부 중';
    next = isPaused ? '다시 시작' : '일시정지';
  }
  if (els.timerState.textContent !== text) els.timerState.textContent = text;
  els.timerMain.textContent = next;
  els.timerFinish.hidden = !timer;
  els.timerPanel.classList.toggle('running', isTimerRunning());
  els.timerPanel.classList.toggle('done', Boolean(timer && timer.isDone));

  // 골라 둔 할 일이나 과목이 그사이 지워졌으면 '과목 없음'으로
  if (!timer) timerTarget = refreshTarget(timerTarget);
  const option = createStudyOption(timer || timerTarget);
  els.timerPicker.hidden = !isWaiting;
  els.timerTarget.hidden = isWaiting;
  if (isWaiting) timerPicker.set(option);
  else els.timerTarget.replaceChildren(...createOptionLabel(option));

  els.pomodoroTimes.hidden = !(isPomodoro && isWaiting);
  if (document.activeElement !== els.focusMinutes) els.focusMinutes.value = settings.focusMinutes;
  if (document.activeElement !== els.breakMinutes) els.breakMinutes.value = settings.breakMinutes;

  renderTimerTime();
  renderTimerAlert(text, next);
}

function refreshTarget(target) {
  const none = { subject: null, todoId: null, todoTitle: null };
  if (target.todoId) {
    const todo = todos.find((t) => t.id === target.todoId);
    return todo ? getTodoTarget(todo) : none;
  }
  return target.subject === READING || subjects.some((s) => s.name === target.subject) ? target : none;
}

// 할 일의 이름이나 과목을 고치면, 그 할 일과 연결된 공부 기록과 타이머의 이름·과목도 같이 바꿔요.
function syncTodoRecords(todo) {
  const records = pendingUndo && pendingUndo.kind === 'session' ? [...sessions, pendingUndo.item] : sessions;
  records.forEach((session) => {
    if (session.todoId === todo.id) Object.assign(session, getTodoTarget(todo));
  });
  saveSessions();
  if (timer && timer.todoId === todo.id) {
    Object.assign(timer, getTodoTarget(todo));
    saveTimer();
  }
}

// 예전에는 할 일의 과목을 바꿔도 공부 기록은 그대로였어요. 그때 어긋난 기록의 과목을 지금 할 일에 맞춰요.
// (앱을 열 때와 백업을 가져온 뒤에 실행해요. 지워진 할 일의 기록은 그대로 둬요)
function fixSessionSubjects() {
  const todoById = new Map(todos.map((todo) => [todo.id, todo]));
  const isWrong = (session) => todoById.has(session.todoId) && todoById.get(session.todoId).subject !== session.subject;
  const wrong = sessions.filter(isWrong);
  if (wrong.length === 0) return;
  wrong.forEach((session) => { session.subject = todoById.get(session.todoId).subject; });
  saveSessions();
}

// 과목·할 일 고르는 칸 (휴식이 끝난 뒤 고르면 다음 집중부터 적용돼요. 앞의 집중은 이미 기록했어요)
const timerPicker = makePicker(
  els.timerPicker,
  () => getStudyOptions(state.selectedKey, timerPicker.selected),
  ({ target }) => {
    if (timer) {
      Object.assign(timer, target);
      saveTimer();
    } else {
      timerTarget = target;
    }
  }
);

function handleModeClick(e) {
  const button = e.target.closest('button');
  if (!button || timer) return;
  settings.timerMode = button.dataset.mode;
  saveSettings();
  renderTimer();
}

// 뽀모도로 시간 칸: 틀린 값이면 원래 값으로 돌아가요.
function handleMinutesChange(input, key, max) {
  const minutes = Number(input.value);
  if (input.value !== '' && isMinutes(minutes, max)) {
    settings[key] = minutes;
    saveSettings();
  }
  input.value = settings[key];
  renderTimerTime();
}

// --- 끝났을 때 알리기: 소리 + 화면 위쪽 알림 (탭 제목은 updateTabTitle이 바꿔요) ---
let closedAlertId = null; // ×로 닫은 알림의 타이머 id
function renderTimerAlert(text, next) {
  const isDone = Boolean(timer && timer.isDone);
  els.timerAlert.hidden = !isDone || closedAlertId === timer.id;
  if (isDone && els.timerAlertText.textContent !== text) els.timerAlertText.textContent = text;
  els.timerAlertNext.textContent = next;
}

// 브라우저는 화면을 한 번 누른 뒤에만 소리를 내게 해 줘요. 그래서 누를 때마다 소리 장치를 미리 켜 둬요.
let audioContext = null;
function unlockAlarm() {
  try {
    if (!audioContext) audioContext = new AudioContext();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch (e) {
    audioContext = null; // 소리를 낼 수 없으면 화면 알림만 보여요
  }
}

// '띵 띵 띵' (소리 파일 없이 만들어요)
function playAlarm() {
  if (!audioContext || audioContext.state !== 'running') return;
  [0, 0.4, 0.8].forEach((delay) => {
    const start = audioContext.currentTime + delay;
    const tone = audioContext.createOscillator();
    const volume = audioContext.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.3, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
    tone.connect(volume).connect(audioContext.destination);
    tone.start(start);
    tone.stop(start + 0.35);
  });
}

// --- 3시간 넘은 타이머를 끝낼 때: 실제 공부 시간 확인 ---
function openLongDialog(seconds, endedAt) {
  longSession = { timerId: timer.id, seconds, endedAt };
  els.longText.textContent = `타이머가 ${formatDuration(seconds)} 동안 켜져 있었어요. 실제로 공부한 시간이 다르면 고쳐 주세요.`;
  setDurationInputs(els.longHours, els.longMinutes, seconds);
  els.longError.textContent = '';
  els.longDialog.showModal();
  els.longHours.select();
}

function handleLongSubmit(e) {
  e.preventDefault();
  const { seconds, error } = readDurationInputs(els.longHours, els.longMinutes, longSession.seconds);
  if (error) {
    els.longError.textContent = error;
    return;
  }
  els.longDialog.close();
  if (syncTimer() || !timer || timer.id !== longSession.timerId) return; // 그사이 다른 탭에서 끝냈어요
  // 시간을 줄였으면 끝난 시각도 그만큼 앞으로 당겨요.
  const { lengthMs, pauses } = resizeStudy({ ...timer, ...longSession }, seconds);
  timer.pauses = pauses;
  finishSession(seconds, Math.min(longSession.endedAt, timer.startedAt + lengthMs));
}

// 공부 시간을 seconds로 고쳤을 때 시작부터 끝까지의 길이(lengthMs)와 남길 일시정지 구간.
// 고친 공부 시간을 다 채운 뒤에 있던 일시정지는 빼요.
function resizeStudy(record, seconds) {
  // 언제 멈췄는지 모르는 일시정지 시간 (구간을 적어 두기 전의 기록)
  const unknownMs = Math.max(0, record.endedAt - record.startedAt - record.seconds * 1000 - sumPauses(record.pauses));
  let pausedMs = unknownMs;
  const pauses = record.pauses.filter((pause) => {
    if (pause.from - pausedMs >= seconds * 1000) return false;
    pausedMs += pause.to - pause.from;
    return true;
  });
  return { lengthMs: seconds * 1000 + pausedMs, pauses };
}

// '[2]시간 [30]분' 칸에 넣기 / 읽기
function setDurationInputs(hoursInput, minutesInput, seconds) {
  const minutes = Math.floor(seconds / 60);
  hoursInput.value = Math.floor(minutes / 60);
  minutesInput.value = minutes % 60;
}

// original: 원래 시간(초). 칸을 고치지 않았으면 초까지 그대로 돌려줘요.
function readDurationInputs(hoursInput, minutesInput, original) {
  const h = Number(hoursInput.value); // 빈칸은 0
  const m = Number(minutesInput.value);
  const isBad = [hoursInput, minutesInput].some((input) => input.validity.badInput);
  if (isBad || !Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0) return { error: '공부 시간은 0 이상의 숫자로 적어 주세요.' };
  const minutes = h * 60 + m;
  if (minutes < 1) return { error: '공부 시간은 1분 이상이어야 해요.' };
  if (minutes > 24 * 60) return { error: '공부 시간은 24시간까지 적을 수 있어요.' };
  return { seconds: original && Math.floor(original / 60) === minutes ? original : minutes * 60 };
}

// ---------------------------------------------------------
// 7-4. 공부 기록 (선택한 날의 총 공부 시간과 목록, 추가/수정 창)
// ---------------------------------------------------------
function getSessionsOn(dateKey) {
  return sessions
    .filter((session) => session.date === dateKey)
    .sort((a, b) => a.startedAt - b.startedAt);
}

function sumSeconds(list) {
  return list.reduce((sum, session) => sum + session.seconds, 0);
}

// 독서는 다른 공부와 따로 세요.
function splitReading(list) {
  return {
    study: list.filter((session) => session.subject !== READING),
    reading: list.filter((session) => session.subject === READING),
  };
}

// '총 2시간 30분', 독서도 했으면 '총 2시간 30분 · 독서 40분', 독서만 했으면 '독서 40분'
// (자리가 모자라면 '·'에서만 줄이 나뉘게 두 부분을 따로 넣어요)
function createSessionTotal(daySessions) {
  const { study, reading } = splitReading(daySessions);
  const parts = [];
  if (study.length > 0) parts.push(`총 ${formatDuration(sumSeconds(study))}`);
  if (reading.length > 0) parts.push(`독서 ${formatDuration(sumSeconds(reading))}`);
  return parts.flatMap((text, i) => [i ? ' · ' : '', createStatPart('span', 'session-total-part', text)]);
}

function renderSessions() {
  const daySessions = getSessionsOn(state.selectedKey);
  const isGraph = settings.sessionView === 'graph';
  els.sessionViews.querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.view === settings.sessionView ? 'true' : 'false');
  });
  els.sessionListView.hidden = isGraph;
  els.sessionGraphView.hidden = !isGraph;
  if (isGraph) renderHourChart(daySessions);

  els.sessionDay.textContent = formatShortDate(state.selectedKey);
  els.sessionTotal.hidden = daySessions.length === 0;
  els.sessionTotal.replaceChildren(...createSessionTotal(daySessions));
  els.sessionEmpty.hidden = daySessions.length > 0;
  els.sessionEmpty.textContent = isViewingToday() ? '아직 공부 기록이 없어요. 타이머를 끝내면 여기에 기록돼요.' : '이날은 공부 기록이 없어요.';
  els.sessionList.replaceChildren(...daySessions.map(createSessionItem));
}

function handleSessionViewClick(e) {
  const button = e.target.closest('button');
  if (!button) return;
  settings.sessionView = button.dataset.view;
  saveSettings();
  renderSessions();
}

// --- 그래프 탭: 한 줄이 한 시간. 공부한 시간을 과목 색 막대로 칠하고, 일시정지한 시간은 비워 둬요 ---
const DAY_MINUTES = 24 * 60;
const HALF_DAY_TAGS = { 0: 'am', 12: 'pm' }; // 이 시간 줄의 첫 칸에 적는 글자

function renderHourChart(daySessions) {
  // 시작한 날의 24시까지만 그려요.
  const pieces = daySessions.flatMap(getStudyPieces);
  const bars = pieces
    .filter((piece) => piece.start < DAY_MINUTES)
    .map((piece) => ({ ...piece, end: Math.min(piece.end, DAY_MINUTES), isCut: piece.end > DAY_MINUTES }));
  setBarLanes(bars);

  // 맨 윗줄: 0, 10, ... 60 (분)
  const axis = createStatPart('div', 'hour-axis');
  for (let minute = 0; minute <= 60; minute += 10) {
    const label = createStatPart('span', '', minute);
    label.style.left = `${(minute / 60) * 100}%`;
    axis.appendChild(label);
  }

  const rows = [];
  for (let hour = 0; hour < 24; hour++) {
    const row = createStatPart('div', 'hour-row');
    const track = createStatPart('div', 'hour-track');
    const hourBars = bars.filter((bar) => bar.start < (hour + 1) * 60 && bar.end > hour * 60);
    track.append(...hourBars.map((bar) => createHourBar(bar, hour)));
    if (HALF_DAY_TAGS[hour]) track.appendChild(createHalfDayTag(hourBars, hour));
    row.append(createStatPart('span', 'hour-label', hour), track);
    rows.push(row);
  }
  els.hourChart.replaceChildren(axis, ...rows);

  let note = '';
  if (daySessions.length === 0) note = '이날은 공부 기록이 없어요.';
  else if (pieces.some((piece) => piece.end > DAY_MINUTES)) note = '자정을 넘긴 기록은 24시까지만 그려져요.';
  els.hourNote.textContent = note;
  els.hourNote.hidden = !note;
}

// 기록 하나를 일시정지한 곳에서 나눠, 실제로 공부한 구간들로 바꿔요. start, end: 0시부터 몇 분째인지
function getStudyPieces(session) {
  const date = new Date(session.startedAt);
  const first = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  return getStudySpans(session).map(({ from, to }) => ({ session, start: first + from / 60000, end: first + to / 60000 }));
}

// 일시정지를 뺀, 실제로 공부한 구간들. from, to: 시작한 뒤 몇 ms째인지
function getStudySpans(session) {
  const starts = [0, ...session.pauses.map((pause) => pause.to)];
  const ends = [...session.pauses.map((pause) => pause.from), session.endedAt - session.startedAt];
  return starts.map((from, i) => ({ from, to: ends[i] })).filter((span) => span.to > span.from);
}

// 이 기록과 공부한 시간이 겹치는 다른 기록들 (자정을 넘긴 전날 기록도 찾을 수 있게 모든 날과 비교해요)
// 화면에는 분까지만 보이니, 14:30:25에 끝난 기록 뒤에 14:30 시작을 적는 것처럼 1분도 안 겹치는 것은 빼요.
const MIN_OVERLAP_MS = 60 * 1000;
function findOverlaps(session) {
  const getOverlapMs = (other) => {
    const shift = other.startedAt - session.startedAt;
    let sum = 0;
    getStudySpans(session).forEach((a) => getStudySpans(other).forEach((b) => {
      sum += Math.max(0, Math.min(a.to, b.to + shift) - Math.max(a.from, b.from + shift));
    }));
    return sum;
  };
  return sessions
    .filter((other) => other.id !== session.id && getOverlapMs(other) >= MIN_OVERLAP_MS)
    .sort((a, b) => a.startedAt - b.startedAt);
}

// 겹치는 기록을 알려 주고 그래도 저장할지 물어봐요. 많으면 3개까지만 적어요.
function confirmOverlaps(overlaps, date) {
  const lines = overlaps.slice(0, 3).map((other) =>
    `· ${other.date === date ? '' : `${formatShortDate(other.date)} `}${formatTime(other.startedAt)} ~ ${formatTime(other.endedAt)} ${getStudyName(other)}`);
  if (overlaps.length > 3) lines.push(`· 그 밖에 ${overlaps.length - 3}개`);
  return confirm(`다른 공부 기록과 시간이 겹쳐요.\n\n${lines.join('\n')}\n\n그래도 저장할까요?`);
}

// 시간이 겹치는 기록끼리는 한 줄을 위아래로 나눠 써요. lane: 몇 번째 칸, lanes: 몇 칸으로 나누는지
function setBarLanes(bars) {
  let group = []; // 서로 이어서 겹치는 기록들
  let groupEnd = 0;
  const finish = () => {
    const lanes = Math.max(0, ...group.map((bar) => bar.lane)) + 1;
    group.forEach((bar) => { bar.lanes = lanes; });
  };
  [...bars].sort((a, b) => a.start - b.start).forEach((bar) => {
    if (bar.start >= groupEnd) {
      finish();
      group = [];
    }
    bar.lane = 0;
    while (group.some((other) => other.lane === bar.lane && other.end > bar.start)) bar.lane++;
    group.push(bar);
    groupEnd = Math.max(groupEnd, bar.end);
  });
  finish();
}

// 0시 줄의 am, 12시 줄의 pm. 막대와 겹치면 막대 위에 보이고, 묻히지 않게 막대에 맞는 글자색으로 바뀌어요.
function createHalfDayTag(hourBars, hour) {
  const tag = createStatPart('span', 'hour-tag', HALF_DAY_TAGS[hour]);
  const tagEnd = hour * 60 + 5; // 글자가 차지하는 자리는 5분쯤이에요
  const under = hourBars.find((bar) => bar.start < tagEnd);
  if (under) {
    tag.classList.add('on-bar');
    if (under.session.subject === READING) {
      tag.style.color = 'var(--text)'; // 독서 막대는 반투명이라 바탕이 비쳐요
    } else {
      const color = getSubjectColor(under.session.subject);
      tag.style.color = getBarTextColor(color);
      tag.style.textShadow = `0 0 3px ${color}`; // 막대가 글자를 반만 덮어도 읽히게
    }
  }
  return tag;
}

// 공부한 구간 하나에서 그 시간(hour)에 들어가는 부분
function createHourBar({ session, start, end, lane, lanes, isCut }, hour) {
  const from = Math.max(start - hour * 60, 0);
  const to = Math.min(end - hour * 60, 60);
  const name = getStudyName(session);
  const isReading = session.subject === READING;

  const bar = createStatPart('div', 'hour-bar');
  bar.style.left = `${(from / 60) * 100}%`;
  bar.style.width = `${((to - from) / 60) * 100}%`;
  bar.style.top = `${(lane / lanes) * 100}%`;
  bar.style.height = `${100 / lanes}%`;
  if (isReading) {
    bar.classList.add('reading'); // 반투명한 회색과 테두리는 style.css에 있어요
  } else {
    const color = getSubjectColor(session.subject);
    bar.style.background = color;
    bar.style.color = getBarTextColor(color);
  }
  bar.classList.toggle('start', start >= hour * 60); // 진짜 시작과 끝만 모서리를 둥글게
  bar.classList.toggle('end', end <= (hour + 1) * 60 && !isCut);
  // 이름은 들어갈 만큼 길 때만 적어요. am·pm이 있는 줄에서는 그 글자와 겹치지 않게 둘째 칸(10분)부터 적어요.
  const nameFrom = HALF_DAY_TAGS[hour] ? Math.max(from, 10) : from;
  // 독서 막대는 이름 앞에 책 아이콘을 넣고, 짧으면 아이콘만 넣어요.
  if (lanes === 1) {
    if (isReading && to - nameFrom >= 6) bar.appendChild(createBookIcon());
    if (to - nameFrom >= 15) bar.append(name);
    if (bar.firstChild && nameFrom > from) bar.style.paddingLeft = `calc(${((nameFrom - from) / 60) * 100}% + 5px)`;
  }
  bar.title = [
    name,
    session.todoTitle && session.subject ? getSubjectName(session.subject) : '',
    `${formatTime(session.startedAt)} ~ ${formatTime(session.endedAt)} · ${isReading ? '독서' : '공부'} ${formatDuration(session.seconds)}`,
  ].filter(Boolean).join('\n');
  return bar;
}

// 기록 한 줄: [과목 색] [과목 / 할 일 이름 / 시작~끝 시각] [공부 시간] [수정] [삭제]
function createSessionItem(session) {
  const name = getStudyName(session);
  const li = document.createElement('li');
  li.className = 'todo-item session-item';
  li.dataset.key = session.id;

  const body = document.createElement('div');
  body.className = 'todo-body';
  const addLine = (className, text) => {
    const line = document.createElement('div');
    line.className = className;
    line.textContent = text;
    body.appendChild(line);
  };
  if (session.todoTitle && session.subject) addLine('todo-subject', getSubjectName(session.subject));
  addLine('todo-title', name);
  addLine('session-time', `${formatTime(session.startedAt)} ~ ${formatTime(session.endedAt)}`);

  const duration = document.createElement('span');
  duration.className = 'session-duration';
  duration.textContent = formatDuration(session.seconds);

  const actions = document.createElement('div');
  actions.className = 'todo-actions';
  actions.append(
    createIconButton('수정', createEditIcon(), `${name} 공부 기록 수정`, () => openSessionForm(session.id)),
    createIconButton('삭제', createDeleteIcon(), `${name} 공부 기록 삭제`, () => deleteSession(session.id))
  );
  actions.lastChild.classList.add('danger');

  li.append(createSubjectMark(session.subject), body, duration, actions);
  return li;
}

function deleteSession(id) {
  const session = sessions.find((s) => s.id === id);
  if (!session) return;
  sessions = sessions.filter((s) => s.id !== id);
  saveSessions();
  renderAll();
  showUndoToast('session', { ...session });
}

// 추가/수정 창의 과목·할 일 칸에는 창에 적힌 날짜의 할 일이 나와요.
const sessionPicker = makePicker(els.sessionPicker, () => {
  const date = els.sessionDate.value;
  return getStudyOptions(isValidDateKey(date) ? date : state.selectedKey, sessionPicker.selected);
});
const sessionDialogGuard = closeOnOutsideClick(els.sessionDialog, () =>
  [els.sessionDate.value, sessionPicker.selected.value, els.sessionStart.value, els.sessionHours.value, els.sessionMinutes.value]);

// 창 열기. id가 null이면 새 기록 추가, 있으면 그 기록 수정
function openSessionForm(id) {
  const session = sessions.find((s) => s.id === id);
  if (id !== null && !session) return;
  editingSessionId = id;

  els.sessionDialogTitle.textContent = session ? '공부 기록 수정' : '공부 기록 추가';
  els.sessionSave.textContent = session ? '저장' : '추가';
  els.sessionError.textContent = '';
  els.sessionDate.value = session ? session.date : state.selectedKey;
  sessionPicker.set(createStudyOption(session || { subject: null }));
  sessionPicker.close();
  els.sessionStart.value = session ? formatTime(session.startedAt) : '';
  if (session) setDurationInputs(els.sessionHours, els.sessionMinutes, session.seconds);
  else els.sessionHours.value = els.sessionMinutes.value = '';
  sessionDialogGuard.remember();
  els.sessionDialog.showModal();
  els.sessionStart.focus();
}

function handleSessionSubmit(e) {
  e.preventDefault();
  const original = sessions.find((s) => s.id === editingSessionId);
  const date = els.sessionDate.value;
  const time = els.sessionStart.value; // 'HH:MM'
  const duration = readDurationInputs(els.sessionHours, els.sessionMinutes, original && original.seconds);

  let startedAt = 0;
  let error = '';
  if (!isValidDateKey(date)) error = '날짜를 선택해 주세요.';
  else if (!time) error = '시작 시각을 입력해 주세요.';
  else {
    const start = parseDateKey(date);
    start.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)));
    startedAt = start.getTime();
    // 날짜와 시각을 고치지 않았으면 초까지 그대로 둬요.
    if (original && original.date === date && formatTime(original.startedAt) === time) startedAt = original.startedAt;
    if (startedAt > Date.now()) error = '아직 오지 않은 시각은 기록할 수 없어요.';
    else error = duration.error || '';
  }
  els.sessionError.textContent = error; // 오류가 없으면 앞의 오류 문구를 지워요
  if (error) return;

  if (editingSessionId !== null && !original) { // 창을 연 사이 다른 탭에서 지워진 기록
    els.sessionDialog.close();
    return;
  }
  // 일시정지했던 시간만큼은 끝 시각에 그대로 남겨 둬요.
  const { lengthMs, pauses } = original ? resizeStudy(original, duration.seconds) : { lengthMs: duration.seconds * 1000, pauses: [] };
  const session = {
    id: original ? original.id : createId(),
    date,
    ...sessionPicker.selected.target,
    startedAt,
    endedAt: startedAt + lengthMs,
    seconds: duration.seconds,
    pauses,
  };
  if (session.endedAt > Date.now()) {
    const endDate = toDateKey(new Date(session.endedAt));
    const endText = `${endDate === date ? '' : `${formatShortDate(endDate)} `}${formatTime(session.endedAt)}`;
    els.sessionError.textContent = `끝나는 시각(${endText})이 지금보다 뒤예요. 시작 시각이나 공부 시간을 고쳐 주세요.`;
    return;
  }
  // 겹쳐도 저장할지 묻기 (과목만 고칠 때처럼 날짜와 시간이 그대로면 묻지 않아요)
  const isSameTime = original && original.startedAt === startedAt && original.seconds === duration.seconds;
  const overlaps = isSameTime ? [] : findOverlaps(session);
  if (overlaps.length > 0 && !confirmOverlaps(overlaps, date)) return; // 취소하면 창이 그대로 남아요

  els.sessionDialog.close();
  sessions = [...sessions.filter((s) => s.id !== session.id), session];
  saveSessions();
  renderAll();
  if (original && original.date !== date) showInfoToast(`${formatShortDate(date)}로 옮겼어요`);
  else if (!original && date !== state.selectedKey) showInfoToast(`${formatShortDate(date)}에 추가했어요`);
}
// ---------------------------------------------------------
// 7-5. 통계 (하루 탭: 주간 보기에서 고른 날 / 주간 탭: 주간 보기에 보이는 주)
//    저장하는 것은 마지막에 고른 탭(settings.statsView)뿐이에요. 그릴 때마다 공부 기록과 할 일에서 새로 계산해요.
// ---------------------------------------------------------

// 과목별 합계: 많이 한 순서 (subject가 null이면 과목 없음)
function getSubjectTotals(list) {
  const bySubject = new Map();
  list.forEach((s) => bySubject.set(s.subject, (bySubject.get(s.subject) || 0) + s.seconds));
  return [...bySubject]
    .map(([subject, seconds]) => ({ subject, seconds }))
    .sort((a, b) => b.seconds - a.seconds);
}

// 하루의 통계 계산: 공부 시간과 과목별 시간(독서는 빼고), 독서 시간, 할 일 완료 개수
function getDayStats(key) {
  const { study, reading } = splitReading(getSessionsOn(key));
  const dayTodos = getTodosOn(key);
  return {
    key,
    seconds: sumSeconds(study),
    readingSeconds: sumSeconds(reading),
    subjectTotals: getSubjectTotals(study),
    done: dayTodos.filter((todo) => todo.done).length,
    total: dayTodos.length,
  };
}

// 한 주의 통계 계산. weekStart: 그 주 일요일, todayKey: 오늘
function getWeekStats(weekStart, todayKey) {
  const weekEnd = shiftDateKey(weekStart, 6);
  const isBetween = (key, from, to) => key >= from && key <= to; // 'YYYY-MM-DD'는 글자 비교가 날짜 순서와 같아요
  const { study, reading } = splitReading(sessions.filter((s) => isBetween(s.date, weekStart, weekEnd)));

  const days = [];
  for (let i = 0; i < 7; i++) days.push(getDayStats(shiftDateKey(weekStart, i)));

  // 비교할 지난주: 이번 주를 보고 있으면 지난주의 '오늘과 같은 요일'까지만, 지나간 주면 그 전주 전체
  const isCurrent = isBetween(todayKey, weekStart, weekEnd);
  const compareEnd = shiftDateKey(isCurrent ? todayKey : weekEnd, -7);
  const previous = splitReading(sessions.filter((s) => isBetween(s.date, shiftDateKey(weekStart, -7), compareEnd))).study;

  return {
    weekStart,
    weekEnd,
    isCurrent,
    isFuture: weekStart > todayKey,
    seconds: sumSeconds(study),
    readingSeconds: sumSeconds(reading),
    previousSeconds: sumSeconds(previous),
    compareEnd,
    subjectTotals: getSubjectTotals(study),
    days,
    done: days.reduce((sum, day) => sum + day.done, 0),
    total: days.reduce((sum, day) => sum + day.total, 0),
  };
}

// 완료 비율(%). 할 일이 없으면 0%가 아니라 '-'. 다 끝내지 않았으면 반올림해도 100%로 적지 않아요.
function formatRate(done, total) {
  if (total === 0) return '-';
  return done === total ? '100%' : `${Math.min(99, Math.round((done / total) * 100))}%`;
}

// '▲ 지난주 이맘때(수요일까지)보다 1시간 20분 더 했어요'
function getCompareText(stats) {
  if (stats.isFuture) return '아직 오지 않은 주예요';
  const compareDay = parseDateKey(stats.compareEnd).getDay();
  const isWholeWeek = compareDay === 6;
  const base = isWholeWeek ? (stats.isCurrent ? '지난주' : '그 전주') : `지난주 이맘때(${WEEKDAY_NAMES[compareDay]}요일까지)`;
  return formatCompare(stats.seconds, stats.previousSeconds, { none: `${base}에는`, same: `${base}와`, than: `${base}보다` });
}

// '▲ 어제보다 1시간 20분 더 했어요' (오늘이 아니면 '전날보다'). 오늘도 어제 하루 전체와 비교해요.
function getDayCompareText(key, seconds) {
  const todayKey = getTodayKey();
  if (key > todayKey) return '아직 오지 않은 날이에요';
  const words = key === todayKey
    ? { none: '어제는', same: '어제와', than: '어제보다' }
    : { none: '전날에는', same: '전날과', than: '전날보다' };
  return formatCompare(seconds, getDayStats(shiftDateKey(key, -1)).seconds, words);
}

// 두 시간을 비교한 문구. words: 비교 대상에 조사를 붙인 말 (없을 때, 같을 때, 다를 때)
function formatCompare(seconds, previousSeconds, words) {
  if (previousSeconds === 0) return `${words.none} 기록이 없어요`;
  // 화면에 보이는 '분' 단위로 비교해요.
  const diff = Math.floor(seconds / 60) - Math.floor(previousSeconds / 60);
  if (diff === 0) return `${words.same} 같아요`;
  return `${diff > 0 ? '▲' : '▼'} ${words.than} ${formatDuration(Math.abs(diff) * 60)} ${diff > 0 ? '더' : '덜'} 했어요`;
}

// '12월 20일 ~ 12월 26일' (올해가 아니면 앞에 연도도)
function formatWeekRange(weekStart, weekEnd) {
  const from = parseDateKey(weekStart);
  const to = parseDateKey(weekEnd);
  const year = from.getFullYear() === new Date().getFullYear() ? '' : `${from.getFullYear()}년 `;
  return `${year}${from.getMonth() + 1}월 ${from.getDate()}일 ~ ${to.getMonth() + 1}월 ${to.getDate()}일`;
}

function renderStats() {
  const isDay = settings.statsView === 'today';
  els.statsViews.querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.view === settings.statsView ? 'true' : 'false');
  });
  // 하루 탭의 이름: 오늘을 보고 있으면 '오늘', 다른 날이면 '하루'
  els.statsViews.querySelector('[data-view="today"]').textContent = isViewingToday() ? '오늘' : '하루';
  els.statsWeekdays.hidden = isDay; // 하루 통계에는 요일별 그래프가 없어요
  if (isDay) renderDayStats();
  else renderWeekStats();
}

function renderDayStats() {
  const key = state.selectedKey;
  const stats = getDayStats(key);
  els.statsRange.textContent = `${isViewingToday() ? '오늘 · ' : ''}${formatShortDate(key)}`;
  els.statsCompare.textContent = getDayCompareText(key, stats.seconds);
  renderStatsSummary(stats, isViewingToday() ? '오늘은' : '이날은', key, key);
}

function renderWeekStats() {
  const stats = getWeekStats(getWeekStart(state.selectedKey), getTodayKey());
  els.statsRange.textContent = `${stats.isCurrent ? '이번 주 · ' : ''}${formatWeekRange(stats.weekStart, stats.weekEnd)}`;
  els.statsCompare.textContent = getCompareText(stats);
  renderStatsSummary(stats, '이 주에는', stats.weekStart, stats.weekEnd);

  // 막대 안의 과목 순서는 날마다 같게: 그 주에 많이 한 과목이 아래
  const subjectOrder = stats.subjectTotals.map((item) => item.subject);
  renderDayBars(els.statsDays, stats.days, subjectOrder);
  // 독서는 과목이 하나뿐인 것처럼 같은 그래프로 그려요.
  const readingDays = stats.days.map(({ key, readingSeconds: seconds }) =>
    ({ key, seconds, subjectTotals: seconds > 0 ? [{ subject: READING, seconds }] : [] }));
  renderDayBars(els.statsReadingDays, readingDays, [READING]);
  els.statsRates.replaceChildren(...stats.days.map(createRateStat));
}

// 요일별 세로 막대 7개. 가장 많이 한 날이 가장 긴 막대예요.
function renderDayBars(list, days, subjectOrder) {
  const max = Math.max(...days.map((day) => day.seconds));
  list.classList.toggle('empty', max === 0);
  list.replaceChildren(...days.map((day) => createDayStat(day, Math.max(1, max), subjectOrder)));
}

// 하루와 주간이 함께 쓰는 부분: 총 공부 시간, 계획 달성률, 독서 시간, 과목별 공부 시간
// when: 빈 상태 문구의 앞부분, from~to: 통계에 들어가는 날짜
function renderStatsSummary(stats, when, from, to) {
  els.statsTotal.textContent = formatDuration(stats.seconds);
  // 재고 있는 시간이 끝나면 이 통계에 더해질 때만 알려요. (기록은 시작한 날에 남아요)
  const timerKey = timer && timer.phase === 'focus' && !timer.isDone ? toDateKey(new Date(timer.startedAt)) : null;
  const isCounting = Boolean(timerKey && timerKey >= from && timerKey <= to);
  const isReading = isCounting && timer.subject === READING;
  els.statsRunning.hidden = !isCounting || isReading;
  els.statsReading.textContent = formatDuration(stats.readingSeconds);
  els.statsReadingRunning.hidden = !isReading;
  els.statsRate.textContent = formatRate(stats.done, stats.total);
  els.statsRateNote.textContent = stats.total === 0 ? `${when} 할 일이 없어요` : `할 일 ${stats.total}개 중 ${stats.done}개 완료`;
  els.statsSubjectEmpty.hidden = stats.subjectTotals.length > 0;
  els.statsSubjectEmpty.textContent = `${when} 공부 기록이 없어요.`;
  els.statsSubjects.replaceChildren(...stats.subjectTotals.map(createSubjectStat));
}

function handleStatsViewClick(e) {
  const button = e.target.closest('button');
  if (!button) return;
  settings.statsView = button.dataset.view;
  saveSettings();
  renderStats();
}

function createStatPart(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// 과목 한 줄: [과목 색] [이름] ··· [2시간 30분]
function createSubjectStat({ subject, seconds }) {
  const li = createStatPart('li', 'stat-subject');
  li.append(
    createSubjectMark(subject),
    createStatPart('span', 'subject-name', getSubjectName(subject)),
    createStatPart('span', 'stat-value', formatDuration(seconds))
  );
  return li;
}
// 요일 이름 (토 파랑, 일·공휴일 빨강, 오늘은 굵게)
function createWeekdayName(key) {
  const weekday = parseDateKey(key).getDay();
  const name = createStatPart('span', 'stat-weekday', WEEKDAY_NAMES[weekday]);
  if (weekday === 6) name.classList.add('sat');
  if (weekday === 0 || holidayMap[key]) name.classList.add('sun');
  if (key === getTodayKey()) name.classList.add('today');
  return name;
}

// 하루의 공부 시간: 위에서부터 [시간] [과목 색으로 나뉜 세로 막대] [요일]
function createDayStat(day, max, subjectOrder) {
  const li = createStatPart('li', 'stat-day');
  const text = formatDuration(day.seconds);
  const parts = [...day.subjectTotals].sort((a, b) => subjectOrder.indexOf(a.subject) - subjectOrder.indexOf(b.subject));
  // 마우스 설명: 날짜와 합계, 그 아래에 과목마다 시간과 비율
  li.title = [
    `${formatShortDate(day.key)} ${text}`,
    ...day.subjectTotals.map((item) => `${getSubjectName(item.subject)} ${formatDuration(item.seconds)} (${formatRate(item.seconds, day.seconds)})`),
  ].join('\n');
  // 좁은 칸에서는 '2시간'과 '30분'이 두 줄로 나뉘게 따로 넣어요.
  const value = createStatPart('span', 'stat-day-value');
  value.classList.toggle('zero', day.seconds === 0);
  text.split(' ').forEach((part, i) => value.append(i ? ' ' : '', createStatPart('span', 'stat-nowrap', part)));

  const column = createStatPart('div', 'stat-column');
  const bar = createStatPart('div', 'stat-column-bar');
  bar.style.height = `${(day.seconds / max) * 100}%`;
  bar.hidden = day.seconds === 0;
  bar.classList.toggle('reading', parts.some((item) => item.subject === READING)); // 요일별 독서 시간
  // 공부를 아주 조금 한 날도 과목 색이 모두 보일 만큼은 높이를 줘요 (과목마다 2px + 사이 1px)
  bar.style.minHeight = `${parts.length * 3 - 1}px`;
  bar.append(...parts.map((item) => {
    const part = createStatPart('div', 'stat-column-part');
    part.style.flexGrow = item.seconds;
    if (item.subject !== READING) part.style.background = getSubjectColor(item.subject);
    return part;
  }));
  column.append(value, bar);
  li.append(column, createWeekdayName(day.key));
  return li;
}

// 하루의 달성률: 위에서부터 [67%] [작은 막대] [2/3] [요일]
function createRateStat(day) {
  const li = createStatPart('li', 'stat-day');
  li.title = day.total === 0
    ? `${formatShortDate(day.key)} 할 일 없음`
    : `${formatShortDate(day.key)} 할 일 ${day.total}개 중 ${day.done}개 완료`;
  const rate = createStatPart('span', 'stat-rate', formatRate(day.done, day.total));
  rate.classList.toggle('zero', day.total === 0);
  const track = createStatPart('div', 'stat-track');
  const bar = createStatPart('div', 'stat-bar');
  bar.style.width = day.total === 0 ? '0' : `${(day.done / day.total) * 100}%`;
  track.style.visibility = day.total === 0 ? 'hidden' : '';
  track.appendChild(bar);
  const count = createStatPart('span', 'stat-count', day.total === 0 ? '' : `${day.done}/${day.total}`);
  li.append(rate, track, count, createWeekdayName(day.key));
  return li;
}

// ---------------------------------------------------------
// 8. 백업: JSON 파일로 내보내기 / 가져오기
// ---------------------------------------------------------
const BACKUP_APP_NAME = 'study-planner'; // 이 앱에서 만든 백업인지 알아보는 표시 (바꾸면 예전 백업을 못 읽어요)
// 백업에 담는 내용이 바뀌면 올려요. 1: 과목 목록 + 할 일 / 2: 공부 기록, 타이머 설정도 / 3: D-day도 / 4: 할 일의 copiedFrom도 (진행 중인 타이머는 넣지 않아요)
const BACKUP_VERSION = 4;

// 백업에 넣을 내용: 과목 목록, 할 일 전체(완료, 순서, 메모도 함께), 공부 기록, D-day, 타이머 설정
// 백업 파일과 백업 코드가 똑같은 내용을 써요.
function getBackupData() {
  return {
    app: BACKUP_APP_NAME,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    subjects: subjects,
    todos: todos,
    sessions: sessions,
    ddays: ddays,
    settings: settings,
  };
}

// 지금 데이터를 파일로 저장
function exportBackupFile() {
  // 사람이 열어 봐도 읽기 쉽게 줄바꿈·들여쓰기를 넣어서 저장
  const blob = new Blob([JSON.stringify(getBackupData(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  // 보이지 않는 링크를 만들어 눌러서 파일을 내려받게 합니다.
  const link = document.createElement('a');
  link.href = url;
  link.download = `스터디 플래너 백업(${getTodayKey()}).json`; // 예: 스터디 플래너 백업(2026-12-26).json
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// 백업 내용(글자)을 검사해서 할 일과 과목을 꺼내요. 이 앱의 백업이 아니면 오류를 던져요.
// (파일에서 읽은 글자와, 백업 코드를 풀어 낸 글자를 똑같이 이 함수로 검사해요)
function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('JSON 형식이 아니에요.');
  }
  if (data && data.app === 'student-calendar') {
    throw new Error('달력 앱의 백업이에요. 스터디 플래너에서 만든 백업을 골라 주세요.');
  }
  if (!data || data.app !== BACKUP_APP_NAME || !Array.isArray(data.todos) || !Array.isArray(data.subjects)) {
    throw new Error('스터디 플래너 백업이 아니에요.');
  }

  const importedTodos = normalizeTodoList(data.todos); // 형식이 틀린 할 일은 빠져요
  // 예전 백업에는 공부 기록과 설정(버전 1), D-day(버전 1, 2)가 없어요. 없으면 null (= 지금 것을 그대로 유지)
  const importedSessions = Array.isArray(data.sessions) ? normalizeSessionList(data.sessions) : null;
  const importedDdays = Array.isArray(data.ddays) ? normalizeDdayList(data.ddays) : null;
  const importedSettings = data.settings && typeof data.settings === 'object' ? normalizeSettings(data.settings) : null;
  // 백업을 만든 시각 (확인 창에 보여 줘요, 없거나 틀리면 null)
  const exportedAt = typeof data.exportedAt === 'string' && !Number.isNaN(Date.parse(data.exportedAt))
    ? new Date(data.exportedAt)
    : null;
  return {
    importedTodos,
    skipped: data.todos.length - importedTodos.length,
    importedSubjects: normalizeSubjectList(data.subjects),
    importedSessions,
    skippedSessions: importedSessions ? data.sessions.length - importedSessions.length : 0,
    importedDdays,
    skippedDdays: importedDdays ? data.ddays.length - importedDdays.length : 0,
    importedSettings,
    exportedAt,
  };
}

// 고른 파일을 읽어서, 확인을 받은 뒤 지금 데이터에 덮어씁니다.
async function importBackupFile(file) {
  let result;
  try {
    result = parseBackup(await file.text());
  } catch (e) {
    alert(`가져오지 못했어요.\n${e.message}`);
    return;
  }
  applyBackup(result, `'${file.name}' 파일`, '파일');
}

// 읽어 낸 백업을 확인 창을 거쳐 지금 데이터에 덮어써요. 가져왔으면 true, 그만두었으면 false.
//   sourceLabel: 확인 창 첫 줄에 쓸 이름 (예: "'스터디 플래너 백업(2026-12-26).json' 파일")
//   sourceWord: '파일' 또는 '코드'
function applyBackup(result, sourceLabel, sourceWord) {
  const { importedTodos, skipped, importedSubjects, importedSessions, skippedSessions, importedSettings } = result;
  const { importedDdays, skippedDdays } = result;

  // 쓸 수 있는 할 일이 하나도 없으면 지금 데이터를 지우지 않도록 여기서 멈춰요.
  // 다만 할 일이 원래 없고 과목이나 공부 기록, D-day만 있는 백업은 정상 백업이니 가져올 수 있어요.
  const hasOtherData = [importedSubjects, importedSessions, importedDdays].some((list) => list && list.length > 0);
  if (importedTodos.length === 0 && (skipped > 0 || !hasOtherData)) {
    alert(`가져올 수 있는 할 일이 없어요. ${sourceWord} 내용을 확인해 주세요.`);
    return false;
  }

  // '할 일 3개와 과목 2개, 공부 기록 5개, D-day 1개' (백업에 없는 것은 빼고)
  const countText = (todoCount, subjectCount, sessionCount, ddayCount) =>
    `할 일 ${todoCount}개와 과목 ${subjectCount}개${importedSessions ? `, 공부 기록 ${sessionCount}개` : ''}${importedDdays ? `, D-day ${ddayCount}개` : ''}`;
  const importedText = countText(
    importedTodos.length, importedSubjects.length, importedSessions && importedSessions.length, importedDdays && importedDdays.length);
  const hasNow = todos.length > 0 || subjects.length > 0 || (importedSessions && sessions.length > 0) || (importedDdays && ddays.length > 0);

  let message = `${sourceLabel}의 ${importedText}를 가져올까요?\n\n`;
  if (skipped > 0) message += `(형식이 맞지 않는 할 일 ${skipped}개는 건너뛰어요)\n\n`;
  if (skippedSessions > 0) message += `(형식이 맞지 않는 공부 기록 ${skippedSessions}개는 건너뛰어요)\n\n`;
  if (skippedDdays > 0) message += `(형식이 맞지 않는 D-day ${skippedDdays}개는 건너뛰어요)\n\n`;
  message += hasNow
    ? `⚠️ 지금 저장된 ${countText(todos.length, subjects.length, sessions.length, ddays.length)}는 모두 지워지고 ${sourceWord} 내용으로 바뀌어요.\n필요하면 먼저 '코드 복사'나 '파일 내보내기'로 백업해 두세요.`
    : '지금 저장된 할 일과 과목은 없어요.';
  const kept = []; // 예전 백업에 없어서 지금 것을 그대로 두는 것
  if (!importedSessions && sessions.length > 0) kept.push(`공부 기록 ${sessions.length}개`);
  if (!importedDdays && ddays.length > 0) kept.push(`D-day ${ddays.length}개`);
  if (kept.length > 0) message += `\n\n예전 백업이라 들어 있지 않은 것이 있어요. 지금 있는 ${kept.join('와 ')}는 그대로 둬요.`;
  if (!confirm(message)) return false;

  hideUndoToast(); // 데이터 전체가 바뀌니 되돌리기는 취소해요
  const timerTodo = timer && todos.find((todo) => todo.id === timer.todoId);
  todos = importedTodos;
  subjects = importedSubjects;
  saveTodos();
  saveSubjects();
  if (importedSessions) {
    sessions = importedSessions;
    saveSessions();
  }
  if (importedDdays) {
    ddays = importedDdays;
    saveDdays();
  }
  if (importedSettings) {
    settings = importedSettings;
    saveSettings();
  }
  // 백업 코드로 가져오면 할 일의 id가 새로 바뀌어요. 재고 있던 할 일이 백업에도 있으면 타이머를 그 할 일에 다시 이어 줘요.
  if (timerTodo && !todos.some((todo) => todo.id === timerTodo.id)) {
    const same = todos.find((todo) => ['date', 'subject', 'title'].every((key) => todo[key] === timerTodo[key]));
    if (same) {
      timer.todoId = same.id;
      saveTimer();
    }
  }
  fixSessionSubjects(); // 예전 백업에는 할 일과 과목이 어긋난 공부 기록이 있을 수 있어요
  renderSubjects();
  renderAll();
  alert(`${importedText}를 가져왔어요.`);
  return true;
}
// ---------------------------------------------------------
// 8-1. 백업 코드: 백업 내용을 글자 한 줄로 복사 / 붙여넣기 (기기 사이를 오갈 때)
//    코드 모양: '플래너백업:' + 방식 글자 1개 + 내용
//      k = 꼭 필요한 것만 골라 한글·한자로 아주 짧게 줄인 것 (줄이고 푸는 일은 backup-code.js가 해요)
//      z, j = 예전 방식 (z는 압축한 것, j는 압축하지 않은 것). 새로 만들지는 않고, 전에 복사해 둔 코드를 읽을 때만 써요.
//    풀어 낸 내용은 백업 파일과 같은 모양이라 parseBackup으로 똑같이 검사하고 덮어써요.
// ---------------------------------------------------------
const BACKUP_CODE_PREFIX = '플래너백업:';
// 코드가 잘렸거나 바뀌었을 때의 안내 (여러 곳에서 같은 말을 써요)
const BROKEN_CODE_MESSAGE = '코드가 잘렸거나 일부가 바뀌었어요. 처음부터 끝까지 빠짐없이 복사했는지 확인해 주세요.';

// 지금 데이터를 백업 코드로. 만든 코드를 바로 다시 풀어 보고, 그대로 돌아오지 않으면 오류를 던져요.
function createBackupCode() {
  const code = packBackup(getBackupData());
  const restored = unpackBackup(code);
  if (!restored || packBackup(restored) !== code) throw new Error('백업 코드 확인 실패');
  return `${BACKUP_CODE_PREFIX}k${code}`;
}

// 예전 코드(z, j) 읽기: base64 글자 → 바이트
function base64ToBytes(text) {
  const binary = atob(text); // base64가 아니면 오류
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

// 예전 코드(z)의 압축 풀기 (브라우저에 들어 있는 DecompressionStream 사용)
async function pipeBytes(bytes, stream) {
  const piped = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}


// 붙여 넣은 글자에서 백업 내용(JSON 글자)을 꺼내요. 잘못된 코드면 오류를 던져요.
async function readBackupCode(input) {
  let text = input.trim();
  // 백업 파일 내용을 그대로 붙여 넣었으면 그대로 써요.
  if (text.startsWith('{') || text.startsWith('[')) return text;
  // 메신저가 긴 글자를 여러 줄로 나누거나 띄어쓰기를 넣어도 읽히게 빈칸은 모두 빼요.
  text = text.normalize('NFC').replace(/[\s\u200b\u2060]+/g, ''); // (눈에 안 보이는 빈칸과, 첫소리·가운뎃소리로 풀린 한글도 바로잡아요)
  if (!text) throw new Error('코드를 붙여 넣어 주세요.');
  if (!text.startsWith(BACKUP_CODE_PREFIX)) {
    throw new Error(`플래너 백업 코드가 아니에요. '${BACKUP_CODE_PREFIX}'로 시작하는 코드를 붙여 넣어 주세요.`);
  }
  const kind = text[BACKUP_CODE_PREFIX.length];
  const body = text.slice(BACKUP_CODE_PREFIX.length + 1);
  if (kind === 'k') {
    const data = unpackBackup(body);
    if (!data) throw new Error(BROKEN_CODE_MESSAGE);
    return JSON.stringify({ app: BACKUP_APP_NAME, version: BACKUP_VERSION, ...data });
  }
  if (kind !== 'z' && kind !== 'j') throw new Error(BROKEN_CODE_MESSAGE);

  let bytes;
  try {
    bytes = base64ToBytes(body);
  } catch (e) {
    throw new Error(BROKEN_CODE_MESSAGE);
  }
  if (kind === 'z') {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('이 브라우저는 압축된 코드를 읽지 못해요. 브라우저를 최신 버전으로 업데이트해 주세요.');
    }
    try {
      bytes = await pipeBytes(bytes, new DecompressionStream('deflate'));
    } catch (e) {
      throw new Error(BROKEN_CODE_MESSAGE); // 잘린 압축 내용은 풀다가 오류가 나요
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (e) {
    throw new Error(BROKEN_CODE_MESSAGE);
  }
}

// '코드 복사': 바로 복사하고 알림. 브라우저가 복사를 막으면 코드를 창에 보여 줘서 직접 복사하게 해요.
async function copyBackupCode() {
  let code;
  try {
    code = createBackupCode();
  } catch (e) {
    alert('백업 코드를 만들지 못했어요. 파일 내보내기를 이용해 주세요.');
    return;
  }
  try {
    await writeClipboard(code);
    showCopiedToast();
  } catch (e) {
    openCodeDialog('show', code);
  }
}

// 클립보드에 쓰기. 브라우저가 막거나, 대답 없이 오래 기다리게 하면(1.5초) 실패로 봐요.
const CLIPBOARD_TIMEOUT_MS = 1500;
function writeClipboard(text) {
  if (!navigator.clipboard || !window.isSecureContext) return Promise.reject(new Error('복사 기능 없음'));
  return Promise.race([
    navigator.clipboard.writeText(text),
    new Promise((resolve, reject) => setTimeout(() => reject(new Error('시간 초과')), CLIPBOARD_TIMEOUT_MS)),
  ]);
}

function showCopiedToast() {
  showInfoToast(`백업 코드를 복사했어요 (할 일 ${todos.length}개)`);
}

// 백업 코드 창 열기
//   mode 'paste': 코드를 붙여 넣고 가져오기 / 'show': 자동 복사가 막혔을 때 코드를 보여 주기
function openCodeDialog(mode, code) {
  const isShow = mode === 'show';
  els.codeDialog.dataset.mode = mode;
  els.codeDialogTitle.textContent = isShow ? '백업 코드' : '백업 코드 붙여넣기';
  els.codeDialogHint.textContent = isShow
    ? "자동으로 복사하지 못했어요. '복사'를 누르거나, 아래 코드를 모두 선택해서 복사하세요."
    : "다른 기기의 플래너에서 '코드 복사'로 복사한 코드를 붙여 넣으세요.";
  els.codeText.value = isShow ? code : '';
  els.codeText.readOnly = isShow;
  els.codeSubmit.textContent = isShow ? '복사' : '가져오기';
  els.codeCancel.textContent = isShow ? '닫기' : '취소';
  els.codeError.textContent = '';
  els.codeDialog.showModal();
  els.codeText.focus();
  if (isShow) els.codeText.select();
}

// 창의 '가져오기' / '복사' 버튼
async function handleCodeSubmit(e) {
  e.preventDefault();
  els.codeError.textContent = '';

  // 보기 모드: 코드 전체를 골라서 복사
  if (els.codeDialog.dataset.mode === 'show') {
    els.codeText.focus();
    els.codeText.select();
    let copied = false;
    try {
      await writeClipboard(els.codeText.value);
      copied = true;
    } catch (err) {
      els.codeText.focus();
      els.codeText.select();
      // 예전 방식의 복사 (고른 글자를 복사). 이것도 안 되면 직접 복사하도록 안내해요.
      try {
        copied = document.execCommand('copy');
      } catch (err2) {
        copied = false;
      }
    }
    if (copied) {
      els.codeDialog.close();
      showCopiedToast();
    } else {
      els.codeError.textContent = '복사하지 못했어요. 코드를 길게 누르거나 Ctrl+C로 직접 복사해 주세요.';
    }
    return;
  }

  // 붙여넣기 모드: 코드를 풀어서 검사한 뒤 확인 창을 거쳐 덮어쓰기
  let result;
  try {
    result = parseBackup(await readBackupCode(els.codeText.value));
  } catch (err) {
    els.codeError.textContent = err.message;
    return;
  }
  const when = result.exportedAt
    ? `${formatShortDate(toDateKey(result.exportedAt))} ${String(result.exportedAt.getHours()).padStart(2, '0')}:${String(result.exportedAt.getMinutes()).padStart(2, '0')}에 만든 코드`
    : '이 코드';
  if (applyBackup(result, when, '코드')) els.codeDialog.close();
}

// 화면 전체를 지금 상태에 맞게 다시 그려요.
function renderAll() {
  renderWeek();
  renderTimer();
  renderTodos();
  renderSessions();
  renderStats();
  renderDdays();
}

// ---------------------------------------------------------
// 9. 날짜 선택과 주 이동
// ---------------------------------------------------------

// 선택한 날을 바꾸는 모든 곳(날짜 칸, 화살표, 오늘, 직접 입력, 단축키)이 이 함수를 써요.
// 다른 주로 넘어가면 날짜 칸들이 옆에서 부드럽게 밀려 들어와요.
//   미래로 가면 → 오른쪽에서, 과거로 가면 → 왼쪽에서
function selectDate(key) {
  const year = parseDateKey(key).getFullYear();
  if (year < YEAR_MIN || year > YEAR_MAX) return;

  const before = getWeekStart(state.selectedKey);
  const after = getWeekStart(key);
  if (key !== state.selectedKey) expandedMemoIds.clear(); // 다른 날로 가면 메모를 다시 접어요
  state.selectedKey = key;
  renderAll();
  // 'YYYY-MM-DD' 글자는 크기 비교가 날짜 순서와 같아요.
  if (after !== before) playSlide(after > before ? 1 : -1);
}

// 주간 보기에서 오늘을 골라 둔 상태인지
function isViewingToday() {
  return state.selectedKey === getTodayKey();
}

function playSlide(direction) {
  const grid = els.grid;
  grid.classList.remove('slide-next', 'slide-prev');
  // 빠르게 여러 번 눌러도 매번 처음부터 다시 움직이도록, 브라우저가 한 번 화면을 계산하게 합니다.
  void grid.offsetWidth;
  grid.classList.add(direction > 0 ? 'slide-next' : 'slide-prev');
}

// 며칠 옮기기: 하루(±1) 또는 한 주(±7). 한 주를 옮기면 같은 요일이 선택돼요.
function moveDays(days) {
  selectDate(shiftDateKey(state.selectedKey, days));
}

function goToToday() {
  selectDate(getTodayKey());
}

// 연도·월 입력칸에 직접 입력한 값으로 이동합니다. 그 달 1일이 있는 주로 가서 1일을 선택해요.
// 잘못된 값(빈칸, 13월, 범위 밖 연도 등)이거나 보고 있던 달 그대로면 움직이지 않아요.
function goToInputMonth() {
  const year = Number(els.yearInput.value);
  const month = Number(els.monthInput.value);
  const isValid =
    Number.isInteger(year) && year >= YEAR_MIN && year <= YEAR_MAX &&
    Number.isInteger(month) && month >= 1 && month <= 12;

  const target = isValid ? toDateKey(new Date(year, month - 1, 1)) : '';
  if (isValid && target.slice(0, 7) !== state.selectedKey.slice(0, 7)) {
    selectDate(target);
  } else {
    renderWeek(); // 이 과정에서 입력칸이 원래 값으로 돌아갑니다.
  }
}

// ---------------------------------------------------------
// 9-1. 오늘 날짜·요일 + 현재 시각 (24시간제 '시:분', 마우스를 올리면 ':초'도 보여요)
// ---------------------------------------------------------

// '2026년 10월 31일 토요일' — 요일은 날짜 칸과 같은 색 (토 파랑, 일·공휴일 빨강)
// 연도·월·일·요일을 따로따로 만들어 두어서, 자리가 모자라면 하나씩 숨길 수 있게 해요.
// 날짜가 바뀔 때만 다시 만들어요.
function updateTodayDate() {
  const key = getTodayKey();
  if (els.todayDate.dataset.key === key) return;
  els.todayDate.dataset.key = key;

  const now = parseDateKey(key);
  const part = (className, text) => {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  };
  const weekday = part('td-weekday', `${WEEKDAY_NAMES[now.getDay()]}요일`);
  if (now.getDay() === 6) weekday.classList.add('sat');
  if (now.getDay() === 0 || holidayMap[key]) weekday.classList.add('sun');

  els.todayDate.replaceChildren(
    part('td-year', `${now.getFullYear()}년`),
    part('td-month', `${now.getMonth() + 1}월`),
    part('td-day', `${now.getDate()}일`),
    weekday
  );
  fitNow(); // 글자 길이가 바뀌었을 수 있으니 (예: 9월 → 10월) 다시 맞춰요
}

// 빈 공간에 들어가는 만큼만 날짜를 보여 줘요.
// 단계(level)가 높을수록 많이 보여요. 넓어질수록 시각 → 일 → 요일 → 월 → 연도 순으로 늘어나요.
//   4: 2026년 10월 31일 토요일 19:02
//   3: 10월 31일 토요일 19:02
//   2: 31일 토요일 19:02
//   1: 31일 19:02
//   0: 19:02
// 가장 많이 보이는 단계부터 하나씩 줄여 가며, 글자가 칸 밖으로 넘치지 않는 첫 단계를 골라요.
function fitNow() {
  for (let level = 4; level >= 0; level--) {
    els.now.dataset.level = level;
    if (els.now.scrollWidth <= els.now.clientWidth) return;
  }
}

function updateClock() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  els.clockHM.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  els.clockSec.textContent = `:${pad(now.getSeconds())}`;
  els.clock.dateTime = now.toISOString();
  refreshIfNewDay();
  updateTodayDate();
}

// 플래너를 켜 둔 채 자정이 지나면 '오늘'과 '지난 날짜' 표시를 새로 계산해요.
// 오늘을 보고 있었으면 새 오늘로 옮기고, 다른 날을 보고 있었으면 그대로 둬요. (열려 있는 입력 창은 건드리지 않아요)
function refreshIfNewDay() {
  const todayKey = getTodayKey();
  if (todayKey === knownTodayKey) return;
  if (state.selectedKey === knownTodayKey) {
    state.selectedKey = todayKey;
    expandedMemoIds.clear(); // 날짜를 옮길 때처럼 메모를 다시 접어요
  }
  knownTodayKey = todayKey;
  holidayMap = buildHolidayMap(); // 해가 바뀌었으면 공휴일 표시 범위도 다시 계산
  renderAll();
}

// 창 크기가 바뀌거나 휴대폰을 가로/세로로 돌리면 날짜를 얼마나 보여 줄지 다시 맞춰요.
// (머리줄의 크기가 바뀌는 것을 지켜보다가 바뀔 때마다 fitNow 실행)
new ResizeObserver(() => fitNow()).observe(els.now.parentElement);

// 매초 정각(0.000초)에 맞춰 바뀌도록, 다음 초까지 남은 시간만큼 기다렸다가 다시 실행해요.
function startClock() {
  updateClock();
  setTimeout(startClock, 1000 - (Date.now() % 1000));
}

// ---------------------------------------------------------
// 10. 라이트/다크 모드
//    - 저장된 선택이 없으면 시스템 설정을 따릅니다. (CSS가 처리)
//    - 버튼을 누르면 <html data-theme="..."> 을 바꾸고 저장합니다.
// ---------------------------------------------------------
const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

// 지금 실제로 보이는 모드가 무엇인지 알아냅니다.
function getCurrentTheme() {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === 'light' || chosen === 'dark') return chosen;
  return systemDarkQuery.matches ? 'dark' : 'light';
}

// 테마 버튼 아이콘 (윤곽선만 있는 그림, 색은 글자색을 따라감)
const ICONS = {
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  sun:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/>' +
    '<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
};

// 버튼 아이콘을 "누르면 바뀔 모드" 기준으로 보여 줍니다.
// (지금 라이트 → 달 모양, 지금 다크 → 해 모양)
function updateThemeButton() {
  const isDark = getCurrentTheme() === 'dark';
  const label = isDark ? '라이트 모드로 전환' : '다크 모드로 전환';
  els.theme.innerHTML = isDark ? ICONS.sun : ICONS.moon;
  els.theme.setAttribute('aria-label', label);
  els.theme.title = `${label} (D)`;
}

function applySavedTheme() {
  const saved = loadSetting(STORAGE_KEYS.theme);
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
  }
  updateThemeButton();
}

function toggleTheme() {
  const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  saveSetting(STORAGE_KEYS.theme, next);
  updateThemeButton();
}

// ---------------------------------------------------------
// 10-1. 키보드 단축키 (? 키로 안내 창을 열 수 있어요)
//   S: 타이머 시작·일시정지·다시 시작 / N: 할 일 추가 창 / 1~9: 그 번째 할 일 완료 체크·해제 / Ctrl+Z: 되돌리기 (알림이 떠 있는 동안)
//   ← →: 전날·다음날 / Shift+← →: 이전·다음 주 / T: 오늘 / D: 라이트·다크 / ?: 안내 창
//   - 입력칸에 글자를 쓰는 중이면 동작하지 않아요. (연·월 입력칸의 ← → 도 그대로)
//   - 한글 입력 상태에서도 되도록 글자(e.key) 대신 키 위치(e.code)로 알아봐요.
//   - 창이 열려 있으면 동작하지 않아요. (안내 창에서 ?를 누르면 닫혀요)
// ---------------------------------------------------------
function isTypingTarget(el) {
  if (el && el.type === 'checkbox') return false; // 완료 체크 칸에는 글자를 쓰지 않으니 단축키가 돼요
  return Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)));
}

function toggleShortcutDialog() {
  if (els.shortcutDialog.open) els.shortcutDialog.close();
  else els.shortcutDialog.showModal();
}

function handleShortcutKey(e) {
  if (e.defaultPrevented || e.altKey || e.isComposing || isTypingTarget(e.target)) return;
  if (document.body.classList.contains('is-dragging')) return; // 끌어서 순서를 바꾸는 중
  if (openPicker) return; // 과목·할 일 목록이 펼쳐져 있는 중

  const openDialogs = [...document.querySelectorAll('dialog[open]')];
  const noDialog = openDialogs.length === 0;

  // Ctrl+Z (Mac은 Cmd+Z): 되돌리기 알림이 떠 있는 동안 되돌리기 (삭제, 못 한 일 오늘에 추가)
  if (e.ctrlKey || e.metaKey) {
    if (e.code === 'KeyZ' && !e.shiftKey && noDialog && pendingUndo) {
      e.preventDefault();
      undoLast();
    }
    return;
  }

  // ?: 안내 창 열기 / 닫기
  if ((e.code === 'Slash' && e.shiftKey) || e.key === '?') {
    if (!e.repeat && (noDialog || openDialogs[0] === els.shortcutDialog)) {
      e.preventDefault();
      toggleShortcutDialog();
    }
    return;
  }

  if (!noDialog) return; // 나머지는 창이 하나도 없을 때만

  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    e.preventDefault();
    const step = e.code === 'ArrowLeft' ? -1 : 1;
    moveDays(e.shiftKey ? step * 7 : step);
  } else if (e.code === 'KeyT' && !e.shiftKey && !e.repeat) {
    e.preventDefault();
    goToToday();
  } else if (e.code === 'KeyD' && !e.shiftKey && !e.repeat) {
    e.preventDefault();
    toggleTheme();
  } else if (e.code === 'KeyS' && !e.shiftKey && !e.repeat) {
    e.preventDefault();
    if (isViewingToday()) handleTimerMain();
    else showInfoToast('공부 타이머는 오늘 날짜에서만 쓸 수 있어요');
  } else if (e.code === 'KeyN' && !e.shiftKey && !e.repeat) {
    e.preventDefault(); // N이 입력칸에 글자로 들어가지 않게
    openTodoForm(null);
  } else if (/^(Digit|Numpad)[1-9]$/.test(e.code) && !e.shiftKey && !e.repeat) {
    const todo = getTodosOn(state.selectedKey)[Number(e.code.slice(-1)) - 1];
    if (todo) {
      e.preventDefault();
      toggleTodo(todo.id);
    }
  }
}

// 창 바깥(어두운 부분)을 눌렀는지: 누른 곳이 창 네모 밖이어야 해요.
// (글자를 고르다 창 밖에서 손을 떼거나, 창의 스크롤 막대를 누른 경우는 바깥이 아니에요)
function isOutsideDialog(dialog, e) {
  if (e.target !== dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
}

// ---------------------------------------------------------
// 11. 시작하기: 버튼 연결 후 첫 화면 그리기
// ---------------------------------------------------------
els.prev.addEventListener('click', () => moveDays(-7));
els.next.addEventListener('click', () => moveDays(7));
els.today.addEventListener('click', goToToday);
els.theme.addEventListener('click', toggleTheme);

// 연도·월 입력칸: Enter를 누르거나 다른 곳을 클릭하면('change') 그 달로 이동
// 칸을 누르면 숫자 전체가 선택돼서 바로 새 숫자를 쳐 넣을 수 있어요.
[els.yearInput, els.monthInput].forEach((input) => {
  input.addEventListener('change', goToInputMonth);
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur(); // Enter 후 입력칸에서 빠져나오기
  });
});

// 날짜 칸 클릭 → 그날을 선택
// (칸이 매번 새로 만들어지므로, 칸마다가 아니라 주간 보기 전체에 한 번만 연결합니다)
els.grid.addEventListener('click', (e) => {
  const cell = e.target.closest('.day');
  if (cell) selectDate(cell.dataset.date);
});
els.grid.addEventListener('keydown', (e) => {
  const cell = e.target.closest('.day');
  if (cell && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    selectDate(cell.dataset.date);
  }
});

// 과목: 끌어서 순서 바꾸기, 추가/수정 창
makeSortable(els.subjectList, reorderSubjects);
els.addSubject.addEventListener('click', () => openSubjectForm(null));
els.subjectForm.addEventListener('submit', handleSubjectSubmit);
els.subjectCancel.addEventListener('click', () => els.subjectDialog.close());
els.subjectDelete.addEventListener('click', deleteSubject);
els.subjectColor.addEventListener('input', updateColorSelection); // '직접 고르기'로 색을 바꿨을 때

// 할 일: 추가, 끌어서 순서 바꾸기
els.addTodo.addEventListener('click', () => openTodoForm(null));
makeSortable(els.todoList, reorderTodos);
// 창 폭이 바뀌면 메모 줄 수도 달라지니 '더 보기' 버튼을 다시 맞춰요.
window.addEventListener('resize', updateMemoToggles);

// 할 일 추가/수정 창: 취소, Esc, 바깥 클릭으로 닫혀요. (바깥 클릭은 바뀐 내용이 있으면 먼저 물어봐요)
els.todoForm.addEventListener('submit', handleTodoSubmit);
els.formCancel.addEventListener('click', () => els.todoDialog.close());
els.undoBtn.addEventListener('click', undoLast);


// 공부 타이머
els.timerModes.addEventListener('click', handleModeClick);
els.statsViews.addEventListener('click', handleStatsViewClick);
els.timerMain.addEventListener('click', handleTimerMain);
els.timerFinish.addEventListener('click', handleTimerFinish);
els.focusMinutes.addEventListener('change', () => handleMinutesChange(els.focusMinutes, 'focusMinutes', FOCUS_MINUTES_MAX));
els.breakMinutes.addEventListener('change', () => handleMinutesChange(els.breakMinutes, 'breakMinutes', BREAK_MINUTES_MAX));
[els.focusMinutes, els.breakMinutes].forEach((input) => {
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
});
els.timerAlertNext.addEventListener('click', handleTimerMain);
els.timerAlertClose.addEventListener('click', () => {
  closedAlertId = timer ? timer.id : null;
  els.timerAlert.hidden = true;
});
els.longForm.addEventListener('submit', handleLongSubmit);
els.longCancel.addEventListener('click', () => els.longDialog.close()); // 취소하면 타이머는 계속 돌아가요
// 새로고침한 뒤에도 소리가 나도록, 뽀모도로를 재는 동안 화면을 누르면 소리 장치를 켜 둬요.
['pointerdown', 'keydown'].forEach((type) => {
  document.addEventListener(type, () => {
    if (timer && timer.mode === 'pomodoro') unlockAlarm();
  });
});

// 공부 기록: 추가/수정 창
els.addSession.addEventListener('click', () => openSessionForm(null));
els.sessionViews.addEventListener('click', handleSessionViewClick);
els.statsReadingMark.appendChild(createSubjectMark(READING));
els.sessionForm.addEventListener('submit', handleSessionSubmit);
els.sessionCancel.addEventListener('click', () => els.sessionDialog.close());

// D-day: 추가/수정 창
els.addDday.addEventListener('click', () => openDdayForm(null));
els.ddayForm.addEventListener('submit', handleDdaySubmit);
els.ddayDelete.addEventListener('click', deleteDday);
els.ddayCancel.addEventListener('click', () => els.ddayDialog.close());

// 백업 코드: 복사 / 붙여넣기 창 (취소 버튼, 바깥 클릭, Esc로 닫혀요)
els.copyCodeBtn.addEventListener('click', copyBackupCode);
els.pasteCodeBtn.addEventListener('click', () => openCodeDialog('paste'));
els.codeForm.addEventListener('submit', handleCodeSubmit);
els.codeCancel.addEventListener('click', () => els.codeDialog.close());
els.codeDialog.addEventListener('click', (e) => {
  if (isOutsideDialog(els.codeDialog, e)) els.codeDialog.close();
});
// 다시 붙여 넣으면 지난 오류 문구는 지워요.
els.codeText.addEventListener('input', () => {
  els.codeError.textContent = '';
});

// 백업 파일: 내보내기 / 가져오기
els.exportBtn.addEventListener('click', exportBackupFile);
els.importBtn.addEventListener('click', () => els.importFile.click()); // 파일 고르는 창 열기
els.importFile.addEventListener('change', () => {
  const file = els.importFile.files[0];
  if (file) importBackupFile(file);
  els.importFile.value = ''; // 같은 파일을 다시 골라도 동작하도록 비워 둠
});

// 플래너를 두 탭에 열어 두었을 때: 다른 탭에서 바꾼 내용을 바로 불러와요.
// (이렇게 하지 않으면 예전 내용을 들고 있던 탭이 새 내용을 덮어쓸 수 있어요)
window.addEventListener('storage', (e) => {
  const { theme, ...dataKeys } = STORAGE_KEYS; // 테마는 탭마다 따로 둬요
  if (!Object.values(dataKeys).includes(e.key)) return;
  todos = loadTodos();
  subjects = loadSubjects();
  sessions = loadSessions();
  ddays = loadDdays();
  settings = normalizeSettings(loadJson(STORAGE_KEYS.settings));
  timer = loadTimer();
  scheduleTimer();
  renderSubjects();
  renderAll();
});

// 키보드 단축키, 단축키 안내 창 (닫기 버튼, 바깥 클릭, Esc로 닫혀요)
document.addEventListener('keydown', handleShortcutKey);
els.shortcutClose.addEventListener('click', () => els.shortcutDialog.close());
els.shortcutDialog.addEventListener('click', (e) => {
  if (isOutsideDialog(els.shortcutDialog, e)) els.shortcutDialog.close();
});

// 직접 모드를 고르지 않은 상태에서 시스템 설정이 바뀌면 버튼 아이콘도 맞춰 줍니다.
systemDarkQuery.addEventListener('change', updateThemeButton);

// 다른 탭을 보다가 돌아왔을 때 날짜가 바뀌어 있으면 바로 새로 그려요.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  refreshIfNewDay();
  updateTimer(); // 다른 탭을 보는 동안 늦어진 시간 표시와 알림도 바로 맞춰요
});

applySavedTheme();
fixSessionSubjects();
buildColorOptions();
renderSubjects();
renderAll();
startClock();
scheduleTimer();
updateTimer(); // 창이 닫혀 있는 동안 뽀모도로 시간이 끝났으면 지금 기록해요
