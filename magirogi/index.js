// ==========================================
// マギカロギア キャラシ作成サイト - メインスクリプト
// ==========================================
// シノビガミと共通の処理(テーマ、トースト、タグ、立ち絵、ログイン、キャラ一覧、保存・共有リンクなど)は
// ../common/sheet-common.js にあり、このファイルより先に読み込まれる。

// --- マギロギ用のヘルパー ---

/** 複数のキー候補から最初に値が見つかったものを返す */
const getFirstValue = (keys, fallback = '0') => {
  for (const key of keys) {
    const v = getFieldValue(key);
    if (v) return v;
  }
  return fallback;
};

/** 魔法の各テキスト項目のオブジェクトキーとDOM上のname接尾辞の対応(collectSpells/swapSpellRowsで共有) */
const SPELL_TEXT_FIELDS = [
  { key: 'name', attr: 'name' },
  { key: 'type', attr: 'type' },
  { key: 'skill', attr: 'skill' },
  { key: 'target', attr: 'target' },
  { key: 'cost', attr: 'cost' },
  { key: 'effect', attr: 'effect' },
  { key: 'phrase', attr: 'phrase' },
  { key: 'ref', attr: 'reference_p' },
  { key: 'get', attr: 'get' },
];

/** 蔵書の入力方式('grid' = 表、'text' = ルールブックの書式のテキスト) */
let spellInputMode = 'grid';

/** 表形式の蔵書データを収集 */
const collectSpellsFromGrid = () => {
  const spells = [];
  let i = 1;
  while (document.querySelector(`[name="spell_name_${i}"]`)) {
    const spell = {};
    SPELL_TEXT_FIELDS.forEach(({ key, attr }) => {
      const el = document.querySelector(`[name="spell_${attr}_${i}"]`);
      spell[key] = el ? el.value || '' : '';
    });
    spells.push(spell);
    i++;
  }
  return spells;
};

// ── 蔵書のテキスト入力(ルールブックの書式) ──
// 例:
//   汎用                     ← 魔法名の1つ上の行は「取得」。それより前の行は読み飛ばす
//   退去｛デポーテーション｝  ← ルビは魔法名の2行目にする(「退去\nデポーテーション」)
//   タイプ：呪文
//   指定特技：《重力》        ← 《》は外す
//   目標：敵の立会人1人       ← 表の「対象」
//   コスト：力1
//   効果：                    ← 効果・呪句・概要は、次のラベルまでの行をまとめて読む
//   …
//   呪句：                    ← ルビ｛｝は外す
//   …
//   概要：                    ← 入れる欄が無いので読み飛ばす
//   …

/** ラベル → 蔵書の項目のキー(null は読み飛ばす項目) */
const SPELL_TEXT_LABELS = {
  '取得': 'get',
  'タイプ': 'type',
  '指定特技': 'skill',
  '目標': 'target',
  '対象': 'target',
  'コスト': 'cost',
  '参照p': 'ref',
  '効果': 'effect',
  '呪句': 'phrase',
  '概要': null,
};
/** 次のラベルまでの行をまとめて読む項目 */
const SPELL_TEXT_MULTILINE_LABELS = ['効果', '呪句', '概要'];
const SPELL_TEXT_LABEL_PATTERN = new RegExp(`^(${Object.keys(SPELL_TEXT_LABELS).join('|')})\\s*(?:[：:]|[\\s\\u3000]+|$)\\s*(.*)$`);
const SPELL_TYPES = ['召喚', '呪文', '装備'];
const SPELL_RUBY_PATTERN = /[｛{][^｝}]*[｝}]/g;

/** 魔法名の行を表の形にする(末尾のルビ「退去｛デポーテーション｝」は2行目へ) */
const parseSpellNameLine = (line = '') => {
  const match = line.trim().match(/^([^｛{]+)[｛{]([^｝}]+)[｝}]$/);
  return match ? `${match[1].trim()}\n${match[2].trim()}` : line.trim();
};

/** 表の魔法名をテキストの1行に戻す(2行目以降はルビとして｛｝で囲む) */
const serializeSpellName = (name = '') => {
  const [base = '', ...rest] = String(name).replace(/\r\n/g, '\n').split('\n').map(s => s.trim());
  const ruby = rest.join('');
  return ruby ? `${base}｛${ruby}｝` : base;
};

/** 表の魔法名の1行目(CCFOLIAなど、1行で出す場所で使う) */
const spellFirstLine = (name = '') => String(name).split(/\r?\n/)[0].trim();

const normalizeSpellType = (value = '') => {
  const trimmed = String(value).trim();
  const base = trimmed.replace(/魔法$/, '');
  return SPELL_TYPES.includes(base) ? base : trimmed;
};

/** ルールブックの書式のテキスト1件を、蔵書の1行分のデータにする */
const parseSpellBlock = (block = '') => {
  const spell = { name: '', type: '', skill: '', target: '', cost: '', effect: '', phrase: '', ref: '', get: '' };
  const lines = String(block).replace(/\r\n/g, '\n').split('\n').map(line => line.trim());
  const firstLabelIndex = lines.findIndex(line => SPELL_TEXT_LABEL_PATTERN.test(line));
  const headLines = (firstLabelIndex < 0 ? lines : lines.slice(0, firstLabelIndex)).filter(Boolean);
  if (headLines.length) spell.name = parseSpellNameLine(headLines[headLines.length - 1]);
  if (headLines.length > 1) spell.get = headLines[headLines.length - 2];
  if (firstLabelIndex < 0) return spell;

  const multiline = { effect: [], phrase: [] };
  let currentLabel = null;
  lines.slice(firstLabelIndex).forEach(line => {
    const match = line.match(SPELL_TEXT_LABEL_PATTERN);
    if (match) {
      const [, label, value] = match;
      currentLabel = label;
      const key = SPELL_TEXT_LABELS[label];
      if (!key) return;
      if (multiline[key]) { if (value) multiline[key].push(value); }
      else spell[key] = value.trim();
      return;
    }
    if (SPELL_TEXT_MULTILINE_LABELS.includes(currentLabel)) {
      const key = SPELL_TEXT_LABELS[currentLabel];
      if (key) multiline[key].push(line);
      return;
    }
    // ラベルの無い行は効果とみなす
    multiline.effect.push(line);
  });

  spell.type = normalizeSpellType(spell.type);
  spell.skill = spell.skill.replace(/[《》]/g, '').trim();
  spell.effect = multiline.effect.join('\n').trim();
  // 呪句は1行の入力欄なので、折り返しの改行はつなげる
  spell.phrase = multiline.phrase.join('').replace(SPELL_RUBY_PATTERN, '').trim();
  return spell;
};

/** 蔵書の1行分のデータを、ルールブックの書式のテキストにする(参照pは本に無いので、コストの後に足す) */
const serializeSpellBlock = (spell = {}) => [
  // 取得は魔法名の1つ上の行。魔法名が無いときは、魔法名と読まれないようにラベルを付ける
  ...(spell.get ? [spell.name ? spell.get : `取得：${spell.get}`] : []),
  serializeSpellName(spell.name || ''),
  `タイプ：${spell.type || ''}`,
  `指定特技：${spell.skill || ''}`,
  `目標：${spell.target || ''}`,
  `コスト：${spell.cost || ''}`,
  `参照p：${spell.ref || ''}`,
  '効果：',
  ...(spell.effect ? [String(spell.effect).replace(/\r\n/g, '\n').trimEnd()] : []),
  '呪句：',
  ...(spell.phrase ? [spell.phrase] : []),
].join('\n');

/** テキスト入力の蔵書データを収集(空の行は除く) */
const collectSpellsFromText = () => Array.from(document.querySelectorAll('#spell_text_list .spell-text-block'))
  .map(textarea => parseSpellBlock(textarea.value || ''))
  .filter(row => !isEmptySpellRow(row));

/** 蔵書データを収集(今の入力方式に合わせる) */
const collectSpells = () => (spellInputMode === 'text' ? collectSpellsFromText() : collectSpellsFromGrid());

/** 関係データを収集 */
const collectRelations = () => {
  const relations = [];
  let j = 1;
  while (document.querySelector(`[name="relation_anchor_${j}"]`)) {
    relations.push({
      check: document.getElementById(`relation_check_${j}`) ? document.getElementById(`relation_check_${j}`).checked : false,
      anchor: document.querySelector(`[name="relation_anchor_${j}"]`).value || '',
      fate: document.querySelector(`[name="relation_fate_${j}"]`).value || '',
      attr: document.querySelector(`[name="relation_attr_${j}"]`).value || '',
      setting: document.querySelector(`[name="relation_setting_${j}"]`).value || '',
    });
    j++;
  }
  return relations;
};

/** 義務データを収集 */
const collectDuties = () => {
  const duties = [];
  let k = 1;
  while (document.querySelector(`[name="duty_anchor_${k}"]`)) {
    duties.push({
      anchor: document.querySelector(`[name="duty_anchor_${k}"]`).value || '',
      content: document.querySelector(`[name="duty_content_${k}"]`).value || '',
    });
    k++;
  }
  return duties;
};

/** 蔵書の空行判定(魔法名・指定特技・対象・コスト・効果・呪句・参照p・取得が全て空なら空行とみなす) */
const isEmptySpellRow = (row = {}) => !row.name && !row.skill && !row.target && !row.cost && !row.effect && !row.phrase && !row.ref && !row.get;

/** 関係の空行判定 */
const isEmptyRelationRow = (row = {}) => !row.anchor && !row.fate && !row.attr && !row.setting;

/** 義務の空行判定 */
const isEmptyDutyRow = (row = {}) => !row.anchor && !row.content;

/** 行の上下移動ボタン(関係・義務) */
const moveButtonsHTML = (n) => `
      <div class="spell-move-cell relation-move-cell">
        <div class="spell-move-btns">
          <button type="button" class="btn-move btn-move-up" data-move-row="${n}" title="上へ移動">▲</button>
          <button type="button" class="btn-move btn-move-down" data-move-row="${n}" title="下へ移動">▼</button>
        </div>
      </div>`;

/** 1行の欄に入れるため、改行を取り除く */
const oneLine = (text = '') => String(text).replace(/\r?\n/g, '');

/** 関係欄のまとめの行数(関係がこれより多ければ、その分増やす) */
const RELATION_SUMMARY_MIN_ROWS = 10;

// ==========================================
// DOMContentLoaded — すべての初期化を集約
// ==========================================
document.addEventListener('DOMContentLoaded', () => {

  // ──────────────────────────────
  // 1. 蔵書（魔法）セクション
  // ──────────────────────────────
  const spellList = document.getElementById('spell_list');
  const addSpellBtn = document.getElementById('add_spell_btn');
  const removeSpellBtn = document.getElementById('remove_spell_btn');
  let spellCount = 0;
  const SPELL_HEADER_COUNT = 9;
  const SPELL_ROW_SIZE = 2;

  const bindSpellTextarea = (textarea) => {
    if (textarea.dataset.resizeBound) return;
    textarea.dataset.resizeBound = 'true';

    textarea.addEventListener('input', () => resizeTextareaRow(spellList, '.spell-textarea', textarea.dataset.row));
    resizeTextareaRow(spellList, '.spell-textarea', textarea.dataset.row);
  };

  /** 魔法行を上下に入れ替える */
  const swapSpellRows = (rowA, rowB) => {
    if (rowA < 1 || rowB < 1 || rowA > spellCount || rowB > spellCount || rowA === rowB) return;

    SPELL_TEXT_FIELDS.forEach(({ attr }) => {
      const elA = document.querySelector(`[name="spell_${attr}_${rowA}"]`);
      const elB = document.querySelector(`[name="spell_${attr}_${rowB}"]`);
      if (elA && elB) {
        const tmp = elA.value;
        elA.value = elB.value;
        elB.value = tmp;
      }
    });

    [rowA, rowB].forEach(r => resizeTextareaRow(spellList, '.spell-textarea', String(r)));
  };

  const addSpellRow = () => {
    spellCount++;
    const n = spellCount;
    const rowHTML = `
      <div class="spell-row" data-row="${n}">
        <div class="spell-name-cell">
          <textarea name="spell_name_${n}" class="spell-textarea" rows="1" data-row="${n}"></textarea>
        </div>
        <select name="spell_type_${n}">
          <option value="召喚">召喚</option>
          <option value="呪文">呪文</option>
          <option value="装備">装備</option>
        </select>
        <textarea name="spell_skill_${n}" class="spell-textarea" rows="1" data-row="${n}"></textarea>
        <textarea name="spell_target_${n}" class="spell-textarea" rows="1" data-row="${n}"></textarea>
        <textarea name="spell_cost_${n}" class="spell-textarea" rows="1" data-row="${n}"></textarea>
        <textarea name="spell_effect_${n}" class="spell-textarea" rows="1" data-row="${n}"></textarea>
        <input type="text" name="spell_reference_p_${n}" />
        <input type="text" name="spell_get_${n}" title="取得(汎用・書警・禁書など)" aria-label="取得" />
        <div class="spell-move-cell">
          <div class="spell-move-btns">
            <button type="button" class="btn-move btn-move-up" data-spell-row="${n}" title="上へ移動">▲</button>
            <button type="button" class="btn-move btn-move-down" data-spell-row="${n}" title="下へ移動">▼</button>
          </div>
        </div>
      </div>
      <div class="spell-phrase-block" data-row="${n}">
        <div class="spell-phrase-table">
          <div class="spell-phrase-label">呪句</div>
          <input type="text" name="spell_phrase_${n}" class="spell-phrase-input" data-row="${n}" placeholder="呪句を入力" />
        </div>
      </div>`;
    spellList.insertAdjacentHTML('beforeend', rowHTML);
    spellList.querySelectorAll(`.spell-textarea[data-row="${n}"]`).forEach(bindSpellTextarea);
  };

  const removeSpellRow = () => {
    if (!spellList || spellList.children.length <= SPELL_HEADER_COUNT || spellCount === 0) return;
    for (let i = 0; i < SPELL_ROW_SIZE; i++) {
      if (spellList.lastElementChild) spellList.removeChild(spellList.lastElementChild);
    }
    spellCount = Math.max(0, spellCount - 1);
  };

  if (spellList) {
    spellList.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-move');
      if (!btn) return;
      const row = parseInt(btn.dataset.spellRow, 10);
      if (btn.classList.contains('btn-move-up')) {
        swapSpellRows(row, row - 1);
      } else if (btn.classList.contains('btn-move-down')) {
        swapSpellRows(row, row + 1);
      }
    });
  }

  const setDefaultSpellPreset = () => {
    const setVal = (sel, val) => {
      const el = spellList.querySelector(sel);
      if (el) { el.value = val; el.dispatchEvent(new Event('input')); }
    };
    setVal('textarea[name="spell_name_1"]', '緊急召喚');
    setVal('select[name="spell_type_1"]', '召喚');
    setVal('textarea[name="spell_skill_1"]', '可変');
    setVal('textarea[name="spell_cost_1"]', 'なし');
    setVal('textarea[name="spell_effect_1"]',
      '１Ｄ６を振って分野をランダムに決め、その後２Ｄ６を振ってランダムに特技一つを選ぶ。それが指定特技になる。その特技の判定に成功すると、その特技に対応した精霊一体を召喚できる'
    );
    resizeTextareaRow(spellList, '.spell-textarea', '1');
  };

  /** 表の i 行目に1件分のデータを入れる(applyLoadedData とテキスト入力からの切り替えで共有) */
  const fillSpellRow = (i, spell = {}) => {
    SPELL_TEXT_FIELDS.forEach(({ key, attr }) => {
      const el = document.querySelector(`[name="spell_${attr}_${i}"]`);
      if (!el) return;
      if (key === 'type') el.value = spell.type || '召喚';
      else if (key === 'phrase') el.value = typeof spell.phrase === 'string' ? spell.phrase : '';
      else el.value = spell[key] || '';
    });
    document.querySelector(`[name="spell_effect_${i}"]`).dispatchEvent(new Event('input'));
    document.querySelector(`[name="spell_phrase_${i}"]`).dispatchEvent(new Event('input'));
  };

  if (spellList) {
    addSpellRow();
    addSpellRow();
    setDefaultSpellPreset();
  }

  // ── 蔵書のテキスト入力(表との切り替え) ──
  const spellSection = document.getElementById('spell_section');
  const spellTextWrap = document.getElementById('spell_text_wrap');
  const spellTextList = document.getElementById('spell_text_list');
  const spellModeToggleBtn = document.getElementById('spell_mode_toggle_btn');

  const bindSpellTextBlock = (textarea) => {
    if (textarea.dataset.resizeBound) return;
    textarea.dataset.resizeBound = 'true';
    textarea.addEventListener('input', () => resizeTextareaRow(spellTextList, '.spell-text-block', textarea.dataset.row));
    resizeTextareaRow(spellTextList, '.spell-text-block', textarea.dataset.row);
  };

  const countSpellTextRows = () => (spellTextList ? spellTextList.querySelectorAll('.spell-text-row').length : 0);

  const addSpellTextRow = (spell = null) => {
    if (!spellTextList) return;
    const n = countSpellTextRows() + 1;
    const rowHTML = `
      <div class="spell-text-row">
        <div class="spell-text-row-head">魔法 ${n}</div>
        <textarea name="spell_text_${n}" class="spell-text-block" rows="12" data-row="${n}" placeholder="${n}件目の魔法を入力"></textarea>
      </div>`;
    spellTextList.insertAdjacentHTML('beforeend', rowHTML);
    const textarea = spellTextList.querySelector(`textarea[name="spell_text_${n}"]`);
    if (!textarea) return;
    textarea.value = spell && !isEmptySpellRow(spell) ? serializeSpellBlock(spell) : '';
    bindSpellTextBlock(textarea);
  };

  const removeSpellTextRow = () => {
    if (!spellTextList) return;
    const rows = spellTextList.querySelectorAll('.spell-text-row');
    if (rows.length <= 1) return;
    rows[rows.length - 1].remove();
  };

  const clearSpellTextRows = () => {
    if (spellTextList) spellTextList.innerHTML = '';
  };

  const syncSpellTextFromGrid = () => {
    clearSpellTextRows();
    const spells = collectSpellsFromGrid().filter(row => !isEmptySpellRow(row));
    (spells.length ? spells : [null]).forEach(addSpellTextRow);
  };

  const syncSpellGridFromText = () => {
    const spells = collectSpellsFromText();
    while (document.querySelectorAll('.spell-textarea[name^="spell_name_"]').length > 0) removeSpellRow();
    (spells.length ? spells : [{}]).forEach((spell, idx) => {
      addSpellRow();
      fillSpellRow(idx + 1, spell);
    });
  };

  const updateSpellModeUI = () => {
    if (!spellSection) return;
    const isText = spellInputMode === 'text';
    spellSection.classList.toggle('spell-mode-text', isText);
    spellSection.classList.toggle('spell-mode-grid', !isText);
    if (spellTextWrap) spellTextWrap.setAttribute('aria-hidden', String(!isText));
    if (spellList) spellList.setAttribute('aria-hidden', String(isText));
  };

  const setSpellMode = (mode) => {
    if (mode === spellInputMode) return;
    if (mode === 'text') syncSpellTextFromGrid();
    else syncSpellGridFromText();
    spellInputMode = mode;
    updateSpellModeUI();
    // 表示されてから高さを合わせ直す(非表示の間は高さを計算できないため)
    const container = mode === 'text' ? spellTextList : spellList;
    if (container) container.querySelectorAll('textarea[data-row]').forEach(ta => ta.dispatchEvent(new Event('input')));
  };

  if (addSpellBtn) addSpellBtn.addEventListener('click', () => {
    if (spellInputMode === 'text') addSpellTextRow();
    else addSpellRow();
  });
  if (removeSpellBtn) removeSpellBtn.addEventListener('click', () => {
    if (spellInputMode === 'text') removeSpellTextRow();
    else removeSpellRow();
  });
  if (spellModeToggleBtn) spellModeToggleBtn.addEventListener('click', () => setSpellMode(spellInputMode === 'grid' ? 'text' : 'grid'));
  updateSpellModeUI();

  // ──────────────────────────────
  // 3. 領域 → ギャップ連動(表は左右でつながるので、闇の右のギャップは星の左の gap0)
  // ──────────────────────────────
  const areaSelect = document.getElementById('area');
  const gaps = [0, 1, 2, 3, 4, 5].map(n => document.getElementById(`gap${n}`));
  const AREA_GAP_MAP = { '星': [0, 1], '獣': [1, 2], '力': [2, 3], '歌': [3, 4], '夢': [4, 5], '闇': [5, 0] };

  if (areaSelect) {
    areaSelect.addEventListener('change', (e) => {
      gaps.forEach(g => { if (g) g.checked = false; });
      (AREA_GAP_MAP[e.target.value] || []).forEach(i => { if (gaps[i]) gaps[i].checked = true; });
    });
  }

  // ──────────────────────────────
  // 4. 関係セクション
  // ──────────────────────────────
  const relationList = document.getElementById('relation_list');
  const addRelationBtn = document.getElementById('add_relation_btn');
  const removeRelationBtn = document.getElementById('remove_relation_btn');
  let relationCount = 0;
  const RELATION_HEADER_COUNT = 6;
  const RELATION_ROW_SIZE = 6;

  const bindRowTextarea = (list, textarea) => {
    textarea.addEventListener('input', () => resizeTextareaRow(list, '.relation-textarea', textarea.dataset.row));
    resizeTextareaRow(list, '.relation-textarea', textarea.dataset.row);
  };

  /** ▲▼ で、prefix_項目_行番号 の値(と、あればチェック)を隣の行と入れ替える */
  const bindRowMove = (list, prefix, fields, count, checkPrefix) => {
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-move');
      if (!btn) return;
      const row = parseInt(btn.dataset.moveRow, 10);
      const other = btn.classList.contains('btn-move-up') ? row - 1 : row + 1;
      if (other < 1 || other > count()) return;
      fields.forEach(field => {
        const a = list.querySelector(`[name="${prefix}_${field}_${row}"]`);
        const b = list.querySelector(`[name="${prefix}_${field}_${other}"]`);
        [a.value, b.value] = [b.value, a.value];
      });
      if (checkPrefix) {
        const a = document.getElementById(`${checkPrefix}_${row}`);
        const b = document.getElementById(`${checkPrefix}_${other}`);
        [a.checked, b.checked] = [b.checked, a.checked];
      }
      [row, other].forEach(r => resizeTextareaRow(list, '.relation-textarea', String(r)));
    });
  };

  const addRelationRow = () => {
    relationCount++;
    const n = relationCount;
    relationList.insertAdjacentHTML('beforeend', `
      <div class="relation-checkbox-cell">
        <div class="box-container">
          <input type="checkbox" id="relation_check_${n}" class="box-check" />
          <label for="relation_check_${n}" class="box-label"></label>
        </div>
      </div>
      <textarea name="relation_anchor_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="relation_fate_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="relation_attr_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="relation_setting_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>${moveButtonsHTML(n)}`);
    relationList.querySelectorAll(`.relation-textarea[data-row="${n}"]`).forEach(ta => bindRowTextarea(relationList, ta));
  };

  const removeRelationRow = () => {
    if (!relationList || relationList.children.length <= RELATION_HEADER_COUNT || relationCount === 0) return;
    for (let i = 0; i < RELATION_ROW_SIZE; i++) {
      if (relationList.lastElementChild) relationList.removeChild(relationList.lastElementChild);
    }
    relationCount = Math.max(0, relationCount - 1);
  };

  if (relationList) {
    addRelationRow();
    bindRowMove(relationList, 'relation', ['anchor', 'fate', 'attr', 'setting'], () => relationCount, 'relation_check');
  }
  if (addRelationBtn) addRelationBtn.addEventListener('click', addRelationRow);
  if (removeRelationBtn) removeRelationBtn.addEventListener('click', removeRelationRow);

  // ── 義務 ──
  const dutyList = document.getElementById('duty_list');
  let dutyCount = 0;
  const DUTY_ROW_SIZE = 3;

  const addDutyRow = () => {
    dutyCount++;
    const n = dutyCount;
    dutyList.insertAdjacentHTML('beforeend', `
      <textarea name="duty_anchor_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>
      <textarea name="duty_content_${n}" class="relation-textarea" rows="1" data-row="${n}"></textarea>${moveButtonsHTML(n)}`);
    dutyList.querySelectorAll(`.relation-textarea[data-row="${n}"]`).forEach(ta => bindRowTextarea(dutyList, ta));
  };

  const removeDutyRow = () => {
    if (dutyCount === 0) return;
    for (let i = 0; i < DUTY_ROW_SIZE; i++) dutyList.removeChild(dutyList.lastElementChild);
    dutyCount--;
  };

  const clearDutyRows = () => { while (dutyCount > 0) removeDutyRow(); };

  addDutyRow();
  bindRowMove(dutyList, 'duty', ['anchor', 'content'], () => dutyCount);
  document.getElementById('add_duty_btn').addEventListener('click', addDutyRow);
  document.getElementById('remove_duty_btn').addEventListener('click', removeDutyRow);

  // ──────────────────────────────
  // 5. 保存データの組み立てと反映(JSONファイル・サーバーへの保存・共有リンクは sheet-common.js)
  // ──────────────────────────────
  /** 現在の入力内容からセーブデータ(JSON化可能なオブジェクト)を構築 */
  const buildSaveData = () => {
    const data = { inputs: {}, checkboxes: {}, spells: [], relations: [], duties: [], image: savedImageBase64 };

    document.querySelectorAll('input[type="text"], input[type="number"], select, textarea').forEach(el => {
      // 一覧パネル(ログイン・検索)の入力と、タグの入力欄(タグは tags に入れる)は保存しない
      if (el.closest('#history_panel') || el.id === 'tag_input') return;
      if (!el.name) return;
      if (/^(spell_|relation_|duty_)/.test(el.name)) return;
      data.inputs[el.id || el.name] = el.value;
    });
    data.tags = [...characterTags];
    document.querySelectorAll('input[type="checkbox"]').forEach(el => {
      if (el.closest('#history_panel')) return;
      if (el.id.startsWith('relation_check_')) return;
      data.checkboxes[el.id] = el.checked;
    });
    data.spells = collectSpells().filter(row => !isEmptySpellRow(row));
    data.relations = collectRelations().filter(row => !isEmptyRelationRow(row));
    data.duties = collectDuties().filter(row => !isEmptyDutyRow(row));
    return data;
  };

  /** フォームの入力欄・チェック状態・画像を初期状態にクリアする(applyLoadedData/resetCharacterFormで共有) */
  const clearCharacterForm = () => {
    document.querySelectorAll('input[type="text"], input[type="number"], select, textarea').forEach(el => {
      if (el.closest('#history_panel')) return;
      if (/^(spell_|relation_|duty_)/.test(el.name || '')) return;
      if (el.tagName === 'SELECT') el.selectedIndex = 0;
      else el.value = '';
    });
    document.querySelectorAll('.skill-check').forEach(cb => { cb.checked = false; });
    document.querySelectorAll('.gap-check, .kizu-check').forEach(cb => { cb.checked = false; });
    clearCharacterImage();
    characterTags = [];
    renderTagChips();
  };

  /** セーブデータ(JSON)を現在のフォームへ反映(前のキャラの残留を防ぐため、まず全体をクリアしてから適用) */
  const applyLoadedData = (data) => {
    clearCharacterForm();

    // 領域を変えたら、特技の表の表示(領域の列)も合わせる
    applyInputsAndCheckboxes(data, (key, el) => { if (key === 'area') el.dispatchEvent(new Event('change')); });
    // 経歴と機関が1つの欄だった頃のデータは、最初の「/」「／」で分ける
    if (data.inputs && data.inputs.org === undefined) {
      const match = /^([^\/／]*)[\/／](.*)$/.exec(data.inputs.history || '');
      if (match) {
        document.getElementById('history').value = match[1].trim();
        document.getElementById('org').value = match[2].trim();
      }
    }
    characterTags = normalizeTags(data.tags);
    renderTagChips();

    // 蔵書はテキスト入力中でも表に入れ、テキスト入力の欄は表から作り直す
    while (document.querySelectorAll('.spell-textarea[name^="spell_name_"]').length > 0) removeSpellRow();
    if (data.spells) {
      data.spells.filter(row => !isEmptySpellRow(row)).forEach((spell, idx) => {
        addSpellRow();
        fillSpellRow(idx + 1, spell);
      });
    }
    if (spellInputMode === 'text') syncSpellTextFromGrid();

    while (document.querySelectorAll('.relation-textarea[name^="relation_anchor_"]').length > 0) removeRelationRow();
    if (data.relations) {
      data.relations.filter(row => !isEmptyRelationRow(row)).forEach((rel, idx) => {
        addRelationRow();
        const j = idx + 1;
        document.querySelector(`[name="relation_anchor_${j}"]`).value = rel.anchor || '';
        document.querySelector(`[name="relation_fate_${j}"]`).value = rel.fate || '';
        document.querySelector(`[name="relation_attr_${j}"]`).value = rel.attr || '';
        document.querySelector(`[name="relation_setting_${j}"]`).value = rel.setting || '';
        if (document.getElementById(`relation_check_${j}`)) document.getElementById(`relation_check_${j}`).checked = rel.check || false;
        document.querySelector(`[name="relation_anchor_${j}"]`).dispatchEvent(new Event('input'));
      });
    }

    clearDutyRows();
    (data.duties || []).filter(row => !isEmptyDutyRow(row)).forEach((duty, idx) => {
      addDutyRow();
      const k = idx + 1;
      document.querySelector(`[name="duty_anchor_${k}"]`).value = duty.anchor || '';
      document.querySelector(`[name="duty_content_${k}"]`).value = duty.content || '';
      document.querySelector(`[name="duty_anchor_${k}"]`).dispatchEvent(new Event('input'));
    });
    // 義務が無いデータでも、入力できる行を1つ出す
    if (dutyCount === 0) addDutyRow();

    if (data.image) showLoadedImage(data.image);
    syncTabTitle();
  };

  // ──────────────────────────────
  // 6. 共有用の圧縮データ形式(マギロギ用: 蔵書・関係。奥義/忍法は無し)
  // ──────────────────────────────
  const INPUT_KEY_MAP = {
    name: 'n', m_name: 'mn', gender: 'gd', age: 'a', points: 'pt',
    tier_number: 'tn', tier_name: 'tm', area: 'ar', attack: 'atk', defense: 'df',
    kongen: 'kg', history: 'hs', belief: 'bl', face: 'fc',
    setting: 'st', org: 'og', points_used: 'ptu', maka_gain: 'mg', maka_used: 'mu',
    true_name: 'trn', true_effect: 'tre', true_description: 'trd', soul_skill: 'ss',
  };
  const INPUT_KEY_MAP_REV = Object.fromEntries(Object.entries(INPUT_KEY_MAP).map(([k, v]) => [v, k]));

  /** 蔵書行を短縮配列に変換([名前,タイプ,指定特技,対象,コスト,効果,参照p,(旧チャージ機能の名残・位置互換のため空文字列),呪句,取得]) */
  const spellsToArrays = (spells) => spells.map(sp => trimTrailingEmpty([
    sp.name || '', sp.type || '', sp.skill || '', sp.target || '', sp.cost || '', sp.effect || '', sp.ref || '',
    '',
    typeof sp.phrase === 'string' ? sp.phrase : '',
    sp.get || '',
  ]));
  const arraysToSpells = (arrs) => arrs.map(arr => ({
    name: arr[0] || '', type: arr[1] || '召喚', skill: arr[2] || '', target: arr[3] || '', cost: arr[4] || '',
    effect: arr[5] || '', ref: arr[6] || '',
    phrase: typeof arr[8] === 'string' ? arr[8] : '',
    get: arr[9] || '',
  }));

  /** 関係行を短縮配列に変換([アンカー名,運命,属性,設定,チェック(1/'')]) */
  const relationsToArrays = (relations) => relations.map(r => trimTrailingEmpty([
    r.anchor || '', r.fate || '', r.attr || '', r.setting || '', r.check ? '1' : '',
  ]));
  const arraysToRelations = (arrs) => arrs.map(arr => ({
    anchor: arr[0] || '', fate: arr[1] || '', attr: arr[2] || '', setting: arr[3] || '', check: arr[4] === '1',
  }));

  /** 義務行を短縮配列に変換([アンカー名,内容]) */
  const dutiesToArrays = (duties) => duties.map(d => trimTrailingEmpty([d.anchor || '', d.content || '']));
  const arraysToDuties = (arrs) => arrs.map(arr => ({ anchor: arr[0] || '', content: arr[1] || '' }));

  /** 共有用にキー名を持たない最小構造へ変換 */
  const compactifyForShare = (data) => {
    const compact = compactInputsAndChecks(data, INPUT_KEY_MAP);
    if (data.spells && data.spells.length) compact.sp = spellsToArrays(data.spells);
    if (data.relations && data.relations.length) compact.rl = relationsToArrays(data.relations);
    if (data.duties && data.duties.length) compact.dt = dutiesToArrays(data.duties);
    if (data.tags && data.tags.length) compact.tg = data.tags;
    return compact;
  };

  /** compactifyForShareの逆変換(applyLoadedDataが読める形へ復元) */
  const expandFromShare = (compact = {}) => {
    const data = { ...expandInputsAndChecks(compact, INPUT_KEY_MAP_REV), spells: [], relations: [], duties: [] };
    if (compact.sp) data.spells = arraysToSpells(compact.sp);
    if (compact.rl) data.relations = arraysToRelations(compact.rl);
    if (compact.dt) data.duties = arraysToDuties(compact.dt);
    if (Array.isArray(compact.tg)) data.tags = compact.tg;
    return data;
  };

  /** キャラクターシートを新規作成用に初期状態へリセットする */
  const resetCharacterForm = () => {
    clearCharacterForm();
    if (imageInput) imageInput.value = '';

    while (document.querySelectorAll('.spell-textarea[name^="spell_name_"]').length > 0) removeSpellRow();
    addSpellRow();
    addSpellRow();
    setDefaultSpellPreset();
    clearSpellTextRows();
    spellInputMode = 'grid';
    updateSpellModeUI();
    // テキスト入力中に作った表の行は高さを計算できていないので、表示してから合わせ直す
    spellList.querySelectorAll('textarea[data-row]').forEach(ta => ta.dispatchEvent(new Event('input')));

    while (document.querySelectorAll('.relation-textarea[name^="relation_anchor_"]').length > 0) removeRelationRow();
    addRelationRow();
    clearDutyRows();
    addDutyRow();

    currentCharacterId = null;
    history.replaceState(null, '', window.location.pathname + window.location.search);
    syncTabTitle();
  };

  // 共通の処理(キャラ一覧・保存・共有リンク)に、マギロギの保存データの扱いを登録し、共有リンクなら読み込む
  initSheetCommon({
    buildSaveData,
    applyLoadedData,
    compactifyForShare,
    expandFromShare,
    resetCharacterForm,
    jsonFileLabel: 'マギロギCS',
  });

  // ──────────────────────────────
  // 8. チャットパレット・ココフォリア用コピー
  // ──────────────────────────────

  /** チャットパレット形式のコマンド文字列を組み立てる(CCFOLIA形式出力とチャパレ形式出力で共通) */
  const buildChatPaletteCommands = (spells = collectSpells()) => {
    let commands = 'ーーー特技ーーー\n';
    getCheckedSkillsByColumn().forEach(cb => { commands += `2d6>=5 《${cb.value}》\n`; });
    const soulSkill = getFirstValue(['soul_skill']);
    if (soulSkill !== '0') commands += `2d6>=6 《${soulSkill}》\n`;

    commands += '\nーーー魔法ーーー\n';
    spells.forEach(sp => {
      if (sp.name) {
        const effectOneLine = sp.effect.replace(/\r?\n/g, '');
        commands += `【${spellFirstLine(sp.name)}】(取得=${sp.get || ''}/種別=${sp.type}/特技=${sp.skill}/目標=${sp.target}/コスト=${sp.cost}/参照p=${sp.ref})効果：${effectOneLine}\n`;
      }
    });

    const trueName = getFirstValue(['true_name']);
    const trueEffect = getFirstValue(['true_effect']);
    commands += `\nーーー真の姿ーーー\n真の姿解放「${trueName === '0' ? '' : trueName}」【${trueEffect === '0' ? '' : trueEffect}】\n`;

    commands += `\nーーー呪句ーーー\n`;
    spells.forEach(sp => {
      if (sp.name && sp.phrase) {
        const phraseOneLine = sp.phrase.replace(/\r?\n/g, '');
        commands += `呪句【${spellFirstLine(sp.name)}】${phraseOneLine}\n`;
      }
    });

    commands += `\nーーー戦闘ーーー
s1d1　攻撃プロット（攻撃力={攻撃力}）
s{攻撃力}TZ6　攻撃ランダムプロット（攻撃力={攻撃力}）
s1d1　防御プロット（防御力={防御力}）
s{防御力}TZ6　防御ランダムプロット（防御力={防御力}）\n\n`;

      commands += `ーーー表ーーー
BGT　経歴表
DAT　初期アンカー表
FAT　運命属性表
WIT　願い表
PT　プライズ表
TPT　時の流れ表
TPTB　大判時の流れ表
AT　事件表
FT　ファンブル表
WT　変調表
FCT　運命変転表
TCT　典型的災厄表
PCT　物理的災厄表
MCT　精神的災厄表
ICT　狂気的災厄表
SCT　社会的災厄表
XCT　超常的災厄表
WCT　不思議系災厄表
CCT　コミカル系災厄表
MGCT　魔法使いの災厄表
ST　シーン表
STB　大判シーン表
XEST　極限環境表
IWST　内面世界表
MCST　魔法都市表
WDST　死後世界表
LWST　迷宮世界表
MBST　魔法書架表
MAST　魔法学院表
TCST　クレドの塔表
PWST　平行世界表
PAST　終末世界表
GBST　異世界酒場表
SLST　ほしかげ表
OLST　旧図書館表
WLAT　世界法則追加表
WMT　さまよう怪物表
RCT　ランダム分野表
RTT　ランダム特技表
RTS　星分野ランダム特技表
RTB　獣分野ランダム特技表
RTF　力分野ランダム特技表
RTP　歌分野ランダム特技表
RTD　夢分野ランダム特技表
RTN　闇分野ランダム特技表
BST　ブランク秘密表
MIT　宿敵表
MOT　謀略表
MAT　因縁表
MUT　奇人表
MFT　力場表
MLT　同盟票
FFT　落花表
FLT　その後表`;

    return commands;
  };

  /** ココフォリアのキャラクターメモ */
  const buildCharacterMemo = () => {
    const v = (id) => getFieldValue(id);
    const skills = getCheckedSkillsByColumn().map(cb => cb.value).join('、');
    return [
      'PL：',
      `名前　：${v('name')}`,
      `魔法名：${v('m_name')}`,
      `表の顔：${v('face')}`,
      `性別：${v('gender')}　年齢：${v('age')}`,
      '',
      `第${v('tier_number')}階梯　${v('tier_name')}`,
      `${v('area')}の領域の魔法使い`,
      `攻：${v('attack')}　防：${v('defense')}　根：${v('kongen')}`,
      '',
      `経歴：${v('history')}　機関：${v('org')}`,
      `特技：${skills}`,
      `魂の特技：${v('soul_skill')}`,
      `真の姿　：${v('true_name')}【${v('true_effect')}】`,
    ].join('\n');
  };

  const copyNameBtn = document.getElementById('copy_name_btn');
  const nameInput = document.getElementById('name');

  if (copyNameBtn && nameInput) {
    copyNameBtn.addEventListener('click', () => {
      const nameValue = nameInput.value;
      if (!nameValue) { showToast('かりそめの名前が入力されていません。'); return; }

      const ccfoliaSpells = collectSpells();
      const commands = buildChatPaletteCommands(ccfoliaSpells);

      const attackVal = getFirstValue(['attack']);
      const defenseVal = getFirstValue(['defense']);
      const rootVal = getFirstValue(['kongen']);

      // 魔力・一時的魔力はセッション中に増減させる値なので、キャラシの内容によらず0で出す
      const statusArr = [
        { label: '魔力', value: 0, max: 0 },
        { label: '一時的魔力', value: 0, max: 0 }
      ];
      ccfoliaSpells.forEach(sp => {
        if (sp.name) statusArr.push({ label: `${spellFirstLine(sp.name)}:${sp.cost}`, value: 0, max: Number(rootVal) });
      });

      const paramsArr = [
        { label: '攻撃力', value: String(attackVal) },
        { label: '防御力', value: String(defenseVal) },
        { label: '根源力', value: String(rootVal) }
      ];

      const ccfoliaData = {
        kind: 'character',
        data: { name: nameValue, initiative: -1, memo: buildCharacterMemo(), commands, status: statusArr, params: paramsArr, externalUrl: copyShareLink() || '' }
      };

      navigator.clipboard.writeText(JSON.stringify(ccfoliaData))
        .then(() => showToast('ココフォリア用のキャラクターデータをクリップボードにコピーしました！\nそのままココフォリアの盤面で Ctrl+V（ペースト）してください。'))
        .catch(err => { console.error('コピーに失敗しました', err); showToast('コピーに失敗しました。'); });
    });
  }

  const copyChatPaletteBtn = document.getElementById('copy_chatpalette_btn');
  if (copyChatPaletteBtn) {
    copyChatPaletteBtn.addEventListener('click', () => {
      const commands = buildChatPaletteCommands();
      navigator.clipboard.writeText(commands)
        .then(() => showToast('チャットパレット形式のコマンドをクリップボードにコピーしました！'))
        .catch(err => { console.error('コピーに失敗しました', err); showToast('コピーに失敗しました。'); });
    });
  }

  /** text をコピーして、ボタンを一時的に ✔ にする */
  const copyWithFeedback = (button, text, message) => {
    navigator.clipboard.writeText(text)
      .then(() => {
        const orig = 'コピー';
        button.textContent = '✔';
        setTimeout(() => { button.textContent = orig; }, 1000);
        showToast(message);
      })
      .catch(err => { console.error('コピーに失敗しました', err); showToast('コピーに失敗しました。'); });
  };

  // 関係欄のまとめ(ココフォリアのスクリーンパネル用)。「設定」欄は入れない
  const copyRelationBtn = document.getElementById('copy_relation_btn');
  if (copyRelationBtn) {
    copyRelationBtn.addEventListener('click', () => {
      const relations = collectRelations();
      const lastUsed = relations.reduce((last, r, i) => (isEmptyRelationRow(r) ? last : i + 1), 0);
      const lines = [`関係欄　「${getFieldValue('m_name')}」${getFieldValue('name')}`];
      for (let i = 0; i < Math.max(RELATION_SUMMARY_MIN_ROWS, lastUsed); i++) {
        const r = relations[i] || {};
        const body = (r.anchor || r.fate || r.attr)
          ? `　${oneLine(r.anchor)}［${oneLine(r.fate)}］${oneLine(r.attr)}／` : '';
        lines.push(`${String(i + 1).padStart(2, '0')}${body}`);
      }
      copyWithFeedback(copyRelationBtn, lines.join('\n'), '関係欄のまとめをクリップボードにコピーしました！');
    });
  }

  // 真の姿を「名称【効果】\n説明」の形でコピー(空の部分は省く)
  const copyTrueFormBtn = document.getElementById('copy_true_form_btn');
  if (copyTrueFormBtn) {
    copyTrueFormBtn.addEventListener('click', () => {
      const val = (id) => (document.getElementById(id)?.value || '').trim();
      const name = val('true_name');
      const effect = val('true_effect');
      const description = val('true_description');
      const head = name + (effect ? `【${effect}】` : '');
      const text = [head, description].filter(Boolean).join('\n');
      if (!text) { showToast('真の姿が入力されていません。'); return; }
      copyWithFeedback(copyTrueFormBtn, text, '真の姿をクリップボードにコピーしました！');
    });
  }

  // ──────────────────────────────
  // 9. キャラシ画像の中身(生成とコピーは sheet-common.js の initSheetImageOutput)
  // ──────────────────────────────
  /** キャラシ画像の中身(部品は sheet-common.js の pv〜。中身の無い枠と行は出ない) */
  const buildPreviewHTML = () => {
    const v = (id) => getFieldValue(id);
    const tier = [v('tier_number') && `第${v('tier_number')}階梯`, v('tier_name')].filter(Boolean).join(' ');

    const spellRows = collectSpells().filter(sp => sp.name)
      .map(sp => [sp.name, sp.type, sp.skill, sp.target, sp.cost, sp.effect, sp.phrase || '□', sp.ref, sp.get]);
    const relationRows = collectRelations().filter(r => r.anchor)
      .map(r => [r.check ? '■' : '□', r.anchor, r.fate, r.attr, r.setting]);
    const dutyRows = collectDuties().filter(d => !isEmptyDutyRow(d))
      .map(d => [d.anchor, d.content]);

    return pvSheet('マギカロギア キャラクターシート', {
      left: [
        pvSection('基本情報', pvDefinitionList([
          ['かりそめの名前', v('name')],
          ['魔法名', v('m_name')],
          ['性別', v('gender')],
          ['年齢', v('age')],
          ['功績点(累計)', v('points')],
          ['功績点(消費)', v('points_used')],
          ['魔貨(累計)', v('maka_gain')],
          ['魔貨(消費)', v('maka_used')],
          ['階梯', tier],
          ['領域', v('area')],
          ['攻撃力', v('attack')],
          ['防御力', v('defense')],
          ['根源力', v('kongen')],
          ['経歴', v('history')],
          ['機関', v('org')],
          ['信条', v('belief')],
          ['表の顔', v('face')],
        ])),
      ],
      right: [
        pvSection('立ち絵', pvImage(currentPortraitSrc())),
        pvSection('設定', pvText(v('setting'))),
        pvSection('真の姿', pvDefinitionList([['名称', v('true_name')], ['効果', v('true_effect')]]) + pvText(v('true_description'))),
      ],
      sections: [
        pvSection('特技', pvSkillTable() + pvNote('魂の特技', v('soul_skill'))),
        pvSection('蔵書（修得魔法）', pvTable(['魔法名', 'タイプ', '指定特技', '対象', 'コスト', '効果', '呪句', '参照p', '取得'], spellRows, { effectColumns: [5] })),
        pvSection('関係', pvTable(['', 'アンカー名', '運命', '属性', '設定'], relationRows)),
        pvSection('義務', pvTable(['アンカー名', '内容'], dutyRows, { effectColumns: [1] })),
      ],
    });
  };

  initSheetImageOutput({ buildPreviewHTML, busyHTML: '⏳ 生成中...' });
}); // end DOMContentLoaded