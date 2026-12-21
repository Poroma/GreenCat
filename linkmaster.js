/*
 * linkmaster.js — กติกา Link Master ที่ใช้ร่วมกันระหว่างหน้าเว็บหลัก (index.html) และหน้า Convert
 * (โหลดด้วย <script src="linkmaster.js"> / <script src="../linkmaster.js"> — ต้องโหลดหลัง SheetJS)
 *
 * หลักการ (ระบบคำนวณใหม่ทุกครั้งที่โหลด/รีเฟรช ไม่ต้องสร้างไฟล์ใหม่เอง):
 *   1. "ต้องมี" = ทุกคู่ สินค้า × ประเภทเอกสาร ที่ Master.xlsx ติ๊กไว้ (Mapped = Yes)
 *      ข้อความในคอลัมน์ Document แปลงเป็นประเภทเอกสารด้วย "การผูก" = LABEL_TO_TYPE (ค่าเริ่มต้นในโค้ด)
 *      ทับด้วย Sheet "Doc Type Mapping" ในไฟล์ Link Master.xlsx (แก้ได้จากหน้า Setting หรือแก้ Sheet เอง → อัปโหลดที่หน้า Convert)
 *      ข้อความที่ยังไม่ผูกประเภท → ข้ามไว้ก่อน
 *   2. BU / Product Group / Category / ชื่อสินค้า ยึดตาม Master เสมอ (Key ของแถว = ชื่อสินค้า + ประเภทเอกสาร)
 *   3. แถวใน Link Master ที่ Master ไม่ได้ติ๊กแล้ว (หรือไม่มีสินค้านั้นใน Master) → Inactive อัตโนมัติ เก็บ Link ไว้ไม่ให้หาย
 *      ถ้ากลับมาติ๊กใหม่ → กลับเป็น Active เอง · Inactive ที่คนตั้งเอง (เหตุผลไม่ได้ขึ้นต้นด้วย "อัตโนมัติ") ระบบไม่เปลี่ยนให้
 *   4. คู่ที่ต้องมีแต่ยังไม่มีแถว → เพิ่มแถว Active ว่าง (= เอกสารที่ยังขาด)
 */
(function (root) {
    'use strict';

    const SHEET = 'Link Master';
    const HEADERS = ['สถานะ', 'BU', 'Product Group', 'Category', 'Products', 'ประเภทเอกสาร', 'ประเภทเอกสาร (เต็ม)',
        'ต้องใช้กับ (Credit)', 'ที่มา', 'อยู่ใน Product Data', 'SKU Mat Code', 'Green Cat. Code',
        '[TH] Display Name', '[EN] Display Name', 'ชื่อไฟล์', 'URL', 'วันหมดอายุ', 'สถานะเอกสาร',
        'เหตุผลที่ Inactive', 'หมายเหตุ', 'Key'];
    const WIDTHS = [11, 10, 16, 16, 42, 10, 24, 34, 10, 12, 18, 12, 30, 24, 44, 40, 12, 14, 30, 22, 50];

    const TYPE_FULL = {
        EPD: 'EPD', CFP: 'CFP', CFR: 'CFR', GrCh: 'SCG GreenChoice',
        VOC: 'VOC Content และ/หรือ VOC Emission', PbW: 'Lead (Water) หรือ NSF', PbP: 'Lead (in Paints)',
        Asb: 'Asbestos', Flow: 'Flow Rate', Ther: 'Thermal Performance (K-Value และ/หรือ R-Value)',
        SRI: 'SRI และ/หรือ SR', Acous: 'Acoustic Performance (STC และ/หรือ NRC)'
    };
    // สี Tag ค่าเริ่มต้น (ทับได้ด้วย Sheet "Doc Types" ในไฟล์ Link Master / หน้า Setting) · ไม่มีสี = เทา
    const TYPE_COLOR = {
        CFP: '#16a34a', EPD: '#2563eb', GrCh: '#0d9488', Asb: '#6b7280', CFR: '#7c3aed',
        SRI: '#ea580c', Ther: '#dc2626', VOC: '#db2777', Acous: '#4f46e5'
    };
    const DEFAULT_COLOR = '#9ca3af';
    // ข้อความในคอลัมน์ Document ของ Master (ตัวพิมพ์เล็ก) → รหัสประเภทเอกสาร
    const LABEL_TO_TYPE = {
        'epd': 'EPD', 'cfp': 'CFP', 'cfr': 'CFR', 'greenchoice': 'GrCh', 'voc': 'VOC',
        'lead (material for water)': 'PbW', 'lead (paint)': 'PbP', 'asbestos': 'Asb', 'flow rate': 'Flow',
        'thermal (k, r-value)': 'Ther', 'sri, sr': 'SRI', 'sri': 'SRI', 'sr': 'SRI', 'stc': 'Acous'
    };

    // ---------- การผูก ข้อความ Document → ประเภทเอกสาร ----------
    // Sheet "Doc Type Mapping" ในไฟล์ Link Master.xlsx: 1 แถว = 1 ข้อความ · ประเภทเอกสารว่าง / "-" = ข้ามไว้ก่อน (ไม่นับ)
    const MAP_SHEET = 'Doc Type Mapping';
    const MAP_COL = { label: 'ข้อความในแถว Document (Master)', type: 'ประเภทเอกสาร', full: 'ประเภทเอกสาร (เต็ม)' };
    const MAP_HEADERS = [MAP_COL.label, MAP_COL.type, MAP_COL.full, 'จำนวนคู่ สินค้า×Credit ที่ติ๊ก', 'จำนวนสินค้า', 'สถานะ', 'Credit ที่ใช้'];
    // Sheet "Doc Types": 1 แถว = 1 ประเภทเอกสาร → ชื่อเต็ม + สี Tag (ใช้ร่วมกันทุกคน)
    const TYPES_SHEET = 'Doc Types';
    const TYPES_COL = { code: 'รหัสประเภทเอกสาร', full: 'ชื่อเต็ม', color: 'สี Tag (#RRGGBB)' };
    const TYPES_HEADERS = [TYPES_COL.code, TYPES_COL.full, TYPES_COL.color, 'ข้อความใน Master ที่ผูกกับประเภทนี้'];
    const HEX_RE = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;
    const normColor = v => {
        const m = HEX_RE.exec(String(v == null ? '' : v).trim());
        if (!m) return '';
        const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
        return '#' + h.toLowerCase();
    };
    function readTypes(XLSX, wb) {
        const sheet = wb && wb.Sheets && wb.Sheets[TYPES_SHEET];
        if (!sheet || !sheet['!ref']) return null;
        const json = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        if (!json.length) return null;
        const head = json[0].map(h => String(h).replace(/\s+/g, ' ').trim());
        const iC = head.indexOf(TYPES_COL.code), iF = head.indexOf(TYPES_COL.full), iK = head.indexOf(TYPES_COL.color);
        if (iC < 0) return null;
        const out = new Map();
        json.slice(1).forEach(r => {
            const code = String(r[iC] == null ? '' : r[iC]).trim();
            if (!code || code === '-') return;
            out.set(code.toLowerCase(), { code, full: iF < 0 ? '' : cleanType(r[iF]), color: iK < 0 ? '' : normColor(r[iK]) });
        });
        return out;
    }
    // ทับชื่อเต็ม / สี ของประเภท (types = Map หรือ Object ของ รหัสตัวพิมพ์เล็ก → { code, full, color }) — ค่าว่าง = ไม่ทับ
    function applyTypes(mapping, types) {
        if (!types) return mapping;
        const list = types instanceof Map ? [...types.values()] : Object.values(types);
        list.forEach(t => {
            if (!t || !t.code) return;
            const code = [...Object.keys(mapping.full), ...Object.keys(mapping.colors)].find(c => c.toLowerCase() === t.code.toLowerCase()) || t.code;
            if (t.full) mapping.full[code] = t.full;
            else if (!mapping.full[code]) mapping.full[code] = code;
            if (t.color) mapping.colors[code] = t.color;
        });
        return mapping;
    }
    const colorOf = (mapping, code) => {
        const k = Object.keys(mapping.colors).find(c => c.toLowerCase() === String(code).toLowerCase());
        return (k && mapping.colors[k]) || DEFAULT_COLOR;
    };

    const cleanType = v => { const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return t === '-' ? '' : t; };

    // อ่าน Sheet "Doc Type Mapping" → Map(ข้อความตัวพิมพ์เล็ก → { label, type, full }) · ไม่มี Sheet / ไม่มีคอลัมน์ → null
    // + Sheet "Doc Types" (ถ้ามี) ติดไปเป็น .types
    function readMapping(XLSX, wb) {
        const labels = readLabelSheet(XLSX, wb), types = readTypes(XLSX, wb);
        if (!labels && !types) return null;
        const out = labels || new Map();
        out.types = types;
        return out;
    }
    function readLabelSheet(XLSX, wb) {
        const sheet = wb && wb.Sheets && wb.Sheets[MAP_SHEET];
        if (!sheet || !sheet['!ref']) return null;
        const json = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        if (!json.length) return null;
        const head = json[0].map(h => String(h).replace(/\s+/g, ' ').trim());
        const iL = head.indexOf(MAP_COL.label), iT = head.indexOf(MAP_COL.type), iF = head.indexOf(MAP_COL.full);
        if (iL < 0 || iT < 0) return null;
        const out = new Map();
        json.slice(1).forEach(r => {
            const label = String(r[iL] == null ? '' : r[iL]).replace(/\s+/g, ' ').trim();
            if (!label) return;
            const type = cleanType(r[iT]);
            const full = iF < 0 ? '' : cleanType(r[iF]);
            out.set(label.toLowerCase(), { label, type: TYPE_FULL[type] ? type : (CODE_BY_ANY_LC(type) || type), full: type ? full : '' });
        });
        return out;
    }

    // การผูกที่ใช้จริง = ค่าเริ่มต้นในโค้ด → ทับด้วยแต่ละชั้นตามลำดับ (เช่น ไฟล์บน Drive → ค่าที่แก้ในหน้า Setting ที่ยังไม่อัปโหลด)
    // ชั้น = Map หรือ Object ของ ข้อความตัวพิมพ์เล็ก → { label, type, full }
    function makeMapping(...layers) {
        const entries = new Map();
        Object.keys(LABEL_TO_TYPE).forEach(lc => entries.set(lc, { label: lc, type: LABEL_TO_TYPE[lc], full: TYPE_FULL[LABEL_TO_TYPE[lc]] || '', src: 'default' }));
        layers.forEach((layer, i) => {
            if (!layer) return;
            const list = layer instanceof Map ? [...layer.entries()] : Object.entries(layer);
            list.forEach(([lc, e]) => {
                if (!e) return;
                const prev = entries.get(lc);
                entries.set(lc, { label: e.label || (prev && prev.label) || lc, type: cleanType(e.type), full: cleanType(e.full), src: i });
            });
        });
        const l2t = {}, full = { ...TYPE_FULL };
        entries.forEach((e, lc) => {
            l2t[lc] = e.type;
            if (e.type && e.full && !TYPE_FULL[e.type]) full[e.type] = e.full;
            if (e.type && !full[e.type]) full[e.type] = e.type;
        });
        const mapping = { entries, l2t, full, colors: { ...TYPE_COLOR }, types: new Set(Object.values(l2t).filter(Boolean)) };
        layers.forEach(layer => { if (layer && layer.types) applyTypes(mapping, layer.types); }); // ชื่อเต็ม / สี จาก Sheet "Doc Types"
        return mapping;
    }
    const mappingSig = m => JSON.stringify([[...m.entries.entries()].map(([lc, e]) => [lc, e.type, e.full]), m.full]);

    // ชื่อเต็ม / สี ที่เปลี่ยน (ใช้แจ้งในหน้า Convert)
    function diffTypes(before, after) {
        const out = [];
        const codes = new Set([...Object.keys(before.full), ...Object.keys(after.full), ...Object.keys(before.colors), ...Object.keys(after.colors)]);
        codes.forEach(c => {
            const f0 = before.full[c] || '', f1 = after.full[c] || '', c0 = colorOf(before, c), c1 = colorOf(after, c);
            if ((f0 && f1 && f0 !== f1) || c0 !== c1) out.push({ code: c, fromFull: f0, toFull: f1, fromColor: c0, toColor: c1 });
        });
        return out;
    }

    // ความต่างของการผูก 2 ชุด (ใช้แจ้งในหน้า Convert)
    function diffMapping(before, after) {
        const out = [];
        const keys = new Set([...before.entries.keys(), ...after.entries.keys()]);
        keys.forEach(lc => {
            const a = before.entries.get(lc), b = after.entries.get(lc);
            const ta = a ? a.type : '', tb = b ? b.type : '';
            if (ta !== tb) out.push({ label: (b || a).label, from: ta, to: tb });
        });
        return out;
    }

    const AUTO_PREFIX = 'อัตโนมัติ';
    const AUTO_NOT_IN_MASTER = 'อัตโนมัติ: ไม่มีสินค้านี้ใน Master';
    const AUTO_NOT_TICKED = 'อัตโนมัติ: Master ไม่ได้ติ๊กเอกสารนี้';
    const isAutoReason = r => { const t = String(r || '').trim(); return t.startsWith(AUTO_PREFIX) || t === 'ไม่อยู่ใน Product Data'; };

    const clean = v => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
    const norm = v => clean(v).toLowerCase();
    const isUrl = v => /^https?:\/\/\S+$/i.test(String(v || '').trim());

    // รหัสประเภทจากค่าในไฟล์ (รับได้ทั้งรหัส และชื่อเต็ม ไม่สนตัวพิมพ์)
    const CODE_BY_ANY = {};
    Object.keys(TYPE_FULL).forEach(c => { CODE_BY_ANY[c.toLowerCase()] = c; CODE_BY_ANY[TYPE_FULL[c].toLowerCase()] = c; });
    const typeCode = v => { const t = clean(v); return CODE_BY_ANY[t.toLowerCase()] || t; };
    function CODE_BY_ANY_LC(t) { return CODE_BY_ANY[String(t).toLowerCase()] || ''; }
    const keyOf = (product, type) => `${norm(product)}|${typeCode(type).toLowerCase()}`;

    // แยกข้อความ Document เป็นหลายรายการ — แยกด้วยจุลภาคที่ไม่อยู่ในวงเล็บ ("Thermal (k, R-value)" = รายการเดียว)
    function splitDocLabels(text, l2t) {
        const t = clean(text);
        if (!t || t === '-') return [];
        if ((l2t || LABEL_TO_TYPE)[t.toLowerCase()]) return [t];
        const out = []; let depth = 0, buf = '';
        for (const ch of t) {
            if (ch === '(') depth++;
            if (ch === ')') depth = Math.max(0, depth - 1);
            if (ch === ',' && depth === 0) { out.push(buf); buf = ''; } else buf += ch;
        }
        out.push(buf);
        return out.map(clean).filter(x => x && x !== '-');
    }

    // Mapped แบบเดียวกับตาราง Main (processData): Yes/1 = ติ๊ก · No/0 = ไม่ติ๊ก · ไม่มีค่า → ดู Certification Mark
    function isTicked(row) {
        const m = row['Mapped'], mark = row['Certification Mark'];
        const ms = clean(m).toLowerCase();
        if (ms === 'yes' || ms === '1') return true;
        if (ms === 'no' || ms === '0') return false;
        if (clean(mark)) return true;
        return !ms && !clean(mark);
    }

    // อ่านแถวดิบของ Master (1 แถว = สินค้า × Credit) → สิ่งที่ "ต้องมี"
    function buildRequired(rawRows, mapping) {
        mapping = mapping || makeMapping();
        const products = new Map();   // norm(ชื่อ) → { bu, group, cat, product }
        const req = new Map();        // keyOf → { bu, group, cat, product, type, credits[] }
        const labels = new Map();     // ข้อความ Document → { label, type, pairs, credits:Set, products:Set }
        (rawRows || []).forEach(row => {
            const product = clean(row['Products']);
            if (!product) return;
            const pk = norm(product);
            if (!products.has(pk)) products.set(pk, { bu: clean(row['BU']), group: clean(row['Product Group']), cat: clean(row['Category']), product });
            const p = products.get(pk);
            const certName = clean(row['Building Certification']);
            const sub = clean(row['Sub Category'] || row['Credit']);
            const docText = row['Document'] !== undefined ? row['Document'] : row['Requirement'];
            if (!certName || !sub || !isTicked(row)) return;
            const credit = `${certName} ${sub.split(' ')[0]}`.trim();
            splitDocLabels(docText, mapping.l2t).forEach(label => {
                const type = mapping.l2t[label.toLowerCase()] || '';
                if (!labels.has(label)) labels.set(label, { label, type, pairs: 0, credits: new Set(), products: new Set() });
                const L = labels.get(label);
                L.pairs++; L.credits.add(credit); L.products.add(p.product);
                if (!type) return; // ยังไม่มีประเภทเอกสาร → ข้ามไว้ก่อน
                const k = keyOf(p.product, type);
                if (!req.has(k)) req.set(k, { bu: p.bu, group: p.group, cat: p.cat, product: p.product, type, credits: [] });
                const r = req.get(k);
                if (!r.credits.includes(credit)) r.credits.push(credit);
            });
        });
        return { products, req, labels, mapping };
    }

    // แถวดิบของ Master.xlsx (Sheet แรก) แบบเดียวกับหน้าเว็บหลัก: หัวคอลัมน์ trim · Category ตัวที่ 2 (ฝั่ง Cert) → CertCategory
    function masterRows(XLSX, wb) {
        const json = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        if (!json.length) return [];
        const headers = json[0].map(h => h ? String(h).trim() : '');
        let cat = 0;
        headers.forEach((h, i) => { if (h === 'Category') { cat++; if (cat > 1 || i > 5) headers[i] = 'CertCategory'; } });
        const out = [];
        for (let i = 1; i < json.length; i++) {
            if (!json[i].some(c => c !== '')) continue;
            const row = {};
            headers.forEach((h, j) => { if (h) row[h] = json[i][j]; });
            out.push(row);
        }
        return out;
    }

    // อ่าน Sheet "Link Master" → แถวดิบ (ไม่ใช้กติกาใดๆ) · หาคอลัมน์จากหัวคอลัมน์แถวแรก
    function readSheet(XLSX, sheet) {
        if (!sheet || !sheet['!ref']) throw new Error(`Sheet "${SHEET}" ว่าง ไม่พบข้อมูล`);
        const range = XLSX.utils.decode_range(sheet['!ref']);
        const cellAt = (r, c) => c < 0 ? null : sheet[XLSX.utils.encode_cell({ r, c })];
        const rawStr = (r, c) => { const cell = cellAt(r, c); return !cell || cell.t === 'e' || cell.v == null ? '' : String(cell.v); };
        const str = (r, c) => rawStr(r, c).trim();
        const link = (r, c) => { const cell = cellAt(r, c); return cell && cell.l && cell.l.Target ? String(cell.l.Target).replace(/&amp;/g, '&').trim() : ''; };
        const dateAt = (r, c) => {
            const cell = cellAt(r, c);
            if (!cell || cell.v == null || cell.v === '') return null;
            if (cell.v instanceof Date) return new Date(cell.v.getFullYear(), cell.v.getMonth(), cell.v.getDate());
            if (typeof cell.v === 'number' && XLSX.SSF) {
                const p = XLSX.SSF.parse_date_code(cell.v);
                return p ? new Date(p.y, p.m - 1, p.d) : null;
            }
            const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(cell.v).trim());
            return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
        };
        // หัวคอลัมน์ของแถว r — รองรับฟอร์ม "SCG Green Products Directory" (Sheet "Link เอกสาร") ด้วย:
        //   "Group Name (Products)*" = Products · คอลัมน์ไม่มีหัวที่อยู่ซ้ายของ "ประเภทเอกสาร*" = รหัสประเภทเอกสาร
        //   (ถ้าไม่มีคอลัมน์นั้น ใช้ชื่อเต็มใน "ประเภทเอกสาร*" แทน — typeCode แปลงเป็นรหัสให้)
        const headersAt = r => {
            const hs = [];
            for (let c = range.s.c; c <= range.e.c; c++) hs.push(str(r, c).replace(/\s+/g, ' '));
            if (!hs.includes('Products')) {
                const i = hs.findIndex(h => /^group name \(products\)/i.test(h));
                if (i >= 0) hs[i] = 'Products';
            }
            if (!hs.includes('ประเภทเอกสาร')) {
                const i = hs.indexOf('ประเภทเอกสาร*');
                if (i > 0 && !hs[i - 1]) hs[i - 1] = 'ประเภทเอกสาร';
                else if (i >= 0) hs[i] = 'ประเภทเอกสาร';
            }
            return hs;
        };
        // แถวหัวคอลัมน์: แถวแรกที่มีทั้ง Products และ ประเภทเอกสาร ใน 10 แถวแรก (ฟอร์ม Directory มีแถว "* ข้อมูลที่จำเป็นต้องกรอก" อยู่บนสุด)
        let headRow = range.s.r, headers = headersAt(headRow);
        for (let r = range.s.r; r <= Math.min(range.s.r + 9, range.e.r); r++) {
            const hs = headersAt(r);
            if (hs.includes('Products') && hs.includes('ประเภทเอกสาร')) { headRow = r; headers = hs; break; }
        }
        const col = name => { const i = headers.indexOf(name); return i < 0 ? -1 : range.s.c + i; };
        const C = {};
        HEADERS.forEach(h => { C[h] = col(h); });
        // ฟอร์ม Directory / Product Mapping ไม่มีคอลัมน์ "ชื่อไฟล์" → ใช้ข้อความในช่อง "Link*" (ชื่อไฟล์ + Hyperlink) ก่อน แล้วค่อย "ชื่อเอกสาร"
        //   (Link เป็นหลัก เพราะคอลัมน์ ชื่อเอกสาร ในไฟล์เดิมบางแถวเลื่อนไม่ตรง)
        const fileCols = C['ชื่อไฟล์'] >= 0 ? [C['ชื่อไฟล์']]
            : [headers.findIndex(h => /^link\b/i.test(h)), headers.indexOf('ชื่อเอกสาร')].filter(i => i >= 0).map(i => range.s.c + i);
        const fileAt = r => { const c = fileCols.find(c => str(r, c)); return c === undefined ? -1 : c; };
        const missingCols = ['Products', 'ประเภทเอกสาร'].filter(h => C[h] < 0);
        if (!fileCols.length && C['URL'] < 0) missingCols.push('ชื่อไฟล์ / URL');
        if (missingCols.length) throw new Error(`Sheet "${SHEET}" ไม่มีคอลัมน์ ${missingCols.join(', ')} — ตรวจหัวคอลัมน์ (แถวแรก หรือแถวหัวตารางใน 10 แถวแรก)`);
        const rows = [];
        for (let r = headRow + 1; r <= range.e.r; r++) {
            const g = h => str(r, C[h]);
            const fc = fileAt(r);
            const any = fc >= 0 || HEADERS.some(h => h !== 'สถานะเอกสาร' && h !== 'Key' && g(h));
            if (!any) continue;
            // URL: ข้อความ http ในช่อง URL ก่อน (Excel ไม่เปลี่ยน Hyperlink เดิมเมื่อพิมพ์ทับ) → Hyperlink ในช่อง URL → Hyperlink ที่ชื่อไฟล์
            const urlText = g('URL');
            const url = (isUrl(urlText) ? urlText : '') || link(r, C['URL']) || fileCols.map(c => link(r, c)).find(Boolean) || '';
            rows.push({
                excelRow: r + 1,
                status: g('สถานะ'), bu: g('BU'), group: g('Product Group'), cat: g('Category'), product: g('Products'),
                rawProduct: rawStr(r, C['Products']), type: typeCode(g('ประเภทเอกสาร')), rawType: g('ประเภทเอกสาร'),
                typeFull: g('ประเภทเอกสาร (เต็ม)'), credits: g('ต้องใช้กับ (Credit)'),
                sku: g('SKU Mat Code'), greenCode: g('Green Cat. Code'), nameTH: g('[TH] Display Name'), nameEN: g('[EN] Display Name'),
                rawNameTH: rawStr(r, C['[TH] Display Name']), file: fc < 0 ? '' : str(r, fc), rawFile: fc < 0 ? '' : rawStr(r, fc),
                url, urlText, expiry: dateAt(r, C['วันหมดอายุ']), reason: g('เหตุผลที่ Inactive'), remark: g('หมายเหตุ')
            });
        }
        rows.headers = headers;
        return rows;
    }

    const hasFile = r => !!(r.file || r.url);
    // ชื่อไฟล์จากท้าย URL (เช่น SharePoint .../CFP_SCG%20Low%20Carbon.pdf?d=...) — ใช้เมื่อแถวไม่มีชื่อไฟล์ · ไม่มีนามสกุลไฟล์ = ''
    function fileFromUrl(url) {
        const m = /\/([^\/?#]+\.[A-Za-z0-9]{2,5})(?:[?#]|$)/.exec(String(url || ''));
        if (!m) return '';
        try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
    }

    // รวม Master (สิ่งที่ต้องมี) + Link Master (Link / สถานะที่คนกรอก) → แถวที่ใช้จริง
    function merge(required, lmRows) {
        const out = [];
        const byKey = new Map();
        (lmRows || []).forEach(r => {
            if (!clean(r.product) || !clean(r.type)) return;
            const k = keyOf(r.product, r.type);
            if (!byKey.has(k)) byKey.set(k, []);
            byKey.get(k).push(r);
        });
        const stats = { notInMaster: 0, notTicked: 0, reactivated: 0, added: 0, droppedBlank: 0 };
        const fullOf = (required.mapping || makeMapping()).full;
        const finish = (r, base, req) => {
            const userInactive = /^inactive$/i.test(r.status || '') && !isAutoReason(r.reason);
            const row = {
                bu: base.bu, group: base.group, cat: base.cat, product: base.product,
                type: (req && req.type) || r.type, typeFull: fullOf[(req && req.type) || r.type] || r.typeFull || r.type,
                credits: req ? req.credits.join('; ') : (r.credits || ''),
                source: req ? 'Mapped' : 'ไม่ Mapped', inPD: req ? 'Yes' : 'No',
                sku: r.sku || '', greenCode: r.greenCode || '', nameTH: r.nameTH || '', nameEN: r.nameEN || '',
                file: r.file || '', url: r.url || '', expiry: r.expiry || null, remark: r.remark || '',
                excelRow: r.excelRow || null, raw: r
            };
            if (userInactive) { row.status = 'Inactive'; row.reason = r.reason || ''; row.auto = false; }
            else if (!req) {
                row.status = 'Inactive'; row.auto = true;
                row.reason = base.inMaster ? AUTO_NOT_TICKED : AUTO_NOT_IN_MASTER;
                stats[base.inMaster ? 'notTicked' : 'notInMaster']++;
            } else {
                row.status = 'Active'; row.reason = ''; row.auto = false;
                if (/^inactive$/i.test(r.status || '')) stats.reactivated++;
            }
            row.key = `${row.bu}|${row.product}|${row.type}`;
            out.push(row);
        };
        byKey.forEach((list, k) => {
            const req = required.req.get(k);
            const p = required.products.get(norm(list[0].product));
            const base = p ? { ...p, inMaster: true } : { bu: clean(list[0].bu), group: clean(list[0].group), cat: clean(list[0].cat), product: clean(list[0].product), inMaster: false };
            const withFile = list.filter(hasFile);
            let keep = withFile.length ? withFile : list.slice(0, 1);
            stats.droppedBlank += list.length - keep.length;
            if (!req && !withFile.length) { stats.droppedBlank += keep.length; return; } // ไม่ต้องมี + ไม่มี Link → ไม่ต้องเก็บ
            keep.forEach(r => finish(r, base, req));
        });
        required.req.forEach((req, k) => {
            if (byKey.has(k)) return;
            stats.added++;
            finish({ type: req.type, status: 'Active' }, { ...required.products.get(norm(req.product)), inMaster: true }, req);
        });
        out.sort((a, b) => a.bu.localeCompare(b.bu) || a.product.localeCompare(b.product, ['th', 'en']) || a.type.localeCompare(b.type) || (a.file || '').localeCompare(b.file || ''));
        stats.rows = out.length;
        stats.active = out.filter(r => r.status === 'Active').length;
        stats.inactive = stats.rows - stats.active;
        stats.withFile = out.filter(r => r.status === 'Active' && hasFile(r)).length;
        stats.missing = out.filter(r => r.status === 'Active' && !hasFile(r)).length;
        return { rows: out, stats };
    }

    // ---------- Upload ใหม่จากหน้า Convert ----------
    // แก้ทีละ Key: Key ที่อยู่ในไฟล์อัปโหลด → แทนแถวของ Key นั้นใน Drive ทั้งหมด · Key ที่ไม่อยู่ → คงของเดิม
    // (Export เฉพาะบาง BU แล้วอัปโหลดกลับ จึงไม่ลบแถวของ BU อื่น)
    function patch(driveRows, uploadRows) {
        const upKeys = new Set(uploadRows.filter(r => clean(r.product) && clean(r.type)).map(r => keyOf(r.product, r.type)));
        const kept = driveRows.filter(r => !upKeys.has(keyOf(r.product, r.type)));
        return { rows: kept.concat(uploadRows.filter(r => clean(r.product))), keys: upKeys }; // แถวไม่มีชื่อสินค้า = ข้าม
    }

    // ตรวจไฟล์อัปโหลดก่อนบันทึก → errors (บันทึกไม่ได้) / warnings (บันทึกได้ แต่ต้องยืนยัน)
    function validate(uploadRows, driveRows, required) {
        const errors = [], warnings = [];
        const at = r => `แถว ${r.excelRow}`;
        const known = Object.keys((required && required.mapping || makeMapping()).full);
        const isKnown = t => known.some(k => k.toLowerCase() === String(t).toLowerCase());
        const seen = new Map();
        uploadRows.forEach(r => {
            // ไม่มีชื่อสินค้า = ผูกกับสินค้าไม่ได้ → เตือน แล้วข้ามแถวนี้ตอนบันทึก (ไม่ตรวจอย่างอื่นของแถวนี้)
            if (!clean(r.product)) { warnings.push(`${at(r)}: ช่อง Products ว่าง → ข้าม ไม่บันทึกแถวนี้${r.file || r.url ? ` (ไฟล์ "${r.file || r.url}")` : ''}`); return; }
            if (!clean(r.rawType)) errors.push(`${at(r)}: ช่องประเภทเอกสารว่าง`);
            else if (!isKnown(r.type)) warnings.push(`${at(r)}: ประเภทเอกสาร "${r.rawType}" ไม่อยู่ในรายการ (${known.join(', ')}) — ถ้าเป็นประเภทใหม่ ให้ผูกใน Sheet "${MAP_SHEET}" ก่อน`);
            if (r.status && !/^(active|inactive)$/i.test(r.status)) errors.push(`${at(r)}: สถานะ "${r.status}" ต้องเป็น Active หรือ Inactive`);
            if (r.urlText && !isUrl(r.urlText) && !r.url) errors.push(`${at(r)}: URL "${r.urlText}" ไม่ใช่ลิงก์ (ต้องขึ้นต้นด้วย http:// หรือ https://)`);
            if (r.url && !isUrl(r.url)) errors.push(`${at(r)}: ลิงก์ "${r.url}" ไม่ถูกต้อง`);
            if (r.file && !r.url) warnings.push(`${at(r)}: มีชื่อไฟล์ "${r.file}" แต่ไม่มีลิงก์ URL`);
            if (/^inactive$/i.test(r.status) && !clean(r.reason)) warnings.push(`${at(r)}: ตั้ง Inactive แต่ไม่ใส่เหตุผลที่ Inactive`);
            if (clean(r.product) && clean(r.type)) {
                const k = keyOf(r.product, r.type);
                if (hasFile(r)) {
                    const dk = `${k}|${r.url || norm(r.file)}`;
                    if (seen.has(dk)) errors.push(`${at(r)}: ซ้ำกับแถว ${seen.get(dk)} (สินค้า + ประเภท + ลิงก์เดียวกัน)`);
                    else seen.set(dk, r.excelRow);
                }
                if (required) {
                    const p = required.products.get(norm(r.product));
                    if (!p) warnings.push(`${at(r)}: ไม่มีสินค้า "${clean(r.product)}" ใน Master → จะเป็น Inactive อัตโนมัติ (ตรวจชื่อสินค้าให้ตรงกับ Master)`);
                    else if (!required.req.has(k) && !/^inactive$/i.test(r.status)) warnings.push(`${at(r)}: Master ไม่ได้ติ๊ก ${r.type} ให้ "${p.product}" → จะเป็น Inactive อัตโนมัติ`);
                    else if (clean(r.bu) && p.bu && norm(r.bu) !== norm(p.bu)) warnings.push(`${at(r)}: BU "${r.bu}" ไม่ตรงกับ Master (${p.bu}) → ใช้ BU ตาม Master`);
                }
            }
        });
        // ลิงก์ที่เคยมีบน Drive แต่หายไปในไฟล์อัปโหลด (เฉพาะ Key ที่อัปโหลดมา)
        const upKeys = new Map();
        uploadRows.forEach(r => {
            if (!clean(r.product) || !clean(r.type)) return;
            const k = keyOf(r.product, r.type);
            if (!upKeys.has(k)) upKeys.set(k, new Set());
            if (r.url) upKeys.get(k).add(r.url);
            if (r.file) upKeys.get(k).add(norm(r.file));
        });
        const removed = [], added = [];
        const driveLinks = new Map();
        (driveRows || []).forEach(r => {
            const k = keyOf(r.product, r.type);
            if (!driveLinks.has(k)) driveLinks.set(k, new Set());
            if (r.url) driveLinks.get(k).add(r.url);
            if (r.file) driveLinks.get(k).add(norm(r.file));
            if (!upKeys.has(k) || !hasFile(r)) return;
            const s = upKeys.get(k);
            if (!(r.url && s.has(r.url)) && !(r.file && s.has(norm(r.file)))) removed.push(r);
        });
        uploadRows.forEach(r => {
            if (!hasFile(r) || !clean(r.product) || !clean(r.type)) return;
            const s = driveLinks.get(keyOf(r.product, r.type));
            if (!s || !((r.url && s.has(r.url)) || (r.file && s.has(norm(r.file))))) added.push(r);
        });
        removed.forEach(r => warnings.push(`ลิงก์จะถูกลบ: ${clean(r.product)} · ${r.type} · ${r.file || r.url}`));
        return { errors, warnings, removed, added, keys: upKeys.size };
    }

    // ---------- สร้างไฟล์ Excel ----------
    const EXP_RE = /Exp(\d{4})(\d{2})(\d{2})/i;
    function expiryOf(r) {
        const m = EXP_RE.exec(r.file || fileFromUrl(r.url));
        if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); if (d.getMonth() === +m[2] - 1) return d; }
        return r.expiry || null;
    }
    function docStatus(r, today, soonDays) {
        if (r.status === 'Inactive') return 'ไม่ต้องใช้';
        if (!hasFile(r)) return 'ยังไม่มี';
        const e = expiryOf(r);
        if (!e) return 'มีแล้ว';
        const days = (e - today) / 86400000;
        return days < 0 ? 'หมดอายุ' : (days <= soonDays ? 'ใกล้หมดอายุ' : 'มีแล้ว');
    }

    function linkMasterSheet(XLSX, rows, soonDays) {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const aoa = [HEADERS].concat(rows.map(r => [
            r.status, r.bu, r.group, r.cat, r.product, r.type, r.typeFull, r.credits, r.source, r.inPD,
            r.sku, r.greenCode, r.nameTH, r.nameEN, r.file, r.url, expiryOf(r), docStatus(r, today, soonDays),
            r.reason, r.remark, r.key
        ]));
        const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
        ws['!cols'] = WIDTHS.map(w => ({ wch: w }));
        ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: HEADERS.length - 1 } }) };
        rows.forEach((r, i) => {
            const rr = i + 2;
            if (r.url) {
                ['O', 'P'].forEach(c => { const cell = ws[`${c}${rr}`]; if (cell) cell.l = { Target: r.url }; });
            }
            const q = ws[`Q${rr}`]; if (q && q.v) q.z = 'dd/mm/yyyy';
            // สถานะเอกสาร = สูตร Excel (คำนวณใหม่เองเมื่อแก้ไฟล์) — ค่าที่เห็นตอนเปิดครั้งแรกคำนวณจากวันนี้
            const s = ws[`R${rr}`];
            if (s) s.f = `IF(A${rr}="Inactive","ไม่ต้องใช้",IF(AND(O${rr}="",P${rr}=""),"ยังไม่มี",IF(Q${rr}="","มีแล้ว",IF(Q${rr}<TODAY(),"หมดอายุ",IF(Q${rr}-TODAY()<=${soonDays},"ใกล้หมดอายุ","มีแล้ว")))))`;
        });
        return ws;
    }

    // Sheet "Doc Type Mapping" (มีทั้ง Export และ Export Admin): ข้อความทุกตัวที่ Master ใช้ + ทุกตัวที่ผูกไว้ (แม้ Master ไม่ใช้แล้ว)
    // ยังไม่ผูกขึ้นก่อน → ผูกแล้ว (มากไปน้อย) · คนแก้คอลัมน์ ประเภทเอกสาร / ประเภทเอกสาร (เต็ม) แล้วอัปโหลดที่หน้า Convert ได้
    function mappingSheet(XLSX, required) {
        const mapping = required.mapping || makeMapping();
        const rows = new Map();
        required.labels.forEach(l => rows.set(l.label.toLowerCase(), { label: l.label, pairs: l.pairs, products: l.products.size, credits: [...l.credits].join('; ') }));
        mapping.entries.forEach((e, lc) => { if (!rows.has(lc) && e.src !== 'default') rows.set(lc, { label: e.label, pairs: 0, products: 0, credits: '' }); });
        const list = [...rows.entries()].map(([lc, r]) => {
            const e = mapping.entries.get(lc);
            const type = (e && e.type) || '';
            return { ...r, type, full: type ? mapping.full[type] || type : '' };
        });
        list.sort((a, b) => (!!a.type - !!b.type) || b.pairs - a.pairs || a.label.localeCompare(b.label));
        const status = r => !r.type ? 'ยังไม่ผูก — ข้ามไว้ก่อน (ไม่นับ)' : r.pairs ? 'ใช้แล้ว' : 'ผูกไว้ แต่ Master ยังไม่ใช้ข้อความนี้';
        const ws = sheetFrom(XLSX, [MAP_HEADERS].concat(list.map(r => [r.label, r.type || '-', r.full || '-', r.pairs, r.products, status(r), r.credits])),
            [34, 14, 40, 22, 12, 40, 80]);
        ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: list.length, c: MAP_HEADERS.length - 1 } }) };
        return ws;
    }

    // Sheet "Doc Types": ทุกประเภทที่รู้จัก (ค่าเริ่มต้น + ที่ผูกไว้ + extraTypes เช่นประเภทที่เพิ่มในหน้า Setting) → ชื่อเต็ม + สี
    function typesSheet(XLSX, mapping, extraTypes) {
        const codes = [];
        const add = c => { if (c && !codes.some(x => x.toLowerCase() === String(c).toLowerCase())) codes.push(String(c)); };
        Object.keys(TYPE_FULL).forEach(add);
        Object.keys(mapping.full).forEach(add);
        Object.keys(mapping.colors).forEach(add);
        (extraTypes || []).forEach(add);
        const labelsOf = c => [...mapping.entries.values()].filter(e => e.type && e.type.toLowerCase() === c.toLowerCase()).map(e => e.label).join(', ');
        const ws = sheetFrom(XLSX, [TYPES_HEADERS].concat(codes.map(c => [c, mapping.full[c] || c, colorOf(mapping, c), labelsOf(c)])), [18, 44, 18, 60]);
        return ws;
    }

    const sheetFrom = (XLSX, aoa, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }); if (widths) ws['!cols'] = widths.map(w => ({ wch: w })); return ws; };

    function buSummary(rows) {
        const m = new Map();
        rows.forEach(r => {
            if (!m.has(r.bu)) m.set(r.bu, { bu: r.bu, rows: 0, active: 0, have: 0, missing: 0, autoIn: 0, userIn: 0 });
            const s = m.get(r.bu); s.rows++;
            if (r.status === 'Active') { s.active++; if (hasFile(r)) s.have++; else s.missing++; }
            else if (r.auto) s.autoIn++; else s.userIn++;
        });
        return [...m.values()].sort((a, b) => a.bu.localeCompare(b.bu));
    }

    // opts: { admin, required, meta: { masterTime, linkTime, user }, soonDays }
    //   Export = Sheet "Link Master" อย่างเดียว · Export Admin = + อ่านก่อน / สรุปตาม BU / Doc Type Mapping / ต้องตรวจสอบ
    function buildWorkbook(XLSX, rows, opts) {
        opts = opts || {};
        const soonDays = opts.soonDays || 90;
        const wb = XLSX.utils.book_new();
        const meta = opts.meta || {};
        const fmt = t => t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
        if (opts.admin) {
            const info = [
                ['Link Master — รายการเอกสารของสินค้า', ''],
                ['สร้างเมื่อ', fmt(Date.now())],
                ['Master.xlsx (ข้อมูล ณ)', fmt(meta.masterTime)],
                ['Link Master บน Drive (ข้อมูล ณ)', fmt(meta.linkTime)],
                ['', ''],
                ['หลักการ', 'ระบบรวม Master.xlsx กับ Link Master ใหม่ทุกครั้งที่เปิดเว็บ / กดรีเฟรช: ทุกคู่ สินค้า × ประเภทเอกสาร ที่ Master ติ๊ก (Mapped = Yes) ต้องมี 1 แถวขึ้นไป'],
                ['', 'BU / Product Group / Category / ชื่อสินค้า ยึดตาม Master เสมอ · Key ของแถว = ชื่อสินค้า + ประเภทเอกสาร'],
                ['สถานะ', 'Active = ต้องใช้ · Inactive = ไม่ต้องใช้ (ไม่นับว่าขาด ไม่แสดงใน Pop-up / Document)'],
                ['', `Inactive อัตโนมัติ = เหตุผลขึ้นต้นด้วย "${AUTO_PREFIX}" — Master ไม่ได้ติ๊กแล้ว หรือไม่มีสินค้านี้ใน Master · Link ถูกเก็บไว้ และกลับเป็น Active เองเมื่อกลับมาติ๊ก`],
                ['', 'Inactive ที่ตั้งเอง (ใส่เหตุผลอื่น) ระบบจะไม่เปลี่ยนกลับให้'],
                ['ที่มา / อยู่ใน Product Data', 'Mapped + Yes = Master ติ๊กอยู่ · ไม่ Mapped + No = Master ไม่ได้ติ๊ก (Inactive อัตโนมัติ)'],
                ['แก้ Link', 'แก้ชื่อไฟล์ / URL / สถานะ / เหตุผล ใน Sheet "Link Master" แล้วอัปโหลดที่หน้า Convert → โหมด Link Master (ระบบตรวจก่อนบันทึก)'],
                ['', 'แก้เฉพาะบางแถว / บาง BU ได้ — ระบบแทนที่เฉพาะคู่ สินค้า × ประเภท ที่อยู่ในไฟล์ คู่อื่นบน Drive คงเดิม'],
                ['', 'ถ้าคู่ไหนมีหลายไฟล์ ให้ใส่หลายแถว (สินค้า + ประเภทเดียวกัน) · ลบแถวของคู่นั้นออกทั้งหมด = ไม่แก้คู่นั้น'],
                ['สถานะเอกสาร', `สูตร Excel: ไม่ต้องใช้ / ยังไม่มี / หมดอายุ / ใกล้หมดอายุ (≤ ${soonDays} วัน) / มีแล้ว — วันหมดอายุอ่านจาก "Exp YYYYMMDD" ในชื่อไฟล์ก่อน`],
                ['', ''],
                ['Sheet อื่น', '"สรุปตาม BU" = เอกสารที่ต้องมี / มีแล้ว / ขาด'],
                ['', '"Doc Type Mapping" = ข้อความ Document ใน Master → ประเภทเอกสาร · ประเภทเอกสาร "-" = ยังไม่ผูก ข้ามไว้ก่อน · แก้ได้ (เช่นใส่ Reg) แล้วอัปโหลดที่หน้า Convert → ทุกคนใช้การผูกใหม่'],
                ['', '"Doc Types" = ชื่อเต็ม และสี Tag ของแต่ละประเภท (#RRGGBB เช่น #16a34a) · แก้แล้วอัปโหลดที่หน้า Convert'],
                ['', '"ต้องตรวจสอบ" = แถวที่มี Link แต่เป็น Inactive อัตโนมัติ (ตรวจว่าชื่อสินค้า / การติ๊กใน Master ถูกต้องไหม)']
            ];
            XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, info, [30, 120]), 'อ่านก่อน');
        }
        XLSX.utils.book_append_sheet(wb, linkMasterSheet(XLSX, rows, soonDays), SHEET);
        if (opts.required) {
            XLSX.utils.book_append_sheet(wb, mappingSheet(XLSX, opts.required), MAP_SHEET);
            XLSX.utils.book_append_sheet(wb, typesSheet(XLSX, opts.required.mapping || makeMapping(), opts.extraTypes), TYPES_SHEET);
        }
        if (opts.admin) {
            const sum = buSummary(rows);
            const tot = sum.reduce((a, s) => { Object.keys(s).forEach(k => { if (k !== 'bu') a[k] = (a[k] || 0) + s[k]; }); return a; }, {});
            const pct = s => s.active ? Math.round(100 * s.have / s.active) + '%' : '-';
            XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX,
                [['BU', 'แถวทั้งหมด', 'Active', 'มีไฟล์แล้ว', 'ยังไม่มี', '% ครบ (ของ Active)', 'Inactive อัตโนมัติ', 'Inactive (ตั้งเอง)']]
                    .concat(sum.map(s => [s.bu, s.rows, s.active, s.have, s.missing, pct(s), s.autoIn, s.userIn]))
                    .concat([['รวม', tot.rows || 0, tot.active || 0, tot.have || 0, tot.missing || 0, pct(tot), tot.autoIn || 0, tot.userIn || 0]]),
                [14, 12, 10, 12, 10, 18, 18, 16]), 'สรุปตาม BU');
            const chk = rows.filter(r => r.status === 'Inactive' && r.auto && hasFile(r));
            XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX,
                [['BU', 'Products', 'ประเภทเอกสาร', 'ชื่อไฟล์', 'URL', 'สาเหตุ', 'ควรทำ']]
                    .concat(chk.map(r => [r.bu, r.product, r.type, r.file, r.url, r.reason,
                        r.reason === AUTO_NOT_IN_MASTER ? 'แก้ชื่อสินค้าให้ตรงกับ Master หรือเพิ่มสินค้าใน Master · ถ้าเลิกใช้แล้วปล่อยไว้ได้' : 'ติ๊กใน Master ถ้ายังต้องใช้ · ถ้าไม่ต้องใช้ปล่อยไว้ได้'])),
                [12, 42, 12, 50, 50, 36, 60]), 'ต้องตรวจสอบ');
        }
        return wb;
    }

    const api = {
        SHEET, HEADERS, TYPE_FULL, TYPE_COLOR, DEFAULT_COLOR, LABEL_TO_TYPE, MAP_SHEET, TYPES_SHEET, readMapping, makeMapping, mappingSig, diffMapping,
        applyTypes, colorOf, normColor, diffTypes, AUTO_PREFIX, AUTO_NOT_IN_MASTER, AUTO_NOT_TICKED,
        isAutoReason, norm, typeCode, keyOf, splitDocLabels, isTicked, hasFile, fileFromUrl, expiryOf,
        masterRows, buildRequired, readSheet, merge, patch, validate, buildWorkbook
    };
    root.LinkMaster = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
