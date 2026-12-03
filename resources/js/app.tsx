import { createInertiaApp } from '@inertiajs/react';
import '@/echo';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { initializeTheme } from '@/hooks/use-appearance';
import AppLayout from '@/layouts/app-layout';
import AuthSplitLayout from '@/layouts/auth/auth-split-layout';
import SettingsLayout from '@/layouts/settings/layout';

const rawAppName = import.meta.env.VITE_APP_NAME;
const appName =
    !rawAppName || rawAppName.trim().toLowerCase() === 'laravel'
        ? 'Opti Works'
        : rawAppName;

void createInertiaApp({
    title: (title) => (title ? `${title} - ${appName}` : appName),
    layout: (name) => {
        switch (true) {
            case name.startsWith('auth/') || name.startsWith('saml/'):
                return AuthSplitLayout;
            case name === 'settings/profile':
                return AppLayout;
            case name.startsWith('settings/') || name === 'roles/index':
                return [AppLayout, SettingsLayout];
            default:
                return AppLayout;
        }
    },
    strictMode: true,
    withApp(app) {
        return (
            <TooltipProvider delayDuration={0}>
                {app}
                <Toaster />
            </TooltipProvider>
        );
    },
    progress: {
        color: '#4B5563',
    },
});

// This will set light / dark mode on load...
initializeTheme();
