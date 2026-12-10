/*
 * linkmaster.js — กติกา Link Master ที่ใช้ร่วมกันระหว่างหน้าเว็บหลัก (index.html) และหน้า Convert
 * (โหลดด้วย <script src="linkmaster.js"> / <script src="../linkmaster.js"> — ต้องโหลดหลัง SheetJS)
 *
 * หลักการ (ระบบคำนวณใหม่ทุกครั้งที่โหลด/รีเฟรช ไม่ต้องสร้างไฟล์ใหม่เอง):
 *   1. "ต้องมี" = ทุกคู่ สินค้า × ประเภทเอกสาร ที่ Master.xlsx ติ๊กไว้ (Mapped = Yes)
 *      ข้อความในคอลัมน์ Document แปลงเป็นประเภทเอกสารด้วย LABEL_TO_TYPE · ข้อความที่ยังไม่มีประเภท → ข้ามไว้ก่อน (ดู Export Admin)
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
    // ข้อความในคอลัมน์ Document ของ Master (ตัวพิมพ์เล็ก) → รหัสประเภทเอกสาร
    const LABEL_TO_TYPE = {
        'epd': 'EPD', 'cfp': 'CFP', 'cfr': 'CFR', 'greenchoice': 'GrCh', 'voc': 'VOC',
        'lead (material for water)': 'PbW', 'lead (paint)': 'PbP', 'asbestos': 'Asb', 'flow rate': 'Flow',
        'thermal (k, r-value)': 'Ther', 'sri, sr': 'SRI', 'sri': 'SRI', 'sr': 'SRI', 'stc': 'Acous'
    };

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
    const keyOf = (product, type) => `${norm(product)}|${typeCode(type).toLowerCase()}`;

    // แยกข้อความ Document เป็นหลายรายการ — แยกด้วยจุลภาคที่ไม่อยู่ในวงเล็บ ("Thermal (k, R-value)" = รายการเดียว)
    function splitDocLabels(text) {
        const t = clean(text);
        if (!t || t === '-') return [];
        if (LABEL_TO_TYPE[t.toLowerCase()]) return [t];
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
    function buildRequired(rawRows) {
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
            splitDocLabels(docText).forEach(label => {
                const type = LABEL_TO_TYPE[label.toLowerCase()] || '';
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
        return { products, req, labels };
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
        const headers = [];
        for (let c = range.s.c; c <= range.e.c; c++) headers.push(str(range.s.r, c).replace(/\s+/g, ' '));
        const col = name => { const i = headers.indexOf(name); return i < 0 ? -1 : range.s.c + i; };
        const C = {};
        HEADERS.forEach(h => { C[h] = col(h); });
        const missingCols = ['Products', 'ประเภทเอกสาร'].filter(h => C[h] < 0);
        if (C['ชื่อไฟล์'] < 0 && C['URL'] < 0) missingCols.push('ชื่อไฟล์ / URL');
        if (missingCols.length) throw new Error(`Sheet "${SHEET}" ไม่มีคอลัมน์ ${missingCols.join(', ')} — ตรวจหัวคอลัมน์แถวแรก`);
        const rows = [];
        for (let r = range.s.r + 1; r <= range.e.r; r++) {
            const g = h => str(r, C[h]);
            const any = HEADERS.some(h => h !== 'สถานะเอกสาร' && h !== 'Key' && g(h));
            if (!any) continue;
            // URL: ข้อความ http ในช่อง URL ก่อน (Excel ไม่เปลี่ยน Hyperlink เดิมเมื่อพิมพ์ทับ) → Hyperlink ในช่อง URL → Hyperlink ที่ชื่อไฟล์
            const urlText = g('URL');
            const url = (isUrl(urlText) ? urlText : '') || link(r, C['URL']) || link(r, C['ชื่อไฟล์']);
            rows.push({
                excelRow: r + 1,
                status: g('สถานะ'), bu: g('BU'), group: g('Product Group'), cat: g('Category'), product: g('Products'),
                rawProduct: rawStr(r, C['Products']), type: typeCode(g('ประเภทเอกสาร')), rawType: g('ประเภทเอกสาร'),
                typeFull: g('ประเภทเอกสาร (เต็ม)'), credits: g('ต้องใช้กับ (Credit)'),
                sku: g('SKU Mat Code'), greenCode: g('Green Cat. Code'), nameTH: g('[TH] Display Name'), nameEN: g('[EN] Display Name'),
                rawNameTH: rawStr(r, C['[TH] Display Name']), file: g('ชื่อไฟล์'), rawFile: rawStr(r, C['ชื่อไฟล์']),
                url, urlText, expiry: dateAt(r, C['วันหมดอายุ']), reason: g('เหตุผลที่ Inactive'), remark: g('หมายเหตุ')
            });
        }
        rows.headers = headers;
        return rows;
    }

    const hasFile = r => !!(r.file || r.url);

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
        const finish = (r, base, req) => {
            const userInactive = /^inactive$/i.test(r.status || '') && !isAutoReason(r.reason);
            const row = {
                bu: base.bu, group: base.group, cat: base.cat, product: base.product,
                type: r.type || (req && req.type), typeFull: TYPE_FULL[r.type] || r.typeFull || r.type,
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
        return { rows: kept.concat(uploadRows), keys: upKeys };
    }

    // ตรวจไฟล์อัปโหลดก่อนบันทึก → errors (บันทึกไม่ได้) / warnings (บันทึกได้ แต่ต้องยืนยัน)
    function validate(uploadRows, driveRows, required) {
        const errors = [], warnings = [];
        const at = r => `แถว ${r.excelRow}`;
        const seen = new Map();
        uploadRows.forEach(r => {
            if (!clean(r.product)) errors.push(`${at(r)}: ช่อง Products ว่าง`);
            if (!clean(r.rawType)) errors.push(`${at(r)}: ช่องประเภทเอกสารว่าง`);
            else if (!TYPE_FULL[r.type]) warnings.push(`${at(r)}: ประเภทเอกสาร "${r.rawType}" ไม่อยู่ในรายการ (${Object.keys(TYPE_FULL).join(', ')})`);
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
        const m = EXP_RE.exec(r.file || '');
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
                ['Sheet อื่น', '"สรุปตาม BU" = เอกสารที่ต้องมี / มีแล้ว / ขาด · "Doc Type Mapping" = ข้อความ Document ใน Master → ประเภทเอกสาร (สีเหลือง = ยังไม่กำหนด ข้ามไว้ก่อน)'],
                ['', '"ต้องตรวจสอบ" = แถวที่มี Link แต่เป็น Inactive อัตโนมัติ (ตรวจว่าชื่อสินค้า / การติ๊กใน Master ถูกต้องไหม)']
            ];
            XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX, info, [30, 120]), 'อ่านก่อน');
        }
        XLSX.utils.book_append_sheet(wb, linkMasterSheet(XLSX, rows, soonDays), SHEET);
        if (opts.admin) {
            const sum = buSummary(rows);
            const tot = sum.reduce((a, s) => { Object.keys(s).forEach(k => { if (k !== 'bu') a[k] = (a[k] || 0) + s[k]; }); return a; }, {});
            const pct = s => s.active ? Math.round(100 * s.have / s.active) + '%' : '-';
            XLSX.utils.book_append_sheet(wb, sheetFrom(XLSX,
                [['BU', 'แถวทั้งหมด', 'Active', 'มีไฟล์แล้ว', 'ยังไม่มี', '% ครบ (ของ Active)', 'Inactive อัตโนมัติ', 'Inactive (ตั้งเอง)']]
                    .concat(sum.map(s => [s.bu, s.rows, s.active, s.have, s.missing, pct(s), s.autoIn, s.userIn]))
                    .concat([['รวม', tot.rows || 0, tot.active || 0, tot.have || 0, tot.missing || 0, pct(tot), tot.autoIn || 0, tot.userIn || 0]]),
                [14, 12, 10, 12, 10, 18, 18, 16]), 'สรุปตาม BU');
            const labels = opts.required ? [...opts.required.labels.values()] : [];
            labels.sort((a, b) => (!!b.type - !!a.type) || b.pairs - a.pairs);
            const dm = sheetFrom(XLSX,
                [['ข้อความในแถว Document (Master)', 'ประเภทเอกสาร', 'ประเภทเอกสาร (เต็ม)', 'จำนวนคู่ สินค้า×Credit ที่ติ๊ก', 'จำนวนสินค้า', 'สถานะ', 'Credit ที่ใช้']]
                    .concat(labels.map(l => [l.label, l.type || '-', l.type ? TYPE_FULL[l.type] : '-', l.pairs, l.products.size,
                        l.type ? 'ใช้แล้ว' : 'ยังไม่กำหนดประเภทเอกสาร — ข้ามไว้ก่อน (ไม่สร้างแถวใน Link Master)', [...l.credits].join('; ')])),
                [34, 14, 40, 22, 12, 50, 80]);
            XLSX.utils.book_append_sheet(wb, dm, 'Doc Type Mapping');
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
        SHEET, HEADERS, TYPE_FULL, LABEL_TO_TYPE, AUTO_PREFIX, AUTO_NOT_IN_MASTER, AUTO_NOT_TICKED,
        isAutoReason, norm, typeCode, keyOf, splitDocLabels, isTicked, hasFile, expiryOf,
        masterRows, buildRequired, readSheet, merge, patch, validate, buildWorkbook
    };
    root.LinkMaster = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
