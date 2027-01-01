/* ============ Xigai-Recite · 习概背诵助手 ============ */
(function () {
'use strict';

const DATA = window.RECITE_DATA;
const STORE_KEY = 'xigai_recite_v1';

/* ---------------- helpers ---------------- */
const $ = (id) => document.getElementById(id);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = (n) => (n < 10 ? '0' : '') + n;
function dstr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function todayISO() { return dstr(new Date()); }
function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return dstr(d); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function norm(s) { return String(s || '').replace(/[\s，。、；：！？“”‘’（）()《》〈〉·—\-.,;:!?\[\]【】]/g, ''); }
let toastTimer = null;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2300);
}

/* ---------------- state ---------------- */
function defaultState() {
  return {
    version: 1, srs: {}, stars: {}, log: {}, dailyNew: {},
    settings: { dailyGoal: 25, newPerDay: 15, ttsRate: 0.95, mode: 'recall' },
    libChapter: 'intro'
  };
}
let state = loadState();
function loadState() {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return base;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return base;
    const out = Object.assign(base, d);
    out.settings = Object.assign(base.settings, d.settings || {});
    if (!out.srs) out.srs = {};
    if (!out.stars) out.stars = {};
    if (!out.log) out.log = {};
    if (!out.dailyNew) out.dailyNew = {};
    return out;
  } catch (e) { return base; }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('保存失败：浏览器存储空间不足'); }
  }, 100);
}
function flushSave() { clearTimeout(saveTimer); try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }

/* ---------------- build cards ---------------- */
const TYPE_META = {
  essay: { label: '论述/材料题', icon: '论', cls: 'qi-essay' },
  section: { label: '要点简答', icon: '答', cls: 'qi-section' },
  term: { label: '提法速记', icon: '词', cls: 'qi-term' },
  pitfall: { label: '易错辨析', icon: '辨', cls: 'qi-pitfall' },
  reminder: { label: '考前提醒', icon: '醒', cls: 'qi-reminder' },
  summary: { label: '一句话记忆', icon: '记', cls: 'qi-summary' }
};
const CARDS = [];
const cardMap = Object.create(null);
function addCard(c) {
  c.typeLabel = TYPE_META[c.type] ? TYPE_META[c.type].label : c.type;
  c.answerText = c.blocks.join('\n');
  c.chLabel = c.chShort;
  CARDS.push(c);
  cardMap[c.id] = c;
  return c;
}
function sectionQuestion(title) {
  let t = String(title || '').replace(/^（[一二三四五六七八九十]+）\s*/, '').trim();
  if (!t) return '请概述这一部分的答案要点。';
  if (/[？?]$/.test(t)) return t;
  if (/(如何|怎样|为什么|为何|什么|何处|何在|哪些)/.test(t)) return t + '？';
  return '如何理解' + t + '？';
}

DATA.chapters.forEach((ch) => {
  // 每个“学习要点”小节整理成一道“题目—答案要点”题
  (ch.sections || []).forEach((sec, si) => {
    const points = (sec.items || []).map((it, ii) => '（' + (ii + 1) + '）' + (it.label ? it.label + '：' : '') + it.text);
    if (!points.length) return;
    addCard({
      id: ch.id + '-qs-' + si, chId: ch.id, chShort: ch.short, chTitle: ch.title, type: 'section', group: 'main',
      prompt: sectionQuestion(sec.title), cue: '答案要点 · 共 ' + points.length + ' 点', blocks: points
    });
  });
  // 重点阐释 = 论述/材料题
  (ch.essays || []).forEach((e, i) => addCard({
    id: ch.id + '-es-' + i, chId: ch.id, chShort: ch.short, chTitle: ch.title, type: 'essay', group: 'main',
    prompt: e.q, cue: '答案要点 · 共 ' + e.points.length + ' 点', blocks: e.points
  }));
  // 以下为低频“速记”内容，不进入每日任务与速通默认队列
  (ch.summary || []).forEach((s, i) => addCard({
    id: ch.id + '-sm-' + i, chId: ch.id, chShort: ch.short, chTitle: ch.title, type: 'summary', group: 'quick',
    prompt: s.indexOf('易错提醒') === 0 ? ch.short + ' · 易错提醒' : ch.short + ' · 一句话记忆',
    cue: '考前速记 · 凭记忆复述', blocks: [s]
  }));
  if (ch.appendix) {
    (ch.appendix.terms || []).forEach((t, i) => addCard({
      id: ch.id + '-tm-' + i, chId: ch.id, chShort: ch.short, chTitle: ch.title, type: 'term', group: 'quick',
      prompt: t.label || ('重要提法 ' + (i + 1)), cue: '提法速记 · 说出具体内容', blocks: [t.text]
    }));
    (ch.appendix.pitfalls || []).forEach((p, i) => addCard({
      id: ch.id + '-pf-' + i, chId: ch.id, chShort: ch.short, chTitle: ch.title, type: 'pitfall', group: 'quick',
      prompt: '易错辨析：' + p.label, cue: '低频速查 · 说出二者的区别', blocks: [p.text]
    }));
    (ch.appendix.reminders || []).forEach((r, i) => addCard({
      id: ch.id + '-rm-' + i, chId: ch.id, chShort: ch.short, chTitle: ch.title, type: 'reminder', group: 'quick',
      prompt: '考前提醒 ' + (r.num || (i + 1)), cue: '考前速记 · 凭记忆复述', blocks: [r.text]
    }));
  }
});

const CH_MAP = Object.create(null);
DATA.chapters.forEach((c) => { CH_MAP[c.id] = c; });

const MAIN_TYPES = ['essay', 'section'];
const QUICK_TYPES = ['term', 'pitfall', 'reminder', 'summary'];
function mainCards() { return CARDS.filter((c) => c.group === 'main'); }
function essayCards() { return CARDS.filter((c) => c.type === 'essay'); }
function quickCards() { return CARDS.filter((c) => c.group === 'quick'); }
function isMainCard(c) { return !!(c && c.group === 'main'); }
// 清理旧版本遗留的框架 / 单条要点学习记录
function pruneOrphans() {
  let changed = false;
  Object.keys(state.srs).forEach((id) => { if (!cardMap[id]) { delete state.srs[id]; changed = true; } });
  Object.keys(state.stars).forEach((id) => { if (!cardMap[id]) { delete state.stars[id]; changed = true; } });
  if (changed) save();
}
pruneOrphans();

/* ---------------- SRS ---------------- */
const EASE_MIN = 1.3, EASE_MAX = 3.0;
function computePreview(s, grade) {
  if (grade === 0) return '稍后重现';
  if (!s) return grade === 1 ? '1 天' : grade === 2 ? '1 天' : '3 天';
  let interval;
  if (grade === 1) interval = Math.max(1, Math.round((s.interval || 0) * 1.2) || 1);
  else if (grade === 2) interval = s.reps === 0 ? 1 : (s.reps === 1 ? 3 : Math.max(1, Math.round(s.interval * s.ease)));
  else interval = Math.max(1, Math.round((s.reps === 0 ? 1 : Math.max(s.interval, 1)) * s.ease * 1.3));
  return interval + ' 天';
}
function recordGrade(id, grade) {
  const day = todayISO();
  const prev = state.srs[id];
  const isNew = !prev;
  let s = prev;
  if (!s) s = { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: day, last: null, lastGrade: null };
  if (grade === 0) {
    s.ease = Math.max(EASE_MIN, s.ease - 0.2);
    s.interval = 0; s.reps = 0; s.lapses = (s.lapses || 0) + 1;
    s.due = day;
  } else if (grade === 1) {
    s.interval = Math.max(1, Math.round((s.interval || 0) * 1.2) || 1);
    s.ease = Math.max(EASE_MIN, s.ease - 0.15);
    s.reps = (s.reps || 0) + 1;
    s.due = addDays(day, s.interval);
  } else if (grade === 2) {
    s.interval = s.reps === 0 ? 1 : (s.reps === 1 ? 3 : Math.max(1, Math.round(s.interval * s.ease)));
    s.reps = (s.reps || 0) + 1;
    s.due = addDays(day, s.interval);
  } else {
    s.interval = Math.max(1, Math.round((s.reps === 0 ? 1 : Math.max(s.interval, 1)) * s.ease * 1.3));
    s.ease = Math.min(EASE_MAX, s.ease + 0.15);
    s.reps = (s.reps || 0) + 1;
    s.due = addDays(day, s.interval);
  }
  s.last = day; s.lastGrade = grade;
  state.srs[id] = s;
  const lg = state.log[day] || (state.log[day] = { reviews: 0, new: 0, again: 0, hard: 0, good: 0, easy: 0 });
  lg.reviews++;
  if (isNew && isMainCard(cardMap[id])) { lg.new++; state.dailyNew[day] = (state.dailyNew[day] || 0) + 1; }
  if (grade === 0) lg.again++; else if (grade === 1) lg.hard++; else if (grade === 2) lg.good++; else lg.easy++;
  save();
  return isNew;
}
function isMastered(s) { return !!(s && (s.reps || 0) >= 2 && (s.interval || 0) >= 7); }
function isDueCard(id) { const s = state.srs[id]; return !!(s && s.due <= todayISO()); }
function remainingNew() { return Math.max(0, (state.settings.newPerDay || 0) - (state.dailyNew[todayISO()] || 0)); }
function dueCards() {
  const t = todayISO();
  return mainCards().filter((c) => { const s = state.srs[c.id]; return s && s.due <= t; })
    .sort((a, b) => state.srs[a.id].due.localeCompare(state.srs[b.id].due));
}
function newCards(limit) {
  const list = mainCards().filter((c) => !state.srs[c.id]);
  return limit == null ? list : list.slice(0, limit);
}
function orderFocused(list) {
  const t = todayISO();
  const rank = (c) => {
    const s = state.srs[c.id];
    if (s && s.due <= t) return 0;
    if (!s) return 1;
    return 2;
  };
  return list.slice().sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0) return state.srs[a.id].due.localeCompare(state.srs[b.id].due);
    if (ra === 2) return state.srs[a.id].due.localeCompare(state.srs[b.id].due);
    return CARDS.indexOf(a) - CARDS.indexOf(b);
  });
}
function leechUnion() {
  const ids = new Set();
  Object.keys(state.stars).forEach((id) => { if (state.stars[id] && cardMap[id]) ids.add(id); });
  Object.keys(state.srs).forEach((id) => {
    const s = state.srs[id];
    if (!cardMap[id] || !s) return;
    if (s.lastGrade === 0 || (s.lapses || 0) >= 1) ids.add(id);
  });
  return Array.from(ids).map((id) => cardMap[id]);
}
function starCount() { return Object.keys(state.stars).filter((id) => state.stars[id] && cardMap[id]).length; }
function updateHeader() {
  const streak = calcStreak();
  $('streakText').textContent = streak + ' 天';
  const n = leechUnion().length;
  const badge = $('leechBadge');
  badge.textContent = n;
  badge.style.display = n ? '' : 'none';
}
function calcStreak() {
  let day = todayISO();
  if (!(state.log[day] && state.log[day].reviews > 0)) day = addDays(day, -1);
  let count = 0;
  while (state.log[day] && state.log[day].reviews > 0) { count++; day = addDays(day, -1); }
  return count;
}

/* ---------------- cloze keywords ---------------- */
const DICT = [
  '习近平新时代中国特色社会主义思想', '习近平新时代中国特色社会主义思想的世界观和方法论',
  '中国特色社会主义', '中国式现代化', '中华民族伟大复兴', '党的全面领导', '全面从严治党',
  '以人民为中心', '全过程人民民主', '全面依法治国', '高质量发展', '新发展理念', '新发展格局',
  '新质生产力', '十个明确', '十四个坚持', '十三个方面成就', '六个必须坚持', '两个确立', '两个维护',
  '两个结合', '两个大局', '五位一体', '四个全面', '四个自信', '社会主义核心价值观',
  '总体国家安全观', '人类命运共同体', '新型国际关系', '一带一路', '三个务必', '自我革命', '社会革命',
  '共同富裕', '生态文明', '依法治国', '改革开放', '教育强国', '科技强国', '人才强国', '乡村振兴',
  '马克思主义', '毛泽东思想', '邓小平理论', '科学发展观', '人民至上', '自信自立', '守正创新',
  '问题导向', '系统观念', '胸怀天下', '政治建设', '思想建设', '组织建设', '作风建设', '纪律建设',
  '制度建设', '基本经济制度', '社会主义市场经济', '公有制', '非公有制经济', '人民当家作主',
  '文化自信', '文化强国', '两个一百年', '第二个百年奋斗目标', '第一个百年奋斗目标', '新发展阶段',
  '供给侧结构性改革', '关键核心技术', '自立自强', '历史周期率', '第二个答案', '创新驱动',
  '总体布局', '战略布局', '本质要求', '根本保证', '根本宗旨', '鲜明标识', '最大优势', '最本质特征',
  '伟大建党精神', '党的政治建设', '党中央权威和集中统一领导', '强军目标', '一国两制',
  '全人类共同价值', '三大全球倡议', '改革开放', '社会主义初级阶段', '人民军队', '国防和军队现代化',
  '高水平社会主义市场经济体制', '国家治理体系和治理能力现代化', '全体人民共同富裕', '物质文明',
  '精神文明', '政治文明', '社会文明', '生态文明建设', '人类文明新形态', '新发展理念',
  '中国特色社会主义最本质的特征', '中国共产党领导', '社会主义现代化强国', '依法执政', '科学立法',
  '严格执法', '公正司法', '全民守法', '法治国家', '法治政府', '法治社会', '中华优秀传统文化',
  '创造性转化', '创新性发展', '意识形态', '文化主体性', '两个毫不动摇', '国有经济', '民营经济',
  '世界百年未有之大变局', '中华民族伟大复兴战略全局', '社会主义现代化强国', '长期执政的马克思主义政党',
  '马克思主义中国化时代化', '马克思主义基本原理', '中华优秀传统文化', '新型政党制度'
].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => b.length - a.length);

function collectCloze(blocks) {
  const text = blocks.join('\n');
  const cands = [];
  const push = (v, block, start, end, pri) => { cands.push({ v, block, start, end, pri }); };
  // 1) quoted phrases
  blocks.forEach((b, bi) => {
    const re = /“([^”]{2,16})”/g; let m;
    while ((m = re.exec(b))) {
      const inner = m[1];
      const fullStart = m.index, fullEnd = m.index + m[0].length;
      const innerStart = fullStart + 1;
      // 挖掉引号外还是内？挖内文，保留引号更自然
      push(inner, bi, innerStart, innerStart + inner.length, 1);
    }
  });
  // 2) dictionary & dates
  blocks.forEach((b, bi) => {
    DICT.forEach((k) => {
      let idx = b.indexOf(k);
      while (idx >= 0) { push(k, bi, idx, idx + k.length, 2); idx = b.indexOf(k, idx + k.length); }
    });
    const dre = /(?:19|20)\d{2}年(?:底|前)?|本世纪中叶|“十五五”|“十四五”|“十四五”时期/g; let dm;
    while ((dm = dre.exec(b))) push(dm[0], bi, dm.index, dm.index + dm[0].length, 3);
  });
  if (!cands.length) return null;
  // longest quoted > dict etc: sort by priority, then length desc, then start
  cands.sort((a, b) => (a.pri - b.pri) || (b.v.length - a.v.length) || (a.block - b.block) || (a.start - b.start));
  const maxBlanks = text.length < 45 ? 2 : (text.length < 120 ? 3 : (text.length < 260 ? 4 : 5));
  const chosen = [];
  const used = blocks.map(() => []);
  for (const c of cands) {
    if (chosen.length >= maxBlanks) break;
    if (c.v.length < 2) continue;
    const overlap = used[c.block].some((u) => !(c.end <= u.start || c.start >= u.end));
    if (overlap) continue;
    const dup = chosen.some((x) => x.v === c.v && x.block === c.block && x.start === c.start);
    if (dup) continue;
    used[c.block].push({ start: c.start, end: c.end });
    chosen.push(c);
  }
  if (!chosen.length) return null;
  // order by block, start; assign blank idx
  chosen.sort((a, b) => (a.block - b.block) || (a.start - b.start));
  chosen.forEach((c, i) => { c.idx = i; });
  return { keys: chosen.map((c) => c.v), hits: chosen, keyCount: chosen.length };
}
function getCloze(card) {
  if (card._cloze === undefined) card._cloze = collectCloze(card.blocks);
  return card._cloze;
}
function clozeLines(card, cloze) {
  const lines = [];
  card.blocks.forEach((b, bi) => {
    const hits = cloze.hits.filter((h) => h.block === bi);
    let pos = 0; const segs = [];
    hits.forEach((h) => {
      if (h.start > pos) segs.push({ t: 'text', v: b.slice(pos, h.start) });
      segs.push({ t: 'blank', v: h.v, idx: h.idx });
      pos = h.end;
    });
    if (pos < b.length) segs.push({ t: 'text', v: b.slice(pos) });
    lines.push(segs);
  });
  return lines;
}
function pointHintWords(text) {
  const t = String(text || '').replace(/^（\d+）\s*/, '').trim();
  const out = [];
  const add = (v) => { v = String(v || '').trim(); if (v.length >= 2 && out.indexOf(v) < 0) out.push(v); };
  const ci = t.search(/[：:]/);
  if (ci >= 2 && ci <= 14) {
    add(t.slice(0, ci));
    if (out.length) return out;
  }
  const hits = [];
  let m;
  const reQ = /“([^”]{2,14})”/g;
  while ((m = reQ.exec(t))) hits.push({ pos: m.index, word: m[1] });
  DICT.forEach((k) => { const i = t.indexOf(k); if (i >= 0) hits.push({ pos: i, word: k }); });
  const reD = /(?:19|20)\d{2}年(?:底|前)?|本世纪中叶/g;
  while ((m = reD.exec(t))) hits.push({ pos: m.index, word: m[0] });
  hits.sort((a, b) => (a.pos - b.pos) || (b.word.length - a.word.length));
  hits.forEach((h) => { if (out.length < 2) add(h.word); });
  if (out.length) return out;
  const first = t.split(/[，。；：,;!?！？]/)[0].trim();
  add(first.length > 14 ? first.slice(0, 14) : first);
  if (!out.length) add(t.slice(0, 8));
  return out;
}
function cardHints(card) {
  if (!card._hints) {
    if (card.group === 'main') {
      card._hints = card.blocks.map((b, i) => ({ n: i + 1, words: pointHintWords(b) }));
    } else {
      card._hints = [{ n: 0, words: pointHintWords(card.answerText) }];
    }
  }
  return card._hints;
}
function hintPanelHtml(card) {
  const hints = cardHints(card);
  if (!hints.length) return '';
  let html = '<div class="hint-panel"><div class="hint-title">各要点提示词 <span>' +
    (card.group === 'main' ? '先按提示词回忆每个要点，实在想不起来再看答案' : '先按关键词回忆，实在想不起来再看答案') + '</span></div><ol class="hint-list">';
  hints.forEach((h) => {
    html += '<li>' + (h.n ? '<span class="hint-num">（' + h.n + '）</span>' : '<span class="hint-num">关键词</span>') +
      h.words.map((w) => '<span class="hint-chip">' + esc(w) + '</span>').join('') + '</li>';
  });
  html += '</ol></div>';
  return html;
}
function markKeywords(text, keys) {
  if (!keys || !keys.length) return esc(text);
  const hits = [];
  keys.forEach((k) => {
    if (!k) return;
    let i = text.indexOf(k);
    while (i >= 0) { hits.push({ s: i, e: i + k.length }); i = text.indexOf(k, i + k.length); }
  });
  hits.sort((a, b) => a.s - b.s || b.e - a.e);
  let pos = 0, html = '';
  const merged = [];
  hits.forEach((h) => {
    if (merged.length && h.s < merged[merged.length - 1].e) return;
    merged.push(h);
  });
  merged.forEach((h) => {
    if (h.s > pos) html += esc(text.slice(pos, h.s));
    html += '<mark>' + esc(text.slice(h.s, h.e)) + '</mark>';
    pos = h.e;
  });
  if (pos < text.length) html += esc(text.slice(pos));
  return html;
}

/* ---------------- template helpers ---------------- */
function typeChip(card) { return '<span class="chip t-' + card.type + '">' + esc(card.typeLabel) + '</span>'; }
function typeChips(card) { return typeChip(card) + '<span class="chip">' + esc(card.chShort) + '</span>'; }

/* ---------------- view switching ---------------- */
let currentView = 'today';
function switchView(view) {
  if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  currentView = view;
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  $$('#mainNav .nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  window.scrollTo({ top: 0 });
  if (view === 'today') renderToday();
  else if (view === 'speed') renderSpeed();
  else if (view === 'study') renderStudy();
  else if (view === 'library') renderLibrary();
  else if (view === 'leech') renderLeech();
  else if (view === 'stats') renderStats();
  else if (view === 'settings') renderSettings();
  updateHeader();
}

/* ---------------- today ---------------- */
function chapterCardStats(chId) {
  let total = 0, seen = 0, mastered = 0;
  CARDS.forEach((c) => {
    if (c.chId !== chId) return;
    total++;
    const s = state.srs[c.id];
    if (s) { seen++; if (isMastered(s)) mastered++; }
  });
  return { total, seen, mastered };
}
function renderToday() {
  const now = new Date();
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
  $('todayDate').textContent = now.getFullYear() + ' 年 ' + (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 · ' + week;
  const lg = state.log[todayISO()] || { reviews: 0, new: 0, again: 0 };
  const goal = Math.max(1, state.settings.dailyGoal || 25);
  const done = lg.reviews || 0;
  $('goalDone').textContent = done;
  $('goalTarget').textContent = goal;
  const circumference = 2 * Math.PI * 50;
  const pct = Math.min(1, done / goal);
  $('goalRing').style.strokeDasharray = circumference;
  $('goalRing').style.strokeDashoffset = circumference * (1 - pct);

  const due = dueCards().length;
  const remaining = remainingNew();
  const main = mainCards();
  const newAll = main.filter((c) => !state.srs[c.id]).length;
  const newAvail = Math.min(remaining, newAll);
  $('dueCount').textContent = due;
  $('newAvail').textContent = newAvail;
  const hint = $('heroHint');
  if (due + newAvail > 0) hint.textContent = '今日还有 ' + due + ' 道到期题目、' + newAvail + ' 道新题（新题额度剩余 ' + remaining + '）。';
  else if (done >= goal) hint.textContent = '今日目标已达成。可以随机抽题，或去手册里遮挡自测。';
  else if (newAll === 0 && due === 0) hint.textContent = '全部主观题已进入复习循环，今天没有到期任务，明天再来吧。';
  else hint.textContent = '今天的新题额度已用完，可以专项加练或明天再来。';

  const totalSeen = main.filter((c) => state.srs[c.id]).length;
  const mastered = main.filter((c) => isMastered(state.srs[c.id])).length;
  const totalReviews = Object.values(state.log).reduce((a, l) => a + (l.reviews || 0), 0);
  const totalAgain = Object.values(state.log).reduce((a, l) => a + (l.again || 0), 0);
  const acc = totalReviews ? Math.round((totalReviews - totalAgain) / totalReviews * 100) : null;
  $('miniStats').innerHTML = [
    ['连续学习', calcStreak() + ' 天'],
    ['已学题目', totalSeen + ' / ' + main.length],
    ['已掌握题目', mastered + ' 道'],
    ['累计正确率', acc == null ? '—' : acc + '%']
  ].map(([k, v]) => '<div class="mini-stat"><b>' + esc(v) + '</b><span>' + k + '</span></div>').join('');

  const esCount = CARDS.filter((c) => c.type === 'essay').length;
  const secCount = CARDS.filter((c) => c.type === 'section').length;
  const quick = [
    { type: 'essay', title: '论述 / 材料题', desc: '看题目，分点列答案要点，练成段表达', count: esCount, icon: '论', cls: 'qi-essay' },
    { type: 'section', title: '要点简答题', desc: '按小节题目回忆分点答案，补齐答题素材', count: secCount, icon: '答', cls: 'qi-section' },
    { type: 'speed', title: '冲刺速通', desc: '论述/材料题优先，两键快刷全部主观题', count: main.length, icon: '速', cls: 'qi-speed', metaLabel: main.length + ' 道主观题' },
    { type: 'random', title: '随机抽题', desc: '从全部主观题中随机抽 20 道', count: main.length, icon: '随', cls: 'qi-random', metaLabel: '20 道' }
  ];
  $('quickModes').innerHTML = quick.map((q) =>
    '<button class="quick-card" data-quick="' + q.type + '"><span class="q-ico ' + q.cls + '">' + q.icon + '</span>' +
    '<h3>' + q.title + '</h3><p>' + q.desc + '</p><span class="q-meta"><span>' + (q.metaLabel || (q.count + ' 道题目')) + '</span><span>开始 →</span></span></button>'
  ).join('');
  renderQuickStrip('quickStrip');

  $('todayChapters').innerHTML = DATA.chapters.filter((ch) => ch.id !== 'appendix').map((ch) => {
    const st = chapterCardStats(ch.id);
    const p = st.total ? Math.round(st.seen / st.total * 100) : 0;
    return '<div class="cp-row" data-ch="' + ch.id + '" title="已学 ' + st.seen + ' 题，掌握 ' + st.mastered + ' 题"><span class="cp-name">' + esc(ch.short) + ' · ' + esc(ch.title) + '</span>' +
      '<span class="cp-bar"><i style="width:' + p + '%"></i></span><span class="cp-pct">' + st.seen + '/' + st.total + '</span></div>';
  }).join('');
}
function renderQuickStrip(elId) {
  const el = $(elId); if (!el) return;
  const q = quickCards();
  const counts = { term: 0, pitfall: 0, reminder: 0, summary: 0 };
  q.forEach((c) => { if (counts[c.type] != null) counts[c.type]++; });
  el.innerHTML = '<div class="quick-strip-inner"><span class="qs-label">考前速记 · 低频抽查</span>' +
    '<span class="qs-text">提法 ' + counts.term + ' · 易错 ' + counts.pitfall + ' · 提醒 ' + counts.reminder + ' · 一句话 ' + counts.summary + '</span>' +
    '<span class="qs-actions"><button class="btn small ghost" data-quick-drill="10">随机 10 条</button>' +
    '<button class="btn small ghost" data-quick-drill="all">全部 ' + q.length + ' 条</button></span></div>';
}
function startDaily(onlyDue) {
  const due = dueCards();
  if (onlyDue) {
    if (!due.length) { toast('今天没有到期需要复习的题目'); return; }
    startSession(due.map((c) => c.id), '到期题目', { allowAll: true });
    return;
  }
  const rem = remainingNew();
  const nw = newCards(rem);
  const ids = due.map((c) => c.id).concat(nw.map((c) => c.id));
  if (!ids.length) {
    if (rem === 0 && newCards().length) toast('今日新题额度已用完，可在设置中调高每日新题上限');
    else if (newCards().length === 0 && !due.length) toast('今天没有到期题目，也没有新题了');
    else toast('暂时没有可背的题目');
    return;
  }
  startSession(ids, '今日题目', { allowAll: true });
}
function startNewOnly() {
  const rem = remainingNew();
  if (rem <= 0) { toast('今日新题额度已用完，可在设置中调高每日新题上限'); return; }
  const list = newCards(rem);
  if (!list.length) { toast('所有主观题都已学过，去复习到期题目吧'); return; }
  startSession(list.map((c) => c.id), '学习新题', { allowAll: true });
}
function startType(type) {
  const list = CARDS.filter((c) => c.type === type);
  if (!list.length) { toast('这一类型暂无题目'); return; }
  startSession(orderFocused(list).map((c) => c.id), TYPE_META[type].label + '专项', { allowAll: true });
}
function startRandom(n) {
  const pool = mainCards().slice();
  if (!pool.length) return;
  startSession(shuffle(pool).slice(0, Math.min(n || 20, pool.length)).map((c) => c.id), '随机抽题', { allowAll: true });
}
function startChapter(chId) {
  const list = mainCards().filter((c) => c.chId === chId);
  if (!list.length) { toast('本章暂无题目'); return; }
  const ch = CH_MAP[chId];
  startSession(orderFocused(list).map((c) => c.id), ch.short + ' · ' + ch.title, { allowAll: true });
}
function startSingle(cardId) {
  const card = cardMap[cardId]; if (!card) return;
  const isQuick = card.group === 'quick';
  startSession([cardId], isQuick ? '速记单条' : '题目练习', { allowAll: true, quickDrill: isQuick, quickLimit: 0 });
}
function startQuickDrill(limit) {
  let list = quickCards();
  if (!list.length) { toast('暂无速记内容'); return; }
  const n = parseInt(limit, 10) || 0;
  list = n > 0 ? shuffle(list).slice(0, n) : orderFocused(list);
  startSession(list.map((c) => c.id), '考前速记抽查', { allowAll: true, quickDrill: true, quickLimit: n });
}

/* ---------------- sprint（速通） ---------------- */
const SPEED_TYPE_ORDER = { essay: 0, section: 1 };
function speedUrgency(c) {
  const s = state.srs[c.id];
  if (state.stars[c.id]) return 0;
  if (s && (s.lastGrade === 0 || (s.lapses || 0) >= 1)) return 0;
  if (!s) return 1;
  if (!isMastered(s)) return 2;
  return 3;
}
function buildSpeedQueue(scope, limit) {
  let list = scope === 'all' ? mainCards() : essayCards();
  list = shuffle(list);
  list.sort((a, b) => {
    const ua = speedUrgency(a), ub = speedUrgency(b);
    if (ua !== ub) return ua - ub;
    const ta = SPEED_TYPE_ORDER[a.type] == null ? 9 : SPEED_TYPE_ORDER[a.type];
    const tb = SPEED_TYPE_ORDER[b.type] == null ? 9 : SPEED_TYPE_ORDER[b.type];
    return ta - tb;
  });
  const n = parseInt(limit, 10) || 0;
  if (n > 0) list = list.slice(0, n);
  return list;
}
function startSpeedSession(scope, limit) {
  const list = buildSpeedQueue(scope, limit);
  if (!list.length) { toast('没有可速通的题目'); return; }
  const n = parseInt(limit, 10) || 0;
  const scopeLabel = scope === 'all' ? '全部主观题' : '论述/材料题';
  startSession(list.map((c) => c.id), '冲刺速通 · ' + scopeLabel + ' · ' + (n || list.length) + ' 题',
    { allowAll: true, speed: true, speedScope: scope, speedLimit: n });
}
function renderSpeed() {
  const core = essayCards(), all = mainCards();
  const coreSeen = core.filter((c) => state.srs[c.id]).length;
  const coreMastered = core.filter((c) => isMastered(state.srs[c.id])).length;
  const allMastered = all.filter((c) => isMastered(state.srs[c.id])).length;
  const activeSpeed = session && !session.finished && session.speed;
  const corePct = core.length ? Math.round(coreSeen / core.length * 100) : 0;
  $('speedHero').innerHTML = '<div class="speed-hero-copy"><p class="eyebrow">SPRINT MODE</p><h2>只背会考的，先攻最虚的</h2>' +
    '<p class="speed-sub">只刷主观题：看题目，先在脑子里列答案要点，再翻面核对。按“生疏 → 新题 → 未掌握 → 已掌握”排序；每题只用“没记住 / 记住了”两键，没记住的本轮稍后重现。</p>' +
    '<div class="speed-stats">' +
      '<div><b>' + core.length + '</b><span>论述 / 材料题</span></div>' +
      '<div><b>' + all.length + '</b><span>全部主观题 · 含要点简答</span></div>' +
      '<div><b>2 键</b><span>快刷评分</span></div>' +
    '</div>' +
    (activeSpeed ? '<button class="btn primary speed-go-btn" id="resumeSpeedBtn">继续当前速通（第 ' + (session.idx + 1) + ' / ' + session.ids.length + ' 题）</button>' : '') +
    '</div>' +
    '<div class="speed-side"><div class="speed-figure"><b>' + corePct + '%</b><span>论述题已练</span></div>' +
    '<div class="speed-meter"><span>论述/材料题已掌握 ' + coreMastered + ' / ' + core.length + '</span><div class="bar"><i style="width:' + (core.length ? coreMastered / core.length * 100 : 0) + '%"></i></div></div>' +
    '<div class="speed-meter"><span>全部主观题已掌握 ' + allMastered + ' / ' + all.length + '</span><div class="bar"><i style="width:' + (all.length ? allMastered / all.length * 100 : 0) + '%"></i></div></div></div>';
  const presets = [
    { scope: 'core', limit: 20, title: '10 分钟速通', desc: '20 道论述/材料题，先攻最该拿的分', tag: '推荐', meta: '20 题' },
    { scope: 'core', limit: 40, title: '半程速通', desc: '40 道论述/材料题，覆盖核心题的大半', tag: '', meta: '40 题' },
    { scope: 'core', limit: 0, title: '核心全刷', desc: '全部论述/材料题，逐题列出答案要点', tag: '考前必刷', meta: core.length + ' 题' },
    { scope: 'all', limit: 0, title: '全量速通', desc: '在论述/材料题之外带上全部要点简答题', tag: '', meta: all.length + ' 题' }
  ];
  $('speedPresets').innerHTML = presets.map((p) =>
    '<button class="speed-card" data-speed-scope="' + p.scope + '" data-speed-limit="' + p.limit + '">' +
    (p.tag ? '<span class="speed-tag">' + p.tag + '</span>' : '') +
    '<h3>' + p.title + '</h3><p>' + p.desc + '</p><span class="speed-foot"><span>' + p.meta + '</span><span>开始 →</span></span></button>'
  ).join('');
  const resumeBtn = $('resumeSpeedBtn');
  if (resumeBtn) resumeBtn.addEventListener('click', () => switchView('study'));
}

/* ---------------- study session ---------------- */
let session = null;
const MODES = [
  { key: 'recall', label: '回忆' },
  { key: 'cloze', label: '挖空' },
  { key: 'typing', label: '默写' }
];
function startSession(ids, title, opts) {
  if (!ids || !ids.length) { toast('没有可背的卡片'); return; }
  opts = opts || {};
  session = {
    ids: ids.slice(), idx: 0, title: title || '', revealed: false,
    mode: opts.speed ? 'recall' : (state.settings.mode || 'recall'),
    speed: !!opts.speed, speedScope: opts.speedScope || 'core', speedLimit: opts.speedLimit || 0,
    quickDrill: !!opts.quickDrill, quickLimit: opts.quickLimit || 0,
    stats: { again: 0, hard: 0, good: 0, easy: 0, reviewed: 0, new: 0 },
    start: Date.now(), revealedBlanks: {}, typingInput: '', typingChecked: false, typingFeedback: null,
    finished: false, cardId: null, opts: opts
  };
  switchView('study');
}
function exitSession() {
  if (!session) return;
  const wasSpeed = !!session.speed;
  session = null;
  switchView(wasSpeed ? 'speed' : 'study');
}
function renderStudy() {
  const setup = $('studySetup'), sess = $('studySession');
  if (!session) {
    setup.classList.remove('hidden'); sess.classList.add('hidden');
    renderSetup();
    return;
  }
  setup.classList.add('hidden'); sess.classList.remove('hidden');
  $('studySummary').classList.add('hidden');
  if (session.finished) {
    renderSessionSummary();
    return;
  }
  $('studyCard').classList.remove('hidden');
  $('modeSwitch').classList.toggle('hidden', !!session.speed);
  $('studyTools').classList.remove('hidden');
  renderSetupModes();
  renderCard();
}
function renderSetup() {
  const due = dueCards().length;
  const rem = remainingNew();
  const main = mainCards();
  const newAll = main.filter((c) => !state.srs[c.id]).length;
  const newAvail = Math.min(rem, newAll);
  const countType = (t) => CARDS.filter((c) => c.type === t).length;
  const opts = [
    { key: 'daily', icon: '日', title: '今日题目', desc: '到期复习 + 新题（按每日额度）', meta: (due + newAvail) + ' 题' },
    { key: 'due', icon: '复', title: '只复习到期题', desc: '把今天该复习的题目清掉', meta: due + ' 题' },
    { key: 'new', icon: '新', title: '学新题', desc: '按章节顺序练尚未练过的题目', meta: newAvail + ' 题' },
    { key: 'speed', icon: '速', title: '冲刺速通', desc: '论述/材料题优先，两键快刷', meta: main.length + ' 道主观题' },
    { key: 'type:essay', icon: '论', title: '论述 / 材料题', desc: '看题目列答案要点，练成段表达', meta: countType('essay') + ' 题' },
    { key: 'type:section', icon: '答', title: '要点简答题', desc: '按小节题目回忆分点答案', meta: countType('section') + ' 题' },
    { key: 'random', icon: '随', title: '随机抽题', desc: '从全部主观题中随机抽 20 道', meta: '20 题' }
  ];
  $('setupOptions').innerHTML = opts.map((o) =>
    '<button class="setup-card" data-setup="' + o.key + '"><b>' + o.icon + ' · ' + o.title + '</b><span>' + o.desc + '</span><em>' + o.meta + ' →</em></button>'
  ).join('');
  renderQuickStrip('studyQuickStrip');
}
function handleSetup(key) {
  if (key === 'daily') startDaily(false);
  else if (key === 'due') startDaily(true);
  else if (key === 'new') startNewOnly();
  else if (key === 'random') startRandom(20);
  else if (key === 'speed') switchView('speed');
  else if (key.indexOf('type:') === 0) startType(key.slice(5));
}
function renderSetupModes() {
  $$('#modeSwitch button').forEach((b) => b.classList.toggle('active', b.dataset.mode === session.mode));
}
function loadCurrentCard() {
  const id = session.ids[session.idx];
  session.cardId = id;
  session.revealed = false;
  session.hintShown = false;
  session.revealedBlanks = {};
  session.typingInput = '';
  session.typingChecked = false;
  session.typingFeedback = null;
}
function currentCard() { return cardMap[session ? session.ids[session.idx] : '']; }
function renderCard() {
  if (!session || session.finished) return;
  if (!session.cardId || session.cardId !== session.ids[session.idx]) loadCurrentCard();
  const card = currentCard();
  if (!card) { finishSession(); return; }
  const s = state.srs[card.id];
  const starred = !!state.stars[card.id];
  const total = session.ids.length;
  const mainQ = card.group === 'main';
  $('studyBar').style.width = Math.min(100, (session.idx / total) * 100) + '%';
  $('studyCount').textContent = (session.speed ? '速通 · ' : '') + '第 ' + (session.idx + 1) + ' / ' + total + (mainQ ? ' 题' : ' 条');
  $('starBtn').textContent = starred ? '★ 已标记' : '☆ 标记生疏';

  let chip = '';
  if (!s) chip = '<span class="chip">新卡</span>';
  else if (s.due <= todayISO()) chip = '<span class="chip">到期</span>';
  else chip = '<span class="chip">复习</span>';

  const head = '<div class="card-meta">' + typeChips(card) + chip + '</div>';
  const revealLabel = mainQ ? '查看答案要点' : '显示答案';
  const revealAllLabel = mainQ ? '显示全部答案要点' : '显示全部答案';
  let html = head;
  html += '<div class="question-label">' + (mainQ ? '题目' : '速记条目') + '</div>';
  html += '<div class="card-prompt">' + esc(card.prompt) + '</div>';
  if (card.cue) html += '<div class="card-cue">' + esc(card.cue) + '</div>';

  const mode = session.mode;
  const hasHints = cardHints(card).length > 0;
  if (mode === 'recall') {
    if (!session.revealed) {
      if (hasHints && !session.hintShown) {
        html += '<div class="hint-actions"><button class="btn primary" id="hintBtn">' +
          (mainQ ? '想不起来？先看每个要点的提示词' : '想不起来？先看提示词') + '</button></div>';
        html += '<button class="reveal-btn" id="revealBtn">' + (mainQ ? '直接查看答案要点' : '直接显示答案') + '　<span class="muted">（空格）</span></button>';
      } else if (hasHints && session.hintShown) {
        html += hintPanelHtml(card);
        html += '<button class="btn primary reveal-after-hint" id="revealBtn">' +
          (mainQ ? '还是想不起来，显示答案要点' : '还是想不起来，显示答案') + '　<span class="small">（空格）</span></button>';
      } else {
        html += '<button class="reveal-btn" id="revealBtn">' + revealLabel + '　<span class="muted">（空格）</span></button>';
      }
    } else {
      html += answerHtml(card);
      html += gradeRowHtml(card, s);
    }
  } else if (mode === 'cloze') {
    const cloze = getCloze(card);
    if (!cloze) {
      html += '<button class="reveal-btn" id="revealBtn">' + revealLabel + '　<span class="muted">（空格）</span></button>';
      if (session.revealed) html += answerHtml(card) + gradeRowHtml(card, s);
    } else if (!session.revealed) {
      html += '<div class="cloze-note">共 ' + cloze.keyCount + ' 处关键词挖空 · 点击每个空格可单独揭晓</div>';
      html += '<div class="cloze-body">' + clozeLines(card, cloze).map((segs) =>
        segs.map((seg) => seg.t === 'text' ? esc(seg.v) :
          '<button class="blank-btn' + (session.revealedBlanks[seg.idx] ? ' revealed' : '') + '" data-blank="' + seg.idx + '">' +
          (session.revealedBlanks[seg.idx] ? esc(seg.v) : '＿＿') + '</button>'
        ).join('')
      ).join('\n') + '</div>';
      html += '<button class="reveal-btn" id="revealBtn">' + revealAllLabel + '　<span class="muted">（空格）</span></button>';
    } else {
      html += answerHtml(card);
      html += gradeRowHtml(card, s);
    }
  } else { // typing
    if (hasHints && session.hintShown) html += hintPanelHtml(card);
    html += '<div class="typing-area"><textarea id="typingBox" placeholder="' + (mainQ ? '不看书，按要点写下你的答案…' : '不看书，用关键词或完整句子写下你的回忆…') + '" spellcheck="false">' + esc(session.typingInput) + '</textarea>' +
      '<div class="typing-actions"><button class="btn primary small" id="typingCheckBtn">' + (mainQ ? '对照答案要点' : '对照答案') + '</button>' +
      (hasHints ? '<button class="btn small ghost" id="hintToggleBtn">' + (session.hintShown ? '收起要点提示' : (mainQ ? '看要点提示词' : '看提示词')) + '</button>' : '') +
      '<span class="muted">Ctrl + Enter 也可对照；只写关键词即可</span></div></div>';
    if (session.revealed) {
      if (session.typingFeedback) {
        const fb = session.typingFeedback;
        html += '<div class="typing-feedback"><h4>关键词覆盖：' + fb.hits + ' / ' + fb.total + '</h4><div class="kw-chips">' +
          fb.items.map((it) => '<span class="kw ' + (it.hit ? 'hit' : 'miss') + '">' + esc(it.key) + '</span>').join('') + '</div></div>';
      }
      html += answerHtml(card);
      html += gradeRowHtml(card, s);
    }
  }
  $('studyCard').innerHTML = html;
  const box = $('typingBox');
  if (box) {
    box.addEventListener('input', () => { session.typingInput = box.value; });
    if (session.revealed) box.readOnly = true;
  }
  const revealBtn = $('revealBtn');
  if (revealBtn) revealBtn.addEventListener('click', () => { session.revealed = true; renderCard(); });
  const hintBtn = $('hintBtn');
  if (hintBtn) hintBtn.addEventListener('click', () => { session.hintShown = true; renderCard(); });
  const hintToggleBtn = $('hintToggleBtn');
  if (hintToggleBtn) hintToggleBtn.addEventListener('click', () => { session.hintShown = !session.hintShown; renderCard(); });
  const checkBtn = $('typingCheckBtn');
  if (checkBtn) checkBtn.addEventListener('click', checkTyping);
  $$('.grade-btn', $('studyCard')).forEach((b) => b.addEventListener('click', () => gradeCard(Number(b.dataset.g))));
  $$('.blank-btn', $('studyCard')).forEach((b) => b.addEventListener('click', () => {
    if (session.revealed) return;
    const i = Number(b.dataset.blank);
    session.revealedBlanks[i] = !session.revealedBlanks[i];
    renderCard();
  }));
}
function answerHtml(card) {
  const cloze = getCloze(card);
  const keys = cloze ? cloze.keys : [];
  const isMain = card.group === 'main';
  let html = '<div class="answer-block"><div class="answer-label">' + (isMain ? '答案要点' : '参考答案') + '</div>';
  if (isMain) {
    html += '<ul class="answer-points">' + card.blocks.map((b) => '<li class="maskable revealed">' + markKeywords(b, keys) + '</li>').join('') + '</ul>';
  } else {
    html += '<div class="answer-text">' + card.blocks.map((b) => markKeywords(b, keys)).join('\n') + '</div>';
  }
  html += '</div>';
  return html;
}
function gradeRowHtml(card, s) {
  if (session && session.speed) {
    return '<div class="grade-row speed-grade">' +
      '<button class="grade-btn g0" data-g="0"><b>没记住</b><span>' + computePreview(s, 0) + '</span><kbd>1</kbd></button>' +
      '<button class="grade-btn g2" data-g="2"><b>记住了</b><span>' + computePreview(s, 2) + '</span><kbd>2</kbd></button></div>';
  }
  const labels = ['忘记', '模糊', '记得', '简单'];
  const cls = ['g0', 'g1', 'g2', 'g3'];
  return '<div class="grade-row">' + labels.map((l, i) =>
    '<button class="grade-btn ' + cls[i] + '" data-g="' + i + '"><b>' + l + '</b><span>' + computePreview(s, i) + '</span><kbd>' + (i + 1) + '</kbd></button>'
  ).join('') + '</div>';
}
function checkTyping() {
  if (!session || session.revealed) return;
  if (!session.typingInput || session.typingInput.trim().length < 1) { toast('先写下你的回忆，再对照答案'); return; }
  const card = currentCard();
  const cloze = getCloze(card);
  let keys = cloze ? cloze.keys.slice() : [];
  if (!keys.length) {
    // fallback: first 2 sentences' key chars
    const t = card.answerText.split(/[，。；]/).filter((x) => x.length >= 4).slice(0, 3);
    keys = t;
  }
  keys = Array.from(new Set(keys));
  const inp = norm(session.typingInput);
  const items = keys.map((k) => {
    const nk = norm(k);
    let hit = inp.indexOf(nk) >= 0;
    if (!hit && nk.length >= 4) {
      const chars = Array.from(new Set(nk.split('')));
      const present = chars.filter((ch) => inp.indexOf(ch) >= 0).length;
      hit = present / chars.length >= 0.75;
    }
    return { key: k, hit };
  });
  session.typingFeedback = { items, hits: items.filter((x) => x.hit).length, total: items.length || 1 };
  session.revealed = true;
  renderCard();
  const fb = session.typingFeedback;
  if (fb && fb.total) toast('关键词覆盖 ' + fb.hits + '/' + fb.total + (fb.hits === fb.total ? '，记忆很稳！' : '，看看漏掉的关键词'));
}
function gradeCard(grade) {
  if (!session || session.finished || !session.revealed) return;
  const card = currentCard();
  if (!card) return;
  const id = card.id;
  const isNew = recordGrade(id, grade);
  session.stats.reviewed++;
  if (isNew) session.stats.new++;
  if (grade === 0) {
    session.stats.again++;
    // requeue a few cards later
    const at = Math.min(session.ids.length, session.idx + 1 + 4);
    session.ids.splice(at, 0, id);
  } else if (grade === 1) session.stats.hard++;
  else if (grade === 2) session.stats.good++;
  else session.stats.easy++;
  session.idx++;
  if (session.idx >= session.ids.length) { finishSession(); return; }
  loadCurrentCard();
  renderCard();
  updateHeader();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function finishSession() {
  if (!session) return;
  session.finished = true;
  $('studyCard').classList.add('hidden');
  $('modeSwitch').classList.add('hidden');
  $('studyTools').classList.add('hidden');
  $('studySummary').classList.remove('hidden');
  $('studyBar').style.width = '100%';
  $('studyCount').textContent = '本轮完成';
  renderSessionSummary();
  save();
}
function renderSessionSummary() {
  const st = session.stats;
  const mins = Math.max(1, Math.round((Date.now() - session.start) / 60000));
  const box = $('studySummary');
  const isSpeed = !!session.speed;
  const isQuick = !!session.quickDrill;
  const remembered = isSpeed ? st.good : st.good + st.easy;
  const forgotten = isSpeed ? st.again : st.again + st.hard;
  let actions;
  if (isSpeed) actions = '<button class="btn primary" id="anotherRoundBtn">再来一轮速通</button><button class="btn" id="backTodayFromSummary">返回今天</button><button class="btn ghost" id="backSetupFromSummary">返回速通</button>';
  else if (isQuick) actions = '<button class="btn primary" id="anotherRoundBtn">再抽查一组速记</button><button class="btn" id="backTodayFromSummary">返回今天</button><button class="btn ghost" id="backSetupFromSummary">返回手册</button>';
  else actions = '<button class="btn primary" id="anotherRoundBtn">再来一组今日题目</button><button class="btn" id="backTodayFromSummary">返回今天</button><button class="btn ghost" id="backSetupFromSummary">选择其他练习</button>';
  box.classList.remove('hidden');
  box.innerHTML = '<h2>本轮完成</h2><p class="muted">' + esc(session.title) + ' · 用时约 ' + mins + ' 分钟</p>' +
    '<div class="summary-grid">' +
    '<div><b>' + st.reviewed + '</b><span>' + (isQuick ? '完成条目' : '完成题目') + '</span></div>' +
    '<div><b>' + st.new + '</b><span>其中新题</span></div>' +
    '<div><b>' + remembered + '</b><span>' + (isSpeed ? '记住了' : '记得 / 简单') + '</span></div>' +
    '<div><b>' + forgotten + '</b><span>' + (isSpeed ? '没记住' : '忘记 / 模糊') + '</span></div>' +
    '</div><div class="summary-actions">' + actions + '</div>';
  $('anotherRoundBtn').addEventListener('click', () => {
    if (isSpeed) {
      const scope = session.speedScope, limit = session.speedLimit;
      session = null; startSpeedSession(scope, limit);
    } else if (isQuick) {
      const lim = session.quickLimit || 10;
      session = null; startQuickDrill(lim);
    } else { session = null; startDaily(false); }
  });
  $('backTodayFromSummary').addEventListener('click', () => { session = null; switchView('today'); });
  $('backSetupFromSummary').addEventListener('click', () => {
    const wasSpeed = !!session.speed, wasQuick = !!session.quickDrill; session = null;
    if (wasSpeed) switchView('speed'); else if (wasQuick) switchView('library'); else renderStudy();
  });
  $('studyCard').classList.add('hidden');
  $('modeSwitch').classList.add('hidden');
  $('studyTools').classList.add('hidden');
}

/* ---------------- library ---------------- */
let libHide = false;
function renderLibrary() {
  const q = ($('searchInput').value || '').trim();
  if (q) { renderSearch(q); return; }
  $('searchPanel').classList.add('hidden');
  $('libraryMain').classList.remove('hidden');
  renderChapterTabs();
  renderChapterView();
}
function renderChapterTabs() {
  $('chapterTabs').innerHTML = DATA.chapters.map((ch) =>
    '<button class="chapter-tab' + (state.libChapter === ch.id ? ' active' : '') + '" data-ch="' + ch.id + '">' + esc(ch.id === 'appendix' ? '附录·速记' : ch.short) + '</button>'
  ).join('');
  // ensure selected exists
  if (!CH_MAP[state.libChapter]) state.libChapter = DATA.chapters[0].id;
}
function progressText(chId) {
  const st = chapterCardStats(chId);
  return '已学 ' + st.seen + ' / ' + st.total + ' · 掌握 ' + st.mastered;
}
function renderChapterView() {
  const ch = CH_MAP[state.libChapter] || DATA.chapters[0];
  const st = chapterCardStats(ch.id);
  const isApp = ch.id === 'appendix' || !!ch.appendix;
  let html = '<div class="chapter-head"><div><h1>' + esc(ch.short) + (ch.title ? '　' + esc(ch.title) : '') + '</h1><p>' + progressText(ch.id) + (isApp ? ' · 速记资料 · 低频参考' : ' · 共 ' + st.total + ' 道主观题') + '</p></div>' +
    '<div class="chapter-actions">' +
    (isApp
      ? '<button class="btn primary small" data-act="recite-quick">速记抽查</button>'
      : '<button class="btn primary small" data-act="recite-chapter">背本章</button>') +
    '<button class="btn small' + (libHide ? ' active' : '') + '" data-act="toggle-hide">' + (libHide ? '取消遮挡' : '遮挡自测') + '</button></div></div>';
  if (isApp) {
    html += renderAppendix(ch);
  } else {
    html += renderChapterBody(ch);
  }
  $('chapterView').className = libHide ? 'hide-mode' : '';
  $('chapterView').innerHTML = html;
  // essay toggles / essay buttons
  $$('.essay-q', $('chapterView')).forEach((btn) => btn.addEventListener('click', () => {
    btn.closest('.essay-item').classList.toggle('open');
  }));
}
function renderChapterBody(ch) {
  const list = mainCards().filter((c) => c.chId === ch.id);
  const essays = list.filter((c) => c.type === 'essay');
  const sections = list.filter((c) => c.type === 'section');
  const totalPoints = list.reduce((n, c) => n + c.blocks.length, 0);
  const renderItem = (c, n, kindCls) =>
    '<div class="essay-item"><button class="essay-q"><span class="q-no">' + n + '.</span>' +
    '<span class="q-main">' + esc(c.prompt) + '<span class="q-kind ' + kindCls + '">' + esc(c.typeLabel) + '</span></span>' +
    '<span class="q-chev">▶</span></button>' +
    '<div class="essay-body"><div class="answer-caption">答案要点（' + c.blocks.length + ' 点）</div>' +
    '<ul class="essay-points">' + c.blocks.map((p) => '<li class="maskable">' + esc(p) + '</li>').join('') + '</ul>' +
    '<div class="essay-actions"><button class="btn small" data-act="recite-essay" data-id="' + c.id + '">背这题</button></div></div></div>';
  let html = '<div class="chapter-block"><div class="block-head"><span class="block-title">题目 — 答案要点</span>' +
    '<div class="block-tools"><span class="muted small">共 ' + list.length + ' 题 · ' + totalPoints + ' 个要点</span></div></div>';
  let n = 0;
  if (essays.length) {
    html += '<div class="subsec"><div class="subsec-title">论述 / 材料题 <span class="subsec-hint">看题目，先在脑子里列要点，再展开成段</span></div>' +
      essays.map((c) => renderItem(c, ++n, 'kind-essay')).join('') + '</div>';
  }
  if (sections.length) {
    html += '<div class="subsec"><div class="subsec-title">要点简答题 <span class="subsec-hint">按题目回忆分点答案，补齐答题素材</span></div>' +
      sections.map((c) => renderItem(c, ++n, 'kind-section')).join('') + '</div>';
  }
  if (!list.length) html += '<div class="empty-state">本章暂无题目</div>';
  html += '</div>';
  return html;
}
function renderAppendix(ch) {
  const ap = ch.appendix;
  let html = '';
  if (ap.terms && ap.terms.length) {
    html += '<div class="chapter-block"><div class="block-head"><span class="block-title">重要提法速记</span>' +
      '<div class="block-tools"><button class="btn text-btn" data-act="recite-term">只背提法</button></div></div>' +
      '<div class="term-list">' + ap.terms.map((t) =>
        '<div class="term-item"><span class="term-key">' + esc(t.label) + '</span><span class="maskable">' + esc(t.text) + '</span></div>'
      ).join('') + '</div></div>';
  }
  if (ap.pitfalls && ap.pitfalls.length) {
    html += '<div class="chapter-block"><div class="block-head"><span class="block-title">易错辨析</span></div>' +
      ap.pitfalls.map((p) => '<div class="pit-item"><b>' + esc(p.label) + '</b><span class="maskable">' + esc(p.text) + '</span></div>').join('') + '</div>';
  }
  if (ap.reminders && ap.reminders.length) {
    html += '<div class="chapter-block"><div class="block-head"><span class="block-title">考前提醒</span></div>' +
      ap.reminders.map((r, i) => '<div class="tip-item"><span class="tip-num">' + (i + 1) + '</span><span class="maskable">' + esc(r.text) + '</span></div>').join('') + '</div>';
  }
  return html || '<div class="empty-state">附录暂无内容</div>';
}
function renderSearch(q) {
  $('libraryMain').classList.add('hidden');
  const panel = $('searchPanel');
  panel.classList.remove('hidden');
  const lq = q.toLowerCase();
  const results = CARDS.filter((c) => (c.prompt + ' ' + c.cue + ' ' + c.answerText + ' ' + c.chShort + ' ' + c.typeLabel).toLowerCase().indexOf(lq) >= 0)
    .sort((a, b) => {
      const ap = a.prompt.includes(q) ? 0 : 1, bp = b.prompt.includes(q) ? 0 : 1;
      return ap - bp;
    });
  if (!results.length) {
    panel.innerHTML = '<div class="empty-state">没有找到包含“' + esc(q) + '”的内容，换个关键词试试。</div>';
    return;
  }
  const shown = results.slice(0, 40);
  const hl = (text) => {
    const safe = esc(text);
    const qe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(qe, 'gi'), (m) => '<mark>' + m + '</mark>');
  };
  panel.innerHTML = '<div class="search-panel-title">找到 ' + results.length + ' 张相关卡片' + (results.length > 40 ? '（显示前 40 张）' : '') + '</div>' +
    shown.map((c) => {
      let snippet = '';
      const txt = c.answerText;
      const idx = txt.toLowerCase().indexOf(lq);
      if (idx >= 0) {
        const start = Math.max(0, idx - 28);
        snippet = (start > 0 ? '…' : '') + txt.slice(start, start + 110) + (txt.length > start + 110 ? '…' : '');
      } else {
        snippet = txt.length > 100 ? txt.slice(0, 100) + '…' : txt;
      }
      return '<div class="sr-item"><div class="sr-head">' + typeChips(c) + '<span class="chip">' + esc(c.typeLabel) + '</span></div>' +
        '<div class="sr-prompt">' + hl(c.prompt) + '</div><div class="sr-snippet">' + hl(snippet) + '</div>' +
        '<button class="btn small sr-btn" data-card="' + c.id + '">' + (c.group === 'main' ? '背这题' : '速记') + '</button></div>';
    }).join('');
}

/* ---------------- leech book ---------------- */
function renderLeech() {
  const filter = state.leechFilter || 'all';
  $$('#leechFilters .filter-chip').forEach((b) => b.classList.toggle('active', b.dataset.filter === filter));
  let list = leechUnion();
  if (filter === 'wrong') list = list.filter((c) => state.srs[c.id] && state.srs[c.id].lastGrade === 0);
  else if (filter === 'star') list = list.filter((c) => state.stars[c.id]);
  else if (filter === 'leech') list = list.filter((c) => state.srs[c.id] && (state.srs[c.id].lapses || 0) >= 2);
  const rank = (c) => {
    const s = state.srs[c.id];
    if (s && s.lastGrade === 0) return 0;
    if (s && (s.lapses || 0) >= 2) return 1;
    if (state.stars[c.id]) return 2;
    return 3;
  };
  list = list.slice().sort((a, b) => (rank(a) - rank(b)) || ((state.srs[b.id] || {}).lapses || 0) - ((state.srs[a.id] || {}).lapses || 0));
  if (!list.length) {
    $('leechList').innerHTML = '<div class="empty-state">暂时没有生疏卡片。答错的卡片会自动进来，也可以在背诵时点右上角“标记生疏”。</div>';
    return;
  }
  $('leechList').innerHTML = list.map((c) => {
    const s = state.srs[c.id];
    const chips = typeChips(c) +
      (s && s.lastGrade === 0 ? '<span class="chip" style="background:var(--bad-soft);color:var(--bad)">最近答错</span>' : '') +
      (s && (s.lapses || 0) >= 2 ? '<span class="chip" style="background:var(--gold-soft);color:#8a6420">遗忘 ' + s.lapses + ' 次</span>' : '') +
      (state.stars[c.id] ? '<span class="chip" style="background:var(--gold-soft);color:#8a6420">★ 已标星</span>' : '');
    return '<div class="leech-item"><div class="leech-head">' + chips + '</div><div class="leech-prompt">' + esc(c.prompt) + '</div>' +
      '<div class="leech-answer">' + esc(c.answerText) + '</div><div class="leech-actions">' +
      '<button class="btn small" data-leech="' + c.id + '">背这张</button>' +
      '<button class="btn small ghost" data-expand="1">展开 / 收起</button>' +
      (state.stars[c.id] ? '<button class="btn small ghost" data-unstar="' + c.id + '">取消标星</button>' : '') +
      '</div></div>';
  }).join('');
}
function drillLeech() {
  const filter = state.leechFilter || 'all';
  let list = leechUnion();
  if (filter === 'wrong') list = list.filter((c) => state.srs[c.id] && state.srs[c.id].lastGrade === 0);
  else if (filter === 'star') list = list.filter((c) => state.stars[c.id]);
  else if (filter === 'leech') list = list.filter((c) => state.srs[c.id] && (state.srs[c.id].lapses || 0) >= 2);
  if (!list.length) { toast('当前筛选下没有生疏卡片'); return; }
  startSession(orderFocused(list).map((c) => c.id), '生疏本重练', { allowAll: true });
}

/* ---------------- stats ---------------- */
function renderStats() {
  const main = mainCards();
  const total = main.length;
  const seen = main.filter((c) => state.srs[c.id]).length;
  const mastered = main.filter((c) => isMastered(state.srs[c.id])).length;
  let reviews = 0, again = 0;
  Object.values(state.log).forEach((l) => { reviews += l.reviews || 0; again += l.again || 0; });
  const acc = reviews ? Math.round((reviews - again) / reviews * 100) : null;
  const todayReviews = (state.log[todayISO()] || {}).reviews || 0;
  const essayN = CARDS.filter((c) => c.type === 'essay').length;
  const secN = CARDS.filter((c) => c.type === 'section').length;
  $('statHero').innerHTML = [
    ['主观题已学', seen + ' / ' + total, essayN + ' 道论述/材料题 · ' + secN + ' 道要点简答'],
    ['主观题已掌握', mastered + ' 题', '连续答对且间隔 ≥ 7 天'],
    ['累计复习', reviews + ' 次', '含考前速记抽查'],
    ['连续学习', calcStreak() + ' 天', '今日已练 ' + todayReviews + ' 题/条']
  ].map(([k, v, sub]) => '<div class="big-stat"><b>' + esc(v) + '</b><span>' + k + '</span><small>' + esc(sub) + '</small></div>').join('');

  // forecast next 7 days
  const today = todayISO();
  const days = [];
  for (let i = 0; i < 7; i++) days.push(addDays(today, i));
  const dueMain = main.filter((c) => state.srs[c.id]);
  const counts = days.map((d, i) => {
    if (i === 0) return dueMain.filter((c) => state.srs[c.id].due <= d).length;
    return dueMain.filter((c) => state.srs[c.id].due === d).length;
  });
  const maxCount = Math.max(1, ...counts);
  $('forecastChart').innerHTML = days.map((d, i) => {
    const dt = new Date(d + 'T00:00:00');
    const label = i === 0 ? '今天' : (i === 1 ? '明天' : (dt.getMonth() + 1) + '/' + dt.getDate());
    return '<div class="fc-col' + (i === 0 ? ' today' : '') + '"><span class="fc-num">' + counts[i] + '</span>' +
      '<div class="fc-bar" style="height:' + Math.max(4, Math.round(counts[i] / maxCount * 100)) + '%"></div>' +
      '<span class="fc-day">' + label + '</span></div>';
  }).join('');

  // type stats
  const types = ['essay', 'section', 'term', 'pitfall', 'reminder', 'summary'];
  $('typeStats').innerHTML = types.map((t) => {
    const list = CARDS.filter((c) => c.type === t);
    if (!list.length) return '';
    const sn = list.filter((c) => state.srs[c.id]).length;
    const ms = list.filter((c) => isMastered(state.srs[c.id])).length;
    const pct = Math.round(sn / list.length * 100);
    return '<div class="ts-row"><span class="name">' + TYPE_META[t].label + '</span><span class="bar"><i style="width:' + pct + '%"></i></span>' +
      '<span class="val">' + sn + '/' + list.length + ' 学 · 掌 ' + ms + '</span></div>';
  }).join('');

  $('masterLegend').textContent = '条形 = 已学覆盖率 · 掌握 = 间隔≥7天且答对≥2次';
  $('chapterStats').innerHTML = DATA.chapters.filter((ch) => ch.id !== 'appendix').map((ch) => {
    const st = chapterCardStats(ch.id);
    const pct = st.total ? Math.round(st.mastered / st.total * 100) : 0;
    return '<div class="cs-row"><span class="name">' + esc(ch.short) + ' · ' + esc(ch.title) + '</span>' +
      '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
      '<span class="pct">已学 ' + st.seen + '/' + st.total + ' · 掌握 ' + st.mastered + '</span></div>';
  }).join('');

  // 30-day heatmap
  let hm = '';
  for (let i = 29; i >= 0; i--) {
    const d = addDays(today, -i);
    const n = (state.log[d] || {}).reviews || 0;
    const lv = n === 0 ? 0 : (n < 10 ? 1 : (n < 20 ? 2 : (n < 40 ? 3 : 4)));
    hm += '<i class="hm l' + lv + '" title="' + d + '：' + n + ' 次复习"></i>';
  }
  $('heatmap').innerHTML = hm;
}

/* ---------------- settings ---------------- */
function renderSettings() {
  $('setGoal').value = state.settings.dailyGoal || 25;
  $('setNew').value = state.settings.newPerDay == null ? 15 : state.settings.newPerDay;
  $('setRate').value = state.settings.ttsRate || 0.95;
  $('rateLabel').textContent = '(' + Number(state.settings.ttsRate || 0.95).toFixed(2) + 'x)';
  let bytes = 0;
  try { bytes = new Blob([JSON.stringify(state)]).size; } catch (e) {}
  const mainLearned = mainCards().filter((c) => state.srs[c.id]).length;
  $('storageInfo').textContent = '当前本地记录约 ' + (bytes / 1024).toFixed(1) + ' KB，已学 ' + mainLearned + ' / ' + mainCards().length + ' 道主观题，速记条目 ' + quickCards().length + ' 条。';
}

/* ---------------- speech ---------------- */
function speak(text, rate) {
  if (!('speechSynthesis' in window)) { toast('当前浏览器不支持语音朗读'); return; }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = rate || state.settings.ttsRate || 0.95;
    window.speechSynthesis.speak(u);
  } catch (e) { toast('朗读失败'); }
}
function speakCurrent(which) {
  if (!session || !session.cardId) return;
  const card = cardMap[session.cardId];
  if (!card) return;
  if (which === 'prompt') speak(card.prompt + (card.cue ? '。' + card.cue : ''));
  else speak(card.blocks.join('。'));
}

/* ---------------- event wiring ---------------- */
function bindEvents() {
  // nav
  $$('#mainNav .nav-btn').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
  $('brandLink').addEventListener('click', (e) => { e.preventDefault(); switchView('today'); });

  // today
  $('startDailyBtn').addEventListener('click', () => startDaily(false));
  $('startDueOnlyBtn').addEventListener('click', () => startDaily(true));
  $('randomDrillBtn').addEventListener('click', () => startRandom(20));
  $('goLibraryBtn').addEventListener('click', () => switchView('library'));
  $('quickModes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    if (b.dataset.quick === 'speed') switchView('speed');
    else if (b.dataset.quick === 'random') startRandom(20);
    else startType(b.dataset.quick);
  });
  document.addEventListener('click', (e) => {
    const q = e.target.closest('[data-quick-drill]'); if (!q) return;
    startQuickDrill(q.dataset.quickDrill === 'all' ? 0 : 10);
  });
  $('goSpeedBtn').addEventListener('click', () => switchView('speed'));
  $('speedPresets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-speed-scope]'); if (!b) return;
    startSpeedSession(b.dataset.speedScope, parseInt(b.dataset.speedLimit, 10) || 0);
  });
  $('todayChapters').addEventListener('click', (e) => {
    const row = e.target.closest('[data-ch]'); if (!row) return;
    state.libChapter = row.dataset.ch; save(); switchView('library');
  });

  // study setup
  $('setupOptions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-setup]'); if (!b) return; handleSetup(b.dataset.setup);
  });
  $('exitStudyBtn').addEventListener('click', () => {
    if (session && !session.finished && session.stats.reviewed > 0) {
      if (!confirm('退出本轮？已完成的卡片已经保存。')) return;
    }
    exitSession();
  });
  $('starBtn').addEventListener('click', () => {
    if (!session || !session.cardId) return;
    const id = session.cardId;
    state.stars[id] = !state.stars[id];
    if (!state.stars[id]) delete state.stars[id];
    save(); renderCard(); updateHeader();
  });
  $('modeSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]'); if (!b || !session) return;
    session.mode = b.dataset.mode;
    state.settings.mode = session.mode; save();
    session.revealed = false; session.hintShown = false; session.revealedBlanks = {}; session.typingChecked = false; session.typingFeedback = null;
    renderSetupModes(); renderCard();
  });
  $('speakPromptBtn').addEventListener('click', () => speakCurrent('prompt'));
  $('speakAnswerBtn').addEventListener('click', () => speakCurrent('answer'));

  // library
  $('chapterTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ch]'); if (!b) return;
    state.libChapter = b.dataset.ch; save(); renderChapterTabs(); renderChapterView();
  });
  $('searchInput').addEventListener('input', debounce(() => {
    const q = $('searchInput').value.trim();
    $('searchClear').classList.toggle('hidden', !q);
    renderLibrary();
  }, 140));
  $('searchClear').addEventListener('click', () => {
    $('searchInput').value = ''; $('searchClear').classList.add('hidden'); renderLibrary(); $('searchInput').focus();
  });
  $('searchPanel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-card]'); if (!b) return;
    startSingle(b.dataset.card);
  });
  $('chapterView').addEventListener('click', (e) => {
    // mask click reveal
    const mk = e.target.closest('.maskable');
    if (mk && libHide) {
      e.stopPropagation();
      mk.classList.toggle('revealed');
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'toggle-hide') { libHide = !libHide; renderChapterView(); }
    else if (a === 'recite-chapter') startChapter(state.libChapter);
    else if (a === 'recite-quick') startQuickDrill(10);
    else if (a === 'recite-term') startType('term');
    else if (a === 'recite-essay') startSingle(act.dataset.id);
  });

  // leech
  $('leechFilters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]'); if (!b) return;
    state.leechFilter = b.dataset.filter; renderLeech();
  });
  $('drillLeechBtn').addEventListener('click', drillLeech);
  $('leechList').addEventListener('click', (e) => {
    const single = e.target.closest('[data-leech]');
    if (single) { startSingle(single.dataset.leech); return; }
    const unstar = e.target.closest('[data-unstar]');
    if (unstar) { delete state.stars[unstar.dataset.unstar]; save(); renderLeech(); updateHeader(); return; }
    const exp = e.target.closest('[data-expand]');
    if (exp) { exp.closest('.leech-item').classList.toggle('expanded'); }
  });

  // settings
  $('setGoal').addEventListener('change', function () {
    state.settings.dailyGoal = clampInt(this.value, 5, 300, 25); this.value = state.settings.dailyGoal; save(); toast('已保存每日目标');
  });
  $('setNew').addEventListener('change', function () {
    state.settings.newPerDay = clampInt(this.value, 0, 200, 15); this.value = state.settings.newPerDay; save(); toast('已保存每日新卡上限');
  });
  $('setRate').addEventListener('input', function () {
    state.settings.ttsRate = Math.max(0.6, Math.min(1.4, Number(this.value) || 0.95));
    $('rateLabel').textContent = '(' + state.settings.ttsRate.toFixed(2) + 'x)';
    save();
  });
  $('exportBtn').addEventListener('click', exportData);
  $('importFile').addEventListener('change', importData);
  $('resetBtn').addEventListener('click', () => {
    if (!confirm('确定清空全部背诵记录？错题、进度和统计都会删除，且无法恢复（建议先导出备份）。')) return;
    localStorage.removeItem(STORE_KEY);
    state = defaultState();
    session = null;
    libHide = false;
    renderToday(); renderSettings(); updateHeader(); renderStudy();
    toast('已清空全部记录');
  });

  // global keyboard
  document.addEventListener('keydown', onKeydown);
  // save on unload
  window.addEventListener('beforeunload', flushSave);
}
function debounce(fn, ms) {
  let t = null;
  return function () { clearTimeout(t); t = setTimeout(() => fn.apply(this, arguments), ms); };
}
function clampInt(v, min, max, fallback) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
function onKeydown(e) {
  const ae = document.activeElement;
  const typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
  if (e.key === 'Escape' && currentView === 'study' && session && !typing) { exitSession(); return; }
  if (currentView !== 'study' || !session || session.finished) return;
  if (typing) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && session.mode === 'typing' && !session.revealed) {
      e.preventDefault(); checkTyping();
    }
    return;
  }
  if (session.mode === 'typing' && !session.revealed) return;
  if (e.key === ' ' || e.code === 'Space') {
    e.preventDefault();
    if (!session.revealed) { session.revealed = true; renderCard(); }
    return;
  }
  if (session.revealed && session.speed) {
    if (e.key === '1') { e.preventDefault(); gradeCard(0); }
    else if (e.key === '2') { e.preventDefault(); gradeCard(2); }
    return;
  }
  if (session.revealed && ['1', '2', '3', '4'].indexOf(e.key) >= 0) {
    e.preventDefault(); gradeCard(Number(e.key) - 1);
  }
}
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'xigai-recite-backup-' + todayISO() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('已导出进度文件');
}
function importData() {
  const f = this.files && this.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!d || typeof d !== 'object' || !d.srs || !d.log) throw new Error('bad');
      const base = defaultState();
      state = Object.assign(base, d);
      state.settings = Object.assign(base.settings, d.settings || {});
      if (!state.stars) state.stars = {};
      if (!state.dailyNew) state.dailyNew = {};
      pruneOrphans();
      session = null;
      save(); flushSave();
      renderToday(); renderSettings(); updateHeader();
      toast('导入成功');
    } catch (err) { toast('文件格式不正确，导入失败'); }
  };
  reader.readAsText(f);
  this.value = '';
}

/* ---------------- init ---------------- */
bindEvents();
renderToday();
updateHeader();
renderStudy();
$('setGoal').value = state.settings.dailyGoal;
$('setNew').value = state.settings.newPerDay;
})();
