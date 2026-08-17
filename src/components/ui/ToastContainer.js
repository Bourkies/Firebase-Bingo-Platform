import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useUIStore } from '@/stores/uiStore';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';
export const ToastContainer = () => {
    const toasts = useUIStore((state) => state.toasts);
    const removeToast = useUIStore((state) => state.removeToast);
    if (toasts.length === 0)
        return null;
    return (_jsx("div", { style: {
            position: 'fixed',
            bottom: '1.5rem',
            right: '1.5rem',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            maxWidth: '380px',
            width: '100%',
            pointerEvents: 'none',
        }, children: toasts.map((toast) => {
            const icons = {
                success: _jsx(CheckCircle2, { size: 18, color: "var(--success)" }),
                warning: _jsx(AlertTriangle, { size: 18, color: "var(--warning)" }),
                error: _jsx(AlertCircle, { size: 18, color: "var(--danger)" }),
                info: _jsx(Info, { size: 18, color: "var(--accent-primary)" }),
            };
            const borderColors = {
                success: 'var(--success)',
                warning: 'var(--warning)',
                error: 'var(--danger)',
                info: 'var(--accent-primary)',
            };
            return (_jsxs("div", { className: "glass-panel", style: {
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                    boxShadow: 'var(--shadow-lg)',
                    borderLeft: `4px solid ${borderColors[toast.type]}`,
                    pointerEvents: 'auto',
                    animation: 'fadeIn 0.2s ease-out',
                }, children: [_jsx("div", { style: { marginTop: '2px', flexShrink: 0 }, children: icons[toast.type] }), _jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [toast.title && (_jsx("div", { style: { fontWeight: 600, fontSize: '0.875rem', marginBottom: '0.2rem' }, children: toast.title })), _jsx("div", { style: { fontSize: '0.825rem', color: 'var(--text-secondary)' }, children: toast.message })] }), _jsx("button", { onClick: () => removeToast(toast.id), className: "btn btn-ghost btn-icon", style: { padding: '0.2rem', margin: '-0.2rem -0.2rem 0 0' }, "aria-label": "Close notification", children: _jsx(X, { size: 14 }) })] }, toast.id));
        }) }));
};
