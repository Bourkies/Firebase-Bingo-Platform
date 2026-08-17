import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Users, UserPlus } from 'lucide-react';
export const CaptainPage = () => {
    return (_jsxs("div", { style: { padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }, children: [_jsxs("div", { children: [_jsx("h2", { style: { fontSize: '1.5rem', marginBottom: '0.25rem' }, children: "Team Captain Hub" }), _jsx("p", { style: { color: 'var(--text-secondary)', fontSize: '0.9rem' }, children: "Manage team rosters, assign Discord member tags, and monitor team submissions." })] }), _jsxs("button", { className: "btn btn-primary", children: [_jsx(UserPlus, { size: 16 }), _jsx("span", { children: "Add Teammate" })] })] }), _jsxs("div", { className: "card", style: { textAlign: 'center', padding: '3rem 2rem' }, children: [_jsx("div", { style: {
                            width: '56px',
                            height: '56px',
                            borderRadius: '50%',
                            background: 'var(--bg-surface-elevated)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: '1rem',
                            color: 'var(--text-secondary)',
                        }, children: _jsx(Users, { size: 28 }) }), _jsx("h3", { style: { fontSize: '1.15rem', marginBottom: '0.5rem' }, children: "Captain Dashboard Ready" }), _jsx("p", { style: { color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '450px', margin: '0 auto' }, children: "Team member roster editing, Discord user search, and role assignment will be wired in Phase 5." })] })] }));
};
