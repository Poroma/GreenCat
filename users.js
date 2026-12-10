// ============================================================================
// users.js — ไฟล์แยกสำหรับ Maintain รายชื่อ User / Password (Hash) / Role
// ============================================================================
// ไฟล์นี้ต้องวางอยู่ "โฟลเดอร์เดียวกัน" กับ LowCarb Catalog.html (หรือ index.html)
// เสมอ เพราะตัวหน้าเว็บหลักจะโหลดไฟล์นี้ผ่าน <script src="users.js"> ก่อนเริ่มทำงาน
//
// คำเตือนสำคัญ: นี่คือการกันหน้าเบื้องต้นฝั่ง Client เท่านั้น ไม่ใช่ระบบ Authentication จริง
// ไฟล์นี้เป็น JavaScript ธรรมดา ใครก็ตามที่เปิดลิงก์ไฟล์นี้ตรงๆ (เช่น yourdomain/users.js)
// หรือกด View Source จะเห็นรายชื่อ User และค่า Hash ได้ (รหัสผ่านจริงไม่อยู่ในไฟล์นี้แล้ว) ห้ามใช้เก็บ
// ข้อมูลที่ต้องการความปลอดภัยจริงจังเด็ดขาด ถ้าต้องการ Authentication จริง
// ควรใช้ระบบที่มี Server-side เช่น Azure Static Web Apps + Entra ID (Azure AD) ของ SCG แทน
//
// วิธีแก้ไข: เพิ่ม/ลบ/แก้ไข object แต่ละอันในอาเรย์ GATE_USERS ด้านล่างได้เลย
//   - username : ชื่อผู้ใช้ (พิมพ์เล็ก-ใหญ่ไม่มีผลตอนล็อกอิน)
//   - passwordHash : ค่า Hash ของรหัสผ่าน (PBKDF2-SHA256) ห้ามใส่รหัสผ่านจริง
//                    สร้างได้ที่หน้า Setting → "ผู้ใช้งานและสิทธิ์" → สร้าง Hash แล้วคัดลอกมาวาง
//                    (ช่อง password แบบข้อความรุ่นเก่า ระบบไม่รับแล้ว)
//   - role     : สิทธิ์การใช้งาน เช่น 'admin' หรือ 'viewer' (ใส่ชื่ออะไรก็ได้ตามต้องการ
//                ปัจจุบันตัว Dashboard ยังไม่ได้บังคับสิทธิ์ตาม Role แต่เก็บไว้ใช้ต่อยอดได้)
//   - name     : ชื่อเต็ม/ชื่อที่จะแสดงในหน้า Dashboard (ใส่หรือไม่ใส่ก็ได้)
//   - bu       : (ไม่บังคับ) จำกัดให้เห็นเฉพาะ BU ที่ระบุ เช่น bu: ['SCG'] หรือ ['SCG', 'Tiger']
//                ใช้ค่าตามคอลัมน์ BU ของตาราง Main (SCG, Tiger, SCG CW, SCG Roof, SCG DECAAR, CPAC, NPI ...) · ไม่ใส่ = เห็นทุก BU
//                ผู้ใช้ที่มี bu เห็นเฉพาะสินค้า BU นั้นในตาราง Main + เฉพาะเอกสารของสินค้าเหล่านั้น
//                (Document, Health Check, Pop-up, Export) และไม่เห็นหน้า Setting
//                (กรองในเบราว์เซอร์เท่านั้น ไฟล์บน Drive ยังเปิดได้ด้วยลิงก์ — ไม่ใช่การป้องกันจริง)
// ============================================================================

const GATE_USERS = [
    { username: 'admin',   passwordHash: 'pbkdf2-sha256$600000$dp7atrb8bXaqLPfWt0ROtA==$vUPgnp/Vrfx5/EbVwrbCXLZDxGWKHoPqtV68Y3fyb0I=', role: 'admin',  name: 'Administrator' },
    { username: 'scg',     passwordHash: 'pbkdf2-sha256$600000$7EXSlXpClej2CVpXlMeTTw==$sITZkMJKdfCbIdxphwIQH+ZoGnZY/t1t3UdZPoGZwcI=', role: 'viewer', name: 'SCG', bu: ['SCG'] },
    // { username: 'somchai', passwordHash: 'pbkdf2-sha256$600000$…$…',   role: 'viewer', name: 'สมชาย ใจดี' },
    // { username: 'sirinya', passwordHash: 'pbkdf2-sha256$600000$…$…',   role: 'editor', name: 'สิรินยา รักษ์โลก' },
];