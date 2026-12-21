// GreenCat — หน้า Setting: แก้กติกาแบบฉบับร่าง แล้วกดบันทึก
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// หน้า SETTING — แก้กติกาเป็น "ฉบับร่าง" (stDraft) ก่อน กดบันทึกแล้วจึงมีผลกับหน้า Document / Health Check
// สิทธิ์: Role เดียว — ทุกคนที่ Login เข้าเว็บได้ แก้ Setting ได้
// ============================================================================
const elSettingPage = document.getElementById('setting-page');
const elStBody = document.getElementById('st-body');
let stDraft = cloneSettings(appSettings);
let stDirty = false;
let stTestName = '';
let stNotice = '';

function openSettingPage() {
    if (!stDirty) stDraft = cloneSettings(appSettings);
    renderSettingPage();
    if (!docState.loaded) loadDocs(false); // ข้อมูลจริงใช้แสดง "ค่าที่พบ" — โหลดเสร็จแล้ว onDocsChanged จะวาดหน้านี้ใหม่
}

// สแกนข้อมูลจริง → ค่าที่พบ + จำนวน (ใช้แสดงในส่วน "ค่าที่อนุญาต")
function detectValues(docs, s) {
    const types = new Map(), prefixes = new Map(), bus = new Map();
    const sep = s.fileName.separator || '';
    docs.forEach(d => {
        if (d.rawTypeCode) {
            const t = types.get(d.rawTypeCode) || { count: 0, full: d.typeFull };
            t.count++; types.set(d.rawTypeCode, t);
        }
        if (d.bu && d.bu !== '-') bus.set(d.bu, (bus.get(d.bu) || 0) + 1);
        const n = d.docName;
        if (sep && n.includes(sep) && !/^https?:\/\//i.test(n)) {
            const p = n.split(sep)[0].trim();
            if (p && p.length <= 30) prefixes.set(p, (prefixes.get(p) || 0) + 1);
        }
    });
    return { types, prefixes, bus };
}

// ผลของรูปแบบชื่อไฟล์ (ฉบับร่าง) กับข้อมูลจริง — ไม่นับช่องที่เป็น URL หรือหลายไฟล์ในช่องเดียว (มีกฎแยก)
function stLiveStats() {
    const compiled = buildFileNameRegex(stDraft.fileName);
    let total = 0, pass = 0;
    const fails = [];
    docState.docs.forEach(d => {
        const n = d.docName;
        if (/^https?:\/\//i.test(n) || /\n/.test(n) || (n.match(/\.(pdf|docx?|xlsx?|pptx?|jpe?g|png)\b/gi) || []).length > 1) return;
        total++;
        const r = checkFileName(n, stDraft, compiled);
        if (r.ok) pass++;
        else if (fails.length < 6) fails.push({ name: n, why: r.checks.filter(c => !c.ok).map(c => c.msg).join(' · ') });
    });
    return { total, pass, fails };
}

function stTestHtml() {
    const name = stTestName || exampleFileName(stDraft);
    if (!name) return '<span class="hc-note">พิมพ์ชื่อไฟล์เพื่อทดสอบ</span>';
    const r = checkFileName(name, stDraft);
    return r.checks.map(c => `<span class="st-chk ${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${escAttr(c.label)}: ${escAttr(c.msg)}</span>`).join('')
        + `<span class="st-chk ${r.ok ? 'ok' : 'bad'}" style="font-weight:700">${r.ok ? 'ผ่าน' : 'ไม่ผ่าน'}</span>`;
}

function stLiveHtml() {
    if (!docState.loaded) return '<span class="hc-note">กำลังโหลดข้อมูลจริงเพื่อทดสอบ...</span>';
    const st = stLiveStats();
    const pct = st.total ? Math.round(100 * st.pass / st.total) : 0;
    const src = docState.source.kind === 'mock' ? ' (ข้อมูลตัวอย่าง)' : '';
    return `<div class="st-livebar">
            <span>กับข้อมูลจริง${src}: ผ่าน <b>${st.pass.toLocaleString()}</b> / ${st.total.toLocaleString()} ชื่อไฟล์ (${pct}%)</span>
            <div class="hc-bar"><i style="width:${pct}%;background:${hcScoreColor(pct)}"></i></div>
            <button type="button" class="btn-pill btn-pill-gray" data-st-goto="fmt_pattern">ดูรายการที่ไม่ผ่านในหน้า Health Check</button>
        </div>
        ${st.fails.length ? `<div class="hc-note">ตัวอย่างที่ไม่ผ่าน:</div><ul class="hc-note" style="margin-left:18px;list-style:disc">${st.fails.map(f =>
            `<li><span class="mono">${escAttr(f.name)}</span> — ${escAttr(f.why)}</li>`).join('')}</ul>` : ''}
        ${stDirty ? '<div class="hc-note">* ผลในหน้า Health Check ใช้ค่าที่ "บันทึก" แล้วเท่านั้น</div>' : ''}`;
}

// อัปเดตเฉพาะส่วนที่เปลี่ยนตามการพิมพ์ (ไม่วาดทั้งหน้าใหม่ เพื่อไม่ให้ช่องที่กำลังพิมพ์หลุดโฟกัส)
function refreshSettingDynamic() {
    const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    set('st-pattern', `รูปแบบ: ${escAttr(describeFileNamePattern(stDraft.fileName))}`);
    set('st-test-result', stTestHtml());
    set('st-live', stLiveHtml());
    set('st-dirty', stDirtyHtml());
    const testInput = document.getElementById('st-test');
    if (testInput && !stTestName) testInput.placeholder = exampleFileName(stDraft) || 'พิมพ์ชื่อไฟล์...';
}
function stDirtyHtml() {
    if (stNotice) return `<span style="color:#15803d">${escAttr(stNotice)}</span>`;
    return stDirty ? '● มีการแก้ไขที่ยังไม่ได้บันทึก' : '';
}

function stAllowTable(kind, rows, opts) {
    // rows: [{ value, count, full, allowed, isNew, missing }]
    const body = rows.map(r => `<tr class="${r.isNew ? 'st-new' : ''} ${r.missing ? 'st-missing' : ''}">
            <td style="width:28px"><input type="checkbox" data-st-allow="${kind}" value="${escAttr(r.value)}" ${r.allowed ? 'checked' : ''}></td>
            <td><b>${escAttr(r.value)}</b>${r.isNew ? '<span class="st-tag new">พบใหม่</span>' : ''}${r.missing ? '<span class="st-tag missing">ไม่พบในข้อมูล</span>' : ''}
                ${opts.showFull && r.full && r.full !== r.value ? `<div class="hc-note" style="margin:0">${escAttr(r.full)}</div>` : ''}</td>
            <td class="num">${r.count.toLocaleString()}</td>
        </tr>`).join('');
    const newCount = rows.filter(r => r.isNew).length;
    return `<div class="st-scroll"><table class="st-table"><thead><tr><th></th><th>ค่า</th><th style="text-align:right">พบ (แถว)</th></tr></thead><tbody>${body}</tbody></table></div>
        ${newCount ? `<button type="button" class="btn-pill btn-pill-orange" style="margin-top:6px" data-st-accept-all="${kind}">อนุญาตค่าที่พบใหม่ทั้งหมด (${newCount})</button>` : ''}`;
}

function stAllowRows(found, allowedList, fullOf) {
    const rows = [...found.entries()].map(([value, info]) => {
        const count = typeof info === 'number' ? info : info.count;
        const allowed = ciIncludes(allowedList, value);
        return { value, count, full: fullOf ? fullOf(info) : '', allowed, isNew: !allowed };
    });
    allowedList.forEach(v => {
        if (![...found.keys()].some(k => k.toLowerCase() === v.toLowerCase())) rows.push({ value: v, count: 0, allowed: true, missing: true });
    });
    return rows.sort((a, b) => b.isNew - a.isNew || b.count - a.count || a.value.localeCompare(b.value));
}

function renderSettingPage() {
    const s = stDraft;
    const fn = s.fileName;
    const used = new Set(fn.parts.map(p => p.key).filter(k => k !== 'text'));
    const partsHtml = fn.parts.map((p, i) => {
        const opts = Object.entries(FILENAME_PART_DEFS).map(([k, def]) =>
            `<option value="${k}" ${k === p.key ? 'selected' : ''} ${k !== p.key && k !== 'text' && used.has(k) ? 'disabled' : ''}>${def.label}</option>`).join('');
        return `${i > 0 ? `<span class="st-sep">${escAttr(fn.separator || '·')}</span>` : ''}
            <span class="st-part">
                <select data-st-part-key="${i}" aria-label="ส่วนที่ ${i + 1}">${opts}</select>
                ${p.key === 'text' ? `<input type="text" data-st-part-text="${i}" value="${escAttr(p.text || '')}" placeholder="ข้อความ">` : ''}
                <label class="st-inline" title="ส่วนนี้ไม่ต้องมีก็ได้"><input type="checkbox" data-st-part-opt="${i}" ${p.optional ? 'checked' : ''}>ไม่บังคับ</label>
                <button type="button" data-st-part-del="${i}" title="ลบส่วนนี้" ${fn.parts.length <= 1 ? 'disabled' : ''}>✕</button>
            </span>`;
    }).join('');

    const found = detectValues(docState.docs, s);
    const typeRows = stAllowRows(found.types, s.allowed.types, info => info.full);
    const buRows = stAllowRows(found.bus, s.allowed.bus);
    const prefixKeys = new Set([...found.prefixes.keys(), ...Object.keys(s.allowed.prefixMap)]);
    const prefixRows = [...prefixKeys].map(p => {
        const count = found.prefixes.get(p) || 0;
        const mapped = prefixToType(s, p);
        return { p, count, mapped, isNew: !mapped, missing: count === 0 };
    }).sort((a, b) => b.isNew - a.isNew || b.count - a.count || a.p.localeCompare(b.p));
    const typeOptions = sel => `<option value="">— ไม่อนุญาต —</option>` + s.allowed.types.map(t => `<option value="${escAttr(t)}" ${t === sel ? 'selected' : ''}>${escAttr(t)}</option>`).join('')
        + `<option value="${ST_NEW_TYPE}">+ เพิ่มประเภทใหม่…</option>`;
    const prefixTable = `<div class="st-scroll"><table class="st-table"><thead><tr><th>คำนำหน้า</th><th style="text-align:right">พบ</th><th>= ประเภท</th></tr></thead><tbody>${prefixRows.map(r =>
        `<tr class="${r.isNew ? 'st-new' : ''} ${r.missing ? 'st-missing' : ''}">
            <td><b>${escAttr(r.p)}</b>${r.isNew ? '<span class="st-tag new">พบใหม่</span>' : ''}${r.missing ? '<span class="st-tag missing">ไม่พบ</span>' : ''}</td>
            <td class="num">${r.count}</td>
            <td><select class="doc-select" style="padding:2px 6px" data-st-prefix="${escAttr(r.p)}">${typeOptions(r.mapped)}</select></td>
        </tr>`).join('')}</tbody></table></div>`;

    const labelCard = stLabelMapCard(s) + stTypesCard(s);

    const srcNote = !docState.loaded ? 'กำลังโหลดข้อมูล...' : `${docState.source.label} · ${docState.docs.length.toLocaleString()} เอกสาร`;

    const catOrder = HC_CATEGORIES.map(c => c.id);
    const ruleRows = Object.entries(HC_RULES).sort((a, b) => catOrder.indexOf(a[1].cat) - catOrder.indexOf(b[1].cat)).map(([id, def]) => {
        const r = s.rules[id];
        return `<tr>
            <td style="white-space:nowrap;color:#6b7280">${escAttr(hcCatLabel(def.cat))}</td>
            <td>${escAttr(def.label)}</td>
            <td><label class="st-inline"><input type="checkbox" data-st-rule-on="${id}" ${r.on ? 'checked' : ''}>เปิด</label></td>
            <td><select class="doc-select" style="padding:2px 6px" data-st-rule-sev="${id}" ${r.on ? '' : 'disabled'}>
                ${['high', 'medium', 'low'].map(v => `<option value="${v}" ${r.sev === v ? 'selected' : ''}>${HC_SEVERITY_LABEL[v]}</option>`).join('')}</select></td>
            <td style="color:#6b7280">${escAttr(def.fix)}</td>
        </tr>`;
    }).join('');

    const userRows = USERS_LIST.map(u => {
        const h = String(u.passwordHash || '');
        const hashCell = PW_HASH_RE.test(h)
            ? `<span class="mono" title="${escAttr(h)}">${escAttr(h.split('$').slice(0, 2).join('$'))}$…</span> <span style="color:#15803d">✓</span>`
            : u.password !== undefined
                ? '<span style="color:#b91c1c">ยังเป็นรหัสผ่านแบบข้อความ — Login ไม่ได้ ให้เปลี่ยนเป็น passwordHash</span>'
                : '<span style="color:#b91c1c">ไม่มี passwordHash หรือรูปแบบไม่ถูกต้อง</span>';
        return `<tr>
            <td><b>${escAttr(u.username)}</b></td>
            <td style="color:#9ca3af">${u.email ? escAttr(u.email) : '—'}</td>
            <td>${hashCell}</td>
            <td>${escAttr(u.role || '-')}</td>
            <td>${u.bu ? [].concat(u.bu).map(x => `<span class="doc-bu">${escAttr(x)}</span>`).join(' ') : '<span style="color:#9ca3af">ทุก BU</span>'}</td>
        </tr>`;
    }).join('');

    elStBody.innerHTML = `
        <div class="st-banner"><b>Mock:</b> ค่าที่บันทึกตอนนี้เก็บใน<b>เบราว์เซอร์นี้เท่านั้น</b> — ขั้นต่อไปจะย้ายไปเก็บเป็นไฟล์ settings.json บน Google Drive ให้ทุกคนใช้กติกาชุดเดียวกัน (ปุ่ม "ส่งออก settings.json" ด้านล่างได้ไฟล์หน้าตาเดียวกันนั้น)</div>

        <div class="st-card">
            <h2>รูปแบบชื่อไฟล์เอกสาร</h2>
            <div class="desc">ประกอบรูปแบบจากบล็อก ใช้ตรวจกฎ "ชื่อไฟล์ไม่ตรงรูปแบบ" ในหน้า Health Check และอ่านวันหมดอายุ</div>
            <div class="st-parts">${partsHtml}
                <button type="button" class="btn-pill btn-pill-gray" data-st-part-add>+ เพิ่มส่วน</button>
            </div>
            <div class="st-grid2" style="margin-top:10px">
                <div><label class="st-label" for="st-sep">ตัวคั่น</label><input type="text" id="st-sep" class="doc-input st-num" data-st-field="fileName.separator" value="${escAttr(fn.separator)}"></div>
                <div><label class="st-label" for="st-ext">นามสกุลที่อนุญาต (คั่นด้วย ,)</label><input type="text" id="st-ext" class="doc-input" data-st-field="fileName.extensions" data-st-type="list" value="${escAttr(fn.extensions.join(', '))}"></div>
            </div>
            <div class="st-pattern" id="st-pattern"></div>
            <details style="margin-top:8px">
                <summary class="st-label" style="cursor:pointer;display:list-item">โหมดขั้นสูง (Regex) — ถ้าใส่ จะใช้แทนบล็อกด้านบน</summary>
                <textarea class="st-textarea" data-st-field="fileName.regex" placeholder="เช่น ^(?<type>[A-Za-z]+)_(?<bu>[A-Z]+)_(?<product>.+?)(?:_Exp(?<exp>\\d{8}))?\\.(?<ext>pdf)$">${escAttr(fn.regex)}</textarea>
                <div class="hc-note">ใช้ชื่อกลุ่ม type / bu / product / exp / ext เพื่อให้ระบบตรวจแต่ละส่วนต่อได้</div>
            </details>
            <div style="margin-top:12px"><label class="st-label" for="st-test">ทดสอบชื่อไฟล์</label>
                <input type="text" id="st-test" class="doc-input" style="width:100%" value="${escAttr(stTestName)}" placeholder="${escAttr(exampleFileName(s) || 'พิมพ์ชื่อไฟล์...')}"></div>
            <div class="st-test-result" id="st-test-result"></div>
            <div id="st-live"></div>
        </div>

        <div class="st-card">
            <h2>ค่าที่อนุญาต — ดึงจากข้อมูลจริงอัตโนมัติ</h2>
            <div class="desc">ระบบสแกนไฟล์ Link Master แล้วรวบรวมค่าที่พบจริงให้ ติ๊กเพื่ออนุญาต · <span class="st-tag new">พบใหม่</span> = เจอในข้อมูลแต่ยังไม่อยู่ในรายการ (จะถูกแจ้งเป็นปัญหา) · <span class="st-tag missing">ไม่พบในข้อมูล</span> = อยู่ในรายการแต่ยังไม่มีใครใช้<br>แหล่งข้อมูล: ${escAttr(srcNote)}</div>
            <div class="st-grid2">
                <div><span class="st-label">ประเภทเอกสาร (คอลัมน์ ประเภทเอกสาร)</span>${stAllowTable('types', typeRows, { showFull: true })}</div>
                <div><span class="st-label">คำนำหน้าชื่อไฟล์ → หมายถึงประเภทอะไร</span>${prefixTable}
                    <div class="hc-note">เช่นไฟล์ GreenChoice_... ให้นับเป็นประเภท GrCh · ถ้าเลือก "ไม่อนุญาต" ชื่อไฟล์ที่ขึ้นต้นแบบนี้จะไม่ผ่านรูปแบบ · ไม่มีประเภทที่ต้องการ เลือก "+ เพิ่มประเภทใหม่…" แล้วพิมพ์รหัส (จะเพิ่มในรายการประเภทเอกสารด้วย)</div></div>
                <div><span class="st-label">BU</span>${stAllowTable('bus', buRows, {})}</div>
            </div>
        </div>

        ${labelCard}

        <div class="st-grid2">
            <div class="st-card">
                <h2>วันหมดอายุ</h2>
                <div class="desc">ใช้ทั้งหน้า Document (สถานะ/สี) และหน้า Health Check</div>
                <label class="st-inline">ถือว่า "ใกล้หมดอายุ" เมื่อเหลือไม่เกิน <input type="number" min="1" class="doc-input st-num" data-st-field="expiry.soonDays" data-st-type="num" value="${s.expiry.soonDays}"> วัน</label>
                <div class="st-label" style="margin-top:10px">ประเภทที่ "ต้อง" มีวันหมดอายุในชื่อไฟล์</div>
                <div style="display:flex;flex-wrap:wrap;gap:10px">${s.allowed.types.map(t =>
                    `<label class="st-inline"><input type="checkbox" data-st-req="${escAttr(t)}" ${ciIncludes(s.expiry.requiredFor, t) ? 'checked' : ''}>${docTypeBadge(t)}</label>`).join('')}</div>
                <label class="st-inline" style="margin-top:10px"><input type="checkbox" data-st-bool="completeness.expiredCountsAsMissing" ${s.completeness.expiredCountsAsMissing ? 'checked' : ''}>นับเอกสารที่หมดอายุแล้วว่า "ยังขาด" (Health Check / Pop-up)</label>
            </div>
            <div class="st-card">
                <h2>ลิงก์</h2>
                <div class="desc">ลิงก์ที่ไม่มีชื่อ Site เหล่านี้อยู่ในลิงก์ จะถูกแจ้งว่า "ไม่ได้อยู่ใน Site ทางการ"</div>
                <label class="st-label">Site ทางการ (บรรทัดละ 1 Site)</label>
                <textarea class="st-textarea" data-st-field="links.officialSites" data-st-type="lines">${escAttr(s.links.officialSites.join('\n'))}</textarea>
                <label class="st-inline" style="margin-top:6px"><input type="checkbox" data-st-bool="links.forbidEmailParam" ${s.links.forbidEmailParam ? 'checked' : ''}>แจ้งเตือนลิงก์ที่มี email= (ลิงก์ผูกกับบุคคล)</label>
            </div>
            <div class="st-card">
                <h2>ความสดของข้อมูล</h2>
                <div class="desc">อ่านวันที่แก้ไขล่าสุดของ Master.xlsx และ Link Master.xlsx จาก Google Drive</div>
                <label class="st-inline">เตือนเมื่อไม่ได้อัปเดตเกิน <input type="number" min="1" class="doc-input st-num" data-st-field="freshness.maxDays" data-st-type="num" value="${s.freshness.maxDays}"> วัน</label>
            </div>
        </div>

        <div class="st-card">
            <h2>กฎและระดับความรุนแรง</h2>
            <div class="desc">เปิด/ปิดกฎ และกำหนดระดับ — สูง = เสี่ยงต่อการอ้างสิทธิ์ผิด · กลาง = ต้องแก้เร็ว · ต่ำ = ความสะอาดของข้อมูล (ระดับมีผลต่อการหักคะแนน: สูง 1 · กลาง 0.6 · ต่ำ 0.25)</div>
            <div class="st-scroll" style="max-height:none"><table class="st-table"><thead><tr><th>หมวด</th><th>กฎ</th><th>เปิดใช้</th><th>ความรุนแรง</th><th>วิธีแก้ที่แนะนำ</th></tr></thead><tbody>${ruleRows}</tbody></table></div>
        </div>

        <div class="st-card">
            <h2>ผู้ใช้งานและสิทธิ์</h2>
            <div class="desc">สิทธิ์มี Role เดียว: ทุกคนที่ Login ได้ แก้ Setting ได้ · รายชื่อผู้ใช้อยู่ในไฟล์ users.js และเก็บรหัสผ่านเป็น Hash แล้ว (Email ยังเป็นโครงสร้าง ยังไม่ได้ใช้)</div>
            <div class="st-grid2">
                <div><span class="st-label">โครงสร้างตาราง Users</span>
                    <table class="st-table"><thead><tr><th>คอลัมน์</th><th>ชนิด</th><th>ตัวอย่าง / กติกา</th></tr></thead><tbody>
                        <tr><td><b>Username</b></td><td>ข้อความ</td><td>ห้ามซ้ำ ไม่สนตัวพิมพ์เล็ก-ใหญ่ เช่น <span class="mono">somchai</span></td></tr>
                        <tr><td><b>Email</b></td><td>ข้อความ</td><td>อีเมลองค์กร ใช้ติดต่อ/รีเซ็ตรหัสผ่าน</td></tr>
                        <tr><td><b>Password (Hash)</b></td><td>ข้อความ</td><td>เก็บเฉพาะค่า Hash + Salt ห้ามเก็บรหัสผ่านจริง เช่น <span class="mono">pbkdf2-sha256$600000$&lt;salt&gt;$&lt;hash&gt;</span></td></tr>
                        <tr><td><b>Role</b></td><td>ข้อความ</td><td>ตอนนี้มีค่าเดียว: <span class="mono">editor</span> (เผื่อแยกสิทธิ์ภายหลัง)</td></tr>
                    </tbody></table>
                </div>
                <div><span class="st-label">ผู้ใช้ปัจจุบัน (จาก users.js)</span>
                    <table class="st-table"><thead><tr><th>Username</th><th>Email</th><th>Password (Hash)</th><th>Role</th><th>เห็นเอกสาร</th></tr></thead><tbody>${userRows}</tbody></table>
                    <div class="hc-note">หมายเหตุ: users.js เป็นไฟล์ที่ใครก็เปิดอ่านได้ — การเก็บ Hash ช่วยไม่ให้เห็นรหัสผ่านตรงๆ แต่ยังไม่ใช่ระบบความปลอดภัยจริง ถ้าต้องการจริงจังควรใช้ระบบ Login ฝั่ง Server (เช่น Microsoft Entra ID)</div>
                    <span class="st-label" style="margin-top:14px">สร้าง Hash สำหรับรหัสผ่านใหม่</span>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                        <input type="password" id="st-hash-input" class="doc-input" placeholder="พิมพ์รหัสผ่านใหม่" autocomplete="new-password" style="flex:1;min-width:180px">
                        <button type="button" id="st-hash-btn" class="btn-pill btn-pill-gray">สร้าง Hash</button>
                    </div>
                    <div id="st-hash-out" class="hidden" style="margin-top:8px">
                        <div class="copy-cell"><span class="mono" id="st-hash-value" style="word-break:break-all;font-size:0.72rem"></span></div>
                        <div class="hc-note">นำค่านี้ไปใส่ใน users.js เป็น <span class="mono">passwordHash: '…'</span> ของผู้ใช้คนนั้น แล้ว Commit ขึ้น Git — ระบบไม่ได้เก็บรหัสผ่านที่พิมพ์ไว้ที่ใด และการสร้างใหม่ทุกครั้งจะได้ค่าไม่ซ้ำกัน (Salt สุ่ม) แต่ใช้ Login ได้เหมือนกัน</div>
                    </div>
                </div>
            </div>
        </div>

        <div class="st-actions">
            <span class="st-dirty" id="st-dirty"></span>
            <button type="button" class="btn-pill btn-pill-gray" data-st-action="export">ส่งออก settings.json</button>
            <button type="button" class="btn-pill btn-pill-gray" data-st-action="defaults">คืนค่าเริ่มต้น</button>
            <button type="button" class="btn-pill btn-pill-gray" data-st-action="cancel" ${stDirty ? '' : 'disabled'}>ยกเลิกการแก้ไข</button>
            <button type="button" class="bg-green-600 hover:bg-green-700 text-white px-4 py-1.5 rounded text-sm shadow-sm" data-st-action="save">บันทึก</button>
        </div>`;
    refreshSettingDynamic();
}

function stMarkDirty() { stDirty = true; stNotice = ''; }

function stSetField(path, type, raw) {
    const [a, b] = path.split('.');
    let v = raw;
    if (type === 'list') v = raw.split(',').map(x => x.trim().replace(/^\./, '')).filter(Boolean);
    else if (type === 'lines') v = raw.split('\n').map(x => x.trim()).filter(Boolean);
    else if (type === 'num') { v = parseInt(raw, 10); if (!(v > 0)) return; }
    stDraft[a][b] = v;
}

function toggleInList(list, value, on) {
    const i = list.findIndex(x => x.toLowerCase() === value.toLowerCase());
    if (on && i < 0) list.push(value);
    if (!on && i >= 0) list.splice(i, 1);
}

function saveSettings() {
    appSettings = normalizeSettings(cloneSettings(stDraft));
    typeColorCache = null;
    try { localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings)); }
    catch (e) { /* storage ปิดอยู่ — ค่ายังมีผลจนกว่าจะปิดหน้า */ }
    stDraft = cloneSettings(appSettings);
    stDirty = false;
    stNotice = '✓ บันทึกแล้ว (ในเบราว์เซอร์นี้) — หน้า Document และ Health Check ใช้ค่าใหม่แล้ว';
    if (docState.lmRows) refreshDocScope(); // การผูกข้อความ → ประเภทเอกสาร อาจเปลี่ยน → รวม Master × Link Master ใหม่
    refreshDocStatuses();
    if (hcState.computed) computeHealth();
    renderSettingPage();
}

elStBody.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'st-test') { stTestName = t.value; document.getElementById('st-test-result').innerHTML = stTestHtml(); return; }
    if (t.dataset.stField) { stSetField(t.dataset.stField, t.dataset.stType, t.value); stMarkDirty(); }
    else if (t.dataset.stPartText !== undefined) { stDraft.fileName.parts[+t.dataset.stPartText].text = t.value; stMarkDirty(); }
    else return;
    if (t.dataset.stField === 'fileName.separator') {
        document.querySelectorAll('#st-body .st-sep').forEach(el => { el.textContent = t.value || '·'; });
    }
    stLiveDebounced();
    refreshSettingDynamicLight();
});
const stLiveDebounced = debounce(() => {
    const el = document.getElementById('st-live');
    if (el) el.innerHTML = stLiveHtml();
}, 200);
function refreshSettingDynamicLight() {
    const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    set('st-pattern', `รูปแบบ: ${escAttr(describeFileNamePattern(stDraft.fileName))}`);
    set('st-test-result', stTestHtml());
    set('st-dirty', stDirtyHtml());
    const cancel = elStBody.querySelector('[data-st-action="cancel"]');
    if (cancel) cancel.disabled = !stDirty;
}

// การเปลี่ยนที่กระทบโครงสร้างหน้า (select / checkbox) → วาดทั้งหน้าใหม่
elStBody.addEventListener('change', (e) => {
    const t = e.target, ds = t.dataset;
    const parts = stDraft.fileName.parts;
    if (ds.stPartKey !== undefined) { parts[+ds.stPartKey] = { key: t.value, optional: parts[+ds.stPartKey].optional, text: '' }; }
    else if (ds.stPartOpt !== undefined) { parts[+ds.stPartOpt].optional = t.checked; }
    else if (ds.stAllow) {
        toggleInList(stDraft.allowed[ds.stAllow], t.value, t.checked);
        if (ds.stAllow === 'types' && !t.checked) {
            // ประเภทที่ถูกถอดออก: ล้าง mapping คำนำหน้าและ "ต้องมีวันหมดอายุ" ที่ชี้ไปหาด้วย
            Object.keys(stDraft.allowed.prefixMap).forEach(p => { if (stDraft.allowed.prefixMap[p].toLowerCase() === t.value.toLowerCase()) delete stDraft.allowed.prefixMap[p]; });
            toggleInList(stDraft.expiry.requiredFor, t.value, false);
            Object.values(stDraft.completeness.requiredDocs).forEach(list => toggleInList(list, t.value, false));
        }
    }
    else if (ds.stPrefix !== undefined) {
        const key = Object.keys(stDraft.allowed.prefixMap).find(p => p.toLowerCase() === ds.stPrefix.toLowerCase()) || ds.stPrefix;
        let type = t.value;
        if (type === ST_NEW_TYPE) {
            type = stAskNewType(ds.stPrefix);
            if (!type) { const y = elSettingPage.scrollTop; renderSettingPage(); elSettingPage.scrollTop = y; return; } // ยกเลิก → คืนค่าเดิมใน Drop Down
        }
        if (type) stDraft.allowed.prefixMap[key] = type; else delete stDraft.allowed.prefixMap[key];
    }
    else if (ds.stTname !== undefined) { stSetTypeField(ds.stTname, 'full', t.value); }
    else if (ds.stTcolor !== undefined) { stSetTypeField(ds.stTcolor, 'color', t.value); }
    else if (ds.stLabel !== undefined) {
        if (!stSetLabelType(ds.stLabel, t.value)) { const y = elSettingPage.scrollTop; renderSettingPage(); elSettingPage.scrollTop = y; return; }
    }
    else if (ds.stReq) { toggleInList(stDraft.expiry.requiredFor, ds.stReq, t.checked); }
    else if (ds.stBool) { const [a, b] = ds.stBool.split('.'); stDraft[a][b] = t.checked; }
    else if (ds.stRuleOn) { stDraft.rules[ds.stRuleOn].on = t.checked; }
    else if (ds.stRuleSev) { stDraft.rules[ds.stRuleSev].sev = t.value; }
    else return; // ช่องข้อความจัดการใน 'input' แล้ว
    stMarkDirty();
    const y = elSettingPage.scrollTop;
    renderSettingPage();
    elSettingPage.scrollTop = y;
});

// ---------- การ์ด "ข้อความ Document ใน Master → ประเภทเอกสาร" ----------
// ค่าที่เลือก = stDraft.labelMap (เฉพาะที่ต่างจากไฟล์บน Drive) → บันทึกแล้วใช้ในเบราว์เซอร์นี้ทันที + อยู่ใน Sheet "Doc Type Mapping" ตอน Export
// → อัปโหลดที่หน้า Convert แล้วทุกคนใช้ตาม (และระบบลบออกจาก labelMap เองเมื่อไฟล์บน Drive ตรงกันแล้ว)
function stLabelMapCard(s) {
    const head = `<h2>ข้อความ Document ใน Master → ประเภทเอกสาร</h2>
        <div class="desc">Master ติ๊กข้อความอะไร ระบบนับเป็นเอกสารประเภทไหน · <span class="st-tag new">ยังไม่ผูก</span> = ระบบข้ามไว้ก่อน ไม่นับว่าขาด
            · เลือกประเภทแล้วกด "บันทึก" → <b>เห็นผลในเบราว์เซอร์นี้ทันที</b> · <span class="st-tag pending">ยังไม่อัปโหลด</span> = คนอื่นยังไม่เห็น:
            <b>Export Link Master (หน้า Document) → อัปโหลดที่หน้า Convert</b> การผูกจะไปกับไฟล์ (Sheet "Doc Type Mapping") แล้วทุกคนใช้ตาม
            <br>แก้ใน Excel ได้เหมือนกัน: Sheet "Doc Type Mapping" คอลัมน์ ประเภทเอกสาร (ใส่ "-" = ข้ามไว้ก่อน) แล้วอัปโหลดที่หน้า Convert</div>`;
    if (!masterRawRows || !masterRawRows.length || !docState.lm) {
        return `<div class="st-card">${head}<div class="hc-note">${!docState.loaded ? 'กำลังโหลดข้อมูล...' : 'ต้องมีข้อมูล Master และไฟล์ Link Master รูปแบบใหม่ก่อน'}</div></div>`;
    }
    const fileMap = docState.lmFileMap;
    const base = LinkMaster.makeMapping(fileMap);
    const draft = lmMapping(fileMap, s.labelMap || {}, s);
    const labels = [...LinkMaster.buildRequired(masterRawRows, draft).labels.values()];
    const rows = labels.map(l => {
        const lc = l.label.toLowerCase();
        const e = draft.entries.get(lc);
        return { lc, label: l.label, pairs: l.pairs, products: l.products.size, type: (e && e.type) || '', pending: !!(s.labelMap && s.labelMap[lc]) };
    }).sort((a, b) => (!!a.type - !!b.type) || b.pending - a.pending || b.pairs - a.pairs || a.label.localeCompare(b.label));
    const types = [...new Set([...Object.keys(draft.full), ...s.allowed.types])].sort((a, b) => a.localeCompare(b));
    const opts = sel => `<option value="">— ข้ามไว้ก่อน (ไม่นับ) —</option>`
        + types.map(t => `<option value="${escAttr(t)}" ${t === sel ? 'selected' : ''}>${escAttr(t)}${stTypeName(t, draft) ? ` — ${escAttr(stTypeName(t, draft))}` : ''}</option>`).join('')
        + `<option value="${ST_NEW_TYPE}">+ เพิ่มประเภทใหม่…</option>`;
    const unmapped = rows.filter(r => !r.type).length, pending = Object.keys(s.labelMap || {}).length;
    const summary = `ข้อความทั้งหมด ${rows.length} · ยังไม่ผูก ${unmapped}${pending ? ` · <b style="color:#b45309">ยังไม่อัปโหลด ${pending}</b>` : ''}
        · ที่มาของการผูก: ${fileMap ? 'Sheet "Doc Type Mapping" ในไฟล์ Link Master บน Drive' : 'ค่าเริ่มต้นในระบบ (ไฟล์บน Drive ยังไม่มี Sheet "Doc Type Mapping")'}`;
    const table = `<div class="st-scroll" style="max-height:360px"><table class="st-table"><thead><tr><th>ข้อความใน Master</th><th style="text-align:right">คู่ สินค้า×Credit</th><th style="text-align:right">สินค้า</th><th>= ประเภทเอกสาร</th></tr></thead><tbody>${rows.map(r =>
        `<tr class="${r.type ? '' : 'st-new'}">
            <td><b>${escAttr(r.label)}</b>${r.type ? '' : '<span class="st-tag new">ยังไม่ผูก</span>'}${r.pending ? `<span class="st-tag pending" title="เดิมในไฟล์: ${escAttr((base.entries.get(r.lc) || {}).type || 'ข้ามไว้ก่อน')}">ยังไม่อัปโหลด</span>` : ''}</td>
            <td class="num">${r.pairs}</td><td class="num">${r.products}</td>
            <td><select class="doc-select" style="padding:2px 6px;max-width:320px" data-st-label="${escAttr(r.lc)}" data-st-label-text="${escAttr(r.label)}">${opts(r.type)}</select></td>
        </tr>`).join('')}</tbody></table></div>`;
    return `<div class="st-card">${head}<div class="hc-note" style="margin:6px 0">${summary}</div>${table}</div>`;
}

// เลือกประเภทให้ข้อความ → stDraft.labelMap (เก็บเฉพาะที่ต่างจากไฟล์บน Drive) · คืน false = ยกเลิก
function stSetLabelType(lc, value) {
    const sel = elStBody.querySelector(`select[data-st-label="${CSS.escape(lc)}"]`);
    const label = (sel && sel.dataset.stLabelText) || lc;
    let type = value, full = '';
    if (type === ST_NEW_TYPE) {
        type = stAskNewType(label, true);
        if (!type) return false;
        if (!stTypeName(type, lmMapping(docState.lmFileMap, stDraft.labelMap || {}, stDraft))) {
            const f = prompt(`ชื่อเต็มของประเภท "${type}" (แสดงในหน้าเว็บและไฟล์ Excel)`, label.replace(/\s*\(.*\)\s*$/, '') || label);
            full = f === null ? type : (f.trim() || type);
            if (full !== type) { stDraft.typeNames = stDraft.typeNames || {}; stDraft.typeNames[type] = full; }
        }
    }
    const base = LinkMaster.makeMapping(docState.lmFileMap).entries.get(lc);
    stDraft.labelMap = stDraft.labelMap || {};
    if (base && (base.type || '') === type && !full) delete stDraft.labelMap[lc]; // กลับเป็นค่าเดียวกับไฟล์ → ไม่ต้องจำ
    else stDraft.labelMap[lc] = { label, type, full: full || (type ? stTypeName(type, lmMapping(docState.lmFileMap, stDraft.labelMap, stDraft)) || type : '') };
    return true;
}
// ---------- การ์ด "ประเภทเอกสาร — ชื่อเต็ม และสี Tag" ----------
// ค่าที่ต่างจากไฟล์บน Drive เก็บใน stDraft.typeNames / typeColors → Export ใส่ Sheet "Doc Types" → อัปโหลดที่หน้า Convert แล้วทุกคนเห็นตาม
function stTypesCard(s) {
    const base = LinkMaster.makeMapping(docState.lmFileMap);         // ไฟล์บน Drive (หรือค่าเริ่มต้น)
    const draft = lmMapping(docState.lmFileMap, s.labelMap || {}, s); // + ที่แก้ในหน้านี้
    const codes = [];
    const add = c => { if (c && !codes.some(x => x.toLowerCase() === String(c).toLowerCase())) codes.push(String(c)); };
    [...Object.keys(draft.full), ...Object.keys(draft.colors), ...s.allowed.types, ...Object.keys(s.typeNames || {}), ...Object.keys(s.typeColors || {})].forEach(add);
    // ประเภทที่มีแค่ในเบราว์เซอร์นี้: ไม่อยู่ในไฟล์ ไม่มีข้อความ Master ผูก และไม่มีเอกสารใช้ → ให้ลบทิ้งได้
    const inFile = new Set([...Object.keys(base.full), ...Object.keys(base.colors)].map(x => x.toLowerCase()));
    const used = new Set([...draft.entries.values()].map(e => String(e.type || '').toLowerCase()));
    [...detectValues(docState.docs, s).types.keys()].forEach(k => used.add(k.toLowerCase()));
    const rows = codes.map(c => {
        const color = LinkMaster.colorOf(draft, c), name = stTypeName(c, draft);
        const pending = !!((s.typeNames || {})[c] || (s.typeColors || {})[c]);
        const localOnly = !inFile.has(c.toLowerCase()) && !used.has(c.toLowerCase());
        return `<tr>
            <td><span class="doc-type" style="background:${escAttr(color)}">${escAttr(c)}</span>${pending ? '<span class="st-tag pending">ยังไม่อัปโหลด</span>' : ''}${localOnly ? '<span class="st-tag missing" title="ไม่มีในไฟล์ Link Master ไม่มีข้อความ Master ผูก และไม่มีเอกสารใช้">ไม่ได้ใช้</span>' : ''}</td>
            <td><input type="text" class="doc-input" style="width:100%;min-width:200px" data-st-tname="${escAttr(c)}" value="${escAttr(name)}" placeholder="ชื่อเต็ม (ไม่ใส่ก็ได้)"></td>
            <td style="white-space:nowrap"><input type="color" data-st-tcolor="${escAttr(c)}" value="${escAttr(color)}" title="เลือกสี" style="width:38px;height:26px;padding:0;border:1px solid #d1d5db;border-radius:6px;vertical-align:middle;cursor:pointer">
                <span class="mono" style="font-size:0.75rem;color:#6b7280">${escAttr(color)}</span></td>
            <td style="white-space:nowrap">${pending && !localOnly ? `<button type="button" class="btn-pill btn-pill-gray" data-st-treset="${escAttr(c)}" title="กลับเป็นค่าในไฟล์บน Drive">ค่าเดิม</button>` : ''}${localOnly ? `<button type="button" class="btn-pill btn-pill-gray" data-st-tdel="${escAttr(c)}" title="ลบประเภทนี้ออกจากรายการ (แล้วกดบันทึก)">ลบ</button>` : ''}</td>
        </tr>`;
    }).join('');
    void base;
    return `<div class="st-card">
        <h2>ประเภทเอกสาร — ชื่อเต็ม และสี Tag</h2>
        <div class="desc">เปลี่ยนสีกดที่ช่องสี · แก้ชื่อเต็มแล้วกด "บันทึก" → เห็นผลในเบราว์เซอร์นี้ทันที · คนอื่นเห็นหลัง <b>Export Link Master → อัปโหลดที่หน้า Convert</b> (เก็บใน Sheet "Doc Types")
            <br>แก้ใน Excel ได้เหมือนกัน: Sheet "Doc Types" คอลัมน์ ชื่อเต็ม / สี Tag (#RRGGBB)</div>
        <div class="st-scroll" style="max-height:360px"><table class="st-table"><thead><tr><th>Tag</th><th>ชื่อเต็ม</th><th>สี</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
}
// ตั้งชื่อเต็ม / สี — ถ้าตรงกับไฟล์บน Drive ไม่ต้องจำ
function stSetTypeField(code, field, value) {
    const base = LinkMaster.makeMapping(docState.lmFileMap);
    const key = field === 'color' ? 'typeColors' : 'typeNames';
    stDraft[key] = stDraft[key] || {};
    const v = field === 'color' ? LinkMaster.normColor(value) : String(value || '').trim();
    const baseV = field === 'color' ? LinkMaster.colorOf(base, code) : (base.full[code] && base.full[code] !== code ? base.full[code] : '');
    if (!v || v === baseV) delete stDraft[key][code]; else stDraft[key][code] = v;
}

// ชื่อเต็มของประเภท: จากการผูกที่ใช้อยู่ → ที่จำไว้ตอนเพิ่มประเภทเอง ('' = ไม่มีชื่อเต็ม)
function stTypeName(t, mapping) {
    const f = mapping.full[t];
    return (f && f !== t ? f : '') || ((stDraft.typeNames || {})[t] || '');
}

// "+ เพิ่มประเภทใหม่…" ใน Drop Down คำนำหน้า → ถามรหัส แล้วเพิ่มเข้ารายการประเภทเอกสารที่อนุญาต
const ST_NEW_TYPE = '__new_type__';
function stAskNewType(prefix, isLabel) {
    let msg = `รหัสประเภทเอกสารใหม่สำหรับ${isLabel ? 'ข้อความ' : 'คำนำหน้า'} "${prefix}"\n(ตัวอักษรอังกฤษ/ตัวเลข ไม่เกิน 15 ตัว เช่น Reg, Reg160, RC)`;
    for (;;) {
        const raw = prompt(msg, /^[A-Za-z0-9]{1,15}$/.test(prefix) ? prefix : '');
        if (raw === null) return null;
        const code = raw.trim();
        if (!/^[A-Za-z0-9]{1,15}$/.test(code)) { msg = `"${code}" ใช้ไม่ได้ — ใช้ตัวอักษรอังกฤษ/ตัวเลข ไม่เกิน 15 ตัว ไม่มีช่องว่าง`; continue; }
        const existing = stDraft.allowed.types.find(x => x.toLowerCase() === code.toLowerCase());
        if (existing) return existing; // มีอยู่แล้ว → ใช้ตัวเดิม (ตัวพิมพ์ตามรายการ)
        stDraft.allowed.types.push(code);
        return code;
    }
}

// สร้าง Hash รหัสผ่าน (การ์ด "ผู้ใช้งานและสิทธิ์") — ไม่เกี่ยวกับค่า Setting ไม่ทำให้สถานะ "ยังไม่บันทึก"
async function stMakeHash() {
    const inp = document.getElementById('st-hash-input'), btn = document.getElementById('st-hash-btn');
    if (!inp || !inp.value) { if (inp) inp.focus(); return; }
    if (!pwCryptoReady()) { alert('เบราว์เซอร์นี้สร้าง Hash ไม่ได้ (ต้องเปิดผ่าน https)'); return; }
    btn.disabled = true; btn.textContent = 'กำลังสร้าง…';
    try {
        const h = await hashPassword(inp.value);
        inp.value = '';
        document.getElementById('st-hash-value').innerHTML = `${escAttr(h)}${copyBtn(h, 'Hash')}`;
        document.getElementById('st-hash-out').classList.remove('hidden');
    } finally { btn.disabled = false; btn.textContent = 'สร้าง Hash'; }
}
elStBody.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'st-hash-input') { e.preventDefault(); stMakeHash(); } });

elStBody.addEventListener('click', (e) => {
    if (e.target.closest('#st-hash-btn')) { stMakeHash(); return; }
    const cp = e.target.closest('[data-copy]');
    if (cp) { handleCopyClick(cp); return; }
    const t = e.target.closest('button');
    if (!t) return;
    const ds = t.dataset;
    const y = elSettingPage.scrollTop;
    if (ds.stPartAdd !== undefined) {
        const used = new Set(stDraft.fileName.parts.map(p => p.key));
        const next = ['type', 'bu', 'product', 'exp'].find(k => !used.has(k)) || 'text';
        stDraft.fileName.parts.push({ key: next, optional: next === 'exp', text: '' });
    } else if (ds.stPartDel !== undefined) {
        if (stDraft.fileName.parts.length <= 1) return;
        stDraft.fileName.parts.splice(+ds.stPartDel, 1);
    } else if (ds.stTreset !== undefined) {
        if (stDraft.typeNames) delete stDraft.typeNames[ds.stTreset];
        if (stDraft.typeColors) delete stDraft.typeColors[ds.stTreset];
    } else if (ds.stTdel !== undefined) {
        const lc = ds.stTdel.toLowerCase(), same = x => String(x).toLowerCase() === lc;
        stDraft.allowed.types = stDraft.allowed.types.filter(x => !same(x));
        Object.keys(stDraft.allowed.prefixMap).forEach(p => { if (same(stDraft.allowed.prefixMap[p])) delete stDraft.allowed.prefixMap[p]; });
        stDraft.expiry.requiredFor = stDraft.expiry.requiredFor.filter(x => !same(x));
        Object.keys(stDraft.completeness.requiredDocs).forEach(k => { stDraft.completeness.requiredDocs[k] = stDraft.completeness.requiredDocs[k].filter(x => !same(x)); });
        ['typeNames', 'typeColors'].forEach(key => Object.keys(stDraft[key] || {}).forEach(k => { if (same(k)) delete stDraft[key][k]; }));
    } else if (ds.stAcceptAll) {
        const found = detectValues(docState.docs, stDraft)[ds.stAcceptAll];
        found.forEach((_, v) => toggleInList(stDraft.allowed[ds.stAcceptAll], v, true));
    } else if (ds.stGoto) {
        hcState.rule = ds.stGoto;
        elHcCat.value = ''; elHcSev.value = ''; elHcBu.value = ''; elHcSearch.value = '';
        showPage('health');
        return;
    } else if (ds.stAction === 'save') { saveSettings(); elSettingPage.scrollTop = y; return; }
    else if (ds.stAction === 'cancel') { stDraft = cloneSettings(appSettings); stDirty = false; stNotice = ''; }
    else if (ds.stAction === 'defaults') {
        if (!confirm('คืนค่าทุกอย่างเป็นค่าเริ่มต้น? (ยังไม่บันทึกจนกว่าจะกด "บันทึก")')) return;
        stDraft = cloneSettings(DEFAULT_SETTINGS); stMarkDirty();
    } else if (ds.stAction === 'export') {
        const blob = new Blob([JSON.stringify(normalizeSettings(stDraft), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'settings.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        return;
    } else return;
    if (!ds.stAction) stMarkDirty();
    renderSettingPage();
    elSettingPage.scrollTop = y;
});
