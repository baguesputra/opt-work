<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Formatter pesan WhatsApp formal & ringkas untuk WIS 2.0 (tanpa emoji,
 * maksimum beberapa baris inti + tautan langsung).
 */
final class WhatsAppMessage
{
    /**
     * @param  array<int, string|null|false>  $lines
     */
    public static function format(string $title, array $lines, ?string $url = null): string
    {
        $output = [sprintf('*[WIS 2.0] %s*', trim($title))];

        foreach ($lines as $line) {
            if (! is_string($line)) {
                continue;
            }

            $trimmed = trim($line);

            if ($trimmed !== '') {
                $output[] = $trimmed;
            }
        }

        if (is_string($url) && trim($url) !== '') {
            $output[] = trim($url);
        }

        return implode("\n", $output);
    }

    public static function pair(string $label, ?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : "{$label}: {$trimmed}";
    }

    public static function limit(?string $text, int $max = 120): ?string
    {
        if ($text === null) {
            return null;
        }

        $squished = Str::squish($text);

        return $squished === '' ? null : Str::limit($squished, $max);
    }

    /**
     * @param  array<int, string|null|false>  $parts
     */
    public static function joinNonEmpty(array $parts, string $glue = ' · '): ?string
    {
        $filtered = [];

        foreach ($parts as $part) {
            if (! is_string($part)) {
                continue;
            }

            $trimmed = trim($part);

            if ($trimmed !== '') {
                $filtered[] = $trimmed;
            }
        }

        return $filtered === [] ? null : implode($glue, $filtered);
    }
}
