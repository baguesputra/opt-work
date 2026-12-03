<?php

namespace App\Models;

use App\Services\TenantAccess;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Spatie\Permission\Traits\HasRoles;

/**
 * @property int $id
 * @property string $name
 * @property string $email
 * @property string|null $sso_id
 * @property string|null $optigate_user_id
 * @property string $auth_provider
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string|null $phone
 * @property string|null $employee_id
 * @property string|null $tenant_id
 * @property bool $is_super_admin
 * @property bool $is_hod
 * @property bool $is_active
 * @property Carbon|null $gate_synced_at
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 *
 * Global model — not scoped to a tenant: authentication must survive cabang
 * switching. tenant_id records the user's home cabang.
 *
 * Branch access is answered by {@see TenantAccess}; feature authorization is
 * answered by Spatie permissions (see ADR-0004). The super admin bypass has a
 * single source of truth: {@see isSuperAdmin()}.
 */
#[Fillable(['name', 'email', 'sso_id', 'optigate_user_id', 'auth_provider', 'password', 'phone', 'employee_id', 'tenant_id', 'is_super_admin', 'is_hod', 'is_active', 'gate_synced_at'])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasRoles, Notifiable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_super_admin' => 'boolean',
            'is_hod' => 'boolean',
            'is_active' => 'boolean',
            'gate_synced_at' => 'datetime',
        ];
    }

    /**
     * The single source of truth for the super admin bypass (ADR-0004): the
     * platform flag or the seeded super_admin role. Gate::before delegates
     * here; nothing else should re-implement the two-source check.
     */
    public function isSuperAdmin(): bool
    {
        return $this->is_super_admin || $this->hasRole('super_admin');
    }

    /**
     * Resolve the user's authoritative home mall tenant ID: prefers `users.tenant_id`,
     * falling back to the linked employee profile's `employees.tenant_id`.
     */
    public function resolvedHomeTenantId(): ?string
    {
        if (filled($this->tenant_id)) {
            return (string) $this->tenant_id;
        }

        if (filled($this->employee_id)) {
            $employeeTenantId = $this->employee()
                ->withoutGlobalScope('tenant')
                ->value('tenant_id');

            if (filled($employeeTenantId)) {
                return (string) $employeeTenantId;
            }
        }

        return null;
    }

    public function resolvedHomeTenant(): ?Tenant
    {
        $tenantId = $this->resolvedHomeTenantId();

        return $tenantId ? Tenant::query()->find($tenantId) : null;
    }

    /**
     * Nomor tujuan WhatsApp (ADR-0009): `employees.number` otoritatif dari
     * portal, fallback `users.phone`. Employee di-fetch tanpa scope tenant —
     * employee_id adalah FK langsung milik user ini (validasi same-cabang
     * terjadi saat link), dan notifikasi bisa dikirim dari konteks tanpa
     * tenant current (mis. command eskalasi di konsol).
     */
    public function routeNotificationForWahaWhatsApp(?object $notification = null): ?string
    {
        $number = $this->employee()->withoutGlobalScope('tenant')->value('number');

        return filled($number) ? (string) $number : $this->phone;
    }

    /**
     * @return BelongsTo<Employee, $this>
     */
    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id');
    }

    /**
     * Departments where this user is the HOD.
     */
    public function headedDepartments(): HasMany
    {
        return $this->hasMany(Department::class, 'hod_employee_id');
    }

    /**
     * @return BelongsToMany<Tenant, $this>
     */
    public function tenants(): BelongsToMany
    {
        return $this->belongsToMany(Tenant::class, 'user_tenants', 'user_id', 'tenant_id');
    }
}
