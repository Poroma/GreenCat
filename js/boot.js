// GreenCat — เริ่มระบบ — ต้องโหลดเป็นไฟล์สุดท้าย (ทุกฟังก์ชันในไฟล์อื่นพร้อมแล้ว)
// ไฟล์นี้เป็นส่วนหนึ่งของสคริปต์หน้า index.html (แยกออกมาเมื่อ 14 ธ.ค. 2026) — ทุกไฟล์ใน js/ ใช้ตัวแปร/ฟังก์ชันร่วมกัน
// ลำดับโหลดสำคัญ ดูรายการ <script src="js/..."> ท้าย index.html

// ถ้าเคย unlock ไว้แล้วในเซสชันนี้ (ยังไม่ปิดแท็บ) ให้ข้ามหน้า Login ไปเลย
(function initGate() {
    let alreadyUnlocked = false, savedUser = '', savedRole = '', savedMode = 'internal';
    try {
        alreadyUnlocked = sessionStorage.getItem(GATE_SESSION_KEY) === '1';
        savedUser = sessionStorage.getItem(GATE_SESSION_USER_KEY) || '';
        savedRole = sessionStorage.getItem(GATE_SESSION_ROLE_KEY) || '';
        savedMode = sessionStorage.getItem(GATE_SESSION_MODE_KEY) || 'internal';
    } catch (e) { /* ignore */ }
    if (alreadyUnlocked) {
        setDocScope(savedMode === 'internal' ? savedUser : '');
        unlockGate(savedUser, savedRole, savedMode);
    } else {
        document.getElementById('login-gate-guest').focus(); // แท็บ External เป็นค่าเริ่มต้น
    }
})();
