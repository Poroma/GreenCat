// GreenCat — หน้า Document: โหลด Link Master, การ์ด / Matrix / รายการ, Export และ Export Admin
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// หน้า DOCUMENT — รายการเอกสารของสินค้า จากไฟล์ "Linked Master.xlsx" (สร้างที่หน้า Convert โหมด Linked Master)
// แหล่งข้อมูล: 1) Google Drive (ถ้าตั้ง LINKED_DRIVE_FILE_ID แล้ว)  2) ไฟล์จากเครื่อง (ปุ่ม "เปิดไฟล์จากเครื่อง")
//             3) ข้อมูลตัวอย่าง (Mock) ถ้ายังไม่มีข้อ 1 — ข้อมูล Mock เป็นชื่อสมมติทั้งหมด ไม่มีลิงก์จริง
// มี 3 ไอเดียการแสดงผลให้เลือกดู: การ์ดสินค้า / Matrix ความครบถ้วน / รายการเอกสาร + วันหมดอายุ
// ============================================================================
// จำนวนวันที่ถือว่า "ใกล้หมดอายุ" ตั้งได้ที่หน้า Setting (ค่าเริ่มต้น 180 วัน)
function docSoonDays() { return appSettings.expiry.soonDays; }
const DOC_STATUS_LABEL = { expired: 'หมดอายุ', soon: 'ใกล้หมดอายุ', ok: 'ยังไม่หมดอายุ', none: 'ไม่ระบุวันหมดอายุ' };
const DOC_STATUS_RANK = { expired: 0, soon: 1, ok: 2, none: 3 }; // ใช้เรียง/เลือกสถานะที่แย่ที่สุดในกลุ่ม

const docState = { loaded: false, loading: false, docs: [], source: { kind: 'mock', label: '' }, view: 'cards', focus: null };

const elDocPage = document.getElementById('document-page');
const elDocSource = document.getElementById('doc-source');
const elDocSearch = document.getElementById('doc-search');
const elDocFilterBu = document.getElementById('doc-filter-bu');
const elDocFilterType = document.getElementById('doc-filter-type');
const elDocKpis = document.getElementById('doc-kpis');
const elDocFocus = document.getElementById('doc-focus');
const elDocView = document.getElementById('doc-view');
const elDocFileInput = document.getElementById('doc-file-input');

function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
// สี Tag ประเภทเอกสาร: ค่าเริ่มต้น (linkmaster.js) → Sheet "Doc Types" ในไฟล์ Link Master → ที่แก้ในหน้า Setting (ยังไม่อัปโหลด)
let typeColorCache = null; // ล้างเมื่อโหลดไฟล์ใหม่ / บันทึก Setting
function docTypeColor(code) {
    if (!typeColorCache) {
        const m = LinkMaster.applyTypes(LinkMaster.makeMapping(docState.lmFileMap), lmLocalTypes());
        typeColorCache = {};
        Object.keys(m.colors).forEach(c => { typeColorCache[c.toLowerCase()] = m.colors[c]; });
    }
    return typeColorCache[String(code).toLowerCase()] || LinkMaster.DEFAULT_COLOR;
}
function fmtThaiDate(d) { return d ? d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'; }

// ชื่อไฟล์เอกสารส่วนใหญ่มีวันหมดอายุฝังอยู่ เช่น "EPD_..._Exp20290806.pdf" → 6 ส.ค. 2029
function parseDocExpiry(name) {
    const m = /Exp(\d{4})(\d{2})(\d{2})/i.exec(name || '');
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 ? d : null;
}

// สถานะวันหมดอายุ — จำนวนวัน "ใกล้หมดอายุ" มาจากหน้า Setting (คำนวณใหม่ได้เมื่อเปลี่ยนค่า ดู refreshDocStatuses)
function docStatusOf(d) {
    if (/หมดอายุ/.test(d.remark || '')) return 'expired';
    if (!d.expiry) return 'none';
    const days = (d.expiry - startOfToday()) / 86400000;
    return days < 0 ? 'expired' : (days <= docSoonDays() ? 'soon' : 'ok');
}
function refreshDocStatuses() { docState.docs.forEach(d => { d.status = docStatusOf(d); }); }

function makeDoc(f) {
    const docName = String(f.docName || '').trim();
    const expiry = parseDocExpiry(docName);
    const status = docStatusOf({ remark: f.remark, expiry });
    const url = /^https?:\/\//i.test(f.url || '') ? f.url : '';
    const typeCode = f.typeCode || f.typeFull || 'อื่นๆ';
    return {
        typeCode, typeFull: f.typeFull || typeCode,
        bu: f.bu || '-', group: f.group, sku: f.sku || '', greenCode: f.greenCode || '',
        nameTH: f.nameTH || '', nameEN: f.nameEN || '', remark: f.remark || '',
        docName, url, expiry, status,
        pkey: `${f.bu || '-'}||${f.group}`,
        // ค่าดิบก่อน trim + เลขแถวใน Excel — ใช้ตรวจวรรคเกิน/ชี้ตำแหน่งที่ต้องแก้ในหน้า Health Check
        row: f.row || null,
        rawTypeCode: f.typeCode || '',
        raw: f.raw || { docName: f.docName || '', group: f.group || '', nameTH: f.nameTH || '' }
    };
}

// อ่านไฟล์ Linked Master (หรือ Product Mapping.xlsx ซึ่ง Format เดียวกัน) — หาคอลัมน์จากหัวคอลัมน์ ไม่ยึดตำแหน่ง
function parseLinkedMasterBuffer(buffer) {
    const wb = XLSX.read(buffer, { type: 'array' });
    if (wb.Sheets['Link Master']) return parseLinkMasterV2(wb.Sheets['Link Master'], LinkMaster.readMapping(XLSX, wb));
    const sheet = wb.Sheets['Link เอกสาร'] || wb.Sheets[wb.SheetNames[0]];
    if (!sheet || !sheet['!ref']) throw new Error('ไฟล์ว่าง ไม่พบข้อมูล');
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const val = (r, c) => {
        const cell = sheet[XLSX.utils.encode_cell({ r, c })];
        if (!cell || cell.t === 'e' || cell.v === undefined || cell.v === null) return null;
        return cell.v;
    };
    const headers = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
        const v = val(range.s.r, c);
        headers.push(v === null ? '' : String(v).replace(/\r\n/g, '\n').trim());
    }
    const col = pred => { const i = headers.findIndex(pred); return i < 0 ? -1 : range.s.c + i; };
    const C = {
        typeCode: col(h => h === 'ประเภทเอกสาร'), typeFull: col(h => h === 'ประเภทเอกสาร*'),
        bu: col(h => h.startsWith('BUs')), group: col(h => h.startsWith('Group Name')),
        sku: col(h => h.startsWith('SKU')), greenCode: col(h => h.startsWith('Green Cat')),
        nameTH: col(h => h.startsWith('[TH]')), nameEN: col(h => h.startsWith('[EN]')),
        link: col(h => h.startsWith('Link')), docName: col(h => h === 'ชื่อเอกสาร'),
        url: col(h => h === 'URL'), remark: col(h => h === 'Column11')
    };
    if (C.group < 0 || (C.link < 0 && C.docName < 0)) {
        throw new Error('ไม่พบคอลัมน์ "Group Name (Products)" หรือ "Link" — ไฟล์นี้ยังไม่ใช่รูปแบบ Linked Master (ให้แปลงผ่านหน้า Convert โหมด Linked Master ก่อน)');
    }
    const str = (r, c) => { if (c < 0) return ''; const v = val(r, c); return v === null ? '' : String(v).trim(); };
    const rawStr = (r, c) => { if (c < 0) return ''; const v = val(r, c); return v === null ? '' : String(v); };
    const docs = [];
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
        const group = str(r, C.group);
        const docName = str(r, C.link) || str(r, C.docName); // ใช้ Link เป็นหลัก (คอลัมน์ ชื่อเอกสาร ในไฟล์เดิมบางแถวเลื่อนไม่ตรง)
        if (!group || !docName) continue;
        let url = str(r, C.url);
        if (!url && C.link >= 0) {
            const cell = sheet[XLSX.utils.encode_cell({ r, c: C.link })];
            if (cell && cell.l && cell.l.Target) url = String(cell.l.Target).replace(/&amp;/g, '&');
        }
        if (!url && /^https?:\/\//i.test(docName)) url = docName;
        docs.push(makeDoc({
            typeCode: str(r, C.typeCode), typeFull: str(r, C.typeFull), bu: str(r, C.bu), group,
            sku: str(r, C.sku), greenCode: str(r, C.greenCode), nameTH: str(r, C.nameTH), nameEN: str(r, C.nameEN),
            remark: str(r, C.remark), docName, url,
            row: r + 1,
            raw: { docName: rawStr(r, C.link) || rawStr(r, C.docName), group: rawStr(r, C.group), nameTH: rawStr(r, C.nameTH) }
        }));
    }
    return docs;
}

// Link Master รูปแบบใหม่ (Sheet "Link Master"): อ่านแถวดิบ แล้วรวมกับ Master ทุกครั้งที่โหลด (กติกาอยู่ใน linkmaster.js)
//   - BU / ชื่อสินค้า ยึดตาม Master · คู่ สินค้า × ประเภท ที่ Master ติ๊กแต่ยังไม่มีแถว → นับเป็น "ยังไม่มี"
//   - Master ไม่ได้ติ๊กแล้ว / ไม่มีสินค้าใน Master → Inactive อัตโนมัติ (ไม่แสดง แต่ Link ยังอยู่ในไฟล์)
//   - เอกสารที่แสดง = แถว Active ที่มีชื่อไฟล์หรือ URL
function parseLinkMasterV2(sheet, fileMap) {
    return docsFromLinkMaster(LinkMaster.readSheet(XLSX, sheet), fileMap);
}

// การผูก ข้อความ Document → ประเภทเอกสาร ที่ใช้จริง = ค่าเริ่มต้นในโค้ด → Sheet "Doc Type Mapping" ในไฟล์ → ที่แก้ในหน้า Setting (ยังไม่อัปโหลด)
function lmMapping(fileMap, labelMap, settings) {
    return LinkMaster.applyTypes(LinkMaster.makeMapping(fileMap, labelMap === undefined ? (appSettings.labelMap || {}) : labelMap), lmLocalTypes(settings));
}
// ชื่อเต็ม / สี ที่แก้ในหน้า Setting (ยังไม่อัปโหลด) → { รหัสตัวพิมพ์เล็ก: { code, full, color } }
function lmLocalTypes(settings) {
    const s = settings || appSettings, out = {};
    const put = (code, k, v) => { const lc = code.toLowerCase(); out[lc] = out[lc] || { code, full: '', color: '' }; out[lc][k] = v; };
    Object.entries(s.typeNames || {}).forEach(([c, v]) => put(c, 'full', v));
    Object.entries(s.typeColors || {}).forEach(([c, v]) => put(c, 'color', v));
    return out;
}
// ประเภทที่ควรอยู่ใน Sheet "Doc Types" ตอน Export แม้ยังไม่มีข้อความไหนผูก (เช่น RC ที่เพิ่มในหน้า Setting)
function lmExtraTypes() {
    return [...appSettings.allowed.types, ...Object.keys(appSettings.typeNames || {}), ...Object.keys(appSettings.typeColors || {})];
}
// ที่แก้ในหน้า Setting และไฟล์บน Drive ผูกตรงกันแล้ว (อัปโหลดผ่านหน้า Convert แล้ว) → ไม่ต้องจำไว้อีก
function lmPruneLabelMap(fileMap) {
    const lm = appSettings.labelMap || {};
    const base = LinkMaster.makeMapping(fileMap).entries;
    const done = Object.keys(lm).filter(lc => {
        const b = base.get(lc), e = lm[lc];
        return b && (b.type || '') === (e.type || '') && (!e.type || !e.full || (b.full || '') === e.full);
    });
    // ชื่อเต็ม / สี ที่ไฟล์บน Drive ตรงกันแล้ว
    const fileTypes = fileMap.types || new Map();
    const doneTypes = [];
    [['typeNames', 'full'], ['typeColors', 'color']].forEach(([key, field]) => Object.keys(appSettings[key] || {}).forEach(code => {
        const t = fileTypes.get(code.toLowerCase());
        const v = appSettings[key][code];
        if (t && (field === 'color' ? LinkMaster.normColor(t.color) === LinkMaster.normColor(v) : t.full === v)) doneTypes.push([key, code]);
    }));
    if (!done.length && !doneTypes.length) return;
    done.forEach(lc => { delete appSettings.labelMap[lc]; if (!stDirty && stDraft && stDraft.labelMap) delete stDraft.labelMap[lc]; });
    doneTypes.forEach(([key, code]) => { delete appSettings[key][code]; if (!stDirty && stDraft && stDraft[key]) delete stDraft[key][code]; });
    typeColorCache = null;
    try { localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings)); } catch (e) { /* storage ปิดอยู่ */ }
}

function lmRequired(fileMap) {
    if (!masterRawRows || !masterRawRows.length) return null;
    const mapping = lmMapping(fileMap === undefined ? docState.lmFileMap : fileMap);
    const sig = LinkMaster.mappingSig(mapping);
    if (!lmRequiredCache || lmRequiredCache.src !== masterRawRows || lmRequiredCache.sig !== sig)
        lmRequiredCache = { src: masterRawRows, sig, req: LinkMaster.buildRequired(masterRawRows, mapping) };
    return lmRequiredCache.req;
}
// ประเภทที่ผูกไว้กับข้อความใน Master (เช่น Reg ที่เพิ่มเอง) ถือเป็นประเภทที่รู้จัก — ไม่แจ้ง "ประเภทไม่อยู่ในรายการ"
function lmKnownType(t) {
    const req = docState.lm && docState.lm.required;
    return !!(req && req.mapping && [...req.mapping.types].some(x => x.toLowerCase() === String(t).toLowerCase()));
}
// แถวดิบของ Link Master → รวมกับ Master (ถ้าโหลดแล้ว) → เอกสาร · Master ยังไม่โหลด = ใช้สถานะในไฟล์ไปก่อน แล้วรวมใหม่ใน refreshDocScope()
function docsFromLinkMaster(lmRows, fileMap) {
    if (fileMap) lmPruneLabelMap(fileMap);
    const required = lmRequired(fileMap || null);
    const lm = required ? LinkMaster.merge(required, lmRows) : lmAsIs(lmRows);
    lm.merged = !!required;
    lm.required = required;
    const docs = [];
    lm.rows.forEach(r => {
        if (r.status !== 'Active' || !LinkMaster.hasFile(r)) return;
        const raw = r.raw || {};
        docs.push(makeDoc({
            typeCode: r.type, typeFull: r.typeFull, bu: r.bu, group: r.product,
            sku: r.sku, greenCode: r.greenCode, nameTH: r.nameTH, nameEN: r.nameEN,
            remark: r.remark, docName: r.file || LinkMaster.fileFromUrl(r.url) || r.url, url: r.url, // ไม่มีชื่อไฟล์ → ชื่อจากท้าย URL row: r.excelRow,
            raw: { docName: raw.rawFile || r.url || '', group: raw.rawProduct || r.product, nameTH: raw.rawNameTH || r.nameTH || '' }
        }));
    });
    const s = lm.stats;
    docs.meta = { format: 'v2', merged: lm.merged, rows: s.rows, active: s.active, inactive: s.inactive, missing: s.missing };
    docs.lm = lm;
    docs.lmRows = lmRows;
    docs.lmFileMap = fileMap || null;
    return docs;
}
function lmAsIs(lmRows) {
    const rows = lmRows.filter(r => r.product && r.type).map(r => ({
        ...r, status: /^inactive$/i.test(r.status) ? 'Inactive' : 'Active', typeFull: LinkMaster.TYPE_FULL[r.type] || r.typeFull || r.type,
        source: '', inPD: '', auto: LinkMaster.isAutoReason(r.reason), key: `${r.bu}|${r.product}|${r.type}`, raw: r
    }));
    const active = rows.filter(r => r.status === 'Active');
    return { rows, stats: { rows: rows.length, active: active.length, inactive: rows.length - active.length, missing: active.filter(r => !LinkMaster.hasFile(r)).length } };
}

// ข้อมูลตัวอย่าง (ชื่อสินค้าสมมติ ไม่มีลิงก์จริง) — วันหมดอายุคำนวณจากวันนี้ ให้เห็นครบทุกสถานะ
function buildMockDocs() {
    const exp = days => {
        const d = startOfToday(); d.setDate(d.getDate() + days);
        return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    };
    const rows = [
        ['EPD', 'EPD', 'CGS', 'ปูนซีเมนต์ตัวอย่าง รุ่น A', 'MOCK-0001', `EPD_Sample_Cement_A_Exp${exp(1200)}.pdf`],
        ['CFP', 'CFP', 'CGS', 'ปูนซีเมนต์ตัวอย่าง รุ่น A', 'MOCK-0001', `CFP_Sample_Cement_A_Exp${exp(90)}.pdf`],
        ['GrCh', 'SCG GreenChoice', 'CGS', 'ปูนซีเมนต์ตัวอย่าง รุ่น A', 'MOCK-0001', 'GreenChoice_Sample_Cement_A.pdf'],
        ['EPD', 'EPD', 'CGS', 'ปูนฉาบตัวอย่าง รุ่น B', 'MOCK-0002', `EPD_Sample_Mortar_B_Exp${exp(-20)}.pdf`],
        ['CFP', 'CFP', 'CW', 'แผ่นฝ้าตัวอย่าง รุ่น C', 'MOCK-0101', `CFP_Sample_Ceiling_C_Exp${exp(400)}.pdf`],
        ['Asb', 'Asbestos', 'CW', 'แผ่นฝ้าตัวอย่าง รุ่น C', 'MOCK-0101', 'Asbestos_Test_Sample_Ceiling_C.pdf'],
        ['SRI', 'SRI และ/หรือ SR', 'ROOF', 'กระเบื้องหลังคาตัวอย่าง รุ่น D', 'MOCK-0201', 'SRI_Report_Sample_Roof_D.pdf'],
        ['CFP', 'CFP', 'ROOF', 'กระเบื้องหลังคาตัวอย่าง รุ่น D', 'MOCK-0201', `CFP_Sample_Roof_D_Exp${exp(150)}.pdf`],
        ['CFR', 'CFR', 'LS', 'พื้นสำเร็จตัวอย่าง รุ่น E', 'MOCK-0301', `CFR_Sample_Floor_E_Exp${exp(700)}.pdf`],
        ['GrCh', 'SCG GreenChoice', 'LS', 'พื้นสำเร็จตัวอย่าง รุ่น E', 'MOCK-0301', 'GreenChoice_Sample_Floor_E.pdf'],
        ['CFP', 'CFP', 'SFG', 'ไม้ฝาตัวอย่าง รุ่น F', 'MOCK-0401', `CFP_Sample_Siding_F_Exp${exp(30)}.pdf`],
        ['Ther', 'Thermal Performance (K-Value และ/หรือ R-Value)', 'SFG', 'ฉนวนตัวอย่าง รุ่น G', 'MOCK-0402', 'Thermal_Report_Sample_Insulation_G.pdf'],
        ['VOC', 'VOC Content และ/หรือ VOC Emission', 'SFG', 'ฉนวนตัวอย่าง รุ่น G', 'MOCK-0402', 'VOC_Report_Sample_Insulation_G.pdf'],
        ['CFP', 'CFP', 'SFG', 'ฉนวนตัวอย่าง รุ่น G', 'MOCK-0402', `CFP_Sample_Insulation_G_Exp${exp(-200)}.pdf`],
        ['EPD', 'EPD', 'QCON', 'อิฐมวลเบาตัวอย่าง รุ่น H', 'MOCK-0501', `EPD_Sample_Block_H_Exp${exp(1500)}.pdf`]
    ];
    return rows.map(([typeCode, typeFull, bu, group, sku, docName]) => makeDoc({ typeCode, typeFull, bu, group, sku, docName, url: '' }));
}

// โหลดข้อมูลเอกสารชุดเดียว ใช้ร่วมกันทั้งหน้า Document / Health Check / Setting (ไม่โหลดซ้ำถ้ากำลังโหลดอยู่)
function loadDocs(force) {
    if (docState.loading) return docState.promise;
    if (docState.loaded && !force) return Promise.resolve();
    docState.loading = true;
    docState.promise = (async () => {
        try {
            if (!LINKED_DRIVE_FILE_ID) {
                setAllDocs(buildMockDocs());
                docState.source = { kind: 'mock', label: 'ข้อมูลตัวอย่าง (Mock) — ยังไม่ได้เชื่อมไฟล์ Linked Master บน Google Drive' };
            } else {
                const key = `linked:${LINKED_DRIVE_FILE_ID}`;
                let cached = force ? null : await cacheGet(key);
                if (cached) {
                    try {
                        setAllDocs(parseLinkedMasterBuffer(cached.buffer));
                        docState.linkTime = cached.modifiedTime;
                        docState.source = { kind: 'live', label: linkedSourceLabel(cached.modifiedTime) };
                        checkLinkedUpdate(key, cached.modifiedTime);
                    } catch (e) { cached = null; }
                }
                if (!cached) {
                    const [buffer, modifiedTime] = await Promise.all([
                        driveDownload(LINKED_DRIVE_FILE_ID),
                        driveModifiedTime(LINKED_DRIVE_FILE_ID).catch(() => null)
                    ]);
                    setAllDocs(parseLinkedMasterBuffer(buffer));
                    docState.linkTime = modifiedTime;
                    docState.source = { kind: 'live', label: linkedSourceLabel(modifiedTime) };
                    if (modifiedTime) cacheSet(key, { modifiedTime, fetchedAt: Date.now(), buffer });
                }
            }
        } catch (err) {
            console.error('โหลด Linked Master จาก Google Drive ไม่สำเร็จ:', err);
            setAllDocs(buildMockDocs());
            docState.source = { kind: 'mock', label: `ข้อมูลตัวอย่าง (Mock) — โหลด Linked Master ไม่สำเร็จ (${err.message})` };
        } finally {
            docState.loading = false;
            docState.loaded = true;
        }
        docState.focus = null;
        buildDocFilterOptions();
        onDocsChanged();
    })();
    return docState.promise;
}

function linkedSourceLabel(modifiedTime) {
    return `Link Master.xlsx จาก Google Drive${modifiedTime ? ` · ข้อมูล ณ ${fmtDataTime(modifiedTime)}` : ''}`;
}

// ตรวจเบื้องหลังว่า Link Master บน Drive เปลี่ยนไหม — ถ้าเปลี่ยน โหลดใหม่แล้ววาดหน้า Document / Health Check / Setting ใหม่
async function checkLinkedUpdate(key, cachedTime) {
    try {
        const modifiedTime = await driveModifiedTime(LINKED_DRIVE_FILE_ID);
        if (modifiedTime === cachedTime) return;
        const buffer = await driveDownload(LINKED_DRIVE_FILE_ID);
        const docs = parseLinkedMasterBuffer(buffer);
        await cacheSet(key, { modifiedTime, fetchedAt: Date.now(), buffer });
        if (docState.loading) return; // มีการโหลดใหม่ซ้อน (เช่นกดรีเฟรช) — ใช้ผลจากตัวนั้นแทน
        setAllDocs(docs);
        docState.linkTime = modifiedTime;
        docState.source = { kind: 'live', label: linkedSourceLabel(modifiedTime) };
        buildDocFilterOptions();
        onDocsChanged();
        if (!elDocPage.classList.contains('page-hidden')) renderDocumentPage();
        showToast(`อัปเดตเอกสารจาก Link Master ล่าสุดแล้ว (ข้อมูล ณ ${fmtDataTime(modifiedTime)})`);
    } catch (err) {
        console.error('ตรวจหาข้อมูลใหม่ของ Link Master ไม่สำเร็จ:', err);
    }
}

// สลับกลับมาที่แท็บนี้ → ถาม Drive ว่า Link Master เปลี่ยนไหม (ไม่เกิน 1 ครั้งต่อ 30 วินาที)
//   เปลี่ยน → โหลดใหม่ หน้า Document / Health Check อัปเดตเอง + แจ้งมุมล่าง · ไม่เปลี่ยน → ไม่ดาวน์โหลด
//   เช็คเฉพาะเมื่อเคยโหลด Link Master ในแท็บนี้แล้ว (ยังไม่เคยเข้าหน้า Document ฯลฯ = ยังไม่ต้องโหลด)
const LINKED_TAB_CHECK_MS = 30000;
let linkedTabCheckAt = 0;
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !LINKED_DRIVE_FILE_ID) return;
    if (!docState.loaded || docState.loading || docState.source.kind !== 'live') return;
    if (Date.now() - linkedTabCheckAt < LINKED_TAB_CHECK_MS) return;
    linkedTabCheckAt = Date.now();
    checkLinkedUpdate(`linked:${LINKED_DRIVE_FILE_ID}`, docState.linkTime);
});

// ข้อความแจ้งสั้นๆ มุมล่างขวา หายเองใน 4 วินาที
function showToast(text) {
    let el = document.getElementById('gc-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'gc-toast';
        el.className = 'gc-toast';
        el.setAttribute('role', 'status');
        document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => el.classList.remove('show'), 4000);
}

async function ensureDocumentData(force) {
    if (force || !docState.loaded) {
        elDocKpis.innerHTML = '';
        elDocFocus.innerHTML = '';
        elDocView.innerHTML = '<div class="doc-empty">กำลังโหลดข้อมูลเอกสาร...</div>';
    }
    await loadDocs(force);
    renderDocumentPage();
}

function buildDocFilterOptions() {
    const keep = (sel, values, allLabel, labelOf) => {
        const prev = sel.value;
        sel.innerHTML = `<option value="">${allLabel}</option>` + values.map(v => `<option value="${escAttr(v)}">${escAttr(labelOf ? labelOf(v) : v)}</option>`).join('');
        sel.value = values.includes(prev) ? prev : '';
    };
    const bus = [...new Set(docState.docs.map(d => d.bu))].sort((a, b) => a.localeCompare(b));
    keep(elDocFilterBu, bus, 'ทุก BU');
    keep(elDocFilterType, docTypesOrdered(docState.docs), 'ทุกประเภทเอกสาร', code => {
        const d = docState.docs.find(x => x.typeCode === code);
        return d && d.typeFull !== code ? `${code} — ${d.typeFull}` : code;
    });
}

// ประเภทเอกสารเรียงตามจำนวนมากไปน้อย (ใช้เป็นลำดับคอลัมน์ Matrix และตัวกรอง)
function docTypesOrdered(docs) {
    const counts = {};
    docs.forEach(d => { counts[d.typeCode] = (counts[d.typeCode] || 0) + 1; });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
}

function filteredDocs() {
    const q = elDocSearch.value.trim().toLowerCase();
    const bu = elDocFilterBu.value, type = elDocFilterType.value, f = docState.focus;
    return docState.docs.filter(d =>
        (!bu || d.bu === bu) &&
        (!type || d.typeCode === type) &&
        (!f || (d.pkey === f.pkey && d.typeCode === f.type)) &&
        (!q || [d.group, d.nameTH, d.nameEN, d.sku, d.docName, d.typeFull, d.greenCode].some(s => s && s.toLowerCase().includes(q)))
    );
}

function groupDocsByProduct(docs) {
    const map = new Map();
    docs.forEach(d => {
        if (!map.has(d.pkey)) map.set(d.pkey, { pkey: d.pkey, bu: d.bu, group: d.group, names: new Set(), skus: new Set(), docs: [] });
        const p = map.get(d.pkey);
        [d.nameTH, d.nameEN].forEach(n => { if (n && n.trim() !== d.group.trim()) p.names.add(n.trim()); });
        d.sku.split(/[;,\n]/).map(s => s.trim()).filter(Boolean).forEach(s => p.skus.add(s));
        p.docs.push(d);
    });
    return [...map.values()].sort((a, b) => a.bu.localeCompare(b.bu) || a.group.localeCompare(b.group, ['th', 'en']));
}

function worstStatus(docs) {
    return docs.reduce((w, d) => DOC_STATUS_RANK[d.status] < DOC_STATUS_RANK[w] ? d.status : w, 'none');
}

function docStatusPill(status) { return `<span class="doc-status ${status}">${DOC_STATUS_LABEL[status]}</span>`; }
function docTypeBadge(code) { return `<span class="doc-type" style="background:${docTypeColor(code)}">${escAttr(code)}</span>`; }

function renderDocumentPage() {
    const s = docState.source;
    elDocSource.className = `doc-source ${s.kind}`;
    const lm = docState.lmMeta;
    const lmText = lm && !gateDocScope ? `${lm.merged ? ' · รวมกับ Master แล้ว' : ' · ยังไม่ได้รวมกับ Master'} · Active ${lm.active.toLocaleString()} แถว (มีไฟล์ ${(lm.active - lm.missing).toLocaleString()} · ยังไม่มี ${lm.missing.toLocaleString()}) · Inactive ${lm.inactive.toLocaleString()}` : '';
    elDocSource.textContent = (gateDocScope ? `${s.label} · ${docScopeLabel()}` : s.label) + lmText;
    document.querySelectorAll('[data-doc-view]').forEach(b => {
        const on = b.dataset.docView === docState.view;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    const docs = filteredDocs();
    const products = groupDocsByProduct(docs);
    const soon = docs.filter(d => d.status === 'soon').length;
    const expired = docs.filter(d => d.status === 'expired').length;
    const noUrl = docs.filter(d => !d.url).length;
    const kpis = [
        { n: docs.length, l: 'เอกสารทั้งหมด' },
        { n: products.length, l: 'สินค้าที่มีเอกสาร' },
        { n: new Set(docs.map(d => d.typeCode)).size, l: 'ประเภทเอกสาร' },
        { n: soon, l: `ใกล้หมดอายุ (≤ ${docSoonDays()} วัน)`, cls: soon ? 'warn' : '' },
        { n: expired, l: 'หมดอายุแล้ว', cls: expired ? 'bad' : '' }
    ];
    if (s.kind !== 'mock') kpis.push({ n: noUrl, l: 'ไม่มีลิงก์ URL', cls: noUrl ? 'warn' : '' });
    elDocKpis.innerHTML = kpis.map(k => `<div class="doc-kpi ${k.cls || ''}"><div class="n">${k.n.toLocaleString()}</div><div class="l">${k.l}</div></div>`).join('');

    const f = docState.focus;
    elDocFocus.innerHTML = f
        ? `<span class="doc-focus">กำลังดู: ${escAttr(f.label)} × ${escAttr(f.type)} <button type="button" data-doc-clear-focus title="ล้าง">✕</button></span>`
        : '';

    if (docs.length === 0) {
        elDocView.innerHTML = '<div class="doc-empty">ไม่พบเอกสารตามเงื่อนไขที่เลือก</div>';
        return;
    }
    if (docState.view === 'matrix') elDocView.innerHTML = renderDocMatrix(docs, products);
    else if (docState.view === 'list') elDocView.innerHTML = renderDocList(docs);
    else elDocView.innerHTML = renderDocCards(products);
}

// ไอเดีย 1: การ์ดต่อสินค้า — เห็นเอกสารทั้งหมดของสินค้าในที่เดียว กดชิปเพื่อเปิดเอกสาร
function renderDocCards(products) {
    return '<div class="doc-cards">' + products.map(p => {
        const subParts = [];
        if (p.names.size) subParts.push([...p.names].map(escAttr).join(' · '));
        if (p.skus.size) subParts.push(`SKU: ${[...p.skus].map(escAttr).join(', ')}`);
        const chips = p.docs
            .slice().sort((a, b) => a.typeCode.localeCompare(b.typeCode))
            .map(d => {
                const tip = escAttr(`${d.typeFull}\n${d.docName}${d.expiry ? `\nหมดอายุ ${fmtThaiDate(d.expiry)}` : ''}${d.url ? '' : '\n(ไม่มีลิงก์)'}`);
                const pill = (d.status === 'expired' || d.status === 'soon') ? docStatusPill(d.status) : '';
                const inner = `${docTypeBadge(d.typeCode)}<span class="nm">${escAttr(d.docName)}</span>${pill}`;
                return d.url
                    ? `<a class="doc-chip" href="${escAttr(d.url)}" target="_blank" rel="noopener noreferrer" title="${tip}">${inner}</a>`
                    : `<span class="doc-chip no-url" title="${tip}">${inner}</span>`;
            }).join('');
        return `<div class="doc-card">
                    <div class="doc-card-head">
                        <span class="doc-bu">${escAttr(p.bu)}</span>
                        <div>
                            <div class="doc-card-title">${escAttr(p.group)}</div>
                            ${subParts.length ? `<div class="doc-card-sub">${subParts.join('<br>')}</div>` : ''}
                        </div>
                    </div>
                    <div class="doc-chips">${chips}</div>
                </div>`;
    }).join('') + '</div>';
}

// ไอเดีย 2: Matrix สินค้า × ประเภทเอกสาร — เห็นช่องว่าง (สินค้าไหนยังขาดเอกสารอะไร) และสถานะหมดอายุในภาพเดียว
function renderDocMatrix(docs, products) {
    const types = docTypesOrdered(docs);
    const fullName = {};
    docs.forEach(d => { fullName[d.typeCode] = d.typeFull; });
    const coverage = Object.fromEntries(types.map(t => [t, new Set(docs.filter(d => d.typeCode === t).map(d => d.pkey)).size]));

    const head = `<tr><th class="pcol">สินค้า (${products.length})</th><th>BU</th>` + types.map(t =>
        `<th class="mx-col" title="${escAttr(fullName[t])}">${docTypeBadge(t)}<span class="cov">${coverage[t]}/${products.length}</span></th>`
    ).join('') + '</tr>';

    const body = products.map(p => {
        const cells = types.map(t => {
            const list = p.docs.filter(d => d.typeCode === t);
            if (!list.length) return '<td class="mx-cell"><span class="doc-mx-empty">·</span></td>';
            const st = worstStatus(list);
            const tip = escAttr(list.map(d => `• ${d.docName}${d.expiry ? ` (หมดอายุ ${fmtThaiDate(d.expiry)})` : ''}`).join('\n') + '\n\nคลิกเพื่อดูรายการเอกสาร');
            return `<td class="mx-cell"><button type="button" class="doc-mx ${st}" data-doc-focus-pkey="${escAttr(p.pkey)}" data-doc-focus-type="${escAttr(t)}" data-doc-focus-label="${escAttr(p.group)}" title="${tip}">${list.length > 1 ? list.length : '✓'}</button></td>`;
        }).join('');
        return `<tr><td class="pcol">${escAttr(p.group)}</td><td><span class="doc-bu">${escAttr(p.bu)}</span></td>${cells}</tr>`;
    }).join('');

    const legend = `<div class="doc-legend">สีช่อง:
        <span class="doc-mx ok">✓</span> ยังไม่หมดอายุ
        <span class="doc-mx none">✓</span> ไม่ระบุวันหมดอายุ
        <span class="doc-mx soon">✓</span> ใกล้หมดอายุ
        <span class="doc-mx expired">✓</span> หมดอายุ
        <span class="doc-mx-empty">·</span> ยังไม่มีเอกสาร · ตัวเลข = จำนวนเอกสาร · ใต้หัวคอลัมน์ = สินค้าที่มี / ทั้งหมด</div>`;
    return `${legend}<div class="doc-table-wrap"><table class="doc-table doc-matrix"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

// ไอเดีย 3: รายการเอกสารแบบตาราง เรียงตามความเร่งด่วน (หมดอายุ → ใกล้หมด → ปกติ) — เป็นฐานของหน้า Health Check ได้ด้วย
function renderDocList(docs) {
    const sorted = docs.slice().sort((a, b) =>
        DOC_STATUS_RANK[a.status] - DOC_STATUS_RANK[b.status] ||
        (a.expiry && b.expiry ? a.expiry - b.expiry : 0) ||
        a.group.localeCompare(b.group, ['th', 'en'])
    );
    const rows = sorted.map(d => `<tr>
            <td title="${escAttr(d.typeFull)}">${docTypeBadge(d.typeCode)}</td>
            <td><span class="doc-bu">${escAttr(d.bu)}</span></td>
            <td>${escAttr(d.group)}</td>
            <td class="mono">${escAttr(d.sku)}</td>
            <td>${d.url ? `<a href="${escAttr(d.url)}" target="_blank" rel="noopener noreferrer">${escAttr(d.docName)}</a>` : escAttr(d.docName)}</td>
            <td style="white-space:nowrap">${fmtThaiDate(d.expiry)}</td>
            <td>${docStatusPill(d.status)}</td>
            <td>${escAttr(/^https?:\/\//i.test(d.remark) ? 'มีลิงก์เพิ่มเติม' : d.remark)}</td>
        </tr>`).join('');
    return `<div class="doc-table-wrap"><table class="doc-table"><thead><tr>
                <th>ประเภท</th><th>BU</th><th>สินค้า</th><th>SKU</th><th>เอกสาร</th><th>วันหมดอายุ</th><th>สถานะ</th><th>หมายเหตุ</th>
            </tr></thead><tbody>${rows}</tbody></table></div>`;
}

document.querySelectorAll('[data-doc-view]').forEach(btn => {
    btn.addEventListener('click', () => {
        docState.view = btn.dataset.docView;
        docState.focus = null;
        renderDocumentPage();
    });
});
elDocSearch.addEventListener('input', debounce(renderDocumentPage, 150));
elDocFilterBu.addEventListener('change', renderDocumentPage);
elDocFilterType.addEventListener('change', renderDocumentPage);
elDocFocus.addEventListener('click', (e) => {
    if (e.target.closest('[data-doc-clear-focus]')) { docState.focus = null; renderDocumentPage(); }
});
// คลิกช่องใน Matrix → ไปหน้ารายการ (ไอเดีย 3) โดยกรองเฉพาะสินค้า × ประเภทเอกสารนั้น
elDocView.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-doc-focus-pkey]');
    if (!cell) return;
    docState.focus = { pkey: cell.dataset.docFocusPkey, type: cell.dataset.docFocusType, label: cell.dataset.docFocusLabel };
    docState.view = 'list';
    renderDocumentPage();
});
document.getElementById('doc-refresh').addEventListener('click', () => ensureDocumentData(true));

// Export หน้า Document — ใช้ชุดเอกสารเดียวกับที่เห็นบนจอ (ค้นหา / BU / ประเภท / ช่องที่คลิกจาก Matrix)
// ไม่ขึ้นกับมุมมองที่เปิดอยู่: ได้ทั้ง 3 Sheet เสมอ
function exportDocuments() {
    const docs = filteredDocs();
    if (!docs.length) { alert('ไม่มีเอกสารตามเงื่อนไขที่เลือก'); return; }
    const products = groupDocsByProduct(docs);
    const types = docTypesOrdered(docs);
    const sorted = docs.slice().sort((a, b) =>
        a.bu.localeCompare(b.bu) || a.group.localeCompare(b.group, ['th', 'en']) || a.typeCode.localeCompare(b.typeCode)
    );
    const wb = XLSX.utils.book_new();
    const listSheet = XLSX.utils.json_to_sheet(sorted.map(d => ({
        'BU': d.bu, 'สินค้า (Group Name)': d.group, 'ชื่อสินค้า [TH]': d.nameTH || '', 'ชื่อสินค้า [EN]': d.nameEN || '',
        'SKU': d.sku || '', 'ประเภทเอกสาร': d.typeCode, 'ประเภทเอกสาร (เต็ม)': d.typeFull || '', 'ชื่อเอกสาร': d.docName || '',
        'วันหมดอายุ': d.expiry || '', 'สถานะ': DOC_STATUS_LABEL[d.status] || '', 'URL': d.url || '', 'หมายเหตุ': d.remark || ''
    })), { cellDates: true, dateNF: 'dd/mm/yyyy' });
    listSheet['!cols'] = [6, 36, 30, 30, 18, 10, 30, 40, 12, 16, 40, 24].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, listSheet, 'รายการเอกสาร');

    const mx = XLSX.utils.json_to_sheet(products.map(p => {
        const row = { 'BU': p.bu, 'สินค้า (Group Name)': p.group };
        types.forEach(t => {
            const list = p.docs.filter(d => d.typeCode === t);
            row[t] = list.length ? `${list.length > 1 ? list.length : '✓'} ${DOC_STATUS_LABEL[worstStatus(list)]}` : '';
        });
        row['จำนวนเอกสาร'] = p.docs.length;
        return row;
    }));
    mx['!cols'] = [{ wch: 6 }, { wch: 36 }, ...types.map(() => ({ wch: 16 })), { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, mx, 'Matrix ความครบถ้วน');

    const sum = XLSX.utils.json_to_sheet(products.map(p => ({
        'BU': p.bu, 'สินค้า (Group Name)': p.group, 'ชื่ออื่น': [...p.names].join(' · '), 'SKU': [...p.skus].join(', '),
        'จำนวนเอกสาร': p.docs.length, 'ประเภทที่มี': [...new Set(p.docs.map(d => d.typeCode))].sort().join(', '),
        'หมดอายุ': p.docs.filter(d => d.status === 'expired').length, 'ใกล้หมดอายุ': p.docs.filter(d => d.status === 'soon').length,
        'ไม่มีลิงก์': p.docs.filter(d => !d.url).length
    })));
    sum['!cols'] = [6, 36, 40, 30, 12, 30, 10, 12, 10].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, sum, 'สรุปตามสินค้า');

    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `Documents_${stamp}.xlsx`);
}
// โหมด Link Master: Export = Sheet "Link Master" (ผลรวมกับ Master ล่าสุด — ผู้ใช้ที่จำกัด BU ได้เฉพาะ BU ตัวเอง)
//   แก้ Link / สถานะในไฟล์นี้ แล้วอัปโหลดที่หน้า Convert โหมด Link Master ได้เลย
//   Export Admin (role admin) = + อ่านก่อน / สรุปตาม BU / Doc Type Mapping / ต้องตรวจสอบ
//   ก่อน Export เช็คกับ Drive ทุกครั้ง (freshLinkMasterForExport) — ได้ไฟล์ล่าสุดเสมอแม้เปิดแท็บค้างไว้
async function exportLinkMaster(admin, btn) {
    if (btn) { btn.disabled = true; btn.classList.add('opacity-60', 'cursor-wait'); }
    try {
        let fresh;
        try {
            fresh = await freshLinkMasterForExport();
        } catch (err) {
            console.error('เช็คข้อมูลล่าสุดก่อน Export ไม่สำเร็จ:', err);
            const at = docState.linkTime ? ` (Link Master ณ ${fmtDataTime(docState.linkTime)})` : '';
            if (!confirm(`เช็คข้อมูลล่าสุดกับ Google Drive ไม่ได้ (${err.message})\n\nExport ข้อมูลที่โหลดไว้ในหน้านี้แทน${at} หรือไม่?`)) return;
            fresh = { lm: docState.lm, masterTime: masterModifiedTime, linkTime: docState.linkTime };
        }
        if (!fresh.lm) { alert('ไฟล์ Link Master บน Drive ไม่ใช่รูปแบบใหม่ (Sheet "Link Master") — Export ไม่ได้'); return; }
        buildLinkMasterFile(admin, fresh);
    } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('opacity-60', 'cursor-wait'); }
    }
}

// ถามเวลาแก้ไขล่าสุดของ Master + Link Master บน Drive (เร็ว ไม่ต้องดาวน์โหลด) แล้วโหลดใหม่เฉพาะไฟล์ที่เปลี่ยน
//   Link Master เปลี่ยน → โหลดใหม่ หน้า Document / Health Check เปลี่ยนตาม
//   Master เปลี่ยน → รวมกับ Master ใหม่สำหรับไฟล์ Export · ตาราง Main สลับเป็นข้อมูลใหม่ให้เลยถ้ายังไม่ได้กรอง/Highlight
//                    ถ้ากำลังใช้อยู่ ขึ้นปุ่ม "มีข้อมูลใหม่" ให้กดเอง (แบบเดียวกับตอนเปิดเว็บ)
async function freshLinkMasterForExport() {
    if (docState.source.kind !== 'live') return { lm: docState.lm, masterTime: masterModifiedTime, linkTime: docState.linkTime };
    const [mTime, lTime] = await Promise.all([driveModifiedTime(DRIVE_FILE_ID), driveModifiedTime(LINKED_DRIVE_FILE_ID)]);
    let masterRows = masterRawRows, masterTime = masterModifiedTime;
    if (mTime !== masterModifiedTime) {
        const buffer = await driveDownload(DRIVE_FILE_ID);
        masterRows = parseXlsxArrayBuffer(buffer);
        masterTime = mTime;
        await cacheSet(`master:${DRIVE_FILE_ID}`, { modifiedTime: mTime, fetchedAt: Date.now(), buffer });
        if (!masterTouched) applyMasterRows(masterRows, mTime, 'updated');
        else { pendingMaster = { rows: masterRows, modifiedTime: mTime }; setDataStamp(masterModifiedTime, 'update-available'); }
    }
    if (lTime !== docState.linkTime) {
        const buffer = await driveDownload(LINKED_DRIVE_FILE_ID);
        const docs = parseLinkedMasterBuffer(buffer);
        await cacheSet(`linked:${LINKED_DRIVE_FILE_ID}`, { modifiedTime: lTime, fetchedAt: Date.now(), buffer });
        setAllDocs(docs);
        docState.linkTime = lTime;
        docState.source = { kind: 'live', label: linkedSourceLabel(lTime) };
        docState.focus = null;
        buildDocFilterOptions();
        onDocsChanged();
        if (!elDocPage.classList.contains('page-hidden')) renderDocumentPage();
    }
    let lm = docState.lm;
    if (lm && masterRows !== masterRawRows) { // Master ใหม่ยังไม่ได้ใช้กับหน้าจอ — รวมใหม่เฉพาะไฟล์ Export
        const required = LinkMaster.buildRequired(masterRows, lmMapping(docState.lmFileMap));
        lm = LinkMaster.merge(required, docState.lmRows);
        lm.required = required;
    }
    return { lm, masterTime, linkTime: docState.linkTime };
}

function buildLinkMasterFile(admin, fresh) {
    const lm = fresh.lm;
    const rows = lm.rows.filter(r => admin || inDocScope(r.bu));
    if (!rows.length) { alert('ไม่มีข้อมูล Link Master'); return; }
    const wb = LinkMaster.buildWorkbook(XLSX, rows, {
        admin, required: lm.required, soonDays: docSoonDays(), extraTypes: lmExtraTypes(),
        meta: { masterTime: fresh.masterTime, linkTime: fresh.linkTime }
    });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `Link Master${admin ? ' (Admin)' : ''}_${stamp}.xlsx`, { compression: true });
}
document.getElementById('doc-export').addEventListener('click', e => docState.lm ? exportLinkMaster(false, e.currentTarget) : exportDocuments());
document.getElementById('doc-export-admin').addEventListener('click', () => {
    if (!gateIsAdmin) return;
    if (!docState.lm) { alert('Export Admin ใช้ได้กับไฟล์ Link Master รูปแบบใหม่เท่านั้น'); return; }
    exportLinkMaster(true, document.getElementById('doc-export-admin'));
});
document.getElementById('doc-load-local').addEventListener('click', () => elDocFileInput.click());
elDocFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            setAllDocs(parseLinkedMasterBuffer(ev.target.result));
            docState.source = { kind: 'local', label: `ไฟล์จากเครื่อง: ${file.name} (อ่านในเบราว์เซอร์เท่านั้น)` };
            docState.loaded = true;
            docState.focus = null;
            buildDocFilterOptions();
            onDocsChanged();
            renderDocumentPage();
        } catch (err) {
            alert(`อ่านไฟล์ไม่สำเร็จ: ${err.message}`);
        } finally {
            elDocFileInput.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
});
