# Smart Field Attendance & Workforce Verification System
## Database Repository

### 1. Project Overview

This repository contains the PostgreSQL database for the **Smart Field Attendance & Workforce Verification System**, developed as part of a graduation project for the academic year 2026–2027.

The system is designed to support workforce attendance verification and operational management at remote drilling sites.

The database provides structured storage for users, drilling sites, workforce assignments, attendance records, security events, shift reports, and vehicle operations.

### 2. Database Technologies

- **DBMS:** PostgreSQL 19
- **Database Name:** `smart_field_attendance`
- **Database Administration Tool:** pgAdmin 4
- **Backup Format:** PostgreSQL Custom Archive
- **Schema Format:** SQL

### 3. Database Structure

The database consists of 14 relational tables organized around the system's main functional modules.

| Module | Tables |
|---|---|
| User & Site Management | `users`, `sites`, `site_assignments` |
| Workforce Verification | `face_embeddings`, `attendance_records` |
| Security & Monitoring | `audit_log`, `flagged_events` |
| Shift Reporting | `shift_reports`, `report_attachments` |
| Fleet Management | `vehicles`, `vehicle_sessions`, `inspections`, `inspection_photos`, `trip_points` |

The database uses primary keys, foreign keys, unique constraints, check constraints, indexes, and PostgreSQL ENUM types to maintain data integrity and enforce relationships between entities.

### 4. Current Database Contents

The initial database contains:

- 92 user records.
- 4 drilling site records.
- 88 active workforce assignments.

The remaining operational tables are currently empty and are prepared to store records as the system's functionality is implemented.

### 5. Repository Files

| File | Description |
|---|---|
| `smart_field_backup.backup` | Full PostgreSQL database backup containing both schema and data. |
| `smart_field_schema.sql` | SQL file containing the database structure without the records. |
| `README.md` | Repository overview and database documentation. |

### 6. Database Restoration

To restore the complete database from the custom backup:

1. Install PostgreSQL.
2. Create an empty database named `smart_field_attendance`.
3. Open Command Prompt in the PostgreSQL `bin` directory.
4. Run:

```bash
pg_restore -U postgres -h localhost -p 5432 -d smart_field_attendance "smart_field_backup.backup"
```

Enter the PostgreSQL password when prompted.

**Note:** The backup contains both the database structure and its existing records. The schema-only SQL file can be used separately when only the database structure is required.

### 7. Project Scope

The database is designed to support the following system capabilities:

- User and role management.
- Drilling site management and workforce assignments.
- Attendance record storage.
- Face verification data management.
- Security event logging and auditing.
- Shift reporting and attachment management.
- Vehicle sessions, inspections, and trip tracking.

### 8. Project Information

**Project:** Smart Field Attendance & Workforce Verification System  
**Academic Year:** 2026–2027  
**Industry Partner:** MSC for Drilling Wells

---

*This repository contains the database component of the graduation project.*