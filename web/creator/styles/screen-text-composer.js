export const css = `
.mmc-screen-text-overlay {overflow:auto;align-items:flex-start;padding:18px;box-sizing:border-box}
.mmc-overlay > .mmc-screen-text-composer { width:min(1280px,95vw); max-width:100%;max-height:none;height:auto;overflow:visible;margin:auto; display:flex; flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;font-size:calc(12px * var(--mmc-type));line-height:1.6 }
.mmc-screen-text-composer .mmc-composer-header {display:flex;align-items:center;gap:16px;padding:18px 22px;border-bottom:1px solid var(--mmc-border,#373737)}
.mmc-screen-text-composer .mmc-composer-header .mmc-close {margin-left:auto}
.mmc-screen-text-composer .mmc-composer-main {overflow:visible;padding:22px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 26px;min-height:0}
.mmc-screen-text-composer .mmc-composer-tabs {display:flex;flex-wrap:wrap;gap:8px;padding:14px 22px;border-bottom:1px solid var(--mmc-line)}
.mmc-screen-text-composer .mmc-composer-field,.mmc-screen-text-composer .mmc-composer-choice {display:flex;flex-direction:column;gap:10px;min-width:0}
.mmc-screen-text-composer .mmc-composer-pills {display:flex;flex-wrap:wrap;gap:6px}
.mmc-screen-text-composer .mmc-pill.active {border-color:var(--mmc-accent);color:var(--mmc-accent);background:color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-float))}
.mmc-screen-text-composer input:not([type=checkbox]),.mmc-screen-text-composer textarea {box-sizing:border-box;width:100%;padding:10px 12px;background:#171717;color:inherit;border:1px solid #48443e;border-radius:10px;font:inherit}
.mmc-screen-text-composer .mmc-composer-time {display:flex;gap:14px}
.mmc-screen-text-composer .mmc-composer-time label {flex:1}
.mmc-screen-text-composer .mmc-composer-footer {display:flex;justify-content:flex-end;gap:10px;padding:14px 22px;border-top:1px solid #373737}
.mmc-screen-text-composer .mmc-composer-notice {color:#e08b83;padding:0 22px}
.mmc-screen-text-composer .mmc-composer-notice:empty {display:none}
.mmc-screen-text-composer .mmc-composer-main > .mmc-hint,.mmc-screen-text-composer .mmc-composer-main > .mmc-composer-notice {grid-column:1/-1}
@media(max-width:760px){.mmc-screen-text-composer .mmc-composer-main{grid-template-columns:1fr}}
`;
