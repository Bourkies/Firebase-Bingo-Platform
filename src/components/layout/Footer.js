import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export const Footer = () => {
    return (_jsxs("footer", { style: {
            marginTop: 'auto',
            padding: '1.5rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
        }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: '0.5rem' }, children: [_jsx("span", { style: {
                            display: 'inline-block',
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            backgroundColor: 'var(--success)',
                            boxShadow: '0 0 6px var(--success)',
                        } }), _jsx("span", { children: "Firebase Bingo Platform v2.0" })] }), _jsx("div", { children: _jsx("span", { children: "Built for Discord Communities & RuneScape Events" }) })] }));
};
