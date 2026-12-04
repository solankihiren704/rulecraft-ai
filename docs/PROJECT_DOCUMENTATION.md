# LJ Result Engine: Complete Project Documentation

**Institution:** Lok Jagruti Kendra University (LJ University), Ahmedabad  
**Institute / Department:** L J Institute of Computer Applications (LJICA)  
**Degree & Semester:** M.Sc. IT — Semester III (2025 – 2027)  
**Submitted By:** Solanki Hiren (`25004406110055`) & Mit Chaudhari (`25004406110042`)  
**Project Guide:** ______________________  |  **HOD:** ______________________  |  **Date:** ______________  
**System:** AI-Powered Academic Regulation Builder, Deterministic Rule Engine, Faculty Gradebook & Student Eligibility Management System  

> Word (`.docx`), PDF, and PowerPoint (`.pptx`) deliverables in this folder:
> - [LJ_Result_Engine_Project_Documentation.docx](./LJ_Result_Engine_Project_Documentation.docx) — Full university-ready academic project report (Cover, Certificate, Abstract, TOC, 10 Chapters)
> - [LJ_Result_Engine_Presentation.pptx](./LJ_Result_Engine_Presentation.pptx) — 14-slide executive & technical presentation deck
> - [System Architecture & Diagrams](./diagrams/README.md) — Mermaid system architecture, ER model, regulation lifecycle, and end-to-end gradebook sync flows

---

## 1. Executive Overview

**LJ Result Engine** replaces rigid, hardcoded examination scripts and fragmented spreadsheets with a **declarative, versioned academic regulation platform**. University administrators and Heads of Department model ordinances (attendance, passing, 30/20/50 internal-external splits, grace marks, ATKT backlog progression, and grading) as database-stored recursive `AND`/`OR` condition trees, while a deterministic backend engine evaluates all students with fixed-precision arithmetic.

### Verified Institutional Scale
- **11 LJ University Schools / Departments** (`LJICA`, `LJIET`, `LJIMS`, `LJSAS`, `LJIP`, `LJLAW`, `LJIMC`, etc.)
- **50 Academic Programs** (`MCA`, `BCA`, `B.Tech CE/AI-ML/IT`, `MBA`, `B.Pharm`, `BBA LL.B`, etc.)
- **200 Subject-Division Cohorts** (`Div A` auto-seeded, with multi-division `Div A / Div B / Div C` support)
- **750+ Student Profiles** with division tracking, real-time GPA synchronization, and cryptographic verification

---

## 2. Architecture & Technology Stack

| Layer | Technologies Used |
|---|---|
| **Frontend SPA** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, React Hook Form + Zod, Recharts, Lucide Icons |
| **Backend REST API** | Node.js 24, Express 4.22, TypeScript 5.9, Zod 4.4, Helmet, CORS, Rate Limiting, Compression |
| **Database & ORM** | PostgreSQL 18 (`embedded-postgres` on port `55432`), Prisma ORM 7.9 (`@prisma/adapter-pg`) |
| **Authentication & RBAC** | JWT access tokens + `httpOnly` `rulecraft_refresh_token` rotation (`tokenVersion`), `bcryptjs`, 5-role RBAC |
| **Rule Engine & Math** | Recursive AST condition evaluator (`evaluate.ts`), DNF conflict analyzer (`conflicts.ts`), fixed-precision UGC math (`math.ts`) |
| **AI & Documents** | Google Gemini (`@google/generative-ai`) + deterministic NLP fallback + DB tool calling (`ai.tools.ts`), PDFKit, ExcelJS, QRCode |
| **Verification** | Vitest + Supertest (`70` backend + `2` frontend unit/integration tests), ESLint, `oxlint`, Playwright E2E |

---

## 3. Core Capabilities

1. **Academic Structure & Faculty Division Allocation (`/academic-structure`)**
   - Full CRUD & hierarchy browser (`Department -> Program -> Semester -> Subject`) plus Excel bulk ingestion.
   - `(Subject + Division)` faculty mapping (`FacultyAllocation`) tracking assigned instructor, marks entered, and submission status (`Pending` / `Draft` / `Submitted to HOD`).
2. **Regulation Studio, DNF Conflict Detection & Simulator (`/regulations`)**
   - Formal governance lifecycle (`draft -> review -> published -> archived`) with immutable published snapshots and version diff comparison.
   - Bounded DNF conflict detector (`MAX_CLAUSES = 64`, 512-entry LRU cache) flagging contradictory rules on the same field.
   - Interactive single-student simulator and asynchronous chunked batch queue (`simulator.queue.ts`).
3. **Students Directory & 4-Sheet Excel Ingestion (`/students`)**
   - Instant deferred filtering across 750+ students by Department, Program, Year, Division, and Status.
   - Structured 4-sheet `.xlsx` template download (`buildGradebookExcelTemplate` / `students.import.ts`) with real department/program subject columns.
4. **Faculty Gradebook Matrix (`/gradebook`)**
   - Filter by Department, Program, Semester, Subject, and Division; displays assigned Faculty Name, Division badge, and submission status.
   - Evaluates Internal (`/30`), Mid-Sem (`/20`), and End-Sem (`/50`) marks, applies statutory grace marks (`35-39 -> 40`), enforces pre-submission completeness guardrails before **Submit to HOD**, and renders an inline 6-card subject summary bar.
5. **Final Results, Cryptographic QR Marksheets & Cached Rank List (`/results`, `/ranks`, `/verify/:token`)**
   - Real-time propagation from Gradebook saves to Student GPA, official PDFKit marksheets (single & batch PDF export), and HMAC-SHA256 QR verification.
   - Snapshot-cached University Rank List & Dean's Honor Roll with automatic invalidation on grade updates and manual recalculation trigger.
6. **Subject-Wise & Faculty Performance Analytics (`/reports`)**
   - **Subject-Wise Marks Analytics:** Appeared count, Internal/Mid-Sem/End-Sem averages, component comparison bars, highest/lowest totals, pass %, and bottleneck subject detection.
   - **Faculty Performance Scorecard:** Per-faculty class average score, average SGPA, pass rate, `O / A+ / A` vs. `F` grade distribution, submission status, and CSV export (`Export Report`).
7. **Dual-Mode AI Assistant (`AiAssistantBubble` & `/api/ai`)**
   - Natural-language rule drafting (Gemini with deterministic NLP fallback) and live database queries (`getDepartmentToppers`, `getBatchStatistics`, `getStudentResultSummary`).

---

## 4. Quick Start & Demo Credentials

```bash
npm install
node scripts/local-db.mjs start       # Starts embedded PostgreSQL on port 55432
npm run db:deploy --workspace=backend # Apply Prisma migrations
npm run dev:backend                   # Backend API on http://localhost:4000
npm run dev:frontend                  # Frontend SPA on http://localhost:5173
```

Universal demo password: `Demo@1234` (see [ROLES_AND_CREDENTIALS.txt](../ROLES_AND_CREDENTIALS.txt)):
- **Super Admin:** `aarav.kulkarni@rulecraft.edu`
- **HOD (LJIET):** `hod.ljiet@ljku.edu.in`
- **Faculty (LJIET):** `faculty.ljiet@ljku.edu.in`
