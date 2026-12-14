// GreenCat — ค่าคงที่ (File ID / API Key), อ่านไฟล์จาก Google Drive, Cache (IndexedDB) และตัวแปรกลางของตาราง
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// โครงสร้างข้อมูลสำหรับตาราง (เหมือนในรูปเป๊ะๆ)
// โหลดไฟล์ "Master.xlsx" จาก Google Drive โดยอัตโนมัติหลัง Login สำเร็จ (ไม่ต้องกดอัปโหลดเอง)
// อ่านผ่าน Drive API ด้วย API Key ล้วนๆ (ไม่ต้อง Sign-in) — ใช้ได้เพราะไฟล์บน Drive ตั้งค่า Share
// เป็น "Anyone with the link: Viewer" ไว้ ส่วนการ "เขียน/อัปเดต" ไฟล์ทำที่หน้า Convert/index.html
// ซึ่งต้อง Sign-in ด้วยบัญชี Google ที่มีสิทธิ์ Editor เท่านั้น
// (API Key นี้ถูก Restrict ไว้ที่ Google Cloud Console ให้ใช้ได้เฉพาะโดเมนเว็บนี้ + Drive API เท่านั้น
// ปลอดภัยที่จะฝังในโค้ดฝั่ง Client ตามมาตรฐานของ Google — ไม่เหมือน Password/Token ที่ต้องเก็บเป็นความลับ)
// ประกาศไว้บนสุดของสคริปต์ (ก่อน initGate() ด้านล่างที่อาจเรียก loadMasterFile() ทันทีตอนโหลดหน้า
// ถ้าเคย Login ค้าง session ไว้) ไม่งั้นจะชน Temporal Dead Zone ของ const พังตั้งแต่โหลดหน้าแรก
const GOOGLE_API_KEY = 'AIzaSyA40JDSQZfoaMOmHLfw_SxHdt0aXQX9T7k';
const DRIVE_FILE_ID = '1kRJaUJiaA3NmBwj48IcKWhs4Fqs2I_hg';
// File ID ของไฟล์ Link Master บน Google Drive ("Link Master.xlsx" รูปแบบใหม่: Sheet "Link Master" มีคอลัมน์ สถานะ Active/Inactive
// — แก้ข้อมูลที่ไฟล์บน Drive ได้โดยตรง · ต้องเป็นไฟล์ .xlsx แชร์ Anyone with the link: Viewer)
// ถ้าเปลี่ยนไฟล์ ต้องแก้ค่าเดียวกันที่ Convert/index.html ด้วย · ถ้าตั้งเป็น '' หน้า Document จะแสดงข้อมูลตัวอย่าง (Mock) แทน
// (ไฟล์รูปแบบเดิม Sheet "Link เอกสาร" ID 1uPABIAxwXlKCWoCCqLmUUvLCe897_rj8 — ตัวอ่านยังรองรับอยู่)
const LINKED_DRIVE_FILE_ID = '1eKrACeoWriyWRKC1dLk8QmuycPLQmVX7';

// ============================================================================
// จำไฟล์จาก Google Drive ไว้ในเบราว์เซอร์ (IndexedDB) — เปิดหน้าครั้งถัดไปแสดงข้อมูลที่จำไว้ทันที
// แล้วถาม Drive เบื้องหลังแค่ "แก้ไขล่าสุดเมื่อไหร่" (เร็วกว่าดาวน์โหลดทั้งไฟล์มาก) โหลดใหม่เฉพาะเมื่อไฟล์เปลี่ยน
// ปุ่มรีเฟรชยังบังคับโหลดใหม่ได้ · กด "ออกจากระบบ" = ลบข้อมูลที่จำไว้ทั้งหมด
// ถ้าเบราว์เซอร์ปิด IndexedDB (เช่นบางโหมด Private) ทุกฟังก์ชันด้านล่างจะคืนค่าว่าง → ทำงานแบบเดิม (โหลดใหม่ทุกครั้ง)
// ============================================================================
const DATA_CACHE_DB = 'greencat-cache';
const DATA_CACHE_STORE = 'files';
let masterTouched = false;      // ผู้ใช้เริ่มใช้ตาราง (กรอง/ค้นหา/Highlight) แล้วหรือยัง — ถ้าใช่ จะไม่สลับข้อมูลใหม่ให้เอง
let pendingMaster = null;       // ข้อมูลใหม่ที่รอผู้ใช้กดอัปเดต { rows, modifiedTime }

function idbOpen() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error('IndexedDB ไม่พร้อมใช้งาน')); return; }
        const req = indexedDB.open(DATA_CACHE_DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(DATA_CACHE_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
async function cacheGet(key) {
    try {
        const db = await idbOpen();
        return await new Promise((resolve, reject) => {
            const q = db.transaction(DATA_CACHE_STORE).objectStore(DATA_CACHE_STORE).get(key);
            q.onsuccess = () => resolve(q.result || null);
            q.onerror = () => reject(q.error);
        });
    } catch (e) { return null; }
}
async function cacheSet(key, value) {
    try {
        const db = await idbOpen();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(DATA_CACHE_STORE, 'readwrite');
            tx.objectStore(DATA_CACHE_STORE).put(value, key);
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
        });
    } catch (e) { /* จำไม่ได้ก็ไม่เป็นไร ครั้งหน้าโหลดใหม่ */ }
}
async function cacheClear() {
    try {
        const db = await idbOpen();
        await new Promise(resolve => {
            const tx = db.transaction(DATA_CACHE_STORE, 'readwrite');
            tx.objectStore(DATA_CACHE_STORE).clear();
            tx.oncomplete = resolve;
            tx.onerror = resolve;
        });
    } catch (e) { /* ignore */ }
}
async function driveModifiedTime(fileId) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=modifiedTime&key=${GOOGLE_API_KEY}&_=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()).modifiedTime;
}
async function driveDownload(fileId) {
    // ใส่ timestamp ต่อท้าย URL กัน Google/เบราว์เซอร์ส่งไฟล์เก่าที่ cache ไว้กลับมา
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${GOOGLE_API_KEY}&_=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
}
function fmtDataTime(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.';
}

const GREEN_ATTRS = [
    { id: 'Low Corbon Emission', label: 'Low\nCarbon\nEmission' }, // สะกดตามไฟล์ต้นฉบับ
    { id: 'Operation Carbon', label: 'Operation\nCarbon' },
    { id: 'Circularity', label: 'Circularity' },
    { id: 'Well-being', label: 'Well\n-being' }
];

let masterData = []; // เก็บข้อมูลแถวของสินค้าทั้งหมด
let totalLeafColumnCount = 0; // จำนวนคอลัมน์จริงทั้งหมด (ตั้งค่าใน buildHeader) ใช้เป็น colspan ใน tbody
let certStructure = {}; // เก็บโครงสร้าง Certification แบบ Tree (Name -> Category -> Credit)
let filters = { bu: new Set(), group: new Set() };
let activeCerts = new Set(); // เพิ่ม: เก็บรายชื่อ Cert ที่ผู้ใช้เลือกให้แสดงผล

// เพิ่ม: เก็บสถานะการ Highlight แบบเลือกได้หลายแถว/หลายคอลัมน์พร้อมกัน
// ใช้ rowKey/colKey เป็น string คงที่ ไม่อิงตำแหน่ง DOM เพื่อให้ selection อยู่รอดข้าม re-render (เช่นตอนพิมพ์ค้นหา)
let selectedRows = new Set();
let selectedCols = new Set();

// เพิ่ม: สถานะการเรียงลำดับ (Sort) ตามคอลัมน์ Product Group / BU / Category / Products
// key = 'group' | 'bu' | 'cat' | 'name' | null (null = ไม่เรียง ใช้ลำดับเดิมจากไฟล์ต้นฉบับ)
// dir = 1 (น้อยไปมาก / A-Z) หรือ -1 (มากไปน้อย / Z-A)
let currentSort = { key: null, dir: 1 };

// ความสูงของแถวชื่อ Credit แนวตั้ง (ตามจุดที่วงในรูปตัวอย่าง) — Default 250px แต่ผู้ใช้ลากปรับเองได้
// ค่าเริ่มต้นปรับตามความสูงจอ: จอสูง ≥ 900px ใช้ 250px เท่าเดิม จอเตี้ย (เช่นโน้ตบุ๊ก 14" ที่ตั้งขยาย 125–150%
// เหลือพื้นที่ ~620–730px) ลดลงเป็น ~150–190px ให้เห็นแถวข้อมูลมากขึ้น — ชื่อที่ถูกตัดยังชี้เมาส์ดูชื่อเต็มได้ (title)
function defaultCreditRowHeight() {
    const vh = window.innerHeight || 900;
    return Math.round(Math.max(120, Math.min(250, 140 + (vh - 600) * 110 / 300)));
}
let creditRowHeight = defaultCreditRowHeight();
let creditRowUserSet = false; // ผู้ใช้ลากปรับเองแล้ว → ไม่ปรับอัตโนมัติตามขนาดจออีก (จนกว่าจะกดรีเซ็ต)
let creditRowStyleEl = null;
function applyCreditRowHeight() {
    if (!creditRowStyleEl) {
        creditRowStyleEl = document.createElement('style');
        creditRowStyleEl.id = 'credit-row-style';
        document.head.appendChild(creditRowStyleEl);
    }
    const textMaxHeight = Math.max(creditRowHeight - 10, 20); // เผื่อที่ให้ padding-bottom ของข้อความ
    creditRowStyleEl.textContent = `
        tr.credit-name-row > th { height: ${creditRowHeight}px; }
        tr.credit-name-row > th .vertical-text { max-height: ${textMaxHeight}px; }
    `;
}

// DOM (cache ไว้ครั้งเดียว ลดการเรียก getElementById ซ้ำๆ ในทุกครั้งที่ render/filter)
const elUpload = document.getElementById('upload-section');
const elLoadingScreen = document.getElementById('loading-section');
const elDash = document.getElementById('dashboard-section');
const elDrop = document.getElementById('drop-zone');
const elFile = document.getElementById('file-input');
const elLoad = document.getElementById('loading');
const elSearch = document.getElementById('search');
// ตัวกรอง BU / Product Group แบบ Multi-select — เก็บสถานะเป็น Set ของค่าที่เลือกไว้
// ว่าง (size === 0) หมายถึง "ไม่กรอง" แสดงทุกค่า เหมือนตอนเป็น <select> ค่า ""
const elMsFilterBu = document.getElementById('ms-filter-bu');
const elMsFilterBuBtn = document.getElementById('ms-filter-bu-btn');
const elMsFilterBuLabel = document.getElementById('ms-filter-bu-label');
const elMsFilterBuPanel = document.getElementById('ms-filter-bu-panel');
const elMsFilterGroup = document.getElementById('ms-filter-group');
const elMsFilterGroupBtn = document.getElementById('ms-filter-group-btn');
const elMsFilterGroupLabel = document.getElementById('ms-filter-group-label');
const elMsFilterGroupPanel = document.getElementById('ms-filter-group-panel');
let selectedBu = new Set();
let selectedGroup = new Set();
const elCount = document.getElementById('count');
const elSelectedCount = document.getElementById('selected-count');
const elTbody = document.getElementById('table-body');
const elThead = document.getElementById('table-head');
// อ้างอิง Element ของโครงสร้างตารางแบบแยก 2 table (header/body) — ดูเหตุผลที่ HTML ด้านบน
const elHeaderScroll = document.getElementById('header-scroll');
const elScrollContainer = document.getElementById('scroll-container');
const elHeaderColgroup = document.getElementById('header-colgroup');
const elBodyColgroup = document.getElementById('body-colgroup');

// Sync การเลื่อนแนวนอน: พอ scroll-container (ตัว body ที่ scroll ได้จริง) เลื่อนซ้าย-ขวา
// ให้ header-scroll เลื่อน scrollLeft ตามทันที เพื่อให้หัวตารางกับข้อมูลตรงคอลัมน์กันเป๊ะๆ
elScrollContainer.addEventListener('scroll', () => {
    elHeaderScroll.scrollLeft = elScrollContainer.scrollLeft;
}, { passive: true });

// แก้บั๊ก: header-scroll (overflow: hidden ไม่มี scrollbar) กว้างกว่า scroll-container (overflow: auto
// มี scrollbar แนวตั้งกิน 10px ตาม ::-webkit-scrollbar ที่ตั้งไว้) ทำให้ scrollLeft สูงสุดที่ทำได้จริง
// ของสองกล่องนี้ไม่เท่ากัน — เลื่อนไปสุดขวาแล้ว header จะ "สุด" ก่อน body ตามส่วนต่างของความกว้าง
// scrollbar พอดี ทำให้คอลัมน์ header กับ data เหลื่อมกันเฉพาะตอนอยู่สุดขอบขวา จึงต้องเผื่อที่ว่างขวา
// (padding-right) ให้ header-scroll เท่ากับความกว้าง scrollbar จริงของเบราว์เซอร์ ณ ขณะนั้นเสมอ
function syncHeaderScrollGutter() {
    const hasVScroll = elScrollContainer.scrollHeight > elScrollContainer.clientHeight;
    const gutter = hasVScroll ? Math.max(0, elScrollContainer.offsetWidth - elScrollContainer.clientWidth) : 0;
    elHeaderScroll.style.paddingRight = `${gutter}px`;
}
window.addEventListener('resize', debounce(syncHeaderScrollGutter, 150));

// Debounce ทั่วไป: ลดจำนวนครั้งที่ต้อง re-render ตาราง (ซึ่งราคาแพงบนข้อมูลจำนวนมาก)
function debounce(fn, delay) {
    let timer;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

function rowKeyOf(row) {
    return `${row.group}_${row.bu}_${row.name}`;
}
