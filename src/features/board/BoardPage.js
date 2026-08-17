import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { LayoutGrid, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
export const BoardPage = () => {
    return (_jsxs("div", { style: { padding: '1.5rem', maxWidth: '1400px', margin: '0 auto', width: '100%' }, children: [_jsxs("div", { className: "card", style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '1.5rem',
                    flexWrap: 'wrap',
                    gap: '1rem',
                }, children: [_jsxs("div", { children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }, children: [_jsx("h2", { style: { fontSize: '1.25rem', margin: 0 }, children: "Active Event Board" }), _jsx("span", { className: "badge badge-unlocked", children: "Live" })] }), _jsx("p", { style: { color: 'var(--text-secondary)', fontSize: '0.875rem', margin: 0 }, children: "Interactive virtual canvas with SVG polygon tile rendering and live progress." })] }), _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: '0.5rem' }, children: [_jsx("button", { className: "btn btn-secondary btn-icon", title: "Zoom Out", children: _jsx(ZoomOut, { size: 16 }) }), _jsx("button", { className: "btn btn-secondary btn-icon", title: "Zoom In", children: _jsx(ZoomIn, { size: 16 }) }), _jsx("button", { className: "btn btn-secondary btn-icon", title: "Reset View", children: _jsx(Maximize2, { size: 16 }) })] })] }), _jsxs("div", { className: "card rune-glow", style: {
                    minHeight: '520px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'radial-gradient(circle at center, var(--bg-surface-elevated) 0%, var(--bg-surface) 100%)',
                    textAlign: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                }, children: [_jsx("div", { style: {
                            width: '64px',
                            height: '64px',
                            borderRadius: '50%',
                            background: 'var(--accent-glow)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: '1rem',
                            color: 'var(--accent-primary)',
                        }, children: _jsx(LayoutGrid, { size: 32 }) }), _jsx("h3", { style: { fontSize: '1.25rem', marginBottom: '0.5rem' }, children: "SVG Polygon Canvas Ready" }), _jsx("p", { style: { maxWidth: '500px', color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1.5rem' }, children: "Phase 2 scaffolding is complete. In Phase 5, the SVG Polygon Tile Engine (Rectangles, Triangles, Hexagons with crisp stroke borders) will render here." }), _jsxs("div", { style: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }, children: [_jsx("span", { className: "badge badge-locked", children: "Locked" }), _jsx("span", { className: "badge badge-unlocked", children: "Unlocked" }), _jsx("span", { className: "badge badge-submitted", children: "Submitted" }), _jsx("span", { className: "badge badge-partially-complete", children: "Partially Done" }), _jsx("span", { className: "badge badge-verified", children: "Verified" })] })] })] }));
};
