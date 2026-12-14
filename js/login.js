// GreenCat — Login (External / Internal), รหัสผ่าน, สิทธิ์ BU, Export Admin flag และการรวม Master × Link Master
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// LOGIN GATE — กันหน้าเบื้องต้นฝั่ง Client เท่านั้น (ไม่ใช่ Security จริง)
// ============================================================================
// รายชื่อ User/Password/Role อยู่ในไฟล์แยกต่างหาก "users.js" (โหลดผ่าน <script src="users.js">
// ก่อนหน้านี้แล้ว) ถ้าไฟล์นั้นหาไม่เจอหรือลืมอัปโหลดคู่กัน ตัวแปร GATE_USERS จากไฟล์นั้นจะไม่มีค่า
// เก็บใส่ตัวแปรใหม่ USERS_LIST พร้อม fallback เป็นอาเรย์ว่าง (ห้ามใช้ชื่อ GATE_USERS ซ้ำตรงนี้
// เพราะ users.js ประกาศด้วย const ไว้แล้วในสโคปเดียวกัน จะชนกันจน Syntax Error ทั้งหน้า)
const USERS_LIST = (typeof GATE_USERS !== 'undefined' && Array.isArray(GATE_USERS)) ? GATE_USERS : [];
if (USERS_LIST.length === 0) {
    console.error('ไม่พบไฟล์ users.js หรือไม่มีรายชื่อ User เลย กรุณาตรวจสอบว่าอัปโหลด users.js ไว้โฟลเดอร์เดียวกับไฟล์นี้แล้ว');
}

// เก็บสถานะไว้ที่ sessionStorage เพื่อไม่ต้องกรอกซ้ำระหว่างที่ยังไม่ปิดแท็บ/เบราว์เซอร์
const GATE_SESSION_KEY = 'lowcarb_gate_unlocked';
const GATE_SESSION_USER_KEY = 'lowcarb_gate_user'; // เก็บ username ปัจจุบัน
const GATE_SESSION_ROLE_KEY = 'lowcarb_gate_role'; // เก็บ role ปัจจุบัน
const GATE_SESSION_MODE_KEY = 'lowcarb_gate_mode'; // 'internal' (Login ด้วยบัญชี) | 'external' (ไม่ใช้บัญชี)
// External = เห็นเฉพาะตารางหน้า Main (ซ่อนเมนู Burger + showPage() ไม่ยอมเปิดหน้าอื่น)
// หมายเหตุ: เป็นการซ่อนฝั่ง Client เท่านั้น เหมือน Login Gate — ไม่ใช่การกันสิทธิ์จริง
let gateAccessMode = 'internal';
// ผู้ใช้ที่จำกัด BU (ช่อง bu ใน users.js เช่น bu: ['SCG']) — ใช้ค่าตามคอลัมน์ BU ของตาราง Main
//   ตาราง Main: แสดงเฉพาะแถวที่ BU ตรง (กรองตั้งแต่ processData → ตัวกรอง/จำนวน/Export ตามไปด้วย)
//   เอกสาร (Document, Health Check, Pop-up, Export): เฉพาะเอกสารของสินค้าที่อยู่ในตารางนั้น (จับคู่ชื่อแบบเดียวกับ Pop-up)
//   ไม่เห็นหน้า Setting · null = ไม่จำกัด (เห็นทุก BU)
// หมายเหตุ: กรองในเบราว์เซอร์เท่านั้น — ไฟล์บน Drive ยังเปิดได้ด้วยลิงก์ ไม่ใช่การป้องกันจริง
let gateDocScope = null;
let gateIsAdmin = false; // role: 'admin' ใน users.js → เห็นปุ่ม Export Admin
// แถวดิบของ Master.xlsx (ทั้งไฟล์ ก่อนกรอง BU) + รายการเอกสารที่ต้องมีที่คำนวณจากแถวนั้น (ดู docsFromLinkMaster)
let masterRawRows = null, lmRequiredCache = null, masterModifiedTime = null;
function setDocScope(username) {
    const u = username ? USERS_LIST.find(x => (x.username || '').toLowerCase() === String(username).trim().toLowerCase()) : null;
    const list = u && u.bu ? [].concat(u.bu).map(s => String(s).trim().toUpperCase()).filter(Boolean) : [];
    gateDocScope = list.length ? list : null;
    gateIsAdmin = !!(u && String(u.role || '').toLowerCase() === 'admin');
    document.getElementById('doc-export-admin').classList.toggle('hidden', !gateIsAdmin);
    document.querySelectorAll('.nav-menu-item[data-page="setting"]').forEach(el => el.classList.toggle('page-hidden', !!gateDocScope));
}
const inDocScope = bu => !gateDocScope || gateDocScope.includes(String(bu || '').trim().toUpperCase());
// เก็บเอกสารทั้งไฟล์ไว้ที่ docState.allDocs (ใช้จับคู่ชื่อ) แล้วกรองตามสิทธิ์ลง docState.docs
function setAllDocs(all) {
    docState.lmMeta = all.meta || null; // สรุปแถวของ Link Master รูปแบบใหม่ (Active / Inactive / ยังไม่มีไฟล์)
    docState.lm = all.lm || null;       // ผลรวม Master × Link Master (แถวที่ใช้จริง) — null = ไฟล์รูปแบบเดิม
    docState.lmRows = all.lmRows || null;
    docState.lmFileMap = all.lmFileMap || null; // Sheet "Doc Type Mapping" (+ .types = Sheet "Doc Types") ในไฟล์ (null = ไม่มี → ใช้ค่าเริ่มต้นในโค้ด)
    typeColorCache = null;
    docState.allDocs = all;
    docState.docs = scopeDocs(all);
}
function scopeDocs(all) {
    if (!gateDocScope) return all;
    if (all.lm) return all.filter(d => inDocScope(d.bu)); // BU มาจาก Master แล้ว — กรองตรงๆ ได้เลย
    if (!masterData.length) return []; // ตาราง Main ยังไม่โหลด — จะกรองใหม่ใน refreshDocScope() หลังโหลดเสร็จ
    const keep = new Set();
    masterData.forEach(row => findProductDocs(row).products.forEach(p => keep.add(p.pkey)));
    return all.filter(d => keep.has(d.pkey));
}
// ตาราง Main โหลด/เปลี่ยน → กรองเอกสารใหม่ตามสินค้าที่ผู้ใช้เห็น
function refreshDocScope() {
    if (!docState.loaded || !docState.allDocs) return;
    if (docState.lmRows) setAllDocs(docsFromLinkMaster(docState.lmRows, docState.lmFileMap)); // Master / การผูกเปลี่ยน → รวมกับ Link Master ใหม่
    else if (!gateDocScope) return;
    else docState.docs = scopeDocs(docState.allDocs);
    docState.focus = null;
    buildDocFilterOptions();
    onDocsChanged();
    if (!elDocPage.classList.contains('page-hidden')) renderDocumentPage();
}
const docScopeLabel = () => gateDocScope ? `เฉพาะ BU ${gateDocScope.join(', ')}` : '';

const elGate = document.getElementById('login-gate');
const elGateUserInput = document.getElementById('login-gate-username');
const elGateInput = document.getElementById('login-gate-input');
const elGateError = document.getElementById('login-gate-error');
const GATE_ERROR_TEXT = elGateError.textContent;
const elGateSubmit = document.getElementById('login-gate-submit');
const elWhoami = document.getElementById('whoami-badge');

function findUser(username) {
    const target = username.trim().toLowerCase();
    return USERS_LIST.find(u => (u.username || '').toLowerCase() === target);
}

// ---- รหัสผ่านแบบ Hash (PBKDF2-SHA256 ผ่าน Web Crypto ของเบราว์เซอร์) ----
// users.js เก็บเฉพาะ passwordHash รูปแบบ  pbkdf2-sha256$<จำนวนรอบ>$<salt base64>$<hash base64>
// สร้างค่าได้ที่หน้า Setting → "ผู้ใช้งานและสิทธิ์" → สร้าง Hash (หรือพิมพ์ await hashPassword('รหัส') ใน Console)
// หมายเหตุ: ช่วยไม่ให้ใครอ่านรหัสผ่านจริงจาก users.js ได้ แต่ยังไม่ใช่ระบบความปลอดภัยจริง (การเช็คอยู่ในเบราว์เซอร์)
const PW_HASH_ITERATIONS = 600000; // ตามคำแนะนำ OWASP สำหรับ PBKDF2-HMAC-SHA256
const PW_HASH_RE = /^pbkdf2-sha256\$(\d+)\$([A-Za-z0-9+/]+={0,2})\$([A-Za-z0-9+/]+={0,2})$/;
const pwB64 = bytes => btoa(String.fromCharCode(...bytes));
const pwUnB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function pwCryptoReady() { return !!(window.crypto && window.crypto.subtle); }
async function pbkdf2Bits(password, salt, iterations) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
async function hashPassword(password, iterations = PW_HASH_ITERATIONS) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return `pbkdf2-sha256$${iterations}$${pwB64(salt)}$${pwB64(await pbkdf2Bits(password, salt, iterations))}`;
}
async function verifyPassword(password, stored) {
    const m = PW_HASH_RE.exec(String(stored || '').trim());
    if (!m) return false;
    const got = await pbkdf2Bits(password, pwUnB64(m[2]), +m[1]);
    const want = pwUnB64(m[3]);
    if (got.length !== want.length) return false;
    let diff = 0;
    for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i]; // เทียบแบบใช้เวลาเท่ากันทุกครั้ง
    return diff === 0;
}
// ค่าหลอกไว้คำนวณตอนไม่พบชื่อผู้ใช้ ให้ใช้เวลาพอๆ กับกรณีพบ (ไม่บอกใบ้ว่าชื่อผู้ใช้ไหนมีอยู่)
const PW_DUMMY_HASH = `pbkdf2-sha256$${PW_HASH_ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;
// users.js รุ่นเก่าที่ยังมี password แบบข้อความ → ไม่รับแล้ว แจ้งใน Console ให้เปลี่ยนเป็น passwordHash
USERS_LIST.filter(u => u.password !== undefined).forEach(u =>
    console.warn(`users.js: ผู้ใช้ "${u.username}" ยังเก็บรหัสผ่านแบบข้อความ (password) — ไม่รับแล้ว ให้เปลี่ยนเป็น passwordHash`));

function showWhoami(username, role) {
    if (!elWhoami) return;
    if (!username) { elWhoami.classList.add('hidden'); elWhoami.textContent = ''; return; }
    elWhoami.textContent = `👤 ${username}${role ? ' (' + role + ')' : ''}${gateDocScope ? ' · ' + docScopeLabel() : ''}`;
    elWhoami.classList.remove('hidden');
}

function applyAccessMode(mode) {
    gateAccessMode = mode === 'external' ? 'external' : 'internal';
    document.body.dataset.access = gateAccessMode;
    // อ้าง element ตรงๆ (ตัวแปร elNavMenuBtn ประกาศทีหลัง — initGate() ทำงานก่อนถึงบรรทัดนั้น)
    document.getElementById('nav-menu-btn').classList.toggle('page-hidden', gateAccessMode === 'external');
    document.getElementById('btn-request-info').classList.toggle('hidden', gateAccessMode !== 'external');
    // ตารางอาจ render ไปก่อน Login (โหลดจาก Cache) → ปรับคำอธิบายช่องติ๊ก + ปุ่มบนแถบลอยให้ตรงโหมด
    document.querySelectorAll('#table-body .row-check').forEach(el => { el.title = rowCheckTip(); });
    document.getElementById('lead-bar-go').textContent = gateAccessMode === 'internal' ? 'ดูเอกสาร →' : 'ขอข้อมูลสินค้านี้ →';
}
function rowCheckTip() {
    return gateAccessMode === 'internal' ? 'เลือกสินค้านี้เพื่อดูเอกสาร' : 'เลือกสินค้านี้เพื่อขอข้อมูล';
}

function unlockGate(username, role, mode) {
    elGate.style.display = 'none';
    elGateUserInput.value = '';
    elGateInput.value = '';
    applyAccessMode(mode);
    if (gateAccessMode === 'external') {
        elWhoami.textContent = '🌐 External (Read-only)';
        elWhoami.classList.remove('hidden');
    } else {
        showWhoami(username, role);
    }
    loadMasterFile();
}

function saveGateSession(user, role, mode) {
    try {
        sessionStorage.setItem(GATE_SESSION_KEY, '1');
        sessionStorage.setItem(GATE_SESSION_USER_KEY, user);
        sessionStorage.setItem(GATE_SESSION_ROLE_KEY, role);
        sessionStorage.setItem(GATE_SESSION_MODE_KEY, mode);
    } catch (e) { /* บาง browser อาจปิด storage ไว้ ไม่เป็นไร แค่ต้องกรอกใหม่ทุกครั้ง */ }
}

// สลับแท็บ Internal / External ในหน้า Login
function setGateTab(tab) {
    document.querySelectorAll('[data-gate-tab]').forEach(b => {
        const on = b.dataset.gateTab === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.getElementById('login-gate-internal').classList.toggle('hidden', tab !== 'internal');
    document.getElementById('login-gate-external').classList.toggle('hidden', tab !== 'external');
    if (tab === 'internal') elGateUserInput.focus();
}
document.querySelectorAll('[data-gate-tab]').forEach(b => b.addEventListener('click', () => setGateTab(b.dataset.gateTab)));
document.getElementById('login-gate-guest').addEventListener('click', () => {
    saveGateSession('', 'external', 'external');
    unlockGate('', 'external', 'external');
});

let gateChecking = false;
async function tryUnlock() {
    if (gateChecking) return;
    const enteredUser = elGateUserInput.value;
    const enteredPass = elGateInput.value;
    const user = findUser(enteredUser);
    const fail = (msg) => {
        elGateError.textContent = msg || GATE_ERROR_TEXT;
        elGateError.classList.remove('hidden');
        elGateInput.classList.add('shake');
        setTimeout(() => elGateInput.classList.remove('shake'), 350);
    };
    if (!pwCryptoReady()) { fail('เบราว์เซอร์นี้ตรวจรหัสผ่านไม่ได้ (ต้องเปิดผ่าน https)'); return; }

    gateChecking = true;
    const btnText = elGateSubmit.textContent;
    elGateSubmit.disabled = true;
    elGateSubmit.textContent = 'กำลังตรวจสอบ…';
    let ok = false;
    try {
        ok = await verifyPassword(enteredPass, user && user.passwordHash ? user.passwordHash : PW_DUMMY_HASH) && !!(user && user.passwordHash);
    } catch (e) {
        console.error('ตรวจรหัสผ่านไม่สำเร็จ', e);
    } finally {
        gateChecking = false;
        elGateSubmit.disabled = false;
        elGateSubmit.textContent = btnText;
    }
    if (ok) {
        setDocScope(user.username);
        saveGateSession(user.username, user.role || '', 'internal');
        unlockGate(user.name || user.username, user.role, 'internal');
    } else {
        fail();
    }
}

elGateSubmit.addEventListener('click', tryUnlock);
[elGateUserInput, elGateInput].forEach(el => {
    el.addEventListener('keydown', e => {
        if (e.key === 'Enter') tryUnlock();
        elGateError.classList.add('hidden'); // ซ่อน error ทันทีที่เริ่มพิมพ์ใหม่
    });
});

// ปุ่มออกจากระบบ: ล้างสถานะและกลับไปหน้า Login (ไม่ได้ปิดแท็บ/รีเฟรชหน้า)
document.getElementById('btn-logout')?.addEventListener('click', () => {
    try {
        sessionStorage.removeItem(GATE_SESSION_KEY);
        sessionStorage.removeItem(GATE_SESSION_USER_KEY);
        sessionStorage.removeItem(GATE_SESSION_ROLE_KEY);
        sessionStorage.removeItem(GATE_SESSION_MODE_KEY);
    } catch (e) { /* ignore */ }
    // ลบข้อมูลที่จำไว้ในเบราว์เซอร์ด้วย (กันข้อมูลค้างในเครื่องที่ใช้ร่วมกัน)
    cacheClear().finally(() => location.reload());
});
