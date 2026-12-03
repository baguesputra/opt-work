<?php

namespace App\Services\Gate;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

class GateClient
{
    protected const PER_PAGE = 100;

    protected const MAX_PAGES = 200;

    public function isConfigured(): bool
    {
        return filled($this->baseUrl()) && filled($this->token());
    }

    public function baseUrl(): string
    {
        return rtrim((string) (config('services.gate.base_url') ?: config('services.optigate_portal.url', '')), '/');
    }

    public function token(): ?string
    {
        $token = config('services.gate.token') ?: config('services.optigate_portal.token');

        return filled($token) ? (string) $token : null;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function fetchCompanies(): array
    {
        return $this->fetchPaginated('/api/companies', ['paginate' => 'true', 'per_page' => self::PER_PAGE], 'perusahaan');
    }

    /**
     * @return array<string, mixed>
     */
    public function fetchCompanyTree(int|string $companyId): array
    {
        $json = $this->requestJson("/api/companies/{$companyId}/tree", [], 'tree');

        $data = $json['data'] ?? $json;

        return is_array($data) ? $data : [];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function fetchDepartments(int|string $companyId): array
    {
        return $this->fetchPaginated(
            "/api/companies/{$companyId}/departments",
            ['paginate' => 'true', 'per_page' => self::PER_PAGE, 'with' => 'hod,manager'],
            'departemen',
        );
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function fetchDivisions(int|string $companyId): array
    {
        return $this->fetchPaginated(
            "/api/companies/{$companyId}/divisions",
            ['paginate' => 'true', 'per_page' => self::PER_PAGE],
            'divisi',
        );
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function fetchPositions(int|string $companyId): array
    {
        return $this->fetchPaginated(
            "/api/companies/{$companyId}/positions",
            ['paginate' => 'true', 'per_page' => self::PER_PAGE],
            'jabatan',
        );
    }

    /**
     * @param  array<string, mixed>  $filter
     * @return array<int, array<string, mixed>>
     */
    public function fetchUsers(array $filter = [], ?float $timeout = null): array
    {
        $query = array_merge(
            ['paginate' => 'true', 'per_page' => self::PER_PAGE],
            $filter,
        );

        return $this->fetchPaginated('/api/users', $query, 'karyawan', $timeout);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findUserByEmail(string $email, ?float $timeout = null): ?array
    {
        $needle = trim($email);
        if ($needle === '') {
            return null;
        }

        $strategies = [
            ['email' => $needle, 'per_page' => 10, 'with' => 'position.department,position.division'],
            ['q' => $needle, 'per_page' => 10, 'with' => 'position.department,position.division'],
        ];

        foreach ($strategies as $query) {
            try {
                $rows = $this->fetchPaginated('/api/users', $query, 'cari karyawan', $timeout, maxPages: 2);
            } catch (\Throwable $e) {
                report($e);

                return null;
            }

            foreach ($rows as $row) {
                if (is_array($row) && strcasecmp(trim((string) ($row['email'] ?? '')), $needle) === 0) {
                    return $row;
                }
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $query
     * @return array<int, array<string, mixed>>
     */
    private function fetchPaginated(
        string $path,
        array $query,
        string $jenis,
        ?float $timeout = null,
        int $maxPages = self::MAX_PAGES,
    ): array {
        $query = array_filter($query, fn ($v) => $v !== null && $v !== '');
        $page = 1;
        $collected = [];
        $hasMore = true;

        while ($hasMore && $page <= $maxPages) {
            $pageQuery = $page > 1 ? array_merge($query, ['page' => $page]) : $query;
            $json = $this->requestJson($path, $pageQuery, $jenis, $timeout);

            [$rows, $hasMore] = $this->extractPage($json, $page);

            foreach ($rows as $row) {
                if (is_array($row)) {
                    $collected[] = $row;
                }
            }

            $page++;
        }

        return $collected;
    }

    /**
     * @param  array<string, mixed>  $query
     * @return array<string, mixed>
     */
    private function requestJson(string $path, array $query, string $jenis, ?float $timeout = null): array
    {
        $baseUrl = $this->baseUrl();
        $token = $this->token();

        if ($baseUrl === '' || $token === null) {
            Log::warning('GATE gagal', ['jenis' => $jenis, 'path' => $path, 'error' => 'GATE_BASE_URL/GATE_TOKEN belum lengkap']);
            throw new RuntimeException('Konfigurasi OptiGate belum lengkap. Periksa GATE_BASE_URL dan GATE_TOKEN di .env.');
        }

        $maxAttempts = 3;

        for ($attempt = 1; ; $attempt++) {
            try {
                /** @var Response $response */
                $response = Http::baseUrl($baseUrl)
                    ->withToken($token)
                    ->timeout($timeout ?? (float) config('services.gate.timeout', 15))
                    ->withOptions(['verify' => $this->resolveVerifyOption()])
                    ->acceptJson()
                    ->get($path, $query);
            } catch (ConnectionException $exception) {
                if ($attempt >= $maxAttempts) {
                    Log::warning('GATE gagal koneksi', ['jenis' => $jenis, 'path' => $path, 'error' => $exception->getMessage()]);
                    throw new RuntimeException("Gagal terhubung ke OptiGate ({$jenis}): ".$exception->getMessage(), 0, $exception);
                }

                usleep(400_000 * $attempt);

                continue;
            }

            if ($response->unauthorized() || $response->forbidden()) {
                Log::warning('GATE otorisasi ditolak', ['jenis' => $jenis, 'path' => $path, 'status' => $response->status()]);
                throw new RequestException($response);
            }

            if ($response->serverError() && $attempt < $maxAttempts) {
                usleep(400_000 * $attempt);

                continue;
            }

            if (! $response->successful()) {
                Log::warning('GATE HTTP error', ['jenis' => $jenis, 'path' => $path, 'status' => $response->status()]);
                throw new RuntimeException("OptiGate ({$jenis}) HTTP {$response->status()}: ".Str::limit($response->body(), 240));
            }

            $json = $response->json();

            if (! is_array($json)) {
                throw new RuntimeException("Respons {$jenis} dari OptiGate bukan JSON valid.");
            }

            if (($json['success'] ?? true) === false) {
                throw new RuntimeException('OptiGate melaporkan gagal: '.($json['message'] ?? '-'));
            }

            return $json;
        }
    }

    /**
     * @param  array<string, mixed>  $json
     * @return array{0: array<int, mixed>, 1: bool}
     */
    private function extractPage(array $json, int $page): array
    {
        $payload = $json['data'] ?? null;

        if (is_array($payload) && isset($payload['data']) && is_array($payload['data'])) {
            $rows = $payload['data'];
            $meta = $payload;
        } elseif (is_array($payload)) {
            $rows = $payload;
            $meta = $json['meta'] ?? [];
        } elseif (array_is_list($json)) {
            $rows = $json;
            $meta = [];
        } else {
            return [[], false];
        }

        if ($rows === []) {
            return [[], false];
        }

        if (isset($meta['last_page'])) {
            return [$rows, $page < (int) $meta['last_page']];
        }

        if (! empty($meta['next_page_url'])) {
            return [$rows, true];
        }

        if (isset($meta['total'], $meta['per_page']) && (int) $meta['per_page'] > 0) {
            return [$rows, ($page * (int) $meta['per_page']) < (int) $meta['total']];
        }

        return [$rows, false];
    }

    private function resolveVerifyOption(): bool|string
    {
        $verify = config('services.gate.verify', config('services.optigate_portal.verify', true));

        if (is_string($verify)) {
            $trimmed = trim($verify);
            if (! in_array(strtolower($trimmed), ['true', 'false', '1', '0', ''], true) && file_exists($trimmed)) {
                return $trimmed;
            }
        }

        return filter_var($verify, FILTER_VALIDATE_BOOLEAN);
    }
}
