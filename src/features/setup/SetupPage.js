import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Palette, Plus, UploadCloud } from 'lucide-react';
export const SetupPage = () => {
    return (_jsxs("div", { style: { padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }, children: [_jsxs("div", { children: [_jsx("h2", { style: { fontSize: '1.5rem', marginBottom: '0.25rem' }, children: "Visual Board Designer & Setup" }), _jsx("p", { style: { color: 'var(--text-secondary)', fontSize: '0.9rem' }, children: "Configure event rules, design polygon board layouts, and set prerequisites." })] }), _jsxs("div", { style: { display: 'flex', gap: '0.5rem' }, children: [_jsxs("button", { className: "btn btn-secondary", children: [_jsx(UploadCloud, { size: 16 }), _jsx("span", { children: "Import JSON" })] }), _jsxs("button", { className: "btn btn-primary", children: [_jsx(Plus, { size: 16 }), _jsx("span", { children: "Add New Tile" })] })] })] }), _jsxs("div", { className: "card", style: { textAlign: 'center', padding: '3rem 2rem' }, children: [_jsx("div", { style: {
                            width: '56px',
                            height: '56px',
                            borderRadius: '50%',
                            background: 'var(--bg-surface-elevated)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: '1rem',
                            color: 'var(--accent-primary)',
                        }, children: _jsx(Palette, { size: 28 }) }), _jsx("h3", { style: { fontSize: '1.15rem', marginBottom: '0.5rem' }, children: "Visual Tile Placer & Config Editor" }), _jsx("p", { style: { color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '480px', margin: '0 auto' }, children: "Interactive polygon tile coordinate placement, prerequisite graph linking, and event metadata settings will be built in Phase 5." })] })] }));
};
