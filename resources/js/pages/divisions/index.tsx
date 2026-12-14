import { Head, Link, router, usePage } from '@inertiajs/react';
import { ChevronRight, GitBranch, LoaderCircle, RefreshCw } from 'lucide-react';
import { useCallback, useState } from 'react';
import { show, sync } from '@/routes/divisions';
import { EmptyState } from '@/components/enterprise/empty-state';
import {
    RegisterCard,
    RegisterFooter,
    RegisterToolbar,
} from '@/components/enterprise/register-card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { useRequiredTenant } from '@/lib/tenant';
import type { InertiaConfig } from '@inertiajs/core';

type Division = {
    id: string;
    kode_division: string | null;
    nama_division: string;
    department: { nama_department: string | null } | null;
    is_direct: boolean;
};

type PageProps = {
    divisions: { data: Division[]; links?: { next: string | null } };
    last_synced_at: string | null;
};

type FlashProps = InertiaConfig['sharedPageProps'] & {
    flash?: { success?: string | null; error?: string | null };
};

/** Primary action of this page, rendered in the shell's heading band. */
function DivisionActions() {
    const tenant = useRequiredTenant('divisions.index');
    const { auth } = usePage<FlashProps>().props;
    const [syncing, setSyncing] = useState(false);

    const runSync = useCallback(() => {
        if (syncing) return;
        setSyncing(true);
        router.post(
            sync({ tenant }),
            {},
            {
                preserveScroll: true,
                onFinish: () => setSyncing(false),
            },
        );
    }, [tenant, syncing]);

    if (!auth?.can?.['division.update']) {
        return null;
    }

    return (
        <div className="flex items-center gap-2">
            <Button
                onClick={runSync}
                disabled={syncing}
                variant="outline"
                size="sm"
                className="h-8.5 gap-1.5"
            >
                {syncing ? (
                    <>
                        <LoaderCircle
                            aria-hidden
                            className="animate-spin"
                        />
                        Sinkronisasi…
                    </>
                ) : (
                    <>
                        <RefreshCw aria-hidden className="size-4" />
                        Sync Divisi
                    </>
                )}
            </Button>
        </div>
    );
}

DivisionActions.displayName = 'DivisionActions';

Divisions.layout = {
    breadcrumbs: [{ title: 'Data Master' }, { title: 'Divisi' }],
    title: 'Divisi',
    description: 'Daftar divisi perusahaan dalam cabang aktif (hanya sync)',
    actions: DivisionActions,
};

export default function Divisions(props: PageProps) {
    const { divisions, last_synced_at } = props;
    const tenant = useRequiredTenant('divisions.index');
    const { flash } = usePage<FlashProps>().props;
    const lastSyncedLabel = last_synced_at
        ? new Date(last_synced_at).toLocaleString('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
          })
        : null;

    return (
        <>
            <Head title="Divisi" />

            <div className="space-y-5">
                {flash?.success && (
                    <Alert role="status">
                        <AlertDescription>{flash.success}</AlertDescription>
                    </Alert>
                )}

                {flash?.error && (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{flash.error}</AlertDescription>
                    </Alert>
                )}

                <RegisterCard>
                    <RegisterToolbar>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                            <span className="font-medium text-ink">
                                {divisions.data.length} divisi
                            </span>
                            {lastSyncedLabel && (
                                <>
                                    <span aria-hidden="true" className="text-border-strong">
                                        ·
                                    </span>
                                    <span>Tersinkron: {lastSyncedLabel}</span>
                                </>
                            )}
                        </div>
                    </RegisterToolbar>

                    {divisions.data.length === 0 ? (
                        <EmptyState
                            icon={GitBranch}
                            title="Belum ada divisi"
                            description='Klik "Sync Divisi" untuk menarik data divisi dari OptiGate.'
                        />
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-5">Kode</TableHead>
                                    <TableHead>Nama Divisi</TableHead>
                                    <TableHead>Department Induk</TableHead>
                                    <TableHead className="w-9 pr-4 text-right">
                                        <span className="sr-only">Detail</span>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {divisions.data.map((division) => {
                                    const detailUrl = show({
                                        tenant,
                                        division: division.id,
                                    }).url;

                                    return (
                                        <TableRow
                                            key={division.id}
                                            href={detailUrl}
                                        >
                                            <TableCell className="pl-5 font-mono text-sm">
                                                {division.kode_division ?? '…'}
                                            </TableCell>
                                            <TableCell className="font-semibold">
                                                <Link
                                                    href={detailUrl}
                                                    className="group-hover/row:text-brand hover:underline"
                                                >
                                                    {division.nama_division}
                                                </Link>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">
                                                {division.department
                                                    ?.nama_department ??
                                                    (division.is_direct
                                                        ? 'Direct (GM)'
                                                        : 'Belum dipetakan')}
                                            </TableCell>
                                            <TableCell className="w-9 pr-4 text-right">
                                                <ChevronRight
                                                    aria-hidden="true"
                                                    className="ml-auto size-4 text-ink-subtle/60 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-brand"
                                                />
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    )}

                    {typeof divisions.links?.next === 'string' && (
                        <RegisterFooter>
                            <span className="text-xs text-ink-muted">
                                Menampilkan {divisions.data.length} divisi pada halaman ini
                            </span>
                            <Button asChild variant="outline" size="sm" className="h-8">
                                <Link href={divisions.links.next}>Selanjutnya</Link>
                            </Button>
                        </RegisterFooter>
                    )}
                </RegisterCard>
            </div>
        </>
    );
}

