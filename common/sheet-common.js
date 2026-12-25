// ==========================================
// シノビガミ・マギロギ キャラシ作成サイト - 共通スクリプト
// ==========================================
// 両キャラシで同じ処理のうち、土台になる部分(テーマ・PC表示の切り替え、トースト、タグ、行の増減、立ち絵、
// ログイン情報、保存・共有リンク・JSONファイル)。キャラ一覧のパネルは character-list.js、キャラシ画像は sheet-image.js。
// 各キャラシの index.html で、index.js より先に
//   <script src="../common/sheet-common.js" data-game="sinobigami" defer></script>
//   <script src="../common/character-list.js" defer></script>
//   <script src="../common/sheet-image.js" defer></script>
// の順に読み込む(data-game は sinobigami か magirogi)。3つは同じグローバルを共有する。
// ゲームごとの処理(保存データの組み立て・読み込み、新規作成のリセットなど)は、各 index.js が initSheetCommon で登録する。

/** このキャラシのゲーム(読み込んだ <script> の data-game) */
const CURRENT_GAME = document.currentScript.dataset.game;
const GAME_LABEL = { sinobigami: 'シノビガミ', magirogi: 'マギロギ' };

// ==========================================
// テーマ切り替え(ゲームごとに記憶する。シノビガミの選択は判定ツールとも共有)
// ==========================================
(() => {
  const THEMES = [
    { key: 'light', label: 'デフォルトテーマ' },
    { key: 'dark', label: 'ダークモード1' },
    { key: 'dark-muted', label: 'ダークモード2' },
    { key: 'dark-full', label: 'ダークモード3' },
  ];
  const STORAGE_KEY = `${CURRENT_GAME}_theme`;
  const btn = document.getElementById('theme_toggle_btn');
  if (!btn) return;

  const ICON_THEME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/></svg>';

  const applyTheme = (key) => {
    if (key === 'light') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', key);
    }
    const theme = THEMES.find(t => t.key === key) || THEMES[0];
    btn.innerHTML = `${ICON_THEME}${theme.label}`;
  };

  const saved = localStorage.getItem(STORAGE_KEY) || 'light';
  applyTheme(saved);

  btn.addEventListener('click', () => {
    const current = localStorage.getItem(STORAGE_KEY) || 'light';
    const idx = THEMES.findIndex(t => t.key === current);
    const next = THEMES[(idx + 1) % THEMES.length].key;
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  });
})();

// ==========================================
// PC表示モード切り替え(ゲームごとに記憶する)
// ==========================================
(() => {
  const LAYOUT_STORAGE_KEY = `${CURRENT_GAME}_layout`;
  const btn = document.getElementById('layout_toggle_btn');
  if (!btn) return;

  const ICON_LAYOUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/></svg>';

  const applyLayout = (mode) => {
    if (mode === 'pc') {
      document.documentElement.setAttribute('data-layout', 'pc');
      btn.innerHTML = `${ICON_LAYOUT}通常表示に戻す`;
    } else {
      document.documentElement.removeAttribute('data-layout');
      btn.innerHTML = `${ICON_LAYOUT}PC表示に切替`;
    }
  };

  const saved = localStorage.getItem(LAYOUT_STORAGE_KEY) || 'normal';
  applyLayout(saved);

  btn.addEventListener('click', () => {
    const current = localStorage.getItem(LAYOUT_STORAGE_KEY) || 'normal';
    const next = current === 'pc' ? 'normal' : 'pc';
    localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    applyLayout(next);
    // 列の幅が変わるので、忍法・蔵書などのテキストエリアの高さを新しい幅で計算し直す
    resyncAllTextareaHeights();
  });
})();

// ==========================================
// タブタイトルをキャラ名に同期
// ==========================================
const syncTabTitle = (() => {
  const DEFAULT_TITLE = document.title;
  return () => {
    const val = document.getElementById('name')?.value.trim();
    document.title = val || DEFAULT_TITLE;
  };
})();
document.getElementById('name')?.addEventListener('input', syncTabTitle);
syncTabTitle();

// --- 共通ヘルパー ---

/** 非ブロッキングのトースト通知を表示する */
const showToast = (message, duration = 2600) => {
  let container = document.getElementById('toast_container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast_container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('is-visible'));
  setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 400);
  }, duration);
};

/** ID または name で要素を探し、値を返す */
const getFieldValue = (key, fallback = '') => {
  const el = document.getElementById(key) || document.querySelector(`[name="${key}"]`);
  return el ? (el.value || fallback) : fallback;
};

/**
 * キャラのタグ(基本情報の「タグ」)。1〜20文字・完全一致の重複なし・5個まで(APIの一覧の要約も同じ上限)。
 * 保存データでは tags、短縮形では tg。共有リンクを開いた人にも見える。
 */
const MAX_TAGS = 5;
const MAX_TAG_LENGTH = 20;
let characterTags = [];

/** タグの配列を、前後の空白なし・1〜20文字・重複なし・5個までに整える */
const normalizeTags = (list) => {
  const tags = [];
  (Array.isArray(list) ? list : []).forEach(tag => {
    if (typeof tag !== 'string') return;
    const trimmed = tag.trim();
    const length = [...trimmed].length;
    if (length < 1 || length > MAX_TAG_LENGTH || tags.includes(trimmed) || tags.length >= MAX_TAGS) return;
    tags.push(trimmed);
  });
  return tags;
};

const renderTagChips = () => {
  const chips = document.getElementById('tag_chips');
  if (!chips) return;
  chips.innerHTML = characterTags.map((tag, i) =>
    `<span class="tag-chip">${escapeHTML(tag)}<button type="button" class="tag-chip-remove" data-tag-index="${i}" title="タグを外す" aria-label="タグを外す">×</button></span>`
  ).join('');
};

/** タグをまとめて入れ替える(読み込み・新規作成) */
const setCharacterTags = (tags) => {
  characterTags = normalizeTags(tags);
  renderTagChips();
};

/** タグを1つ足す。足せた(または空・付いていた)ら true、上限で足せなければ知らせて false */
const addTag = (text) => {
  const tag = String(text || '').trim();
  if (!tag || characterTags.includes(tag)) return true;
  if ([...tag].length > MAX_TAG_LENGTH) {
    showToast(`タグは${MAX_TAG_LENGTH}文字までです。`);
    return false;
  }
  if (characterTags.length >= MAX_TAGS) {
    showToast(`タグは${MAX_TAGS}個までです。`);
    return false;
  }
  characterTags = [...characterTags, tag];
  renderTagChips();
  return true;
};

/** タグごとの使っている数を、多い順(同じ数なら名前順)の [タグ, 数] の配列にする */
const tagUsage = (characters) => {
  const counts = new Map();
  characters.forEach(c => (Array.isArray(c.tags) ? c.tags : []).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
};

/**
 * タグの入力候補(自分のキャラで使っているタグ)。キャラの要約の一覧を返す関数は、ログインと一覧の処理の側で登録する
 * (tagSuggestionProvider。未ログインなら空)。
 */
let tagSuggestionProvider = null;
const refreshTagSuggestions = async () => {
  const datalist = document.getElementById('tag_suggestions');
  if (!datalist || !tagSuggestionProvider) return;
  const characters = await tagSuggestionProvider();
  datalist.innerHTML = tagUsage(characters)
    .filter(([tag]) => !characterTags.includes(tag))
    .map(([tag]) => `<option value="${escapeHTML(tag)}"></option>`)
    .join('');
};

const tagInput = document.getElementById('tag_input');
if (tagInput) {
  tagInput.addEventListener('keydown', (e) => {
    // 日本語入力の変換確定のEnterは無視する(keyCode 229 は変換中を示す古いブラウザ向け)
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (addTag(tagInput.value)) {
      tagInput.value = '';
      refreshTagSuggestions();
    }
  });
  tagInput.addEventListener('focus', refreshTagSuggestions);
  // 入力したまま離れたときも足す
  tagInput.addEventListener('change', () => {
    if (addTag(tagInput.value)) tagInput.value = '';
  });
}
document.getElementById('tag_chips')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.tag-chip-remove');
  if (!btn) return;
  characterTags = characterTags.filter((_, i) => i !== Number(btn.dataset.tagIndex));
  renderTagChips();
});

/** 習得済み特技のチェックボックスを、列が若い順(同じ列なら行が若い順)に並べて返す */
const getCheckedSkillsByColumn = () => {
  const pos = (cb) => {
    const m = /^skill_r(\d+)_c(\d+)$/.exec(cb.id);
    return m ? { r: Number(m[1]), c: Number(m[2]) } : { r: Infinity, c: Infinity };
  };
  return Array.from(document.querySelectorAll('.skill-check:checked')).sort((a, b) => {
    const pa = pos(a), pb = pos(b);
    return pa.c - pb.c || pa.r - pb.r;
  });
};

/** テキストエリア行の高さ同期 */
const resizeTextareaRow = (container, selector, rowId) => {
  const rowTextareas = container.querySelectorAll(`${selector}[data-row="${rowId}"]`);
  if (!rowTextareas.length) return;
  // PC表示モードでページ切り替え中など非表示（display:none）のときは scrollHeight が
  // 常に0になり、高さ0で固定されてしまうため、表示されるまで計算をスキップする
  if (container.offsetParent === null) return;
  rowTextareas.forEach(ta => { ta.style.height = 'auto'; });
  let maxHeight = 0;
  rowTextareas.forEach(ta => { maxHeight = Math.max(maxHeight, ta.scrollHeight); });
  rowTextareas.forEach(ta => { ta.style.height = `${maxHeight}px`; });
};

/** 指定コンテナ・セレクタに対する、行単位の自動リサイズを付ける関数を作る(二重に付けない) */
const bindAutoResize = (container, selector) => (textarea) => {
  if (textarea.dataset.resizeBound) return;
  textarea.dataset.resizeBound = 'true';
  textarea.addEventListener('input', () => resizeTextareaRow(container, selector, textarea.dataset.row));
  resizeTextareaRow(container, selector, textarea.dataset.row);
};

/**
 * root の中の、行の高さを自動で合わせるテキストエリア(data-row を持つもの)を、今の幅で計算し直す。
 * 高さはその時の幅に合わせた px で固定しているので、表示を切り替えたときや幅が変わったときに呼ぶ。
 * 泡立たない input イベントを送るので、各テキストエリアの高さ合わせだけが動く。
 */
const resyncTextareaHeights = (root) => {
  root?.querySelectorAll('textarea[data-row]').forEach(ta => ta.dispatchEvent(new Event('input')));
};
/** ページ全体を計算し直す(PC表示の切り替えやウィンドウの幅が変わったとき。呼ばないと余白が大きすぎたり下が見切れたりする) */
const resyncAllTextareaHeights = () => resyncTextareaHeights(document);
let textareaResyncTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(textareaResyncTimer);
  textareaResyncTimer = setTimeout(resyncAllTextareaHeights, 150);
});

/** HTML エスケープ(属性値の中でも使えるよう、引用符も置き換える) */
const escapeHTML = (str) => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Blob を、指定した名前のファイルとして保存させる */
const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

// ==========================================
// 行を増減できる欄(奥義・忍法・背景・関係・忍具・蔵書・義務)
// ==========================================
// 各行の欄の name は「接頭辞_項目_行番号」(行番号は1から)。

/**
 * list の末尾に、行を1つずつ足し引きする。行番号 n の行は rowHTML(n) の要素の並びで、見出しの要素には触らない。
 *   add(...args) … 行を足して行番号を返す。afterAdd(n, ...args) で値の設定や高さ合わせをする
 *   removeLast() / clear() … 末尾の行・すべての行を消す
 */
const createRowList = (list, rowHTML, afterAdd = () => {}) => {
  const rowSizes = []; // 行ごとの要素の数
  const rows = {
    get count() { return rowSizes.length; },
    add(...args) {
      if (!list) return 0;
      const before = list.children.length;
      const n = rowSizes.length + 1;
      list.insertAdjacentHTML('beforeend', rowHTML(n, ...args));
      rowSizes.push(list.children.length - before);
      afterAdd(n, ...args);
      return n;
    },
    removeLast() {
      for (let i = rowSizes.pop() || 0; i > 0; i--) list.lastElementChild.remove();
    },
    clear() {
      while (rowSizes.length) rows.removeLast();
    },
  };
  return rows;
};

/** name が一致する入力欄 */
const byName = (name) => document.querySelector(`[name="${name}"]`);

/** name が「prefix_行番号」の欄の値を読む */
const textField = (prefix) => (i) => byName(`${prefix}_${i}`)?.value || '';
/** ID が「prefix_行番号」のチェックを読む */
const checkboxField = (prefix) => (i) => !!document.getElementById(`${prefix}_${i}`)?.checked;

/** name が「prefix_1」「prefix_2」…の欄がある限り、fieldGetters({ キー: (行番号) => 値 })で行を集める */
const collectRows = (prefix, fieldGetters) => {
  const rows = [];
  for (let i = 1; byName(`${prefix}_${i}`); i++) {
    rows.push(Object.fromEntries(Object.entries(fieldGetters).map(([key, getter]) => [key, getter(i)])));
  }
  return rows;
};

/** 指定した項目がすべて空の行を「空行」とみなす判定を作る */
const makeEmptyRowChecker = (fields) => (row = {}) => fields.every(field => !row[field]);

/** 2つの行の欄の値を入れ替える(欄の name は prefix_項目_行番号) */
const swapRowValues = (prefix, fields, rowA, rowB) => {
  fields.forEach(field => {
    const a = byName(`${prefix}_${field}_${rowA}`);
    const b = byName(`${prefix}_${field}_${rowB}`);
    if (a && b) [a.value, b.value] = [b.value, a.value];
  });
};

/** 表とテキスト入力の切り替えに合わせて、欄の見え方を変える(name は ninpo か spell) */
const applyInputModeUI = (name, isText, { section, textWrap, grid }) => {
  if (!section) return;
  section.classList.toggle(`${name}-mode-text`, isText);
  section.classList.toggle(`${name}-mode-grid`, !isText);
  textWrap?.setAttribute('aria-hidden', String(!isText));
  grid?.setAttribute('aria-hidden', String(isText));
};

// ==========================================
// コピー
// ==========================================
/** text をコピーして知らせる。onCopied はコピーできたときに呼ぶ */
const copyWithToast = (text, message, onCopied = () => {}) => navigator.clipboard.writeText(text)
  .then(() => {
    onCopied();
    showToast(message);
  })
  .catch(err => { console.error('コピーに失敗しました', err); showToast('コピーに失敗しました。'); });

/** text をコピーする。できなければ、手でコピーできるようにダイアログに出す(what は「リンク」など) */
const copyOrPrompt = async (text, message, what) => {
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard API is not available');
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch (err) {
    console.error('クリップボードへのコピーに失敗しました', err);
    prompt(`クリップボードへのコピーに失敗しました。以下の${what}を手動でコピーしてください:`, text);
  }
};

/** ココフォリアの盤面に貼り付けるキャラクターのデータをコピーする(externalUrl は共有リンク) */
const copyCcfoliaCharacter = (character, message) => copyWithToast(
  JSON.stringify({ kind: 'character', data: { ...character, externalUrl: copyShareLink() || '' } }),
  message,
);

/** モーダルを開け閉めする */
const setModalOpen = (modal, open) => {
  if (!modal) return;
  modal.classList.toggle('is-open', open);
  modal.setAttribute('aria-hidden', String(!open));
};

// ==========================================
// 保存データのうち、両キャラシで同じ形の部分(入力欄とチェックボックス)
// ==========================================
/** キャラシの入力欄(一覧パネル(ログイン・検索)の欄は含めない) */
const sheetTextFields = () => [...document.querySelectorAll('input[type="text"], input[type="number"], select, textarea')]
  .filter(el => !el.closest('#history_panel'));

/** 入力欄を空にする(選択欄は最初の項目)。skip(el) が true の欄は残す */
const clearSheetFields = (skip) => {
  sheetTextFields().forEach(el => {
    if (skip(el)) return;
    if (el.tagName === 'SELECT') el.selectedIndex = 0;
    else el.value = '';
  });
};

/** 特技のチェックボックスのIDと、短縮形での番号(行2〜12・列1〜6を 0〜65 にしたもの) */
const SKILL_ID_RE = /^skill_r(\d+)_c(\d+)$/;
const packSkillIndex = (row, col) => (row - 2) * 6 + (col - 1);
const unpackSkillIndex = (idx) => ({ row: Math.floor(idx / 6) + 2, col: (idx % 6) + 1 });

/** 配列の末尾の空の要素を取り除く(短縮形を短くするため) */
const trimTrailingEmpty = (arr) => {
  const a = arr.slice();
  while (a.length && !a[a.length - 1]) a.pop();
  return a;
};

/**
 * 保存データの inputs / checkboxes を、短縮形の i(短いキーの入力値)/ sk(特技の番号)/ cb(そのほかのチェックのID)にする。
 * 空の値とチェックの無いものは入れない。inputKeyMap は、入力欄のID → 短いキー。
 */
const compactInputsAndChecks = (data, inputKeyMap) => {
  const compact = {};
  if (data.inputs) {
    const inputs = {};
    Object.entries(data.inputs).forEach(([k, v]) => {
      if (!v) return;
      inputs[inputKeyMap[k] || k] = v;
    });
    if (Object.keys(inputs).length) compact.i = inputs;
  }
  if (data.checkboxes) {
    const skills = [];
    const others = [];
    Object.entries(data.checkboxes).forEach(([id, checked]) => {
      if (!checked) return;
      const m = id.match(SKILL_ID_RE);
      if (m) skills.push(packSkillIndex(Number(m[1]), Number(m[2])));
      else others.push(id); // gap1〜gap5 など
    });
    if (skills.length) compact.sk = skills;
    if (others.length) compact.cb = others;
  }
  return compact;
};

/** compactInputsAndChecks の逆変換({ inputs, checkboxes })。inputKeyMapRev は、短いキー → 入力欄のID */
const expandInputsAndChecks = (compact, inputKeyMapRev) => {
  const inputs = {};
  const checkboxes = {};
  if (compact.i) {
    Object.entries(compact.i).forEach(([k, v]) => { inputs[inputKeyMapRev[k] || k] = v; });
  }
  if (compact.sk) {
    compact.sk.forEach(idx => {
      const { row, col } = unpackSkillIndex(idx);
      checkboxes[`skill_r${row}_c${col}`] = true;
    });
  }
  if (compact.cb) compact.cb.forEach(id => { checkboxes[id] = true; });
  return { inputs, checkboxes };
};

/**
 * 保存データの inputs / checkboxes を入力欄に反映する。onInputApplied(key, el) は、入力欄に値を入れた直後に呼ぶ。
 * 読み込むデータは誰でも書き換えられるので、一覧パネル(ログイン・検索)の欄とファイルの選択欄には入れない。
 */
const applyInputsAndCheckboxes = (data, onInputApplied = () => {}) => {
  const isSheetField = (el) => el && !el.closest('#history_panel') && el.type !== 'file';
  if (data.inputs) {
    for (const [key, value] of Object.entries(data.inputs)) {
      const el = document.getElementById(key) || document.querySelector(`[name="${CSS.escape(key)}"]`);
      if (!isSheetField(el)) continue;
      el.value = value;
      onInputApplied(key, el);
    }
  }
  if (data.checkboxes) {
    for (const [key, checked] of Object.entries(data.checkboxes)) {
      const el = document.getElementById(key);
      if (isSheetField(el)) el.checked = checked;
    }
  }
};

/**
 * 一覧用の立ち絵のサムネイルを作る。切らずに全体を縮小し(長い辺を THUMB_MAX_SIDE 以下に。拡大はしない)、
 * WebP(作れないブラウザでは PNG)にする。THUMB_MAX_BYTES(APIの上限と同じ)以下にならなければ null。
 */
const THUMB_MAX_SIDE = 128;
const THUMB_MAX_BYTES = 64 * 1024;
const createThumbnail = async (blob) => {
  let source;
  try {
    source = await createImageBitmap(blob);
  } catch {
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(blob);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした')); };
      img.src = url;
    });
  }
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const scale = Math.min(1, THUMB_MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (source.close) source.close();

  const toBlob = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
  for (const quality of [0.85, 0.7, 0.5]) {
    const webp = await toBlob('image/webp', quality);
    if (!webp || webp.type !== 'image/webp') break; // WebP を作れないブラウザ
    if (webp.size <= THUMB_MAX_BYTES) return webp;
  }
  const png = await toBlob('image/png');
  return png && png.size <= THUMB_MAX_BYTES ? png : null;
};

// ==========================================
// 立ち絵(プレビューと、保存用の base64)
// ==========================================
const imageInput = document.getElementById('setting_image');
const imagePreview = document.getElementById('setting_image_preview');
const imageEmpty = document.getElementById('setting_image_empty');
let previewUrl = null;
let savedImageBase64 = null;
// 今の立ち絵が、どのキャラの /api/image/<id> から読み込んだものか(ファイルを選んだ・JSONから読んだときは null)。
// 保存先のキャラと同じなら、保存のときに画像を送り直さない
let imageSourceId = null;

/** サーバーが受け付ける立ち絵の形式と大きさ(APIと同じ。形式は中身の先頭バイトでも確かめられる) */
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_EMPTY_TEXT = imageEmpty.textContent;

const clearPreview = () => {
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  imagePreview.removeAttribute('src');
  imagePreview.classList.remove('is-visible');
  imageEmpty.textContent = IMAGE_EMPTY_TEXT;
  imageEmpty.hidden = false;
};

/** 選んだファイルを立ち絵にできない理由(できるなら null) */
const imageFileProblem = (file) => {
  if (!IMAGE_TYPES.includes(file.type)) return 'この形式の画像は保存できません(PNG・JPEG・GIF・WebP・AVIF のみ)。';
  if (file.size > MAX_IMAGE_BYTES) return `画像が大きすぎます(${MAX_IMAGE_BYTES / 1024 / 1024}MBまで)。`;
  return null;
};

/** 立ち絵を外す(画像の出どころは、読み込んだ側(共有リンクなら、そのキャラのID)が設定し直す) */
const clearCharacterImage = () => {
  savedImageBase64 = null;
  imageSourceId = null;
  clearPreview();
};

/** サーバーのキャラIDとして通る形(APIの isValidId と同じ。8桁・12桁の16進を含む) */
const CHARACTER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * 読み込んだデータの立ち絵として使ってよい値か。base64 の画像の data URL か、このAPIの /api/image/<id> だけを通す。
 * JSONファイルの image は誰でも書き換えられ、そのまま <img> の src や画像出力のHTMLに入るので、
 * 引用符などを含む値や、よそのURLは使わない。
 */
const isAllowedImageSource = (image) => {
  if (typeof image !== 'string') return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+=*$/i.test(image)) return true;
  const prefix = `${API_BASE}/api/image/`;
  return image.startsWith(prefix) && CHARACTER_ID_PATTERN.test(image.slice(prefix.length));
};

/** 読み込んだデータの立ち絵(data URL か /api/image の URL)を表示し、保存用に持つ。使えない値なら付けずに知らせる */
const showLoadedImage = (image) => {
  if (!isAllowedImageSource(image)) {
    showToast('立ち絵は読み込めない形式だったので外しました。', 4000);
    return;
  }
  savedImageBase64 = image;
  imagePreview.src = image;
  imagePreview.classList.add('is-visible');
  imageEmpty.hidden = true;
};

/** プレビュー表示とセーブ用base64変換をまとめて行う */
imageInput.addEventListener('change', () => {
  imageSourceId = null;
  const file = imageInput.files && imageInput.files[0];
  if (!file) { clearPreview(); savedImageBase64 = null; return; }
  // サーバーが受け付けない画像は、保存してから失敗させず、選んだ時点で知らせて外す
  const problem = imageFileProblem(file);
  if (problem) {
    const message = `${problem}別の画像を選んでください。`;
    clearPreview();
    imageEmpty.textContent = message;
    savedImageBase64 = null;
    imageInput.value = '';
    showToast(message, 4000);
    return;
  }
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  imagePreview.src = previewUrl;
  imagePreview.classList.add('is-visible');
  imageEmpty.textContent = IMAGE_EMPTY_TEXT;
  imageEmpty.hidden = true;

  const reader = new FileReader();
  reader.onload = (e) => { savedImageBase64 = e.target.result; };
  reader.readAsDataURL(file);
});

clearPreview();

// ==========================================
// ゲームごとの処理(各 index.js が initSheetCommon で登録する)
// ==========================================
/**
 * buildSaveData()               … 今の入力から保存データを作る
 * applyLoadedData(data)         … 保存データを入力欄に反映する
 * compactifyForShare(data)      … 保存データを、サーバーに送る短縮形にする
 * expandFromShare(compact)      … 短縮形を保存データに戻す
 * resetCharacterForm()          … 新規作成用に入力を初期状態にする
 * jsonFileLabel                 … 「データを保存 (.json)」のファイル名の末尾(<名前>_<これ>.json)
 * onMyCharactersLoaded()        … (任意) ログイン中のキャラ一覧を読み込んだあと
 */
const sheetHooks = {
  buildSaveData: null,
  applyLoadedData: null,
  compactifyForShare: null,
  expandFromShare: null,
  resetCharacterForm: null,
  jsonFileLabel: 'CS',
  onMyCharactersLoaded: () => {},
};

// ==========================================
// API・ログイン情報・保存履歴(両アプリで共通のWorker。ゲームは game で区別)
// ==========================================
// localhostで開いたときは、ローカルのAPI(sinobigami-api の npm run dev)に接続する(本番APIはlocalhostを許可していない)
const API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:8787'
  : 'https://sinobigami-api.kasu-kasu.workers.dev';
let currentCharacterId = null;

/** どのキャラも開いていない状態にする(次の保存は新規になる。URL の #id= も外す) */
const forgetCurrentCharacter = () => {
  currentCharacterId = null;
  history.replaceState(null, '', window.location.pathname + window.location.search);
};

/** 保存履歴(localStorage。両アプリで共通のキー)に記録する */
const HISTORY_KEY = 'sinobigami_history';
const addToHistory = (id, name) => {
  const historyJson = localStorage.getItem(HISTORY_KEY) || '[]';
  const history = JSON.parse(historyJson);
  const existing = history.find(h => h.id === id);
  if (existing) {
    existing.name = name || '(名前未設定)';
    existing.game = CURRENT_GAME;
    existing.updatedAt = new Date().toISOString();
  } else {
    history.unshift({ id, name: name || '(名前未設定)', game: CURRENT_GAME, updatedAt: new Date().toISOString() });
  }
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
};

const AUTH_TOKEN_KEY = 'sinobigami_auth_token';
const AUTH_USER_KEY = 'sinobigami_auth_username';

const getAuthToken = () => localStorage.getItem(AUTH_TOKEN_KEY);
const getAuthUsername = () => localStorage.getItem(AUTH_USER_KEY);
const setAuth = (token, username) => {
  localStorage.setItem(AUTH_TOKEN_KEY, token);
  localStorage.setItem(AUTH_USER_KEY, username);
};
const clearAuth = () => {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(AUTH_USER_KEY);
};
/** ログイン中なら Authorization ヘッダー、未ログインなら空(匿名の要求になる) */
const bearerHeaders = () => (getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {});

/**
 * 立ち絵の Blob から一覧用のサムネイルを作って送り、版を返す。
 * 失敗しても例外は投げずに null を返す(サムネイルは、持ち主が一覧を開いたときに作り直される)。
 */
const uploadThumbnail = async (id, imageBlob) => {
  try {
    const thumb = await createThumbnail(imageBlob);
    if (!thumb) throw new Error(`サムネイルを${THUMB_MAX_BYTES / 1024}KB以下にできませんでした`);
    const authHeaders = bearerHeaders();
    const res = await fetch(`${API_BASE}/api/upload-thumb/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': thumb.type, ...authHeaders },
      body: thumb,
    });
    if (!res.ok) throw new Error(`サムネイルの保存に失敗しました(${res.status})`);
    return (await res.json()).version;
  } catch (err) {
    console.warn('サムネイルを保存できませんでした', err);
    return null;
  }
};

/**
 * API を呼ぶ。つながらなかったとき(fetch の例外。文言がブラウザごとに違う)は、分かる文言の Error にする。
 */
const fetchApi = async (url, options) => {
  try {
    return await fetch(url, options);
  } catch (err) {
    console.error(err);
    throw new Error('サーバーに接続できませんでした。通信状況を確かめて、もう一度保存してください。');
  }
};

/**
 * 失敗した応答から、利用者に見せる文言を作る。サーバーの理由({ error })があれば添え、
 * 大きすぎるとき(413)は、どうすればよいかも添える。
 */
const apiErrorMessage = async (res, what, tooLargeHint = '') => {
  const json = await res.json().catch(() => ({}));
  const reason = json.error || `エラー ${res.status}`;
  return `${what}に失敗しました: ${reason}${res.status === 413 && tooLargeHint ? `\n${tooLargeHint}` : ''}`;
};

/**
 * キャラクターを保存する(currentCharacterIdの有無で新規/更新を自動判定)。
 * 失敗したら、理由を書いた Error を投げる。キャラは保存できて立ち絵だけ失敗したときは、err.characterSaved が true。
 */
const saveCharacter = async () => {
  const data = sheetHooks.buildSaveData();
  const imageBase64 = data.image;
  delete data.image;
  const compact = sheetHooks.compactifyForShare(data);

  const authHeaders = bearerHeaders();
  const tooLargeHint = '効果や設定などの長い文章を短くしてから、もう一度保存してください。';
  // ログインの有効期限切れ(401)なら、未ログインの表示に戻して中止する(匿名キャラとして保存し直しはしない)
  const stopIfAuthExpired = (res, what) => {
    if (res.status !== 401) return;
    handleAuthExpired();
    throw new Error(`ログインの有効期限が切れていたため、${what}は保存していません。ログインし直してから、もう一度保存してください。`);
  };

  let id;
  if (currentCharacterId) {
    // 既にIDがある → 更新
    const res = await fetchApi(`${API_BASE}/api/update/${currentCharacterId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify(compact),
    });
    stopIfAuthExpired(res, 'キャラクター');
    if (!res.ok) throw new Error(await apiErrorMessage(res, '更新', tooLargeHint));
    id = currentCharacterId;
  } else {
    // IDがない → 新規作成
    const res = await fetchApi(`${API_BASE}/api/save?game=${CURRENT_GAME}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify(compact),
    });
    stopIfAuthExpired(res, 'キャラクター');
    if (!res.ok) throw new Error(await apiErrorMessage(res, '保存', tooLargeHint));
    const json = await res.json();
    id = json.id;
    currentCharacterId = id;
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}#id=${id}`);
  }
  // キャラ自体は保存できたので、立ち絵が失敗しても履歴には残す
  addToHistory(id, getFieldValue('name'));

  // 画像は、選び直したとき・別のキャラの画像を持っているとき(JSONの読み込みや新規保存)だけ送る。
  // このキャラの画像をサーバーから読み込んだまま上書き保存するときは送り直さない。
  // 送るときは、一覧用のサムネイルも作って送る(失敗しても保存は成功とし、一覧を開いたときに作り直す)
  if (imageBase64 && imageSourceId !== id) {
    const imageFailed = (message) => Object.assign(new Error(message), { characterSaved: true });
    let imageBlob;
    try {
      // data URL か、別のキャラの /api/image/<id>(そのキャラの共有リンクから読み込んで新規保存するとき)
      imageBlob = await (await fetchApi(imageBase64)).blob();
    } catch (err) {
      throw imageFailed(err.message);
    }
    // JSON から読み込んだ古い画像など、サーバーが受け付けないものは送らずに知らせる
    const problem = imageFileProblem(imageBlob);
    if (problem) throw imageFailed(problem);
    let imgRes;
    try {
      imgRes = await fetchApi(`${API_BASE}/api/upload-image/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': imageBlob.type, ...authHeaders },
        body: imageBlob,
      });
    } catch (err) {
      throw imageFailed(err.message);
    }
    try {
      stopIfAuthExpired(imgRes, '立ち絵');
    } catch (err) {
      throw imageFailed(err.message);
    }
    if (!imgRes.ok) throw imageFailed(await apiErrorMessage(imgRes, '立ち絵の保存'));
    await uploadThumbnail(id, imageBlob);
    imageSourceId = id;
  }

  return id;
};

/** 現在のcurrentCharacterIdから共有URLを組み立てる(保存はしない) */
const copyShareLink = () => {
  if (!currentCharacterId) return null;
  const url = new URL(window.location.href);
  url.hash = `id=${currentCharacterId}`;
  return url.toString();
};

const saveCharacterBtn = document.getElementById('save_character_btn');
if (saveCharacterBtn) {
  saveCharacterBtn.addEventListener('click', async () => {
    // 未ログインの新規保存は、誰でも上書きでき、削除もできない匿名キャラになるので、先に確かめる
    // (保存済みのキャラの上書きでは聞かない)
    if (!getAuthToken() && !currentCharacterId
      && !confirm('現在、アカウントにログインしていません。匿名キャラクターでの保存になりますが、本当に大丈夫でしょうか？(ログインは画面右の＜マークからできます)')) return;
    saveCharacterBtn.disabled = true;
    const originalHTML = saveCharacterBtn.innerHTML;
    saveCharacterBtn.innerHTML = '保存中...';
    try {
      await saveCharacter();
      if (getAuthToken()) renderMyCharacters(); // 追加：ログイン中なら一覧を再取得
      showToast('保存しました！');
    } catch (err) {
      console.error('保存に失敗しました', err);
      const reason = err && err.message ? err.message : err;
      if (err && err.characterSaved) {
        // キャラは保存できている(共有リンクも使える)ので、一覧は新しくする
        if (getAuthToken()) renderMyCharacters();
        alert(`キャラクターは保存しましたが、立ち絵は保存できませんでした。\n${reason}`);
      } else {
        alert(`保存中にエラーが発生しました。\n${reason}`);
      }
    } finally {
      saveCharacterBtn.disabled = false;
      saveCharacterBtn.innerHTML = originalHTML;
    }
  });
}

// Ctrl+S (Macはcmd+S) で保存ボタンを押したことにする
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (saveCharacterBtn && !saveCharacterBtn.disabled) saveCharacterBtn.click();
  }
});

const shareBtn = document.getElementById('share_link_btn');
if (shareBtn) {
  shareBtn.addEventListener('click', async () => {
    const url = copyShareLink();
    if (!url) {
      showToast('まだ保存されていません。先に「保存」ボタンを押してください。');
      return;
    }
    await copyOrPrompt(url, '共有リンクをクリップボードにコピーしました！', 'リンク');
  });
}

/** URL が #id=<id> なら、そのキャラをサーバーから読み込んで反映する */
const loadCharacterFromHash = async () => {
  const hash = window.location.hash || '';
  const match = hash.match(/^#id=(.+)$/);
  if (!match) return;
  // IDはそのままAPIのURLに入れるので、IDの形でないもの(../ や ? を含むものなど)は読み込まない
  if (!CHARACTER_ID_PATTERN.test(match[1])) {
    showToast('共有リンクの読み込みに失敗しました。');
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/load/${match[1]}`);
    if (!res.ok) throw new Error('データが見つかりません');
    const compact = await res.json();
    const data = sheetHooks.expandFromShare(compact);

    // 画像がある場合はURLを組み立てて反映
    if (compact.img) {
      data.image = `${API_BASE}/api/image/${match[1]}`;
    }

    currentCharacterId = match[1];
    sheetHooks.applyLoadedData(data);
    // このキャラの立ち絵はサーバーにあるので、上書き保存では送り直さない
    if (compact.img) imageSourceId = match[1];
    showToast('共有リンクからキャラクターデータを読み込みました！');
  } catch (err) {
    console.error('共有データの読み込みに失敗しました', err);
    showToast('共有リンクの読み込みに失敗しました。');
  }
};

// ==========================================
// JSONファイルでの保存・読み込み(サーバーへの保存とは別に、手元のファイルにする)
// ==========================================
const initJsonFileButtons = () => {
  const saveBtn = document.getElementById('save_data_btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(sheetHooks.buildSaveData(), null, 2)], { type: 'application/json' });
      downloadBlob(blob, `${getFieldValue('name', 'character')}_${sheetHooks.jsonFileLabel}.json`);
    });
  }

  const loadFile = document.getElementById('load_data_file');
  if (loadFile) {
    loadFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          sheetHooks.applyLoadedData(JSON.parse(event.target.result));
          showToast('データの読み込みが完了しました！');
        } catch (error) {
          console.error(error);
          showToast('データの読み込みに失敗しました。');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });
  }
};

/**
 * ゲームごとの処理を登録し(sheetHooks を参照)、JSONファイルの保存・読み込みのボタンを使えるようにして、
 * 共有リンク(#id=)で開いたときはそのキャラを読み込む。
 * 各 index.js の DOMContentLoaded の中で、入力欄の準備が済んでから1回呼ぶ。
 */
const initSheetCommon = (hooks) => {
  Object.assign(sheetHooks, hooks);
  initJsonFileButtons();
  loadCharacterFromHash();
};
