/**
 * 発表会 衣装申込 Webアプリ（男女分岐対応版）
 */

const SPREADSHEET_ID = ""; // バインド型なら空文字のままでOK（このスプシに紐づくGASなら空で動作）

const SHEET = {
  ROSTER: "名簿",
  MASTER: "衣装マスタ",
  APPLY: "申込一覧",
  PERSONAL: "個人一覧",
  SUMMARY: "発注集計",
  PRINT: "印刷用一覧"
};

const NORMAL_CLASSES = ["幼児", "低学年", "水曜can", "金曜can", "vanZ"];
const GENDERS = ["男", "女"];
const HIPHOP = "HIPHOP";
const COSTUME_TYPES = ["セットアップ", "トップス", "パンツ"];
const SIZE_OPTIONS = ["110", "120", "130", "140", "150", "160", "170", "180", "S", "M", "L", "その他"];
const SIZE_MARK_TRUE = {
  "1": true,
  "○": true,
  "〇": true,
  "◯": true,
  "o": true,
  "true": true,
  "yes": true,
  "あり": true,
  "可": true
};
const FEE_PER_PERSON = 5000;

function doGet() {
  return HtmlService.createTemplateFromFile("Index")
    .evaluate()
    .setTitle("発表会 衣装申込")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** 初期データ取得 */
function getInitialData() {
  try {
    const rosterRows = getRowsAsObjects_(SHEET.ROSTER);
    let costumeMetaByClassGender = {};
    try {
      const masterRows = getCostumeMasterRows_();
      costumeMetaByClassGender = buildCostumeMap_(masterRows);
    } catch (masterErr) {
      // マスタ読取失敗でもクラス・性別は返す
      costumeMetaByClassGender = {};
    }

    return {
      normalClasses: NORMAL_CLASSES.slice(),
      genders: GENDERS.slice(),
      hiphopClassName: HIPHOP,
      sizeOptions: SIZE_OPTIONS.slice(),
      roster: rosterRows.map((r) => ({
        studentId: s_(r["生徒ID"]),
        order: n_(r["表示順"]),
        name: s_(r["生徒名"]),
        gender: s_(r["性別"]),
        furigana: s_(r["ふりがな"]),
        normalClass: s_(r["通常クラス"]),
        hasHipHop: s_(r["HIPHOP在籍"]),
        status: s_(r["在籍状況"]),
        note: s_(r["備考"])
      })),
      costumeMetaByClassGender: costumeMetaByClassGender
    };
  } catch (e) {
    // 最低限クラス・性別は返す（フォーム操作不能を防ぐ）
    return {
      normalClasses: NORMAL_CLASSES.slice(),
      genders: GENDERS.slice(),
      hiphopClassName: HIPHOP,
      sizeOptions: SIZE_OPTIONS.slice(),
      roster: [],
      costumeMetaByClassGender: {},
      error: String(e && e.message ? e.message : e)
    };
  }
}

/** 送信 */
function submitForm(formData) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const data = normalizeFormData_(formData);
    const masterRows = getCostumeMasterRows_();
    const costumeMap = buildCostumeMap_(masterRows);

    validateFormData_(data, costumeMap);

    const primaryCost = calcParticipantCost_(data.primary, costumeMap);
    const additionalCost = data.hasSibling ? calcParticipantCost_(data.additional, costumeMap) : 0;
    const costumeTotal = primaryCost + additionalCost;
    const performanceFee = (data.hasSibling ? 2 : 1) * FEE_PER_PERSON;
    const grandTotal = costumeTotal + performanceFee;

    const mergedNote = buildMergedNote_(data);

    appendApplyRow_({
      data,
      mergedNote,
      costumeTotal,
      performanceFee,
      grandTotal
    });

    rebuildPersonalList();
    rebuildOrderSummary();
    rebuildPrintList();

    return {
      success: true,
      message: "申込を受け付けました。ありがとうございました。",
      totals: { costumeTotal, performanceFee, grandTotal }
    };
  } catch (e) {
    throw new Error("送信処理に失敗しました: " + e.message);
  } finally {
    lock.releaseLock();
  }
}

/** 個人一覧再構築 */
function rebuildPersonalList() {
  const applyRows = getRowsAsObjects_(SHEET.APPLY);
  const personalSheet = getSheet_(SHEET.PERSONAL);

  clearBody_(personalSheet);
  if (!applyRows.length) return;

  const out = [];

  applyRows.forEach((r) => {
    const common = {
      timestamp: r["回答日時"],
      bento: nzBlank_(r["弁当個数"]),
      partyA: nzBlank_(r["うちあげ大人人数"]),
      partyC: nzBlank_(r["うちあげ子供人数"]),
      costumeTotal: n_(r["衣装合計"]),
      performanceFee: n_(r["出演費"]),
      grandTotal: n_(r["総合計"]),
      note: s_(r["備考"])
    };

    const p1Name = s_(r["1人目氏名"]);
    if (p1Name) {
      out.push([
        common.timestamp,
        1,
        findStudentIdByName(p1Name),
        p1Name,
        s_(r["1人目性別"]),
        s_(r["1人目通常クラス"]),
        s_(r["1人目通常セットアップサイズ"]),
        s_(r["1人目通常トップスサイズ"]),
        s_(r["1人目通常パンツサイズ"]),
        s_(r["1人目HIPHOPセットアップサイズ"]),
        s_(r["1人目HIPHOPトップスサイズ"]),
        s_(r["1人目HIPHOPパンツサイズ"]),
        common.bento,
        common.partyA,
        common.partyC,
        common.costumeTotal,
        common.performanceFee,
        common.grandTotal,
        common.note
      ]);
    }

    const p2Name = s_(r["2人目氏名"]);
    if (p2Name) {
      out.push([
        common.timestamp,
        2,
        findStudentIdByName(p2Name),
        p2Name,
        s_(r["2人目性別"]),
        s_(r["2人目通常クラス"]),
        s_(r["2人目通常セットアップサイズ"]),
        s_(r["2人目通常トップスサイズ"]),
        s_(r["2人目通常パンツサイズ"]),
        s_(r["2人目HIPHOPセットアップサイズ"]),
        s_(r["2人目HIPHOPトップスサイズ"]),
        s_(r["2人目HIPHOPパンツサイズ"]),
        "",
        "",
        "",
        common.costumeTotal,
        common.performanceFee,
        common.grandTotal,
        common.note
      ]);
    }
  });

  if (out.length) {
    personalSheet.getRange(2, 1, out.length, out[0].length).setValues(out);
  }
}

/** 発注集計再構築（クラス名×性別×衣装種別 / サイズ列横持ち） */
function rebuildOrderSummary() {
  const personalRows = getRowsAsObjects_(SHEET.PERSONAL);
  const summarySheet = getSheet_(SHEET.SUMMARY);
  const headers = ["クラス名", "性別", "衣装種別"].concat(SIZE_OPTIONS);

  ensureHeaderRow_(summarySheet, headers);
  clearBody_(summarySheet);
  if (!personalRows.length) return;

  const counter = {};

  personalRows.forEach((r) => {
    const normalClass = s_(r["通常クラス"]);
    const gender = s_(r["性別"]);

    addCount_(counter, normalClass, gender, "セットアップ", s_(r["通常セットアップサイズ"]));
    addCount_(counter, normalClass, gender, "トップス", s_(r["通常トップスサイズ"]));
    addCount_(counter, normalClass, gender, "パンツ", s_(r["通常パンツサイズ"]));

    addCount_(counter, HIPHOP, gender, "セットアップ", s_(r["HIPHOPセットアップサイズ"]));
    addCount_(counter, HIPHOP, gender, "トップス", s_(r["HIPHOPトップスサイズ"]));
    addCount_(counter, HIPHOP, gender, "パンツ", s_(r["HIPHOPパンツサイズ"]));
  });

  const groupKeys = {};
  Object.keys(counter).forEach((k) => {
    const [className, gender, type] = k.split("||");
    const groupKey = [className, gender, type].join("||");
    if (!groupKeys[groupKey]) groupKeys[groupKey] = {};
    const size = k.split("||")[3];
    groupKeys[groupKey][size] = counter[k];
  });

  const rows = Object.keys(groupKeys).map((groupKey) => {
    const [className, gender, type] = groupKey.split("||");
    const sizeCounts = groupKeys[groupKey];
    return [className, gender, type].concat(SIZE_OPTIONS.map((size) => sizeCounts[size] || 0));
  });

  rows.sort((a, b) => [a[0], a[1], a[2]].join("|").localeCompare([b[0], b[1], b[2]].join("|"), "ja"));

  if (rows.length) {
    summarySheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}

/**
 * 初回セットアップ用:
 * - 衣装マスタへサイズ列（110〜180 / S / M / L / その他）を追加
 * - 発注集計のヘッダーを横持ち形式へ更新
 * Apps Script エディタから実行してください。
 */
function setupSizeColumns() {
  const masterSheet = getSheet_(SHEET.MASTER);
  const lastCol = Math.max(masterSheet.getLastColumn(), 1);
  const masterHeaders = masterSheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => s_(h));
  const filledCount = masterHeaders.filter(Boolean).length;
  const missing = SIZE_OPTIONS.filter((size) => masterHeaders.indexOf(size) === -1);

  if (missing.length) {
    const nextCol = filledCount + 1;
    masterSheet.getRange(1, nextCol, 1, missing.length).setValues([missing]);
  }

  const summarySheet = getSheet_(SHEET.SUMMARY);
  ensureHeaderRow_(summarySheet, ["クラス名", "性別", "衣装種別"].concat(SIZE_OPTIONS));
  rebuildOrderSummary();
  return {
    masterAddedColumns: missing,
    message: "サイズ列と発注集計ヘッダーを更新しました。衣装マスタの各行に存在するサイズへ「○」を入れてください。"
  };
}

/** 印刷用一覧再構築 */
function rebuildPrintList() {
  const rosterRows = getRowsAsObjects_(SHEET.ROSTER);
  const personalRows = getRowsAsObjects_(SHEET.PERSONAL);
  const printSheet = getSheet_(SHEET.PRINT);

  clearBody_(printSheet);
  if (!rosterRows.length) return;

  const sortedRoster = rosterRows.slice().sort((a, b) => n_(a["表示順"]) - n_(b["表示順"]));

  // 同名複数申込時は後勝ち
  const personalMap = {};
  personalRows.forEach((r) => {
    const name = s_(r["生徒名"]);
    if (!name) return;

    const adults = s_(r["うちあげ大人人数表示"]);
    const children = s_(r["うちあげ子供人数表示"]);
    const afterParty = (adults || children) ? `大人${adults || "0"} / 子供${children || "0"}` : "";

    personalMap[name] = {
      gender: s_(r["性別"]),
      setUp: s_(r["通常セットアップサイズ"]),
      tops: s_(r["通常トップスサイズ"]),
      pants: s_(r["通常パンツサイズ"]),
      hipSetUp: s_(r["HIPHOPセットアップサイズ"]),
      hipTops: s_(r["HIPHOPトップスサイズ"]),
      hipPants: s_(r["HIPHOPパンツサイズ"]),
      bento: s_(r["弁当個数表示"]),
      afterParty: afterParty,
      note: s_(r["備考"])
    };
  });

  const out = sortedRoster.map((r) => {
    const name = s_(r["生徒名"]);
    const hit = personalMap[name] || {};
    return [
      name,
      hit.gender || s_(r["性別"]),
      s_(r["通常クラス"]),
      hit.setUp || "",
      hit.tops || "",
      hit.pants || "",
      hit.hipSetUp || "",
      hit.hipTops || "",
      hit.hipPants || "",
      hit.bento || "",
      hit.afterParty || "",
      hit.note || ""
    ];
  });

  if (out.length) {
    printSheet.getRange(2, 1, out.length, out[0].length).setValues(out);
  }
}

/** 補助関数 */
function findStudentIdByName(name) {
  const target = s_(name);
  if (!target) return "";
  const rows = getRowsAsObjects_(SHEET.ROSTER);
  const hit = rows.find((r) => s_(r["生徒名"]) === target);
  return hit ? s_(hit["生徒ID"]) : "";
}

/** 旧互換（genderなし呼び出しを許容） */
function getCostByClassAndType(className, costumeType, gender) {
  const rows = getCostumeMasterRows_();
  const hit = rows.find((r) =>
    s_(r.className) === s_(className) &&
    s_(r.costumeType) === s_(costumeType) &&
    (!gender || s_(r.gender) === s_(gender))
  );
  return hit ? n_(hit.amount) : 0;
}

function getCostumeMetaByClass(className, gender) {
  const map = buildCostumeMap_(getCostumeMasterRows_());
  return map[buildMapKey_(className, gender)] || [];
}

/* ===== 内部処理 ===== */

function normalizeFormData_(raw) {
  const src = raw || {};
  return {
    primary: normalizeParticipant_(src.primary),
    hasSibling: Boolean(src.hasSibling),
    additional: normalizeParticipant_(src.additional),
    mealCount: nonNegInt_(src.mealCount),
    afterPartyAdults: nonNegInt_(src.afterPartyAdults),
    afterPartyChildren: nonNegInt_(src.afterPartyChildren),
    note: s_(src.note)
  };
}

function normalizeParticipant_(p) {
  const src = p || {};
  return {
    name: s_(src.name),
    gender: s_(src.gender),
    className: s_(src.className),
    hiphopApply: Boolean(src.hiphopApply),
    normalSizes: {
      "セットアップ": s_(src.normalSizes && src.normalSizes["セットアップ"]),
      "トップス": s_(src.normalSizes && src.normalSizes["トップス"]),
      "パンツ": s_(src.normalSizes && src.normalSizes["パンツ"])
    },
    hiphopSizes: {
      "セットアップ": s_(src.hiphopSizes && src.hiphopSizes["セットアップ"]),
      "トップス": s_(src.hiphopSizes && src.hiphopSizes["トップス"]),
      "パンツ": s_(src.hiphopSizes && src.hiphopSizes["パンツ"])
    },
    otherSizeTexts: {
      normal: {
        "セットアップ": s_(src.otherSizeTexts && src.otherSizeTexts.normal && src.otherSizeTexts.normal["セットアップ"]),
        "トップス": s_(src.otherSizeTexts && src.otherSizeTexts.normal && src.otherSizeTexts.normal["トップス"]),
        "パンツ": s_(src.otherSizeTexts && src.otherSizeTexts.normal && src.otherSizeTexts.normal["パンツ"])
      },
      hiphop: {
        "セットアップ": s_(src.otherSizeTexts && src.otherSizeTexts.hiphop && src.otherSizeTexts.hiphop["セットアップ"]),
        "トップス": s_(src.otherSizeTexts && src.otherSizeTexts.hiphop && src.otherSizeTexts.hiphop["トップス"]),
        "パンツ": s_(src.otherSizeTexts && src.otherSizeTexts.hiphop && src.otherSizeTexts.hiphop["パンツ"])
      }
    }
  };
}

function validateFormData_(data, costumeMap) {
  validateParticipant_(data.primary, costumeMap, "参加者情報");
  if (data.hasSibling) validateParticipant_(data.additional, costumeMap, "追加参加者情報");

  if (data.mealCount < 0 || data.afterPartyAdults < 0 || data.afterPartyChildren < 0) {
    throw new Error("数値項目にマイナス値は入力できません。");
  }
}

function validateParticipant_(p, costumeMap, label) {
  if (!p.name) throw new Error(`${label}の「お名前」は必須です。`);
  if (!p.gender) throw new Error(`${label}の「性別」は必須です。`);
  if (!p.className) throw new Error(`${label}の「通常クラス」は必須です。`);

  const normalItems = getCostumes_(costumeMap, p.className, p.gender);
  normalItems.forEach((m) => {
    const type = m.costumeType;
    const size = s_(p.normalSizes[type]);
    if (!size) throw new Error(`${label}の通常衣装「${type}」サイズを選択してください。`);
    if (!isAllowedSize_(m.availableSizes, size)) {
      throw new Error(`${label}の通常衣装「${type}」で選択できないサイズです: ${size}`);
    }
    if (size === "その他" && !s_(p.otherSizeTexts.normal[type])) {
      throw new Error(`${label}の通常衣装「${type}」のその他サイズ内容を入力してください。`);
    }
  });

  if (p.hiphopApply) {
    const hipItems = getCostumes_(costumeMap, HIPHOP, p.gender);
    hipItems.forEach((m) => {
      const type = m.costumeType;
      const size = s_(p.hiphopSizes[type]);
      if (!size) throw new Error(`${label}のHIPHOP衣装「${type}」サイズを選択してください。`);
      if (!isAllowedSize_(m.availableSizes, size)) {
        throw new Error(`${label}のHIPHOP衣装「${type}」で選択できないサイズです: ${size}`);
      }
      if (size === "その他" && !s_(p.otherSizeTexts.hiphop[type])) {
        throw new Error(`${label}のHIPHOP衣装「${type}」のその他サイズ内容を入力してください。`);
      }
    });
  }
}

function calcParticipantCost_(p, costumeMap) {
  let total = 0;

  getCostumes_(costumeMap, p.className, p.gender).forEach((m) => {
    if (s_(p.normalSizes[m.costumeType])) total += n_(m.amount);
  });

  if (p.hiphopApply) {
    getCostumes_(costumeMap, HIPHOP, p.gender).forEach((m) => {
      if (s_(p.hiphopSizes[m.costumeType])) total += n_(m.amount);
    });
  }

  return total;
}

function appendApplyRow_(ctx) {
  const sheet = getSheet_(SHEET.APPLY);
  const d = ctx.data;
  const p1 = d.primary;
  const p2 = d.hasSibling ? d.additional : null;

  sheet.appendRow([
    new Date(),
    s_(p1.name),
    s_(p1.gender),
    s_(p1.className),
    s_(p1.normalSizes["セットアップ"]),
    s_(p1.normalSizes["トップス"]),
    s_(p1.normalSizes["パンツ"]),
    s_(p1.hiphopSizes["セットアップ"]),
    s_(p1.hiphopSizes["トップス"]),
    s_(p1.hiphopSizes["パンツ"]),
    d.hasSibling ? "あり" : "なし",
    p2 ? s_(p2.name) : "",
    p2 ? s_(p2.gender) : "",
    p2 ? s_(p2.className) : "",
    p2 ? s_(p2.normalSizes["セットアップ"]) : "",
    p2 ? s_(p2.normalSizes["トップス"]) : "",
    p2 ? s_(p2.normalSizes["パンツ"]) : "",
    p2 ? s_(p2.hiphopSizes["セットアップ"]) : "",
    p2 ? s_(p2.hiphopSizes["トップス"]) : "",
    p2 ? s_(p2.hiphopSizes["パンツ"]) : "",
    d.mealCount,
    d.afterPartyAdults,
    d.afterPartyChildren,
    ctx.mergedNote,
    ctx.costumeTotal,
    ctx.performanceFee,
    ctx.grandTotal
  ]);
}

function buildMergedNote_(data) {
  const notes = [];
  if (s_(data.note)) notes.push(s_(data.note));

  const extra = [];
  addOtherSizeNotes_(extra, data.primary, data.primary.name || "参加者");
  if (data.hasSibling) addOtherSizeNotes_(extra, data.additional, data.additional.name || "追加参加者");

  if (extra.length) notes.push("【その他サイズ】" + extra.join(" / "));
  return notes.join("\n");
}

function addOtherSizeNotes_(arr, p, labelName) {
  COSTUME_TYPES.forEach((type) => {
    if (p.normalSizes[type] === "その他" && s_(p.otherSizeTexts.normal[type])) {
      arr.push(`${labelName} / 通常 ${type}: ${s_(p.otherSizeTexts.normal[type])}`);
    }
  });

  if (p.hiphopApply) {
    COSTUME_TYPES.forEach((type) => {
      if (p.hiphopSizes[type] === "その他" && s_(p.otherSizeTexts.hiphop[type])) {
        arr.push(`${labelName} / HIPHOP ${type}: ${s_(p.otherSizeTexts.hiphop[type])}`);
      }
    });
  }
}

function getCostumeMasterRows_() {
  const sheet = getSheet_(SHEET.MASTER);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];

  const headers = values[0].map((h) => s_(h));
  const hasSizeColumns = SIZE_OPTIONS.some((size) => headers.indexOf(size) !== -1);

  return values.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => (obj[h] = row[i]));
    return {
      className: s_(obj["クラス"]),
      gender: s_(obj["性別"]),
      costumeType: s_(obj["衣装種別"]),
      costumeName: s_(obj["衣装名"]),
      url: s_(obj["URL"]),
      amount: n_(obj["金額"]),
      order: n_(obj["表示順"]),
      note: s_(obj["備考"]),
      availableSizes: parseAvailableSizes_(obj, hasSizeColumns)
    };
  });
}

function parseAvailableSizes_(rowObj, hasSizeColumns) {
  if (!hasSizeColumns) return SIZE_OPTIONS.slice();

  const available = SIZE_OPTIONS.filter((size) => isSizeMarked_(rowObj[size]));
  return available;
}

function isSizeMarked_(v) {
  const t = s_(v).toLowerCase();
  if (!t) return false;
  if (SIZE_MARK_TRUE[t] || SIZE_MARK_TRUE[s_(v)]) return true;
  // プルダウンで○以外の表示でも、明確な否定以外は「あり」とみなす
  if (["×", "x", "0", "false", "なし", "-", "no", "不可"].indexOf(t) !== -1) return false;
  return true;
}

function isAllowedSize_(availableSizes, size) {
  const list = availableSizes && availableSizes.length ? availableSizes : [];
  return list.indexOf(s_(size)) !== -1;
}

function buildCostumeMap_(rows) {
  const map = {};
  rows.forEach((r) => {
    if (!r.className || !r.gender || !r.costumeType) return;
    const key = buildMapKey_(r.className, r.gender);
    if (!map[key]) map[key] = [];
    map[key].push({
      costumeType: r.costumeType,
      costumeName: r.costumeName,
      url: r.url,
      amount: r.amount,
      order: r.order,
      note: r.note,
      availableSizes: (r.availableSizes || []).slice()
    });
  });
  Object.keys(map).forEach((k) => map[k].sort((a, b) => a.order - b.order));
  return map;
}

function getCostumes_(map, className, gender) {
  return map[buildMapKey_(className, gender)] || [];
}

function buildMapKey_(className, gender) {
  return `${s_(className)}||${s_(gender)}`;
}

function addCount_(counter, className, gender, type, size) {
  const c = s_(className);
  const g = s_(gender);
  const t = s_(type);
  const z = s_(size);
  if (!c || !g || !t || !z) return;
  const key = [c, g, t, z].join("||");
  counter[key] = (counter[key] || 0) + 1;
}

function getRowsAsObjects_(sheetName) {
  const sheet = getSheet_(sheetName);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const headers = values[0].map((h) => s_(h));
  return values.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => (obj[h] = row[i]));
    return obj;
  });
}

function clearBody_(sheet) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow > 1 && lastCol > 0) {
    sheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
  }
}

function ensureHeaderRow_(sheet, headers) {
  const current = sheet.getRange(1, 1, 1, Math.max(headers.length, sheet.getLastColumn() || 1)).getValues()[0]
    .map((h) => s_(h));
  const same = headers.length === current.filter(Boolean).length &&
    headers.every((h, i) => h === current[i]);
  if (same) return;

  if (sheet.getLastColumn() > headers.length) {
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).clearContent();
  }
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}

function getSheet_(name) {
  const ss = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error("シートが見つかりません: " + name);
  return sheet;
}

function s_(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\u3000/g, " ").trim();
}
function n_(v) {
  const x = Number(s_(v));
  return isNaN(x) ? 0 : x;
}
function nonNegInt_(v) {
  const x = Math.floor(n_(v));
  return x < 0 ? 0 : x;
}
function nzBlank_(v) {
  const t = s_(v);
  return t === "" ? "" : n_(v);
}
