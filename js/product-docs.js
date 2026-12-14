// GreenCat — Pop-up เอกสารของสินค้า (Internal) จากช่องติ๊กในตาราง Main และ Highlight คอลัมน์
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// Pop-up เอกสารของสินค้า (Internal) — กดช่องติ๊กหน้าชื่อสินค้าในตาราง Main
// จับคู่สินค้า Main (คอลัมน์ Products) กับ Link Master ด้วย "ชื่อ" เพราะรหัส BU สองไฟล์ไม่ตรงกัน (เช่น SCG ↔ CGS)
//   1) ชื่อตรงกับ Group Name / [TH] / [EN] Product Name (ไม่สนตัวพิมพ์/ช่องว่าง)
//   2) ไม่ตรง → ตัดข้อความในวงเล็บออกแล้วเทียบ (เช่น "สกิมโคท... (สีเทา)")
//   3) ยังไม่ตรง → คำต่างกันได้ 1 คำ แบบใดแบบหนึ่ง:
//      ก) ชื่อ Link Master มีคำเกินมา 1 คำ (เช่น "ผนังตกแต่ง เอสซีจี decaar รุ่น modeena m1")
//      ข) สลับ 1 คำระหว่างภาษาไทย ↔ อังกฤษ ที่ไม่มีตัวเลข (เช่น "เดคาร์" ↔ "decaar")
//      ไม่ยอมให้สลับคำที่มีตัวเลข กันจับผิดรุ่น เช่น "ชั้นคุณภาพ 5" ↔ "8.5", "m1" ↔ "m2"
//   ข้อ 2–3 แสดงป้าย "จับคู่โดยประมาณ" ให้ผู้ใช้รู้
// ============================================================================
const elPdocOverlay = document.getElementById('pdoc-overlay');
const pdocNorm = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
const pdocNoParen = s => pdocNorm(String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
const pdocTokens = s => new Set(pdocNoParen(s).split(' ').filter(Boolean));
let pdocIndex = null, pdocIndexFor = null, pdocCurrent = null;

function pdocTokensClose(m, l) {
    const onlyM = [...m].filter(w => !l.has(w)), onlyL = [...l].filter(w => !m.has(w));
    if (!onlyM.length) return onlyL.length <= 1;
    if (onlyM.length !== 1 || onlyL.length !== 1 || m.size < 3) return false;
    const a = onlyM[0], b = onlyL[0], thai = /[฀-๿]/, latin = /[a-z]/;
    return !/\d/.test(a + b) && ((thai.test(a) && !thai.test(b) && latin.test(b)) || (thai.test(b) && !thai.test(a) && latin.test(a)));
}

function pdocBuildIndex() {
    const src = docState.allDocs || docState.docs; // จับคู่กับเอกสารทั้งไฟล์ (สิทธิ์กรองที่ scopeDocs แล้ว)
    if (pdocIndexFor === src) return pdocIndex;
    // โหมด Link Master: รวมสินค้าที่ Master ติ๊กแต่ยังไม่มีไฟล์ด้วย (Pop-up จะเห็นว่าขาดอะไร)
    const prods = lmMode() ? lmProducts(false).map(e => e.p) : groupDocsByProduct(src);
    pdocIndex = prods.map(p => {
        const names = [p.group, ...p.names];
        return { p, exact: new Set(names.map(pdocNorm)), loose: new Set(names.map(pdocNoParen)), tokens: names.map(pdocTokens) };
    });
    pdocIndexFor = src;
    return pdocIndex;
}

function findProductDocs(row) {
    const idx = pdocBuildIndex();
    const exact = idx.filter(e => e.exact.has(pdocNorm(row.name)));
    if (exact.length) return { products: exact.map(e => e.p), approx: false };
    const nl = pdocNoParen(row.name);
    let hits = nl ? idx.filter(e => e.loose.has(nl)) : [];
    if (!hits.length) {
        const mt = pdocTokens(row.name);
        if (mt.size >= 2) hits = idx.filter(e => e.tokens.some(t => pdocTokensClose(mt, t)));
    }
    return { products: hits.map(e => e.p), approx: hits.length > 0 };
}

function pdocDocRow(d) {
    const exp = d.expiry ? `หมดอายุ ${fmtThaiDate(d.expiry)}` : '';
    const pill = (d.status === 'expired' || d.status === 'soon') ? docStatusPill(d.status) : '';
    const inner = `${docTypeBadge(d.typeCode)}<span class="nm">${escAttr(d.docName || '(ไม่มีชื่อไฟล์)')}</span>${pill}<span class="exp">${exp}</span>`;
    return d.url
        ? `<a class="pdoc-row" href="${escAttr(d.url)}" target="_blank" rel="noopener noreferrer" title="${escAttr(d.typeFull)}">${inner}<span class="open">เปิด ↗</span></a>`
        : `<div class="pdoc-row no-url" title="ไม่มีลิงก์ URL">${inner}<span class="exp">ไม่มีลิงก์</span></div>`;
}

// เอกสารที่ต้องมี (Link Master: ตามที่ Master ติ๊ก · รูปแบบเดิม: เอกสารบังคับต่อ BU ค่าเริ่มต้น) — มีแล้ว / หมดอายุ / ขาด
function pdocRequiredLine(p) {
    if (lmMode()) {
        const e = lmProducts(false).find(x => x.p.pkey === p.pkey);
        const skipped = pdocSkippedLabels(p.group);
        const skipLine = skipped.length ? `<div class="pdoc-skip">Master ติ๊กไว้ด้วย แต่ยังไม่ได้กำหนดประเภทเอกสาร (ยังไม่นับ): ${skipped.map(escAttr).join(', ')}</div>` : '';
        if (!e) return skipLine;
        const pc = completenessOf(e.p, e.required, appSettings.completeness || {});
        const chips = pc.required.map(t => pc.expired.includes(t) ? `<span class="hc-need exp">${docTypeBadge(t)} หมดอายุ</span>`
            : pc.missing.includes(t) ? `<span class="hc-need miss">${docTypeBadge(t)} ขาด</span>`
            : `<span class="hc-need ok">${docTypeBadge(t)} ✓</span>`).join('');
        return `<div class="pdoc-need"><span>เอกสารที่ Master ติ๊กไว้:</span>${chips}</div>${skipLine}`;
    }
    const pc = productCompleteness(p.docs, appSettings)[0];
    if (!pc) return '';
    const chips = pc.required.map(t => pc.expired.includes(t) ? `<span class="hc-need exp">${docTypeBadge(t)} หมดอายุ</span>`
        : pc.missing.includes(t) ? `<span class="hc-need miss">${docTypeBadge(t)} ขาด</span>`
        : `<span class="hc-need ok">${docTypeBadge(t)} ✓</span>`).join('');
    return `<div class="pdoc-need"><span>เอกสารบังคับของ BU ${escAttr(p.bu)}:</span>${chips}</div>`;
}

// ข้อความ Document ที่ Master ติ๊กให้สินค้านี้ แต่ยังไม่มีประเภทเอกสาร (LABEL_TO_TYPE ใน linkmaster.js) → ระบบข้ามไว้ก่อน
function pdocSkippedLabels(productName) {
    if (!masterRawRows) return [];
    const k = LinkMaster.norm(productName);
    return [...lmRequired().labels.values()]
        .filter(l => !l.type && [...l.products].some(x => LinkMaster.norm(x) === k))
        .map(l => l.label);
}

const pdocCleanName = s => String(s || '').replace(/\s+/g, ' ').trim();
const pdocSortDocs = docs => docs.slice().sort((a, b) => a.typeCode.localeCompare(b.typeCode) || DOC_STATUS_RANK[a.status] - DOC_STATUS_RANK[b.status]);

// 1 กล่องต่อ 1 สินค้าที่ติ๊กไว้: หัว (ชื่อ + BU/หมวด) → ป้ายจับคู่โดยประมาณ → เอกสารบังคับ → รายการเอกสาร
function pdocProductSection(row, found, single) {
    const { products, approx } = found;
    const goto = products.length ? `<button type="button" class="pdoc-goto" data-pdoc-goto="${escAttr(products[0].pkey)}">ดูในหน้า Document</button>` : '';
    const head = single ? '' : `<div class="pdoc-prod-head"><div class="t">${escAttr(pdocCleanName(row.name))}<small>${[row.bu, row.cat].filter(Boolean).map(escAttr).join(' · ')}</small></div>${goto}</div>`;
    const note = approx ? `<div class="pdoc-note info">จับคู่โดยประมาณกับ: ${products.map(p => `<b>${escAttr(p.group)}</b> (${escAttr(p.bu)})`).join(', ')} — ชื่อในไฟล์ Link Master ไม่ตรงกับตารางทุกตัวอักษร</div>` : '';
    const content = products.length
        ? products.map(p => `${products.length > 1 ? `<div class="lead-section">${escAttr(p.group)} <span class="doc-bu">${escAttr(p.bu)}</span></div>` : ''}${pdocRequiredLine(p)}${p.docs.length ? `<div class="pdoc-list">${pdocSortDocs(p.docs).map(pdocDocRow).join('')}</div>` : '<div class="pdoc-empty">ยังไม่มีไฟล์เอกสารของสินค้านี้ใน Link Master</div>'}`).join('')
        : `<div class="pdoc-empty">ยังไม่พบเอกสารของสินค้านี้ใน Link Master${single ? '<br><span style="font-size:0.75rem">ระบบจับคู่จากชื่อสินค้า (คอลัมน์ Products) กับ Group Name / ชื่อสินค้าใน Sheet "Link เอกสาร"</span>' : ''}</div>`;
    return single ? note + content : `<div class="pdoc-prod">${head}${note}${content}</div>`;
}

function renderProductDocs() {
    const rows = pdocCurrent.rows;
    const single = rows.length === 1;
    const body = document.getElementById('pdoc-body');
    const btnDoc = document.getElementById('pdoc-open-doc');
    btnDoc.classList.add('hidden');
    if (!docState.loaded) { body.innerHTML = '<div class="pdoc-empty">กำลังโหลดรายการเอกสาร…</div>'; return; }
    const founds = rows.map(findProductDocs);
    const withDocs = founds.filter(f => f.products.some(p => p.docs.length)).length;
    const warn = docState.source.kind === 'mock' ? `<div class="pdoc-note warn">${escAttr(docState.source.label)}</div>` : '';
    const summary = single ? '' : `<div class="pdoc-summary">พบเอกสาร ${withDocs} จาก ${rows.length} สินค้าที่เลือก</div>`;
    // สินค้าที่มีเอกสารขึ้นก่อน
    const hasDocs = f => f.products.some(p => p.docs.length);
    const order = rows.map((r, i) => i).sort((a, b) => hasDocs(founds[b]) - hasDocs(founds[a]));
    body.innerHTML = warn + summary + order.map(i => pdocProductSection(rows[i], founds[i], single)).join('');
    // ปุ่มล่าง "เปิดในหน้า Document" ใช้เมื่อเลือกสินค้าเดียว (หลายสินค้าใช้ลิงก์ในแต่ละกล่อง)
    if (single && founds[0].products.length) {
        btnDoc.dataset.pdocGoto = founds[0].products[0].pkey;
        btnDoc.classList.remove('hidden');
    }
}

// เปิดจากปุ่ม "ดูเอกสาร" บนแถบลอย — แสดงเอกสารของทุกสินค้าที่ติ๊กไว้ในตาราง
function openProductDocs() {
    const rows = selectedProductRows();
    if (!rows.length) return;
    pdocCurrent = { rows };
    const single = rows.length === 1, row = rows[0];
    document.getElementById('pdoc-title').textContent = single ? pdocCleanName(row.name) : `เอกสารของสินค้าที่เลือก (${rows.length} รายการ)`;
    document.getElementById('pdoc-meta').innerHTML = single
        ? [row.bu && `<span class="doc-bu">${escAttr(row.bu)}</span>`, row.cat && `<span>${escAttr(row.cat)}</span>`, row.group && `<span>${escAttr(row.group)}</span>`].filter(Boolean).join('<span>·</span>')
        : '';
    renderProductDocs();
    elPdocOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    updateLeadBar();
    if (!docState.loaded) {
        const cur = pdocCurrent;
        loadDocs().then(() => { if (pdocCurrent === cur) renderProductDocs(); });
    }
}
function closeProductDocs() {
    pdocCurrent = null;
    elPdocOverlay.classList.add('hidden');
    document.body.style.overflow = '';
    updateLeadBar();
}
document.getElementById('pdoc-close').addEventListener('click', closeProductDocs);
document.getElementById('pdoc-close2').addEventListener('click', closeProductDocs);
elPdocOverlay.addEventListener('click', (e) => {
    if (e.target === elPdocOverlay) { closeProductDocs(); return; }
    const go = e.target.closest('[data-pdoc-goto]');
    if (!go) return;
    const pkey = go.dataset.pdocGoto;
    closeProductDocs();
    openProductInDocument(pkey);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !elPdocOverlay.classList.contains('hidden')) closeProductDocs(); });

// ผู้ใช้เริ่มใช้ตาราง → ถ้ามีข้อมูลใหม่เข้ามาทีหลัง จะไม่สลับให้เอง (แสดงปุ่ม "มีข้อมูลใหม่" แทน)
['click', 'input', 'change'].forEach(ev => elDash.addEventListener(ev, (e) => {
    if (e.target.closest && e.target.closest('#data-stamp')) return;
    masterTouched = true;
}, true));
document.getElementById('data-stamp').addEventListener('click', (e) => {
    if (!e.target.closest('#btn-apply-update') || !pendingMaster) return;
    applyMasterRows(pendingMaster.rows, pendingMaster.modifiedTime, 'updated');
});

// Event Listeners สำหรับ Filter
// ค้นหาข้อความ: debounce ไว้ เพราะการ re-render ตารางทั้งชุดทุกครั้งที่กดคีย์บอร์ดจะหน่วงมากบนข้อมูลจำนวนมาก
elSearch.addEventListener('input', debounce(applyFilters, 200));
document.getElementById('btn-clear').addEventListener('click', () => {
    elSearch.value = '';
    // ล้างตัวกรอง BU / Product Group แบบ Multi-select กลับเป็น "แสดงทุกค่า" + ล้าง Checkbox ที่ติ๊กไว้ใน Panel
    selectedBu.clear();
    selectedGroup.clear();
    elMsFilterBuPanel.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
    elMsFilterGroupPanel.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
    updateMsFilterUiBu();
    updateMsFilterUiGroup();
    // ล้างการเรียงลำดับ (Sort) กลับเป็นค่าเริ่มต้นด้วย ให้ตรงกับความหมายของ "ล้างตัวกรอง" ทั้งหมด
    currentSort = { key: null, dir: 1 };
    updateSortButtonIcons();
    applyFilters();
});

// ปุ่มล้าง Highlight (ทั้งแถวและคอลัมน์ที่เลือกไว้)
document.getElementById('btn-clear-highlight').addEventListener('click', () => {
    selectedRows.clear();
    selectedCols.clear();
    document.querySelectorAll('.selected-row').forEach(el => el.classList.remove('selected-row'));
    document.querySelectorAll('.col-selected').forEach(el => el.classList.remove('col-selected'));
    elSelectedCount.textContent = '0';
    updateLeadBar();
    if (!elLeadOverlay.classList.contains('hidden')) renderLeadChips();
});

// ปุ่มอัปโหลดใหม่
document.getElementById('btn-new').addEventListener('click', () => {
    elDash.classList.add('hidden');
    elUpload.classList.remove('hidden');
    elFile.value = '';
});

// ปุ่มรีเฟรชข้อมูล: ดึง Master.xlsx จาก repo มาโหลดใหม่โดยไม่ต้อง Logout/อัปโหลดเอง
document.getElementById('btn-refresh-master').addEventListener('click', () => {
    loadMasterFile(true);
});

// เพิ่มฟังก์ชัน Export Excel
// หมายเหตุ: ตอนนี้ header/body เป็นคนละ <table> กันแล้ว (ดูเหตุผลเรื่อง Freeze หัวตารางด้านบน)
// ตอน Export ต้องประกอบ thead + tbody กลับเป็น table เดียวชั่วคราวก่อน ค่อยส่งให้ XLSX แปลงเป็น Excel
document.getElementById('btn-export').addEventListener('click', () => {
    const headerTable = document.getElementById('header-table');
    const bodyTable = document.getElementById('body-table');

    const mergedTable = document.createElement('table');
    mergedTable.appendChild(headerTable.querySelector('thead').cloneNode(true));
    mergedTable.appendChild(bodyTable.querySelector('tbody').cloneNode(true));

    // ลบ div resizer ออก เพื่อไม่ให้รกใน Excel
    mergedTable.querySelectorAll('.resizer, .row-resizer').forEach(r => r.remove());

    const wb = XLSX.utils.table_to_book(mergedTable, {sheet: "Green Products"});
    XLSX.writeFile(wb, "SCG_Green_Products_Export.xlsx");
});

// --- Event delegation สำหรับ Highlight แถว/คอลัมน์ ---
// ผูก listener แค่ครั้งเดียวที่ container แม่ แทนการผูกทีละแถว/ทีละหัวคอลัมน์ทุกครั้งที่ render
// (เดิมโค้ดผูก listener ใหม่ทุกแถวทุกครั้งที่ applyFilters ทำงาน ซึ่งช้ามากเมื่อข้อมูลมีหลายพันแถว)
elTbody.addEventListener('click', (e) => {
    const tr = e.target.closest('tr:not(.group-separator)');
    if (!tr || !tr.dataset.rowkey) return;
    const key = tr.dataset.rowkey;
    if (selectedRows.has(key)) {
        selectedRows.delete(key);
        tr.classList.remove('selected-row');
    } else {
        selectedRows.add(key);
        tr.classList.add('selected-row');
    }
    elSelectedCount.textContent = selectedRows.size;
    updateLeadBar();
});

elThead.addEventListener('click', (e) => {
    // ปุ่ม Sort (▲▼) ที่หัวคอลัมน์ Product Group/BU/Category/Products: ให้จัดเรียงข้อมูล
    // ต้องเช็คก่อนเงื่อนไข resizer/data-colkey ด้านล่าง และ return ทันที ไม่ให้ไปเข้าเงื่อนไข toggle ไฮไลท์คอลัมน์ต่อ
    const sortBtn = e.target.closest('.sort-btn');
    if (sortBtn) {
        e.stopPropagation();
        const key = sortBtn.dataset.sortKey;
        if (currentSort.key === key) {
            currentSort.dir *= -1; // กดซ้ำที่คอลัมน์เดิม: สลับ น้อย-มาก / มาก-น้อย
        } else {
            currentSort = { key, dir: 1 }; // เปลี่ยนไปเรียงคอลัมน์ใหม่: เริ่มจากน้อยไปมากก่อนเสมอ
        }
        updateSortButtonIcons();
        applyFilters();
        return;
    }

    if (e.target.closest('.resizer') || e.target.closest('.row-resizer')) return; // ไม่ให้การลากปรับความกว้าง/ความสูงไปสั่ง toggle คอลัมน์
    const th = e.target.closest('th[data-colkey]');
    if (!th) return;
    const key = th.dataset.colkey;
    if (selectedCols.has(key)) selectedCols.delete(key); else selectedCols.add(key);
    applyColumnHighlightClasses();
});

// อัปเดตไอคอนลูกศรของปุ่ม Sort ทุกตัว ให้ตรงกับ currentSort ปัจจุบัน (เรียกหลัง buildHeader() สร้าง DOM ใหม่ด้วย)
function updateSortButtonIcons() {
    document.querySelectorAll('.sort-btn').forEach(btn => {
        const key = btn.dataset.sortKey;
        if (currentSort.key === key) {
            btn.textContent = currentSort.dir === 1 ? '▲' : '▼';
            btn.classList.add('sort-active');
        } else {
            btn.textContent = '↕';
            btn.classList.remove('sort-active');
        }
    });
}

// ใส่/ลบ class col-selected ให้ตรงกับ selectedCols ปัจจุบัน (เรียกหลัง render header/body ใหม่)
function applyColumnHighlightClasses() {
    document.querySelectorAll('[data-colkey]').forEach(el => {
        if (selectedCols.has(el.dataset.colkey)) {
            el.classList.add('col-selected');
        } else {
            el.classList.remove('col-selected');
        }
    });
}
