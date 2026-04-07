# SOC 1 / SOC 2 and this application

This document explains how **SOC 1** and **SOC 2** relate to tkawa POS. It is **informational only** and is **not** a SOC report, auditor mapping, or attestation.

## Direct answer

**No codebase or product can be truthfully described as “SOC 1 compliant” or “SOC 2 compliant” by itself.** Compliance is demonstrated through:

- **SOC 1**: A **SOC 1 report** (Type I or II) issued by an independent auditor. It focuses on controls relevant to **user entities’ financial reporting** (for example payroll or general ledger systems). It is the wrong frame unless your customers’ auditors need assurance over **financial statement** controls.
- **SOC 2**: A **SOC 2 report** (Type I or II) against the **AICPA Trust Services Criteria** (Security is required; Availability, Confidentiality, Processing Integrity, and Privacy are optional categories). It describes **your** people, processes, and technology—including how you operate and host the software.

**This repository does not include a SOC report.** SOC compliance requires organizational scoping, control design, (for Type II) operating effectiveness testing, and a CPA-issued report.

## What this project supports (SOC 2–relevant themes)

These capabilities **support** a future SOC 2 program (especially **Security** and parts of **Confidentiality**) but **are not** sufficient for certification:

- **Security controls** (summarized in [README.md](../README.md)): JWT authentication, rate limiting, Helmet, CORS restrictions, tenant isolation, RBAC/permissions, parameterized SQL.
- **Audit trails**:
  - Super-admin SaaS actions: [server/middleware/auditLog.js](../server/middleware/auditLog.js) on `/api/saas/*`.
  - `super_admin_audit_logs` and related API routes in [server/index.js](../server/index.js) (for example `/api/saas/audit-logs`, `/api/audit-logs`).
- **Multi-tenant boundaries**: Tenant context and membership middleware (see README project structure).

## Typical gaps for a SOC 2–minded customer (not exhaustive)

Auditors and customers often expect evidence **beyond** what source code alone provides:

- **Formal policies**: access control, change management, incident response, vendor management, backup and disaster recovery, acceptable use, data retention.
- **Operational evidence**: production access reviews, change ticketing, monitoring and alerting runbooks, backup restore tests, vulnerability management cadence, penetration test summaries.
- **Hosting and data**: who operates production, data residency, encryption at rest and in transit in **your** deployment, key management, subprocessors.
- **Development lifecycle**: SDLC security (code review, dependency scanning, secrets in CI/CD)—see [.github/workflows/](../.github/workflows/) for automation that exists today; this is not a full SOC program.
- **Privacy (if claimed)**: DPIAs, subprocessors, DPA/SCCs, consent and retention—largely organizational and legal.

## If your goal is readiness for SOC 2

1. **Choose scope**: product, production environment, and in-scope people and systems.
2. **Pick report type**: Type I (point-in-time design) vs Type II (design plus **6–12 months** of operating effectiveness).
3. **Select criteria**: at minimum **Security**; add other Trust Services categories only if you can evidence them.
4. **Engage a CPA firm** experienced in SaaS SOC 2 to map controls to the Trust Services Criteria.

## Summary

| Question | Answer |
|----------|--------|
| Does this app “comply with SOC 1 and SOC 2”? | **Not in an attestation sense**—there is no SOC report in this project, and SOC is an **organizational** audit, not a code flag. |
| SOC 1 vs SOC 2 for a POS/SaaS product? | **SOC 2** is usually relevant for customer trust; **SOC 1** mainly when you affect customers’ **financial reporting** controls. |
| Does the codebase help SOC 2? | **Partially**—auth, rate limits, audit logging, and tenant isolation align with common **Security** themes but are **not** proof of SOC 2 compliance. |

For deployment-specific control checklists (for example Docker/PM2 vs managed cloud, or Security-only vs multiple Trust Services categories), work with your auditor and map evidence to your actual production environment.
