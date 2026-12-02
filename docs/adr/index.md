# Architecture Decision Records Index

This directory contains Architecture Decision Records documenting key decisions in the OptiWorks project.

## List of ADRs

| # | Status | Title | Date |
|---|--------|-------|------|
| 1 | Superseded (by ADR-0002) | [Tenant Scoping](0001-tenant-scoping.md) | 2026-01 |
| 2 | Superseded (by Spatie Multitenancy v4) | [Tenancy via stancl/tenancy (single-database mode)](0002-tenancy-stancl-single-database.md) | Round 3 |
| 3 | Accepted | [Light Theme Only for MVP](0003-light-theme-only-for-mvp.md) | - |
| 4 | Accepted | [Hak Akses Surface](0004-hak-akses-surface.md) | - |
| 5 | Accepted | [User Role Assignment](0005-user-role-assignment.md) | - |
| 6 | Accepted | [Guest Role and Platform Account](0006-guest-role-and-platform-account.md) | - |
| 7 | Accepted | [Department Division Direction](0007-department-division-direction.md) | - |
| 8 | Accepted | [Superadmin Only Role Assignment](0008-superadmin-only-role-assignment.md) | - |
| 9 | Accepted | [WhatsApp Gateway](0009-whatsapp-gateway.md) | - |
| 10 | Accepted | [Satu Home Tenant per Akun](0010-satu-home-tenant-per-akun.md) | - |
| 11 | Accepted | [Cross-Department Approval Gate & Work Time Logs](0011-cross-department-approval-gate.md) | 2026-10-24 |

## Quick Reference

### Tenancy & Multi-tenancy
- **Implementation:** `spatie/laravel-multitenancy` v4 (single-database mode, path-based `/{tenant}/...`)
- **Key Pattern:** `App\TenantFinder`, `App\Models\Concerns\BelongsToTenant` trait (fail-closed scope)
- **User Model:** Global (not tenant-scoped), stores `tenant_id` as home branch

### Authentication & Authorization
- **RBAC Implementation:** Spatie Laravel Permission v8.3
- **System Roles:** 11 canonical roles (`RoleAndPermissionSeeder::SYSTEM_ROLES`)
- **Guest Role:** Pre-provisioning state with zero permissions

### Work Order Domain
- **States:** `app/WorkOrderStatus.php`, `app/WorkOrderTicketStatus.php`, `app/WorkOrderJobStatus.php`
- **Categories:** `app/WorkOrderCategory.php`
- **Escalation Logic:** `app/Console/Commands/CheckDeadlineEscalation.php`

### Deadline Calculation
- **Calculator:** `app/Services/DeadlineCalculator.php`
- **Config:** `config/holidays.php`

### Notifications
- **Realtime:** Laravel Reverb (`config/broadcasting.php`)
- **WhatsApp:** ADR-0009, `app/Channels/WahaWhatsAppChannel.php`

## Related Documentation

- [docs/product/CONTEXT.md](../product/CONTEXT.md) — Domain glossary and terminology
- [docs/design/DESIGN.md](../design/DESIGN.md) — Visual design system and UX patterns
- [docs/product/PRD.md](../product/PRD.md) — Product requirements document
- [docs/architecture/technical-knowledgebase.md](../architecture/technical-knowledgebase.md) — Technical knowledge base
