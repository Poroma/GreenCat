// GreenCat — กติกาที่ Health Check ใช้ (ค่าเริ่มต้น + ค่าที่บันทึกใน Setting)
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// SETTING — กติกาการตรวจข้อมูล (ชุดเดียวทั้งระบบ) ใช้ร่วมกันโดยหน้า Document / Health Check / Setting
// ตอนนี้ (Mock) เก็บค่าที่บันทึกไว้ใน localStorage ของเบราว์เซอร์นี้เท่านั้น
// แผนต่อไป: เก็บเป็นไฟล์ settings.json บน Google Drive (อ่านด้วย API Key แบบเดียวกับ Master / เขียนด้วย Sign-in แบบหน้า Convert)
// โครงสร้างค่า = DEFAULT_SETTINGS ด้านล่าง (ปุ่ม "ส่งออก settings.json" ในหน้า Setting ได้ไฟล์หน้าตานี้)
// ============================================================================
const SETTINGS_STORAGE_KEY = 'greencat_settings_v1';
const HC_SEVERITY_LABEL = { high: 'สูง', medium: 'กลาง', low: 'ต่ำ' };
const HC_SEVERITY_RANK = { high: 0, medium: 1, low: 2 };
const HC_SEVERITY_WEIGHT = { high: 1, medium: 0.6, low: 0.25 }; // ใช้หักคะแนน: ปัญหาระดับต่ำหักน้อยกว่า

// หมวดการตรวจ — pending = ยังทำไม่ได้ (รอข้อมูล/รอตกลงกติกา) แสดงเป็นการ์ดเส้นประในหน้า Health Check
const HC_CATEGORIES = [
    { id: 'completeness', label: 'ความครบถ้วน' },
    { id: 'expiry', label: 'วันหมดอายุ' },
    { id: 'format', label: 'รูปแบบข้อมูล' },
    { id: 'links', label: 'ลิงก์' },
    { id: 'freshness', label: 'ความสดของข้อมูล' },
    { id: 'consistency', label: 'ความสอดคล้องระหว่างไฟล์', pending: 'รอตกลงรหัสจับคู่สินค้า Main ↔ Document (เช่น Green Cat. Code)' },
    { id: 'evidence', label: 'หลักฐานรองรับ', pending: 'ต้องจับคู่สินค้าได้ก่อน แล้วจึงเทียบ Credit/คุณสมบัติในหน้า Main กับเอกสาร' }
];

// กฎการตรวจทั้งหมด — sev = ระดับความรุนแรงเริ่มต้น (เปลี่ยน/ปิดได้ในหน้า Setting)
const HC_RULES = {
    doc_missing:     { cat: 'completeness', sev: 'high', label: 'ขาดเอกสารบังคับ', fix: 'ใส่ชื่อไฟล์ + URL ใน Link Master (Export หน้า Document → แก้ → อัปโหลดที่หน้า Convert) · ถ้าไม่ต้องใช้ ตั้งแถวนั้นเป็น Inactive หรือเอาติ๊กออกใน Master' },
    req_type:        { cat: 'completeness', sev: 'medium', label: 'ไม่ระบุประเภทเอกสาร', fix: 'กรอกคอลัมน์ ประเภทเอกสาร* ในไฟล์ Directory' },
    req_bu:          { cat: 'completeness', sev: 'medium', label: 'ไม่ระบุ BU', fix: 'กรอกคอลัมน์ BUs*' },
    req_name_th:     { cat: 'completeness', sev: 'low',    label: 'ไม่มีชื่อสินค้า [TH] (คอลัมน์บังคับ *)', fix: 'กรอกคอลัมน์ [TH] Product Name/ Display Name*' },
    exp_expired:     { cat: 'expiry', sev: 'high',   label: 'เอกสารหมดอายุแล้ว', fix: 'ต่ออายุเอกสาร แล้วอัปโหลดไฟล์ใหม่ + แก้ชื่อไฟล์/ลิงก์' },
    exp_soon:        { cat: 'expiry', sev: 'medium', label: 'เอกสารใกล้หมดอายุ', fix: 'เริ่มกระบวนการต่ออายุเอกสาร' },
    exp_missing:     { cat: 'expiry', sev: 'medium', label: 'ไม่ระบุวันหมดอายุ (ประเภทที่ต้องมี)', fix: 'เติม _ExpYYYYMMDD ท้ายชื่อไฟล์' },
    fmt_pattern:     { cat: 'format', sev: 'low',    label: 'ชื่อไฟล์ไม่ตรงรูปแบบ', fix: 'เปลี่ยนชื่อไฟล์ให้ตรงรูปแบบที่ตั้งในหน้า Setting' },
    fmt_prefix_type: { cat: 'format', sev: 'medium', label: 'ประเภทในชื่อไฟล์ ≠ คอลัมน์ประเภทเอกสาร', fix: 'ตรวจว่าใส่ไฟล์ถูกประเภทหรือไม่ แล้วแก้ชื่อไฟล์หรือคอลัมน์ประเภท' },
    fmt_bu_mismatch: { cat: 'format', sev: 'low',    label: 'BU ในชื่อไฟล์ ≠ คอลัมน์ BU', fix: 'ตรวจว่าเป็นเอกสารของ BU ไหน แล้วแก้ให้ตรงกัน' },
    fmt_link_is_url: { cat: 'format', sev: 'low',    label: 'ช่อง Link ใส่ URL แทนชื่อไฟล์', fix: 'ใส่ชื่อไฟล์ในช่อง Link แล้วผูก Hyperlink แทน' },
    fmt_multi:       { cat: 'format', sev: 'medium', label: 'หลายไฟล์ในช่องเดียว', fix: 'แยกเป็น 1 แถวต่อ 1 ไฟล์' },
    fmt_spaces:      { cat: 'format', sev: 'low',    label: 'มีวรรคเกินหัว/ท้ายข้อความ', fix: 'ลบช่องว่างหน้า/หลังข้อความ' },
    fmt_unknown_type:{ cat: 'format', sev: 'medium', label: 'ประเภทเอกสารไม่อยู่ในรายการที่อนุญาต', fix: 'แก้เป็นค่าที่อนุญาต หรือเพิ่มค่าในหน้า Setting' },
    fmt_unknown_bu:  { cat: 'format', sev: 'medium', label: 'BU ไม่อยู่ในรายการที่อนุญาต', fix: 'แก้เป็นค่าที่อนุญาต หรือเพิ่มค่าในหน้า Setting' },
    link_missing:    { cat: 'links', sev: 'medium', label: 'ไม่มีลิงก์ URL', fix: 'ใส่ Hyperlink ที่ช่อง Link' },
    link_email:      { cat: 'links', sev: 'medium', label: 'ลิงก์ผูกกับบุคคล (มี email=)', fix: 'สร้างลิงก์แชร์ใหม่แบบไม่ระบุบุคคล' },
    link_unofficial: { cat: 'links', sev: 'low',    label: 'ลิงก์ไม่ได้อยู่ใน Site ทางการ', fix: 'ย้ายไฟล์ไป Site ทางการ แล้วอัปเดตลิงก์' },
    link_dup:        { cat: 'links', sev: 'low',    label: 'สินค้าเดียวกันใส่ลิงก์ซ้ำ', fix: 'ลบแถวที่ซ้ำ' },
    fresh_stale:     { cat: 'freshness', sev: 'medium', label: 'ไฟล์ไม่ได้อัปเดตนานเกินกำหนด', fix: 'อัปเดตไฟล์ต้นทางแล้วแปลงผ่านหน้า Convert ใหม่' }
};

// ส่วนประกอบของชื่อไฟล์ที่เลือกได้ในตัวประกอบรูปแบบ (หน้า Setting)
const FILENAME_PART_DEFS = {
    type:    { label: 'ประเภท', example: 'EPD' },
    bu:      { label: 'BU', example: 'CGS' },
    product: { label: 'ชื่อสินค้า', example: 'ชื่อสินค้า' },
    exp:     { label: 'Exp+วันที่', example: 'Exp20291231' },
    text:    { label: 'ข้อความคงที่', example: '' }
};

const DEFAULT_SETTINGS = {
    version: 1,
    fileName: {
        parts: [{ key: 'type' }, { key: 'bu' }, { key: 'product' }, { key: 'exp', optional: true }],
        separator: '_',
        extensions: ['pdf'],
        regex: '' // โหมดขั้นสูง: ถ้าใส่ จะใช้ Regex นี้แทนตัวประกอบด้านบน (ใช้ชื่อกลุ่ม type/bu/product/exp/ext ได้)
    },
    allowed: {
        types: ['CFP', 'EPD', 'GrCh', 'Asb', 'CFR', 'SRI', 'Ther', 'VOC', 'Acous'],
        bus: ['CW', 'CGS', 'LS', 'SFG', 'ROOF', 'QCON', 'SCI'],
        // คำนำหน้าชื่อไฟล์ → ประเภทเอกสาร (เช่นไฟล์ GreenChoice_... = ประเภท GrCh)
        prefixMap: { CFP: 'CFP', EPD: 'EPD', GreenChoice: 'GrCh', Asb: 'Asb', CFR: 'CFR', SRI: 'SRI', Ther: 'Ther', VOC: 'VOC', Acous: 'Acous' }
    },
    expiry: { soonDays: 180, requiredFor: ['EPD', 'CFP'] },
    links: { officialSites: ['CBM_CPAC_Products_Documentation'], forbidEmailParam: true },
    freshness: { maxDays: 30 },
    // เอกสารบังคับต่อ BU — ค่าเริ่มต้น = ประเภทที่สินค้าเกินครึ่งหนึ่งของ BU นั้นมีอยู่แล้ว (Link Master 17 พ.ย. 2026)
    completeness: {
        requiredDocs: {
            CGS: ['CFP', 'EPD'], LS: ['CFP'], SFG: ['Asb', 'EPD', 'GrCh'], CW: ['EPD', 'CFP'],
            ROOF: ['CFP', 'GrCh'], QCON: ['CFP', 'GrCh', 'CFR'], SCI: ['VOC']
        },
        expiredCountsAsMissing: true // มีเอกสารแต่หมดอายุทั้งหมด = นับว่ายังขาด
    },
    // การผูก ข้อความ Document ใน Master → ประเภทเอกสาร ที่แก้ในหน้า Setting แต่ยังไม่อยู่ในไฟล์ Link Master บน Drive
    // { ข้อความตัวพิมพ์เล็ก: { label, type, full } } · type '' = ข้ามไว้ก่อน · ลบออกเองเมื่อไฟล์บน Drive ผูกตรงกันแล้ว
    labelMap: {},
    // ชื่อเต็มของประเภทที่เพิ่มเอง (เช่น RC → Recycled Content) — จำไว้แม้ตอนนี้ไม่มีข้อความไหนผูกกับประเภทนั้น
    typeNames: {},
    // สี Tag ที่แก้ในหน้า Setting แต่ยังไม่อยู่ใน Sheet "Doc Types" บน Drive { รหัส: '#rrggbb' }
    typeColors: {},
    rules: Object.fromEntries(Object.entries(HC_RULES).map(([id, r]) => [id, { on: true, sev: r.sev }]))
};

function cloneSettings(s) { return JSON.parse(JSON.stringify(s)); }

// รวมค่าที่บันทึกไว้กับค่าเริ่มต้น (กันกรณีเพิ่มกฎใหม่ในโค้ดแล้วค่าที่บันทึกไว้ไม่มี)
function normalizeSettings(saved) {
    const d = cloneSettings(DEFAULT_SETTINGS);
    if (!saved || typeof saved !== 'object') return d;
    const pick = (obj, def) => (obj && typeof obj === 'object' && !Array.isArray(obj)) ? { ...def, ...obj } : def;
    const s = {
        version: 1,
        fileName: pick(saved.fileName, d.fileName),
        allowed: pick(saved.allowed, d.allowed),
        expiry: pick(saved.expiry, d.expiry),
        links: pick(saved.links, d.links),
        freshness: pick(saved.freshness, d.freshness),
        completeness: pick(saved.completeness, d.completeness),
        labelMap: pick(saved.labelMap, d.labelMap),
        typeNames: pick(saved.typeNames, d.typeNames),
        typeColors: pick(saved.typeColors, d.typeColors),
        rules: d.rules
    };
    Object.keys(d.rules).forEach(id => {
        const r = saved.rules && saved.rules[id];
        if (r) s.rules[id] = { on: r.on !== false, sev: HC_SEVERITY_LABEL[r.sev] ? r.sev : d.rules[id].sev };
    });
    if (!Array.isArray(s.fileName.parts) || !s.fileName.parts.length) s.fileName.parts = d.fileName.parts;
    return s;
}

function loadSavedSettings() {
    try { return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || 'null')); }
    catch (e) { return cloneSettings(DEFAULT_SETTINGS); }
}

let appSettings = loadSavedSettings();

function escRegex(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// แปลงรูปแบบชื่อไฟล์เป็น Regex — ส่วนที่ "ไม่บังคับ" จะครอบรวมตัวคั่นด้านหน้าไว้ด้วย
function buildFileNameRegex(fn) {
    if (fn.regex && fn.regex.trim()) {
        try { return { re: new RegExp(fn.regex.trim(), 'i') }; }
        catch (e) { return { re: null, error: `Regex ไม่ถูกต้อง: ${e.message}` }; }
    }
    const sep = escRegex(fn.separator || '');
    const used = new Set();
    let src = '^';
    fn.parts.forEach((p, i) => {
        let g;
        if (p.key === 'text') g = escRegex(p.text || '');
        else if (used.has(p.key)) return; // ห้ามมีส่วนเดียวกันซ้ำ (ชื่อกลุ่มใน Regex ชนกัน)
        else if (p.key === 'exp') g = 'Exp(?<exp>\\d{8})';
        else g = `(?<${p.key}>.+?)`;
        if (p.key !== 'text') used.add(p.key);
        const piece = (i > 0 ? sep : '') + g;
        src += p.optional ? `(?:${piece})?` : piece;
    });
    src += '\\.(?<ext>[A-Za-z0-9]+)$';
    return { re: new RegExp(src, 'i') };
}

// ข้อความแสดงรูปแบบ เช่น {ประเภท}_{BU}_{ชื่อสินค้า}[_Exp{YYYYMMDD}].pdf
function describeFileNamePattern(fn) {
    if (fn.regex && fn.regex.trim()) return `Regex: ${fn.regex.trim()}`;
    const sep = fn.separator || '';
    const body = fn.parts.map((p, i) => {
        const label = p.key === 'text' ? (p.text || '') : p.key === 'exp' ? 'Exp{YYYYMMDD}' : `{${FILENAME_PART_DEFS[p.key].label}}`;
        const piece = (i > 0 ? sep : '') + label;
        return p.optional ? `[${piece}]` : piece;
    }).join('');
    return `${body}.${(fn.extensions || []).join('|') || '*'}`;
}

function exampleFileName(s) {
    const fn = s.fileName;
    if (fn.regex && fn.regex.trim()) return '';
    return fn.parts.map(p => p.key === 'text' ? (p.text || '') : p.key === 'type'
        ? (Object.keys(s.allowed.prefixMap)[0] || 'EPD') : p.key === 'bu' ? (s.allowed.bus[0] || 'CGS') : FILENAME_PART_DEFS[p.key].example
    ).join(fn.separator || '') + '.' + ((fn.extensions || [])[0] || 'pdf');
}

const ciIncludes = (list, v) => list.some(x => String(x).toLowerCase() === String(v).toLowerCase());
function prefixToType(s, prefix) {
    const k = Object.keys(s.allowed.prefixMap).find(p => p.toLowerCase() === String(prefix).toLowerCase());
    return k ? s.allowed.prefixMap[k] : null;
}

// ตรวจชื่อไฟล์ 1 ชื่อ — คืนผลแยกทีละส่วน (ใช้ทั้งช่องทดสอบในหน้า Setting และหน้า Health Check)
function checkFileName(name, s, compiled) {
    const { re, error } = compiled || buildFileNameRegex(s.fileName);
    const res = { ok: false, matched: false, parts: {}, checks: [] };
    if (!re) { res.checks.push({ label: 'รูปแบบ', ok: false, msg: error }); return res; }
    const m = re.exec(String(name || '').trim());
    if (!m) {
        res.checks.push({ label: 'โครงสร้าง', ok: false, msg: `ไม่ตรงรูปแบบ ${describeFileNamePattern(s.fileName)}` });
        return res;
    }
    res.matched = true;
    const g = m.groups || {};
    res.parts = g;
    if (g.type !== undefined) {
        const t = prefixToType(s, g.type);
        res.checks.push(t
            ? { label: 'ประเภท', ok: true, msg: g.type === t ? g.type : `${g.type} → ${t}` }
            : { label: 'ประเภท', ok: false, msg: `"${g.type}" ไม่อยู่ในรายการคำนำหน้า` });
    }
    if (g.bu !== undefined) {
        res.checks.push(ciIncludes(s.allowed.bus, g.bu)
            ? { label: 'BU', ok: true, msg: g.bu }
            : { label: 'BU', ok: false, msg: `"${g.bu}" ไม่อยู่ในรายการ BU` });
    }
    if (g.product !== undefined) res.checks.push({ label: 'ชื่อสินค้า', ok: !!g.product.trim(), msg: g.product.trim() || 'ว่าง' });
    if (g.exp !== undefined) {
        const d = parseDocExpiry('Exp' + g.exp);
        res.checks.push(d
            ? { label: 'หมดอายุ', ok: true, msg: fmtThaiDate(d) }
            : { label: 'หมดอายุ', ok: false, msg: `วันที่ ${g.exp} ไม่ถูกต้อง` });
    }
    if (g.ext !== undefined) {
        const exts = s.fileName.extensions || [];
        res.checks.push(!exts.length || ciIncludes(exts, g.ext)
            ? { label: 'นามสกุล', ok: true, msg: '.' + g.ext }
            : { label: 'นามสกุล', ok: false, msg: `.${g.ext} ไม่อยู่ในรายการ (${exts.join(', ')})` });
    }
    res.ok = res.checks.every(c => c.ok);
    return res;
}
