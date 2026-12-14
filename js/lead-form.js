// GreenCat — ฟอร์มขอข้อมูลสินค้า (ผู้ใช้ External)
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// ฟอร์มขอข้อมูลสินค้า (เฉพาะผู้ใช้ External)
// ปลายทาง: ตั้ง endpoint เป็น URL ของ Google Apps Script Web App / Power Automate (HTTP trigger)
//          ที่รับ JSON แล้วบันทึกลง Sheet/ส่งอีเมล — ถ้าเว้นว่าง ฟอร์มจะทำงานแบบทดสอบ (ไม่ส่งข้อมูลไปที่ใด)
// ============================================================================
const LEAD_FORM_CONFIG = {
    endpoint: '',      // URL ปลายทางรับข้อมูล
    lineUrl: '',       // ลิงก์ LINE Official Account (ถ้ามี จะแสดงปุ่ม "สอบถามทาง LINE")
    privacyUrl: '',    // ลิงก์ Privacy Notice (ถ้ามี จะแสดงลิงก์ "คลิก" ใต้ฟอร์ม)
    contactText: ''    // ข้อความติดต่อท้ายฟอร์ม เช่น เวลาทำการ / เบอร์โทร / อีเมลกลาง
};
const elLeadOverlay = document.getElementById('lead-overlay');
const elLeadForm = document.getElementById('lead-form');
const elLeadDone = document.getElementById('lead-done');

(function initLeadForm() {
    const c = LEAD_FORM_CONFIG;
    document.getElementById('lead-mock').classList.toggle('hidden', !!c.endpoint);
    if (c.lineUrl) {
        document.getElementById('lead-chat-link').href = c.lineUrl;
        document.getElementById('lead-chat-row').classList.remove('hidden');
    }
    if (c.privacyUrl) {
        document.getElementById('lead-privacy').innerHTML = `ข้อมูลของท่านจะใช้เพื่อการติดต่อกลับตามคำขอนี้เท่านั้น ศึกษารายละเอียดแบบแจ้งเกี่ยวกับข้อมูลส่วนบุคคล (Privacy Notice) ได้ที่นี่ <a href="${escAttr(c.privacyUrl)}" target="_blank" rel="noopener noreferrer">คลิก</a>`;
    }
    const footer = document.getElementById('lead-footer');
    footer.textContent = c.contactText;
    footer.classList.toggle('hidden', !c.contactText);
})();

// ---- สินค้าที่สนใจ: ใช้ชุดเดียวกับแถวที่ติ๊กในตาราง (selectedRows) + รายการที่ลูกค้าพิมพ์เอง ----
let leadCustomProducts = [];      // ชื่อสินค้าที่ค้นไม่เจอแล้วพิมพ์เพิ่มเอง
let leadPickActive = 0;           // ตัวเลือกที่ไฮไลต์อยู่ในรายการค้นหา (ใช้ปุ่มลูกศร)
const LEAD_PICK_MAX_RESULTS = 30;
const elLeadPickInput = document.getElementById('lead-pick-input');
const elLeadPickList = document.getElementById('lead-pick-list');

function selectedProductRows() {
    return masterData.filter(r => selectedRows.has(rowKeyOf(r)));
}
function leadProductLabel(r) { return `${r.name} (${r.bu})`; }

// ติ๊ก/เอาติ๊กออกจาก Pop-up → แถวในตาราง + ตัวนับ + แถบลอยเปลี่ยนตาม
function setRowSelected(key, on) {
    if (on) selectedRows.add(key); else selectedRows.delete(key);
    const tr = [...elTbody.querySelectorAll('tr[data-rowkey]')].find(t => t.dataset.rowkey === key);
    if (tr) tr.classList.toggle('selected-row', on);
    elSelectedCount.textContent = selectedRows.size;
    updateLeadBar();
}

function updateLeadBar() {
    const bar = document.getElementById('lead-bar');
    const n = selectedRows.size;
    document.getElementById('lead-bar-count').textContent = n;
    const overlayOpen = ['lead-overlay', 'pdoc-overlay'].some(id => !document.getElementById(id).classList.contains('hidden'));
    bar.classList.toggle('hidden', !document.body.dataset.access || n === 0 || overlayOpen);
}

function renderLeadChips() {
    const chips = selectedProductRows().map(r =>
        `<span class="lead-chip" title="${escAttr(leadProductLabel(r))}"><span>${escAttr(r.name)} <small>${escAttr(r.bu)}</small></span><button type="button" data-lead-remove="${escAttr(rowKeyOf(r))}" aria-label="เอาออก">✕</button></span>`)
        .concat(leadCustomProducts.map((t, i) =>
            `<span class="lead-chip custom" title="พิมพ์เอง"><span>${escAttr(t)}</span><button type="button" data-lead-remove-custom="${i}" aria-label="เอาออก">✕</button></span>`));
    document.getElementById('lead-chips').innerHTML = chips.join('');
    elLeadPickInput.placeholder = chips.length ? '🔍 ค้นหาเพื่อเพิ่มสินค้า' : '🔍 พิมพ์ชื่อสินค้า / กลุ่มสินค้า / BU เพื่อค้นหา';
}

function leadPickMatches(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const seen = new Set(), out = [];
    for (const r of masterData) {
        const key = rowKeyOf(r);
        if (seen.has(key) || selectedRows.has(key)) continue;
        const hay = `${r.name} ${r.group} ${r.bu} ${r.cat}`.toLowerCase();
        if (words.every(w => hay.includes(w))) { seen.add(key); out.push(r); }
        if (out.length >= LEAD_PICK_MAX_RESULTS) break;
    }
    return out;
}

function renderLeadPickList() {
    const q = elLeadPickInput.value.trim();
    if (!q) { closeLeadPickList(); return; }
    const rows = leadPickMatches(q);
    const opts = rows.map((r, i) =>
        `<div class="lead-opt" role="option" data-lead-add="${escAttr(rowKeyOf(r))}" data-i="${i}"><span class="bu">${escAttr(r.bu)}</span><span>${escAttr(r.name)} <small>· ${escAttr(r.group)}</small></span></div>`);
    const exists = leadCustomProducts.some(t => t.toLowerCase() === q.toLowerCase());
    if (!exists) opts.push(`<div class="lead-opt add" role="option" data-lead-add-custom="1" data-i="${rows.length}">+ เพิ่ม "${escAttr(q)}" (พิมพ์เอง)</div>`);
    if (!rows.length) opts.unshift('<div class="lead-opt-empty">ไม่พบสินค้าที่ตรงกัน — เพิ่มเป็นข้อความที่พิมพ์เองได้</div>');
    elLeadPickList.innerHTML = opts.join('');
    leadPickActive = 0;
    highlightLeadOpt();
    elLeadPickList.classList.remove('hidden');
    elLeadPickInput.setAttribute('aria-expanded', 'true');
}
function closeLeadPickList() {
    elLeadPickList.classList.add('hidden');
    elLeadPickList.innerHTML = '';
    elLeadPickInput.setAttribute('aria-expanded', 'false');
}
function highlightLeadOpt() {
    elLeadPickList.querySelectorAll('.lead-opt').forEach(o => o.classList.toggle('active', +o.dataset.i === leadPickActive));
    const a = elLeadPickList.querySelector('.lead-opt.active');
    if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
}
function chooseLeadOpt(opt) {
    if (!opt) return;
    if (opt.dataset.leadAdd) setRowSelected(opt.dataset.leadAdd, true);
    else if (opt.dataset.leadAddCustom) leadCustomProducts.push(elLeadPickInput.value.trim());
    elLeadPickInput.value = '';
    closeLeadPickList();
    renderLeadChips();
    elLeadPickInput.focus();
}

elLeadPickInput.addEventListener('input', renderLeadPickList);
elLeadPickInput.addEventListener('focus', () => { if (elLeadPickInput.value.trim()) renderLeadPickList(); });
elLeadPickInput.addEventListener('keydown', (e) => {
    const open = !elLeadPickList.classList.contains('hidden');
    const count = elLeadPickList.querySelectorAll('.lead-opt').length;
    if (e.key === 'ArrowDown' && open) { e.preventDefault(); leadPickActive = (leadPickActive + 1) % count; highlightLeadOpt(); }
    else if (e.key === 'ArrowUp' && open) { e.preventDefault(); leadPickActive = (leadPickActive - 1 + count) % count; highlightLeadOpt(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open) chooseLeadOpt(elLeadPickList.querySelector('.lead-opt.active')); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); closeLeadPickList(); }
    else if (e.key === 'Backspace' && !elLeadPickInput.value) {
        // ลบรายการล่าสุด (พิมพ์เองก่อน แล้วค่อยสินค้าจากตาราง)
        if (leadCustomProducts.length) leadCustomProducts.pop();
        else { const rows = selectedProductRows(); if (rows.length) setRowSelected(rowKeyOf(rows[rows.length - 1]), false); }
        renderLeadChips();
    }
});
// mousedown (ไม่ใช่ click) เพื่อเลือกก่อนช่องค้นหาเสียโฟกัส
elLeadPickList.addEventListener('mousedown', (e) => { e.preventDefault(); chooseLeadOpt(e.target.closest('.lead-opt')); });
document.getElementById('lead-pick').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-lead-remove]');
    const rmc = e.target.closest('[data-lead-remove-custom]');
    if (rm) setRowSelected(rm.dataset.leadRemove, false);
    else if (rmc) leadCustomProducts.splice(+rmc.dataset.leadRemoveCustom, 1);
    else if (!e.target.closest('.lead-pick-list')) { elLeadPickInput.focus(); return; }
    else return;
    renderLeadChips();
    elLeadPickInput.focus();
});
elLeadPickInput.addEventListener('blur', () => setTimeout(closeLeadPickList, 120));

document.getElementById('lead-bar-go').addEventListener('click', () => {
    if (gateAccessMode === 'internal') openProductDocs(); else openLeadForm();
});
document.getElementById('lead-bar-clear').addEventListener('click', () => document.getElementById('btn-clear-highlight').click());

function openLeadForm() {
    elLeadForm.classList.remove('hidden');
    elLeadDone.classList.add('hidden');
    renderLeadChips();
    closeLeadPickList();
    elLeadOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    updateLeadBar();
    // ยังไม่ได้เลือกสินค้า → เริ่มที่ช่องค้นหาสินค้า, เลือกแล้ว → เริ่มกรอกชื่อ
    (selectedRows.size || leadCustomProducts.length ? document.getElementById('lead-firstname') : elLeadPickInput).focus();
}
function closeLeadForm() {
    elLeadOverlay.classList.add('hidden');
    document.body.style.overflow = '';
    updateLeadBar();
}

// บังคับกรอก: ชื่อ, อีเมลหรือเบอร์มือถืออย่างน้อย 1 ช่อง (ถ้ากรอกต้องถูกรูปแบบ), ความยินยอม PDPA
function validateLeadForm() {
    let ok = true;
    const mark = (el, bad, msg) => {
        el.classList.toggle('invalid', bad);
        if (msg !== undefined) el.querySelector('.lead-err').textContent = msg;
        if (bad) ok = false;
    };
    const val = id => document.getElementById(id).value.trim();
    const field = id => document.getElementById(id).closest('.lead-field');
    const email = val('lead-email'), phone = val('lead-phone');
    mark(field('lead-firstname'), !val('lead-firstname'));
    if (!email && !phone) {
        const msg = 'กรุณากรอกอีเมลหรือเบอร์มือถืออย่างน้อย 1 ช่อง';
        mark(field('lead-email'), true, msg);
        mark(field('lead-phone'), true, msg);
    } else {
        mark(field('lead-email'), !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'รูปแบบอีเมลไม่ถูกต้อง');
        mark(field('lead-phone'), !!phone && !/^0\d{9}$/.test(phone), 'กรุณาระบุเบอร์มือถือ 10 หลัก');
    }
    mark(document.getElementById('lead-consent-wrap'), !document.getElementById('lead-consent').checked);
    if (!ok) {
        const first = elLeadForm.querySelector('.invalid');
        if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return ok;
}

function collectLeadData() {
    const fd = new FormData(elLeadForm);
    const productList = selectedProductRows().map(leadProductLabel).concat(leadCustomProducts);
    return {
        submittedAt: new Date().toISOString(),
        firstName: fd.get('firstName').trim(), lastName: fd.get('lastName').trim(),
        email: fd.get('email').trim(), phone: fd.get('phone').trim(),
        province: fd.get('province'),
        topics: fd.getAll('topics'), products: productList.join('\n'), productList,
        contactDay: fd.get('contactDay'), contactTime: fd.get('contactTime'),
        consent: true, source: location.href
    };
}

elLeadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateLeadForm()) return;
    if (document.getElementById('lead-website').value) { closeLeadForm(); return; } // บอท
    const data = collectLeadData();
    const btn = document.getElementById('lead-submit');
    btn.disabled = true;
    btn.textContent = 'กำลังส่ง...';
    try {
        if (LEAD_FORM_CONFIG.endpoint) {
            // text/plain + no-cors: ส่งไป Google Apps Script ได้โดยไม่ติด CORS (อ่านผลตอบกลับไม่ได้ แต่ข้อมูลถึงปลายทาง)
            await fetch(LEAD_FORM_CONFIG.endpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) });
            document.getElementById('lead-done-sub').textContent = 'ทีมงานจะติดต่อกลับตามช่องทางและเวลาที่ท่านสะดวก';
        } else {
            console.info('Lead form (โหมดทดสอบ — ไม่ได้ส่งไปที่ใด):', data);
            document.getElementById('lead-done-sub').textContent = 'โหมดทดสอบ: ข้อมูลยังไม่ได้ถูกส่งไปที่ใด (ยังไม่ได้ตั้งปลายทางรับข้อมูล)';
        }
        elLeadForm.reset();
        leadCustomProducts = [];
        document.getElementById('btn-clear-highlight').click(); // ส่งแล้ว → ล้างสินค้าที่ติ๊กไว้
        elLeadForm.classList.add('hidden');
        elLeadDone.classList.remove('hidden');
    } catch (err) {
        alert(`ส่งข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง (${err.message})`);
    } finally {
        btn.disabled = false;
        btn.textContent = 'ส่งคำขอข้อมูล';
    }
});
// แก้ช่องที่ขึ้นแดงแล้ว → เอาสีแดงออกทันที
elLeadForm.addEventListener('input', (e) => {
    const w = e.target.closest('.invalid'); if (w) w.classList.remove('invalid');
    // อีเมล/เบอร์ใช้แทนกันได้ → พิมพ์ช่องใดช่องหนึ่งแล้วเอาสีแดงออกทั้งคู่
    if (e.target.id === 'lead-email' || e.target.id === 'lead-phone') ['lead-email', 'lead-phone'].forEach(id => document.getElementById(id).closest('.lead-field').classList.remove('invalid'));
});
elLeadForm.addEventListener('change', (e) => { const w = e.target.closest('.invalid'); if (w) w.classList.remove('invalid'); });
document.getElementById('lead-phone').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
document.getElementById('btn-request-info').addEventListener('click', openLeadForm);
document.getElementById('lead-close').addEventListener('click', closeLeadForm);
document.getElementById('lead-done-close').addEventListener('click', closeLeadForm);
elLeadOverlay.addEventListener('click', (e) => { if (e.target === elLeadOverlay) closeLeadForm(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !elLeadOverlay.classList.contains('hidden')) closeLeadForm(); });
