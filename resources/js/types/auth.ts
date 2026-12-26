export type User = {
    id: number;
    name: string;
    email: string;
    avatar?: string | null;
    photo_url?: string | null;
    email_verified_at: string | null;
    created_at: string;
    updated_at: string;
    /** Link ke karyawan (pelaksana potensial) — null untuk akun platform. */
    employee_id: string | null;
    /** Nama-nama role Spatie (HandleInertiaRequests::share). */
    roles: string[];
    [key: string]: unknown;
};

export type Auth = {
    user: User;
    /** Platform-level account: may access any unit bisnis (see SamlTenantResolver). */
    isSuperAdmin: boolean;
    /**
     * Gate-computed ability flags (ADR-0004) — never the raw permission list.
     * A super admin holds zero DB permissions by design, so flags must
     * survive the Gate bypass.
     */
    can?: {
        'dashboard.read': boolean;
        'role.read': boolean;
        'role.create': boolean;
        'role.update': boolean;
        'role.delete': boolean;
        'permission.read': boolean;
        'permission.create': boolean;
        'permission.update': boolean;
        'permission.delete': boolean;
        'akun.read': boolean;
        'akun.update': boolean;
        'whatsapp.read': boolean;
        'whatsapp.update': boolean;
        'gate.read': boolean;
        'gate.update': boolean;
        'audit.read': boolean;
        'department.read': boolean;
        'department.update': boolean;
        'division.read': boolean;
        'division.update': boolean;
        'position.read': boolean;
        'position.update': boolean;
        'employee.read': boolean;
        'employee.update': boolean;
        'tenant.read': boolean;
        'tenant.update': boolean;
        'work-type.read': boolean;
        'work-type.create': boolean;
        'work-type.update': boolean;
        'work-type.delete': boolean;
        'location.read': boolean;
        'location.create': boolean;
        'location.update': boolean;
        'location.delete': boolean;
        'escalation.read': boolean;
        'escalation.update': boolean;
        'work-order.read': boolean;
        'work-order.create': boolean;
        'work-order.update': boolean;
        'work-order.delete': boolean;
        'work-order.review': boolean;
        'work-order.assign': boolean;
        'work-order.submit': boolean;
        'work-order.verify': boolean;
        'work-order.extend': boolean;
        'work-order.extend-approve': boolean;
        'work-order.approve-request': boolean;
        'work-order.finalize': boolean;
        'work-planning.read': boolean;
        'work-planning.update': boolean;
        'work-planning.approve': boolean;
        'daily-work.read': boolean;
        'daily-work.update': boolean;
        'daily-work.create': boolean;
        'daily-work.delete': boolean;
        'daily-work.verify': boolean;
    };
};

/**
 * A branch the signed-in user may switch into.
 *
 * `is_active` is false for archived branches. They remain in the payload so their
 * name resolves while one of them is the active branch, but the switcher must not
 * offer them as a destination.
 */
export type TenantSummary = {
    id: string;
    name: string;
    code: string | null;
    is_active: boolean;
};
