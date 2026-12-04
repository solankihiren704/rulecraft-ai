# System Architecture & Workflow Diagrams

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Frontend SPA (React 19 + Vite + Tailwind v4)"]
    UI["Pages: Command Center, Academic Structure, Regulation Studio,\nStudents, Gradebook, Final Results, Ranks, Reports, Users"]
    AIUI["AI Assistant Bubble & Public QR Verify (/verify/:token)"]
  end

  subgraph API["Backend REST API (Express + TypeScript + RBAC Middleware)"]
    Auth["Auth & JWT Refresh Rotation (/api/auth)"]
    Core["Academic Structure, Allocations & Students (/api/academic-structure, /allocations, /students)"]
    Engine["Deterministic Rule Engine & DNF Conflict Detector (/api/regulations, /rules, /simulator)"]
    Results["Gradebook, Rank Snapshot Cache & PDFKit Marksheets (/api/results)"]
    Analytics["Subject & Faculty Performance Analytics (/api/reports)"]
    AI["Gemini AI + Deterministic Tool Calling (/api/ai)"]
  end

  subgraph Data["Persistence Layer"]
    PG[("PostgreSQL 18 via Prisma 7\n(16 Models, 8 Enums)")]
    JSON[("Gradebook JSON Stores\n(gradebook_marks.json & gradebook_submissions.json)")]
    Files[("Generated PDF / Excel / CSV Files")]
  end

  UI --> Auth & Core & Engine & Results & Analytics
  AIUI --> AI & Results
  Auth & Core & Engine & Analytics --> PG
  Results --> PG & JSON & Files
  Analytics --> JSON
```

---

## 2. Database Entity-Relationship Overview

```mermaid
erDiagram
  Department ||--o{ Program : contains
  Department ||--o{ User : employs
  Program ||--o{ Semester : defines
  Program ||--o{ Student : enrolls
  Program ||--o{ Regulation : governs
  Semester ||--o{ Subject : offers
  Subject ||--o{ FacultyAllocation : assigned_by_division
  User ||--o{ FacultyAllocation : teaches
  User ||--o| Student : links_login
  Regulation ||--o{ Rule : owns
  Regulation ||--o{ RegulationVersion : tracks
  Regulation ||--o{ ApprovalStep : audited_by
  Regulation ||--o{ SimulationResult : evaluated_in
  Student ||--o{ SimulationResult : candidate
  SimulationResult ||--o{ SimulationBreakdownItem : details
```

---

## 3. Regulation Governance Lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft : Author / Duplicate Regulation
  draft --> draft : Edit Rules + Run DNF Conflict Check
  draft --> review : Submit for Review (HOD / Admin)
  review --> draft : Reject with Audit Note
  review --> published : Approve & Publish (Registrar / Admin)\nCreates Immutable Version Snapshot
  published --> draft : Duplicate to New Version (vNext)
  published --> archived : Supersede / Archive
```

---

## 4. End-to-End Gradebook to Marksheet & Rank Synchronization

```mermaid
sequenceDiagram
  actor Faculty
  participant GB as Gradebook Matrix (/gradebook)
  participant API as Backend API (gradebook.store.ts)
  participant DB as PostgreSQL (Student & Allocation)
  participant Cache as Rank Cache (results.ranks.cache.ts)
  participant Out as Final Results & University Ranks

  Faculty->>GB: Enter Internal(/30), Mid-Sem(/20), End-Sem(/50) per Division
  GB->>GB: Run Pre-Submission Validation & Rule Check Guardrail
  Faculty->>GB: Click Save / Submit to HOD
  GB->>API: POST /api/results/gradebook
  API->>API: Compute Total, Grade (O..F), Grace Condonation & SGPA
  API->>API: Record Division Status (draft / submitted)
  API->>DB: syncStudentGpasFromGradebook() -> Update Student.gpa
  API->>Cache: invalidateRankingsCache()
  API-->>GB: Return updated entries + Subject Summary Bar
  Out->>API: Load /results or /ranks -> Recomputes once, serves instant cache
```
