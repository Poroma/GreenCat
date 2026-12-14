// GreenCat — หน้า Main: โหลด Master.xlsx, สร้างตาราง, ตัวกรอง, ปรับขนาดคอลัมน์ และเมนูสลับหน้า (showPage)
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// Setup Drag & Drop
elDrop.addEventListener('click', () => elFile.click());
elDrop.addEventListener('dragover', e => { e.preventDefault(); elDrop.classList.add('bg-green-50'); });
elDrop.addEventListener('dragleave', () => elDrop.classList.remove('bg-green-50'));
elDrop.addEventListener('drop', e => {
    e.preventDefault();
    elDrop.classList.remove('bg-green-50');
    if(e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
});
elFile.addEventListener('change', e => {
    if(e.target.files.length) handleFile(e.target.files[0]);
});

// แปลง ArrayBuffer ของไฟล์ Excel เป็นแถวข้อมูล (ใช้ร่วมกันทั้งตอนอัปโหลดเองและตอน Auto-load Master.xlsx)
function parseXlsxArrayBuffer(buffer) {
    const wb = XLSX.read(buffer, { type: 'array' });
    const json = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" });

    const headers = json[0].map(h => h ? h.toString().trim() : '');
    let catCount = 0;
    for (let i = 0; i < headers.length; i++) {
        if (headers[i] === 'Category') {
            catCount++;
            if (catCount > 1 || i > 5) headers[i] = 'CertCategory';
        }
    }

    const data = [];
    for (let i = 1; i < json.length; i++) {
        if (!json[i].some(c => c !== "")) continue;
        let row = {};
        headers.forEach((h, j) => { if(h) row[h] = json[i][j]; });
        data.push(row);
    }
    return data;
}

// 1. อ่านไฟล์
function handleFile(file) {
    elLoad.classList.remove('hidden');
    const name = file.name.toLowerCase();

    if (name.endsWith('.csv')) {
        Papa.parse(file, {
            header: true, skipEmptyLines: true,
            transformHeader: (h, i) => (h.trim() === 'Category' && i > 5) ? 'CertCategory' : h.trim(),
            complete: res => processData(res.data)
        });
    } else if (name.match(/\.xlsx?$/)) {
        const reader = new FileReader();
        reader.onload = e => processData(parseXlsxArrayBuffer(e.target.result));
        reader.readAsArrayBuffer(file);
    } else {
        alert('รองรับเฉพาะไฟล์ Excel หรือ CSV');
        elLoad.classList.add('hidden');
    }
}

// แสดงที่มาของข้อมูลตาราง (มุมขวาบน) — state: checking | fresh | updated | update-available | offline
function setDataStamp(modifiedTime, state) {
    const el = document.getElementById('data-stamp');
    if (!el) return;
    const t = fmtDataTime(modifiedTime);
    if (state === 'update-available') {
        el.classList.remove('stamp-text'); // ปุ่ม "มีข้อมูลใหม่" ต้องเห็นเสมอ แม้จอเล็ก
        el.innerHTML = `<button type="button" id="btn-apply-update" class="btn-pill btn-pill-orange" title="ข้อมูลบน Google Drive มีการแก้ไข — คลิกเพื่อแสดงข้อมูลใหม่ (ตัวกรอง/Highlight ที่ทำไว้จะถูกล้าง)">🔄 มีข้อมูลใหม่ คลิกเพื่ออัปเดต</button>`;
        return;
    }
    const text = {
        checking: `ข้อมูล ณ ${t} · กำลังตรวจหาข้อมูลใหม่...`,
        fresh: `ข้อมูลล่าสุด ณ ${t}`,
        updated: `อัปเดตเป็นข้อมูลใหม่แล้ว (${t})`,
        offline: `ข้อมูล ณ ${t} (ตรวจหาข้อมูลใหม่ไม่ได้)`
    }[state] || '';
    el.textContent = t ? text : '';
    el.title = 'วันเวลาที่ไฟล์ Master.xlsx บน Google Drive ถูกแก้ไขล่าสุด';
    el.classList.add('stamp-text'); // จอเล็กซ่อนข้อความนี้ (ดู CSS โหมดกระชับ) แล้วให้ดูจาก title ของปุ่มรีเฟรชแทน
    const rb = document.getElementById('btn-refresh-master');
    if (rb) rb.title = `โหลดไฟล์ Master.xlsx ล่าสุดจาก Google Drive ใหม่อีกครั้ง${t ? `\n${text}` : ''}`;
}

function applyMasterRows(rows, modifiedTime, state) {
    masterModifiedTime = modifiedTime || null;
    processData(rows); // renderDashboard() ในนี้จะซ่อน loading-section เองตอนจบ
    masterTouched = false;
    pendingMaster = null;
    setDataStamp(modifiedTime, state);
}

// ถาม Drive ว่าไฟล์เปลี่ยนไหม (ทำเบื้องหลัง หลังแสดงข้อมูลที่จำไว้แล้ว)
async function checkMasterUpdate(key, cachedTime) {
    try {
        const modifiedTime = await driveModifiedTime(DRIVE_FILE_ID);
        if (modifiedTime === cachedTime) { setDataStamp(cachedTime, 'fresh'); return; }
        const buffer = await driveDownload(DRIVE_FILE_ID);
        const rows = parseXlsxArrayBuffer(buffer);
        await cacheSet(key, { modifiedTime, fetchedAt: Date.now(), buffer });
        if (!masterTouched) {
            applyMasterRows(rows, modifiedTime, 'updated');
        } else {
            // ผู้ใช้กำลังกรอง/Highlight อยู่ — ไม่สลับข้อมูลใต้มือ ให้กดอัปเดตเอง
            pendingMaster = { rows, modifiedTime };
            setDataStamp(cachedTime, 'update-available');
        }
    } catch (err) {
        console.error('ตรวจหาข้อมูลใหม่ของ Master.xlsx ไม่สำเร็จ:', err);
        setDataStamp(cachedTime, 'offline');
    }
}

// force = true (ปุ่มรีเฟรช) → ข้ามข้อมูลที่จำไว้ ดาวน์โหลดใหม่จาก Drive เสมอ
async function loadMasterFile(force) {
    const key = `master:${DRIVE_FILE_ID}`;
    let cached = force ? null : await cacheGet(key);
    if (cached) {
        try {
            applyMasterRows(parseXlsxArrayBuffer(cached.buffer), cached.modifiedTime, 'checking');
            checkMasterUpdate(key, cached.modifiedTime);
            return;
        } catch (e) {
            cached = null; // ข้อมูลที่จำไว้เสีย → โหลดใหม่จาก Drive
        }
    }
    elDash.classList.add('hidden');
    elUpload.classList.add('hidden');
    elLoadingScreen.classList.remove('hidden');
    try {
        const [buffer, modifiedTime] = await Promise.all([
            driveDownload(DRIVE_FILE_ID),
            driveModifiedTime(DRIVE_FILE_ID).catch(() => null)
        ]);
        applyMasterRows(parseXlsxArrayBuffer(buffer), modifiedTime, 'fresh');
        if (modifiedTime) cacheSet(key, { modifiedTime, fetchedAt: Date.now(), buffer });
    } catch (err) {
        elLoadingScreen.classList.add('hidden');
        console.error('โหลด Master.xlsx จาก Google Drive ไม่สำเร็จ:', err);
        alert('ไม่สามารถโหลดข้อมูลจาก Google Drive ได้ กรุณาอัปโหลดไฟล์ด้วยตนเองแทน');
        elUpload.classList.remove('hidden'); // fallback ให้อัปโหลดเองแทน
    }
}

// --- เพิ่มฟังก์ชันสร้าง Checkbox สำหรับซ่อน/แสดง Cert ---
function renderCertToggles() {
    const container = document.getElementById('cert-toggles');
    container.innerHTML = '';
    
    const certNames = Object.keys(certStructure);
    if (certNames.length === 0) return;

    // 1. สร้างปุ่ม "เลือกทั้งหมด (Select All)"
    const selectAllLabel = document.createElement('label');
    selectAllLabel.className = "flex items-center gap-1 text-sm font-bold text-gray-800 cursor-pointer select-none hover:text-green-700 mr-2 border-r pr-3 border-gray-300";
    
    const selectAllCb = document.createElement('input');
    selectAllCb.type = 'checkbox';
    selectAllCb.className = "accent-green-600 cursor-pointer w-4 h-4";
    
    // เช็คว่าปัจจุบันเลือกครบทุกอันอยู่หรือไม่
    selectAllCb.checked = (activeCerts.size === certNames.length);

    selectAllCb.addEventListener('change', function() {
        const isChecked = this.checked;
        const checkboxes = container.querySelectorAll('.cert-cb');
        
        if (isChecked) {
            certNames.forEach(name => activeCerts.add(name));
            checkboxes.forEach(cb => cb.checked = true);
        } else {
            activeCerts.clear();
            checkboxes.forEach(cb => cb.checked = false);
        }
        
        // วาดตารางใหม่
        buildHeader();
        applyFilters();
    });

    selectAllLabel.appendChild(selectAllCb);
    selectAllLabel.appendChild(document.createTextNode('เลือกทั้งหมด'));
    container.appendChild(selectAllLabel);

    // 2. สร้างปุ่มของแต่ละ Certification
    certNames.forEach(certName => {
        const label = document.createElement('label');
        label.className = "flex items-center gap-1 text-sm cursor-pointer select-none hover:text-green-700";
        
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = certName;
        cb.checked = activeCerts.has(certName);
        cb.className = "cert-cb accent-green-600 cursor-pointer w-4 h-4";
        
        cb.addEventListener('change', function() {
            if(this.checked) {
                activeCerts.add(this.value);
            } else {
                activeCerts.delete(this.value);
            }
            
            // อัปเดตสถานะของปุ่ม Select All อัตโนมัติ (ถ้าติ๊กครบ ให้ Select All ติดติ๊กถูก)
            selectAllCb.checked = (activeCerts.size === certNames.length);

            // วาดตารางใหม่
            buildHeader();
            applyFilters();
        });
        
        label.appendChild(cb);
        label.appendChild(document.createTextNode(certName));
        container.appendChild(label);
    });
    updateCertDdLabel();
}

// --- Dropdown "ใบรับรอง" สำหรับจอเล็ก/เตี้ย: ใช้ #cert-toggles ชุดเดียวกัน แค่ย้ายที่อยู่ตามขนาดจอ ---
// (เงื่อนไขต้องตรงกับ @media ของโหมดกระชับใน CSS)
const COMPACT_MQ = window.matchMedia ? window.matchMedia('(max-width: 1500px), (max-height: 820px)') : { matches: false };
function updateCertDdLabel() {
    const el = document.getElementById('cert-dd-label');
    if (!el) return;
    const total = Object.keys(certStructure).length;
    el.textContent = !total || activeCerts.size === total ? 'ใบรับรอง: ทั้งหมด' : `ใบรับรอง (${activeCerts.size}/${total})`;
}
function placeCertToggles() {
    const toggles = document.getElementById('cert-toggles');
    const target = COMPACT_MQ.matches ? document.getElementById('cert-dd-panel') : document.getElementById('cert-row');
    if (toggles && target && toggles.parentElement !== target) target.appendChild(toggles);
    if (!COMPACT_MQ.matches) document.getElementById('cert-dd-panel').classList.add('hidden');
}
placeCertToggles();
if (COMPACT_MQ.addEventListener) COMPACT_MQ.addEventListener('change', placeCertToggles);
else if (COMPACT_MQ.addListener) COMPACT_MQ.addListener(placeCertToggles);
document.getElementById('cert-toggles').addEventListener('change', updateCertDdLabel);

// 3. วาดหน้าจอ
function renderDashboard() {
    // อัปเดตตัวกรอง BU / Product Group แบบ Multi-select
    // เคลียร์ค่าที่เคยเลือกไว้ (เช่นตอนอัปโหลดไฟล์ใหม่ ค่าเก่าอาจไม่มีอยู่ในไฟล์ใหม่แล้ว)
    selectedBu.clear();
    selectedGroup.clear();
    buildMsFilterPanel(elMsFilterBuPanel, filters.bu, selectedBu, updateMsFilterUiBu);
    buildMsFilterPanel(elMsFilterGroupPanel, filters.group, selectedGroup, updateMsFilterUiGroup);
    updateMsFilterUiBu();
    updateMsFilterUiGroup();

    renderCertToggles(); // วาดสวิตช์เปิดปิดคอลัมน์

    buildHeader();
    applyFilters(); // วาดข้อมูล

    elUpload.classList.add('hidden');
    elLoadingScreen.classList.add('hidden');
    elDash.classList.remove('hidden');
    elLoad.classList.add('hidden');

    // ปรับความกว้าง Sticky Columns
    setTimeout(setStickyColumns, 100);
    // ต้องเรียกซ้ำตรงนี้ (นอกเหนือจากใน applyFilters) เพราะตอน applyFilters() ทำงานด้านบน
    // #dashboard-section ยังมี class "hidden" อยู่ (display:none) ทำให้ scroll-container กว้าง/สูง
    // เป็น 0 ไปหมด คำนวณว่ามี scrollbar แนวตั้งหรือไม่ผิดเสมอ ต้องรอให้ Dashboard โชว์จริงก่อนค่อยวัดใหม่
    setTimeout(syncHeaderScrollGutter, 100);
}

// Escape ข้อความก่อนแทรกลงใน HTML attribute (เช่น data-colkey="...", title="...")
// จำเป็นเพราะชื่อ Credit/Requirement มาจากข้อมูลจริงของผู้ใช้ (CSV/Excel) ซึ่งอาจมีอักขระพิเศษปนอยู่
// เช่น เครื่องหมายนิ้ว (") ในหน่วยวัด ถ้าไม่ escape แล้วแทรกตรงๆ ตัว " จะไปตัด attribute ให้จบก่อนเวลา
// ทำให้ HTML ของ th ตัวนั้นพังทั้งตัว (data-colkey ถูกตัดครึ่ง, resize/highlight คอลัมน์นั้นใช้งานไม่ได้เลย)
function escAttr(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// สร้างหัวตาราง (Thead) ให้เหมือนรูป
function buildHeader() {
    const thead = document.getElementById('table-head');
    thead.innerHTML = '';

    // เก็บรายชื่อ "คอลัมน์จริง" (leaf column) ทั้งหมดตามลำดับซ้าย-ขวา พร้อมความกว้าง Default
    // ใช้สร้าง <colgroup> ให้ header-table กับ body-table ใช้ความกว้างชุดเดียวกันเป๊ะๆ
    // (จำเป็นมากตอนนี้ที่แยกเป็นคนละ table กันแล้ว ไม่งั้นคอลัมน์จะไม่ตรงกันเวลาเลื่อนแนวนอน)
    const columnDefs = [];

    // แถวที่ 1-5 (เก็บเป็น Array ก่อน)
    let tr1 = '<tr class="h-10">'; // ชื่อ Cert หลัก
    let tr2 = '<tr class="h-10">'; // Category ย่อยของ Cert
    let tr3 = '<tr class="credit-name-row">'; // ชื่อ Credit แนวตั้ง (ความสูง Default 250px ควบคุมผ่าน applyCreditRowHeight — ลากปรับเองได้ที่ .row-resizer)
    let tr4 = '<tr class="h-8">'; // Point
    let tr5 = '<tr class="h-8 font-bold">'; // Requirement

    // --- ส่วนที่ 1: ข้อมูลสินค้า (ตรึงไว้ซ้ายสุด, ครอบคลุม 5 แถว) ---
    const pCols = [
        {id:'group', name:'Product Group', w:120}, 
        {id:'bu', name:'BU', w:60}, 
        {id:'cat', name:'Category', w:120}, 
        {id:'name', name:'Products', w:250}
    ];
    
    pCols.forEach((c, index) => {
        // ใส่ Resizer เฉพาะคอลัมน์ชื่อสินค้า (คอลัมน์อื่นๆ จัดผ่าน JS ได้ แต่ทำที่หัวคอลัมน์แถวแรกสุดง่ายกว่า)
        // data-colkey ใช้ระบุคอลัมน์แบบคงที่สำหรับ feature ไฮไลท์คอลัมน์ (คลิกที่หัวตาราง)
        // ปุ่ม sort-btn (▲▼) ใช้เรียงลำดับข้อมูลตามคอลัมน์นี้ (Product Group / BU / Category / Products)
        // หมายเหตุ: ไม่ต้องใส่ width/data-default-width บน th อีกต่อไป — ย้ายไปคุมที่ <col> ใน colgroup แทน
        tr1 += `<th rowspan="5" class="sticky-col bg-white align-middle resizable-th header-seal" data-col="${c.id}" data-colkey="p:${c.id}" style="white-space:normal;">
                    <div class="th-sort-wrap">
                        <span>${c.name}</span>
                        <button type="button" class="sort-btn" data-sort-key="${c.id}" title="เรียงลำดับตาม${c.name}">↕</button>
                    </div>
                    <div class="resizer"></div>
                </th>`;
        columnDefs.push({ colKey: `p:${c.id}`, width: c.w });
    });

    // --- ส่วนที่ 2: Green Attributes (ตรึงไว้แถว 1-2, แนวตั้งแถว 3, ผสานแถว 4-5) ---
    GREEN_ATTRS.forEach(attr => {
        tr1 += `<th rowspan="2" class="bg-yellow-header font-normal text-xs align-bottom resizable-th" data-colkey="attr:${attr.id}" style="overflow: hidden;"><div class="vertical-text-wrap pb-2" style="padding-right: 8px;">${attr.label}</div><div class="resizer"></div></th>`;
        tr3 += `<th rowspan="3" class="bg-yellow-header header-seal"></th>`; // ว่าง
        columnDefs.push({ colKey: `attr:${attr.id}`, width: 32 });
    });

    // --- ส่วนที่ 3: Building Certification ---
    let isFirstCert = true;
    for (const certName in certStructure) {
        if (!activeCerts.has(certName)) continue; // ข้ามถ้าผู้ใช้ปิดไม่ให้แสดง

        const cats = certStructure[certName];
        let certColSpan = 0;
        let certHtml2 = '', certHtml3 = '', certHtml4 = '', certHtml5 = '';

        for (const catName in cats) {
            const credits = cats[catName];
            const catColSpan = credits.length;
            certColSpan += catColSpan;

            // แถว 2: SS, WE, EA, etc. (เดิมใช้เส้นประสีเทาคั่นระหว่าง Cat ตอนนี้เปลี่ยนเป็นเส้นทึบสีดำหนาตามที่ต้องการ)
            // หมายเหตุ: ใช้ inline style แทน Tailwind class (border-b-2 border-black) เพราะถ้า Tailwind CDN
            // โหลดไม่ทัน/ถูกบล็อกจากเครือข่ายบางที่ เส้นแบ่งจะหายไปเงียบๆ โดยไม่มีการแจ้งเตือน
            certHtml2 += `<th colspan="${catColSpan}" class="bg-white font-bold text-sm tracking-wider" style="border-right: 2px solid #000; border-bottom: 2px solid #000;">${catName || '-'}</th>`;

            // วนลูป Credit
            credits.forEach((cred, index) => {
                // เส้นแบ่งคอลัมน์ระหว่าง Credit แต่ละอัน (ทั้งอันสุดท้ายของ Category และอันในหมวดเดียวกัน)
                // เปลี่ยนจากเส้นประ/เส้นจุดสีเทาเดิม เป็นเส้นทึบสีดำหนาให้เหมือนกันหมดตามที่ต้องการ
                const rightBorder = 'border-right: 2px solid #000;';
                // colKey เดียวกับที่ใช้ตอนวาด tbody (ต้อง match กับ mapKey ใน processData/applyFilters)
                // ใช้ cred.key (identity ผสม Sub Category+Score+Document) ไม่ใช่ cred.name เพราะ cred.name
                // (Sub Category เฉยๆ) อาจซ้ำกันได้จริงระหว่าง Credit คนละตัว (ดูหมายเหตุใน processData)
                const colKey = `cert:${certName}|${catName}|${cred.key}`;

                // แถว 3: ชื่อ Credit แนวตั้ง (เพิ่ม overflow: hidden และ title tooltip)
                // มี resizer สองแบบ: .resizer (ลากขวา ปรับความกว้างคอลัมน์) และ .row-resizer (ลากล่าง ปรับความสูงทั้งแถวชื่อ Credit)
                certHtml3 += `<th class="bg-white font-normal text-xs align-bottom resizable-th" data-colkey="${escAttr(colKey)}" style="overflow: hidden; ${rightBorder}">
                                <div class="vertical-text pb-2" style="padding-right: 10px; width: 100%;" title="${escAttr(cred.name)}">${cred.name}</div>
                                <div class="resizer"></div>
                                <div class="row-resizer" title="ลากเพื่อปรับความสูงแถวนี้"></div>
                              </th>`;
                // แถว 4: Point
                certHtml4 += `<th class="bg-white font-normal text-xs text-gray-600" data-colkey="${escAttr(colKey)}" style="${rightBorder} border-bottom: 2px solid #000;">${cred.point}</th>`;
                // แถว 5: Requirement (สีเหลืองอ่อน)
                certHtml5 += `<th class="bg-yellow-header text-xs whitespace-normal header-seal" data-colkey="${escAttr(colKey)}" style="${rightBorder}"><div class="req-text" style="width:100%; overflow:hidden;" title="${escAttr(String(cred.req).replace(/<[^>]*>/g, ' '))}">${cred.req}</div></th>`;

                columnDefs.push({ colKey, width: 48 });
            });
        }

        // ขอบซ้ายทึบหนา สำหรับ Cert แต่ละตัว (ยกเว้นตัวแรก) — ใช้ inline style แทน Tailwind class เช่นกัน
        const leftBorderStyle = isFirstCert ? '' : 'border-left: 2px solid #000;';

        // แถว 1: LEED v4.1, EDGE
        tr1 += `<th colspan="${certColSpan}" class="bg-green-header font-bold text-base" style="border-right: 2px solid #000; border-bottom: 2px solid #000; ${leftBorderStyle}">${certName}</th>`;
        
        tr2 += certHtml2;
        tr3 += certHtml3;
        tr4 += certHtml4;
        tr5 += certHtml5;

        isFirstCert = false;
    }

    tr1 += '</tr>'; tr2 += '</tr>'; tr3 += '</tr>'; tr4 += '</tr>'; tr5 += '</tr>';
    thead.innerHTML = tr1 + tr2 + tr3 + tr4 + tr5;

    // สร้าง <colgroup> ให้ทั้ง header-table และ body-table ใหม่ทั้งหมด ด้วยความกว้าง Default
    // ชุดเดียวกัน (columnDefs เก็บลำดับคอลัมน์ไว้ระหว่างสร้าง header ด้านบน) — ต้องสร้างใหม่ทุกครั้งที่
    // buildHeader() ทำงาน (อัปโหลดไฟล์ใหม่ / ติ๊กเปิดปิด Cert) เพราะจำนวนคอลัมน์เปลี่ยนได้ตามชุด Cert ที่เลือก
    // (ขนาดที่เคย Resize ไว้จะรีเซ็ตกลับ Default ตรงนี้ เหมือนพฤติกรรมเดิมของระบบก่อนแยก table)
    // เก็บจำนวนคอลัมน์จริงทั้งหมดไว้ใช้เป็น colspan ของแถบคั่นกลุ่ม/ข้อความ "ไม่พบข้อมูล" ใน tbody
    // (ต้องเป็นค่าจริงตามชุด Cert ที่เลือกอยู่ ไม่ hardcode ตัวเลขคงที่ เพราะจำนวน Credit รวมเปลี่ยนได้
    // ตามไฟล์ข้อมูล — ถ้า hardcode ไว้ต่ำกว่าจำนวนจริง แถบคั่นกลุ่มจะไม่ครอบคลุมคอลัมน์ขวาสุด ทำให้
    // เส้นตารางแนวตั้งขาดหายเฉพาะแถวนั้น)
    totalLeafColumnCount = columnDefs.length;

    let colgroupHtml = '';
    columnDefs.forEach(c => {
        colgroupHtml += `<col data-col-sync="${escAttr(c.colKey)}" data-default-width="${c.width}" style="width:${c.width}px;">`;
    });
    elHeaderColgroup.innerHTML = colgroupHtml;
    elBodyColgroup.innerHTML = colgroupHtml;
    syncTableWidths(); // ตั้งความกว้างรวมของตาราง ให้ table-layout: fixed คำนวณคอลัมน์ถูกต้องตั้งแต่แรก

    // เรียกใช้ฟังก์ชันเตรียม Resizer หลังจากสร้าง DOM เสร็จ (ทั้งลากปรับความกว้างคอลัมน์ และลากปรับความสูงแถว Credit)
    initResizers();

    // header ถูกสร้างใหม่ทั้งหมด ต้องใส่ความสูงแถว Credit ตามค่าที่ผู้ใช้เคยลากปรับไว้ (หรือ 250px ตาม Default)
    applyCreditRowHeight();

    // header ถูกสร้างใหม่ทั้งหมด ต้องคืน class col-selected ให้คอลัมน์ที่เคยเลือกไว้
    applyColumnHighlightClasses();

    // header ถูกสร้างใหม่ทั้งหมด (ปุ่ม Sort ใหม่ทุกตัว) ต้องคืนไอคอนลูกศรให้ตรงกับ currentSort ปัจจุบัน
    updateSortButtonIcons();
}

// จัดการเรื่อง Sticky Columns
// Optimize: แทนที่จะไล่ set el.style.left ทีละเซลล์ (O(จำนวนแถว) ทุกครั้งที่ filter/ค้นหา)
// ให้คำนวณตำแหน่ง left แค่ 4 ค่า (ต่อคอลัมน์ sticky) แล้วฉีดเป็น <style> กฎเดียวใช้กับทั้งคอลัมน์
// วิธีนี้ทำให้ไม่ต้องเรียกซ้ำเลยตอน re-render tbody (แถวใหม่ก็ match selector อัตโนมัติ)
let stickyStyleEl = null;
function setStickyColumns() {
    // อ่านความกว้างจาก header-table (ตอนนี้แยกเป็นคนละ table กับ body แล้ว) — ความกว้างจริง
    // ถูกคุมโดย <col> ใน colgroup ซึ่ง header/body ใช้ค่าเดียวกันเป๊ะ อ่านจากฝั่งไหนก็ได้ผลเท่ากัน
    const table = document.getElementById('header-table');
    let left = 0;
    const cols = ['group', 'bu', 'cat', 'name'];
    let css = '';

    cols.forEach((colId, index) => {
        const th = table.querySelector(`th[data-col="${colId}"]`);
        if (th) {
            const width = th.offsetWidth;
            css += `[data-col="${colId}"] { left: ${left}px; }\n`;
            // เส้นขอบขวาของคอลัมน์ที่ตรึงไว้ (รวมคอลัมน์สุดท้าย) วาดด้วย box-shadow ใน .sticky-col แล้ว — ห้ามใส่ border-right กลับ
            left += width;
        }
    });

    if (!stickyStyleEl) {
        stickyStyleEl = document.createElement('style');
        stickyStyleEl.id = 'sticky-col-style';
        document.head.appendChild(stickyStyleEl);
    }
    stickyStyleEl.textContent = css;
}

// ตั้งความกว้างคอลัมน์ผ่าน <col> ใน colgroup ของทั้ง header-table และ body-table พร้อมกัน
// (ต้องอัปเดตทั้งคู่เสมอ ไม่งั้นคอลัมน์จะไม่ตรงกันระหว่างสอง table ตอนเลื่อนแนวนอน)
// หมายเหตุ: เดิมค้นหา <col> ด้วยการสร้าง CSS selector string เอง (querySelectorAll(`col[data-col-sync="${key}"]`))
// ซึ่งถ้าชื่อ Credit ในข้อมูลจริงมีอักขระพิเศษที่ทำให้ selector พัง (เช่น เครื่องหมายคำพูด " ที่ escape ไม่ครบ
// ตามสเปค CSS หรืออักขระอื่นๆ ที่คาดไม่ถึง) จะทำให้ querySelectorAll หาไม่เจอเลยสักตัว (หรือโยน error)
// ผลคือคอลัมน์นั้นลาก Resize ไม่ได้เลยแบบเงียบๆ โดยไม่มี error ให้เห็น — แก้โดยเปลี่ยนมาเทียบค่าด้วย JS
// string equality ตรงๆ (dataset.colSync === colKey) แทนการสร้าง selector เอง ทำให้ไม่ว่าชื่อ Credit
// จะมีอักขระอะไรก็ตาม (เครื่องหมายคำพูด, วงเล็บ, จุลภาค ฯลฯ) จะยังหาคอลัมน์เจอและ resize ได้เสมอ
function setColWidth(colKey, widthPx) {
    document.querySelectorAll('col').forEach(col => {
        if (col.dataset.colSync === colKey) {
            col.style.width = `${widthPx}px`;
        }
    });
    syncTableWidths();
}

// รวมความกว้างของทุกคอลัมน์ใน colgroup แล้วตั้งเป็นความกว้างรวมของทั้ง header-table และ body-table
// จำเป็นเพราะตอนนี้ table ใช้ table-layout: fixed (ดูเหตุผลที่ประกาศ .table css) ซึ่งต้องมีความกว้างรวม
// ของตารางที่ชัดเจน ไม่งั้น browser จะไม่รู้ว่าจะแบ่งพื้นที่คอลัมน์ตาม colgroup ยังไง
// ต้องเรียกทุกครั้งที่คอลัมน์ถูกสร้างใหม่ / ลาก Resize / กดรีเซ็ตขนาด
function syncTableWidths() {
    const cols = document.querySelectorAll('#header-colgroup col');
    let total = 0;
    cols.forEach(col => {
        const w = parseFloat(col.style.width) || 0;
        total += w;
    });
    const headerTable = document.getElementById('header-table');
    const bodyTable = document.getElementById('body-table');
    if (headerTable) headerTable.style.width = `${total}px`;
    if (bodyTable) bodyTable.style.width = `${total}px`;
}

// แก้บั๊ก: หลังจาก Resize/รีเซ็ตขนาดคอลัมน์หรือแถวด้วย JS บาง browser/GPU ไม่ยอม Repaint
// ตำแหน่งของ Element ที่เป็น position:sticky (thead, .sticky-col) ให้ถูกต้องทันที
// ทำให้เห็นภาพเก่าค้าง/ทะลุเข้าไปด้านหลัง วิธีแก้คือ "นัดจ์" scroll ของกล่องตารางเบาๆ
// (ขยับแล้วขยับกลับ 1px) เพื่อบังคับให้ browser คำนวณตำแหน่ง Sticky ใหม่ทั้งหมด
function forceStickyRepaint() {
    const wrap = document.getElementById('scroll-container');
    if (!wrap) return;
    const prevTop = wrap.scrollTop;
    const prevLeft = wrap.scrollLeft;
    wrap.scrollTop = prevTop + 1;
    wrap.scrollLeft = prevLeft + 1;
    // ใช้ requestAnimationFrame เพื่อให้ browser วาดเฟรมที่ขยับแล้วก่อน ค่อยขยับกลับที่เดิม
    requestAnimationFrame(() => {
        wrap.scrollTop = prevTop;
        wrap.scrollLeft = prevLeft;
    });
}

// --- ฟังก์ชันสำหรับการ Resize คอลัมน์ ---
function initResizers() {
    // เปลี่ยนจาก mousedown/mousemove/mouseup แบบเดิม (ผูก listener ไว้ที่ document) มาใช้ Pointer Events
    // ร่วมกับ setPointerCapture แทน เหตุผล: ของเดิมถ้าผู้ใช้ปล่อยเมาส์เร็วมาก/ปล่อยตอนเมาส์ออกนอกกรอบ
    // เบราว์เซอร์ หรือ event ไปโดน element/iframe อื่นแทรก บางครั้ง 'mouseup' จะไม่ยิงกลับมาที่ document เลย
    // ทำให้ listener 'mousemove' ตัวเดิมค้างอยู่ตลอดไป (ไม่เคยถูก removeEventListener) แล้วคอลัมน์ที่ลาก
    // ครั้งแรกจะขยายไปเรื่อยๆ ทุกครั้งที่ขยับเมาส์ในหน้าเว็บหลังจากนั้น (ตามที่ผู้ใช้เจอ: คอลัมน์แรกขยายเอง
    // ส่วนคอลัมน์อื่นลากไม่ได้ เพราะ listener ค้างตัวเก่ามาแย่งประมวลผลทุก mousemove ตลอด)
    // setPointerCapture การันตีว่า pointerup/pointercancel จะถูกส่งกลับมาที่ resizer element เดิมเสมอ
    // ไม่ว่าผู้ใช้จะปล่อยเมาส์ที่ตำแหน่งไหนในหน้าจอ จึงไม่มีทางเกิด listener ค้างแบบนี้ได้อีก

    let colResizeState = null; // เก็บสถานะการลากคอลัมน์ปัจจุบัน (มีได้แค่ 1 ตัวพร้อมกัน)

    function onColPointerMove(e) {
        if (!colResizeState) return;
        const newWidth = colResizeState.startWidth + (e.clientX - colResizeState.startX);
        if (newWidth > 30) { // ความกว้างขั้นต่ำ
            // ตั้งความกว้างผ่าน <col> ใน colgroup (คุมทั้ง header-table และ body-table พร้อมกัน)
            setColWidth(colResizeState.colKey, newWidth);
            if (colResizeState.isSticky) {
                setStickyColumns();
            }
        }
    }

    function endColResize(e) {
        if (!colResizeState) return;
        const { resizerEl, pointerId } = colResizeState;
        try { resizerEl.releasePointerCapture(pointerId); } catch (err) { /* เผื่อ pointer หมดอายุไปแล้ว */ }
        resizerEl.classList.remove('resizing');
        resizerEl.removeEventListener('pointermove', onColPointerMove);
        resizerEl.removeEventListener('pointerup', endColResize);
        resizerEl.removeEventListener('pointercancel', endColResize);
        colResizeState = null;
        forceStickyRepaint();
    }

    document.querySelectorAll('.resizer').forEach(resizer => {
        resizer.addEventListener('pointerdown', function(e) {
            // กันไว้เผื่อมีสถานะลากค้างจากรอบก่อน (ไม่ควรเกิดขึ้นแล้วเพราะมี pointer capture แต่ปลอดภัยไว้ก่อน)
            if (colResizeState) endColResize();

            const th = resizer.parentElement;
            resizer.setPointerCapture(e.pointerId);

            colResizeState = {
                pointerId: e.pointerId,
                resizerEl: resizer,
                colKey: th.dataset.colkey,
                startX: e.clientX,
                startWidth: th.offsetWidth, // เริ่มต้นคำนวณจากความกว้างปัจจุบัน
                isSticky: th.classList.contains('sticky-col')
            };

            resizer.classList.add('resizing');
            resizer.addEventListener('pointermove', onColPointerMove);
            resizer.addEventListener('pointerup', endColResize);
            resizer.addEventListener('pointercancel', endColResize);
            e.preventDefault();
        });
    });

    // --- ลากปรับความสูงแถวชื่อ Credit แนวตั้ง (Default 250px, ลากที่ขอบล่างของหัวคอลัมน์เพื่อปรับ) ---
    // ใช้ Pointer Events + setPointerCapture ด้วยเหตุผลเดียวกับด้านบน
    let rowResizeState = null;

    function onRowPointerMove(e) {
        if (!rowResizeState) return;
        const newHeight = rowResizeState.startHeight + (e.clientY - rowResizeState.startY);
        if (newHeight >= 60 && newHeight <= 900) { // ขั้นต่ำ/สูงสุดกันลากเพี้ยน
            creditRowHeight = newHeight;
            creditRowUserSet = true;
            applyCreditRowHeight(); // อัปเดต <style> เดียว มีผลกับทุกเซลล์ในแถวทันที ไม่ต้องไล่ set ทีละเซลล์
        }
    }

    function endRowResize(e) {
        if (!rowResizeState) return;
        const { resizerEl, pointerId } = rowResizeState;
        try { resizerEl.releasePointerCapture(pointerId); } catch (err) {}
        resizerEl.classList.remove('resizing');
        resizerEl.removeEventListener('pointermove', onRowPointerMove);
        resizerEl.removeEventListener('pointerup', endRowResize);
        resizerEl.removeEventListener('pointercancel', endRowResize);
        rowResizeState = null;
        forceStickyRepaint();
    }

    document.querySelectorAll('.row-resizer').forEach(resizer => {
        resizer.addEventListener('pointerdown', function(e) {
            e.preventDefault();
            e.stopPropagation();

            if (rowResizeState) endRowResize();

            resizer.setPointerCapture(e.pointerId);
            rowResizeState = {
                pointerId: e.pointerId,
                resizerEl: resizer,
                startY: e.clientY,
                startHeight: creditRowHeight
            };

            resizer.classList.add('resizing');
            resizer.addEventListener('pointermove', onRowPointerMove);
            resizer.addEventListener('pointerup', endRowResize);
            resizer.addEventListener('pointercancel', endRowResize);
        });
    });
}

// ฟังก์ชันจัดรูปแบบการแสดงผลข้อมูลในเซลล์ Certification (ภาพที่ 2)
function formatCertData(data) {
    if (!data) return '';
    
    const strData = String(data).trim();
    // ถ้าเป็น Yes, 1, √ หรือ √ ให้แสดงเครื่องหมายถูกสีดำ
    if (strData.toLowerCase() === 'yes' || strData === '1' || strData === '√' || strData === '✓') {
        return '<span class="cert-tick">√</span>';
    } 
    
    // ถ้ามีคำว่า √ และมีข้อความตามมา (เช่นในรูปแรก)
    if (strData.includes('√') || strData.includes('✓')) {
        let text = strData.replace(/√|✓/g, '').trim();
        return `<span class="cert-tick">√</span><br><span class="cert-data-text">${text}</span>`;
    }
    
    // ถ้าเป็นข้อความอื่นๆ ล้วนๆ (เช่น "คำนวณร่วมกับสินค้าอื่น" ในรูปที่ 2)
    return `<span class="cert-data-text">${strData}</span>`;
}

// 4. วาดข้อมูล (Tbody)
function applyFilters() {
    const q = elSearch.value.toLowerCase();

    // ตัวกรอง BU / Product Group เป็นแบบ Multi-select แล้ว: selectedBu/selectedGroup ว่าง = ไม่กรอง (แสดงทุกค่า)
    // ถ้ามีค่าอยู่ใน Set ให้แสดงเฉพาะแถวที่ค่าตรงกับตัวใดตัวหนึ่งที่เลือกไว้
    const data = masterData.filter(d =>
        (selectedBu.size === 0 || selectedBu.has(d.bu)) &&
        (selectedGroup.size === 0 || selectedGroup.has(d.group)) &&
        (d.name.toLowerCase().includes(q))
    );

    // เรียงลำดับตามคอลัมน์ที่ผู้ใช้เลือก (ถ้ามี) — ใช้ localeCompare รองรับภาษาไทย/อังกฤษปนกัน
    // หมายเหตุ: แถบสีเทาคั่นกลุ่ม (group-separator) ด้านล่างยังอิงจาก row.group เหมือนเดิม
    // ถ้าเรียงตามคอลัมน์อื่นที่ไม่ใช่ Product Group อาจเห็นแถบคั่นถี่ขึ้น ซึ่งเป็นพฤติกรรมที่ถูกต้อง
    // (แถบจะขึ้นทุกครั้งที่ค่า Product Group ของแถวเปลี่ยนไปจากแถวก่อนหน้า)
    if (currentSort.key) {
        data.sort((a, b) => {
            const av = (a[currentSort.key] ?? '').toString();
            const bv = (b[currentSort.key] ?? '').toString();
            return av.localeCompare(bv, ['th', 'en']) * currentSort.dir;
        });
    }

    elCount.textContent = data.length;

    if (data.length === 0) {
        elTbody.innerHTML = `<tr><td colspan="${totalLeafColumnCount}" class="py-8 text-gray-500 text-center bg-white">ไม่พบข้อมูล</td></tr>`;
        return;
    }

    let prevGroup = null;
    // ใช้ Array + join แทนการต่อ string ด้วย += ในลูปยาวๆ ลดการสร้าง string ชั่วคราวซ้ำๆ
    const chunks = [];

    data.forEach(row => {
        // แทรกแถบสีเทาคั่นกลุ่ม เมื่อ Group เปลี่ยน
        if (prevGroup !== null && prevGroup !== row.group) {
            chunks.push(`<tr class="group-separator"><td colspan="${totalLeafColumnCount}"></td></tr>`);
        }
        prevGroup = row.group;

        const rowKey = rowKeyOf(row);
        const isSelected = selectedRows.has(rowKey);
        chunks.push(`<tr class="bg-white${isSelected ? ' selected-row' : ''}" data-rowkey="${escAttr(rowKey)}">`);

        // คอลัมน์ข้อมูลสินค้า (Sticky)
        chunks.push(`<td class="sticky-col text-left" data-col="group" data-colkey="p:group">${row.group}</td>`);
        chunks.push(`<td class="sticky-col" data-col="bu" data-colkey="p:bu">${row.bu}</td>`);
        chunks.push(`<td class="sticky-col text-left" data-col="cat" data-colkey="p:cat">${row.cat}</td>`);
        chunks.push(`<td class="sticky-col text-left font-medium" data-col="name" data-colkey="p:name" style="white-space:normal;"><span class="row-check" title="${rowCheckTip()}"></span>${row.name}</td>`);

        // คอลัมน์ Green Attributes
        GREEN_ATTRS.forEach(attr => {
            const hasAttr = row.attrs[attr.id];
            // เซลล์สีเหลืองส้ม ถ้ามี (ภาพแรก)
            const cellClass = hasAttr ? 'cell-highlight-attr' : '';
            const dot = hasAttr ? '<span class="dot"></span>' : '';
            chunks.push(`<td class="${cellClass}" data-colkey="attr:${attr.id}">${dot}</td>`);
        });

        // คอลัมน์ Certification
        let isFirstCert = true;
        for (const certName in certStructure) {
            if (!activeCerts.has(certName)) continue; // ข้ามถ้าผู้ใช้ปิดไม่ให้แสดง

            for (const catName in certStructure[certName]) {
                // ค้นหาว่าใน Category นี้ ตัวไหนเป็นตัวสุดท้าย เพื่อตีเส้นประ
                const credits = certStructure[certName][catName];

                credits.forEach((cred, index) => {
                    // ใช้ cred.key (identity ผสม) แทน cred.name เดิม — ดูเหตุผลเดียวกับ colKey ด้านบน
                    const key = `${certName}|${catName}|${cred.key}`;
                    // ในระบบเดิมเก็บแค่ true/false แต่เราจะอ่านค่าจริงๆ มาจาก Mapped Column (ปรับปรุงตอน processData)
                    // เพื่อความเข้ากันได้ จะเช็คว่ามีใน certs ไหม
                    const certValue = row.certs[key];

                    // ภาพที่ 2: ไฮไลท์พื้นหลังสีฟ้า และแสดงเนื้อหา
                    const cellClass = certValue ? 'cell-highlight-cert' : '';
                    const cellContent = certValue ? formatCertData(certValue) : '';

                    // จัดการเส้นแบ่ง Cert หลัก (เส้นทึบ) กับเส้นแบ่งปกติ (เส้นประ)
                    let extraStyle = '';
                    if (isFirstCert && cred === credits[0]) {
                        // อันแรกสุด ไม่ต้องตีเส้นซ้ายทึบซ้ำ เพราะ Product name ตีแล้ว
                    } else if (cred === credits[0] && catName === Object.keys(certStructure[certName])[0]) {
                        // เริ่ม Cert ตัวใหม่ ตีเส้นซ้ายทึบ
                        extraStyle += 'border-left: 2px solid black; ';
                    }

                    // เส้นแบ่งคอลัมน์ระหว่าง Credit: เปลี่ยนจากเส้นประ/เส้นจุดสีเทาเดิม เป็นเส้นทึบสีดำหนา
                    // ให้เหมือนกันหมดทั้งตาราง (ตรงกับเส้นในแถว Header ด้านบน)
                    extraStyle += 'border-right: 2px solid #000; ';

                    const colKey = `cert:${key}`;
                    chunks.push(`<td class="${cellClass}" data-colkey="${escAttr(colKey)}" style="${extraStyle}">${cellContent}</td>`);
                });
            }
            isFirstCert = false;
        }
        chunks.push(`</tr>`);
    });

    elTbody.innerHTML = chunks.join('');

    // คอลัมน์ที่เคยถูกเลือกไว้ ต้องคืน class ให้เซลล์ชุดใหม่ที่เพิ่งสร้าง (เดิม sticky ใช้ style.left ทีละเซลล์
    // ตอนนี้ตำแหน่ง sticky ผูกกับ [data-col] ผ่าน <style> ที่ตั้งไว้ครั้งเดียวหลังสร้าง header แล้ว จึงไม่ต้องเรียกซ้ำที่นี่)
    applyColumnHighlightClasses();

    // จำนวนแถวเปลี่ยน (กรอง/ค้นหา) อาจทำให้ scrollbar แนวตั้งของ scroll-container ปรากฏ/หายไป
    // ต้องคำนวณ gutter ใหม่ทุกครั้ง ไม่งั้นคอลัมน์ header กับ body จะเลื่อนไม่สุดตรงกันตอนดันไปขวาสุด
    syncHeaderScrollGutter();
}

// 2. ประมวลผลข้อมูล (Pivot) — รองรับทั้งชื่อคอลัมน์เดิมและชื่อคอลัมน์ไฟล์ใหม่
function processData(rawData) {
    masterRawRows = rawData; // แถวดิบทั้งไฟล์ (ก่อนกรอง BU) — ใช้สร้างรายการเอกสารที่ต้องมีใน Link Master
    const prodMap = new Map();
    certStructure = {};
    filters.bu.clear(); filters.group.clear();

    rawData.forEach(row => {
        const pName = row['Products'];
        if (!pName) return;

        const group = row['Product Group'] || '';
        const bu = row['BU'] || '';
        const cat = row['Category'] || '';
        const pId = `${group}_${bu}_${pName}`;
        if (!inDocScope(bu)) return; // ผู้ใช้ที่จำกัด BU เห็นเฉพาะแถวของ BU ตัวเอง

        if (bu) filters.bu.add(bu);
        if (group) filters.group.add(group);

        // สร้างแถวสินค้าถ้ายังไม่มี
        if (!prodMap.has(pId)) {
            prodMap.set(pId, {
                group, bu, cat, name: pName,
                attrs: {}, // เก็บ Green Attributes
                certs: {}  // เก็บ Certification Credits
            });
        }
        const prod = prodMap.get(pId);

        // ดึงค่า Green Attributes
        GREEN_ATTRS.forEach(attr => {
            const val = row[attr.id];
            // สมมติว่าถ้ามีค่า ให้ถือว่ามี attribute นี้
            if (val && val.toString().toLowerCase() !== 'no' && val.toString().trim() !== '') {
                prod.attrs[attr.id] = true;
            }
        });

        // --- แก้ไข: ดึงข้อมูล Certification ให้รองรับชื่อคอลัมน์ใหม่ (Sub Category, Score, Document) ---
        const certName = row['Building Certification'];
        // หา Category ฝั่ง Cert (รองรับกรณีโดนเปลี่ยนชื่อตอนอ่านไฟล์ หรือไฟล์ใหม่มีแค่ Category เดียว)
        // หมายเหตุ (แก้บั๊ก): เดิมใช้ || ไล่ทีละคอลัมน์ ซึ่งจะปนกันไม่ออกระหว่าง "ไม่มีคอลัมน์นี้เลย"
        // กับ "มีคอลัมน์นี้แต่ค่าว่างจริงๆ ตามข้อมูลต้นฉบับ" (เช่น Scheme อย่าง JCI ที่ Category ว่าง
        // ทุกแถวโดยตั้งใจ) ทำให้ตกไปใช้ค่า Category ของสินค้าแทนแบบผิดๆ (คนละความหมายกันเลย)
        // เปลี่ยนมาเช็คว่าคีย์นั้น "มีอยู่ในแถวหรือไม่" (in) แทนการเช็คค่าความจริง (truthy)
        const certCat = ('CertCategory' in row) ? row['CertCategory']
            : ('Category (Cert)' in row) ? row['Category (Cert)']
            : row['Category'];
        // รองรับทั้งชื่อเดิม (Credit) และชื่อใหม่ (Sub Category)
        const credit = row['Sub Category'] || row['Credit']; 
        // รองรับทั้งชื่อเดิม (Point) และชื่อใหม่ (Score)
        const pt = row['Score'] || row['Point'];
        // รองรับทั้งชื่อเดิม (Requirement) และชื่อใหม่ (Document)
        const req = row['Document'] || row['Requirement'];
        
        const isMapped = row['Mapped'];
        const rawMark = row['Certification Mark'];

        // ตรวจสอบเงื่อนไขว่าแถวนี้เป็น Credit ของ Certification ไหม (ต้องมีชื่อ Cert + ชื่อ Credit)
        // หมายเหตุ (แก้บั๊ก): เดิมเงื่อนไขนี้บังคับว่า certCat ต้องมีค่าด้วย (ห้ามว่าง) ทำให้ Scheme ที่
        // ไม่มี Category ย่อยจริงๆ ตามข้อมูลต้นฉบับ (เช่น JCI ซึ่ง Category ว่างทุกแถว) ถูกข้ามทั้ง Scheme
        // ไปเลยแบบเงียบๆ — ทั้งที่ Building Certification + Credit มีข้อมูลครบ ไม่ได้ขาดอะไรจริงๆ
        // certCat จึงเปลี่ยนเป็น optional (ใช้ '' แทนถ้าไม่มี) ไม่ใช่เงื่อนไขที่ทำให้ทั้งแถวถูกข้าม
        if (certName && credit) {
            const certCatKey = certCat || ''; // Scheme ที่ไม่มี Category ย่อย (เช่น JCI) จะได้คีย์ว่าง แทนที่จะหายไปทั้ง Scheme

            let isValid = false;
            let certMark = '√';

            // 1. ถ้ามีคอลัมน์ Mapped และระบุว่า Yes
            if (isMapped && (isMapped.toString().toLowerCase() === 'yes' || isMapped.toString() === '1')) {
                isValid = true;
                if(rawMark) certMark = rawMark;
            } 
            // 2. ถ้ามีคอลัมน์ Mapped แต่ระบุว่า No ให้ข้ามไปเลย
            else if (isMapped && (isMapped.toString().toLowerCase() === 'no' || isMapped.toString() === '0')) {
                isValid = false;
            }
            // 3. ถ้าไม่มีคำว่า Yes/No ตรงๆ แต่มีการพิมพ์สัญลักษณ์อะไรสักอย่างใน Certification Mark
            else if (rawMark && rawMark.toString().trim() !== '') {
                isValid = true;
                certMark = rawMark;
            }
            // 4. กรณีไฟล์ใหม่ "ตัดคอลัมน์ Mapped ทิ้งไปแล้ว" ให้ถือว่าบรรทัดไหนที่มีข้อมูลอยู่ใน Sheet คือ Map แล้ว
            else if (!isMapped && !rawMark) {
                isValid = true;
            }

            // สร้างโครงสร้างหัวตาราง (Tree) เสมอ ไม่ว่าสินค้าแถวนี้จะ Mapped=Yes หรือ No ก็ตาม
            // (แก้บั๊ก: เดิมสร้างเฉพาะตอน isValid=true เท่านั้น ทำให้ Credit ที่ไม่มีสินค้าตัวไหนเลย
            // Mapped=Yes ในทั้งไฟล์ ถูกซ่อนทั้งคอลัมน์แบบเงียบๆ ไม่มีทางรู้ว่า Credit นั้นมีอยู่ในข้อมูล)
            if (!certStructure[certName]) certStructure[certName] = {};
            if (!certStructure[certName][certCatKey]) certStructure[certName][certCatKey] = new Map();

            // แก้บั๊ก: เดิมใช้ Sub Category (credit) เพียวๆ เป็น key แต่บางกรณี Sub Category ข้อความ
            // ซ้ำกันได้จริงๆ ในข้อมูลต้นฉบับ โดยแยกกันด้วย Document ที่ต่างกัน (เช่น JCI ข้อ
            // "3. Healthcare Organization Management..." มี 3 รายการซ้อนกัน แยกด้วย Document
            // VOC/Asbestos/Lead — หรือ WELL "X01.3 Material Restrictions, Restrict Lead" แยกด้วย
            // Document "Lead (paint)"/"Lead (material for water)") ถ้าใช้ credit เพียวๆ เป็น key
            // รายการที่ 2-3 จะถูกมองว่า "มีคอลัมน์นี้อยู่แล้ว" แล้วโดนข้ามไปเงียบๆ ทั้งคอลัมน์ ทั้งที่
            // เป็นคนละข้อกำหนดกันจริงๆ — เปลี่ยนเป็น key ผสม (Sub Category + Score + Document) แทน
            // ส่วนข้อความที่แสดงบนหัวตาราง (name) ยังคงเป็น Sub Category เดิม ไม่กระทบการแสดงผล
            // ใส่ certCatKey (Category ฝั่ง Cert เช่น SS/WE/MR หรือว่างสำหรับ JCI) เข้าไปใน key ให้ครบ
            // ด้วย แม้ว่าโครงสร้าง certStructure[certName][certCatKey] จะแยกตาม Category นี้อยู่แล้ว
            // ก็ตาม (ใส่ซ้ำแบบตั้งใจ กัน key ไม่ unique เองในตัวถ้าในอนาคตมีการปรับโครงสร้างเป็น
            // flat map เดียว) — ใช้ certCatKey ฝั่ง Cert เท่านั้น ห้ามใช้ Category ฝั่งสินค้า (cat/row['Category'])
            // เพราะ Category ฝั่งสินค้าเป็นคุณสมบัติของสินค้าแต่ละตัว ไม่ใช่ของตัว Credit เอง
            const creditKey = JSON.stringify([certCatKey, credit, pt, req]);
            if (!certStructure[certName][certCatKey].has(creditKey)) {
                // เก็บชื่อที่จะแสดงผล (Sub Category) แยกจาก key ที่ใช้อ้างอิงภายใน
                certStructure[certName][certCatKey].set(creditKey, { name: credit, point: pt || '', req: req || '' });
            }

            // บันทึกเครื่องหมาย/ข้อความ ลงในสินค้านั้นๆ เฉพาะตอนที่ Mapped จริงเท่านั้น (ไม่กระทบหัวตาราง)
            // ใช้ creditKey ผสมตัวเดียวกับข้างบน ไม่ใช่ credit เพียวๆ — กันไม่ให้ Mapped ของรายการที่ 2-3
            // (Document ต่างกันแต่ Sub Category ข้อความซ้ำ) เขียนทับ Mapped ของรายการแรกที่บันทึกไว้ก่อน
            if (isValid) {
                const mapKey = `${certName}|${certCatKey}|${creditKey}`;
                prod.certs[mapKey] = certMark; 
            }
        }
    });

    masterData = Array.from(prodMap.values());

    // แปลง Map กลับเป็น Array สำหรับวาดตาราง และคำนวณ Colspan
    activeCerts.clear();
    for(let name in certStructure) {
        activeCerts.add(name); // ให้แสดงทุก Cert เป็นค่าเริ่มต้น
        for(let cat in certStructure[name]) {
            certStructure[name][cat] = Array.from(certStructure[name][cat].entries()).map(([k, v]) => ({key: k, ...v}));
        }
    }

    // อัปโหลดไฟล์ใหม่ = ล้างสถานะ Highlight เดิมทิ้ง (คีย์ของแถว/คอลัมน์อาจไม่ตรงกับข้อมูลชุดใหม่)
    selectedRows.clear();
    selectedCols.clear();
    updateLeadBar();

    renderDashboard();
    refreshDocScope();
}

// --- ตัวกรอง BU / Product Group แบบ Multi-select ---
// สร้างรายการ Checkbox ใหม่ทั้งหมดใน Panel (เรียกตอนโหลดข้อมูลใหม่ ค่าตัวเลือกอาจเปลี่ยน)
function buildMsFilterPanel(panelEl, valuesSet, selectedSet, onChangeUi) {
    const values = Array.from(valuesSet).sort((a, b) => a.localeCompare(b, ['th', 'en']));
    let html = `<label class="ms-filter-item ms-select-all-item">
                    <input type="checkbox" class="ms-select-all-cb">
                    เลือกทั้งหมด
                </label>`;
    values.forEach(v => {
        const safe = String(v).replace(/"/g, '&quot;');
        html += `<label class="ms-filter-item">
                    <input type="checkbox" class="ms-item-cb" value="${safe}">
                    <span>${v}</span>
                </label>`;
    });
    panelEl.innerHTML = html;

    const selectAllCb = panelEl.querySelector('.ms-select-all-cb');
    const itemCbs = Array.from(panelEl.querySelectorAll('.ms-item-cb'));

    selectAllCb.addEventListener('change', () => {
        if (selectAllCb.checked) {
            values.forEach(v => selectedSet.add(v));
        } else {
            selectedSet.clear();
        }
        itemCbs.forEach(cb => cb.checked = selectAllCb.checked);
        onChangeUi();
        applyFilters();
    });

    itemCbs.forEach(cb => {
        cb.addEventListener('change', () => {
            if (cb.checked) selectedSet.add(cb.value); else selectedSet.delete(cb.value);
            selectAllCb.checked = (values.length > 0 && selectedSet.size === values.length);
            onChangeUi();
            applyFilters();
        });
    });
}

// อัปเดตข้อความบนปุ่ม ให้สรุปสถานะการเลือกปัจจุบัน (ว่าง/เลือก 1 ค่า/เลือกหลายค่า)
function updateMsFilterUi(labelEl, selectedSet, defaultText) {
    if (selectedSet.size === 0) {
        labelEl.textContent = defaultText;
    } else if (selectedSet.size === 1) {
        labelEl.textContent = Array.from(selectedSet)[0];
    } else {
        labelEl.textContent = `เลือกไว้ ${selectedSet.size} รายการ`;
    }
}
function updateMsFilterUiBu() { updateMsFilterUi(elMsFilterBuLabel, selectedBu, 'ทุก BU'); }
function updateMsFilterUiGroup() { updateMsFilterUi(elMsFilterGroupLabel, selectedGroup, 'ทุก Product Group'); }

// เปิด/ปิด Panel ตัวกรอง (ปิด Panel อื่นก่อนเสมอ กันเปิดซ้อนกันหลายอัน)
function toggleMsFilterPanel(panelEl) {
    const isHidden = panelEl.classList.contains('hidden');
    setNavMenuOpen(false); // ปิดเมนู Burger ด้วย กันเปิดซ้อนกัน
    document.querySelectorAll('.ms-filter-panel').forEach(p => p.classList.add('hidden'));
    if (isHidden) panelEl.classList.remove('hidden');
}
elMsFilterBuBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMsFilterPanel(elMsFilterBuPanel); });
elMsFilterGroupBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMsFilterPanel(elMsFilterGroupPanel); });
document.getElementById('cert-dd-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleMsFilterPanel(document.getElementById('cert-dd-panel')); });
// คลิกภายใน Panel เอง (เช่นติ๊ก Checkbox) ไม่ควรทำให้ Panel ปิดจาก document listener ด้านล่าง
elMsFilterBuPanel.addEventListener('click', (e) => e.stopPropagation());
elMsFilterGroupPanel.addEventListener('click', (e) => e.stopPropagation());
// คลิกนอกพื้นที่ตัวกรองทั้งหมด ให้ปิดทุก Panel ที่เปิดอยู่
document.addEventListener('click', (e) => {
    if (!e.target.closest('.ms-filter')) {
        document.querySelectorAll('.ms-filter-panel').forEach(p => p.classList.add('hidden'));
    }
});

// --- เมนูหลัก (ปุ่ม Burger): สลับหน้า Main / Document / Health Check / Setting ---
// หน้า Main = Dashboard ข้อมูลจาก Google Drive เดิม ส่วนหน้าอื่นยังเป็นหน้าเปล่า (placeholder-page)
// การสลับหน้าแค่ซ่อน/แสดง element ที่มี class "main-only" ไม่ได้ลบข้อมูล/ตัวกรอง/Highlight ที่ทำค้างไว้
const NAV_PAGES = {
    main: 'Green Products',
    document: 'Green Document',
    health: 'Health Check',
    setting: 'Setting'
};
const elNavMenuBtn = document.getElementById('nav-menu-btn');
const elNavMenuPanel = document.getElementById('nav-menu-panel');
const elPageTitle = document.getElementById('page-title');
const elPlaceholderPage = document.getElementById('placeholder-page');

function setNavMenuOpen(open) {
    elNavMenuPanel.classList.toggle('page-hidden', !open);
    elNavMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function showPage(page) {
    if (!NAV_PAGES[page]) return;
    if (gateAccessMode === 'external' && page !== 'main') return; // External เห็นเฉพาะตารางหน้า Main
    if (gateDocScope && page === 'setting') return; // ผู้ใช้ที่จำกัด BU ไม่เห็นหน้า Setting (ตั้งค่าทั้งระบบ + รายชื่อผู้ใช้)
    const isMain = page === 'main';
    elPageTitle.textContent = NAV_PAGES[page];
    document.querySelectorAll('.main-only').forEach(el => el.classList.toggle('page-hidden', !isMain));
    // ทุกเมนูมีหน้าของตัวเองแล้ว — placeholder-page เก็บไว้สำหรับเมนูใหม่ในอนาคตที่ยังไม่มีหน้า
    const pageEls = { document: elDocPage, health: elHealthPage, setting: elSettingPage };
    Object.entries(pageEls).forEach(([key, el]) => el.classList.toggle('page-hidden', page !== key));
    elPlaceholderPage.classList.toggle('page-hidden', isMain || !!pageEls[page]);
    if (page === 'document') ensureDocumentData(false);
    if (page === 'health') ensureHealthData(false);
    if (page === 'setting') openSettingPage();
    elNavMenuPanel.querySelectorAll('.nav-menu-item').forEach(item => {
        item.classList.toggle('active', item.dataset.page === page);
    });
    setNavMenuOpen(false);
    if (isMain) {
        // ตารางเพิ่งกลับมาแสดง ต้องวัด scrollbar/ตำแหน่ง Sticky ใหม่ (ตอนซ่อนอยู่วัดได้เป็น 0)
        setStickyColumns();
        syncHeaderScrollGutter();
    }
}

elNavMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll('.ms-filter-panel').forEach(p => p.classList.add('hidden'));
    setNavMenuOpen(elNavMenuPanel.classList.contains('page-hidden'));
});
elNavMenuPanel.addEventListener('click', (e) => {
    e.stopPropagation();
    const item = e.target.closest('.nav-menu-item');
    if (item) showPage(item.dataset.page);
});
document.addEventListener('click', () => setNavMenuOpen(false));
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setNavMenuOpen(false);
});


// --- รีเซ็ตขนาดคอลัมน์/แถวที่ผู้ใช้เคยลากปรับเอง กลับเป็นค่า Default ---
function resetColumnWidths() {
    // data-default-width ตอนนี้อยู่บน <col> ใน colgroup (ทั้ง header-table และ body-table)
    document.querySelectorAll('col[data-default-width]').forEach(col => {
        const w = col.getAttribute('data-default-width');
        col.style.width = `${w}px`;
    });
    syncTableWidths(); // ความกว้างรวมของตารางเปลี่ยนไปตามคอลัมน์ที่รีเซ็ต ต้องคำนวณใหม่ (table-layout: fixed)
    // คอลัมน์ Product/BU/Category/ชื่อสินค้า เป็น Sticky Column ต้องคำนวณตำแหน่ง left ใหม่หลังความกว้างเปลี่ยน
    setStickyColumns();
}
function resetRowHeight() {
    creditRowUserSet = false;
    creditRowHeight = defaultCreditRowHeight();
    applyCreditRowHeight();
}
// ย่อ/ขยายหน้าต่าง (หรือเปลี่ยน Zoom) → ปรับความสูงหัวแนวตั้งตามจอใหม่ ถ้าผู้ใช้ยังไม่ได้ลากปรับเอง
window.addEventListener('resize', debounce(() => {
    if (creditRowUserSet) return;
    const h = defaultCreditRowHeight();
    if (h === creditRowHeight) return;
    creditRowHeight = h;
    applyCreditRowHeight();
    forceStickyRepaint();
}, 200));
document.getElementById('btn-reset-resize').addEventListener('click', () => {
    resetColumnWidths();
    resetRowHeight();
    forceStickyRepaint(); // กันภาพเก่าค้าง/ทะลุ หลังปรับขนาดกลับเป็น Default (ดูเหตุผลที่ forceStickyRepaint())
});
