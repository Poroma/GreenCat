# Flow การทำงานของเว็บ GreenCat (ข้อมูล ณ 14 ธ.ค. 2026)

เว็บ: https://poroma.github.io/GreenCat/ · หน้า Convert: https://poroma.github.io/GreenCat/Convert/

---

## 1. ภาพรวม

เว็บอ่านข้อมูลจากไฟล์ 2 ไฟล์บน Google Drive แล้วรวมกันในเบราว์เซอร์ทุกครั้งที่เปิด จึงไม่ต้องสร้างไฟล์รวมเอง

| ไฟล์บน Drive | เก็บอะไร | ใครแก้ | แก้ผ่าน |
|---|---|---|---|
| **Master.xlsx** | สินค้า × Green Attributes × ใบรับรอง และการติ๊กว่าสินค้าต้องใช้เอกสารอะไร (คอลัมน์ Document + Mapped) | ทีมข้อมูลสินค้า | หน้า Convert โหมด **Master** |
| **Link Master.xlsx** | ลิงก์ไฟล์เอกสาร (ชื่อไฟล์, URL) และสถานะ Active / Inactive ของแต่ละสินค้า × ประเภทเอกสาร | ทีมเอกสาร / แต่ละ BU | หน้า Convert โหมด **Link Master** |

```mermaid
flowchart LR
    PD["Product Data<br/>(Excel ต้นทาง)"] -->|Convert โหมด Master| M[("Master.xlsx<br/>Google Drive")]
    EX["ไฟล์ Export Link Master<br/>(แก้ Link / สถานะแล้ว)"] -->|Convert โหมด Link Master<br/>ตรวจก่อนบันทึก| L[("Link Master.xlsx<br/>Google Drive")]
    M --> MAIN["หน้า Main<br/>ตารางสินค้า"]
    M --> MERGE{{"รวม Master × Link Master<br/>(ทุกครั้งที่โหลด / รีเฟรช)"}}
    L --> MERGE
    MERGE --> DOC["หน้า Document"]
    MERGE --> HC["หน้า Health Check"]
    MERGE --> POP["Pop-up เอกสารของสินค้า"]
    DOC -->|Export| EX
```

---

## 2. การเข้าใช้งาน (Login)

| ประเภท | เข้าอย่างไร | เห็นอะไร |
|---|---|---|
| **External** | แท็บ External ไม่ต้องมีบัญชี | หน้า Main อย่างเดียว · ติ๊กสินค้าแล้วกด "ขอข้อมูลสินค้านี้" เพื่อส่งฟอร์ม |
| **Internal (admin)** | แท็บ Internal ด้วยบัญชีใน `users.js` | ทุกหน้า: Main, Document, Health Check, Setting · มีปุ่ม **Export Admin** |
| **Internal (จำกัด BU)** เช่น `scg` | แท็บ Internal | Main / Document / Health Check เฉพาะ BU ของตัวเอง · ไม่เห็นหน้า Setting และ Export Admin |

---

## 3. สิ่งที่ระบบทำอัตโนมัติทุกครั้งที่โหลด

```mermaid
flowchart TD
    A["อ่าน Master.xlsx"] --> B["หาคู่ สินค้า × ประเภทเอกสาร<br/>ที่ Mapped = Yes = ต้องมี"]
    C["อ่าน Link Master.xlsx"] --> D{"เทียบทีละแถว<br/>Key = ชื่อสินค้า + ประเภทเอกสาร"}
    B --> D
    D -->|Master ติ๊กอยู่| E["Active<br/>(ยกเว้นคนตั้ง Inactive เอง)"]
    D -->|Master ไม่ได้ติ๊กแล้ว /<br/>ไม่มีสินค้าใน Master| F["Inactive อัตโนมัติ<br/>เก็บ Link ไว้"]
    D -->|ต้องมี แต่ยังไม่มีแถว| G["เพิ่มแถว Active ว่าง<br/>= ยังไม่มีเอกสาร"]
    E --> H["แสดงผล"]
    F --> H
    G --> H
```

กติกา:

1. **ต้องมีเอกสารอะไร** มาจากคอลัมน์ Document ใน Master ที่ Mapped = Yes โดยแปลงข้อความเป็นประเภทเอกสาร

   | ข้อความใน Master | ประเภทเอกสาร |
   |---|---|
   | EPD / CFP / CFR | EPD / CFP / CFR |
   | GreenChoice | GrCh |
   | VOC | VOC |
   | Lead (material for water) | PbW |
   | Lead (paint) | PbP |
   | Asbestos | Asb |
   | Flow rate | Flow |
   | Thermal (k, R-value) | Ther |
   | SRI, SR | SRI |
   | STC | Acous |

2. **ข้อความที่ยังไม่ผูกประเภทเอกสาร จะข้ามไว้ก่อน** (ตอนนี้: Recycled Content, Regional Material (<160 / <500 km), Take Back Program, Green Label, Lead (ไม่ระบุ water / paint) และ Formaldehyde) · Pop-up แสดงเป็นบรรทัดสีเทา

   **ผูกข้อความกับประเภทเอกสารเพิ่มเอง (เช่น Regional Material → Reg):** การผูกเก็บอยู่ในไฟล์ Link Master.xlsx (Sheet "Doc Type Mapping") ทุกคนจึงใช้ชุดเดียวกัน แก้ได้ 2 ทาง
   - **หน้า Setting** → การ์ด "ข้อความ Document ใน Master → ประเภทเอกสาร" → เลือกประเภท หรือ "+ เพิ่มประเภทใหม่…" → บันทึก (เห็นผลในเบราว์เซอร์นี้ทันที ป้าย "ยังไม่อัปโหลด") → หน้า Document กด Export → อัปโหลดที่หน้า Convert → ทุกคนใช้ตาม
   - **แก้ใน Excel:** ไฟล์ที่ Export มี Sheet "Doc Type Mapping" → แก้คอลัมน์ ประเภทเอกสาร / ประเภทเอกสาร (เต็ม) (ใส่ "-" = ข้ามไว้ก่อน) → อัปโหลดที่หน้า Convert
   - **ชื่อเต็ม และสี Tag** ของแต่ละประเภท: หน้า Setting → การ์ด "ประเภทเอกสาร — ชื่อเต็ม และสี Tag" (หรือ Sheet "Doc Types" ใน Excel) → Export → Convert แบบเดียวกัน
   - หน้า Convert แสดงการผูกที่เปลี่ยน และจำนวนเอกสาร "ยังไม่มี" ก่อน → หลัง ก่อนกดบันทึก · ผูกใหม่แล้วระบบเพิ่มแถว Active ว่างให้ทุกสินค้าที่ Master ติ๊ก · เปลี่ยน/ยกเลิกการผูกทีหลัง แถวเดิมเป็น Inactive อัตโนมัติ (Link ไม่หาย)
3. **BU, Product Group, Category และชื่อสินค้า ยึดตาม Master เสมอ**
4. **Inactive อัตโนมัติ** (เหตุผลขึ้นต้นด้วย "อัตโนมัติ:") จะกลับเป็น Active เองเมื่อ Master กลับมาติ๊ก
5. **Inactive ที่คนตั้งเอง** (ใส่เหตุผลอื่น) ระบบไม่เปลี่ยนให้ ใช้กรณี Master ติ๊กผิด หรือสินค้านี้ไม่ต้องใช้เอกสารนี้
6. **ที่แสดงเป็นเอกสาร** = แถว Active ที่มีชื่อไฟล์หรือ URL · Active ที่ยังไม่มีไฟล์ = **ขาด** · Inactive ไม่นับ

---

## 4. Flow งานประจำ

### 4.1 อัปเดตข้อมูลสินค้า (Master)

1. แก้ Product Data ใน Excel ต้นทาง เช่น เพิ่มสินค้า หรือติ๊ก / เอาติ๊กเอกสารออก
2. หน้า Convert → โหมด **Master** → เลือกไฟล์ → Convert → **Save ลง Google Drive** (Login Google บัญชีที่มีสิทธิ์แก้ไฟล์)
3. เปิดเว็บ → หน้า Main ขึ้นปุ่ม **"มีข้อมูลใหม่ คลิกเพื่ออัปเดต"** → คลิก
4. Document / Health Check / Pop-up รวมข้อมูลใหม่ให้อัตโนมัติ:
   - สินค้าใหม่ที่ติ๊กเอกสารไว้จะขึ้นเป็น "ขาด" ทันที
   - เอกสารที่เอาติ๊กออกจะหายจากหน้า Document (เป็น Inactive อัตโนมัติ แต่ Link ยังเก็บไว้)

### 4.2 เพิ่ม / แก้ลิงก์เอกสาร (Link Master)

```mermaid
sequenceDiagram
    actor U as ผู้ใช้
    participant D as หน้า Document
    participant C as หน้า Convert (Link Master)
    participant G as Google Drive
    U->>D: กด Export
    D-->>U: Link Master.xlsx (ล่าสุด รวมกับ Master แล้ว)
    U->>U: แก้ชื่อไฟล์ / URL / สถานะ / เหตุผล
    U->>C: อัปโหลดไฟล์ → Convert
    C->>G: อ่าน Master + Link Master ปัจจุบัน
    C-->>U: ผลตรวจ: Error / Warning / ลิงก์เพิ่ม-ลบ
    U->>C: Save ลง Google Drive (ยืนยัน)
    C->>G: บันทึก Link Master ใหม่
    U->>D: กดรีเฟรช → เห็นเอกสารใหม่
```

1. หน้า Document → **Export** → ได้ไฟล์ Link Master ล่าสุด (ผู้ใช้ที่จำกัด BU ได้เฉพาะ BU ตัวเอง)
2. แก้ใน Sheet "Link Master" ตามตาราง

   | ต้องการ | แก้คอลัมน์ |
   |---|---|
   | ใส่เอกสาร | **ชื่อไฟล์** + **URL** (ขึ้นต้นด้วย http/https) |
   | สินค้านี้มีหลายไฟล์ประเภทเดียวกัน | เพิ่มแถว: สินค้า + ประเภทเดิม คนละไฟล์ |
   | ไม่ต้องใช้เอกสารนี้ | **สถานะ** = Inactive + ใส่ **เหตุผลที่ Inactive** |
   | ใช้เอกสารนี้อีกครั้ง | **สถานะ** = Active |

   ไม่ต้องแก้ทั้งไฟล์ ลบแถวที่ไม่ได้แก้ออกได้ ระบบแทนที่เฉพาะคู่ สินค้า × ประเภท ที่อยู่ในไฟล์ คู่อื่นบน Drive คงเดิม
3. หน้า Convert → โหมด **Link Master** → เลือกไฟล์ → **Convert** → ระบบตรวจ (ดูข้อ 5)
4. ไม่มี Error แล้ว → **Save ลง Google Drive** → ยืนยัน
5. กลับหน้า Document → **กดรีเฟรช** → เห็นเอกสารใหม่ · Health Check และ Pop-up อัปเดตตาม · Export ครั้งถัดไปได้ไฟล์ล่าสุด

---

## 5. การตรวจตอนอัปโหลด Link Master (หน้า Convert)

| ระดับ | กรณี | ผล |
|---|---|---|
| ❌ Error | สถานะไม่ใช่ Active / Inactive | **บันทึกไม่ได้** ต้องแก้ไฟล์แล้ว Convert ใหม่ |
| ❌ Error | URL ไม่ขึ้นต้นด้วย http:// หรือ https:// | บันทึกไม่ได้ |
| ❌ Error | ช่องประเภทเอกสารว่าง | บันทึกไม่ได้ |
| ❌ Error | แถวซ้ำ (สินค้า + ประเภท + ลิงก์เดียวกัน) | บันทึกไม่ได้ |
| ❌ Error | หัวคอลัมน์ไม่ครบ (อ่านได้ทั้งไฟล์ Export และฟอร์ม SCG Green Products Directory Sheet "Link เอกสาร") | บันทึกไม่ได้ |
| ⚠️ Warning | ลิงก์ที่มีบน Drive จะถูกลบ | บันทึกได้ **ต้องกดยืนยัน** |
| ⚠️ Warning | ตั้ง Inactive แต่ไม่ใส่เหตุผล | ต้องกดยืนยัน |
| ⚠️ Warning | ชื่อสินค้าไม่อยู่ใน Master / Master ไม่ได้ติ๊กประเภทนี้ | ต้องกดยืนยัน · แถวนั้นจะเป็น Inactive อัตโนมัติ |
| ⚠️ Warning | BU ไม่ตรงกับ Master | ต้องกดยืนยัน · ใช้ BU ตาม Master |
| ⚠️ Warning | มีชื่อไฟล์แต่ไม่มี URL | ต้องกดยืนยัน |
| ⚠️ Warning | ช่อง Products ว่าง | ต้องกดยืนยัน · **ข้ามแถวนั้น ไม่บันทึก** |
| 🔒 กันเขียนทับ | มีคนบันทึก Link Master ระหว่างที่ตรวจอยู่ | ไม่บันทึก · ให้กด Convert ใหม่ |

---

## 6. แต่ละหน้าใช้ข้อมูลอะไร

| หน้า | ข้อมูล | ทำอะไรได้ |
|---|---|---|
| **Main** | Master.xlsx | ค้นหา กรอง Highlight Export ตาราง · ติ๊กสินค้า → "ดูเอกสาร" (Internal) / "ขอข้อมูลสินค้านี้" (External) |
| **Pop-up เอกสาร** | ผลรวม Master × Link Master | ลิงก์เปิดไฟล์ วันหมดอายุ และเอกสารที่ Master ติ๊กไว้: ✓ มี / ขาด / หมดอายุ · บรรทัดสีเทา = ข้อความที่ Master ติ๊กแต่ยังไม่มีประเภทเอกสาร (ยังไม่นับ) |
| **Document** | ผลรวม (แถว Active ที่มีไฟล์) | การ์ดสินค้า · Matrix · รายการ + วันหมดอายุ · **Export** (Link Master) · **Export Admin** (admin) |
| **Health Check** | ผลรวม | คะแนนคุณภาพข้อมูล · ปัญหาชื่อไฟล์ / วันหมดอายุ / ลิงก์ · สินค้าที่เอกสารยังไม่ครบตามที่ Master ติ๊ก (รวมสินค้าที่ยังไม่มีเอกสารเลย) |
| **Setting** | ค่าในเบราว์เซอร์ + Sheet "Doc Type Mapping" | กติกา Health Check: รูปแบบชื่อไฟล์, วันใกล้หมดอายุ, ลิงก์ ฯลฯ · ผูกข้อความ Document ใน Master → ประเภทเอกสาร (ไปกับไฟล์ Link Master หลัง Export → Convert) |

### ไฟล์ Export

| ปุ่ม | ใครเห็น | Sheet |
|---|---|---|
| **Export** | Internal ทุกคน | Link Master (เฉพาะ BU ของผู้ใช้ถ้าจำกัด BU) |
| **Export Admin** | role `admin` | อ่านก่อน · Link Master · สรุปตาม BU · Doc Type Mapping · ต้องตรวจสอบ (แถวที่มี Link แต่เป็น Inactive อัตโนมัติ) |

กด Export / Export Admin แล้ว ระบบ**เช็คกับ Google Drive ก่อนทุกครั้ง** (ถามแค่เวลาแก้ไขล่าสุด ไม่ต้องดาวน์โหลดถ้าไม่เปลี่ยน):

- Link Master บน Drive ใหม่กว่า → โหลดใหม่ หน้า Document / Health Check อัปเดตตาม แล้วค่อยสร้างไฟล์
- Master บน Drive ใหม่กว่า → ไฟล์ Export รวมกับ Master ใหม่ · หน้า Main ขึ้นปุ่ม "มีข้อมูลใหม่" ให้กดอัปเดตตาราง
- เช็คกับ Drive ไม่ได้ (เน็ตหลุด) → ถามก่อนว่าจะ Export ข้อมูลที่โหลดไว้ในหน้านี้แทนไหม
- ตัวกรองบนหน้า Document ไม่มีผล ได้ทั้งชุดเสมอ (ผู้ใช้ที่จำกัด BU ได้เฉพาะ BU ตัวเอง)

---

## 7. ความสดของข้อมูล (Cache)

- เว็บจำไฟล์ล่าสุดไว้ในเบราว์เซอร์ เปิดครั้งถัดไปจึงเร็ว แล้วเช็คกับ Drive เบื้องหลังว่ามีไฟล์ใหม่ไหม
- **Master เปลี่ยน:** หน้า Main ขึ้นปุ่ม "มีข้อมูลใหม่ คลิกเพื่ออัปเดต"
- **Link Master:** โหลดครั้งแรกตอนเข้าหน้า Document / Health Check / Setting หรือเปิด Pop-up "ดูเอกสาร" · ถ้ามีไฟล์ที่จำไว้จะแสดงก่อน แล้วเช็ค Drive เบื้องหลัง ถ้ามีไฟล์ใหม่จะอัปเดตเอง
- **สลับกลับมาที่แท็บเว็บ** (เช่นไป Save ที่หน้า Convert แล้วกลับมา): ระบบเช็ค Link Master บน Drive ให้เอง (ไม่เกิน 1 ครั้งต่อ 30 วินาที) ถ้ามีไฟล์ใหม่ หน้า Document / Health Check อัปเดตเอง และขึ้นข้อความแจ้งมุมล่างขวา
- ถ้าเปิดค้างไว้ที่แท็บเดิมโดยไม่ได้สลับไปไหน ให้กด **รีเฟรช** ในหน้า Document / Health Check หรือกด F5
- การรวม Master × Link Master คำนวณใหม่ทุกครั้งที่มีข้อมูลเข้ามา ผลจึงตรงกับ Master ที่โหลดอยู่เสมอ
- ออกจากระบบ (Logout) = ล้างข้อมูลที่จำไว้ทั้งหมด

---

## 8. สิ่งที่ยังค้างอยู่

| เรื่อง | สถานะ |
|---|---|
| ข้อความ Document ที่ยังไม่มีประเภทเอกสาร (Recycled Content, Regional Material, Take Back Program, Green Label, Lead, Formaldehyde) | รอตัดสินใจประเภทเอกสาร → แก้ `LABEL_TO_TYPE` ใน `linkmaster.js` |
| Tiger Super Cement (3 ไฟล์) ไม่มีใน Master | เป็น Inactive อัตโนมัติ · เพิ่มสินค้าใน Master หรือปล่อยไว้ |
| BU ที่ยังไม่มีเอกสารเลย (COTTO, CPAC, NPI, SGI, Windsor) | Health Check ความครบ = 0 จนกว่าจะใส่ลิงก์ |
| การจำกัดสิทธิ์ | กรองในเบราว์เซอร์เท่านั้น ไม่ใช่การกันสิทธิ์จริง (ไฟล์บน Drive เปิดด้วยลิงก์ได้) |

---

## 9. โค้ดอยู่ที่ไหน (สำหรับคนแก้เว็บ)

```
GreenCat/
├── index.html            โครง HTML ของเว็บหลัก + รายการไฟล์ที่ต้องโหลด
├── css/site.css          หน้าตาทั้งหมด
├── js/
│   ├── core.js           File ID, API Key, อ่านไฟล์จาก Drive, Cache
│   ├── login.js          Login, สิทธิ์ BU, รวม Master × Link Master
│   ├── main-table.js     หน้า Main (ตาราง, ตัวกรอง) + เมนูสลับหน้า
│   ├── rules.js          กติกา Health Check (ค่าเริ่มต้น)
│   ├── documents.js      หน้า Document + Export / Export Admin
│   ├── health.js         หน้า Health Check
│   ├── setting-page.js   หน้า Setting
│   ├── lead-form.js      ฟอร์มขอข้อมูล (External)
│   ├── product-docs.js   Pop-up เอกสารของสินค้า
│   └── boot.js           เริ่มระบบ (ต้องโหลดเป็นไฟล์สุดท้าย)
├── linkmaster.js         กติการวม Master × Link Master / ตรวจไฟล์อัปโหลด / สร้างไฟล์ Export (ใช้ร่วมกับหน้า Convert)
├── users.js              รายชื่อผู้ใช้ Internal + สิทธิ์ BU
└── Convert/index.html    หน้า Convert (โหมด Master / Link Master)
```

| อยากแก้ | ไฟล์ |
|---|---|
| ข้อความ Document → ประเภทเอกสาร, กติกา Active/Inactive อัตโนมัติ, การตรวจตอนอัปโหลด | `linkmaster.js` |
| เพิ่มผู้ใช้ / จำกัด BU | `users.js` |
| File ID / API Key | `js/core.js` และ `Convert/index.html` |
| ปลายทางฟอร์มขอข้อมูล, ลิงก์ LINE | `js/lead-form.js` |
| หน้าตา (สี, ขนาด, โหมดจอโน้ตบุ๊ก) | `css/site.css` |

แก้ไฟล์ใน `css/` หรือ `js/` แล้วต้องเปลี่ยนเลข `?v=` ของไฟล์นั้นใน `index.html` ด้วย ไม่งั้นเบราว์เซอร์ผู้ใช้อาจใช้ไฟล์เก่า · ลำดับ `<script>` ใน `index.html` ห้ามสลับ
