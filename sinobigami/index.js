// ==========================================
// シノビガミ キャラシ作成サイト - メインスクリプト
// ==========================================
// マギロギと共通の処理は ../common/ にあり、このファイルより先に読み込まれる
// (sheet-common.js: テーマ・トースト・タグ・行の増減・立ち絵・保存と共有リンク / character-list.js: ログインとキャラ一覧 /
// sheet-image.js: キャラシ画像)。

// ==========================================
// PC表示モード：忍法/背景&関係/奥義&忍具の切り替え
// ==========================================
(() => {
  const CENTER_PAGES = [
    { key: 'ninpo', label: '忍法' },
    { key: 'haikei-relation', label: '背景・関係' },
    { key: 'ougi-ningu', label: '奥義・忍具' },
  ];
  const btn = document.getElementById('center_switch_btn');
  if (!btn) return;
  let currentCenterPage = 'ninpo';

  const PAGE_ROOT_SELECTORS = {
    'ninpo': ['#ninpo_section'],
    'haikei-relation': ['#haikei_section', '.relation-panel'],
    'ougi-ningu': ['#ougi_section'],
  };

  // 非表示中に高さ0で固定されたテキストエリアを、表示された時点で再計算させる
  const resyncPageHeights = (key) => {
    (PAGE_ROOT_SELECTORS[key] || []).forEach(sel => resyncTextareaHeights(document.querySelector(sel)));
  };

  const applyPage = (key) => {
    currentCenterPage = key;
    document.documentElement.setAttribute('data-center-page', key);
    const page = CENTER_PAGES.find(p => p.key === key) || CENTER_PAGES[0];
    btn.textContent = page.label;
    resyncPageHeights(key);
  };

  applyPage('ninpo');

  btn.addEventListener('click', () => {
    const idx = CENTER_PAGES.findIndex(p => p.key === currentCenterPage);
    const next = CENTER_PAGES[(idx + 1) % CENTER_PAGES.length].key;
    applyPage(next);
  });
})();

// --- シノビガミ用のヘルパー ---

/** 忍具欄の入力値を数値にする。半角/全角数字のみで構成されていればその数、それ以外(空欄・文字混じり等)は0 */
const parseNinguCount = (value = '') => {
  const halfWidth = String(value).trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  return /^\d+$/.test(halfWidth) ? Number(halfWidth) : 0;
};

/**
 * キャラの区分(基本情報の「区分」)。lifeLabel は生命力の欄の見出し。区分を増やすときはここに足す。
 * 値の無い古いデータや不明な値はシノビとして扱う(APIの一覧の要約も同じ)。
 */
const CHARACTER_KINDS = {
  shinobi: { label: 'シノビ', lifeLabel: '追加生命力' },
  enemy: { label: 'エネミー', lifeLabel: '生命力' },
};
const DEFAULT_CHARACTER_KIND = 'shinobi';
const getCharacterKind = () => {
  const kind = getFieldValue('char_kind', DEFAULT_CHARACTER_KIND);
  return CHARACTER_KINDS[kind] ? kind : DEFAULT_CHARACTER_KIND;
};

/** 区分に合わせて、生命力の欄の見出しを変える */
const applyCharacterKindUI = () => {
  const label = document.getElementById('life_extra_label');
  if (label) label.textContent = CHARACTER_KINDS[getCharacterKind()].lifeLabel;
};
document.getElementById('char_kind')?.addEventListener('change', applyCharacterKindUI);

/** 奥義データを収集 */
const collectOugi = () => collectRows('ougi_name', {
  name: textField('ougi_name'),
  skill: textField('ougi_skill'),
  kaizou: textField('ougi_kaizou'),
  effect: textField('ougi_effect'),
});

/** 忍法の項目(保存データの短縮形の並び順でもある) */
const NINPO_FIELDS = ['name', 'type', 'skill', 'range', 'cost', 'effect', 'ref'];
const NINPO_TEXT_FIELD_ORDER = ['type', 'range', 'cost', 'skill', 'ref'];
const NINPO_LABEL_MAP = {
  type: 'タイプ',
  range: '間合',
  cost: 'コスト',
  skill: '指定特技',
  ref: '参照p',
};
let ninpoInputMode = 'grid';

const normalizeNinpoText = (value = '') => String(value).replace(/\r\n/g, '\n');

const NINPO_TYPES = ['攻撃', 'サポート', '装備'];

/** 「攻撃忍法」などを、表の選択肢(「攻撃」)にする */
const normalizeNinpoType = (value = '') => {
  const trimmed = String(value).trim();
  const base = trimmed.replace(/忍法$/, '');
  return NINPO_TYPES.includes(base) ? base : trimmed;
};

const escapeNinpoText = (value = '') => normalizeNinpoText(value).trimEnd();

const normalizeNinpoName = (value = '') => String(value).trim().split(/\s+/)[0] || '';

/** 事前にsplit済みの行配列からラベル付き値を1つ取り出す（呼び出しごとの再split/正規表現生成を避けるため行配列を受け取る） */
const getNinpoFieldValue = (lines, label) => {
  const pattern = new RegExp(`^${label}(?:[：:]|[\\s\\u3000]+)\\s*(.*)$`);
  for (const line of lines) {
    const match = line.match(pattern);
    if (match) return match[1].trim();
  }
  return '';
};

const parseNinpoBlock = (block = '') => {
  const normalized = normalizeNinpoText(block).split('\n');
  const trimmedLines = normalized.map(line => line.replace(/\s+$/, ''));
  const firstContentIndex = trimmedLines.findIndex(line => line.trim() !== '');
  if (firstContentIndex < 0) {
    return { name: '', type: '', skill: '', range: '', cost: '', effect: '', ref: '' };
  }

  const name = normalizeNinpoName(trimmedLines[firstContentIndex]);
  const restLines = trimmedLines.slice(firstContentIndex + 1);
  const remainingLines = [];
  let inEffect = false;

  const type = getNinpoFieldValue(restLines, 'タイプ');
  const range = getNinpoFieldValue(restLines, '間合');
  const cost = getNinpoFieldValue(restLines, 'コスト');
  const skill = getNinpoFieldValue(restLines, '指定特技');
  const ref = getNinpoFieldValue(restLines, '参照p');

  for (let i = 0; i < restLines.length; i++) {
    const line = restLines[i];
    const trimmed = line.trim();
    if (!inEffect) {
      if (!trimmed) continue;
      if (/^(タイプ|間合|コスト|指定特技|参照p)(?:[：:]|[\s\u3000]+)/.test(trimmed)) continue;
      inEffect = true;
      remainingLines.push(line);
      continue;
    }
    if (!trimmed) break;
    remainingLines.push(line);
  }

  return {
    name,
    type: normalizeNinpoType(type),
    skill,
    range,
    cost,
    effect: remainingLines.join('\n').trimEnd(),
    ref,
  };
};

const serializeNinpoBlock = (row = {}) => {
  const lines = [];
  const name = escapeNinpoText(row.name || '');
  if (!name) return '';
  lines.push(name);
  NINPO_TEXT_FIELD_ORDER.forEach(field => {
    const label = NINPO_LABEL_MAP[field];
    const value = escapeNinpoText(field === 'type'
      ? (row[field] ? `${row[field]}忍法` : '')
      : (row[field] || ''));
    lines.push(`${label}：${value}`);
  });
  const effect = escapeNinpoText(row.effect || '');
  if (effect) lines.push(effect);
  return lines.join('\n');
};

/** 表形式の忍法の i 行目が無効化(✕)されているか */
const isNinpoGridRowDisabled = (i) => !!document.querySelector(`.btn-ninpo-disable[data-ninpo-row="${i}"]`)?.classList.contains('is-disabled');

const collectNinpoFromGrid = ({ includeDisabled = true } = {}) => {
  const rows = collectRows('ninpo_name',
    Object.fromEntries(NINPO_FIELDS.map(field => [field, textField(`ninpo_${field}`)])));
  return rows
    .map(row => ({ ...row, name: normalizeNinpoName(row.name) }))
    .filter((_, index) => includeDisabled || !isNinpoGridRowDisabled(index + 1));
};

/**
 * テキスト入力の忍法を、行ごとの無効化の状態と一緒に集める(空の行は除く)。
 * 無効化は表形式の ✕ をテキスト入力へ切り替えても保つためのもので、行の data-ninpo-disabled に持つ(保存データには入れない)
 */
const collectNinpoTextEntries = () => {
  const ninpoTextList = document.getElementById('ninpo_text_list');
  if (!ninpoTextList) return [];
  return Array.from(ninpoTextList.querySelectorAll('.ninpo-text-row'))
    .map(rowEl => ({
      row: parseNinpoBlock(rowEl.querySelector('.ninpo-text-block')?.value || ''),
      disabled: rowEl.dataset.ninpoDisabled === 'true',
    }))
    .filter(entry => !isEmptyNinpoRow(entry.row));
};

const collectNinpoFromText = ({ includeDisabled = true } = {}) => collectNinpoTextEntries()
  .filter(entry => includeDisabled || !entry.disabled)
  .map(entry => entry.row);

const isEmptyNinpoRow = makeEmptyRowChecker(NINPO_FIELDS);
const isEmptyOugiRow = makeEmptyRowChecker(['name', 'skill', 'kaizou', 'effect']);
const isEmptyHaikeiRow = makeEmptyRowChecker(['name', 'merit', 'cost', 'effect', 'ref']);
const isEmptyRelationRow = makeEmptyRowChecker(['name', 'location', 'secret', 'ougi', 'emotion_sign', 'emotion']);
const isEmptyNinguRow = makeEmptyRowChecker(['name', 'count']);

/** 忍法データを収集 (disabled行を除外するかどうか選択可能) */
const collectNinpo = ({ includeDisabled = true } = {}) => {
  if (ninpoInputMode === 'text') {
    return collectNinpoFromText({ includeDisabled });
  }
  return collectNinpoFromGrid({ includeDisabled });
};

/** 背景データを収集 */
const collectHaikei = () => collectRows('haikei_name', {
  name: textField('haikei_name'),
  merit: textField('haikei_merit'),
  cost: textField('haikei_cost'),
  effect: textField('haikei_effect'),
  ref: textField('haikei_ref'),
});

/** 関係データを収集 */
const collectRelations = () => collectRows('relation_name', {
  name: textField('relation_name'),
  location: checkboxField('relation_location'),
  secret: checkboxField('relation_secret'),
  ougi: checkboxField('relation_ougi'),
  emotion_sign: checkboxField('relation_emotion_sign'),
  emotion: textField('relation_emotion'),
});

/** 忍具の自由記述の行(兵糧丸・神通丸・遁甲符以外)を収集 */
const collectNingu = () => collectRows('ningu_item_name', {
  name: textField('ningu_item_name'),
  count: textField('ningu_item_count'),
});

/** 忍具の個数の合計(兵糧丸・神通丸・遁甲符と、自由記述の行) */
const getNinguTotal = () =>
  ['ningu_hyorogan', 'ningu_jintsumaru', 'ningu_tonkofu'].reduce((sum, key) => sum + parseNinguCount(getFieldValue(key)), 0)
  + collectNingu().reduce((sum, row) => sum + parseNinguCount(row.count), 0);

/**
 * 以前の「その他」欄(ningu_other)の値を、自由記述の1行にする。
 * 数字だけなら個数として「その他」の名前を付け、文字が混じっていれば名前欄にそのまま入れる
 */
const legacyNinguOtherRow = (value = '') => {
  const text = String(value).trim();
  if (!text) return null;
  return /^[\d０-９]+$/.test(text) ? { name: 'その他', count: text } : { name: text, count: '' };
};

// ==========================================
// DOMContentLoaded — すべての初期化を集約
// ==========================================
document.addEventListener('DOMContentLoaded', () => {

  // ──────────────────────────────
  // ダメージチェック 三状態サイクル (空→✕→黒→空)
  // ──────────────────────────────
  document.querySelectorAll('.damage-check').forEach(el => {
    el.addEventListener('click', () => {
      const current = parseInt(el.dataset.state || '0', 10);
      el.dataset.state = String((current + 1) % 3);
    });
  });

  /** 奥義の情報をクリップボードにコピー */
  const copyOugiToClipboard = (n) => {
    const [name, skill, kaizou, effect] = ['name', 'skill', 'kaizou', 'effect']
      .map(field => textField(`ougi_${field}`)(n).trim());
    const lines = [];
    if (name) lines.push(`奥義名: ${name}`);
    if (skill) lines.push(`指定特技: ${skill}`);
    if (kaizou) lines.push(`効果/改造: ${kaizou}`);
    if (effect) lines.push(`エフェクト: ${effect}`);
    const text = lines.join('\n');
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      const btn = document.querySelector(`.ougi-copy-btn[data-ougi-index="${n}"]`);
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = '✔';
        setTimeout(() => { btn.textContent = orig; }, 1000);
      }
    });
  };

  // ──────────────────────────────
  // 1a. 奥義セクション
  // ──────────────────────────────
  const ougiList = document.getElementById('ougi_list');
  const addOugiBtn = document.getElementById('add_ougi_btn');
  const removeOugiBtn = document.getElementById('remove_ougi_btn');

  const bindOugiTextarea = bindAutoResize(ougiList, '.ougi-textarea');

  const ougiRows = createRowList(ougiList, (n) => `
      <textarea name="ougi_name_${n}" class="ougi-textarea" rows="1" data-row="o${n}"></textarea>
      <textarea name="ougi_skill_${n}" class="ougi-textarea" rows="1" data-row="o${n}"></textarea>
      <textarea name="ougi_kaizou_${n}" class="ougi-textarea" rows="1" data-row="o${n}"></textarea>
      <textarea name="ougi_effect_${n}" class="ougi-textarea" rows="1" data-row="o${n}"></textarea>
      <div class="ougi-copy-cell"><button type="button" class="btn ougi-copy-btn" data-ougi-index="${n}" title="奥義情報をコピー">コピー</button></div>`,
  (n) => {
    ougiList.querySelectorAll(`.ougi-textarea[data-row="o${n}"]`).forEach(bindOugiTextarea);
    ougiList.querySelector(`.ougi-copy-btn[data-ougi-index="${n}"]`).addEventListener('click', () => copyOugiToClipboard(n));
  });

  ougiRows.add();
  if (addOugiBtn) addOugiBtn.addEventListener('click', () => ougiRows.add());
  if (removeOugiBtn) removeOugiBtn.addEventListener('click', () => ougiRows.removeLast());

  // ──────────────────────────────
  // 1a'. 忍具セクション(自由記述の行。兵糧丸・神通丸・遁甲符の3行は HTML にあり、消さない)
  // ──────────────────────────────
  const ninguList = document.getElementById('ningu_list');
  const addNinguBtn = document.getElementById('add_ningu_btn');
  const removeNinguBtn = document.getElementById('remove_ningu_btn');

  const ninguRows = createRowList(ninguList, (n) => `
      <input name="ningu_item_name_${n}" type="text" class="ningu-input ningu-name-input" placeholder="忍具名" aria-label="忍具名" />
      <input name="ningu_item_count_${n}" type="text" class="ningu-input" aria-label="個数" />`,
  (n, row = {}) => {
    byName(`ningu_item_name_${n}`).value = row.name || '';
    byName(`ningu_item_count_${n}`).value = row.count || '';
  });

  if (addNinguBtn) addNinguBtn.addEventListener('click', () => ninguRows.add());
  if (removeNinguBtn) removeNinguBtn.addEventListener('click', () => ninguRows.removeLast());

  // ──────────────────────────────
  // 1b. 忍法セクション
  // ──────────────────────────────
  const ninpoSection = document.getElementById('ninpo_section');
  const ninpoList = document.getElementById('ninpo_list');
  const ninpoTextWrap = document.getElementById('ninpo_text_wrap');
  const ninpoTextList = document.getElementById('ninpo_text_list');
  const ninpoModeToggleBtn = document.getElementById('ninpo_mode_toggle_btn');
  const addNinpoBtn = document.getElementById('add_ninpo_btn');
  const removeNinpoBtn = document.getElementById('remove_ninpo_btn');

  const bindNinpoTextarea = bindAutoResize(ninpoList, '.ninpo-textarea');

  const resizeNinpoGridRows = () => {
    if (!ninpoList) return;
    ninpoList.querySelectorAll('.ninpo-textarea').forEach(textarea => {
      resizeTextareaRow(ninpoList, '.ninpo-textarea', textarea.dataset.row);
    });
  };

  const bindNinpoTextBlock = bindAutoResize(ninpoTextList, '.ninpo-text-block');

  const countNinpoTextRows = () => ninpoTextList ? ninpoTextList.querySelectorAll('.ninpo-text-row').length : 0;

  /** テキスト入力の行の見出し。表形式で無効化(✕)した忍法には「（無効）」を付ける */
  const ninpoTextRowHeadLabel = (n, disabled) => `忍法 ${n}${disabled ? '（無効）' : ''}`;

  const addNinpoTextRow = (row = {}, { disabled = false } = {}) => {
    if (!ninpoTextList) return;
    const n = countNinpoTextRows() + 1;
    const rowHTML = `
      <div class="ninpo-text-row" data-ninpo-disabled="${disabled}">
        <div class="ninpo-text-row-head">${ninpoTextRowHeadLabel(n, disabled)}</div>
        <textarea name="ninpo_text_${n}" class="ninpo-text-block${disabled ? ' ninpo-cell-disabled' : ''}" rows="8" data-row="${n}" placeholder="${n}件目の忍法を入力"></textarea>
      </div>`;
    ninpoTextList.insertAdjacentHTML('beforeend', rowHTML);
    const textarea = ninpoTextList.querySelector(`textarea[name="ninpo_text_${n}"]`);
    if (textarea) {
      textarea.value = row.name ? serializeNinpoBlock(row) : '';
      bindNinpoTextBlock(textarea);
    }
  };

  const renumberNinpoTextRows = () => {
    if (!ninpoTextList) return;
    ninpoTextList.querySelectorAll('.ninpo-text-row').forEach((row, index) => {
      const rowNumber = index + 1;
      const head = row.querySelector('.ninpo-text-row-head');
      const textarea = row.querySelector('.ninpo-text-block');
      if (head) head.textContent = ninpoTextRowHeadLabel(rowNumber, row.dataset.ninpoDisabled === 'true');
      if (textarea) {
        textarea.name = `ninpo_text_${rowNumber}`;
        textarea.dataset.row = String(rowNumber);
      }
    });
  };

  const removeNinpoTextRow = () => {
    if (!ninpoTextList) return;
    const rows = ninpoTextList.querySelectorAll('.ninpo-text-row');
    if (rows.length <= 1) return;
    rows[rows.length - 1].remove();
    renumberNinpoTextRows();
  };

  const clearNinpoTextRows = () => {
    if (!ninpoTextList) return;
    ninpoTextList.innerHTML = '';
  };

  const syncNinpoTextFromGrid = () => {
    if (!ninpoTextList) return;
    clearNinpoTextRows();
    const rows = collectNinpoFromGrid({ includeDisabled: true });
    const renderRows = rows.length ? rows : [{}];
    renderRows.forEach((row, index) => addNinpoTextRow(row, { disabled: isNinpoGridRowDisabled(index + 1) }));
    renumberNinpoTextRows();
  };

  const syncNinpoGridFromText = () => {
    if (!ninpoList) return;
    const entries = collectNinpoTextEntries();
    ninpoRows.clear();
    const renderEntries = entries.length ? entries : [{ row: {}, disabled: false }];
    renderEntries.forEach(({ row, disabled }) => {
      const n = ninpoRows.add(row);
      if (disabled) toggleNinpoDisable(n);
    });
  };

  const updateNinpoModeUI = () => {
    if (ninpoModeToggleBtn) ninpoModeToggleBtn.textContent = '切り替え';
    applyInputModeUI('ninpo', ninpoInputMode === 'text', { section: ninpoSection, textWrap: ninpoTextWrap, grid: ninpoList });
  };

  const setNinpoMode = (mode) => {
    if (mode === ninpoInputMode) return;
    if (mode === 'text') syncNinpoTextFromGrid();
    else syncNinpoGridFromText();
    ninpoInputMode = mode;
    updateNinpoModeUI();
    // 表示されてから高さを合わせ直す(非表示の間は高さを計算できないため)
    resyncTextareaHeights(mode === 'text' ? ninpoTextList : ninpoList);
  };

  /** 忍法の行を入れ替える */
  const swapNinpoRows = (rowA, rowB) => {
    if (rowA < 1 || rowB < 1 || rowA > ninpoRows.count || rowB > ninpoRows.count || rowA === rowB) return;
    swapRowValues('ninpo', NINPO_FIELDS, rowA, rowB);
    // 無効化(✕)の状態が違うときは、両方を反転して入れ替える
    if (isNinpoGridRowDisabled(rowA) !== isNinpoGridRowDisabled(rowB)) {
      toggleNinpoDisable(rowA);
      toggleNinpoDisable(rowB);
    }
    [rowA, rowB].forEach(r => resizeTextareaRow(ninpoList, '.ninpo-textarea', String(r)));
  };

  const ninpoRows = createRowList(ninpoList, (n) => `
      <textarea name="ninpo_name_${n}" class="ninpo-textarea" rows="1" data-row="${n}"></textarea>
      <select name="ninpo_type_${n}">
        <option value="攻撃">攻撃</option>
        <option value="サポート">サポート</option>
        <option value="装備">装備</option>
      </select>
      <textarea name="ninpo_skill_${n}" class="ninpo-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="ninpo_range_${n}" class="ninpo-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="ninpo_cost_${n}" class="ninpo-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="ninpo_effect_${n}" class="ninpo-textarea" rows="1" data-row="${n}"></textarea>
      <input type="text" name="ninpo_ref_${n}" />
      <div class="ninpo-move-btns">
        <button type="button" class="btn-move btn-move-up" data-ninpo-row="${n}" title="上へ移動">▲</button>
        <button type="button" class="btn-move btn-ninpo-disable" data-ninpo-row="${n}" title="無効化切替">✕</button>
        <button type="button" class="btn-move btn-move-down" data-ninpo-row="${n}" title="下へ移動">▼</button>
      </div>`,
  // skipResize: まとめて足すときは、最後に resizeNinpoGridRows で高さを合わせる
  (n, row = {}, { skipResize = false } = {}) => {
    NINPO_FIELDS.forEach(field => {
      byName(`ninpo_${field}_${n}`).value = row[field] || (field === 'type' ? '攻撃' : '');
    });
    ninpoList.querySelectorAll(`.ninpo-textarea[data-row="${n}"]`).forEach(bindNinpoTextarea);
    if (!skipResize) resizeTextareaRow(ninpoList, '.ninpo-textarea', String(n));
  });

  /** 忍法行の無効化状態を切り替え */
  const toggleNinpoDisable = (row) => {
    const btn = document.querySelector(`.btn-ninpo-disable[data-ninpo-row="${row}"]`);
    if (!btn) return;
    const isDisabled = btn.classList.toggle('is-disabled');
    NINPO_FIELDS.forEach(field => byName(`ninpo_${field}_${row}`)?.classList.toggle('ninpo-cell-disabled', isDisabled));
    btn.closest('.ninpo-move-btns')?.classList.toggle('ninpo-cell-disabled', isDisabled);
  };

  if (ninpoList) {
    ninpoList.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-move');
      if (!btn) return;
      const row = parseInt(btn.dataset.ninpoRow, 10);
      if (btn.classList.contains('btn-move-up')) {
        swapNinpoRows(row, row - 1);
      } else if (btn.classList.contains('btn-move-down')) {
        swapNinpoRows(row, row + 1);
      } else if (btn.classList.contains('btn-ninpo-disable')) {
        toggleNinpoDisable(row);
      }
    });
  }

  /** 新規作成時の忍法(接近戦攻撃の行と、空の行) */
  const addInitialNinpoRows = () => {
    ninpoRows.add({ name: '接近戦攻撃', type: '攻撃', range: '1', cost: '0', effect: '接近戦ダメージを1点与える。', ref: '基78' }, { skipResize: true });
    ninpoRows.add({}, { skipResize: true });
    resizeNinpoGridRows();
  };

  if (ninpoList) addInitialNinpoRows();
  if (addNinpoBtn) addNinpoBtn.addEventListener('click', () => {
    if (ninpoInputMode === 'text') addNinpoTextRow();
    else ninpoRows.add();
  });
  if (removeNinpoBtn) removeNinpoBtn.addEventListener('click', () => {
    if (ninpoInputMode === 'text') removeNinpoTextRow();
    else if (ninpoRows.count > 1) ninpoRows.removeLast(); // 表は1行残す
  });
  if (ninpoModeToggleBtn) ninpoModeToggleBtn.addEventListener('click', () => setNinpoMode(ninpoInputMode === 'grid' ? 'text' : 'grid'));

  updateNinpoModeUI();

  // ──────────────────────────────
  // 1c. 背景セクション
  // ──────────────────────────────
  const haikeiList = document.getElementById('haikei_list');
  const addHaikeiBtn = document.getElementById('add_haikei_btn');
  const removeHaikeiBtn = document.getElementById('remove_haikei_btn');

  const bindHaikeiTextarea = bindAutoResize(haikeiList, '.haikei-textarea');

  const haikeiRows = createRowList(haikeiList, (n) => `
      <textarea name="haikei_name_${n}" class="haikei-textarea" rows="1" data-row="h${n}"></textarea>
      <select name="haikei_merit_${n}">
        <option value="長所">長所</option>
        <option value="弱点">弱点</option>
      </select>
      <input type="text" name="haikei_cost_${n}" />
      <textarea name="haikei_effect_${n}" class="haikei-textarea" rows="1" data-row="h${n}"></textarea>
      <input type="text" name="haikei_ref_${n}" />`,
  (n) => haikeiList.querySelectorAll(`.haikei-textarea[data-row="h${n}"]`).forEach(bindHaikeiTextarea));

  haikeiRows.add();
  if (addHaikeiBtn) addHaikeiBtn.addEventListener('click', () => haikeiRows.add());
  if (removeHaikeiBtn) removeHaikeiBtn.addEventListener('click', () => haikeiRows.removeLast());

  // ──────────────────────────────
  // 2. 関係セクション
  // ──────────────────────────────
  const relationList = document.getElementById('relation_list');
  const addRelationBtn = document.getElementById('add_relation_btn');
  const removeRelationBtn = document.getElementById('remove_relation_btn');

  const bindRelationTextarea = bindAutoResize(relationList, '.relation-textarea');

  const relationRows = createRowList(relationList, (n) => `
      <textarea name="relation_name_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>
      <div class="relation-checkbox-cell">
        <div class="box-container">
          <input type="checkbox" id="relation_location_${n}" class="box-check" />
          <label for="relation_location_${n}" class="box-label"></label>
        </div>
      </div>
      <div class="relation-checkbox-cell">
        <div class="box-container">
          <input type="checkbox" id="relation_secret_${n}" class="box-check" />
          <label for="relation_secret_${n}" class="box-label"></label>
        </div>
      </div>
      <div class="relation-checkbox-cell">
        <div class="box-container">
          <input type="checkbox" id="relation_ougi_${n}" class="box-check" />
          <label for="relation_ougi_${n}" class="box-label"></label>
        </div>
      </div>
      <div class="emotion-cell">
        <input type="checkbox" id="relation_emotion_sign_${n}" class="emotion-sign-toggle" title="＋/－切り替え" />
        <textarea name="relation_emotion_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>
      </div>`,
  (n) => relationList.querySelectorAll(`.relation-textarea[data-row="${n}"]`).forEach(bindRelationTextarea));

  if (relationList) relationRows.add();
  if (addRelationBtn) addRelationBtn.addEventListener('click', () => relationRows.add());
  if (removeRelationBtn) removeRelationBtn.addEventListener('click', () => relationRows.removeLast());

  // ──────────────────────────────
  // 2b. 上位流派 → ギャップ自動設定
  // ──────────────────────────────
  const schoolSelect = document.getElementById('school');
  const SCHOOL_GAP_MAP = {
    '斜歯忍軍':     ['gap6', 'gap1'],  // 妖術↔器術, 器術↔体術
    '鞍馬神流':     ['gap1', 'gap2'],  // 器術↔体術, 体術↔忍術
    'ハグレモノ':   ['gap2', 'gap3'],  // 体術↔忍術, 忍術↔謀術
    '比良坂機関':   ['gap3', 'gap4'],  // 忍術↔謀術, 謀術↔戦術
    '私立御斎学園': ['gap4', 'gap5'],  // 謀術↔戦術, 戦術↔妖術
    '隠忍の血統':   ['gap5', 'gap6'],  // 戦術↔妖術, 妖術↔器術
  };
  const ALL_GAPS = ['gap1', 'gap2', 'gap3', 'gap4', 'gap5', 'gap6'];

  const applySchoolGaps = () => {
    const school = schoolSelect ? schoolSelect.value : '';
    const activeGaps = SCHOOL_GAP_MAP[school] || [];
    ALL_GAPS.forEach(id => {
      const cb = document.getElementById(id);
      if (cb) cb.checked = activeGaps.includes(id);
    });
  };

  if (schoolSelect) schoolSelect.addEventListener('change', applySchoolGaps);

  // ──────────────────────────────
  // 3. 保存データの組み立てと反映(JSONファイル・サーバーへの保存・共有リンクは sheet-common.js)
  // ──────────────────────────────
  /** 行を増減できる欄(奥義・忍法・背景・関係・忍具の自由記述)の name */
  const ROW_FIELD_PATTERN = /^(ougi_|ninpo_|haikei_|relation_|ningu_item_)/;
  const getRevealPassword = () => document.getElementById('reveal_password')?.value || '';

  /** 現在の入力内容からセーブデータ(JSON化可能なオブジェクト)を構築 */
  const buildSaveData = () => {
    const data = { inputs: {}, checkboxes: {}, ougi: [], ninpo: [], relations: [], image: savedImageBase64 };

    sheetTextFields().forEach(el => {
      // タグの入力欄(タグは tags に入れる)と、隠す欄のパスワード(revealPassword に入れる)は inputs に入れない
      if (['tag_input', 'reveal_password', 'reveal_password_prompt_input'].includes(el.id)) return;
      // 行を増減できる欄は、下でそれぞれの配列に入れる
      if (ROW_FIELD_PATTERN.test(el.name || '')) return;
      data.inputs[el.id || el.name] = el.value;
    });
    data.tags = [...characterTags];
    document.querySelectorAll('input[type="checkbox"]').forEach(el => {
      if (!/^relation_(secret|ougi|location|emotion_sign)_/.test(el.id)) data.checkboxes[el.id] = el.checked;
    });
    data.ougi = collectOugi().filter(row => !isEmptyOugiRow(row));
    data.ninpo = collectNinpo().filter(row => !isEmptyNinpoRow(row));
    data.haikei = collectHaikei().filter(row => !isEmptyHaikeiRow(row));
    data.relations = collectRelations().filter(row => !isEmptyRelationRow(row));
    data.ningu = collectNingu().filter(row => !isEmptyNinguRow(row));
    data.revealPassword = getRevealPassword();
    return data;
  };

  /** フォームの入力欄(隠す欄のパスワードを含む)・チェック状態・画像・タグを初期状態にクリアする(applyLoadedData/resetCharacterFormで共有) */
  const clearCharacterForm = () => {
    clearSheetFields(el => el.id === 'reveal_password_prompt_input' || ROW_FIELD_PATTERN.test(el.name || ''));
    document.querySelectorAll('.skill-check, .gap-check').forEach(cb => { cb.checked = false; });
    document.querySelectorAll('.damage-check').forEach(el => { el.dataset.state = '0'; });
    clearCharacterImage();
    setCharacterTags([]);
  };

  /**
   * 奥義・背景・関係の行を、保存データの行で作り直す。fill(n, row) は n 行目の欄に値を入れる。
   * 1件も無いと欄ごと消えて見えるので、新規作成時と同じく空の行を1つ残す
   */
  const replaceRows = (rows, items, fill) => {
    rows.clear();
    items.forEach(item => fill(rows.add(), item));
    if (rows.count === 0) rows.add();
  };
  /** n 行目の欄「prefix_項目_n」に values を入れ、resizeField の欄の高さを合わせる */
  const fillRow = (prefix, n, values, resizeField) => {
    Object.entries(values).forEach(([field, value]) => { byName(`${prefix}_${field}_${n}`).value = value || ''; });
    byName(`${prefix}_${resizeField}_${n}`).dispatchEvent(new Event('input'));
  };

  /** セーブデータ(JSON)を現在のフォームへ反映(前のキャラの残留を防ぐため、まず全体をクリアしてから適用) */
  const applyLoadedData = (data) => {
    clearCharacterForm();

    applyInputsAndCheckboxes(data);
    setCharacterTags(data.tags);
    if (data.ougi) {
      replaceRows(ougiRows, data.ougi.filter(row => !isEmptyOugiRow(row)), (i, og) => {
        fillRow('ougi', i, { name: og.name, skill: og.skill, kaizou: og.kaizou, effect: og.effect }, 'effect');
      });
    }
    // 忍法はテキスト入力中でも表に入れる(テキスト入力の欄は、この関数の最後に表から作り直す)
    if (data.ninpo) {
      ninpoRows.clear();
      data.ninpo.filter(row => !isEmptyNinpoRow(row)).forEach(row => ninpoRows.add(row, { skipResize: true }));
      resizeNinpoGridRows();
    }
    if (data.haikei) {
      replaceRows(haikeiRows, data.haikei.filter(row => !isEmptyHaikeiRow(row)), (i, hk) => {
        // 以前の保存データは「短所」なので「弱点」に読み替える
        const merit = hk.merit === '短所' ? '弱点' : (hk.merit || '長所');
        fillRow('haikei', i, { name: hk.name, merit, cost: hk.cost, effect: hk.effect, ref: hk.ref }, 'effect');
      });
    }
    if (data.relations) {
      replaceRows(relationRows, data.relations.filter(row => !isEmptyRelationRow(row)), (j, rel) => {
        ['location', 'secret', 'ougi', 'emotion_sign'].forEach(field => {
          document.getElementById(`relation_${field}_${j}`).checked = rel[field] || false;
        });
        fillRow('relation', j, { name: rel.name, emotion: rel.emotion }, 'name');
      });
    }
    // 忍具の自由記述の行。前のキャラの行を残さないよう、データに無くても必ず作り直す。
    // 以前の「その他」欄に値があるデータは、その内容を1行目にする
    ninguRows.clear();
    const legacyNingu = legacyNinguOtherRow(data.inputs?.ningu_other);
    [...(legacyNingu ? [legacyNingu] : []), ...(Array.isArray(data.ningu) ? data.ningu : [])]
      .filter(row => !isEmptyNinguRow(row))
      .forEach(row => ninguRows.add(row));
    if (data.image) showLoadedImage(data.image);
    const revealPasswordInput = document.getElementById('reveal_password');
    if (revealPasswordInput) revealPasswordInput.value = data.revealPassword || '';
    if (ninpoInputMode === 'text') syncNinpoTextFromGrid();
    applyCharacterKindUI();
    syncTabTitle();
    refreshOwnerPasswordUI();
  };

  // ──────────────────────────────
  // 3b. 共有用の圧縮データ形式(キー名を持たない位置配列化・短縮キー化)
  // ──────────────────────────────
  const OUGI_ORDER = ['name', 'skill', 'kaizou', 'effect'];
  const HAIKEI_ORDER = ['name', 'merit', 'cost', 'effect', 'ref'];
  const NINGU_ORDER = ['name', 'count'];
  // ningu_other(no)は以前の「その他」欄。今は保存しないが、古いデータを読むために残している
  const INPUT_KEY_MAP = {
    name: 'n', furigana: 'fu', age: 'a', gender: 'g', school: 'sc', sub_school: 'ss', rank: 'rk',
    join_condition: 'jc', manner: 'mn', nemesis: 'nm', face: 'fc', belief: 'bl', points: 'pt', life_extra: 'le', char_kind: 'kd',
    setting: 'st', ningu_hyorogan: 'nh', ningu_jintsumaru: 'nj',
    ningu_tonkofu: 'nt', ningu_other: 'no', special_skill: 'sp',
  };
  const INPUT_KEY_MAP_REV = Object.fromEntries(Object.entries(INPUT_KEY_MAP).map(([k, v]) => [v, k]));
  const rowsToArrays = (rows, order) => rows.map(row => trimTrailingEmpty(order.map(k => row[k] || '')));
  const arraysToRows = (arrs, order) => arrs.map(arr => {
    const row = {};
    order.forEach((k, i) => { row[k] = arr[i] || ''; });
    return row;
  });

  /** 共有用にキー名を持たない最小構造へ変換 */
  const compactifyForShare = (data) => {
    const compact = compactInputsAndChecks(data, INPUT_KEY_MAP);
    if (data.ougi && data.ougi.length) compact.og = rowsToArrays(data.ougi, OUGI_ORDER);
    if (data.ninpo && data.ninpo.length) compact.np = rowsToArrays(data.ninpo, NINPO_FIELDS);
    if (data.haikei && data.haikei.length) compact.hk = rowsToArrays(data.haikei, HAIKEI_ORDER);
    if (data.relations && data.relations.length) {
      compact.rl = data.relations.map(r => {
        const mask = (r.location ? 1 : 0) | (r.secret ? 2 : 0) | (r.ougi ? 4 : 0) | (r.emotion_sign ? 8 : 0);
        return trimTrailingEmpty([r.name || '', mask, r.emotion || '']);
      });
    }
    if (data.ningu && data.ningu.length) compact.ng = rowsToArrays(data.ningu, NINGU_ORDER);
    if (data.revealPassword) compact.pw = data.revealPassword;
    if (data.tags && data.tags.length) compact.tg = data.tags;
    return compact;
  };

  /** compactifyForShareの逆変換(applyLoadedDataが読める形へ復元) */
  const expandFromShare = (compact = {}) => {
    const data = { ...expandInputsAndChecks(compact, INPUT_KEY_MAP_REV), ougi: [], ninpo: [], haikei: [], relations: [] };
    if (compact.og) data.ougi = arraysToRows(compact.og, OUGI_ORDER);
    if (compact.np) data.ninpo = arraysToRows(compact.np, NINPO_FIELDS);
    if (compact.hk) data.haikei = arraysToRows(compact.hk, HAIKEI_ORDER);
    if (compact.rl) {
      data.relations = compact.rl.map(([name, mask, emotion]) => ({
        name: name || '',
        location: !!((mask || 0) & 1),
        secret: !!((mask || 0) & 2),
        ougi: !!((mask || 0) & 4),
        emotion_sign: !!((mask || 0) & 8),
        emotion: emotion || '',
      }));
    }
    if (Array.isArray(compact.ng)) data.ningu = arraysToRows(compact.ng, NINGU_ORDER);
    if (compact.pw) data.revealPassword = compact.pw;
    if (Array.isArray(compact.tg)) data.tags = compact.tg;
    return data;
  };

  /** キャラクターシートを新規作成用に初期状態へリセットする */
  const resetCharacterForm = () => {
    clearCharacterForm();
    if (imageInput) imageInput.value = '';

    ougiRows.clear();
    ougiRows.add();

    ninpoRows.clear();
    clearNinpoTextRows();
    addInitialNinpoRows();
    ninpoInputMode = 'grid';
    updateNinpoModeUI();

    haikeiRows.clear();
    haikeiRows.add();

    relationRows.clear();
    relationRows.add();

    ninguRows.clear();

    forgetCurrentCharacter();
    applyCharacterKindUI();
    syncTabTitle();
    refreshOwnerPasswordUI();
  };

  // ──────────────────────────────
  // 4. ココフォリア用コピー
  // ──────────────────────────────
  const copyNameBtn = document.getElementById('copy_name_btn');
  const nameInput = document.getElementById('name');

  if (copyNameBtn && nameInput) {
    copyNameBtn.addEventListener('click', () => {
      const nameValue = nameInput.value;
      if (!nameValue) { showToast('名前が入力されていません。'); return; }
      const furiganaValue = getFieldValue('furigana');
      const ccfoliaName = furiganaValue ? `${nameValue}(${furiganaValue})` : nameValue;

      let commands = 'ーーー特技ーーー\n';
      getCheckedSkillsByColumn().forEach(cb => {
        commands += `SG>=5 《${cb.value}》\n`;
      });
      const specialSkill = getFieldValue('special_skill');
      if (specialSkill) commands += `\n特記: ${specialSkill}\n`;

      commands += '\nーーー忍法ーーー\n';
      const enabledNinpo = collectNinpo({ includeDisabled: false });
      enabledNinpo.forEach(np => {
        const effectOneLine = np.effect.replace(/\r?\n/g, '');
        if (np.name) commands += `【${np.name}】(${np.type}/指定特技:${np.skill}/間合:${np.range}/コスト:${np.cost}/参照p:${np.ref})　効果:${effectOneLine}\n`;
      });

      // 変調の対象をランダムに決める行(マヒ = 習得している特技から1つ、呪い = 習得している忍法から1つ)。
      // 選ぶものが無いときは、その行を出さない(choice[] はコマンドとして成り立たない)
      const choiceLine = (names, label) => (names.length ? `choice[${names.join(',')}]  《${label}》\n` : '');
      const skillNames = getCheckedSkillsByColumn().map(cb => cb.value);
      // 忍法名は、改行と、choice の区切りに使う記号を除いた1行にする
      const ninpoNames = enabledNinpo
        .map(np => np.name.replace(/\r?\n/g, '').replace(/[,\[\]]/g, '').trim())
        .filter(Boolean);

      commands += `\nーーー表ーーー
${choiceLine(skillNames, 'マヒ')}${choiceLine(ninpoNames, '呪い')}ST　通常シーン表
FT　ファンブル表
RTT　ランダム特技決定表
ET　感情表
WT　変調表
GWT　戦国変調表`;

      // シノビガミ用ステータス配列(エネミーは分野ごとの生命力を持たないので、生命力と忍具だけ)
      const status = (label, value, max = value) => ({ label, value, max });
      const number = (key, fallback) => Number(getFieldValue(key, fallback));
      // 忍具は、各欄(兵糧丸・神通丸・遁甲符・自由記述の行)の数字の合計
      const ningu = status('忍具', getNinguTotal(), 6);
      const statusArr = getCharacterKind() === 'enemy' ? [
        status('生命力', number('life_extra', '0')),
        ningu,
      ] : [
        ...[['器術', 'kijutsu'], ['体術', 'taijutsu'], ['忍術', 'ninjutsu'], ['謀術', 'boujutsu'], ['戦術', 'senjutsu'], ['妖術', 'youjutsu']]
          .map(([label, key]) => status(label, number(key, '1'))),
        status('追加', number('life_extra', '0')),
        ningu,
      ];

      copyCcfoliaCharacter(
        { name: ccfoliaName, initiative: 0, commands, status: statusArr, params: [] },
        'ココフォリア用のキャラクターデータをクリップボードにコピーしました！\nそのままココフォリアの盤面で Ctrl+V してください。',
      );
    });
  }

  // ──────────────────────────────
  // 4b. 隠すトグル
  // ──────────────────────────────
  const hideToggleBtn = document.getElementById('hide_toggle_btn');
  const ougiSection = document.getElementById('ougi_section');
  const ninguSection = document.getElementById('ningu_section');
  const revealPasswordOwnerRow = document.getElementById('reveal_password_owner_row');
  const copyRevealPasswordBtn = document.getElementById('copy_reveal_password_btn');
  const revealPasswordModal = document.getElementById('reveal_password_modal');
  const revealPasswordPromptInput = document.getElementById('reveal_password_prompt_input');
  const revealPasswordSubmitBtn = document.getElementById('reveal_password_submit_btn');
  const revealPasswordCancelBtn = document.getElementById('reveal_password_cancel_btn');

  const ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const ICON_EYE = `<svg ${ICON_ATTRS}><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const ICON_EYE_SLASH = `<svg ${ICON_ATTRS}><path d="M3 3l18 18"/><path d="M10.6 5.2C11.05 5.07 11.52 5 12 5c7 0 11 7 11 7a19.7 19.7 0 0 1-3.22 4.06M6.5 6.6C3.6 8.4 1 12 1 12s4 7 11 7c1.3 0 2.5-.22 3.6-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;

  /** ログイン中ユーザーが現在のキャラの所有者かどうか(マイキャラ一覧に含まれるかで判定) */
  const isOwnerOfCurrentCharacter = () =>
    !!getAuthToken() && myCharactersCache.some(c => c.id === currentCharacterId);

  /** 所有者向けのパスワード設定/コピー欄の表示・非表示を更新する */
  const refreshOwnerPasswordUI = () => {
    if (!revealPasswordOwnerRow) return;
    const canEdit = !currentCharacterId || isOwnerOfCurrentCharacter();
    revealPasswordOwnerRow.style.display = canEdit ? '' : 'none';
  };

  let isHidden = true;
  const setRevealState = (hidden) => {
    isHidden = hidden;
    document.body.classList.toggle('hidden-mode', isHidden);
    // 隠している間は黒塗りの下の入力欄にTabで入れないよう inert にする
    if (ougiSection) { ougiSection.classList.toggle('hideable-section', isHidden); ougiSection.dataset.hideLabel = '奥義'; ougiSection.inert = isHidden; }
    if (ninguSection) { ninguSection.classList.toggle('hideable-section', isHidden); ninguSection.dataset.hideLabel = '忍具'; ninguSection.inert = isHidden; }
    if (hideToggleBtn) hideToggleBtn.innerHTML = isHidden ? `${ICON_EYE}表示する` : `${ICON_EYE_SLASH}隠す`;
  };

  const openRevealPasswordModal = () => {
    if (!revealPasswordModal) return;
    if (revealPasswordPromptInput) revealPasswordPromptInput.value = '';
    setModalOpen(revealPasswordModal, true);
    if (revealPasswordPromptInput) revealPasswordPromptInput.focus();
  };
  const closeRevealPasswordModal = () => setModalOpen(revealPasswordModal, false);

  const trySubmitRevealPassword = () => {
    const entered = revealPasswordPromptInput ? revealPasswordPromptInput.value : '';
    if (entered !== getRevealPassword()) {
      showToast('パスワードが違います。');
      return;
    }
    if (currentCharacterId) localStorage.setItem(`sinobigami_unlocked_${currentCharacterId}`, '1');
    closeRevealPasswordModal();
    setRevealState(false);
  };

  if (revealPasswordSubmitBtn) revealPasswordSubmitBtn.addEventListener('click', trySubmitRevealPassword);
  if (revealPasswordPromptInput) {
    revealPasswordPromptInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); trySubmitRevealPassword(); }
    });
  }
  if (revealPasswordCancelBtn) revealPasswordCancelBtn.addEventListener('click', closeRevealPasswordModal);
  if (revealPasswordModal) {
    revealPasswordModal.addEventListener('click', (e) => { if (e.target === revealPasswordModal) closeRevealPasswordModal(); });
  }

  if (copyRevealPasswordBtn) {
    copyRevealPasswordBtn.addEventListener('click', async () => {
      const password = getRevealPassword();
      if (!password) { showToast('パスワードが設定されていません。'); return; }
      await copyOrPrompt(password, 'パスワードをクリップボードにコピーしました！', 'パスワード');
    });
  }

  if (hideToggleBtn) {
    // 初期状態で隠す(所有者・記憶済みでも自動表示はしない)
    setRevealState(true);

    hideToggleBtn.addEventListener('click', () => {
      if (!isHidden) {
        setRevealState(true);
        return;
      }
      const password = getRevealPassword();
      const unlocked = currentCharacterId && localStorage.getItem(`sinobigami_unlocked_${currentCharacterId}`) === '1';
      if (!password || isOwnerOfCurrentCharacter() || unlocked) {
        setRevealState(false);
        return;
      }
      openRevealPasswordModal();
    });
  }

  // 共通の処理(キャラ一覧・保存・共有リンク)に、シノビガミの保存データの扱いを登録し、共有リンクなら読み込む
  initSheetCommon({
    buildSaveData,
    applyLoadedData,
    compactifyForShare,
    expandFromShare,
    resetCharacterForm,
    jsonFileLabel: 'シノビガミCS',
    // 自分のキャラかどうかで、隠す欄のパスワード設定の表示が変わる
    onMyCharactersLoaded: refreshOwnerPasswordUI,
  });
  refreshOwnerPasswordUI();
  if (getAuthToken()) renderMyCharacters();

  // ──────────────────────────────
  // 5. キャラシ画像の中身(生成とコピーは sheet-common.js の initSheetImageOutput)
  // ──────────────────────────────
  /** キャラシ画像の中身(部品は sheet-common.js の pv〜。中身の無い枠と行は出ない) */
  const buildPreviewHTML = () => {
    const v = (id) => getFieldValue(id);
    const mark = (on) => (on ? '■' : '□');
    const lifeLabel = CHARACTER_KINDS[getCharacterKind()].lifeLabel;

    const ougiCells = collectOugi().filter(og => og.name)
      .map(og => [og.name, og.skill, og.kaizou, og.effect]);
    const ninpoCells = collectNinpo({ includeDisabled: false }).filter(np => np.name)
      .map(np => [np.name, np.type, np.skill, np.range, np.cost, np.effect, np.ref]);
    const haikeiCells = collectHaikei().filter(hk => hk.name)
      .map(hk => [hk.name, hk.merit, hk.cost, hk.effect, hk.ref]);
    const relationCells = collectRelations().filter(r => r.name)
      .map(r => [r.name, mark(r.location), mark(r.secret), mark(r.ougi), `${r.emotion_sign ? '－' : '＋'}${r.emotion}`]);
    const ninguCells = [
      ['兵糧丸', v('ningu_hyorogan')],
      ['神通丸', v('ningu_jintsumaru')],
      ['遁甲符', v('ningu_tonkofu')],
    ].filter(([, count]) => count)
      .concat(collectNingu().filter(row => !isEmptyNinguRow(row)).map(row => [row.name || 'その他', row.count]));

    return pvSheet('シノビガミ キャラクターシート', {
      left: [
        pvSection('基本情報', pvDefinitionList([
          ['名前', v('name')],
          ['ふりがな', v('furigana')],
          ['上位流派', v('school')],
          ['流派', v('sub_school')],
          ['階級', v('rank')],
          ['信念', v('belief')],
          ['性別', v('gender')],
          ['年齢', v('age')],
          ['表の顔', v('face')],
          ['加入条件', v('join_condition')],
          ['流儀', v('manner')],
          ['仇敵', v('nemesis')],
          ['功績点', v('points')],
        ])),
        pvSection(lifeLabel, pvDefinitionList([[lifeLabel, v('life_extra')]])),
      ],
      right: [
        pvSection('立ち絵', pvImage(currentPortraitSrc())),
        pvSection('設定', pvText(v('setting'))),
      ],
      sections: [
        pvSection('特技', pvSkillTable() + pvNote('特記事項', v('special_skill'))),
        // 隠している間の奥義・忍具は、中身があるかどうかに関係なく黒塗りにする
        pvSection('奥義', isHidden
          ? pvHiddenBlock('奥義')
          : pvTable(['奥義名', '指定特技', '改造', 'エフェクト'], ougiCells, { effectColumns: [3] })),
        pvSection('忍法', pvTable(['忍法名', 'タイプ', '指定特技', '間合い', 'コスト', '効果', '参照p'], ninpoCells, { effectColumns: [5] })),
        pvSection('背景', pvTable(['背景名', '長所/弱点', '必要功績点', '効果', '参照p'], haikeiCells, { effectColumns: [3] })),
        pvSection('関係', pvTable(['人物名', '居所', '秘密', '奥義', '感情'], relationCells)),
        pvSection('忍具', isHidden ? pvHiddenBlock('忍具') : pvTable(['忍具', '個数'], ninguCells)),
      ],
    });
  };

  const ICON_SPINNER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" class="btn-spinner"><path d="M12 3a9 9 0 1 0 9 9"/></svg>`;

  initSheetImageOutput({ buildPreviewHTML, busyHTML: `${ICON_SPINNER}生成中...` });
}); // end DOMContentLoaded