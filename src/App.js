import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { BoardPage } from '@/features/board/BoardPage';
import { ScoreboardPage } from '@/features/scoreboard/ScoreboardPage';
import { AdminPage } from '@/features/admin/AdminPage';
import { CaptainPage } from '@/features/captain/CaptainPage';
import { SetupPage } from '@/features/setup/SetupPage';
import { SandboxPage } from '@/features/dev/SandboxPage';
export const App = () => {
    const currentRoute = useUIStore((state) => state.currentRoute);
    const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
    const isLoading = useUIStore((state) => state.isLoading);
    // Sync route with URL hash for browser back/forward and bookmarking
    useEffect(() => {
        const handleHashChange = () => {
            const hash = window.location.hash.replace(/^#\/?/, '');
            const validRoutes = ['board', 'overview', 'admin', 'captain', 'setup', 'sandbox'];
            if (validRoutes.includes(hash)) {
                setCurrentRoute(hash);
            }
            else if (!hash) {
                setCurrentRoute('board');
            }
        };
        handleHashChange();
        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, [setCurrentRoute]);
    const renderActiveView = () => {
        switch (currentRoute) {
            case 'overview':
                return _jsx(ScoreboardPage, {});
            case 'admin':
                return _jsx(AdminPage, {});
            case 'captain':
                return _jsx(CaptainPage, {});
            case 'setup':
                return _jsx(SetupPage, {});
            case 'sandbox':
                return _jsx(SandboxPage, {});
            case 'board':
            default:
                return _jsx(BoardPage, {});
        }
    };
    return (_jsxs("div", { style: { minHeight: '100vh', display: 'flex', flexDirection: 'column' }, children: [isLoading && _jsx("div", { className: "top-loader" }), _jsx(Navbar, {}), _jsx("main", { style: { flex: 1, display: 'flex', flexDirection: 'column' }, children: renderActiveView() }), _jsx(Footer, {}), _jsx(ToastContainer, {})] }));
};
export default App;
