<?php

namespace Database\Seeders;

use App\ExtendRequestStatus;
use App\Models\DailyWork;
use App\Models\DailyWorkTemplate;
use App\Models\Department;
use App\Models\Employee;
use App\Models\ExtendRequest;
use App\Models\Position;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WorkData;
use App\Models\WorkDataPekerja;
use App\Models\WorkOrder;
use App\Models\WorkOrderEvent;
use App\Models\WorkOrderHold;
use App\Models\WorkOrderWorkLog;
use App\Models\WorkPlanning;
use App\Models\WorkTimeLog;
use App\Models\WorkType;
use App\Services\DeadlineCalculator;
use App\WorkOrderCategory;
use App\WorkOrderHoldCategory;
use App\WorkOrderJobStatus;
use App\WorkOrderStatus;
use App\WorkOrderTicketStatus;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Full testing seeder berbasis data master karyawan/organisasi hasil sinkronisasi OptiGate.
 *
 * Prinsip ketat (`1A + 2A + 3A`):
 * - Hanya mereset & mengisi data transaksi (Work Order, Work Data, Work Planning,
 *   Holds, Work Logs, Time Logs, Extend Requests, Daily Work Templates/Instances,
 *   dan notifikasi in-app) untuk cabang Gate (`dmb`, `dmp`, `bm`).
 * - TIDAK pernah membuat, mengubah, ataupun menghapus data master Gate
 *   (`tenants`, `departments`, `divisions`, `positions`, `employees`, `users`,
 *   `roles`, `permissions`), dan TIDAK menyentuh cabang demo `hq`.
 * - Volume Sweet Spot (~45 WO, ~18 Daily Work Template + ~95 instance 7 hari,
 *   ~30 notifikasi) untuk pengujian lengkap seluruh skenario & grafik dashboard.
 */
class GateFullTestingSeeder extends Seeder
{
    private DeadlineCalculator $deadline;

    /** @var array<string, WorkType> */
    private array $workTypes = [];

    private int $woSequence = 1;

    public function run(): void
    {
        $this->call(WorkTypeSeeder::class);

        $this->deadline = app(DeadlineCalculator::class);
        $this->workTypes = WorkType::query()->get()->keyBy('code')->all();

        $dmb = Tenant::whereCode('dmb')->first();
        $dmp = Tenant::whereCode('dmp')->first();
        $bm = Tenant::whereCode('bm')->first();

        if ($dmb === null) {
            $this->command?->error('Tenant `dmb` belum tersedia. Jalankan sinkronisasi OptiGate terlebih dahulu.');

            return;
        }

        $dmbDeptCount = Department::withoutGlobalScope('tenant')
            ->where('tenant_id', $dmb->getKey())
            ->count();
        $dmbEmpCount = Employee::withoutGlobalScope('tenant')
            ->where('tenant_id', $dmb->getKey())
            ->whereNull('banned_at')
            ->count();

        if ($dmbDeptCount === 0 || $dmbEmpCount === 0) {
            $this->command?->error('Data departemen/karyawan Gate di `dmb` masih kosong.');

            return;
        }

        $gateTenants = collect([$dmb, $dmp, $bm])->filter()->values();
        $gateTenantIds = $gateTenants->pluck('id')->all();
        $superAdmin = User::where('is_super_admin', true)->first()
            ?? User::role('super_admin')->first();

        $this->resetGateTransactions($gateTenantIds, $superAdmin);

        $tz = config('app.timezone', 'Asia/Makassar');
        $now = Carbon::now($tz);
        $today = $now->copy()->startOfDay();

        $dmb->makeCurrent();

        try {
            $actorsByDept = $this->buildTenantDirectory($dmb);
            $dmpDir = $dmp !== null ? $this->buildTenantDirectory($dmp) : null;
            $bmDir = $bm !== null ? $this->buildTenantDirectory($bm) : null;

            $seededWos = $this->seedWorkOrders($dmb, $dmp, $bm, $actorsByDept, $dmpDir, $bmDir, $superAdmin, $now, $today);
            $dwStats = $this->seedDailyWorks($dmb, $actorsByDept, $seededWos, $superAdmin, $now, $today);
            $notifCount = $this->seedNotifications($dmb, $actorsByDept, $seededWos, $dwStats['sample_daily'], $superAdmin, $now);

            $this->printCheatSheet($dmb, $dmp, $bm, $actorsByDept, $dmpDir, $bmDir, $superAdmin, $seededWos, $dwStats, $notifCount);
        } finally {
            Tenant::forgetCurrent();
        }
    }

    /**
     * Reset data transaksi HANYA milik tenant Gate (`dmb`, `dmp`, `bm`) tanpa menyentuh `hq`
     * maupun tabel master organisasi/RBAC Gate.
     *
     * @param  list<string>  $gateTenantIds
     */
    private function resetGateTransactions(array $gateTenantIds, ?User $superAdmin): void
    {
        DB::transaction(function () use ($gateTenantIds, $superAdmin): void {
            $woIds = WorkOrder::withoutGlobalScope('tenant')
                ->whereIn('tenant_id', $gateTenantIds)
                ->orWhereIn('target_tenant_id', $gateTenantIds)
                ->pluck('id')
                ->all();

            if ($woIds !== []) {
                DailyWork::withoutGlobalScope('tenant')
                    ->whereIn('escalated_work_order_id', $woIds)
                    ->update(['escalated_work_order_id' => null, 'escalated_at' => null, 'escalated_by' => null]);
            }

            DailyWork::withoutGlobalScope('tenant')
                ->whereIn('tenant_id', $gateTenantIds)
                ->delete();

            DailyWorkTemplate::withoutGlobalScope('tenant')
                ->whereIn('tenant_id', $gateTenantIds)
                ->delete();

            if ($woIds !== []) {
                WorkOrderHold::withoutGlobalScope('tenant')->whereIn('work_order_id', $woIds)->delete();
                WorkOrderWorkLog::withoutGlobalScope('tenant')->whereIn('work_order_id', $woIds)->delete();
                WorkTimeLog::withoutGlobalScope('tenant')->whereIn('work_order_id', $woIds)->delete();
                WorkOrderEvent::withoutGlobalScope('tenant')->whereIn('work_order_id', $woIds)->delete();
                ExtendRequest::withoutGlobalScope('tenant')->whereIn('work_order_id', $woIds)->delete();
                WorkPlanning::withoutGlobalScope('tenant')->whereIn('work_order_id', $woIds)->delete();

                $wdIds = WorkData::withoutGlobalScope('tenant')
                    ->whereIn('work_order_id', $woIds)
                    ->orWhereIn('tenant_id', $gateTenantIds)
                    ->pluck('id')
                    ->all();

                if ($wdIds !== []) {
                    WorkDataPekerja::withoutGlobalScope('tenant')->whereIn('work_data_id', $wdIds)->delete();
                    WorkData::withoutGlobalScope('tenant')->whereIn('id', $wdIds)->delete();
                }

                WorkOrder::withoutGlobalScope('tenant')
                    ->whereIn('id', $woIds)
                    ->update(['parent_work_order_id' => null, 'merged_into_work_order_id' => null]);

                WorkOrder::withoutGlobalScope('tenant')
                    ->whereIn('id', $woIds)
                    ->delete();
            }

            $gateUserIds = User::query()
                ->whereIn('tenant_id', $gateTenantIds)
                ->where('is_super_admin', false)
                ->pluck('id')
                ->all();

            if ($gateUserIds !== []) {
                DB::table('notifications')
                    ->where('notifiable_type', User::class)
                    ->whereIn('notifiable_id', $gateUserIds)
                    ->delete();
            }

            if ($superAdmin !== null && $woIds !== []) {
                $superNotifs = DB::table('notifications')
                    ->where('notifiable_type', User::class)
                    ->where('notifiable_id', $superAdmin->getKey())
                    ->get(['id', 'data']);

                $toDelete = [];
                foreach ($superNotifs as $row) {
                    $decoded = json_decode((string) $row->data, true);
                    if (is_array($decoded) && isset($decoded['work_order_id']) && in_array($decoded['work_order_id'], $woIds, true)) {
                        $toDelete[] = $row->id;
                    }
                }

                if ($toDelete !== []) {
                    DB::table('notifications')->whereIn('id', $toDelete)->delete();
                }
            }
        });
    }

    /**
     * @return array<string, array{
     *     dept: Department,
     *     hod: User|null,
     *     hodEmp: Employee|null,
     *     leaders: Collection<int, Employee>,
     *     admins: Collection<int, Employee>,
     *     staff: Collection<int, Employee>,
     *     all: Collection<int, Employee>
     * }>
     */
    private function buildTenantDirectory(Tenant $tenant): array
    {
        $departments = Department::withoutGlobalScope('tenant')
            ->where('tenant_id', $tenant->getKey())
            ->where('is_active', true)
            ->with(['hod', 'hodEmployee.user'])
            ->orderBy('nama_department')
            ->get();

        $allEmployees = Employee::withoutGlobalScope('tenant')
            ->where('tenant_id', $tenant->getKey())
            ->whereNull('banned_at')
            ->with([
                'position' => fn ($q) => $q->withoutGlobalScope('tenant'),
                'user.roles',
            ])
            ->orderBy('nama_employee')
            ->get();

        $directory = [];

        foreach ($departments as $dept) {
            $deptEmps = $allEmployees
                ->where('department_id', $dept->getKey())
                ->filter(fn (Employee $e): bool => $e->user !== null && $e->user->is_active !== false)
                ->values();

            $hodUser = $dept->hod ?? $dept->hodEmployee?->user;
            if ($hodUser === null) {
                $hodUser = $deptEmps
                    ->first(fn (Employee $e): bool => $e->user->hasRole('hod'))
                    ?->user;
            }
            $hodEmp = $dept->hodEmployee
                ?? ($hodUser !== null ? $deptEmps->first(fn (Employee $e): bool => $e->user?->getKey() === $hodUser->getKey()) : null);

            $leaders = $deptEmps
                ->filter(fn (Employee $e): bool => $e->user->hasRole('team_leader')
                    || str_contains(strtolower((string) $e->position?->nama_position), 'leader'))
                ->values();

            $admins = $deptEmps
                ->filter(fn (Employee $e): bool => $e->user->hasRole('staf_admin_dept'))
                ->values();

            $leaderAndHodIds = collect([$hodEmp?->getKey()])
                ->merge($leaders->pluck('id'))
                ->merge($admins->pluck('id'))
                ->filter()
                ->all();

            $regularStaff = $deptEmps
                ->reject(fn (Employee $e): bool => in_array($e->getKey(), $leaderAndHodIds, true))
                ->reject(fn (Employee $e): bool => $e->user->hasAnyRole(['super_admin', 'admin_tenant', 'general_manager', 'deputy_general_manager', 'viewer']))
                ->values();

            if ($regularStaff->isEmpty()) {
                $regularStaff = $deptEmps;
            }

            $directory[$dept->getKey()] = [
                'dept' => $dept,
                'hod' => $hodUser,
                'hodEmp' => $hodEmp,
                'leaders' => $leaders,
                'admins' => $admins,
                'staff' => $regularStaff,
                'all' => $deptEmps,
            ];
        }

        return $directory;
    }

    /**
     * @param  array<string, array<string, mixed>>  $directory
     * @param  list<string>  $keywords
     * @return array<string, mixed>
     */
    private function pickDept(array $directory, array $keywords): array
    {
        foreach ($keywords as $kw) {
            foreach ($directory as $entry) {
                $name = strtolower((string) ($entry['dept']->nama_department ?? ''));
                $code = strtolower((string) ($entry['dept']->kode_department ?? ''));
                if (str_contains($name, strtolower($kw)) || str_contains($code, strtolower($kw))) {
                    return $entry;
                }
            }
        }

        return reset($directory);
    }

    /**
     * @param  array<string, mixed>  $deptEntry
     */
    private function empAt(array $deptEntry, int $index = 0, ?string $positionKeyword = null): Employee
    {
        /** @var Collection<int, Employee> $pool */
        $pool = $deptEntry['staff'];
        if ($positionKeyword !== null) {
            $matched = $pool->filter(fn (Employee $e): bool => str_contains(
                strtolower((string) ($e->position?->nama_position ?? '')),
                strtolower($positionKeyword),
            ))->values();

            if ($matched->isNotEmpty()) {
                return $matched->get($index % $matched->count());
            }
        }

        /** @var Collection<int, Employee> $all */
        $all = $deptEntry['all'];
        $source = $pool->isNotEmpty() ? $pool : $all;

        return $source->get($index % max(1, $source->count()));
    }

    /**
     * @param  array<string, mixed>  $deptEntry
     */
    private function leaderAt(array $deptEntry, int $index = 0): ?Employee
    {
        /** @var Collection<int, Employee> $leaders */
        $leaders = $deptEntry['leaders'];
        if ($leaders->isEmpty()) {
            return null;
        }

        return $leaders->get($index % $leaders->count());
    }

    /**
     * @param  array<string, mixed>  $deptEntry
     */
    private function adminOrHodUser(array $deptEntry, ?User $fallback): User
    {
        /** @var Collection<int, Employee> $admins */
        $admins = $deptEntry['admins'];
        $hod = $deptEntry['hod'];
        $leader = $deptEntry['leaders']->first();

        return $hod
            ?? $admins->first()?->user
            ?? $leader?->user
            ?? $fallback
            ?? $this->empAt($deptEntry)->user;
    }

    private function findPosition(Department $dept, string $keyword): ?Position
    {
        return Position::withoutGlobalScope('tenant')
            ->where('tenant_id', $dept->tenant_id)
            ->where('department_id', $dept->getKey())
            ->where('is_active', true)
            ->whereRaw('LOWER(nama_position) LIKE ?', ['%'.strtolower($keyword).'%'])
            ->first();
    }

    private function wtId(string $code): ?string
    {
        return $this->workTypes[$code]?->getKey();
    }

    private function nextNomorWo(Tenant $originTenant, CarbonInterface $at): string
    {
        $prefix = 'WO-'.strtoupper($originTenant->code).'-'.$at->format('Ymd').'-';

        while (true) {
            $candidate = $prefix.str_pad((string) $this->woSequence, 4, '0', STR_PAD_LEFT);
            $this->woSequence++;
            $exists = WorkOrder::withoutGlobalScope('tenant')->where('nomor_wo', $candidate)->exists();
            if (! $exists) {
                return $candidate;
            }
        }
    }

    /**
     * @param  array<string, array<string, mixed>>  $dmbDir
     * @param  array<string, array<string, mixed>>|null  $dmpDir
     * @param  array<string, array<string, mixed>>|null  $bmDir
     * @return array<string, WorkOrder>
     */
    private function seedWorkOrders(
        Tenant $dmb,
        ?Tenant $dmp,
        ?Tenant $bm,
        array $dmbDir,
        ?array $dmpDir,
        ?array $bmDir,
        ?User $superAdmin,
        Carbon $now,
        Carbon $today,
    ): array {
        $eng = $this->pickDept($dmbDir, ['engineering']);
        $it = $this->pickDept($dmbDir, ['it-cctv', 'it']);
        $bs = $this->pickDept($dmbDir, ['building service']);
        $mkt = $this->pickDept($dmbDir, ['marketing']);
        $hrd = $this->pickDept($dmbDir, ['hrd']);
        $acc = $this->pickDept($dmbDir, ['accounting']);
        $pur = $this->pickDept($dmbDir, ['purchasing']);
        $tnc = $this->pickDept($dmbDir, ['tenancy']);

        $engHod = $this->adminOrHodUser($eng, $superAdmin);
        $itHod = $this->adminOrHodUser($it, $superAdmin);
        $bsHod = $this->adminOrHodUser($bs, $superAdmin);
        $mktHod = $this->adminOrHodUser($mkt, $superAdmin);
        $hrdHod = $this->adminOrHodUser($hrd, $superAdmin);
        $accHod = $this->adminOrHodUser($acc, $superAdmin);

        $engLeader1 = $this->leaderAt($eng, 0);
        $engLeader2 = $this->leaderAt($eng, 1) ?? $engLeader1;

        $posAc = $this->findPosition($eng['dept'], 'teknisi ac');
        $posListrik = $this->findPosition($eng['dept'], 'teknisi listrik');
        $posPlumbing = $this->findPosition($eng['dept'], 'plumbing');
        $posElectrical = $this->findPosition($eng['dept'], 'electrical engineering') ?? $posListrik;

        $seeded = [];

        // ── GROUP 1: Persetujuan Atasan Asal (4 pending + 1 rejected) ──────────────────────
        $created = $now->copy()->subHours(2);
        $seeded['pending_1'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($it, 0)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('electrical'),
            'category' => WorkOrderCategory::Accident->value,
            'title' => 'MCB Panel Ruang Server Utama Trip & Berbau Hangus',
            'description' => 'MCB sub-panel server sering trip sejak pagi dan tercium bau panas kabel. Mohon pengecekan segera oleh Engineering.',
            'location' => 'Lantai 2 · Ruang Server IT',
            'personnel_count' => 2,
            'status' => WorkOrderStatus::PendingDeptApproval->value,
            'status_tiket' => WorkOrderTicketStatus::PendingDeptApproval->value,
            'released_at' => null,
        ], $created);
        $this->recordEvent($seeded['pending_1'], $seeded['pending_1']->requester, 'created', null, WorkOrderStatus::PendingDeptApproval, [], $created);

        $created = $now->copy()->subHours(4);
        $seeded['pending_dupe'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($mkt, 0)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'AC Lobby Atrium Utama Dekat Panggung Event Panas',
            'description' => 'Suhu area panggung Atrium Utama terasa panas padahal chiller menyala, tamu pameran mengeluh gerah.',
            'location' => 'Ground Floor · Atrium Utama',
            'status' => WorkOrderStatus::PendingDeptApproval->value,
            'status_tiket' => WorkOrderTicketStatus::PendingDeptApproval->value,
            'released_at' => null,
        ], $created);
        $this->recordEvent($seeded['pending_dupe'], $seeded['pending_dupe']->requester, 'created', null, WorkOrderStatus::PendingDeptApproval, [], $created);

        $created = $now->copy()->subHours(5);
        $seeded['pending_split'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($bs, 0)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('plumbing'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Rembesan Pipa & Kerusakan Plafon Toilet Lantai 2 Wing Timur',
            'description' => 'Air merembes dari sambungan pipa atas plafon menyebabkan gypsum menggelembung. Butuh perbaikan plumbing sekaligus perapihan area.',
            'location' => 'Lantai 2 · Toilet Wing Timur',
            'status' => WorkOrderStatus::PendingDeptApproval->value,
            'status_tiket' => WorkOrderTicketStatus::PendingDeptApproval->value,
            'released_at' => null,
        ], $created);
        $this->recordEvent($seeded['pending_split'], $seeded['pending_split']->requester, 'created', null, WorkOrderStatus::PendingDeptApproval, [], $created);

        $created = $now->copy()->subHours(7);
        $seeded['pending_hrd'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($hrd, 0)->user->getKey(),
            'target_department_id' => $it['dept']->getKey(),
            'work_type_id' => $this->wtId('it_jaringan'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Penarikan Kabel LAN & Penambahan Titik CCTV Ruang Interview HRD',
            'description' => 'Penambahan 2 titik kabel LAN serta integrasi 1 kamera CCTV koridor depan kantor HRD-GA.',
            'location' => 'Lantai 3 · Kantor Manajemen HRD',
            'status' => WorkOrderStatus::PendingDeptApproval->value,
            'status_tiket' => WorkOrderTicketStatus::PendingDeptApproval->value,
            'released_at' => null,
        ], $created);
        $this->recordEvent($seeded['pending_hrd'], $seeded['pending_hrd']->requester, 'created', null, WorkOrderStatus::PendingDeptApproval, [], $created);

        $created = $now->copy()->subDay()->setTime(14, 20);
        $seeded['rejected_dept'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($mkt, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('sipil'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Pengecatan Dinding Belakang Booth Event Koridor B',
            'description' => 'Mohon pengecatan ulang dinding belakang booth tenant event mingguan.',
            'location' => 'Lantai 1 · Koridor B',
            'status' => WorkOrderStatus::RejectedByDept->value,
            'status_tiket' => WorkOrderTicketStatus::RejectedByDept->value,
            'released_at' => null,
            'request_rejection_reason' => 'Mohon lampirkan ukuran area cat, kode warna resmi mall, dan surat izin tenant terlebih dahulu sebelum diajukan ke Engineering.',
        ], $created, $created->copy()->addHours(2));
        $this->recordEvent($seeded['rejected_dept'], $seeded['rejected_dept']->requester, 'created', null, WorkOrderStatus::PendingDeptApproval, [], $created);
        $this->recordEvent($seeded['rejected_dept'], $mktHod, 'request_rejected', WorkOrderStatus::PendingDeptApproval, WorkOrderStatus::RejectedByDept, ['reason' => $seeded['rejected_dept']->request_rejection_reason], $created->copy()->addHours(2));

        // ── GROUP 2: Antrean Penerimaan Unit Tujuan (waiting_hod) ──────────────────────────
        $created = $now->copy()->subHours(3);
        $seeded['whod_eng_acc'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 0)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('electrical'),
            'category' => WorkOrderCategory::Accident->value,
            'title' => 'Percikan Api pada Stop Kontak Kiosk Foodcourt Lt. 3',
            'description' => 'Tenant foodcourt melaporkan percikan listrik dan MCB tenant sering jatuh saat alat pemanas dinyalakan.',
            'location' => 'Lantai 3 · Foodcourt Kiosk FC-12',
            'personnel_count' => 2,
            'status' => WorkOrderStatus::WaitingHod->value,
            'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
            'released_at' => $created->copy()->addMinutes(20),
        ], $created);
        $this->recordEvent($seeded['whod_eng_acc'], $seeded['whod_eng_acc']->requester, 'created', null, WorkOrderStatus::PendingDeptApproval, [], $created);
        $this->recordEvent($seeded['whod_eng_acc'], $engHod, 'request_approved', WorkOrderStatus::PendingDeptApproval, WorkOrderStatus::WaitingHod, [], $created->copy()->addMinutes(20));

        $created = $now->copy()->subHours(6);
        $seeded['whod_eng_norm'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($bs, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('sipil'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Engsel Pintu Darurat Tangga Selatan Lantai 1 Longgar',
            'description' => 'Pintu darurat berbunyi keras dan tidak menutup rapat otomatis. Perlu penyetelan ulang door closer.',
            'location' => 'Lantai 1 · Tangga Darurat Selatan',
            'status' => WorkOrderStatus::WaitingHod->value,
            'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
            'released_at' => $created->copy()->addMinutes(30),
        ], $created);
        $this->recordEvent($seeded['whod_eng_norm'], $bsHod, 'request_approved', WorkOrderStatus::PendingDeptApproval, WorkOrderStatus::WaitingHod, [], $created->copy()->addMinutes(30));

        $created = $now->copy()->subHours(8);
        $seeded['whod_it'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($acc, 0)->user->getKey(),
            'target_department_id' => $it['dept']->getKey(),
            'work_type_id' => $this->wtId('it_jaringan'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Kamera CCTV Parkir Basement B1 Jalur Keluar Mati Total',
            'description' => 'Layar monitor pos security tidak menerima feed dari kamera B1-08 sejak semalam.',
            'location' => 'Basement B1 · Pintu Keluar Parkir',
            'status' => WorkOrderStatus::WaitingHod->value,
            'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->recordEvent($seeded['whod_it'], $accHod, 'request_approved', WorkOrderStatus::PendingDeptApproval, WorkOrderStatus::WaitingHod, [], $created->copy()->addMinutes(15));

        $created = $now->copy()->subDay()->setTime(10, 0);
        $seeded['whod_bs'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($mkt, 2)->user->getKey(),
            'target_department_id' => $bs['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'Pembersihan Fasad Kaca',
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Pembersihan Kaca Canopy Lobby VIP Menjelang Event Akhir Pekan',
            'description' => 'Terdapat noda bekas hujan pada kaca kanopi utama Lobby VIP; mohon pembersihan sebelum Jumat.',
            'location' => 'Ground Floor · Lobby VIP',
            'status' => WorkOrderStatus::WaitingHod->value,
            'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
            'released_at' => $created->copy()->addHour(),
        ], $created);

        $created = $now->copy()->subDay()->setTime(11, 30);
        $seeded['whod_hrd'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($eng, 0, 'teknisi')->user->getKey(),
            'target_department_id' => $hrd['dept']->getKey(),
            'work_type_id' => $this->wtId('sipil'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Penggantian 4 Unit Kunci Loker Karyawan Area Loading Dock',
            'description' => 'Anak kunci loker nomor 14–17 rusak dan perlu penggantian silinder kunci standar HRD-GA.',
            'location' => 'Basement · Ruang Loker Loading Dock',
            'status' => WorkOrderStatus::WaitingHod->value,
            'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
            'released_at' => $created->copy()->addHour(),
        ], $created);

        // ── GROUP 3: Delegasi 2-Tahap ke Leader (hod_approved + pic_leader) ───────────────
        foreach ([$engLeader1, $engLeader2] as $idx => $leaderEmp) {
            if ($leaderEmp === null) {
                continue;
            }
            $created = $now->copy()->subHours(9 + $idx);
            $wo = $this->createWo($dmb, $dmb, [
                'requester_user_id' => $this->empAt($mkt, $idx + 2)->user->getKey(),
                'target_department_id' => $eng['dept']->getKey(),
                'work_type_id' => $idx === 0 ? $this->wtId('transportasi') : $this->wtId('mechanical'),
                'category' => WorkOrderCategory::Normal->value,
                'title' => $idx === 0
                    ? 'Eskalator Zona Tengah Lantai 1–2 Bunyi Berdecit'
                    : 'Blower Exhaust Dapur Foodcourt Zona B Bergetar Keras',
                'description' => $idx === 0
                    ? 'Terdeteksi bunyi gesekan rantai pada sisi kiri eskalator naik saat beban penuh.'
                    : 'Getaran berlebih pada motor blower exhaust ducting area tenant kuliner.',
                'location' => $idx === 0 ? 'Lantai 1–2 · Eskalator Tengah' : 'Lantai 3 · Area Exhaust Foodcourt',
                'status' => WorkOrderStatus::HodApproved->value,
                'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
                'hod_action' => 'immediate',
                'pic_leader_employee_id' => $leaderEmp->getKey(),
                'hod_notes' => 'Mohon bagikan ke teknisi shift siang yang sedang bertugas.',
                'released_at' => $created->copy()->addMinutes(20),
            ], $created);
            $this->recordEvent($wo, $engHod, 'dispatched_to_leader', WorkOrderStatus::WaitingHod, WorkOrderStatus::HodApproved, [
                'leader_employee_id' => $leaderEmp->getKey(),
                'leader_name' => $leaderEmp->nama_employee,
            ], $created->copy()->addMinutes(40));
            $seeded['leader_dispatch_'.$idx] = $wo;
        }

        // ── GROUP 4: Open Team Pool / Papan Unit (Engineering, 6 WOs) ──────────────────────
        // 4A. Unclaimed #1 (Target Teknisi AC)
        $created = $now->copy()->subHours(4);
        $seeded['pool_unclaimed_ac'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'target_position_id' => $posAc?->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'AC Lobby Atrium Utama Kurang Dingin & Air Kondensasi Menetes',
            'description' => 'Unit FCU dekat pintu utama atrium meneteskan air kondensasi dan hembusan angin lemah. Prioritas Teknisi AC shift berjalan.',
            'location' => 'Ground Floor · Lobby Atrium Utama',
            'status' => WorkOrderStatus::Assigned->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::Assigned->value,
            'hod_action' => 'immediate',
            'dispatch_mode' => 'team_pool',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => [],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'assignment_notes' => 'Periksa saluran drain & bersihkan filter FCU.',
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->recordEvent($seeded['pool_unclaimed_ac'], $engHod, 'opened_to_pool', WorkOrderStatus::WaitingHod, WorkOrderStatus::Assigned, [
            'target_position_name' => $posAc?->nama_position,
        ], $created->copy()->addMinutes(30));

        // 4B. Unclaimed #2 (Target Teknisi Listrik)
        $created = $now->copy()->subHours(5);
        $seeded['pool_unclaimed_el'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($acc, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'target_position_id' => $posListrik?->getKey(),
            'work_type_id' => $this->wtId('electrical'),
            'category' => WorkOrderCategory::Accident->value,
            'title' => '6 Lampu High-Bay Parkir P2 Sektor D Padam Total',
            'description' => 'Area parkir P2 jalur D gelap gulita dan membahayakan pengendara. Mohon penggantian lampu/kontaktor.',
            'location' => 'Parkir P2 · Sektor D',
            'status' => WorkOrderStatus::Assigned->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::Assigned->value,
            'hod_action' => 'immediate',
            'dispatch_mode' => 'team_pool',
            'pic_leader_employee_id' => $engLeader2?->getKey(),
            'assigned_employees' => [],
            'assigned_at' => $created->copy()->addMinutes(20),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Accident, $created),
            'assignment_notes' => 'Gunakan scaffolding elektrikal dan pasang cone pengaman.',
            'released_at' => $created->copy()->addMinutes(10),
        ], $created);
        $this->recordEvent($seeded['pool_unclaimed_el'], $engHod, 'opened_to_pool', WorkOrderStatus::WaitingHod, WorkOrderStatus::Assigned, [
            'target_position_name' => $posListrik?->nama_position,
        ], $created->copy()->addMinutes(20));

        // 4C. Unclaimed #3 (Tanpa target posisi / Umum)
        $created = $now->copy()->subHours(10);
        $seeded['pool_unclaimed_any'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($hrd, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('sipil'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Keramik Lantai Koridor B Dekat Lift Barang Retak & Terangkat',
            'description' => 'Dua keping granit lantai terangkat sekitar 1 cm, berisiko membuat troli tenant tersangkut.',
            'location' => 'Lantai 1 · Koridor B Depan Lift Barang',
            'personnel_count' => 2,
            'status' => WorkOrderStatus::Assigned->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::Assigned->value,
            'hod_action' => 'immediate',
            'dispatch_mode' => 'team_pool',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => [],
            'assigned_at' => $created->copy()->addHour(),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'assignment_notes' => 'Terbuka untuk 2 teknisi sipil/umum yang sedang standby.',
            'released_at' => $created->copy()->addMinutes(20),
        ], $created);
        $this->recordEvent($seeded['pool_unclaimed_any'], $engHod, 'opened_to_pool', WorkOrderStatus::WaitingHod, WorkOrderStatus::Assigned, [], $created->copy()->addHour());

        // 4D. Active Pool Joinable (Teknisi Plumbing sedang jalan, rekan lain bisa Gabung Bantu)
        $plumbTech = $this->empAt($eng, 0, 'plumbing');
        $created = $now->copy()->subDay()->setTime(9, 0);
        $seeded['pool_active_join'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($bs, 2)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'target_position_id' => $posPlumbing?->getKey(),
            'work_type_id' => $this->wtId('plumbing'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Perbaikan Booster Pump & Check Valve Tangki Air Rooftop',
            'description' => 'Tekanan air menuju Lantai 4 berfluktuasi. Check valve utama perlu dibongkar berpasangan karena beban katup berat.',
            'location' => 'Rooftop · Ruang Pompa Air Bersih',
            'personnel_count' => 2,
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 40,
            'hod_action' => 'immediate',
            'dispatch_mode' => 'team_pool',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => [$plumbTech->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'assignment_notes' => 'Disarankan 2 personel karena diameter valve 4 inch.',
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['pool_active_join'], $plumbTech, $now->copy()->subMinutes(55), $now->copy()->subMinutes(50), null);
        $this->recordEvent($seeded['pool_active_join'], $plumbTech->user, 'pool_claimed', WorkOrderStatus::Assigned, WorkOrderStatus::InProgress, ['employee_name' => $plumbTech->nama_employee], $now->copy()->subMinutes(50));

        // 4E. Estafet Shift #1 (Teknisi AC Shift Pagi selesai → Shift Siang)
        $acTech1 = $this->empAt($eng, 0, 'teknisi ac');
        $created = $now->copy()->subDay()->setTime(8, 0);
        $seeded['pool_handover_1'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 2)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'target_position_id' => $posAc?->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Overhaul Valve Chiller Unit #2 & Flushing Pipa Kondensor',
            'description' => 'Perbaikan bertahap Chiller #2 ruang mesin utama agar suhu supply kembali stabil di 7°C.',
            'location' => 'Basement · Ruang Mesin Chiller Utama',
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 55,
            'hod_action' => 'immediate',
            'dispatch_mode' => 'team_pool',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => [$acTech1->getKey()],
            'assigned_at' => $created->copy()->addMinutes(20),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'awaiting_shift_handover' => true,
            'handover_requested_at' => $now->copy()->subHours(2),
            'handover_next_shift' => 'siang',
            'handover_notes_latest' => 'Valve lama sudah dilepas & dibersihkan. Shift siang tinggal pasang gasket/seal kit baru lalu uji tekanan.',
            'handover_from_employee_id' => $acTech1->getKey(),
            'released_at' => $created->copy()->addMinutes(10),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['pool_handover_1'], $acTech1, $now->copy()->subHours(6), null, null);
        $this->insertWorkLog($dmb, $seeded['pool_handover_1'], $acTech1, [
            'work_date' => $today->toDateString(),
            'shift_label' => 'pagi',
            'entry_type' => 'shift_done',
            'started_at' => $now->copy()->subHours(6),
            'ended_at' => $now->copy()->subHours(2),
            'duration_minutes' => 240,
            'progress_percent' => 55,
            'summary' => 'Pembongkaran housing valve Chiller #2 dan pembersihan kerak pipa kondensor selesai 55%.',
            'handover_notes' => $seeded['pool_handover_1']->handover_notes_latest,
        ]);
        $this->recordEvent($seeded['pool_handover_1'], $acTech1->user, 'work_logged', WorkOrderStatus::InProgress, WorkOrderStatus::InProgress, ['needs_handover' => true, 'next_shift_label' => 'siang'], $now->copy()->subHours(2));

        // 4F. Estafet Shift #2 (Electrical Shift Siang → Malam)
        $elTech1 = $this->empAt($eng, 0, 'electrical engineering');
        $created = $now->copy()->subDays(2)->setTime(13, 0);
        $seeded['pool_handover_2'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($it, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'target_position_id' => $posElectrical?->getKey(),
            'work_type_id' => $this->wtId('electrical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Thermography Panel LVMDP & Balancing Beban Fasa Wing Barat',
            'description' => 'Pemeriksaan suhu busbar LVMDP sekaligus pemindahan beban fasa T ke fasa R yang lebih rendah.',
            'location' => 'Basement · Ruang Panel LVMDP',
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 65,
            'hod_action' => 'immediate',
            'dispatch_mode' => 'team_pool',
            'pic_leader_employee_id' => $engLeader2?->getKey(),
            'assigned_employees' => [$elTech1->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'awaiting_shift_handover' => true,
            'handover_requested_at' => $now->copy()->subHour(),
            'handover_next_shift' => 'malam',
            'handover_notes_latest' => 'Pengukuran siang selesai. Eksekusi pemutusan sementara feeder dilakukan jam 22:30 setelah mall tutup.',
            'handover_from_employee_id' => $elTech1->getKey(),
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['pool_handover_2'], $elTech1, $now->copy()->subHours(4), null, null);
        $this->insertWorkLog($dmb, $seeded['pool_handover_2'], $elTech1, [
            'work_date' => $today->toDateString(),
            'shift_label' => 'siang',
            'entry_type' => 'shift_done',
            'started_at' => $now->copy()->subHours(4),
            'ended_at' => $now->copy()->subHour(),
            'duration_minutes' => 180,
            'progress_percent' => 65,
            'summary' => 'Thermography busbar LVMDP selesai; 2 titik feeder diidentifikasi perlu penyeimbangan beban.',
            'handover_notes' => $seeded['pool_handover_2']->handover_notes_latest,
        ]);

        // ── GROUP 5: Eksekusi Aktif Delegasi Spesifik (6 WOs) ──────────────────────────────
        // 5A. IT-CCTV Assigned (belum diterima staf)
        $itStaff1 = $this->empAt($it, 0);
        $created = $now->copy()->subHours(6);
        $seeded['spec_assigned_it'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($mkt, 3)->user->getKey(),
            'target_department_id' => $it['dept']->getKey(),
            'work_type_id' => $this->wtId('it_jaringan'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Konfigurasi Wi-Fi Tamu & Signage Digital Event Atrium',
            'description' => 'Butuh penyesuaian VLAN untuk 3 TV digital signage booth pameran akhir pekan.',
            'location' => 'Ground Floor · Atrium Tengah',
            'status' => WorkOrderStatus::Assigned->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::Assigned->value,
            'hod_action' => 'immediate',
            'assigned_employees' => [$itStaff1->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'assignment_notes' => 'Koordinasi langsung dengan tim event Marketing.',
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);

        // 5B. Engineering Urgent Owner InProgress (2 teknisi Civil running)
        $civ1 = $this->empAt($eng, 0, 'civil');
        $civ2 = $this->empAt($eng, 1, 'civil');
        $created = $now->copy()->subHours(5);
        $seeded['spec_owner_eng'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $engHod->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('sipil'),
            'category' => WorkOrderCategory::Owner->value,
            'title' => 'Perapihan Plafon & Pencahayaan Koridor VIP Kedatangan Owner',
            'description' => 'Permintaan langsung manajemen/owner untuk pengecatan touch-up & penggantian downlight redup sebelum kunjungan besok.',
            'location' => 'Lantai 1 · Selasar Lobby VIP',
            'personnel_count' => 2,
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 60,
            'hod_action' => 'immediate',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => array_values(array_unique([$civ1->getKey(), $civ2->getKey()])),
            'assigned_at' => $created->copy()->addMinutes(20),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Owner, $created),
            'assignment_notes' => 'Prioritas Owner — laporkan foto before/after lengkap.',
            'released_at' => $created->copy()->addMinutes(10),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['spec_owner_eng'], $civ1, $now->copy()->subHours(3), $now->copy()->subHours(2), null);
        if ($civ2->getKey() !== $civ1->getKey()) {
            $this->insertTimeLog($dmb, $seeded['spec_owner_eng'], $civ2, $now->copy()->subHours(3), $now->copy()->subHours(2), null);
        }
        $this->insertWorkLog($dmb, $seeded['spec_owner_eng'], $civ1, [
            'work_date' => $today->toDateString(),
            'shift_label' => 'pagi',
            'entry_type' => 'progress_update',
            'duration_minutes' => 90,
            'progress_percent' => 60,
            'summary' => 'Penambalan gypsum selesai & cat dasar lapis pertama sudah diaplikasikan.',
        ]);

        // 5C. Building Service InProgress (timer paused)
        $bsStaff1 = $this->empAt($bs, 0);
        $created = $now->copy()->subDay()->setTime(10, 0);
        $seeded['spec_bs_paused'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($acc, 2)->user->getKey(),
            'target_department_id' => $bs['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'Deep Cleaning Karpet',
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Deep Cleaning & Ekstraksi Karpet Ruang Rapat Direksi',
            'description' => 'Pembersihan noda kopi dan debu karpet seluruh ruang meeting manajemen.',
            'location' => 'Lantai 3 · Ruang Rapat Direksi',
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 45,
            'hod_action' => 'immediate',
            'assigned_employees' => [$bsStaff1->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Normal, $created),
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['spec_bs_paused'], $bsStaff1, $now->copy()->subHours(3), $now->copy()->subHours(2), null, $now->copy()->subMinutes(20));

        // 5D. Overdue Engineering + Pending Extend Request (pending_team_leader)
        $gensetTech = $this->empAt($eng, 0, 'genset');
        $created = $now->copy()->subDays(9)->setTime(9, 0);
        $seeded['spec_ext_tl'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($it, 2)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Kalibrasi & Uji Beban Modul AMF Panel Genset 1250 kVA',
            'description' => 'Kalibrasi sensor tegangan dan uji sinkronisasi otomatis genset cadangan utama mall.',
            'location' => 'Basement · Power House Genset',
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 70,
            'hod_action' => 'immediate',
            'pic_leader_employee_id' => $engLeader2?->getKey(),
            'assigned_employees' => [$gensetTech->getKey()],
            'assigned_at' => $created->copy()->addHour(),
            'deadline_date' => $today->copy()->subDays(2),
            'is_escalated' => false,
            'released_at' => $created->copy()->addMinutes(30),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['spec_ext_tl'], $gensetTech, $now->copy()->subDays(5), $now->copy()->subDays(4), null);
        $this->insertAt(ExtendRequest::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['spec_ext_tl']->getKey(),
            'requested_by_user_id' => $gensetTech->user->getKey(),
            'days' => 2,
            'reason' => 'Uji beban penuh menunggu jendela pemadaman terencana tengah malam bersama PLN.',
            'status' => ExtendRequestStatus::PendingTeamLeader->value,
        ], $now->copy()->subHours(4));
        $this->recordEvent($seeded['spec_ext_tl'], $gensetTech->user, 'extend_requested', null, null, ['days' => 2], $now->copy()->subHours(4));

        // 5E. Overdue IT-CCTV + Pending Extend Request (pending_hod) + Prasyarat Hold
        $itStaff2 = $this->empAt($it, 1);
        $created = $now->copy()->subDays(8)->setTime(10, 0);
        $seeded['spec_prereq_it'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($eng, 1, 'electrical')->user->getKey(),
            'target_department_id' => $it['dept']->getKey(),
            'work_type_id' => $this->wtId('it_jaringan'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Konfigurasi Switch & IP Port BMS Ruang Chiller ke Jaringan Utama',
            'description' => 'Membuka VLAN BMS dan menyediakan 2 port switch gigabit agar sensor suhu Engineering dapat mengirim data.',
            'location' => 'Basement · Rack Switch Ruang BMS',
            'status' => WorkOrderStatus::InProgress->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
            'progress_percent' => 75,
            'hod_action' => 'immediate',
            'assigned_employees' => [$itStaff2->getKey()],
            'assigned_at' => $created->copy()->addMinutes(45),
            'deadline_date' => $today->copy()->subDay(),
            'released_at' => $created->copy()->addMinutes(20),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['spec_prereq_it'], $itStaff2, $now->copy()->subDays(3), $now->copy()->subDays(2), null);
        $this->insertAt(ExtendRequest::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['spec_prereq_it']->getKey(),
            'requested_by_user_id' => $itStaff2->user->getKey(),
            'days' => 2,
            'reason' => 'Menunggu patch firmware switch distribusi sebelum port trunking BMS diaktifkan.',
            'status' => ExtendRequestStatus::PendingHod->value,
            'team_leader_user_id' => $engLeader1?->user?->getKey() ?? $itHod->getKey(),
            'team_leader_approved_at' => $now->copy()->subHours(5),
        ], $now->copy()->subHours(8));

        // 5F. Revision (Marketing)
        $mktStaff = $this->empAt($mkt, 0);
        $created = $now->copy()->subDays(4)->setTime(11, 0);
        $seeded['spec_revision'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 3)->user->getKey(),
            'target_department_id' => $mkt['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'Signage & Wayfinding Tenant',
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Pembaruan Peta Direktori Digital & Stiker Wayfinding Lantai 2',
            'description' => 'Update 5 tenant baru pada direktori digital lantai 2 serta stiker petunjuk arah eskalator.',
            'location' => 'Lantai 2 · Titik Direktori Tengah',
            'status' => WorkOrderStatus::Revision->value,
            'status_tiket' => null,
            'status_pekerjaan' => WorkOrderJobStatus::Revision->value,
            'progress_percent' => 85,
            'hod_action' => 'immediate',
            'hod_notes' => 'Revisi ukuran font nama tenant di totem Lantai 2 agar terbaca dari jarak 5 meter dan unggah foto hasil ulang.',
            'assigned_employees' => [$mktStaff->getKey()],
            'assigned_at' => $created->copy()->addHour(),
            'deadline_date' => $today->copy()->addDays(2),
            'result_notes' => 'Stiker wayfinding dan file layout awal sudah terpasang.',
            'released_at' => $created->copy()->addMinutes(20),
        ], $created);
        $this->recordEvent($seeded['spec_revision'], $mktHod, 'rejected', WorkOrderStatus::PendingVerify, WorkOrderStatus::Revision, ['notes' => $seeded['spec_revision']->hod_notes], $now->copy()->subHours(5));

        // ── GROUP 6: Kendala / Tertunda (on_hold, 3 WOs) ──────────────────────────────────
        $hvacTech = $this->empAt($eng, 0, 'hvac');
        $created = $now->copy()->subDays(4)->setTime(9, 30);
        $seeded['hold_purchasing'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 0)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Penggantian Motor Fan AHU Lantai 2 Sektor Fashion',
            'description' => 'Bearing motor fan pecah dan gulungan terbakar sehingga aliran udara dingin ke 8 tenant fashion terhenti.',
            'location' => 'Lantai 2 · Ruang AHU 2B',
            'status' => WorkOrderStatus::OnHold->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::OnHold->value,
            'progress_percent' => 35,
            'on_hold_at' => $now->copy()->subDays(2),
            'on_hold_previous_status' => WorkOrderStatus::InProgress->value,
            'total_hold_minutes' => 0,
            'hod_action' => 'immediate',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => [$hvacTech->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $today->copy()->addDays(3),
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['hold_purchasing'], $hvacTech, $created->copy()->addHour(), null, null);
        $this->insertAt(WorkOrderHold::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['hold_purchasing']->getKey(),
            'created_by_user_id' => $hvacTech->user->getKey(),
            'category' => WorkOrderHoldCategory::WaitingMaterial->value,
            'reason' => 'Menunggu kedatangan sparepart motor fan 3-phase dari vendor rekanan Purchasing.',
            'material_name' => 'Motor Fan 3-Phase 2.2 kW 1450 RPM',
            'material_qty' => '2 unit',
            'pr_po_number' => 'PR-DMB-2026-0418 / PO-0192',
            'vendor_name' => 'CV Teknik Jaya Banua',
            'notified_department_id' => $pur['dept']->getKey(),
            'eta_date' => $today->copy()->addDays(4),
            'started_at' => $now->copy()->subDays(2),
        ], $now->copy()->subDays(2));
        $this->recordEvent($seeded['hold_purchasing'], $hvacTech->user, 'placed_on_hold', WorkOrderStatus::InProgress, WorkOrderStatus::OnHold, ['category' => 'waiting_material'], $now->copy()->subDays(2));

        $bmsTech = $this->empAt($eng, 0, 'teknisi listrik');
        $created = $now->copy()->subDays(3)->setTime(11, 0);
        $seeded['hold_prereq'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $engHod->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('electrical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Integrasi Sensor Suhu Ruang Server & Chiller ke Panel BMS',
            'description' => 'Pemasangan modul Modbus dan sinkronisasi data suhu ke dashboard Engineering.',
            'location' => 'Basement · Ruang Kontrol BMS',
            'status' => WorkOrderStatus::OnHold->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::OnHold->value,
            'progress_percent' => 30,
            'on_hold_at' => $now->copy()->subDay(),
            'on_hold_previous_status' => WorkOrderStatus::InProgress->value,
            'hod_action' => 'immediate',
            'pic_leader_employee_id' => $engLeader2?->getKey(),
            'assigned_employees' => [$bmsTech->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $today->copy()->addDays(4),
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertAt(WorkOrderHold::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['hold_prereq']->getKey(),
            'created_by_user_id' => $bmsTech->user->getKey(),
            'category' => WorkOrderHoldCategory::WaitingOtherDept->value,
            'reason' => 'Menunggu IT-CCTV menyelesaikan pembukaan VLAN & port switch jaringan BMS terlebih dahulu.',
            'notified_department_id' => $it['dept']->getKey(),
            'blocking_work_order_id' => $seeded['spec_prereq_it']->getKey(),
            'eta_date' => $today->copy()->addDays(2),
            'started_at' => $now->copy()->subDay(),
        ], $now->copy()->subDay());

        $bsStaff2 = $this->empAt($bs, 1);
        $created = $now->copy()->subDays(2)->setTime(15, 0);
        $seeded['hold_access'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 2)->user->getKey(),
            'target_department_id' => $bs['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'Poles Marmer & Kristalisasi',
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Poles Ulang & Kristalisasi Lantai Marmer Koridor Tenant Anchor',
            'description' => 'Permintaan kristalisasi lantai marmer kusam sepanjang koridor tenant anchor.',
            'location' => 'Lantai 1 · Koridor Tenant Anchor Utara',
            'status' => WorkOrderStatus::OnHold->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::OnHold->value,
            'progress_percent' => 20,
            'on_hold_at' => $now->copy()->subHours(16),
            'on_hold_previous_status' => WorkOrderStatus::Assigned->value,
            'hod_action' => 'immediate',
            'assigned_employees' => [$bsStaff2->getKey()],
            'assigned_at' => $created->copy()->addHour(),
            'deadline_date' => $today->copy()->addDays(5),
            'released_at' => $created->copy()->addMinutes(20),
        ], $created);
        $this->insertAt(WorkOrderHold::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['hold_access']->getKey(),
            'created_by_user_id' => $bsHod->getKey(),
            'category' => WorkOrderHoldCategory::WaitingAccessOther->value,
            'reason' => 'Akses area kerja hanya diperbolehkan setelah toko tutup pada akhir pekan demi kenyamanan pengunjung.',
            'eta_date' => $today->copy()->addDays(2),
            'started_at' => $now->copy()->subHours(16),
        ], $now->copy()->subHours(16));

        // ── GROUP 7: Terjadwal (scheduled + WorkPlanning, 3 WOs) ────────────────────────────
        $created = $now->copy()->subDays(2)->setTime(10, 0);
        $sched1Date = $today->copy()->addDays(3);
        $seeded['sched_1'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($bs, 3)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('electrical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Pengujian Genset Black-Start & Simulasi ATS Bulanan',
            'description' => 'Pengujian terjadwal perpindahan beban otomatis PLN ↔ Genset pada jam non-operasional.',
            'location' => 'Basement · Power House',
            'status' => WorkOrderStatus::Scheduled->value,
            'status_tiket' => WorkOrderTicketStatus::Scheduled->value,
            'hod_action' => 'schedule',
            'scheduled_date' => $sched1Date,
            'hod_notes' => 'Dilaksanakan mulai pukul 22:30 WITA.',
            'released_at' => $created->copy()->addMinutes(20),
        ], $created);
        $this->insertAt(WorkPlanning::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['sched_1']->getKey(),
            'tgl_jadwal' => $sched1Date,
            'jam_mulai' => '22:30:00',
            'jam_selesai' => '01:30:00',
            'jenis_pekerjaan' => 'Electrical · Uji ATS',
            'lama_pekerjaan_hari' => 1,
            'budget' => 750000,
            'status_jadwal' => WorkPlanning::STATUS_PLANNED,
            'catatan' => 'Koordinasi terlebih dahulu dengan pos Security malam.',
        ], $created->copy()->addHour());

        $sched2Date = $today->copy()->addDays(5);
        $seeded['sched_2'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($hrd, 1)->user->getKey(),
            'target_department_id' => $bs['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'Pest Control Terjadwal',
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Fogging & Treatment Pest Control Area Gudang & Grease Trap',
            'description' => 'Penyemprotan berkala area grease trap foodcourt dan jalur loading dock malam hari.',
            'location' => 'Lantai 3 & Basement Loading Dock',
            'status' => WorkOrderStatus::Scheduled->value,
            'status_tiket' => WorkOrderTicketStatus::Scheduled->value,
            'hod_action' => 'schedule',
            'scheduled_date' => $sched2Date,
            'released_at' => $created->copy()->addMinutes(25),
        ], $created);
        $this->insertAt(WorkPlanning::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['sched_2']->getKey(),
            'tgl_jadwal' => $sched2Date,
            'jam_mulai' => '23:00:00',
            'jam_selesai' => '02:00:00',
            'jenis_pekerjaan' => 'Pest Control Terjadwal',
            'lama_pekerjaan_hari' => 1,
            'budget' => 1250000,
            'status_jadwal' => WorkPlanning::STATUS_PLANNED,
        ], $created->copy()->addHour());

        $sched3Orig = $today->copy()->addDays(2);
        $sched3Prop = $today->copy()->addDays(6);
        $seeded['sched_extend'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($tnc, 1)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('transportasi'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Preventive Maintenance Lift Pengunjung Lift-01 & Lift-02 (Vendor)',
            'description' => 'Servis besar tali baja, sensor pintu, dan rem darurat bersama teknisi prinsipal vendor lift.',
            'location' => 'Lobby Utama · Shaft Lift 01–02',
            'status' => WorkOrderStatus::Scheduled->value,
            'status_tiket' => WorkOrderTicketStatus::Scheduled->value,
            'hod_action' => 'schedule',
            'scheduled_date' => $sched3Orig,
            'released_at' => $created->copy()->addMinutes(15),
        ], $created->copy()->subDay());
        $this->insertAt(WorkPlanning::class, [
            'tenant_id' => $dmb->getKey(),
            'work_order_id' => $seeded['sched_extend']->getKey(),
            'tgl_jadwal' => $sched3Orig,
            'original_tgl_jadwal' => $sched3Orig,
            'proposed_tgl_jadwal' => $sched3Prop,
            'jam_mulai' => '22:00:00',
            'jam_selesai' => '04:00:00',
            'jenis_pekerjaan' => 'Transportasi Vertikal',
            'lama_pekerjaan_hari' => 1,
            'budget' => 4500000,
            'status_jadwal' => WorkPlanning::STATUS_PENDING,
            'extend_reason' => 'Tim ahli vendor prinsipal menggeser jadwal kunjungan ke pekan depan karena alat kalibrasi masih tertahan pengiriman.',
            'extend_requested_by' => $engHod->getKey(),
            'extend_requested_at' => $now->copy()->subHours(3),
        ], $created->copy()->subDay());
        $this->recordEvent($seeded['sched_extend'], $engHod, 'schedule_extend_requested', null, null, ['proposed_tgl_jadwal' => $sched3Prop->toDateString()], $now->copy()->subHours(3));

        // ── GROUP 8: Menunggu Verifikasi HOD (pending_verify, 3 WOs) ───────────────────────
        $acTech2 = $this->empAt($eng, 1, 'teknisi ac');
        $created = $now->copy()->subDays(3)->setTime(8, 30);
        $seeded['verify_eng'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($mkt, 4)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Penggantian Fan Belt & Kalibrasi Thermostat AHU Lantai 1 Barat',
            'description' => 'Bunyi selip pada belt AHU serta pembacaan thermostat ruangan tidak akurat.',
            'location' => 'Lantai 1 · Ruang AHU 1A',
            'status' => WorkOrderStatus::PendingVerify->value,
            'status_tiket' => null,
            'status_pekerjaan' => WorkOrderJobStatus::PendingVerify->value,
            'progress_percent' => 100,
            'hod_action' => 'immediate',
            'pic_leader_employee_id' => $engLeader1?->getKey(),
            'assigned_employees' => array_values(array_unique([$acTech1->getKey(), $acTech2->getKey()])),
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $today->copy()->addDays(2),
            'result_notes' => '2 buah v-belt baru terpasang, tension pulley disesuaikan, dan sensor thermostat sudah dikalibrasi (suhu stabil 22.5°C).',
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['verify_eng'], $acTech2, $created->copy()->addHour(), $created->copy()->addHours(2), $now->copy()->subHours(2));
        $this->insertWorkLog($dmb, $seeded['verify_eng'], $acTech1, [
            'work_date' => $today->copy()->subDay()->toDateString(),
            'shift_label' => 'pagi',
            'entry_type' => 'shift_done',
            'started_at' => $created->copy()->addHours(2),
            'ended_at' => $created->copy()->addHours(5),
            'duration_minutes' => 180,
            'progress_percent' => 60,
            'summary' => 'Pembongkaran cover belt & pengukuran ulang ukuran v-belt.',
        ]);
        $this->insertWorkLog($dmb, $seeded['verify_eng'], $acTech2, [
            'work_date' => $today->toDateString(),
            'shift_label' => 'siang',
            'entry_type' => 'final_submit',
            'started_at' => $now->copy()->subHours(4),
            'ended_at' => $now->copy()->subHours(2),
            'duration_minutes' => 120,
            'progress_percent' => 100,
            'summary' => $seeded['verify_eng']->result_notes,
        ]);

        $created = $now->copy()->subDays(2)->setTime(13, 0);
        $seeded['verify_it'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($acc, 3)->user->getKey(),
            'target_department_id' => $it['dept']->getKey(),
            'work_type_id' => $this->wtId('it_jaringan'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Perbaikan Printer Kasir Finance & Konfigurasi Backup Otomatis',
            'description' => 'Printer dot-matrix sering macet kertas dan folder shared kasir perlu sinkronisasi harian.',
            'location' => 'Lantai 3 · Ruang Finance',
            'status' => WorkOrderStatus::PendingVerify->value,
            'status_pekerjaan' => WorkOrderJobStatus::PendingVerify->value,
            'progress_percent' => 100,
            'hod_action' => 'immediate',
            'assigned_employees' => [$itStaff1->getKey()],
            'assigned_at' => $created->copy()->addMinutes(20),
            'deadline_date' => $today->copy()->addDays(2),
            'result_notes' => 'Roller penarik kertas dibersihkan dan driver diperbarui. Skrip backup harian ke NAS sudah dites berhasil.',
            'released_at' => $created->copy()->addMinutes(10),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['verify_it'], $itStaff1, $created->copy()->addMinutes(30), $created->copy()->addMinutes(40), $now->copy()->subHours(3));

        $created = $now->copy()->subDays(2)->setTime(9, 0);
        $seeded['verify_bs'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($hrd, 0)->user->getKey(),
            'target_department_id' => $bs['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'Pengendalian Bau & Sanitasi',
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Sterilisasi & Pengurasan Grease Trap Area Kantin Karyawan',
            'description' => 'Timbul aroma kurang sedap di selasar ruang makan karyawan akibat lemak menumpuk.',
            'location' => 'Basement · Kantin Karyawan',
            'status' => WorkOrderStatus::PendingVerify->value,
            'status_pekerjaan' => WorkOrderJobStatus::PendingVerify->value,
            'progress_percent' => 100,
            'hod_action' => 'immediate',
            'assigned_employees' => [$bsStaff1->getKey()],
            'assigned_at' => $created->copy()->addMinutes(30),
            'deadline_date' => $today->copy()->addDays(3),
            'result_notes' => 'Grease trap dikuras bersih, bio-enzim pengurai lemak diaplikasikan, dan bau sudah hilang.',
            'released_at' => $created->copy()->addMinutes(15),
        ], $created);
        $this->insertTimeLog($dmb, $seeded['verify_bs'], $bsStaff1, $created->copy()->addHour(), $created->copy()->addMinutes(70), $now->copy()->subHours(4));

        // ── GROUP 9: Arsip Selesai & WorkData (8 WOs tersebar 25 hari, 5 Finalized + 3 Pending) ─
        $closedSpecs = [
            ['dept' => $eng, 'hod' => $engHod, 'wt' => 'mechanical', 'cat' => WorkOrderCategory::Normal, 'days_ago' => 24, 'finalized' => true, 'hold_h' => 4.5, 'man_h' => 5.5, 'title' => 'Penggantian Bearing Pompa Sirkulasi Chiller #1', 'multi_shift' => true],
            ['dept' => $it, 'hod' => $itHod, 'wt' => 'it_jaringan', 'cat' => WorkOrderCategory::Normal, 'days_ago' => 19, 'finalized' => true, 'hold_h' => 0.0, 'man_h' => 2.5, 'title' => 'Penggantian Switch PoE CCTV Koridor Parkir P1', 'multi_shift' => false],
            ['dept' => $eng, 'hod' => $engHod, 'wt' => 'electrical', 'cat' => WorkOrderCategory::Accident, 'days_ago' => 15, 'finalized' => true, 'hold_h' => 0.0, 'man_h' => 3.0, 'title' => 'Perbaikan Panel Penerangan Taman Outdoor & Gate Masuk', 'multi_shift' => false],
            ['dept' => $bs, 'hod' => $bsHod, 'wt' => 'lain_lain', 'cat' => WorkOrderCategory::Normal, 'days_ago' => 11, 'finalized' => true, 'hold_h' => 1.5, 'man_h' => 4.0, 'title' => 'Perawatan Kaca Void & Railling Stainless Atrium Lt. 1–3', 'multi_shift' => false],
            ['dept' => $hrd, 'hod' => $hrdHod, 'wt' => 'sipil', 'cat' => WorkOrderCategory::Normal, 'days_ago' => 7, 'finalized' => true, 'hold_h' => 0.0, 'man_h' => 2.0, 'title' => 'Penataan Meja Kerja & Rak Arsip Karyawan Baru HRD', 'multi_shift' => false],
            ['dept' => $eng, 'hod' => $engHod, 'wt' => 'plumbing', 'cat' => WorkOrderCategory::Normal, 'days_ago' => 5, 'finalized' => false, 'hold_h' => 0.0, 'man_h' => 3.5, 'title' => 'Pembersihan Strainer & Flushing Pipa Hydrant Wing Selatan', 'multi_shift' => true],
            ['dept' => $it, 'hod' => $itHod, 'wt' => 'it_jaringan', 'cat' => WorkOrderCategory::Owner, 'days_ago' => 3, 'finalized' => false, 'hold_h' => 0.0, 'man_h' => 1.75, 'title' => 'Setup Perangkat Video Conference Ruang Manajemen Lt. 3', 'multi_shift' => false],
            ['dept' => $mkt, 'hod' => $mktHod, 'wt' => 'lain_lain', 'cat' => WorkOrderCategory::Normal, 'days_ago' => 1, 'finalized' => false, 'hold_h' => 0.0, 'man_h' => 2.5, 'title' => 'Instalasi Backdrop & Lighting Panggung Event Bulanan', 'multi_shift' => false],
        ];

        foreach ($closedSpecs as $i => $spec) {
            $dEntry = $spec['dept'];
            $closedAt = $now->copy()->subDays($spec['days_ago'])->setTime(16, 0);
            $startedAt = $closedAt->copy()->subHours((int) max(2, ceil($spec['man_h'] + $spec['hold_h'])));
            $createdAt = $startedAt->copy()->subHours(2);

            $w1 = $this->empAt($dEntry, $i);
            $workers = [$w1];
            if ($spec['multi_shift']) {
                $w2 = $this->empAt($dEntry, $i + 1);
                if ($w2->getKey() !== $w1->getKey()) {
                    $workers[] = $w2;
                }
            }
            $workerIds = collect($workers)->pluck('id')->all();

            $closedWo = $this->createWo($dmb, $dmb, [
                'requester_user_id' => $this->empAt($acc, $i % 4)->user->getKey(),
                'target_department_id' => $dEntry['dept']->getKey(),
                'work_type_id' => $this->wtId($spec['wt']),
                'damage_type' => $spec['wt'] === 'lain_lain' ? 'Operasional & Penataan Event' : null,
                'category' => $spec['cat']->value,
                'title' => $spec['title'],
                'description' => 'Pekerjaan selesai tuntas dan telah diverifikasi pimpinan departemen terkait.',
                'location' => 'Duta Mall Banjarmasin · Zona '.($i + 1),
                'status' => WorkOrderStatus::Closed->value,
                'status_tiket' => WorkOrderTicketStatus::Closed->value,
                'progress_percent' => 100,
                'total_hold_minutes' => (int) round($spec['hold_h'] * 60),
                'hod_action' => 'immediate',
                'assigned_employees' => $workerIds,
                'assigned_at' => $startedAt,
                'deadline_date' => $this->deadline->calculate($spec['cat'], $startedAt),
                'result_notes' => 'Seluruh komponen telah diuji fungsi dan berjalan normal sesuai standar operasional.',
                'released_at' => $createdAt->copy()->addMinutes(15),
            ], $createdAt, $closedAt);

            $netLead = round($spec['man_h'] + 0.5, 2);
            $wd = $this->insertAt(WorkData::class, [
                'tenant_id' => $dmb->getKey(),
                'work_order_id' => $closedWo->getKey(),
                'no_kerja' => $closedWo->nomor_wo,
                'department_id' => $dEntry['dept']->getKey(),
                'status_pekerjaan' => 'selesai',
                'tgl_mulai_aktual' => $startedAt->toDateString(),
                'tgl_selesai_aktual' => $closedAt->toDateString(),
                'jam_pengerjaan' => $netLead,
                'active_man_hours' => $spec['man_h'],
                'on_hold_hours' => $spec['hold_h'],
                'net_lead_hours' => $netLead,
                'gambar_sebelum' => [],
                'gambar_sesudah' => [],
                'pic_lead_user_id' => $spec['hod']->getKey(),
                'prediksi_penyebab' => $spec['finalized'] ? 'Keausan komponen akibat beban operasi kontinyu harian.' : null,
                'tindakan' => $spec['finalized'] ? 'Penggantian suku cadang standar pabrikan & kalibrasi ulang.' : null,
                'hasil_kesimpulan' => $spec['finalized'] ? 'Sistem kembali bekerja optimal dengan parameter normal.' : null,
                'saran_solusi' => $spec['finalized'] ? 'Jadwalkan inspeksi preventif rutin setiap 3 bulan sekali.' : null,
                'finalized_at' => $spec['finalized'] ? $closedAt->copy()->addHours(2) : null,
            ], $closedAt, $closedAt);

            foreach ($workers as $worker) {
                $this->insertAt(WorkDataPekerja::class, [
                    'tenant_id' => $dmb->getKey(),
                    'work_data_id' => $wd->getKey(),
                    'employee_id' => $worker->getKey(),
                    'nama_employee' => $worker->nama_employee,
                    'role_pekerja' => 'pelaksana',
                ], $closedAt);
            }

            $seeded['closed_'.$i] = $closedWo;
        }

        // ── GROUP 10: Tata Kelola Khusus (merged, cancelled, auto-split child) ─────────────
        $created = $now->copy()->subHours(12);
        $seeded['merged_dupe'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($acc, 2)->user->getKey(),
            'target_department_id' => $eng['dept']->getKey(),
            'work_type_id' => $this->wtId('mechanical'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'AC Lobby Atrium Utama Panas & Angin Kecil (Laporan Duplikat)',
            'description' => 'Keluhan serupa dari meja informasi lobby — suara blower tidak kencang.',
            'location' => 'Ground Floor · Lobby Atrium',
            'status' => WorkOrderStatus::Merged->value,
            'status_tiket' => WorkOrderTicketStatus::Merged->value,
            'merged_into_work_order_id' => $seeded['pool_unclaimed_ac']->getKey(),
            'merged_at' => $now->copy()->subHours(3),
            'merged_by_user_id' => $engHod->getKey(),
            'merge_notes' => 'Keluhan identik di area FCU Atrium Utama — digabung ke WO Induk agar ditangani dalam 1 jadwal.',
            'released_at' => $created->copy()->addMinutes(15),
        ], $created, $now->copy()->subHours(3));
        $this->recordEvent($seeded['merged_dupe'], $engHod, 'merged_into', WorkOrderStatus::WaitingHod, WorkOrderStatus::Merged, [
            'target_nomor_wo' => $seeded['pool_unclaimed_ac']->nomor_wo,
            'notes' => $seeded['merged_dupe']->merge_notes,
        ], $now->copy()->subHours(3));

        $created = $now->copy()->subDays(3)->setTime(14, 0);
        $seeded['cancelled'] = $this->createWo($dmb, $dmb, [
            'requester_user_id' => $this->empAt($mkt, 4)->user->getKey(),
            'target_department_id' => $it['dept']->getKey(),
            'work_type_id' => $this->wtId('it_jaringan'),
            'category' => WorkOrderCategory::Normal->value,
            'title' => 'Sewa & Pemasangan Proyektor Tambahan di Hall C (Dibatalkan)',
            'description' => 'Pengadaan sementara untuk talkshow tenant yang kemudian dibatalkan oleh penyewa.',
            'location' => 'Lantai 2 · Exhibition Hall C',
            'status' => WorkOrderStatus::Cancelled->value,
            'status_tiket' => WorkOrderTicketStatus::Cancelled->value,
            'released_at' => null,
        ], $created, $created->copy()->addHours(4));
        $this->recordEvent($seeded['cancelled'], $mktHod, 'cancelled', WorkOrderStatus::PendingDeptApproval, WorkOrderStatus::Cancelled, [
            'reason' => 'Acara talkshow tenant dijadwalkan ulang oleh EO sehingga fasilitas tidak diperlukan.',
        ], $created->copy()->addHours(4));

        // Child split WO linked to spec_owner_eng (Engineering Induk → Building Service Anak)
        $created = $now->copy()->subHours(4);
        $seeded['split_child'] = $this->createWo($dmb, $dmb, [
            'parent_work_order_id' => $seeded['spec_owner_eng']->getKey(),
            'requester_user_id' => $engHod->getKey(),
            'target_department_id' => $bs['dept']->getKey(),
            'work_type_id' => $this->wtId('lain_lain'),
            'damage_type' => 'General Cleaning Pasca Perbaikan',
            'category' => WorkOrderCategory::Owner->value,
            'title' => 'Perapihan Plafon & Pencahayaan Koridor VIP Kedatangan Owner',
            'description' => "Pembersihan debu plafon, poles kaca pintu VIP, dan pewangi selasar segera setelah pengecatan Engineering rampung.\n\n[Catatan Atasan untuk unit ini]: Koordinasi dengan Leader Engineering agar bersih sebelum jam 17:00.",
            'location' => 'Lantai 1 · Selasar Lobby VIP',
            'status' => WorkOrderStatus::Assigned->value,
            'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
            'status_pekerjaan' => WorkOrderJobStatus::Assigned->value,
            'hod_action' => 'immediate',
            'assigned_employees' => [$bsStaff2->getKey()],
            'assigned_at' => $created->copy()->addMinutes(20),
            'deadline_date' => $this->deadline->calculate(WorkOrderCategory::Owner, $created),
            'released_at' => $created,
        ], $created);
        $this->recordEvent($seeded['split_child'], $engHod, 'split_created', WorkOrderStatus::PendingDeptApproval, WorkOrderStatus::WaitingHod, [
            'parent_nomor_wo' => $seeded['spec_owner_eng']->nomor_wo,
        ], $created);

        // ── GROUP 11: Lintas Cabang / Cross-Branch (dmb <-> dmp / bm) ───────────────────────
        if ($dmp !== null && $dmpDir !== null && $dmpDir !== []) {
            $dmpIt = $this->pickDept($dmpDir, ['it']);
            $dmpStaff1 = $this->empAt($dmpIt, 0);

            $created = $now->copy()->subHours(7);
            $seeded['cross_out_dmp_wait'] = $this->createWo($dmb, $dmp, [
                'requester_user_id' => $this->empAt($it, 0)->user->getKey(),
                'target_department_id' => $dmpIt['dept']->getKey(),
                'work_type_id' => $this->wtId('it_jaringan'),
                'category' => WorkOrderCategory::Normal->value,
                'title' => '[Lintas Cabang] Audit Keamanan Mikrotik & Backup Config NVR Palangkaraya',
                'description' => 'Permintaan tim IT pusat DMB agar cabang DMP melakukan audit aturan firewall VPN site-to-site.',
                'location' => 'Duta Mall Palangkaraya · Ruang Server IT',
                'status' => WorkOrderStatus::WaitingHod->value,
                'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
                'released_at' => $created->copy()->addMinutes(20),
            ], $created);

            $created = $now->copy()->subDays(2)->setTime(10, 0);
            $seeded['cross_out_dmp_prog'] = $this->createWo($dmb, $dmp, [
                'requester_user_id' => $this->empAt($acc, 0)->user->getKey(),
                'target_department_id' => $dmpIt['dept']->getKey(),
                'work_type_id' => $this->wtId('it_jaringan'),
                'category' => WorkOrderCategory::Normal->value,
                'title' => '[Lintas Cabang] Penyelarasan Koneksi Printer Kasir Sistem Terpusat DMP',
                'description' => 'Sinkronisasi antrean cetak laporan keuangan harian cabang Palangkaraya ke server DMB.',
                'location' => 'Duta Mall Palangkaraya · Ruang Finance',
                'status' => WorkOrderStatus::InProgress->value,
                'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
                'status_pekerjaan' => WorkOrderJobStatus::InProgress->value,
                'progress_percent' => 50,
                'hod_action' => 'immediate',
                'assigned_employees' => [$dmpStaff1->getKey()],
                'assigned_at' => $created->copy()->addHour(),
                'deadline_date' => $today->copy()->addDays(2),
                'released_at' => $created->copy()->addMinutes(15),
            ], $created);
            $this->insertTimeLog($dmp, $seeded['cross_out_dmp_prog'], $dmpStaff1, $created->copy()->addHours(2), $created->copy()->addHours(3), null);

            $created = $now->copy()->subHours(5);
            $seeded['cross_in_from_dmp'] = $this->createWo($dmp, $dmb, [
                'requester_user_id' => $dmpStaff1->user->getKey(),
                'target_department_id' => $eng['dept']->getKey(),
                'work_type_id' => $this->wtId('mechanical'),
                'category' => WorkOrderCategory::Normal->value,
                'title' => '[Masuk DMP → DMB] Konsultasi Penggantian Kompresor Chiller Cadangan DMP',
                'description' => 'Cabang Palangkaraya meminta asistensi teknis tim Engineering Banjarmasin untuk spesifikasi kompresor pengganti.',
                'location' => 'Duta Mall Palangkaraya · Ruang Chiller',
                'status' => WorkOrderStatus::WaitingHod->value,
                'status_tiket' => WorkOrderTicketStatus::WaitingHod->value,
                'released_at' => $created->copy()->addMinutes(15),
            ], $created);
        }

        if ($bm !== null && $bmDir !== null && $bmDir !== []) {
            $bmIt = $this->pickDept($bmDir, ['it']);
            $bmStaff1 = $this->empAt($bmIt, 0);

            $created = $now->copy()->subDay()->setTime(11, 0);
            $seeded['cross_out_bm'] = $this->createWo($dmb, $bm, [
                'requester_user_id' => $this->empAt($it, 2)->user->getKey(),
                'target_department_id' => $bmIt['dept']->getKey(),
                'work_type_id' => $this->wtId('it_jaringan'),
                'category' => WorkOrderCategory::Normal->value,
                'title' => '[Lintas Cabang] Pembaruan Sertifikat VPN Tunnel Big Mall Samarinda',
                'description' => 'Rollover sertifikat TLS VPN antarcabang sebelum masa berlaku berakhir bulan ini.',
                'location' => 'Big Mall Samarinda · Ruang NOC',
                'status' => WorkOrderStatus::Assigned->value,
                'status_tiket' => WorkOrderTicketStatus::HodApproved->value,
                'status_pekerjaan' => WorkOrderJobStatus::Assigned->value,
                'hod_action' => 'immediate',
                'assigned_employees' => [$bmStaff1->getKey()],
                'assigned_at' => $created->copy()->addMinutes(30),
                'deadline_date' => $today->copy()->addDays(4),
                'released_at' => $created->copy()->addMinutes(15),
            ], $created);
        }

        return $seeded;
    }

    /**
     * @param  array<string, array<string, mixed>>  $dmbDir
     * @param  array<string, WorkOrder>  $seededWos
     * @return array{templates: int, instances: int, sample_daily: DailyWork|null}
     */
    private function seedDailyWorks(
        Tenant $dmb,
        array $dmbDir,
        array $seededWos,
        ?User $superAdmin,
        Carbon $now,
        Carbon $today,
    ): array {
        $eng = $this->pickDept($dmbDir, ['engineering']);
        $it = $this->pickDept($dmbDir, ['it-cctv', 'it']);
        $bs = $this->pickDept($dmbDir, ['building service']);
        $hrd = $this->pickDept($dmbDir, ['hrd']);
        $mkt = $this->pickDept($dmbDir, ['marketing']);

        $engCreator = $this->leaderAt($eng, 0)?->user ?? $this->adminOrHodUser($eng, $superAdmin);
        $itCreator = $this->adminOrHodUser($it, $superAdmin);
        $bsCreator = $this->adminOrHodUser($bs, $superAdmin);
        $hrdCreator = $this->adminOrHodUser($hrd, $superAdmin);
        $mktCreator = $this->adminOrHodUser($mkt, $superAdmin);

        $rosterTemplates = [
            // Engineering (4 teknisi, 7 template)
            ['emp' => $this->empAt($eng, 0, 'teknisi ac'), 'creator' => $engCreator, 'title' => 'Cek Suhu Supply & Return Chiller + AHU Lantai 1–3', 'loc' => 'Basement & Ruang AHU', 'due' => '10:00', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($eng, 0, 'teknisi ac'), 'creator' => $engCreator, 'title' => 'Catat Meteran Arus Kompresor & Drainase FCU Koridor', 'loc' => 'Ruang Mesin Chiller', 'due' => '16:00', 'photo' => false, 'verify' => true],
            ['emp' => $this->empAt($eng, 0, 'teknisi listrik'), 'creator' => $engCreator, 'title' => 'Inspeksi Panel LVMDP & Temperatur Trafo Step-Down', 'loc' => 'Basement · Power House', 'due' => '09:30', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($eng, 0, 'teknisi listrik'), 'creator' => $engCreator, 'title' => 'Patroli Penerangan Emergency Exit & Parkir Basement', 'loc' => 'Parkir B1–P2', 'due' => '17:00', 'photo' => false, 'verify' => true],
            ['emp' => $this->empAt($eng, 0, 'plumbing'), 'creator' => $engCreator, 'title' => 'Pengecekan Level Ground Water Tank & Tekanan Pompa Hydrant', 'loc' => 'Rooftop & Ruang Pompa', 'due' => '11:00', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($eng, 0, 'civil'), 'creator' => $engCreator, 'title' => 'Inspeksi Visual Keramik, Plafon & Pintu Darurat Zona Publik', 'loc' => 'Lantai 1–3 · Seluruh Wing', 'due' => '15:00', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($eng, 0, 'genset'), 'creator' => $engCreator, 'title' => 'Cek Level Solar, Oli & Tegangan Aki Standby Genset', 'loc' => 'Power House Genset', 'due' => '09:00', 'photo' => true, 'verify' => true],

            // IT-CCTV (3 staf, 5 template)
            ['emp' => $this->empAt($it, 0), 'creator' => $itCreator, 'title' => 'Monitoring Kesehatan Kamera CCTV & Status Rekaman NVR', 'loc' => 'Ruang Kontrol CCTV', 'due' => '09:30', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($it, 0), 'creator' => $itCreator, 'title' => 'Cek Koneksi Access Point Wi-Fi Pengunjung Atrium & Foodcourt', 'loc' => 'Lantai 1 & 3', 'due' => '14:00', 'photo' => false, 'verify' => true],
            ['emp' => $this->empAt($it, 1), 'creator' => $itCreator, 'title' => 'Verifikasi Log Backup Harian Database & NAS Manajemen', 'loc' => 'Ruang Server IT', 'due' => '10:30', 'photo' => false, 'verify' => true],
            ['emp' => $this->empAt($it, 1), 'creator' => $itCreator, 'title' => 'Pengecekan Gate Parkir Manless & Printer Tiket Masuk/Keluar', 'loc' => 'Pos Parkir Utama', 'due' => '16:00', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($it, 2), 'creator' => $itCreator, 'title' => 'Inspeksi Perangkat Digital Signage & Totem Direktori Mall', 'loc' => 'Atrium & Koridor Utama', 'due' => '13:00', 'photo' => true, 'verify' => true],

            // Building Service (2 staf, 3 template)
            ['emp' => $this->empAt($bs, 0), 'creator' => $bsCreator, 'title' => 'Audit Kebersihan Toilet Pengunjung & Kelengkapan Consumable', 'loc' => 'Toilet Lt. G–3', 'due' => '10:30', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($bs, 1), 'creator' => $bsCreator, 'title' => 'Patroli Kebersihan Area Loading Dock & TPS Mall', 'loc' => 'Basement Loading Dock', 'due' => '15:30', 'photo' => true, 'verify' => true],
            ['emp' => $this->empAt($bs, 0), 'creator' => $bsCreator, 'title' => 'Pembersihan Kaca Pintu Masuk Lobby Utama & VIP', 'loc' => 'Ground Floor Lobby', 'due' => '09:00', 'photo' => false, 'verify' => true],

            // HRD-GA (2 staf, 2 template)
            ['emp' => $this->empAt($hrd, 0), 'creator' => $hrdCreator, 'title' => 'Rekap Absensi Harian & Verifikasi Surat Izin/Cuti Karyawan', 'loc' => 'Kantor HRD Lt. 3', 'due' => '11:00', 'photo' => false, 'verify' => true],
            ['emp' => $this->empAt($hrd, 1), 'creator' => $hrdCreator, 'title' => 'Inspeksi Kerapihan Ruang Kerja & Ketersediaan ATK Manajemen', 'loc' => 'Kantor Manajemen Lt. 3', 'due' => '16:00', 'photo' => false, 'verify' => false],

            // Marketing (1 staf, 1 template)
            ['emp' => $this->empAt($mkt, 0), 'creator' => $mktCreator, 'title' => 'Kontrol Kesiapan Booth Atrium & Sound System Musik Mall', 'loc' => 'Ground Floor Atrium', 'due' => '10:30', 'photo' => true, 'verify' => true],
        ];

        $templateCount = 0;
        $instanceCount = 0;
        $sampleDaily = null;
        $escalatedLinked = 0;

        foreach ($rosterTemplates as $tIdx => $def) {
            /** @var Employee $emp */
            $emp = $def['emp'];
            /** @var User $creator */
            $creator = $def['creator'];

            $template = new DailyWorkTemplate([
                'employee_id' => $emp->getKey(),
                'title' => $def['title'],
                'description' => 'Tugas operasional rutin harian divisi.',
                'default_location' => $def['loc'],
                'weekdays' => [0, 1, 2, 3, 4, 5, 6],
                'due_time' => $def['due'].':00',
                'require_photo' => $def['photo'],
                'require_verification' => $def['verify'],
                'is_active' => true,
                'created_by' => $creator->getKey(),
            ]);
            $template->forceFill(['tenant_id' => $dmb->getKey()])->save();
            $templateCount++;

            // Materialize 5 hari (today - 4 s.d. today) -> 18 * 5 = 90 instance + adhoc/self_log = ~96
            for ($offset = 4; $offset >= 0; $offset--) {
                $workDate = $today->copy()->subDays($offset);
                $isToday = $offset === 0;

                if ($isToday) {
                    $status = match ($tIdx % 6) {
                        0 => DailyWork::STATUS_VERIFIED,
                        1 => DailyWork::STATUS_SUBMITTED,
                        2 => DailyWork::STATUS_SUBMITTED,
                        3 => DailyWork::STATUS_IN_PROGRESS,
                        4 => DailyWork::STATUS_REJECTED,
                        default => DailyWork::STATUS_PENDING,
                    };
                    if ($tIdx === count($rosterTemplates) - 1) {
                        $status = DailyWork::STATUS_EXCUSED;
                    }
                } else {
                    if ($offset === 2 && $tIdx === 6) {
                        $status = DailyWork::STATUS_EXCUSED;
                    } elseif (($tIdx + $offset) % 9 === 0) {
                        $status = DailyWork::STATUS_PENDING;
                    } elseif (($tIdx + $offset) % 11 === 0) {
                        $status = DailyWork::STATUS_SUBMITTED;
                    } else {
                        $status = DailyWork::STATUS_VERIFIED;
                    }
                }

                $attrs = [
                    'employee_id' => $emp->getKey(),
                    'work_date' => $workDate->toDateString(),
                    'title' => $def['title'],
                    'description' => $template->description,
                    'location' => $def['loc'],
                    'due_time' => $template->due_time,
                    'require_photo' => $def['photo'],
                    'require_verification' => $def['verify'],
                    'status' => $status,
                    'source' => DailyWork::SOURCE_TEMPLATE,
                    'template_id' => $template->getKey(),
                    'created_by' => $creator->getKey(),
                ];

                if (in_array($status, [DailyWork::STATUS_SUBMITTED, DailyWork::STATUS_VERIFIED, DailyWork::STATUS_DONE], true)) {
                    $submittedAt = $workDate->copy()->setTime(11 + ($tIdx % 5), 15);
                    $attrs['done_at'] = $submittedAt;
                    $attrs['submitted_at'] = $submittedAt;
                    $attrs['result_notes'] = 'Pemeriksaan selesai dilaksanakan, seluruh titik dalam kondisi baik dan dicatat pada buku kontrol.';
                }

                if ($status === DailyWork::STATUS_VERIFIED) {
                    $attrs['verified_by'] = $creator->getKey();
                    $attrs['verified_at'] = $workDate->copy()->setTime(16, 30);
                    $attrs['verification_notes'] = 'Sesuai SOP harian.';
                }

                if ($status === DailyWork::STATUS_REJECTED) {
                    $attrs['submitted_at'] = $now->copy()->subHours(2);
                    $attrs['rejected_by'] = $creator->getKey();
                    $attrs['rejected_at'] = $now->copy()->subHour();
                    $attrs['rejection_reason'] = 'Mohon lengkapi catatan angka temperatur & foto panel terbaru sebelum submit ulang.';
                    $attrs['rejection_count'] = 1;
                }

                if ($status === DailyWork::STATUS_EXCUSED) {
                    $attrs['excused_by'] = $creator->getKey();
                    $attrs['excused_at'] = $workDate->copy()->setTime(8, 30);
                    $attrs['excuse_reason'] = 'Cuti / Izin resmi disetujui pimpinan departemen.';
                }

                if ($isToday && $escalatedLinked === 0 && isset($seededWos['pool_unclaimed_ac']) && $tIdx === 0) {
                    $attrs['escalated_work_order_id'] = $seededWos['pool_unclaimed_ac']->getKey();
                    $attrs['escalated_at'] = $now->copy()->subHours(4);
                    $attrs['escalated_by'] = $emp->user->getKey();
                    $escalatedLinked++;
                } elseif ($isToday && $escalatedLinked === 1 && isset($seededWos['whod_eng_acc']) && $tIdx === 2) {
                    $attrs['escalated_work_order_id'] = $seededWos['whod_eng_acc']->getKey();
                    $attrs['escalated_at'] = $now->copy()->subHours(3);
                    $attrs['escalated_by'] = $emp->user->getKey();
                    $escalatedLinked++;
                }

                $dw = new DailyWork($attrs);
                $dw->forceFill(['tenant_id' => $dmb->getKey()])->save();
                $instanceCount++;

                if ($isToday && $sampleDaily === null && $status === DailyWork::STATUS_SUBMITTED) {
                    $sampleDaily = $dw;
                }
            }
        }

        // 3 Tugas Tambahan (adhoc) Hari Ini
        $adhocs = [
            ['emp' => $this->empAt($eng, 0, 'teknisi ac'), 'creator' => $engCreator, 'title' => '[Ad-hoc] Cek Kualitas Udara Ruang Tenant Klinik Kecantikan Lt. 2', 'status' => DailyWork::STATUS_PENDING],
            ['emp' => $this->empAt($it, 0), 'creator' => $itCreator, 'title' => '[Ad-hoc] Siapkan Kabel HDMI & Audio Ruang Rapat Rencana Event', 'status' => DailyWork::STATUS_SUBMITTED],
            ['emp' => $this->empAt($bs, 0), 'creator' => $bsCreator, 'title' => '[Ad-hoc] Pembersihan Tumpahan Minuman Area Atrium Panggung', 'status' => DailyWork::STATUS_VERIFIED],
        ];
        foreach ($adhocs as $a) {
            $dw = new DailyWork([
                'employee_id' => $a['emp']->getKey(),
                'work_date' => $today->toDateString(),
                'title' => $a['title'],
                'description' => 'Tugas tambahan mendadak dari pimpinan unit.',
                'require_photo' => false,
                'require_verification' => true,
                'status' => $a['status'],
                'source' => DailyWork::SOURCE_ADHOC,
                'created_by' => $a['creator']->getKey(),
                'done_at' => $a['status'] !== DailyWork::STATUS_PENDING ? $now->copy()->subHour() : null,
                'submitted_at' => $a['status'] !== DailyWork::STATUS_PENDING ? $now->copy()->subHour() : null,
                'result_notes' => $a['status'] !== DailyWork::STATUS_PENDING ? 'Sudah dilaksanakan dan area kembali aman/siap.' : null,
                'verified_by' => $a['status'] === DailyWork::STATUS_VERIFIED ? $a['creator']->getKey() : null,
                'verified_at' => $a['status'] === DailyWork::STATUS_VERIFIED ? $now->copy()->subMinutes(20) : null,
            ]);
            $dw->forceFill(['tenant_id' => $dmb->getKey()])->save();
            $instanceCount++;
        }

        // 3 Aktivitas Mandiri (self_log) Hari Ini
        $selfLogs = [
            ['emp' => $this->empAt($eng, 0, 'teknisi listrik'), 'title' => 'Pengencangan Terminal MCB Tenant B-04 atas Permintaan Teknisi Tenant', 'notes' => 'Bantu pengecekan cepat panel tenant sebelum jam buka.'],
            ['emp' => $this->empAt($it, 1), 'title' => 'Perbaikan Mouse & Pengaturan Printer Meja Informasi Ground Floor', 'notes' => 'Ganti kabel USB dan uji cetak normal.'],
            ['emp' => $this->empAt($mkt, 0), 'title' => 'Pendampingan Pengukuran Area Banner Promosi Tenant Lantai 2', 'notes' => 'Koordinasi cepat ukuran media promosi untuk minggu depan.'],
        ];
        foreach ($selfLogs as $s) {
            $dw = new DailyWork([
                'employee_id' => $s['emp']->getKey(),
                'work_date' => $today->toDateString(),
                'title' => $s['title'],
                'description' => 'Aktivitas mandiri non-template di luar tugas rutin.',
                'require_photo' => false,
                'require_verification' => false,
                'status' => DailyWork::STATUS_DONE,
                'source' => DailyWork::SOURCE_SELF_LOG,
                'created_by' => $s['emp']->user->getKey(),
                'done_at' => $now->copy()->subHours(2),
                'result_notes' => $s['notes'],
            ]);
            $dw->forceFill(['tenant_id' => $dmb->getKey()])->save();
            $instanceCount++;
        }

        return [
            'templates' => $templateCount,
            'instances' => $instanceCount,
            'sample_daily' => $sampleDaily,
        ];
    }

    /**
     * @param  array<string, array<string, mixed>>  $dmbDir
     * @param  array<string, WorkOrder>  $seededWos
     */
    private function seedNotifications(
        Tenant $dmb,
        array $dmbDir,
        array $seededWos,
        ?DailyWork $sampleDaily,
        ?User $superAdmin,
        Carbon $now,
    ): int {
        $eng = $this->pickDept($dmbDir, ['engineering']);
        $it = $this->pickDept($dmbDir, ['it-cctv', 'it']);
        $bs = $this->pickDept($dmbDir, ['building service']);
        $mkt = $this->pickDept($dmbDir, ['marketing']);
        $pur = $this->pickDept($dmbDir, ['purchasing']);

        $engHod = $this->adminOrHodUser($eng, $superAdmin);
        $itHod = $this->adminOrHodUser($it, $superAdmin);
        $bsHod = $this->adminOrHodUser($bs, $superAdmin);
        $mktHod = $this->adminOrHodUser($mkt, $superAdmin);
        $purHod = $this->adminOrHodUser($pur, $superAdmin);

        $engLeader1 = $this->leaderAt($eng, 0)?->user;
        $engLeader2 = $this->leaderAt($eng, 1)?->user;
        $engAdmin = $eng['admins']->first()?->user;

        $count = 0;

        $push = function (?User $recipient, string $type, array $data, CarbonInterface $at, ?CarbonInterface $readAt = null) use (&$count): void {
            if ($recipient === null) {
                return;
            }
            $n = $recipient->notifications()->create([
                'id' => (string) Str::uuid(),
                'type' => $type,
                'data' => $data,
            ]);
            $n->forceFill([
                'created_at' => $at,
                'updated_at' => $at,
                'read_at' => $readAt,
            ])->save();
            $count++;
        };

        $items = [
            [$engHod, 'App\\Notifications\\WorkOrderCreated', 'work_order.created', 'whod_eng_acc', 'WO urgent baru menunggu penerimaan Engineering.', 3, false],
            [$engAdmin, 'App\\Notifications\\WorkOrderCreated', 'work_order.created', 'whod_eng_norm', 'WO baru masuk ke antrean penerimaan Engineering.', 5, false],
            [$itHod, 'App\\Notifications\\WorkOrderCreated', 'work_order.created', 'whod_it', 'WO baru masuk ke unit IT-CCTV.', 7, false],
            [$bsHod, 'App\\Notifications\\WorkOrderCreated', 'work_order.created', 'whod_bs', 'WO baru masuk ke unit Building Service.', 18, true],
            [$engLeader1, 'App\\Notifications\\WorkOrderLeaderAssigned', 'work_order.leader_assigned', 'leader_dispatch_0', 'WO diteruskan kepada Anda sebagai Leader Pengawas untuk pembagian teknisi.', 4, false],
            [$engLeader2, 'App\\Notifications\\WorkOrderLeaderAssigned', 'work_order.leader_assigned', 'leader_dispatch_1', 'WO diteruskan kepada Anda sebagai Leader Pengawas untuk pembagian teknisi.', 5, false],
            [$engLeader1, 'App\\Notifications\\WorkOrderShiftHandover', 'work_order.shift_handover', 'pool_handover_1', 'Teknisi Shift Pagi selesai shift (55%) dan membutuhkan estafet Shift Siang.', 2, false],
            [$engLeader2, 'App\\Notifications\\WorkOrderShiftHandover', 'work_order.shift_handover', 'pool_handover_2', 'Teknisi Shift Siang meminta estafet malam untuk balancing panel LVMDP.', 1, false],
            [$purHod, 'App\\Notifications\\WorkOrderHoldPlaced', 'work_order.placed_on_hold', 'hold_purchasing', 'WO Engineering tertunda menunggu pengadaan Motor Fan 3-Phase (Purchasing).', 12, false],
            [$itHod, 'App\\Notifications\\WorkOrderHoldPlaced', 'work_order.placed_on_hold', 'hold_prereq', 'WO integrasi BMS tertunda menunggu penyelesaian WO prasyarat IT-CCTV.', 10, false],
            [$engHod, 'App\\Notifications\\WorkOrderSubmitted', 'work_order.submitted', 'verify_eng', 'Hasil pengerjaan WO Engineering telah diserahkan untuk verifikasi penutupan.', 2, false],
            [$itHod, 'App\\Notifications\\WorkOrderSubmitted', 'work_order.submitted', 'verify_it', 'Hasil pengerjaan WO IT-CCTV telah diserahkan untuk verifikasi penutupan.', 3, false],
            [$bsHod, 'App\\Notifications\\WorkOrderSubmitted', 'work_order.submitted', 'verify_bs', 'Hasil pengerjaan WO Building Service telah diserahkan untuk verifikasi penutupan.', 4, false],
            [$engLeader2, 'App\\Notifications\\ExtendRequestSubmitted', 'work_order.extend_requested', 'spec_ext_tl', 'Pengajuan extend deadline +2 hari menunggu persetujuan Team Leader.', 4, false],
            [$itHod, 'App\\Notifications\\ExtendRequestSubmitted', 'work_order.extend_requested', 'spec_prereq_it', 'Pengajuan extend deadline +2 hari menunggu persetujuan HOD.', 6, false],
            [$superAdmin, 'App\\Notifications\\WorkScheduleExtendRequested', 'work_planning.extend_requested', 'sched_extend', 'Pengajuan extend jadwal Vendor Lift menunggu persetujuan GM/DGM.', 3, false],
            [$itHod, 'App\\Notifications\\WorkOrderRequestSubmitted', 'work_order.request_submitted', 'pending_1', 'Pengajuan WO staf IT-CCTV menunggu persetujuan atasan.', 2, false],
            [$mktHod, 'App\\Notifications\\WorkOrderRequestSubmitted', 'work_order.request_submitted', 'pending_dupe', 'Pengajuan WO staf Marketing menunggu persetujuan atasan.', 4, false],
            [$bsHod, 'App\\Notifications\\WorkOrderRequestSubmitted', 'work_order.request_submitted', 'pending_split', 'Pengajuan WO staf Building Service menunggu persetujuan atasan.', 5, false],
            [$engHod, 'App\\Notifications\\WorkOrderLeaderAssigned', 'work_order.leader_assigned', 'pool_unclaimed_ac', 'WO dibuka ke Papan Unit (keahlian: Teknisi AC).', 4, true],
            [$engLeader1, 'App\\Notifications\\WorkOrderLeaderAssigned', 'work_order.leader_assigned', 'pool_active_join', 'Teknisi Plumbing mengambil WO dari Papan Unit dan mulai bekerja.', 1, false],
        ];

        foreach ($items as [$user, $class, $type, $woKey, $msg, $hoursAgo, $isRead]) {
            if (! isset($seededWos[$woKey])) {
                continue;
            }
            $wo = $seededWos[$woKey];
            $push($user, $class, [
                'type' => $type,
                'work_order_id' => $wo->getKey(),
                'nomor_wo' => $wo->nomor_wo,
                'title' => $wo->title,
                'message' => sprintf('%s (%s)', $msg, $wo->nomor_wo),
            ], $now->copy()->subHours($hoursAgo), $isRead ? $now->copy()->subMinutes(15) : null);
        }

        // Notifikasi langsung ke beberapa pelaksana aktif
        foreach (['spec_assigned_it', 'spec_owner_eng', 'spec_revision', 'pool_active_join'] as $key) {
            if (! isset($seededWos[$key])) {
                continue;
            }
            $wo = $seededWos[$key];
            foreach ($wo->assigned_employees ?? [] as $empId) {
                $empUser = Employee::withoutGlobalScope('tenant')->with('user')->find($empId)?->user;
                $push($empUser, 'App\\Notifications\\WorkOrderAssigned', [
                    'type' => 'work_order.assigned',
                    'work_order_id' => $wo->getKey(),
                    'nomor_wo' => $wo->nomor_wo,
                    'title' => $wo->title,
                    'message' => sprintf('Anda ditugaskan menangani WO %s: %s.', $wo->nomor_wo, $wo->title),
                ], $now->copy()->subHours(3));
            }
        }

        if ($sampleDaily !== null) {
            $push($engHod, 'App\\Notifications\\DailyWorkAssigned', [
                'type' => 'daily_work.assigned',
                'daily_work_id' => $sampleDaily->getKey(),
                'work_date' => $sampleDaily->work_date->toDateString(),
                'message' => sprintf('Laporan Daily Work "%s" telah diserahkan untuk verifikasi.', $sampleDaily->title),
            ], $now->copy()->subMinutes(45));
        }

        return $count;
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function createWo(
        Tenant $originTenant,
        Tenant $targetTenant,
        array $attributes,
        CarbonInterface $createdAt,
        ?CarbonInterface $updatedAt = null,
    ): WorkOrder {
        $workOrder = new WorkOrder($attributes);
        $workOrder->forceFill([
            'tenant_id' => $originTenant->getKey(),
            'target_tenant_id' => $targetTenant->getKey(),
            'nomor_wo' => $this->nextNomorWo($originTenant, $createdAt),
        ]);
        $workOrder->created_at = $createdAt;
        $workOrder->updated_at = $updatedAt ?? $createdAt;
        $workOrder->save();

        return $workOrder;
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function recordEvent(
        WorkOrder $workOrder,
        ?User $actor,
        string $action,
        ?WorkOrderStatus $from,
        ?WorkOrderStatus $to,
        array $meta,
        CarbonInterface $at,
    ): void {
        $event = new WorkOrderEvent([
            'work_order_id' => $workOrder->getKey(),
            'user_id' => $actor?->getKey(),
            'action' => $action,
            'from_status' => $from?->value,
            'to_status' => $to?->value,
            'meta' => $meta === [] ? null : $meta,
        ]);
        $event->forceFill([
            'tenant_id' => $workOrder->tenant_id,
        ]);
        $event->created_at = $at;
        $event->updated_at = $at;
        $event->save();
    }

    private function insertTimeLog(
        Tenant $targetTenant,
        WorkOrder $workOrder,
        Employee $employee,
        ?CarbonInterface $acceptedAt,
        ?CarbonInterface $startedAt,
        ?CarbonInterface $finishedAt,
        ?CarbonInterface $pausedAt = null,
    ): WorkTimeLog {
        $log = new WorkTimeLog([
            'work_order_id' => $workOrder->getKey(),
            'employee_id' => $employee->getKey(),
            'accepted_at' => $acceptedAt,
            'started_at' => $startedAt,
            'finished_at' => $finishedAt,
            'paused_at' => $pausedAt,
            'paused_seconds' => 0,
            'pause_log' => $pausedAt !== null ? [['paused_at' => $pausedAt->toIso8601String()]] : null,
        ]);
        $log->forceFill(['tenant_id' => $targetTenant->getKey()]);
        $log->save();

        return $log;
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function insertWorkLog(Tenant $targetTenant, WorkOrder $workOrder, Employee $employee, array $attributes): WorkOrderWorkLog
    {
        $log = new WorkOrderWorkLog(array_merge([
            'work_order_id' => $workOrder->getKey(),
            'employee_id' => $employee->getKey(),
            'user_id' => $employee->user?->getKey(),
        ], $attributes));
        $log->forceFill(['tenant_id' => $targetTenant->getKey()]);
        $log->save();

        return $log;
    }

    /**
     * @param  class-string<Model>  $model
     * @param  array<string, mixed>  $attributes
     */
    private function insertAt(string $model, array $attributes, CarbonInterface $at, ?CarbonInterface $updatedAt = null): object
    {
        $row = new $model($attributes);
        $row->created_at = $at;
        $row->updated_at = $updatedAt ?? $at;
        $row->save();

        return $row;
    }

    /**
     * @param  array<string, array<string, mixed>>  $dmbDir
     * @param  array<string, array<string, mixed>>|null  $dmpDir
     * @param  array<string, array<string, mixed>>|null  $bmDir
     * @param  array<string, WorkOrder>  $seededWos
     * @param  array{templates: int, instances: int, sample_daily: DailyWork|null}  $dwStats
     */
    private function printCheatSheet(
        Tenant $dmb,
        ?Tenant $dmp,
        ?Tenant $bm,
        array $dmbDir,
        ?array $dmpDir,
        ?array $bmDir,
        ?User $superAdmin,
        array $seededWos,
        array $dwStats,
        int $notifCount,
    ): void {
        if ($this->command === null) {
            return;
        }

        $this->command->newLine();
        $this->command->info(sprintf(
            'GateFullTestingSeeder selesai: %d Work Order | %d Daily Work Template | %d Daily Work | %d Notifikasi.',
            count($seededWos),
            $dwStats['templates'],
            $dwStats['instances'],
            $notifCount,
        ));

        $eng = $this->pickDept($dmbDir, ['engineering']);
        $it = $this->pickDept($dmbDir, ['it-cctv', 'it']);
        $bs = $this->pickDept($dmbDir, ['building service']);
        $mkt = $this->pickDept($dmbDir, ['marketing']);
        $pur = $this->pickDept($dmbDir, ['purchasing']);

        $accounts = [
            ['Super Admin (GM/Oversight)', $superAdmin?->name ?? '-', $superAdmin?->email ?? '-', $superAdmin?->nik ?? '-', 'super_admin'],
            ['HOD Engineering (Verifikasi & Pool)', $eng['hod']?->name ?? '-', $eng['hod']?->email ?? '-', $this->empForUser($eng['hod'])?->nik_employee ?? '-', 'hod'],
            ['Admin Engineering (Terima & Delegasi)', $eng['admins']->first()?->nama_employee ?? '-', $eng['admins']->first()?->user?->email ?? '-', $eng['admins']->first()?->nik_employee ?? '-', 'staf_admin_dept'],
            ['Leader Engineering #1 (Estafet & TL Extend)', $this->leaderAt($eng, 0)?->nama_employee ?? '-', $this->leaderAt($eng, 0)?->user?->email ?? '-', $this->leaderAt($eng, 0)?->nik_employee ?? '-', 'team_leader'],
            ['Leader Engineering #2', $this->leaderAt($eng, 1)?->nama_employee ?? '-', $this->leaderAt($eng, 1)?->user?->email ?? '-', $this->leaderAt($eng, 1)?->nik_employee ?? '-', 'team_leader'],
            ['Teknisi AC #1 (Punya Estafet Shift)', $this->empAt($eng, 0, 'teknisi ac')->nama_employee, $this->empAt($eng, 0, 'teknisi ac')->user?->email ?? '-', $this->empAt($eng, 0, 'teknisi ac')->nik_employee ?? '-', 'karyawan (AC)'],
            ['Teknisi AC #2 (Ambil Pool & Estafet)', $this->empAt($eng, 1, 'teknisi ac')->nama_employee, $this->empAt($eng, 1, 'teknisi ac')->user?->email ?? '-', $this->empAt($eng, 1, 'teknisi ac')->nik_employee ?? '-', 'karyawan (AC)'],
            ['Teknisi Listrik (Ambil Pool Listrik)', $this->empAt($eng, 0, 'teknisi listrik')->nama_employee, $this->empAt($eng, 0, 'teknisi listrik')->user?->email ?? '-', $this->empAt($eng, 0, 'teknisi listrik')->nik_employee ?? '-', 'karyawan (Listrik)'],
            ['HOD IT-CCTV', $it['hod']?->name ?? '-', $it['hod']?->email ?? '-', $this->empForUser($it['hod'])?->nik_employee ?? '-', 'hod'],
            ['Staf IT-CCTV (Pemohon & Pelaksana)', $this->empAt($it, 0)->nama_employee, $this->empAt($it, 0)->user?->email ?? '-', $this->empAt($it, 0)->nik_employee ?? '-', 'karyawan (IT)'],
            ['HOD Building Service', $bs['hod']?->name ?? '-', $bs['hod']?->email ?? '-', $this->empForUser($bs['hod'])?->nik_employee ?? '-', 'hod'],
            ['HOD Marketing (Approval Asal)', $mkt['hod']?->name ?? '-', $mkt['hod']?->email ?? '-', $this->empForUser($mkt['hod'])?->nik_employee ?? '-', 'hod'],
            ['HOD Purchasing (Pantau Hold Material)', $pur['hod']?->name ?? '-', $pur['hod']?->email ?? '-', $this->empForUser($pur['hod'])?->nik_employee ?? '-', 'hod'],
        ];

        if ($dmp !== null && $dmpDir !== null && $dmpDir !== []) {
            $dmpIt = $this->pickDept($dmpDir, ['it']);
            $dmpEmp = $this->empAt($dmpIt, 0);
            $accounts[] = ['Staf Cabang DMP (Lintas Cabang)', $dmpEmp->nama_employee, $dmpEmp->user?->email ?? '-', $dmpEmp->nik_employee ?? '-', 'karyawan (DMP)'];
        }

        if ($bm !== null && $bmDir !== null && $bmDir !== []) {
            $bmIt = $this->pickDept($bmDir, ['it']);
            $bmEmp = $this->empAt($bmIt, 0);
            $accounts[] = ['Staf Cabang BM (Lintas Cabang)', $bmEmp->nama_employee, $bmEmp->user?->email ?? '-', $bmEmp->nik_employee ?? '-', 'karyawan (BM)'];
        }

        $this->command->table(
            ['Persona Pengujian', 'Nama Karyawan', 'Email Login', 'NIK Login', 'Role / Posisi'],
            $accounts,
        );
    }

    private function empForUser(?User $user): ?Employee
    {
        if ($user === null || $user->employee_id === null) {
            return null;
        }

        return Employee::withoutGlobalScope('tenant')->find($user->employee_id);
    }
}
