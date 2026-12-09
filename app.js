'use strict';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const bubuDialog = document.querySelector('#bubu-dialog');
const backupFile = document.querySelector('#backup-file');
const bankName = 'high-voltage-electrician';
const storageKey = 'high-voltage-electrician-v1';
const milestoneSize = 150;
const animationCount = 7;
const allTypes = Object.keys(TYPES);
const modes = { practice: '练习模式', memory: '背题模式', exam: '模拟考试', wrong: '错题重练', saved: '收藏复习' };
const byId = new Map(BANK.map(question => [question.id, question]));
const letter = index => String.fromCharCode(65 + index);
const escapeText = value => String(value).replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);
const sameAnswer = (selected, answer) =>
  selected.length === answer.length && answer.every(index => selected.includes(index));

function emptyState() {
  return { attempts: {}, saved: {}, session: null, result: null };
}

function cleanAnswers(source) {
  const answers = {};
  for (const [id, values] of Object.entries(source ?? {})) {
    const question = byId.get(id);
    if (!question || !Array.isArray(values)) continue;
    const selected = [...new Set(values)].filter(i => Number.isInteger(i) && i >= 0 && i < question.options.length);
    if (selected.length === 1) answers[id] = selected;
  }
  return answers;
}

function cleanSession(source) {
  if (!source || !Object.hasOwn(modes, source.mode) || !Array.isArray(source.ids)) return null;
  const ids = [...new Set(source.ids)].filter(id => byId.has(id));
  if (!ids.length || (source.mode === 'exam' && !Number.isFinite(source.deadline))) return null;
  const answers = cleanAnswers(source.answers);
  const run = {
    mode: source.mode,
    ids, answers,
    submitted: Object.fromEntries(ids.filter(id => answers[id] && source.submitted?.[id] === true).map(id => [id, true])),
    viewed: source.mode === 'memory' ? Object.fromEntries(ids.filter(id => source.viewed?.[id] === true).map(id => [id, true])) : {},
    index: Number.isInteger(source.index) ? Math.max(0, Math.min(source.index, ids.length - 1)) : 0,
    deadline: source.mode === 'exam' ? source.deadline : null
  };
  run.celebrated = Number.isInteger(source.celebrated) ? Math.min(milestoneFor(run), Math.max(0, source.celebrated)) : 0;
  return run;
}

function restore(source) {
  const valid = emptyState();
  for (const [id, latest] of Object.entries(source?.attempts ?? {})) {
    if (byId.has(id) && typeof latest === 'boolean') valid.attempts[id] = latest;
  }
  for (const [id, level] of Object.entries(source?.saved ?? {})) {
    if (byId.has(id) && Number.isInteger(level) && level >= 1 && level <= 4) valid.saved[id] = level;
  }
  valid.session = cleanSession(source?.session);
  valid.result = cleanSession(source?.result);
  return valid;
}

function readState() {
  try {
    return restore(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    return emptyState();
  }
}

let state = readState();
let screen = 'home';
let result = state.result;
let reviewIndex = 0;
let recordsFilter = 0;
let config = null;
let storageUnavailable = false;

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    storageUnavailable = true;
  }
}

function announce(message) {
  document.querySelector('#announcement').textContent = message;
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function button(action, label, style = '', value = '', disabled = false) {
  return `<button type="button" class="button ${style}" data-action="${action}" data-value="${value}" ${disabled ? 'disabled' : ''}>${label}</button>`;
}
function chip(action, label, value, selected) {
  return `<button type="button" class="chip" data-action="${action}" data-value="${value}" aria-pressed="${selected}">${label}</button>`;
}
function pageTitle(title, note = '') {
  return `<div class="page-head"><h1 tabindex="-1" id="page-title">${title}</h1>${note ? `<p class="muted">${note}</p>` : ''}</div>`;
}
function homeLink() {
  return '<button type="button" class="text-button" data-action="home">返回首页</button>';
}
function poolFor(types) {
  return BANK.filter(q => types.includes(q.type));
}
function wrongIds() {
  return Object.keys(state.attempts).filter(id => !state.attempts[id]);
}

function home() {
  const solved = Object.keys(state.attempts).length;
  const modeItems = [
    ['practice', '练', '顺序或随机出题，作答后看参考答案'],
    ['memory', '背', '直接查看参考答案'],
    ['exam', '考', '限时作答，交卷后查看得分']
  ];
  return `<section class="hero">
    <div class="hero-art" aria-hidden="true">ϟ</div>
    <h1 tabindex="-1" id="page-title">高压电工刷题</h1>
    <p>${BANK.length} 道高压电工题，涵盖单选和判断。</p>
    ${state.session ? button('resume', '继续' + modes[state.session.mode]) : button('setup', '开始练习', '', 'practice')}
  </section>
  <div class="dashboard">
    <section class="panel">
      <div class="section-head"><h2>学习模式</h2></div>
      <div class="mode-list">${modeItems.map(([mode, symbol, note]) => `
        <button type="button" class="mode" data-action="setup" data-value="${mode}">
          <span class="mode-icon" aria-hidden="true">${symbol}</span><span><b>${modes[mode]}</b><small>${note}</small></span>
        </button>`).join('')}</div>
      <div class="stats">
        ${allTypes.map(type => `<div><strong>${poolFor([type]).length}</strong>${TYPES[type]}</div>`).join('')}
      </div>
    </section>
    <section class="panel">
      <div class="section-head"><h2>高压电工题库</h2><small>已作答 ${solved} / ${BANK.length} 题</small></div>
      <p class="bank-source">题源为 e电工云课堂。</p>
      <div class="quick">
        <button type="button" data-action="wrong">错题本 · ${wrongIds().length}</button>
        <button type="button" data-action="saved">收藏夹 · ${Object.keys(state.saved).length}</button>
      </div>
    </section>
  </div>`;
}

function setupView() {
  const available = poolFor(config.types).length;
  const exam = config.mode === 'exam';
  const count = Math.min(config.count || available, available);
  return `<div class="narrow">${homeLink()}
    ${pageTitle(modes[config.mode], '设置本轮的题目范围。')}
    <section class="panel">
      <fieldset class="field"><legend>题型</legend><div class="row">
        ${chip('type-all', '全部', '', config.types.length === allTypes.length)}
        ${allTypes.map(type => chip('type', TYPES[type], type, config.types.includes(type))).join('')}
      </div></fieldset>
      ${exam ? `<fieldset class="field"><legend>考试设置</legend><div class="row">
        <label class="input-label">题数 <input id="exam-count" type="number" inputmode="numeric" min="1" max="${available || 1}" value="${count || 1}"></label>
        <label class="input-label">时长 <input id="exam-minutes" type="number" inputmode="numeric" min="1" max="180" value="${config.minutes}"> 分钟</label>
      </div></fieldset>` : `<fieldset class="field"><legend>出题顺序</legend><div class="row">
        ${chip('order', '顺序', 'ordered', config.order === 'ordered')}${chip('order', '随机', 'random', config.order === 'random')}
      </div></fieldset>`}
      <div class="row spread actions"><span class="muted">可用 ${available} 题</span>
        ${button('start', exam ? '开始计时' : config.mode === 'memory' ? '开始背题' : '开始练习', 'primary', '', !available)}
      </div>
      ${config.mode === 'practice' || config.mode === 'memory' ? '<p class="notice">每累计 150 道题，布布会出来打个招呼。</p>' : ''}
      ${state.session ? '<p class="notice">开始新一轮后，首页的续练入口会切换到新一轮。</p>' : ''}
    </section>
  </div>`;
}

function quizView(review = false) {
  const run = review ? result : state.session;
  const index = review ? reviewIndex : run.index;
  const question = byId.get(run.ids[index]);
  const selected = (!review || run.submitted[question.id]) ? run.answers[question.id] ?? [] : [];
  const memory = run.mode === 'memory';
  const exam = run.mode === 'exam';
  const revealed = review || memory || (!exam && run.submitted[question.id]);
  const correct = sameAnswer(selected, question.answer);
  const choiceList = question.options.map((option, i) => {
    const isChoice = selected.includes(i);
    const isAnswer = revealed && question.answer.includes(i);
    const style = isAnswer ? 'good' : revealed && isChoice ? 'bad' : '';
    const description = isAnswer ? '，正确选项' : revealed && isChoice ? '，已选，错误' : '';
    return `<button type="button" data-action="option" data-value="${i}" class="option ${style}"
      aria-pressed="${isChoice}" ${revealed ? 'disabled' : ''}><span class="letter" aria-hidden="true">${letter(i)}</span><span class="question-text">${escapeText(option)}<span class="sr-only">${description}</span></span></button>`;
  }).join('');
  const answer = question.answer[0];
  const optionText = letter(answer) + ' ' + escapeText(question.options[answer]);
  const explanation = question.explanation ? `<p class="question-text"><strong>解析</strong>　${escapeText(question.explanation)}</p>` : '';
  const level = state.saved[question.id] ?? 0;
  const status = memory ? '正确答案' : correct ? '回答正确' : selected.length ? '回答错误' : '未作答';
  const answered = run.ids.filter(id => exam ? run.answers[id] : run.submitted[id]).length;
  return `<div class="narrow">
    <div class="row spread"><button type="button" class="text-button" data-action="${review ? 'result' : 'home'}">${review ? '返回结果' : '返回首页'}</button>
      ${exam && !review ? '<strong id="timer" role="timer" aria-label="考试剩余时间"></strong>' : ''}
    </div>
    <section class="panel">
      <div class="quiz-meta row spread"><span>${review ? '答案回顾' : modes[run.mode]} · 第 ${index + 1} / ${run.ids.length} 题</span>
        ${button('favorite', level ? '已收藏 · ' + ['','一','二','三','四'][level] + '级' : '收藏', 'soft', question.id)}
      </div>
      <progress class="meter" value="${index + 1}" max="${run.ids.length}" aria-label="当前题号"></progress>
      <div class="row"><span class="tag">高压电工</span><span class="tag">${TYPES[question.type]}</span></div>
      <h1 class="question question-text" id="page-title" tabindex="-1">${escapeText(question.title)}</h1>
      <div class="option-list" role="group" aria-labelledby="page-title">${choiceList}</div>
      ${revealed ? `<div class="feedback"><p class="${!memory && !correct ? 'incorrect' : 'correct'}"><strong>${status}</strong></p>
        <p class="question-text">答案　${optionText}</p>${explanation}</div>` : ''}
    </section>
    <div class="quiz-actions">
      ${button('previous', '上一题', '', '', index === 0)}${button('sheet', '答题卡')}
      ${index < run.ids.length - 1 ? button('next', '下一题', 'primary') : review ? button('result', '结果', 'primary') : button('finish', exam ? '交卷' : '完成', 'primary')}
    </div>
    ${exam && !review && index < run.ids.length - 1 ? `<div class="row spread"><span class="muted">已答 ${answered} / ${run.ids.length}</span>${button('finish', '交卷', 'soft')}</div>` : ''}
  </div>`;
}

function recordsView() {
  const saved = screen === 'saved';
  const ids = saved ? Object.keys(state.saved).filter(id => !recordsFilter || state.saved[id] === recordsFilter) : wrongIds();
  const note = saved ? '可按收藏等级复习。' : '练习或考试中答错的题会出现在这里，答对后移出。';
  return `<div class="narrow">${homeLink()}${pageTitle(saved ? '收藏夹' : '错题本', note)}
    <section class="panel">
      ${saved ? `<div class="row">${['全部', '一级', '二级', '三级', '四级'].map((title, i) => chip('filter-saved', title, i, i === recordsFilter)).join('')}</div>` : ''}
      <div class="row spread actions"><span class="muted">共 ${ids.length} 题</span>${button('drill', '开始复习', 'primary', '', ids.length === 0)}</div>
      ${ids.length ? ids.map(id => `<button type="button" class="review-button" data-action="drill" data-value="${id}"><span class="tag">${TYPES[byId.get(id).type]}</span> ${escapeText(byId.get(id).title)}</button>`).join('') :
        `<p class="empty">${saved ? '这个范围内暂无收藏。' : '暂无错题。'}</p>`}
    </section></div>`;
}

function resultView() {
  const count = result.ids.length;
  const answered = result.ids.filter(id => result.submitted[id]).length;
  const correct = result.ids.filter(id => result.submitted[id] && sameAnswer(result.answers[id] ?? [], byId.get(id).answer)).length;
  const memory = result.mode === 'memory';
  const exam = result.mode === 'exam';
  const score = answered ? (100 * correct / (exam ? count : answered)).toFixed(1).replace(/\.0$/, '') : '0';
  return `<div class="narrow">${homeLink()}${pageTitle(exam ? '考试结果' : '本轮已结束')}
  <section class="panel">
    <div class="stats" style="margin-top:0">
      <div><strong>${count}</strong>本轮题数</div>
      <div><strong>${memory ? Object.keys(result.viewed).length : answered}</strong>${memory ? '已背题数' : '已答题数'}</div>
      <div><strong>${memory ? '—' : score + (exam ? '' : '%')}</strong>${memory ? '背题模式' : exam ? '得分 / 100' : '正确率'}</div>
    </div>
    ${!memory ? `<p class="notice">答对 ${correct} 题，答错 ${answered - correct} 题，未答 ${count - answered} 题。</p>` : ''}
    <div class="row actions">${button('review', '回顾本轮', 'primary')}${button('home', '返回首页')}</div>
  </section></div>`;
}

function render(focus = false) {
  const views = { home, setup: setupView, quiz: quizView, review: () => quizView(true), wrong: recordsView, saved: recordsView, result: resultView };
  app.innerHTML = views[screen]();
  tick();
  if (focus) {
    window.scrollTo(0, 0);
    document.querySelector('#page-title')?.focus({ preventScroll: true });
  }
  showMilestone();
}

function milestoneFor(run) {
  const completed = run.mode === 'memory' ? run.viewed : run.submitted;
  return Math.floor(Object.keys(completed).length / milestoneSize);
}

function showMilestone() {
  if (screen !== 'quiz' || bubuDialog.open) return;
  const run = state.session;
  if (run.mode !== 'practice' && run.mode !== 'memory') return;
  const id = run.ids[run.index];
  if (run.mode === 'memory' && !run.viewed[id]) {
    run.viewed[id] = true;
    persist();
  }
  if (milestoneFor(run) <= run.celebrated) return;
  const animation = run.celebrated % animationCount + 1;
  const count = (run.celebrated + 1) * milestoneSize;
  document.querySelector('#bubu-title').textContent = `已${run.mode === 'memory' ? '背完' : '答完'} ${count} 题`;
  document.querySelector('#bubu-animation').src = `bubu-${animation}.gif`;
  bubuDialog.showModal();
}

function show(next) {
  if (dialog.open) dialog.close();
  screen = next;
  render(true);
}

function refresh(action, value) {
  render();
  [...app.querySelectorAll('button')].find(b => b.dataset.action === action && (b.dataset.value ?? '') === value && !b.disabled)?.focus({ preventScroll: true });
}

function openDialog(title, content) {
  dialog.innerHTML = `<div class="row spread"><h2 id="dialog-title">${title}</h2>${button('close', '关闭')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
}

function showSheet(page) {
  const reviewing = screen === 'review';
  const run = reviewing ? result : state.session;
  const current = reviewing ? reviewIndex : run.index;
  const pageSize = 60;
  const pageCount = Math.ceil(run.ids.length / pageSize);
  const selectedPage = page ?? Math.floor(current / pageSize);
  const start = selectedPage * pageSize;
  const isAnswered = id => run.mode === 'exam' && !reviewing ? run.answers[id] : run.submitted[id];
  const questions = run.ids.slice(start, start + pageSize).map((id, offset) => {
    const index = start + offset;
    return button('jump', String(index + 1), (isAnswered(id) ? 'answered ' : '') + (index === current ? 'current' : ''), index);
  }).join('');
  openDialog('答题卡', `
    <p class="notice">${run.mode === 'memory' ? '点题号跳转。' : '蓝底表示已作答。'}</p>
    <form id="sheet-jump" class="row actions">
      <label class="input-label">跳到第 <input name="number" required type="number" inputmode="numeric" min="1" max="${run.ids.length}" value="${current + 1}"> 题</label>
      <button class="button soft" type="submit">跳转</button>
    </form>
    <div class="sheet">${questions}</div>
    ${pageCount > 1 ? `<div class="row spread actions">
      ${button('sheet-page', '上一页', '', selectedPage - 1, selectedPage === 0)}
      <span class="muted">${selectedPage + 1} / ${pageCount} 页</span>
      ${button('sheet-page', '下一页', '', selectedPage + 1, selectedPage === pageCount - 1)}
    </div>` : ''}`);
  if (page !== undefined) dialog.querySelector('[data-action="jump"]')?.focus({ preventScroll: true });
}

function begin(mode, ids, minutes = 0) {
  state.session = { mode, ids, index: 0, answers: {}, submitted: {}, viewed: {}, celebrated: 0, deadline: mode === 'exam' ? Date.now() + minutes * 60000 : null };
  persist();
  show('quiz');
}

function currentQuestion() {
  return byId.get(state.session.ids[state.session.index]);
}

function advance(index) {
  const run = screen === 'review' ? result : state.session;
  if (!Number.isInteger(index) || index < 0 || index >= run.ids.length) return;
  if (screen === 'review') reviewIndex = index;
  else {
    run.index = index;
    persist();
  }
  show(screen);
}

function submitChoice() {
  const run = state.session;
  const q = currentQuestion();
  if (run.submitted[q.id] || !run.answers[q.id]?.length) return;
  run.submitted[q.id] = true;
  const correct = sameAnswer(run.answers[q.id], q.answer);
  state.attempts[q.id] = correct;
  persist();
  render();
  announce(correct ? '回答正确' : '回答错误');
  if (!bubuDialog.open) app.querySelector('[data-action="next"], [data-action="finish"]')?.focus({ preventScroll: true });
}

function finish(run = state.session) {
  if (!run) return;
  if (run.mode === 'exam') {
    for (const id of run.ids) {
      if (!run.answers[id]) continue;
      run.submitted[id] = true;
      state.attempts[id] = sameAnswer(run.answers[id], byId.get(id).answer);
    }
  }
  result = state.result = run;
  state.session = null;
  persist();
  if (screen === 'quiz') show('result');
  else if (screen === 'home') render();
}

function tick() {
  const run = state.session;
  if (run?.mode !== 'exam') return;
  const remaining = Math.max(0, Math.ceil((run.deadline - Date.now()) / 1000));
  const timer = document.querySelector('#timer');
  if (timer) timer.textContent = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  if (!remaining) finish(run);
}

function exportBackup() {
  const blob = new Blob([JSON.stringify({ version: 1, bank: bankName, data: state }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = '高压电工刷题-学习记录.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

let pendingImport = null;
backupFile.addEventListener('change', async () => {
  const file = backupFile.files[0];
  backupFile.value = '';
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error('文件过大');
    const backup = JSON.parse(await file.text());
    if (backup.version !== 1 || backup.bank !== bankName || !backup.data || typeof backup.data.attempts !== 'object' ||
        !backup.data.attempts || typeof backup.data.saved !== 'object' || !backup.data.saved ||
        Array.isArray(backup.data.attempts) || Array.isArray(backup.data.saved)) throw new Error('格式不符');
    pendingImport = restore(backup.data);
    openDialog('恢复学习记录', `<p class="notice">恢复后会用备份中的进度、错题和收藏替换当前浏览器里的记录。</p><div class="row actions">${button('apply-import', '确认恢复', 'primary')}</div>`);
  } catch {
    openDialog('无法读取备份', '<p class="notice">请使用高压电工刷题网站导出的学习记录 JSON 文件。</p>');
  }
});

const actions = {
  home: () => show('home'),
  setup: (mode) => { config = { mode, types: [...allTypes], order: 'ordered', count: 20, minutes: 15 }; show('setup'); },
  'type-all': () => { config.types = [...allTypes]; refresh('type-all', ''); },
  type: (type) => {
    if (!config.types.includes(type)) config.types.push(type);
    else config.types = config.types.filter(item => item !== type);
    refresh('type', type);
  },
  order: (value) => { config.order = value; refresh('order', value); },
  resume: () => show('quiz'),
  start: () => {
    const exam = config.mode === 'exam';
    let ids = poolFor(config.types).map(q => q.id);
    if (exam) {
      const count = document.querySelector('#exam-count');
      const minutes = document.querySelector('#exam-minutes');
      if (!count.reportValidity() || !minutes.reportValidity() || !count.value || !minutes.value) {
        if (!count.value || !minutes.value) (count.value ? minutes : count).focus();
        return;
      }
      ids = shuffle(ids).slice(0, count.valueAsNumber);
      config.minutes = minutes.valueAsNumber;
    } else if (config.order === 'random') ids = shuffle(ids);
    if (ids.length) begin(config.mode, ids, config.minutes);
  },
  option: (value) => {
    const q = currentQuestion();
    const run = state.session;
    const i = Number(value);
    if (run.mode === 'memory' || run.submitted[q.id]) return;
    run.answers[q.id] = [i];
    if (run.mode !== 'exam') submitChoice();
    else { persist(); refresh('option', value); }
  },
  previous: () => advance((screen === 'review' ? reviewIndex : state.session.index) - 1),
  next: () => advance((screen === 'review' ? reviewIndex : state.session.index) + 1),
  'accept-bubu': () => {
    if (!bubuDialog.open) return;
    state.session.celebrated += 1;
    persist();
    bubuDialog.close();
    document.querySelector('#bubu-animation').removeAttribute('src');
    showMilestone();
    if (!bubuDialog.open) app.querySelector('[data-action="next"], [data-action="finish"]')?.focus({ preventScroll: true });
  },
  jump: (value) => advance(Number(value)),
  sheet: () => showSheet(),
  'sheet-page': (value) => showSheet(Number(value)),
  favorite: (id) => {
    const level = state.saved[id] ?? 0;
    openDialog('收藏等级', `<div class="row actions">${['取消收藏', '一级', '二级', '三级', '四级'].map((label, i) =>
      chip('favorite-level', label, id + ':' + i, i === level)).join('')}</div>`);
  },
  'favorite-level': (value) => {
    const [id, level] = value.split(':');
    if (Number(level)) state.saved[id] = Number(level);
    else delete state.saved[id];
    persist();
    dialog.close();
    refresh('favorite', id);
  },
  finish: () => {
    const run = state.session;
    if (run.mode !== 'exam') { finish(); return; }
    const unanswered = run.ids.filter(id => !run.answers[id]).length;
    openDialog('提交试卷', `<p class="notice">${unanswered ? '还有 ' + unanswered + ' 题未作答。' : '已完成所有题目。'}交卷后查看分数和答案。</p>
      <div class="row actions">${button('confirm-finish', '确认交卷', 'primary')}</div>`);
  },
  'confirm-finish': () => finish(),
  review: () => { reviewIndex = 0; show('review'); },
  result: () => show('result'),
  wrong: () => show('wrong'),
  saved: () => { recordsFilter = 0; show('saved'); },
  'filter-saved': (value) => { recordsFilter = Number(value); refresh('filter-saved', value); },
  drill: (id) => {
    const ids = id ? [id] : screen === 'wrong' ? wrongIds() : Object.keys(state.saved).filter(key => !recordsFilter || state.saved[key] === recordsFilter);
    if (!ids.length) return;
    if (state.session) {
      openDialog('开始复习', `<p class="notice">开始复习后，首页的续练入口会切换到这轮复习。</p><div class="row actions">${button('confirm-drill', '开始复习', 'primary', id)}</div>`);
    } else begin(screen, ids);
  },
  'confirm-drill': (id) => {
    const ids = id ? [id] : screen === 'wrong' ? wrongIds() : Object.keys(state.saved).filter(key => !recordsFilter || state.saved[key] === recordsFilter);
    if (ids.length) begin(screen, ids);
  },
  records: () => openDialog('学习记录', `<p class="notice">${storageUnavailable ? '浏览器暂时无法保存记录，可导出本次学习记录。' : '进度、错题和收藏保存在当前浏览器。导出备份后，可在其他设备恢复。'}</p>
    <div class="row actions">${button('export', '导出备份', 'primary')}${button('import', '恢复备份')}${state.result ? button('last-result', '上次结果') : ''}</div>`),
  'last-result': () => { result = state.result; show('result'); },
  export: exportBackup,
  import: () => backupFile.click(),
  'apply-import': () => {
    if (!pendingImport) return;
    state = pendingImport;
    pendingImport = null;
    result = state.result;
    persist();
    show('home');
    announce('已恢复学习记录');
  },
  close: () => dialog.close()
};

document.addEventListener('input', event => {
  if (event.target.id === 'exam-count') config.count = event.target.valueAsNumber;
  if (event.target.id === 'exam-minutes') config.minutes = event.target.valueAsNumber || 15;
});
document.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]');
  if (!control || control.disabled) return;
  const { action, value = '' } = control.dataset;
  actions[action]?.(value);
});
dialog.addEventListener('submit', event => {
  if (event.target.id !== 'sheet-jump') return;
  event.preventDefault();
  advance(event.target.elements.number.valueAsNumber - 1);
});
bubuDialog.addEventListener('cancel', event => event.preventDefault());

render();
setInterval(tick, 300);
