// Page styles. Colours only through the palette variables. Type scale 12, 13, 14, 16, 20, 26. Spacing 4, 8, 12, 16, 24, 32.
export const STYLES = `
.sv-root{box-sizing:border-box;width:100%;max-width:1120px;margin:0 auto;padding:24px 24px 48px;color:var(--sv-text);background:var(--sv-bg);font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;min-width:0;overflow-x:hidden}
.sv-root *,.sv-root *::before,.sv-root *::after{box-sizing:border-box}
.sv-root :focus-visible{outline:2px solid var(--sv-focus);outline-offset:2px;border-radius:4px}
.sv-root a{color:var(--sv-marker);text-underline-offset:2px}
.sv-root code,.sv-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.sv-hero{position:relative;overflow:hidden;border:1px solid var(--sv-line);border-radius:12px;padding:20px 24px;margin-bottom:16px;background:linear-gradient(180deg,var(--sv-sky-top),var(--sv-sky-mid))}
.sv-hero-row{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;position:relative}
.sv-moon{position:absolute;right:-60px;top:-130px;width:220px;height:220px;border-radius:50%;background:var(--sv-moon);opacity:.12;pointer-events:none}
.sv-title{margin:0;font-size:26px;line-height:1.2;font-weight:650;letter-spacing:.2px}
.sv-sub{margin:4px 0 0;color:var(--sv-muted);font-size:14px}
.sv-run{display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:340px}
.sv-run-status{color:var(--sv-muted);font-size:13px;text-align:right}
.sv-btn{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 14px;border-radius:8px;border:1px solid var(--sv-line2);background:var(--sv-panel2);color:var(--sv-text);font:inherit;font-weight:550;cursor:pointer}
.sv-btn:hover:not(:disabled){border-color:var(--sv-muted)}
.sv-btn:disabled{opacity:.6;cursor:not-allowed}
.sv-btn-primary{background:var(--sv-accent);border-color:var(--sv-accent);color:var(--sv-accent-ink)}
.sv-btn-primary:hover:not(:disabled){filter:brightness(1.06);border-color:var(--sv-accent)}
.sv-btn-small{min-height:28px;padding:0 10px;font-size:13px;font-weight:500}
.sv-link-btn{background:none;border:0;padding:0;color:var(--sv-marker);font:inherit;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.sv-banner{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;border:1px solid var(--sv-line2);border-radius:10px;padding:10px 16px;margin-bottom:16px;background:var(--sv-panel)}
.sv-banner p{margin:0}
.sv-banner-warn{border-left:4px solid var(--sv-restless)}
.sv-banner-demo{border-left:4px solid var(--sv-accent)}
.sv-banner-error{border-left:4px solid var(--sv-error)}
.sv-section{border:1px solid var(--sv-line);border-radius:12px;background:var(--sv-panel);padding:20px 24px;margin-bottom:16px;min-width:0}
.sv-section-head{display:flex;gap:12px;align-items:baseline;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px}
.sv-h2{margin:0;font-size:20px;line-height:1.3;font-weight:620}
.sv-h3{margin:0 0 8px;font-size:16px;font-weight:600}
.sv-meta{color:var(--sv-muted);font-size:13px;margin:0}
.sv-demo-tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;color:var(--sv-accent);border:1px solid var(--sv-accent);border-radius:999px;padding:2px 8px}
.sv-summary{margin:0 0 16px;font-size:16px;line-height:1.55;max-width:72ch}
.sv-group{margin-top:16px}
.sv-group-head{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px;font-weight:650;letter-spacing:.3px;text-transform:uppercase;color:var(--sv-muted)}
.sv-entry{border:1px solid var(--sv-line);border-radius:10px;padding:12px 16px;background:var(--sv-bg2);margin-bottom:8px;min-width:0}
.sv-entry-alarm{border-left:4px solid var(--sv-possessed)}
.sv-entry-watch{border-left:4px solid var(--sv-restless)}
.sv-entry-ignore{border-left:4px solid var(--sv-line2)}
.sv-entry-not-judged{border-left:4px dashed var(--sv-faint)}
.sv-entry-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.sv-entry-pkg{font-weight:600;overflow-wrap:anywhere}
.sv-entry-reason{margin:6px 0 0;overflow-wrap:anywhere}
.sv-proof{margin:6px 0 0;color:var(--sv-muted);font-size:13px;overflow-wrap:anywhere}
.sv-chip{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:1px 8px;font-size:12px;font-weight:600;border:1px solid var(--sv-line2);color:var(--sv-text);background:var(--sv-panel2);white-space:nowrap}
.sv-chip-alarm{border-color:var(--sv-possessed);color:var(--sv-possessed)}
.sv-chip-watch{border-color:var(--sv-restless);color:var(--sv-restless)}
.sv-chip-Possessed{border-color:var(--sv-possessed);color:var(--sv-possessed)}
.sv-chip-Dead{border-color:var(--sv-dead);color:var(--sv-dead)}
.sv-chip-Haunted{border-color:var(--sv-haunted);color:var(--sv-haunted)}
.sv-chip-Restless{border-color:var(--sv-restless);color:var(--sv-restless)}
.sv-chip-Alive{border-color:var(--sv-alive);color:var(--sv-alive)}
.sv-details summary{cursor:pointer;color:var(--sv-muted);font-weight:550}
.sv-part{border-top:1px solid var(--sv-line);padding-top:12px;margin-top:12px}
.sv-list{list-style:none;margin:0;padding:0}
.sv-list>li{padding:8px 0;border-top:1px solid var(--sv-line)}
.sv-list>li:first-child{border-top:0}
.sv-table-wrap{overflow-x:auto;max-width:100%}
.sv-table{width:100%;border-collapse:collapse;font-size:13px}
.sv-table th{text-align:left;font-weight:600;color:var(--sv-muted);padding:8px;border-bottom:1px solid var(--sv-line2);white-space:nowrap}
.sv-table td{padding:8px;border-bottom:1px solid var(--sv-line);vertical-align:top;overflow-wrap:anywhere}
.sv-tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--sv-line2);margin-bottom:16px}
.sv-tab{background:none;border:0;border-bottom:2px solid transparent;color:var(--sv-muted);font:inherit;font-weight:550;padding:8px 12px;cursor:pointer}
.sv-tab[aria-selected="true"]{color:var(--sv-text);border-bottom-color:var(--sv-accent)}
.sv-graves{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:12px}
.sv-grave{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 8px 10px;border:1px solid var(--sv-line);border-radius:10px;background:var(--sv-bg2);color:var(--sv-text);font:inherit;cursor:pointer;min-width:0;transition:transform .15s ease,border-color .15s ease}
.sv-grave:hover{transform:translateY(-2px);border-color:var(--sv-line2)}
.sv-grave[aria-pressed="true"]{border-color:var(--sv-accent)}
.sv-grave svg{display:block}
.sv-grave-name{font-size:13px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sv-grave-version{font-size:12px;color:var(--sv-muted)}
.sv-drawer{border:1px solid var(--sv-line2);border-radius:10px;background:var(--sv-bg2);padding:16px;margin-top:16px}
.sv-kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}
.sv-kv dt{color:var(--sv-muted)}
.sv-kv dd{margin:0;overflow-wrap:anywhere}
.sv-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.sv-box{border:1px solid var(--sv-line);border-radius:10px;padding:12px 16px;background:var(--sv-bg2);min-width:0}
.sv-box-head{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px;font-weight:650}
.sv-count{color:var(--sv-muted);font-weight:500}
.sv-note{color:var(--sv-muted);font-size:13px}
.sv-empty{border:1px dashed var(--sv-line2);border-radius:10px;padding:16px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.sv-empty p{margin:0}
.sv-log li{display:grid;grid-template-columns:20px 170px minmax(0,1fr);gap:8px;align-items:start;font-size:13px}
.sv-log time{color:var(--sv-muted);white-space:nowrap}
.sv-level-warn{color:var(--sv-restless)}
.sv-level-error{color:var(--sv-error)}
.sv-nights{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
.sv-night{display:inline-flex;flex-direction:column;align-items:flex-start;min-width:96px;padding:6px 10px;border:1px solid var(--sv-line);border-radius:8px;background:var(--sv-bg2);color:var(--sv-text);font:inherit;font-size:12px;cursor:pointer}
.sv-night[aria-current="true"]{border-color:var(--sv-accent)}
.sv-night-missed{border-style:dashed;color:var(--sv-muted);cursor:default}
.sv-replays{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.sv-step{border:1px solid var(--sv-line);border-radius:10px;padding:16px;background:var(--sv-bg2)}
.sv-box h4{margin-top:16px}
.sv-step-nav{display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap}
.sv-form{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 24px}
.sv-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.sv-field label,.sv-field legend{font-weight:600;font-size:13px}
.sv-field input,.sv-field textarea,.sv-field select{font:inherit;color:var(--sv-text);background:var(--sv-bg2);border:1px solid var(--sv-line2);border-radius:8px;padding:8px 10px;min-width:0;width:100%}
.sv-field textarea{min-height:72px;resize:vertical}
.sv-check{flex-direction:row;align-items:center;gap:8px}
.sv-check input{width:auto}
.sv-errors{color:var(--sv-error);margin:8px 0 0;padding-left:20px}
.sv-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:720px){.sv-two,.sv-form{grid-template-columns:minmax(0,1fr)}.sv-root{padding:16px}.sv-log li{grid-template-columns:20px minmax(0,1fr)}.sv-log time{grid-column:2}}
@media (prefers-reduced-motion:reduce){.sv-root *,.sv-root *::before,.sv-root *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.sv-grave:hover{transform:none}}
`;
