// GreenCat — หน้า Health Check: ตรวจกฎ, คะแนน, สินค้าที่เอกสารยังไม่ครบ
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ============================================================================
// หน้า HEALTH CHECK — ตรวจคุณภาพข้อมูลเอกสาร (Link Master ชุดเดียวกับหน้า Document) ตามกฎในหน้า Setting
// เฟส 1 (ทำแล้ว): ความครบถ้วนของช่องบังคับ, วันหมดอายุ, รูปแบบข้อมูล, ลิงก์, ความสดของไฟล์บน Drive
// ยังไม่ทำ: แถวที่ถูกตัดทิ้งตอน Convert, ความสอดคล้อง Main ↔ Document, หลักฐานรองรับ Credit
// ============================================================================
const elHealthPage = document.getElementById('health-page');
const elHcSource = document.getElementById('hc-source');
const elHcSearch = document.getElementById('hc-search');
const elHcSev = document.getElementById('hc-filter-sev');
const elHcCat = document.getElementById('hc-filter-cat');
const elHcBu = document.getElementById('hc-filter-bu');
const elHcBody = document.getElementById('hc-body');
const HC_PAGE_SIZE = 300;

const hcState = { computed: false, issues: [], completeness: [], catScores: {}, overall: null, buRows: [], meta: null, rule: '', showAll: false, showAllProducts: false, missType: '', checkedAt: null };
const HC_PRODUCT_PAGE_SIZE = 100;

elHcCat.innerHTML = '<option value="">ทุกหมวด</option>' + HC_CATEGORIES.filter(c => !c.pending)
    .map(c => `<option value="${c.id}">${escAttr(c.label)}</option>`).join('');

function hcCatLabel(id) { const c = HC_CATEGORIES.find(x => x.id === id); return c ? c.label : id; }
function hcScoreClass(n) { return n === null ? '' : n >= 85 ? 'hc-good' : n >= 70 ? 'hc-mid' : 'hc-bad'; }
function hcScoreColor(n) { return n >= 85 ? '#16a34a' : n >= 70 ? '#d97706' : '#dc2626'; }
function hcSevPill(sev) { return `<span class="hc-sev ${sev}"><span class="hc-dot ${sev}"></span>${HC_SEVERITY_LABEL[sev]}</span>`; }
function shortUrl(u) { return u.length > 70 ? u.slice(0, 67) + '...' : u; }

// บอกว่าลิงก์อยู่ที่ไหน (Site ไหน / OneDrive ส่วนตัว / Google Drive) — ใช้เป็นรายละเอียดของกฎ link_unofficial
function linkLocation(u) {
    let m = /\/sites\/([^/?#]+)/i.exec(u) || /\/:[a-z]:\/s\/([^/?#]+)/i.exec(u);
    if (m) return `Site: ${decodeURIComponent(m[1])}`;
    if (/\/personal\//i.test(u)) return 'OneDrive ส่วนตัว';
    if (/drive\.google\.com/i.test(u)) return 'Google Drive';
    try { return new URL(u).hostname; } catch (e) { return shortUrl(u); }
}

// อ่านวันที่แก้ไขล่าสุดของไฟล์บน Drive (ใช้ API Key เดิม ไม่ต้อง Sign-in)
async function fetchDriveMeta() {
    const files = [
        { id: DRIVE_FILE_ID, label: 'Master.xlsx (หน้า Main)' },
        { id: LINKED_DRIVE_FILE_ID, label: 'Link Master.xlsx (หน้า Document)' }
    ].filter(f => f.id);
    return Promise.all(files.map(async f => {
        try {
            const res = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?fields=name,modifiedTime&key=${GOOGLE_API_KEY}&_=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const j = await res.json();
            return { ...f, name: j.name, modified: new Date(j.modifiedTime) };
        } catch (err) {
            return { ...f, error: err.message };
        }
    }));
}

// รันกฎทั้งหมดกับเอกสารทุกแถว → รายการปัญหา
function runHealthChecks(docs, s, meta) {
    const issues = [];
    const R = s.rules;
    const compiled = buildFileNameRegex(s.fileName);
    const today = startOfToday();
    const sep = s.fileName.separator || '';
    const seen = new Set();
    const add = (rule, d, detail) => {
        if (!R[rule] || !R[rule].on) return;
        const def = HC_RULES[rule];
        issues.push({
            rule, cat: def.cat, sev: R[rule].sev, label: def.label, fix: def.fix, detail, doc: d || null,
            scope: d ? 'doc' : 'file', pkey: d ? d.pkey : '',
            bu: d ? d.bu : '-', product: d ? d.group : '', typeCode: d ? d.typeCode : '', docName: d ? d.docName : '', row: d ? d.row : null
        });
    };
    // ปัญหาระดับสินค้า (ไม่มีแถวเอกสารให้ชี้ เพราะเอกสารยังไม่มี)
    const addProduct = (rule, p, typeCode, detail) => {
        if (!R[rule] || !R[rule].on) return;
        const def = HC_RULES[rule];
        issues.push({
            rule, cat: def.cat, sev: R[rule].sev, label: `${def.label}: ${typeCode}`, fix: def.fix, detail, doc: null,
            scope: 'product', pkey: p.pkey, bu: p.bu, product: p.group, typeCode, docName: '', row: null
        });
    };

    docs.forEach(d => {
        // ความครบถ้วน (เฉพาะแถวที่ผ่านการกรองตอน Convert แล้ว — แถวที่ไม่มี Link/Group Name ไม่อยู่ในไฟล์นี้)
        if (!d.rawTypeCode) add('req_type', d, 'ช่องประเภทเอกสารว่าง');
        if (!d.bu || d.bu === '-') add('req_bu', d, 'ช่อง BU ว่าง');
        if (!d.nameTH) add('req_name_th', d, 'ช่องชื่อสินค้า [TH] ว่าง');

        // วันหมดอายุ
        if (d.status === 'expired') {
            add('exp_expired', d, d.expiry
                ? `หมดอายุ ${fmtThaiDate(d.expiry)} (${Math.round((today - d.expiry) / 86400000)} วันที่แล้ว)`
                : `หมายเหตุในไฟล์ระบุว่า "${d.remark}"`);
        } else if (d.status === 'soon') {
            add('exp_soon', d, `หมดอายุ ${fmtThaiDate(d.expiry)} (อีก ${Math.ceil((d.expiry - today) / 86400000)} วัน)`);
        } else if (d.status === 'none' && ciIncludes(s.expiry.requiredFor, d.typeCode)) {
            add('exp_missing', d, `ประเภท ${d.typeCode} ต้องมีวันหมดอายุในชื่อไฟล์`);
        }

        // รูปแบบข้อมูล
        const name = d.docName;
        const rawName = (d.raw && d.raw.docName) || name;
        if (/^https?:\/\//i.test(name)) {
            add('fmt_link_is_url', d, shortUrl(name));
        } else if (/\n/.test(rawName.trim()) || (name.match(/\.(pdf|docx?|xlsx?|pptx?|jpe?g|png)\b/gi) || []).length > 1) {
            add('fmt_multi', d, name.replace(/\s*\n\s*/g, ' | '));
        } else {
            const r = checkFileName(name, s, compiled);
            if (!r.ok) add('fmt_pattern', d, r.checks.filter(c => !c.ok).map(c => c.msg).join(' · '));
            let prefix = r.parts.type;
            if (prefix === undefined && sep && name.includes(sep)) prefix = name.split(sep)[0];
            const pt = prefix !== undefined ? prefixToType(s, prefix) : null;
            if (pt && d.rawTypeCode && pt.toLowerCase() !== d.rawTypeCode.toLowerCase()) {
                add('fmt_prefix_type', d, `ชื่อไฟล์ขึ้นต้น "${prefix}" (= ${pt}) แต่คอลัมน์ประเภทเป็น ${d.rawTypeCode}`);
            }
            const fb = r.parts.bu;
            if (!lmMode() && fb !== undefined && ciIncludes(s.allowed.bus, fb) && d.bu && fb.toLowerCase() !== d.bu.toLowerCase()) {
                add('fmt_bu_mismatch', d, `ชื่อไฟล์ระบุ ${fb} แต่คอลัมน์ BU เป็น ${d.bu}`);
            }
        }
        const raw = d.raw || {};
        const spaced = [['docName', 'Link'], ['group', 'Group Name'], ['nameTH', '[TH]']]
            .filter(([k]) => raw[k] && raw[k] !== raw[k].trim()).map(([, l]) => l);
        if (spaced.length) add('fmt_spaces', d, `ที่คอลัมน์ ${spaced.join(', ')}`);
        if (d.rawTypeCode && !ciIncludes(s.allowed.types, d.rawTypeCode) && !lmKnownType(d.rawTypeCode)) add('fmt_unknown_type', d, `"${d.rawTypeCode}"`);
        // โหมด Link Master: BU มาจาก Master (ชื่อแบรนด์) ไม่ใช่รหัส BU ในหน้า Setting → ไม่ตรวจ
        if (!lmMode() && d.bu && d.bu !== '-' && !ciIncludes(s.allowed.bus, d.bu)) add('fmt_unknown_bu', d, `"${d.bu}"`);

        // ลิงก์ (ตรวจได้แค่รูปแบบ — เว็บนี้เปิดดูไม่ได้ว่าไฟล์บน SharePoint ยังอยู่จริงไหม เพราะต้อง Login SCG)
        if (!d.url) {
            if (docState.source.kind !== 'mock') add('link_missing', d, 'ไม่มี Hyperlink ที่ช่อง Link');
        } else {
            if (s.links.forbidEmailParam && /[?&]email=/i.test(d.url)) add('link_email', d, 'ลิงก์มีพารามิเตอร์ email= ติดมา');
            const sites = (s.links.officialSites || []).filter(Boolean);
            if (sites.length && !sites.some(x => d.url.toLowerCase().includes(x.toLowerCase()))) add('link_unofficial', d, linkLocation(d.url));
            const k = `${d.pkey}|${d.url}`;
            if (seen.has(k)) add('link_dup', d, 'ลิงก์เดียวกันซ้ำในสินค้านี้'); else seen.add(k);
        }
    });

    // เอกสารบังคับต่อ BU — 1 ปัญหาต่อ 1 สินค้า × 1 ประเภทที่ขาด
    productCompleteness(docs, s).forEach(pc => {
        pc.missing.forEach(t => addProduct('doc_missing', pc.p, t, pc.expired.includes(t)
            ? `มีเอกสาร ${t} แต่หมดอายุแล้วทั้งหมด` : `ยังไม่มีเอกสาร ${t} (${lmMode() ? 'Master ติ๊กไว้' : `บังคับสำหรับ BU ${pc.p.bu}`})`));
    });

    // ความสดของข้อมูล (ระดับไฟล์ ไม่ผูกกับเอกสาร)
    (meta || []).forEach(f => {
        if (f.error || !f.modified) return;
        const days = Math.floor((Date.now() - f.modified) / 86400000);
        if (days > s.freshness.maxDays) add('fresh_stale', null, `${f.label}: แก้ไขล่าสุด ${fmtThaiDate(f.modified)} (${days} วันที่แล้ว — เกิน ${s.freshness.maxDays} วัน)`);
    });
    return issues;
}

// ความครบของเอกสารรายสินค้า — ไฟล์รูปแบบเดิม: เทียบกับ "เอกสารบังคับต่อ BU" (DEFAULT_SETTINGS ใน rules.js ไม่มีหน้าแก้แล้ว)
// คืนเฉพาะสินค้าที่ BU มีเอกสารบังคับ: { p, required, have, expired, missing }
// โหมด Link Master (รวมกับ Master แล้ว): เอกสารที่ต้องมี = ประเภทที่ Master ติ๊กให้สินค้านั้น (แถว Active)
// แทน "เอกสารบังคับต่อ BU" · นับสินค้าที่ยังไม่มีเอกสารเลยด้วย
function lmMode() { return !!(docState.lm && docState.lm.merged); }
// สินค้าทุกตัวที่มีแถว Active (scoped = เฉพาะ BU ที่ผู้ใช้เห็น) + เอกสารของสินค้านั้น
function lmProducts(scoped) {
    const groups = new Map(groupDocsByProduct(scoped ? docState.docs : docState.allDocs).map(p => [p.pkey, p]));
    const out = new Map();
    docState.lm.rows.forEach(r => {
        if (r.status !== 'Active' || (scoped && !inDocScope(r.bu))) return;
        const pkey = `${r.bu || '-'}||${r.product}`;
        if (!out.has(pkey)) out.set(pkey, { p: groups.get(pkey) || { pkey, bu: r.bu || '-', group: r.product, names: new Set(), skus: new Set(), docs: [] }, required: [] });
        const e = out.get(pkey);
        if (!e.required.includes(r.type)) e.required.push(r.type);
    });
    return [...out.values()].sort((a, b) => a.p.bu.localeCompare(b.p.bu) || a.p.group.localeCompare(b.p.group, ['th', 'en']));
}
function completenessOf(p, required, comp) {
    const have = [], expired = [], missing = [];
    required.forEach(t => {
        const list = p.docs.filter(d => d.typeCode.toLowerCase() === t.toLowerCase());
        const allExpired = list.length > 0 && list.every(d => d.status === 'expired');
        if (!list.length) missing.push(t);
        else if (allExpired && comp.expiredCountsAsMissing) { expired.push(t); missing.push(t); }
        else have.push(t);
    });
    return { p, required, have, expired, missing };
}
function productCompleteness(docs, s) {
    const comp = s.completeness || {};
    if (lmMode()) {
        const all = lmProducts(true).map(e => completenessOf(e.p, e.required, comp));
        if (docs === docState.docs) return all;
        const keys = new Set(docs.map(d => d.pkey));
        return all.filter(pc => keys.has(pc.p.pkey));
    }
    const reqMap = comp.requiredDocs || {};
    return groupDocsByProduct(docs).map(p => {
        const buKey = Object.keys(reqMap).find(k => k.toLowerCase() === String(p.bu).toLowerCase());
        const required = buKey ? reqMap[buKey] : [];
        const have = [], expired = [], missing = [];
        required.forEach(t => {
            const list = p.docs.filter(d => d.typeCode.toLowerCase() === t.toLowerCase());
            const allExpired = list.length > 0 && list.every(d => d.status === 'expired');
            if (!list.length) missing.push(t);
            else if (allExpired && comp.expiredCountsAsMissing) { expired.push(t); missing.push(t); }
            else have.push(t);
        });
        return { p, required, have, expired, missing };
    }).filter(pc => pc.required.length);
}

// คะแนนต่อหมวด = 100 × (1 − ผลรวมโทษ / จำนวนเอกสาร) — แต่ละเอกสารโดนหักตามปัญหาที่รุนแรงที่สุดในหมวดนั้น
// หมวดความครบถ้วน = เฉลี่ยของ (ช่องบังคับในแถวเอกสาร) กับ (สัดส่วนเอกสารบังคับที่สินค้ามีครบ)
function hcCategoryScores(docs, issues, meta, pcsIn) {
    const scores = {};
    HC_CATEGORIES.filter(c => !c.pending && c.id !== 'freshness').forEach(c => {
        if (!docs.length) { scores[c.id] = null; return; }
        const worst = new Map();
        issues.forEach(i => {
            if (i.cat !== c.id || !i.doc) return;
            worst.set(i.doc, Math.max(worst.get(i.doc) || 0, HC_SEVERITY_WEIGHT[i.sev]));
        });
        let penalty = 0; worst.forEach(w => { penalty += w; });
        scores[c.id] = Math.round(100 * (1 - penalty / docs.length));
    });
    if (appSettings.rules.doc_missing.on) {
        const pcs = pcsIn || productCompleteness(docs, appSettings);
        const slots = pcs.reduce((a, pc) => a + pc.required.length, 0);
        const ok = pcs.reduce((a, pc) => a + pc.required.length - pc.missing.length, 0);
        // BU ที่ยังไม่มีเอกสารเลย (โหมด Link Master) → คะแนนความครบ = สัดส่วนเอกสารที่มีอย่างเดียว
        if (slots) scores.completeness = scores.completeness === null ? Math.round(100 * ok / slots) : Math.round((scores.completeness + 100 * ok / slots) / 2);
    }
    if (meta) {
        const files = meta.filter(f => !f.error);
        const stale = issues.filter(i => i.rule === 'fresh_stale').length;
        scores.freshness = files.length ? Math.round(100 * (1 - stale / files.length)) : null;
    }
    return scores;
}
function hcOverall(scores) {
    const v = Object.values(scores).filter(n => n !== null && n !== undefined);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

function computeHealth() {
    const docs = docState.docs;
    hcState.completeness = appSettings.rules.doc_missing.on ? productCompleteness(docs, appSettings) : [];
    hcState.issues = runHealthChecks(docs, appSettings, hcState.meta);
    hcState.catScores = hcCategoryScores(docs, hcState.issues, hcState.meta, hcState.completeness);
    hcState.overall = hcOverall(hcState.catScores);
    // ตารางคะแนนแยก BU (ไม่รวมความสดของไฟล์ ซึ่งเป็นระดับไฟล์)
    const bus = [...new Set([...docs.map(d => d.bu), ...hcState.completeness.map(pc => pc.p.bu)])].sort((a, b) => a.localeCompare(b));
    hcState.buRows = bus.map(bu => {
        const bDocs = docs.filter(d => d.bu === bu);
        const bIssues = hcState.issues.filter(i => i.scope !== 'file' && i.bu === bu);
        const pcs = hcState.completeness.filter(pc => pc.p.bu === bu);
        const sc = hcCategoryScores(bDocs, bIssues, null, pcs);
        return {
            bu, docs: bDocs.length, score: hcOverall(sc), scores: sc,
            products: groupDocsByProduct(bDocs).length,
            reqProducts: pcs.length, completeProducts: pcs.filter(pc => !pc.missing.length).length,
            required: pcs.length ? pcs[0].required : [],
            high: bIssues.filter(i => i.sev === 'high').length,
            medium: bIssues.filter(i => i.sev === 'medium').length,
            low: bIssues.filter(i => i.sev === 'low').length
        };
    }).sort((a, b) => a.score - b.score);
    const prevBu = elHcBu.value;
    elHcBu.innerHTML = '<option value="">ทุก BU</option>' + bus.map(b => `<option value="${escAttr(b)}">${escAttr(b)}</option>`).join('');
    elHcBu.value = bus.includes(prevBu) ? prevBu : '';
    hcState.computed = true;
    hcState.checkedAt = new Date();
}

async function ensureHealthData(force) {
    hcState.celebrated = null; // เข้าหน้านี้ใหม่ → ถ้าเอกสารครบ ฉลองอีกครั้ง
    if (hcState.computed && !force) { renderHealthPage(); return; }
    elHcSource.className = 'doc-source mock';
    elHcSource.textContent = 'กำลังโหลด...';
    elHcBody.innerHTML = '<div class="doc-empty">กำลังโหลดข้อมูลและตรวจสอบ...</div>';
    const metaPromise = (force || !hcState.meta) ? fetchDriveMeta() : Promise.resolve(hcState.meta);
    await loadDocs(force);
    hcState.meta = await metaPromise;
    computeHealth();
    renderHealthPage();
}

function hcFilteredIssues(ignoreRule) {
    const q = elHcSearch.value.trim().toLowerCase();
    const sev = elHcSev.value, cat = elHcCat.value, bu = elHcBu.value;
    return hcState.issues.filter(i =>
        (!sev || i.sev === sev) && (!cat || i.cat === cat) &&
        (!bu || i.bu === bu || i.scope === 'file') &&
        (ignoreRule || !hcState.rule || i.rule === hcState.rule) &&
        (!q || [i.product, i.docName, i.detail, i.label, i.typeCode].some(x => x && String(x).toLowerCase().includes(q)))
    );
}

function hcSortIssues(list) {
    const catOrder = Object.fromEntries(HC_CATEGORIES.map((c, i) => [c.id, i]));
    return list.slice().sort((a, b) =>
        HC_SEVERITY_RANK[a.sev] - HC_SEVERITY_RANK[b.sev] || catOrder[a.cat] - catOrder[b.cat] ||
        a.label.localeCompare(b.label) || a.bu.localeCompare(b.bu) || a.product.localeCompare(b.product, ['th', 'en'])
    );
}

function renderHealthPage() {
    if (!hcState.computed) return;
    const s = docState.source;
    elHcSource.className = `doc-source ${s.kind}`;
    const t = hcState.checkedAt ? hcState.checkedAt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '';
    // เลือก BU → การ์ดด้านบน (Health Score / หมวด / จำนวนปัญหา) คิดเฉพาะ BU นั้น (ค่าเดียวกับแถวในตาราง "คะแนนแยก BU")
    //   ความสดของข้อมูล = ระดับไฟล์ ไม่แยก BU จึงแสดงค่ารวมเสมอ และไม่นับใน Health Score ของ BU
    const selBu = elHcBu.value;
    const buRow = selBu ? hcState.buRows.find(r => r.bu === selBu) : null;
    const cardIssues = buRow ? hcState.issues.filter(i => i.scope === 'file' || i.bu === selBu) : hcState.issues;
    const cardScores = buRow ? { ...buRow.scores, freshness: hcState.catScores.freshness } : hcState.catScores;
    const docCount = buRow ? `${escAttr(selBu)}: ${buRow.docs.toLocaleString()} จาก ${docState.docs.length.toLocaleString()} เอกสาร` : `${docState.docs.length.toLocaleString()} เอกสาร`;
    elHcSource.innerHTML = `${escAttr(s.label)} · ตรวจเมื่อ ${t} · ${docCount}`;

    const cat = elHcCat.value;
    const overall = buRow ? buRow.score : hcState.overall;
    const catCards = HC_CATEGORIES.map(c => {
        if (c.pending) {
            return `<div class="hc-cat pending" title="${escAttr(c.pending)}"><div class="t">${escAttr(c.label)}</div><div class="n" style="color:#9ca3af">—</div><div class="s">ยังไม่เปิดใช้: ${escAttr(c.pending)}</div></div>`;
        }
        const n = cardScores[c.id];
        const count = cardIssues.filter(i => i.cat === c.id).length;
        const sub = c.id === 'freshness'
            ? (hcState.meta || []).map(f => f.error ? `${f.label.split(' ')[0]}: อ่านวันที่ไม่ได้` : `${f.label.split(' ')[0]}: ${fmtThaiDate(f.modified)}`).join('<br>')
            : `${count.toLocaleString()} ปัญหา`;
        return `<button type="button" class="hc-cat ${cat === c.id ? 'active' : ''}" data-hc-cat="${c.id}">
                    <div class="t">${escAttr(c.label)}</div>
                    <div class="n ${hcScoreClass(n)}">${n === null || n === undefined ? '—' : n}</div>
                    <div class="s">${sub}</div>
                    ${n === null || n === undefined ? '' : `<div class="hc-bar"><i style="width:${Math.max(0, n)}%;background:${hcScoreColor(n)}"></i></div>`}
                </button>`;
    }).join('');

    const sevCount = sev => cardIssues.filter(i => i.sev === sev && (!buRow || i.scope !== 'file')).length;
    const top = `<div class="hc-top">
            <div class="hc-score">
                <div class="l">Health Score${buRow ? ` · <b>${escAttr(selBu)}</b>` : ''}</div>
                <div class="n ${hcScoreClass(overall)}">${overall === null ? '—' : overall}<span style="font-size:1rem;color:#9ca3af;font-weight:600">/100</span></div>
                <div class="l" style="margin-top:6px">${hcSevPill('high')} ${sevCount('high')} &nbsp; ${hcSevPill('medium')} ${sevCount('medium')} &nbsp; ${hcSevPill('low')} ${sevCount('low')}</div>
                ${buRow ? '<div class="l" style="margin-top:4px;font-size:0.7rem">ไม่รวมความสดของไฟล์ (ทั้งไฟล์ ไม่แยก BU)</div>' : ''}
            </div>
            <div class="hc-cats">${catCards}</div>
        </div>`;

    // ชิปสรุปตามกฎ (นับตามตัวกรองอื่นๆ ยกเว้นตัวกรองกฎเอง) — คลิกเพื่อกรองเฉพาะกฎนั้น
    const byRule = {};
    hcFilteredIssues(true).forEach(i => { byRule[i.rule] = (byRule[i.rule] || 0) + 1; });
    const ruleChips = Object.keys(byRule)
        .sort((a, b) => HC_SEVERITY_RANK[appSettings.rules[a].sev] - HC_SEVERITY_RANK[appSettings.rules[b].sev] || byRule[b] - byRule[a])
        .map(r => `<button type="button" class="hc-rule ${hcState.rule === r ? 'active' : ''}" data-hc-rule="${r}"><span class="hc-dot ${appSettings.rules[r].sev}"></span>${escAttr(HC_RULES[r].label)} <b>${byRule[r]}</b></button>`)
        .join('');

    const list = hcSortIssues(hcFilteredIssues(false));
    const shown = hcState.showAll ? list : list.slice(0, HC_PAGE_SIZE);
    const rows = shown.map((i, idx) => `<tr class="${i.scope !== 'file' ? 'hc-issue-row' : ''}" ${i.scope !== 'file' ? `data-hc-issue="${idx}" title="${i.doc ? 'คลิกเพื่อเปิดเอกสารนี้ในหน้า Document' : 'คลิกเพื่อดูเอกสารที่สินค้านี้มีอยู่ในหน้า Document'}"` : ''}>
            <td>${hcSevPill(i.sev)}</td>
            <td style="white-space:nowrap">${escAttr(hcCatLabel(i.cat))}</td>
            <td>${i.scope !== 'file' ? `<span class="doc-bu">${escAttr(i.bu)}</span>` : '-'}</td>
            <td>${i.product ? `<div class="copy-cell"><span>${escAttr(i.product)}${i.typeCode ? ` ${docTypeBadge(i.typeCode)}` : ''}</span>${copyBtn(i.product, 'ชื่อสินค้า')}</div>` : ''}</td>
            <td><b>${escAttr(i.label)}</b>${i.docName ? `<div class="copy-cell"><span class="mono">${escAttr(i.docName)}</span>${copyBtn(i.docName, 'ชื่อเอกสาร')}</div>` : ''}</td>
            <td>${escAttr(i.detail)}</td>
            <td style="color:#4b5563">${escAttr(i.fix)}</td>
            <td class="mono" style="text-align:right">${i.row || ''}</td>
        </tr>`).join('');
    hcState.shownIssues = shown;
    const more = list.length > shown.length
        ? `<div class="hc-note">แสดง ${shown.length.toLocaleString()} จาก ${list.length.toLocaleString()} รายการ — <button type="button" class="underline text-blue-700" data-hc-show-all>แสดงทั้งหมด</button> หรือใช้ตัวกรอง / Export</div>`
        : '';
    const table = list.length
        ? `<div class="doc-table-wrap" style="max-height:60vh"><table class="doc-table"><thead><tr>
                <th>ความรุนแรง</th><th>หมวด</th><th>BU</th><th>สินค้า</th><th>ปัญหา / เอกสาร</th><th>รายละเอียด</th><th>วิธีแก้</th><th title="เลขแถวในไฟล์ Link Master">แถว</th>
            </tr></thead><tbody>${rows}</tbody></table></div>${more}`
        : '<div class="doc-empty">ไม่พบปัญหาตามตัวกรองที่เลือก 🎉</div>';

    const buTable = `<div class="doc-table-wrap"><table class="doc-table"><thead><tr>
            <th>BU</th><th>เอกสาร</th><th title="สินค้าที่มีเอกสารบังคับครบ / สินค้าทั้งหมดของ BU">สินค้าครบ</th><th>เอกสารบังคับ</th><th>คะแนน</th>${HC_CATEGORIES.filter(c => !c.pending && c.id !== 'freshness').map(c => `<th>${escAttr(c.label)}</th>`).join('')}
            <th>${hcSevPill('high')}</th><th>${hcSevPill('medium')}</th><th>${hcSevPill('low')}</th>
        </tr></thead><tbody>${hcState.buRows.map(r => `<tr class="hc-issue-row" data-hc-bu="${escAttr(r.bu)}" title="คลิกเพื่อกรองเฉพาะ BU นี้">
            <td><span class="doc-bu">${escAttr(r.bu)}</span></td><td>${r.docs}</td>
            <td style="white-space:nowrap">${r.reqProducts ? `<b class="${hcScoreClass(Math.round(100 * r.completeProducts / r.reqProducts))}">${r.completeProducts}/${r.reqProducts}</b> <span style="color:#6b7280">(${Math.round(100 * r.completeProducts / r.reqProducts)}%)</span>` : '<span style="color:#9ca3af">ไม่ได้ตั้ง</span>'}</td>
            <td>${r.required.map(docTypeBadge).join(' ')}</td>
            <td><b class="${hcScoreClass(r.score)}">${r.score}</b></td>
            ${HC_CATEGORIES.filter(c => !c.pending && c.id !== 'freshness').map(c => `<td class="${hcScoreClass(r.scores[c.id])}">${r.scores[c.id]}</td>`).join('')}
            <td>${r.high || ''}</td><td>${r.medium || ''}</td><td>${r.low || ''}</td>
        </tr>`).join('')}</tbody></table></div>`;

    const pending = `<div class="hc-pending-box"><b>การตรวจที่จะเพิ่มในเฟสถัดไป</b><ul>
            <li>แถวที่กรอกไม่ครบจนถูกตัดทิ้งตอนแปลงไฟล์ (ไม่มี Link / Group Name) — ให้หน้า Convert บันทึก Sheet "แถวที่ถูกตัดทิ้ง" เพิ่มใน Link Master</li>
            <li>ความสอดคล้อง Main ↔ Document และหลักฐานรองรับ Credit — รอตกลงรหัสจับคู่สินค้า (Green Cat. Code ยังว่างทุกแถว)</li>
            <li>ตรวจว่าลิงก์ SharePoint ยังเปิดได้จริง — ต้องใช้ Microsoft Graph / Power Automate (เว็บนี้ตรวจได้แค่รูปแบบลิงก์)</li>
        </ul></div>`;

    elHcBody.innerHTML = `${top}
        ${renderProductCompleteness()}
        <div class="hc-section-title">รายการปัญหา <span class="sub">${list.length.toLocaleString()} รายการ · คลิกแถวเพื่อเปิดในหน้า Document · กติกาทั้งหมดปรับได้ที่หน้า Setting</span></div>
        <div class="hc-rules">${ruleChips}</div>
        ${table}
        <div class="hc-section-title">คะแนนแยก BU <span class="sub">เรียงจากคะแนนต่ำสุด · ไม่รวมความสดของไฟล์</span></div>
        ${buTable}
        ${pending}`;
    hcCelebrateFx();
}

// ส่วน "สินค้าที่เอกสารยังไม่ครบ" — ชิปเขียว = มีแล้ว · ส้ม = มีแต่หมดอายุ (นับว่าขาด) · แดงเส้นประ = ยังไม่มี
function renderProductCompleteness() {
    if (!appSettings.rules.doc_missing.on) {
        return '<div class="hc-pending-box">ปิดกฎ "ขาดเอกสารบังคับ" ไว้ในหน้า Setting — เปิดเพื่อดูว่าสินค้าไหนเอกสารยังไม่ครบ</div>';
    }
    const cat = elHcCat.value;
    if (cat && cat !== 'completeness') return '';
    const all = hcState.completeness;
    if (!all.length) return `<div class="hc-pending-box">${lmMode() ? 'Master ยังไม่ได้ติ๊กเอกสารให้สินค้าใดเลย' : 'ไม่มีเอกสารบังคับสำหรับ BU ในไฟล์นี้ (ค่าเริ่มต้นในโค้ด)'}</div>`;
    const bu = elHcBu.value, q = elHcSearch.value.trim().toLowerCase(), mt = hcState.missType;
    const scope = all.filter(pc => (!bu || pc.p.bu === bu) &&
        (!q || [pc.p.group, ...pc.p.names, ...pc.p.skus].some(x => x && x.toLowerCase().includes(q))));
    const incomplete = scope.filter(pc => pc.missing.length && (!mt || ciIncludes(pc.missing, mt)))
        .sort((a, b) => (b.missing.length / b.required.length) - (a.missing.length / a.required.length) ||
            a.p.bu.localeCompare(b.p.bu) || a.p.group.localeCompare(b.p.group, ['th', 'en']));
    const complete = scope.filter(pc => !pc.missing.length).length;
    const pct = scope.length ? Math.round(100 * complete / scope.length) : 0;
    const missCount = t => scope.filter(pc => ciIncludes(pc.missing, t)).length;
    const missTypes = [...new Set(all.flatMap(pc => pc.missing))].sort((a, b) => missCount(b) - missCount(a));
    const typeChips = missTypes.map(t =>
        `<button type="button" class="hc-rule ${mt === t ? 'active' : ''}" data-hc-miss-type="${escAttr(t)}">ขาด ${docTypeBadge(t)} <b>${missCount(t)}</b></button>`).join('');

    const shown = hcState.showAllProducts ? incomplete : incomplete.slice(0, HC_PRODUCT_PAGE_SIZE);
    const rows = shown.map(pc => {
        const chips = pc.required.map(t => {
            if (pc.expired.includes(t)) return `<span class="hc-need exp" title="มีเอกสาร ${escAttr(t)} แต่หมดอายุแล้วทั้งหมด">${docTypeBadge(t)} หมดอายุ</span>`;
            if (pc.missing.includes(t)) return `<span class="hc-need miss" title="ยังไม่มีเอกสาร ${escAttr(t)}">${docTypeBadge(t)} ขาด</span>`;
            const doc = pc.p.docs.find(d => d.typeCode.toLowerCase() === t.toLowerCase() && d.status !== 'expired' && d.url);
            return doc
                ? `<a class="hc-need ok" href="${escAttr(doc.url)}" target="_blank" rel="noopener noreferrer" title="${escAttr(doc.docName)}">${docTypeBadge(t)} ✓</a>`
                : `<span class="hc-need ok">${docTypeBadge(t)} ✓</span>`;
        }).join('');
        const extra = [...new Set(pc.p.docs.map(d => d.typeCode))].filter(t => !ciIncludes(pc.required, t));
        const have = pc.required.length - pc.missing.length;
        return `<tr class="hc-issue-row" data-hc-product="${escAttr(pc.p.pkey)}" title="คลิกเพื่อดูเอกสารที่สินค้านี้มีอยู่ในหน้า Document">
                <td><span class="doc-bu">${escAttr(pc.p.bu)}</span></td>
                <td><div class="copy-cell"><span>${escAttr(pc.p.group)}</span>${copyBtn(pc.p.group, 'ชื่อสินค้า')}</div></td>
                <td><div class="hc-needs">${chips}</div></td>
                <td>${extra.map(docTypeBadge).join(' ')}</td>
                <td style="text-align:right;white-space:nowrap"><b class="${hcScoreClass(Math.round(100 * have / pc.required.length))}">${have}/${pc.required.length}</b></td>
            </tr>`;
    }).join('');
    const more = incomplete.length > shown.length
        ? `<div class="hc-note">แสดง ${shown.length} จาก ${incomplete.length} สินค้า — <button type="button" class="underline text-blue-700" data-hc-show-all-products>แสดงทั้งหมด</button></div>` : '';
    const table = incomplete.length
        ? `<div class="doc-table-wrap" style="max-height:50vh"><table class="doc-table"><thead><tr>
                <th>BU</th><th>สินค้า</th><th>เอกสารบังคับ</th><th>เอกสารอื่นที่มี</th><th style="text-align:right">มี/ต้องมี</th>
            </tr></thead><tbody>${rows}</tbody></table></div>${more}`
        : hcCelebrateHtml(scope, bu, mt);
    return `<div class="hc-section-title">สินค้าที่เอกสารยังไม่ครบ
            <span class="sub">ครบ <b class="${hcScoreClass(pct)}">${complete}/${scope.length}</b> สินค้า (${pct}%) · ยังไม่ครบ ${scope.length - complete} สินค้า · ${lmMode() ? 'เทียบกับเอกสารที่ Master ติ๊กไว้ (Link Master แถว Active)' : 'เทียบกับเอกสารบังคับต่อ BU (ค่าเริ่มต้น สำหรับไฟล์ Link Master รูปแบบเดิม)'}${appSettings.completeness.expiredCountsAsMissing ? ' · เอกสารหมดอายุนับเป็นขาด' : ''}</span></div>
        ${scope.length && !scope.some(pc => pc.missing.length) ? '' : `<div class="hc-rules">${typeChips}</div>`}
        ${table}
        <div class="hc-note">${lmMode() ? 'นับทุกสินค้าที่ Master ติ๊กเอกสารไว้ รวมสินค้าที่ยังไม่มีเอกสารเลย · ไม่ต้องใช้เอกสารไหน ให้ตั้งแถวนั้นเป็น Inactive ใน Link Master (อัปโหลดผ่านหน้า Convert)' : 'นับเฉพาะสินค้าที่มีอยู่ใน Link Master แล้ว — สินค้าที่อยู่ในหน้า Main แต่ไม่มีเอกสารเลย จะตรวจได้หลังตกลงรหัสจับคู่สินค้า'}</div>`;
}

// เอกสารครบทุกสินค้า (ตามตัวกรอง) → การ์ดชื่นชมเด่นๆ + Confetti ตอนเข้าหน้า / เปลี่ยนตัวกรองแล้วครบ
// กรองเฉพาะ "ขาดประเภท X" แล้วไม่เหลือ = ยังไม่ใช่ครบทุกอย่าง → ข้อความธรรมดา
function hcCelebrateHtml(scope, bu, mt) {
    if (scope.some(pc => pc.missing.length)) {
        return `<div class="doc-empty">ไม่มีสินค้าที่ขาด ${escAttr(mt || '')} ตามตัวกรองนี้</div>`;
    }
    const slots = scope.reduce((a, pc) => a + pc.required.length, 0);
    const q = elHcSearch.value.trim();
    const title = bu ? `${escAttr(bu)} เอกสารครบแล้ว!`
        : q ? (scope.length === 1 ? 'สินค้านี้เอกสารครบแล้ว!' : 'สินค้าที่ค้นหาเอกสารครบแล้ว!')
        : 'เอกสารครบทุกสินค้าแล้ว!';
    const sub = `${scope.length.toLocaleString()} สินค้า เอกสารที่ต้องมี ${slots.toLocaleString()} ตัว`;
    return `<div class="hc-celebrate" role="status" data-celebrate-key="${escAttr(`${bu}|${q}|${scope.length}`)}">
            <div class="hc-celebrate-icon" aria-hidden="true">🏆</div>
            <div class="hc-celebrate-text">
                <div class="hc-celebrate-title">${title}</div>
                <div class="hc-celebrate-sub">${sub}</div>
                <div class="hc-celebrate-thanks">ขอบคุณทุกคนครับ</div>
            </div>
        </div>`;
}

// Confetti ครั้งเดียวต่อสถานะ (เข้าหน้าใหม่ = เล่นอีกครั้ง) · ผู้ใช้ที่ตั้งลดภาพเคลื่อนไหวในเครื่อง → ไม่เล่น
function hcCelebrateFx() {
    const card = elHcBody.querySelector('.hc-celebrate');
    if (!card) { hcState.celebrated = null; return; }
    const key = card.dataset.celebrateKey;
    if (hcState.celebrated === key) { card.classList.add('no-anim'); return; }
    hcState.celebrated = key;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#16a34a', '#22c55e', '#facc15', '#38bdf8', '#f472b6', '#fb923c'];
    for (let i = 0; i < 48; i++) {
        const c = document.createElement('span');
        c.className = 'hc-confetti';
        c.style.left = `${Math.random() * 100}%`;
        c.style.background = colors[i % colors.length];
        c.style.animationDelay = `${Math.random() * 0.6}s`;
        c.style.animationDuration = `${1.6 + Math.random() * 1.2}s`;
        c.style.setProperty('--drift', `${(Math.random() - 0.5) * 120}px`);
        c.style.setProperty('--spin', `${(Math.random() - 0.5) * 1440}deg`);
        card.appendChild(c);
    }
    setTimeout(() => card.querySelectorAll('.hc-confetti').forEach(c => c.remove()), 3200);
}

// เปิดสินค้าในหน้า Document (การ์ดสินค้า ค้นหาด้วยชื่อสินค้า + BU)
function openProductInDocument(pkey) {
    const p = groupDocsByProduct(docState.docs).find(x => x.pkey === pkey);
    if (!p) return;
    docState.focus = null;
    docState.view = 'cards';
    elDocSearch.value = p.group;
    elDocFilterType.value = '';
    elDocFilterBu.value = [...elDocFilterBu.options].some(o => o.value === p.bu) ? p.bu : '';
    showPage('document');
}

// เปิดเอกสารของปัญหานั้นในหน้า Document (มุมมองรายการ กรองเฉพาะสินค้า × ประเภทเอกสาร)
function openIssueInDocument(issue) {
    if (issue.scope === 'product') { openProductInDocument(issue.pkey); return; }
    const d = issue.doc;
    if (!d) return;
    docState.focus = { pkey: d.pkey, type: d.typeCode, label: d.group };
    docState.view = 'list';
    elDocSearch.value = '';
    elDocFilterBu.value = '';
    elDocFilterType.value = '';
    showPage('document');
}

function exportHealthIssues() {
    if (!hcState.computed) return;
    const list = hcSortIssues(hcFilteredIssues(false));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(list.map(i => ({
        'ความรุนแรง': HC_SEVERITY_LABEL[i.sev], 'หมวด': hcCatLabel(i.cat), 'ปัญหา': i.label,
        'BU': i.bu, 'สินค้า (Group Name)': i.product, 'ประเภทเอกสาร': i.typeCode, 'เอกสาร': i.docName,
        'รายละเอียด': i.detail, 'วิธีแก้': i.fix, 'แถวใน Link Master': i.row || '', 'URL': (i.doc && i.doc.url) || ''
    }))), 'รายการปัญหา');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hcState.buRows.map(r => ({
        'BU': r.bu, 'เอกสาร': r.docs, 'คะแนนรวม': r.score,
        ...Object.fromEntries(HC_CATEGORIES.filter(c => !c.pending && c.id !== 'freshness').map(c => [c.label, r.scores[c.id]])),
        'สูง': r.high, 'กลาง': r.medium, 'ต่ำ': r.low
    }))), 'สรุปตาม BU');
    const buF = elHcBu.value;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hcState.completeness
        .filter(pc => !buF || pc.p.bu === buF)
        .slice().sort((a, b) => b.missing.length - a.missing.length || a.p.bu.localeCompare(b.p.bu))
        .map(pc => ({
            'BU': pc.p.bu, 'สินค้า (Group Name)': pc.p.group, 'สถานะ': pc.missing.length ? 'ยังไม่ครบ' : 'ครบ',
            'เอกสารบังคับ': pc.required.join(', '), 'มีแล้ว': pc.have.join(', '),
            'ขาด': pc.missing.filter(t => !pc.expired.includes(t)).join(', '), 'หมดอายุ (นับเป็นขาด)': pc.expired.join(', '),
            'มี/ต้องมี': `${pc.required.length - pc.missing.length}/${pc.required.length}`
        }))), 'ความครบรายสินค้า');
    const byRule = {};
    list.forEach(i => { byRule[i.rule] = (byRule[i.rule] || 0) + 1; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Object.keys(byRule).map(r => ({
        'หมวด': hcCatLabel(HC_RULES[r].cat), 'ปัญหา': HC_RULES[r].label, 'ความรุนแรง': HC_SEVERITY_LABEL[appSettings.rules[r].sev],
        'จำนวน': byRule[r], 'วิธีแก้': HC_RULES[r].fix
    }))), 'สรุปตามกฎ');
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `Health_Check_${stamp}.xlsx`);
}

// ปุ่มคัดลอกข้อความ (ใช้ในตารางหน้า Health Check — แถวคลิกได้ จึงลากเลือกข้อความเพื่อ Copy ไม่สะดวก)
const COPY_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const COPIED_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
function copyBtn(text, what) {
    return `<button type="button" class="copy-btn" data-copy="${escAttr(text)}" title="คัดลอก${escAttr(what)}" aria-label="คัดลอก${escAttr(what)}">${COPY_ICON}</button>`;
}
async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (e) {
        // สำรองสำหรับเบราว์เซอร์/หน้าที่ไม่อนุญาต Clipboard API
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        ta.remove();
        return ok;
    }
}

// กดปุ่มคัดลอก (copyBtn) → คัดลอก + เปลี่ยนไอคอนเป็น ✓ ชั่วครู่ (ใช้ทั้ง Health Check และหน้า Setting)
function handleCopyClick(cp) {
    const title = cp.title;
    copyText(cp.dataset.copy).then(ok => {
        cp.innerHTML = ok ? COPIED_ICON : COPY_ICON;
        cp.classList.toggle('copied', ok);
        cp.title = ok ? 'คัดลอกแล้ว' : 'คัดลอกไม่สำเร็จ';
        setTimeout(() => { cp.innerHTML = COPY_ICON; cp.classList.remove('copied'); cp.title = title; }, 1500);
    });
}
elHcBody.addEventListener('click', (e) => {
    const cp = e.target.closest('[data-copy]');
    if (cp) {
        e.stopPropagation();
        handleCopyClick(cp);
        return;
    }
    // กำลังลากเลือกข้อความในแถว → ไม่พาไปหน้า Document (ให้ Ctrl+C ได้ตามปกติ)
    if (window.getSelection && String(window.getSelection()).trim()) return;
    const catBtn = e.target.closest('[data-hc-cat]');
    if (catBtn) { elHcCat.value = elHcCat.value === catBtn.dataset.hcCat ? '' : catBtn.dataset.hcCat; hcState.rule = ''; hcState.showAll = false; renderHealthPage(); return; }
    const ruleBtn = e.target.closest('[data-hc-rule]');
    if (ruleBtn) { hcState.rule = hcState.rule === ruleBtn.dataset.hcRule ? '' : ruleBtn.dataset.hcRule; hcState.showAll = false; renderHealthPage(); return; }
    if (e.target.closest('[data-hc-show-all]')) { hcState.showAll = true; renderHealthPage(); return; }
    if (e.target.closest('[data-hc-show-all-products]')) { hcState.showAllProducts = true; renderHealthPage(); return; }
    const missBtn = e.target.closest('[data-hc-miss-type]');
    if (missBtn) { hcState.missType = hcState.missType === missBtn.dataset.hcMissType ? '' : missBtn.dataset.hcMissType; hcState.showAllProducts = false; renderHealthPage(); return; }
    const prodRow = e.target.closest('[data-hc-product]');
    if (prodRow) { if (!e.target.closest('a')) openProductInDocument(prodRow.dataset.hcProduct); return; }
    const buRow = e.target.closest('[data-hc-bu]');
    if (buRow) { elHcBu.value = buRow.dataset.hcBu; hcState.showAll = false; renderHealthPage(); elHcBody.scrollTop = 0; return; }
    const row = e.target.closest('[data-hc-issue]');
    if (row && !e.target.closest('a')) openIssueInDocument(hcState.shownIssues[+row.dataset.hcIssue]);
});
[elHcSev, elHcCat, elHcBu].forEach(el => el.addEventListener('change', () => { hcState.showAll = false; if (el === elHcCat) hcState.rule = ''; renderHealthPage(); }));
elHcSearch.addEventListener('input', debounce(() => { hcState.showAll = false; renderHealthPage(); }, 150));
document.getElementById('hc-refresh').addEventListener('click', () => ensureHealthData(true));
document.getElementById('hc-export').addEventListener('click', exportHealthIssues);

// ข้อมูลเอกสารเปลี่ยน (โหลดใหม่ / เปิดไฟล์จากเครื่อง) → ตรวจใหม่ + วาดหน้าที่เปิดอยู่ใหม่
function onDocsChanged() {
    if (hcState.computed) {
        computeHealth();
        if (!elHealthPage.classList.contains('page-hidden')) renderHealthPage();
    }
    if (!elSettingPage.classList.contains('page-hidden')) renderSettingPage();
}
