import type { ImgHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export default function AppLogoIcon({
    className,
    alt = 'Opti Works',
    ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
    return (
        <img
            src="/images/ikon.png"
            alt={alt}
            className={cn('object-contain', className)}
            {...props}
        />
    );
}
