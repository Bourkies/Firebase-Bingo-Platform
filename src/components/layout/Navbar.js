import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useUIStore } from '@/stores/uiStore';
import { LayoutGrid, Trophy, ShieldCheck, Users, Palette, FlaskConical, Sun, Moon, Sparkles, LogIn } from 'lucide-react';
export const Navbar = () => {
    const currentRoute = useUIStore((state) => state.currentRoute);
    const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
    const theme = useUIStore((state) => state.theme);
    const setTheme = useUIStore((state) => state.setTheme);
    const addToast = useUIStore((state) => state.addToast);
    const navItems = [
        { id: 'board', label: 'Board', icon: _jsx(LayoutGrid, { size: 17 }) },
        { id: 'overview', label: 'Scoreboard', icon: _jsx(Trophy, { size: 17 }) },
        { id: 'admin', label: 'Review Queue', icon: _jsx(ShieldCheck, { size: 17 }) },
        { id: 'captain', label: 'Captains', icon: _jsx(Users, { size: 17 }) },
        { id: 'setup', label: 'Designer', icon: _jsx(Palette, { size: 17 }) },
        { id: 'sandbox', label: 'Dev Sandbox', icon: _jsx(FlaskConical, { size: 17 }) },
    ];
    const cycleTheme = () => {
        const nextTheme = {
            dark: 'light',
            light: 'australian',
            australian: 'dark',
        };
        const next = nextTheme[theme];
        setTheme(next);
        addToast({
            type: 'info',
            title: 'Theme Changed',
            message: `Switched to ${next.charAt(0).toUpperCase() + next.slice(1)} theme.`,
            duration: 2500,
        });
    };
    const getThemeIcon = () => {
        switch (theme) {
            case 'light':
                return _jsx(Sun, { size: 17 });
            case 'australian':
                return _jsx(Sparkles, { size: 17, color: "#f59e0b" });
            case 'dark':
            default:
                return _jsx(Moon, { size: 17 });
        }
    };
    return (_jsxs("header", { className: "glass-panel", style: {
            position: 'sticky',
            top: 0,
            zIndex: 1000,
            height: 'var(--navbar-height)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            borderRadius: 0,
        }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }, onClick: () => setCurrentRoute('board'), children: [_jsx("div", { style: {
                            width: '32px',
                            height: '32px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--accent-gradient)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: 'var(--shadow-glow)',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '1rem',
                        }, children: "\u2694\uFE0F" }), _jsxs("div", { children: [_jsx("h1", { style: { fontSize: '1.05rem', fontWeight: 700, margin: 0, letterSpacing: '0.04em' }, children: "RuneScape Bingo" }), _jsx("div", { style: { fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '-2px' }, children: "Community Platform" })] })] }), _jsx("nav", { style: { display: 'flex', alignItems: 'center', gap: '0.35rem' }, children: navItems.map((item) => {
                    const isActive = currentRoute === item.id;
                    return (_jsxs("button", { onClick: () => setCurrentRoute(item.id), className: isActive ? 'btn btn-primary' : 'btn btn-ghost', style: {
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.85rem',
                            borderRadius: 'var(--radius-sm)',
                        }, children: [item.icon, _jsx("span", { children: item.label })] }, item.id));
                }) }), _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: '0.75rem' }, children: [_jsx("button", { onClick: cycleTheme, className: "btn btn-secondary btn-icon", title: `Active Theme: ${theme.toUpperCase()} (Click to toggle)`, "aria-label": "Toggle theme", children: getThemeIcon() }), _jsxs("button", { onClick: () => {
                            addToast({
                                type: 'info',
                                title: 'Discord Auth',
                                message: 'Discord OAuth2 integration will be configured in Phase 4.',
                            });
                        }, className: "btn btn-secondary", style: {
                            padding: '0.45rem 0.85rem',
                            borderColor: '#5865F2',
                            color: 'var(--text-primary)',
                        }, children: [_jsx(LogIn, { size: 16, color: "#5865F2" }), _jsx("span", { children: "Login" })] })] })] }));
};
