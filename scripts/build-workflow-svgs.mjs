import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIGHT_DIR = path.resolve(__dirname, "../docs/screenshots");
const DARK_DIR = path.resolve(LIGHT_DIR, "dark");
fs.mkdirSync(LIGHT_DIR, { recursive: true });
fs.mkdirSync(DARK_DIR, { recursive: true });

const FONT_UI = "system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif";
const FONT_MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const MENU_SCALE = 0.78;

const THEMES = {
  light: {
    dir: LIGHT_DIR,
    panelFill: "#f8fafc",
    panelStroke: "#cbd5e1",
    shadowColor: "#0f172a",
    shadowOpacity: "0.16",
    btnFill: "#eef1f5",
    btnStroke: "#b8c2cf",
    menuBtnStroke: "#dce3ec",
    selectFill: "#ffffff",
    selectStroke: "#b8c2cf",
    fg: "#1e293b",
    fgStrong: "#0f172a",
    fgMuted: "#475569",
    caret: "#64748b",
    sep: "#cbd5e1",
    rowSep: "#e2e8f0",
    activeFill: "#2ea8e5",
    activeStroke: "#0284c7",
    activeFg: "#ffffff",
    activeBadgeFill: "#0284c7",
    activeBadgeStroke: "#38bdf8",
    activeBadgeFg: "#e0f2fe",
    badgeFill: "#ffffff",
    badgeStroke: "#cbd5e1",
    badgeFg: "#475569",
    hudBadgeFg: "#64748b",
    saveFill: "#daf0cf",
    saveStroke: "#5fb236",
    saveFg: "#1e293b",
    dangerFill: "#eef1f5",
    dangerStroke: "#ef4444",
    dangerFg: "#b91c1c",
    statusFill: "#eef1f5",
    statusFg: "#475569",
    readoutFill: "#dff2fc",
    readoutStroke: "#cbd5e1",
    readoutFg: "#0369a1",
    cardFill: "#ffffff",
    cardStroke: "#cbd5e1",
    grid: "#e2e8f0",
    axis: "#64748b",
    dotStroke: "#ffffff",
    toolBadgeFill: "#eef1f5",
    toolBadgeStroke: "#cbd5e1",
    toolBadgeFg: "#334155",
    labelChipFill: "#ffffff",
    labelChipStroke: "#f59e0b",
    labelChipFg: "#92400e",
    yellowPillFill: "#fef9c3",
    yellowPillStroke: "#eab308",
    yellowPillFg: "#854d0e",
    amberPillFill: "#fef3c7",
    amberPillStroke: "#d97706",
    amberPillFg: "#92400e",
    skyText: "#0369a1",
    redText: "#dc2626",
    greenText: "#15803d",
    tealText: "#0f766e",
    amberText: "#d97706",
    curveBlue: "#bae6fd",
    curveGreen: "#bbf7d0",
    mutedDot: "#94a3b8",
    legendFill: "#f8fafc",
    legendStroke: "#cbd5e1",
    legendFg: "#334155",
    circleFillOpacity: "0.10",
    polyFillOpacity: "0.16",
    aucFillOpacity: "0.22",
    tbIconStroke: "#1e293b",
    tbCaretFill: "#475569"
  },
  dark: {
    dir: DARK_DIR,
    panelFill: "#141820",
    panelStroke: "#334155",
    shadowColor: "#000000",
    shadowOpacity: "0.42",
    btnFill: "#1f2633",
    btnStroke: "#3a4659",
    menuBtnStroke: "#334155",
    selectFill: "#0f172a",
    selectStroke: "#3a4659",
    fg: "#f3f6fa",
    fgStrong: "#f3f6fa",
    fgMuted: "#cbd5e1",
    caret: "#94a3b8",
    sep: "#334155",
    rowSep: "#273040",
    activeFill: "#2ea8e5",
    activeStroke: "#38bdf8",
    activeFg: "#ffffff",
    activeBadgeFill: "#0284c7",
    activeBadgeStroke: "#7dd3fc",
    activeBadgeFg: "#e0f2fe",
    badgeFill: "#0f172a",
    badgeStroke: "#475569",
    badgeFg: "#cbd5e1",
    hudBadgeFg: "#94a3b8",
    saveFill: "#193524",
    saveStroke: "#4ade80",
    saveFg: "#bbf7d0",
    dangerFill: "#2b181b",
    dangerStroke: "#f87171",
    dangerFg: "#fca5a5",
    statusFill: "#1f2633",
    statusFg: "#cbd5e1",
    readoutFill: "#132c3d",
    readoutStroke: "#1e4963",
    readoutFg: "#7dd3fc",
    cardFill: "#0f172a",
    cardStroke: "#334155",
    grid: "#1e293b",
    axis: "#64748b",
    dotStroke: "#0f172a",
    toolBadgeFill: "#1f2633",
    toolBadgeStroke: "#475569",
    toolBadgeFg: "#e2e8f0",
    labelChipFill: "#1e293b",
    labelChipStroke: "#f59e0b",
    labelChipFg: "#fde68a",
    yellowPillFill: "#332b12",
    yellowPillStroke: "#ca8a04",
    yellowPillFg: "#fde047",
    amberPillFill: "#3b2810",
    amberPillStroke: "#d97706",
    amberPillFg: "#fcd34d",
    skyText: "#7dd3fc",
    redText: "#f87171",
    greenText: "#4ade80",
    tealText: "#2dd4bf",
    amberText: "#fbbf24",
    curveBlue: "#1e3a5f",
    curveGreen: "#14532d",
    mutedDot: "#64748b",
    legendFill: "#1e293b",
    legendStroke: "#334155",
    legendFg: "#e2e8f0",
    circleFillOpacity: "0.14",
    polyFillOpacity: "0.20",
    aucFillOpacity: "0.28",
    tbIconStroke: "#f3f6fa",
    tbCaretFill: "#cbd5e1"
  }
};

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function menuLabelMarkup(label, key) {
  if (!key || key.length !== 1) return esc(label);
  const idx = label.toLowerCase().indexOf(key.toLowerCase());
  if (idx === -1) return esc(label);
  const pre = esc(label.slice(0, idx));
  const hit = esc(label.slice(idx, idx + 1));
  const post = esc(label.slice(idx + 1));
  return `${pre}<tspan text-decoration="underline">${hit}</tspan>${post}`;
}

function dot(t, cx, cy, r, fill, stroke = t.dotStroke, sw = 1.2) {
  return `  <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
}

function writeSVG(t, filename, content) {
  fs.writeFileSync(path.join(t.dir, filename), content.trimEnd() + "\n", "utf8");
}

function buildToolbarSVG(t) {
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="980" height="104" viewBox="0 0 980 104" role="img" aria-label="ZotMeasure v1.9.11 expanded 2-row HUD toolbar">`,
    `  <defs>`,
    `    <filter id="shadow" x="-6%" y="-18%" width="112%" height="150%">`,
    `      <feDropShadow dx="0" dy="5" stdDeviation="7" flood-color="${t.shadowColor}" flood-opacity="${t.shadowOpacity}"/>`,
    `    </filter>`,
    `  </defs>`,
    ``,
    `  <!-- 2-Row HUD Toolbar -->`,
    `  <g filter="url(#shadow)">`,
    `    <rect x="16" y="12" width="948" height="72" rx="9" fill="${t.panelFill}" stroke="${t.panelStroke}" stroke-width="1"/>`,
    `  </g>`,
    ``,
    `  <!-- Row 1: Workflow & I/O -->`,
    `  <rect x="26" y="20" width="24" height="26" rx="5" fill="${t.btnFill}" stroke="${t.panelStroke}" stroke-width="1"/>`,
    `  <text x="38" y="37" font-family="${FONT_UI}" font-size="11" font-weight="700" fill="${t.fgMuted}" text-anchor="middle">⋮▾</text>`,
    ``,
    `  <rect x="56" y="20" width="90" height="26" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="97" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.fg}" text-anchor="middle">Plot Area</text>`,
    `  <text x="142" y="28.5" font-family="${FONT_MONO}" font-size="7.5" fill="${t.hudBadgeFg}" text-anchor="end">1</text>`,
    ``,
    `  <rect x="152" y="20" width="186" height="26" rx="5" fill="${t.selectFill}" stroke="${t.selectStroke}" stroke-width="1"/>`,
    `  <text x="162" y="37" font-family="${FONT_UI}" font-size="11" fill="${t.fg}">Plot 1 (p.2)</text>`,
    `  <text x="328" y="37" font-family="${FONT_UI}" font-size="9" fill="${t.caret}" text-anchor="end">▾</text>`,
    ``,
    `  <line x1="346" y1="24" x2="346" y2="42" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <rect x="354" y="20" width="90" height="26" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="395" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.fg}" text-anchor="middle">Calibrate</text>`,
    `  <text x="440" y="28.5" font-family="${FONT_MONO}" font-size="7.5" fill="${t.hudBadgeFg}" text-anchor="end">2</text>`,
    ``,
    `  <rect x="450" y="20" width="90" height="26" rx="5" fill="${t.activeFill}" stroke="${t.activeStroke}" stroke-width="1"/>`,
    `  <text x="491" y="37" font-family="${FONT_UI}" font-size="11" font-weight="600" fill="${t.activeFg}" text-anchor="middle">Measure</text>`,
    `  <text x="536" y="28.5" font-family="${FONT_MONO}" font-size="7.5" fill="${t.activeBadgeFg}" text-anchor="end">3</text>`,
    ``,
    `  <line x1="548" y1="24" x2="548" y2="42" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <rect x="556" y="20" width="96" height="26" rx="5" fill="${t.saveFill}" stroke="${t.saveStroke}" stroke-width="1"/>`,
    `  <text x="600" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.saveFg}" text-anchor="middle">Saved ✓</text>`,
    `  <text x="648" y="28.5" font-family="${FONT_MONO}" font-size="7.5" fill="${t.hudBadgeFg}" text-anchor="end">4</text>`,
    ``,
    `  <rect x="658" y="20" width="76" height="26" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="692" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.fg}" text-anchor="middle">Import</text>`,
    `  <text x="730" y="28.5" font-family="${FONT_MONO}" font-size="7.5" fill="${t.hudBadgeFg}" text-anchor="end">5</text>`,
    ``,
    `  <rect x="740" y="20" width="76" height="26" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="774" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.fg}" text-anchor="middle">Export</text>`,
    `  <text x="812" y="28.5" font-family="${FONT_MONO}" font-size="7.5" fill="${t.hudBadgeFg}" text-anchor="end">6</text>`,
    ``,
    `  <line x1="824" y1="24" x2="824" y2="42" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <rect x="832" y="20" width="88" height="26" rx="5" fill="${t.dangerFill}" stroke="${t.dangerStroke}" stroke-width="1"/>`,
    `  <text x="876" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.dangerFg}" text-anchor="middle">Delete Plot</text>`,
    ``,
    `  <rect x="926" y="20" width="28" height="26" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="940" y="37" font-family="${FONT_UI}" font-size="11" font-weight="500" fill="${t.fg}" text-anchor="middle">×</text>`,
    ``,
    `  <!-- Row Separator -->`,
    `  <line x1="26" y1="52" x2="954" y2="52" stroke="${t.rowSep}" stroke-width="1"/>`,
    ``,
    `  <!-- Row 2: Actions, View, Series & Readout -->`,
    `  <rect x="26" y="57" width="24" height="21" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="38" y="71" font-family="${FONT_UI}" font-size="10.5" font-weight="500" fill="${t.fg}" text-anchor="middle">?</text>`,
    ``,
    `  <line x1="56" y1="60" x2="56" y2="75" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <rect x="62" y="57" width="44" height="21" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="84" y="71" font-family="${FONT_UI}" font-size="10.2" font-weight="500" fill="${t.fg}" text-anchor="middle">Undo</text>`,
    ``,
    `  <rect x="111" y="57" width="44" height="21" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="133" y="71" font-family="${FONT_UI}" font-size="10.2" font-weight="500" fill="${t.fg}" text-anchor="middle">Redo</text>`,
    ``,
    `  <line x1="161" y1="60" x2="161" y2="75" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <rect x="167" y="57" width="84" height="21" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="209" y="71" font-family="${FONT_UI}" font-size="10.2" font-weight="500" fill="${t.fg}" text-anchor="middle">Show: Smart</text>`,
    ``,
    `  <rect x="256" y="57" width="54" height="21" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="283" y="71" font-family="${FONT_UI}" font-size="10.2" font-weight="500" fill="${t.fg}" text-anchor="middle">View ▾</text>`,
    ``,
    `  <line x1="316" y1="60" x2="316" y2="75" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <circle cx="329" cy="67.5" r="5" fill="#2ea8e5" stroke="#94a3b8" stroke-width="0.6"/>`,
    ``,
    `  <rect x="340" y="57" width="78" height="21" rx="4" fill="${t.selectFill}" stroke="${t.selectStroke}" stroke-width="1"/>`,
    `  <text x="348" y="71" font-family="${FONT_UI}" font-size="10.2" fill="${t.fg}">Series 1</text>`,
    `  <text x="410" y="71" font-family="${FONT_UI}" font-size="8.5" fill="${t.caret}" text-anchor="end">▾</text>`,
    ``,
    `  <rect x="423" y="57" width="48" height="21" rx="5" fill="${t.btnFill}" stroke="${t.btnStroke}" stroke-width="1"/>`,
    `  <text x="447" y="71" font-family="${FONT_UI}" font-size="10.2" font-weight="500" fill="${t.fg}" text-anchor="middle">Pts ▾</text>`,
    ``,
    `  <rect x="479" y="57" width="192" height="21" rx="4" fill="${t.statusFill}"/>`,
    `  <text x="489" y="71" font-family="${FONT_UI}" font-size="10" fill="${t.statusFg}">X: 0→10 s | Y: 0→100 V</text>`,
    ``,
    `  <rect x="770" y="57" width="184" height="21" rx="4" fill="${t.readoutFill}"/>`,
    `  <text x="862" y="71" font-family="${FONT_MONO}" font-size="10" font-weight="600" fill="${t.readoutFg}" text-anchor="middle">X=4.25 s, Y=64.0 V</text>`,
    `</svg>`
  ];
  writeSVG(t, "zotmeasure-toolbar.svg", lines.join("\n"));
}

function buildToolbarButtonSVG(t) {
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36" viewBox="0 0 64 36" role="img" aria-label="ZotMeasure toolbar button">`,
    `  <defs>`,
    `    <filter id="btnShadow" x="-16%" y="-20%" width="132%" height="156%">`,
    `      <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="${t.shadowColor}" flood-opacity="${t.shadowOpacity}"/>`,
    `    </filter>`,
    `  </defs>`,
    ``,
    `  <!-- Rounded toolbar button group -->`,
    `  <g filter="url(#btnShadow)">`,
    `    <rect x="6" y="4" width="52" height="26" rx="6" fill="${t.panelFill}" stroke="${t.panelStroke}" stroke-width="1"/>`,
    `  </g>`,
    ``,
    `  <!-- Left button: exact 16x16 horizontal ruler icon from modules/hud.js -->`,
    `  <g transform="translate(11.5, 6) scale(1.375)" fill="none" stroke="${t.tbIconStroke}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">`,
    `    <rect x="1.5" y="4.5" width="13" height="7" rx="1"/>`,
    `    <line x1="4.5" y1="4.5" x2="4.5" y2="7.2"/>`,
    `    <line x1="7" y1="4.5" x2="7" y2="8.2"/>`,
    `    <line x1="9.5" y1="4.5" x2="9.5" y2="7.2"/>`,
    `    <line x1="12" y1="4.5" x2="12" y2="8.2"/>`,
    `  </g>`,
    ``,
    `  <!-- Divider -->`,
    `  <line x1="40" y1="9" x2="40" y2="25" stroke="${t.sep}" stroke-width="1"/>`,
    ``,
    `  <!-- Right button: options dropdown caret -->`,
    `  <path d="M 45.5 15 L 52.5 15 L 49 19.5 Z" fill="${t.tbCaretFill}"/>`,
    `</svg>`
  ];
  writeSVG(t, "zotmeasure-toolbar-button.svg", lines.join("\n"));
}

function buildContextMenuSVG(t, filename, title, width, items) {
  const padX = 12;
  const padTop = 8;
  const panelW = width - padX * 2;
  const innerPadX = 6;
  const innerPadY = 6;
  const rowH = 24;
  const rowGap = 2;
  const sepH = 9;

  let cursorY = padTop + innerPadY;
  const placed = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it === "---") {
      placed.push({ kind: "sep", y: cursorY + Math.floor(sepH / 2) });
      cursorY += sepH;
    } else {
      placed.push({ kind: "item", item: it, y: cursorY });
      cursorY += rowH;
      if (i < items.length - 1) cursorY += rowGap;
    }
  }
  const panelH = cursorY - padTop + innerPadY;
  const finalH = panelH + padTop + 16;
  const outW = Math.round(width * MENU_SCALE);
  const outH = Math.round(finalH * MENU_SCALE);

  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${width} ${finalH}" role="img" aria-label="${esc(title)}">`,
    `  <defs>`,
    `    <filter id="menuShadow" x="-10%" y="-8%" width="120%" height="122%">`,
    `      <feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="${t.shadowColor}" flood-opacity="${t.shadowOpacity}"/>`,
    `    </filter>`,
    `  </defs>`,
    `  <g filter="url(#menuShadow)">`,
    `    <rect x="${padX}" y="${padTop}" width="${panelW}" height="${panelH}" rx="8" fill="${t.panelFill}" stroke="${t.panelStroke}" stroke-width="1"/>`,
    `  </g>`
  ];

  for (const p of placed) {
    if (p.kind === "sep") {
      lines.push(`  <line x1="${padX + 8}" y1="${p.y}" x2="${padX + panelW - 8}" y2="${p.y}" stroke="${t.rowSep}" stroke-width="1"/>`);
      continue;
    }
    const { label, key, active } = p.item;
    const bx = padX + innerPadX;
    const bw = panelW - innerPadX * 2;
    const fill = active ? t.activeFill : t.btnFill;
    const stroke = active ? t.activeStroke : t.menuBtnStroke;
    const textFill = active ? t.activeFg : t.fg;
    const badgeFill = active ? t.activeBadgeFill : t.badgeFill;
    const badgeStroke = active ? t.activeBadgeStroke : t.badgeStroke;
    const badgeText = active ? t.activeBadgeFg : t.badgeFg;

    lines.push(`  <rect x="${bx}" y="${p.y}" width="${bw}" height="${rowH}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="0.9"/>`);
    lines.push(`  <text x="${bx + 9}" y="${p.y + 15.8}" font-family="${FONT_UI}" font-size="11" font-weight="${active ? 600 : 500}" fill="${textFill}">${menuLabelMarkup(label, key)}</text>`);
    if (key) {
      const kText = key.toUpperCase();
      const kw = Math.max(18, kText.length * 7 + 8);
      const kx = bx + bw - kw - 5;
      lines.push(`  <rect x="${kx}" y="${p.y + 4}" width="${kw}" height="16" rx="3.5" fill="${badgeFill}" stroke="${badgeStroke}" stroke-width="0.8"/>`);
      lines.push(`  <text x="${kx + kw / 2}" y="${p.y + 15.2}" font-family="${FONT_MONO}" font-size="9" font-weight="600" fill="${badgeText}" text-anchor="middle">${esc(kText)}</text>`);
    }
  }

  lines.push(`</svg>`);
  writeSVG(t, filename, lines.join("\n"));
}

function toolFrame(t, title, badgeText, bodyLines, pillText, pillFill = t.readoutFill, pillColor = t.readoutFg, pillStroke = t.readoutStroke) {
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="170" viewBox="0 0 260 170" role="img" aria-label="${esc(title)}">`,
    `  <rect x="4" y="4" width="252" height="162" rx="8" fill="${t.cardFill}" stroke="${t.cardStroke}" stroke-width="1"/>`,
    `  <!-- Subtle plot grid -->`,
    `  <g stroke="${t.grid}" stroke-width="0.8">`,
    `    <line x1="28" y1="30" x2="240" y2="30"/>`,
    `    <line x1="28" y1="64" x2="240" y2="64"/>`,
    `    <line x1="28" y1="98" x2="240" y2="98"/>`,
    `    <line x1="81" y1="26" x2="81" y2="134"/>`,
    `    <line x1="134" y1="26" x2="134" y2="134"/>`,
    `    <line x1="187" y1="26" x2="187" y2="134"/>`,
    `  </g>`,
    `  <!-- Axes -->`,
    `  <line x1="28" y1="134" x2="240" y2="134" stroke="${t.axis}" stroke-width="1.2"/>`,
    `  <line x1="28" y1="134" x2="28" y2="26" stroke="${t.axis}" stroke-width="1.2"/>`,
    `  <!-- Top title -->`,
    `  <text x="14" y="18.5" font-family="${FONT_UI}" font-size="10.5" font-weight="700" fill="${t.fgStrong}">${esc(title)}</text>`
  ];
  if (badgeText) {
    const bw = Math.max(20, badgeText.length * 6.2 + 10);
    const bx = 246 - bw;
    lines.push(`  <rect x="${bx.toFixed(1)}" y="8" width="${bw.toFixed(1)}" height="14" rx="3.5" fill="${t.toolBadgeFill}" stroke="${t.toolBadgeStroke}" stroke-width="0.8"/>`);
    lines.push(`  <text x="${(bx + bw / 2).toFixed(1)}" y="18" font-family="${FONT_MONO}" font-size="8.2" font-weight="600" fill="${t.toolBadgeFg}" text-anchor="middle">${esc(badgeText)}</text>`);
  }
  lines.push(...bodyLines);
  if (pillText) {
    const pw = Math.min(228, Math.max(88, pillText.length * 5.8 + 16));
    const px = 134 - pw / 2;
    lines.push(`  <rect x="${px.toFixed(1)}" y="142" width="${pw.toFixed(1)}" height="17" rx="4" fill="${pillFill}" stroke="${pillStroke}" stroke-width="0.6"/>`);
    lines.push(`  <text x="134" y="153.5" font-family="${FONT_MONO}" font-size="8.6" font-weight="600" fill="${pillColor}" text-anchor="middle">${esc(pillText)}</text>`);
  }
  lines.push(`</svg>`);
  return lines.join("\n");
}

function buildAllForTheme(t) {
  buildToolbarSVG(t);
  buildToolbarButtonSVG(t);

  // 1. Select / Edit (S)
  writeSVG(
    t,
    "tool-select.svg",
    toolFrame(
      t,
      "Select / Edit",
      "S",
      [
        `  <!-- Selected line with yellow halo -->`,
        `  <line x1="66" y1="104" x2="152" y2="62" stroke="#facc15" stroke-opacity="0.7" stroke-width="7.5" stroke-linecap="round"/>`,
        `  <line x1="66" y1="104" x2="152" y2="62" stroke="#2ea8e5" stroke-width="2.2" stroke-linecap="round"/>`,
        `  <circle cx="66" cy="104" r="7" fill="none" stroke="#facc15" stroke-width="2"/>`,
        `  <circle cx="152" cy="62" r="7" fill="none" stroke="#facc15" stroke-width="2"/>`,
        dot(t, 66, 104, 3.6, "#2ea8e5"),
        dot(t, 152, 62, 3.6, "#2ea8e5"),
        `  <rect x="86" y="45" width="44" height="14" rx="3" fill="${t.labelChipFill}" stroke="${t.labelChipStroke}" stroke-width="0.9"/>`,
        `  <text x="108" y="54.8" font-family="${FONT_MONO}" font-size="8" font-weight="600" fill="${t.labelChipFg}" text-anchor="middle">d=4.4</text>`,
        `  <!-- Selected point with yellow halo -->`,
        `  <circle cx="204" cy="48" r="8.5" fill="#facc15" fill-opacity="0.35" stroke="#eab308" stroke-width="1.8"/>`,
        dot(t, 204, 48, 3.6, "#2e9e4f"),
        `  <rect x="171" y="61" width="66" height="14" rx="3" fill="${t.labelChipFill}" stroke="${t.labelChipStroke}" stroke-width="0.9"/>`,
        `  <text x="204" y="70.8" font-family="${FONT_MONO}" font-size="7.6" font-weight="600" fill="${t.labelChipFg}" text-anchor="middle">P1 (8.3, 8.0)</text>`,
        `  <!-- Unselected muted dot -->`,
        dot(t, 118, 118, 2.8, t.mutedDot),
        `  <!-- Shift+Click chip -->`,
        `  <rect x="164" y="114" width="70" height="14" rx="3" fill="${t.yellowPillFill}" stroke="${t.yellowPillStroke}" stroke-width="0.8"/>`,
        `  <text x="199" y="123.6" font-family="${FONT_UI}" font-size="7.8" font-weight="600" fill="${t.yellowPillFg}" text-anchor="middle">Shift+Click (2)</text>`
      ],
      "Drag / Arrows / Del",
      t.yellowPillFill,
      t.yellowPillFg,
      t.yellowPillStroke
    )
  );

  // 2. Point (P)
  writeSVG(
    t,
    "tool-point.svg",
    toolFrame(
      t,
      "Point",
      "P",
      [
        `  <!-- Faint source curves -->`,
        `  <path d="M 38 118 C 78 96, 112 52, 166 44 S 212 38, 232 34" fill="none" stroke="${t.curveBlue}" stroke-width="2"/>`,
        `  <path d="M 38 124 C 84 114, 128 96, 174 84 S 214 72, 232 66" fill="none" stroke="${t.curveGreen}" stroke-width="2"/>`,
        `  <!-- Series 1 points -->`,
        dot(t, 52, 110, 3.6, "#2ea8e5"),
        dot(t, 96, 77, 3.6, "#2ea8e5"),
        `  <circle cx="148" cy="48" r="6.8" fill="#2ea8e5" fill-opacity="0.22" stroke="#2ea8e5" stroke-width="1"/>`,
        dot(t, 148, 48, 3.8, "#2ea8e5"),
        dot(t, 208, 38, 3.6, "#2ea8e5"),
        `  <text x="52" y="102" font-family="${FONT_MONO}" font-size="7.5" fill="${t.skyText}" text-anchor="middle">1</text>`,
        `  <text x="96" y="69" font-family="${FONT_MONO}" font-size="7.5" fill="${t.skyText}" text-anchor="middle">2</text>`,
        `  <text x="148" y="38.5" font-family="${FONT_MONO}" font-size="7.8" font-weight="700" fill="${t.skyText}" text-anchor="middle">3</text>`,
        `  <text x="208" y="31" font-family="${FONT_MONO}" font-size="7.5" fill="${t.skyText}" text-anchor="middle">4</text>`,
        `  <!-- Series 2 points -->`,
        dot(t, 66, 118, 3.5, "#2e9e4f"),
        dot(t, 126, 98, 3.5, "#2e9e4f"),
        dot(t, 188, 80, 3.5, "#2e9e4f"),
        `  <!-- Mini legend -->`,
        `  <rect x="174" y="101" width="60" height="28" rx="4" fill="${t.legendFill}" stroke="${t.legendStroke}" stroke-width="0.7"/>`,
        dot(t, 183, 110, 2.8, "#2ea8e5", t.dotStroke, 0.6),
        `  <text x="190" y="113" font-family="${FONT_UI}" font-size="7.8" fill="${t.legendFg}">Series 1</text>`,
        dot(t, 183, 121.5, 2.8, "#2e9e4f", t.dotStroke, 0.6),
        `  <text x="190" y="124.5" font-family="${FONT_UI}" font-size="7.8" fill="${t.legendFg}">Series 2</text>`
      ],
      "S1 #3: (5.7, 8.0)"
    )
  );

  // 3. Line (L)
  writeSVG(
    t,
    "tool-line.svg",
    toolFrame(
      t,
      "Line",
      "L",
      [
        `  <!-- Right-triangle ΔX / ΔY guides -->`,
        `  <line x1="70.4" y1="107" x2="155.2" y2="107" stroke="#ff6666" stroke-width="1.3" stroke-dasharray="4,3"/>`,
        `  <line x1="155.2" y1="107" x2="155.2" y2="72.4" stroke="#5fb236" stroke-width="1.3" stroke-dasharray="4,3"/>`,
        `  <path d="M 148.2 107 L 148.2 100 L 155.2 100" fill="none" stroke="${t.axis}" stroke-width="0.9"/>`,
        `  <text x="112.8" y="119" font-family="${FONT_MONO}" font-size="8.2" font-weight="600" fill="${t.redText}" text-anchor="middle">ΔX = 4.0</text>`,
        `  <text x="161" y="92" font-family="${FONT_MONO}" font-size="8.2" font-weight="600" fill="${t.greenText}">ΔY = 3.2</text>`,
        `  <!-- Main line segment -->`,
        `  <line x1="70.4" y1="107" x2="155.2" y2="72.4" stroke="#2ea8e5" stroke-width="2.4" stroke-linecap="round"/>`,
        dot(t, 70.4, 107, 3.6, "#2ea8e5"),
        dot(t, 155.2, 72.4, 3.6, "#2ea8e5"),
        `  <text x="103" y="81" font-family="${FONT_MONO}" font-size="8.5" font-weight="700" fill="${t.skyText}" text-anchor="end">d = 5.12</text>`,
        `  <text x="64" y="102" font-family="${FONT_MONO}" font-size="7.2" fill="${t.fgMuted}" text-anchor="end">P1</text>`,
        `  <text x="155" y="63" font-family="${FONT_MONO}" font-size="7.2" fill="${t.fgMuted}" text-anchor="middle">P2</text>`
      ],
      "d=5.12 | ΔX=4.0, ΔY=3.2"
    )
  );

  // 4. Polyline (O)
  writeSVG(
    t,
    "tool-polyline.svg",
    toolFrame(
      t,
      "Polyline",
      "O",
      [
        `  <!-- Shaded AUC between open polyline and dashed teal baseline -->`,
        `  <polygon points="40,104 66,88 92,46 118,74 146,110 146,110 92,108 40,104" fill="#14b8a6" fill-opacity="${t.aucFillOpacity}"/>`,
        `  <!-- Dashed AUC baseline -->`,
        `  <polyline points="34,104 92,108 156,111" fill="none" stroke="#14b8a6" stroke-width="1.6" stroke-dasharray="4,3"/>`,
        `  <!-- Open polyline curve -->`,
        `  <polyline points="40,104 66,88 92,46 118,74 146,110" fill="none" stroke="#2ea8e5" stroke-width="2.2" stroke-linejoin="round"/>`,
        dot(t, 40, 104, 2.8, "#2ea8e5"),
        dot(t, 66, 88, 2.8, "#2ea8e5"),
        dot(t, 92, 46, 2.8, "#2ea8e5"),
        dot(t, 118, 74, 2.8, "#2ea8e5"),
        dot(t, 146, 110, 2.8, "#2ea8e5"),
        `  <text x="92" y="92" font-family="${FONT_MONO}" font-size="8" font-weight="700" fill="${t.tealText}" text-anchor="middle">AUC=42.8</text>`,
        `  <text x="155" y="121" font-family="${FONT_UI}" font-size="7.2" fill="${t.tealText}" text-anchor="end">baseline</text>`,
        `  <!-- Closed loop polygon -->`,
        `  <polygon points="168,84 190,48 228,58 214,98" fill="#2ea8e5" fill-opacity="${t.polyFillOpacity}" stroke="#2ea8e5" stroke-width="2" stroke-linejoin="round"/>`,
        dot(t, 168, 84, 2.6, "#2ea8e5"),
        dot(t, 190, 48, 2.6, "#2ea8e5"),
        dot(t, 228, 58, 2.6, "#2ea8e5"),
        dot(t, 214, 98, 2.6, "#2ea8e5"),
        `  <text x="199" y="76" font-family="${FONT_MONO}" font-size="7.6" font-weight="700" fill="${t.skyText}" text-anchor="middle">A=18.5</text>`
      ],
      "AUC=42.8 | Area=18.5"
    )
  );

  // 5. Angle (A)
  {
    const vx = 88, vy = 112;
    const deg = 54.2;
    const rad = (deg * Math.PI) / 180;
    const p1x = 204, p1y = 112;
    const p2x = (vx + 98 * Math.cos(rad)).toFixed(1);
    const p2y = (vy - 98 * Math.sin(rad)).toFixed(1);
    const rArc = 34;
    const ax1 = (vx + rArc).toFixed(1);
    const ay1 = vy.toFixed(1);
    const ax2 = (vx + rArc * Math.cos(rad)).toFixed(1);
    const ay2 = (vy - rArc * Math.sin(rad)).toFixed(1);
    const lx = (vx + 51 * Math.cos(rad / 2)).toFixed(1);
    const ly = (vy - 51 * Math.sin(rad / 2) + 3).toFixed(1);

    writeSVG(
      t,
      "tool-angle.svg",
      toolFrame(
        t,
        "Angle",
        "A",
        [
          `  <!-- Angle rays -->`,
          `  <polyline points="${p1x},${p1y} ${vx},${vy} ${p2x},${p2y}" fill="none" stroke="#2ea8e5" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>`,
          `  <!-- Wrapped angle arc -->`,
          `  <path d="M ${ax1} ${ay1} A ${rArc} ${rArc} 0 0 0 ${ax2} ${ay2}" fill="none" stroke="#f59e0b" stroke-width="2.2"/>`,
          `  <text x="${lx}" y="${ly}" font-family="${FONT_MONO}" font-size="9.5" font-weight="700" fill="${t.amberText}">54.2°</text>`,
          dot(t, p1x, p1y, 3.6, "#2ea8e5"),
          dot(t, vx, vy, 3.8, "#f59e0b"),
          dot(t, p2x, p2y, 3.6, "#2ea8e5"),
          `  <text x="${p1x}" y="${p1y + 13}" font-family="${FONT_MONO}" font-size="7.5" fill="${t.fgMuted}" text-anchor="middle">P1</text>`,
          `  <text x="${vx - 7}" y="${vy + 13}" font-family="${FONT_MONO}" font-size="7.5" fill="${t.fgMuted}" text-anchor="middle">Vertex</text>`,
          `  <text x="${p2x}" y="${Number(p2y) - 7}" font-family="${FONT_MONO}" font-size="7.5" fill="${t.fgMuted}" text-anchor="middle">P2</text>`
        ],
        "θ = 54.2° (0.946 rad)",
        t.amberPillFill,
        t.amberPillFg,
        t.amberPillStroke
      )
    );
  }

  // 6. Circle (C)
  {
    const cx = 132, cy = 80, r = 42;
    const p1 = [cx, cy - r];
    const p2 = [Number((cx + r * Math.cos(Math.PI / 6)).toFixed(1)), Number((cy + r * Math.sin(Math.PI / 6)).toFixed(1))];
    const p3 = [Number((cx + r * Math.cos((5 * Math.PI) / 6)).toFixed(1)), Number((cy + r * Math.sin((5 * Math.PI) / 6)).toFixed(1))];
    writeSVG(
      t,
      "tool-circle.svg",
      toolFrame(
        t,
        "Circle",
        "C",
        [
          `  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#2ea8e5" fill-opacity="${t.circleFillOpacity}" stroke="#2ea8e5" stroke-width="2.2"/>`,
          `  <!-- Center crosshair -->`,
          `  <line x1="${cx - 5}" y1="${cy}" x2="${cx + 5}" y2="${cy}" stroke="${t.skyText}" stroke-width="1.2"/>`,
          `  <line x1="${cx}" y1="${cy - 5}" x2="${cx}" y2="${cy + 5}" stroke="${t.skyText}" stroke-width="1.2"/>`,
          `  <!-- Radius guide -->`,
          `  <line x1="${cx}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4,2.5"/>`,
          `  <text x="${cx + r / 2}" y="${cy - 5}" font-family="${FONT_MONO}" font-size="8.2" font-weight="700" fill="${t.amberText}" text-anchor="middle">r=2.40</text>`,
          dot(t, p1[0], p1[1], 3.3, "#2ea8e5"),
          dot(t, p2[0], p2[1], 3.3, "#2ea8e5"),
          dot(t, p3[0], p3[1], 3.3, "#2ea8e5"),
          `  <text x="${p1[0] + 10}" y="${p1[1] - 1}" font-family="${FONT_MONO}" font-size="7.2" fill="${t.fgMuted}">p1</text>`,
          `  <text x="${p2[0] + 7}" y="${p2[1] + 5}" font-family="${FONT_MONO}" font-size="7.2" fill="${t.fgMuted}">p2</text>`,
          `  <text x="${p3[0] - 8}" y="${p3[1] + 5}" font-family="${FONT_MONO}" font-size="7.2" fill="${t.fgMuted}" text-anchor="end">p3</text>`
        ],
        "r=2.40 | d=4.80 | A=18.1"
      )
    );
  }

  // 4 Workflow Context Menu SVGs
  buildContextMenuSVG(t, "menu-calibrate.svg", "ZotMeasure Calibrate (2) context menu", 224, [
    { label: "Scale Bar", key: "b" },
    { label: "Cal X", key: "x", active: true },
    { label: "Cal Y", key: "y" },
    "---",
    { label: "Y2", key: "d" },
    { label: "4-Pt Warp", key: "w" },
    { label: "Polar", key: "q" },
    { label: "Ternary", key: "t" },
    { label: "Baseline", key: "n" },
    "---",
    { label: "Edit…", key: "u" },
    "---",
    { label: "Link Axis to Plot…", key: "k" }
  ]);

  buildContextMenuSVG(t, "menu-measure.svg", "ZotMeasure Measure (3) context menu", 204, [
    { label: "Select", key: "s" },
    { label: "Point", key: "p", active: true },
    { label: "Line", key: "l" },
    { label: "Polyline", key: "o" },
    { label: "Angle", key: "a" },
    { label: "Circle", key: "c" }
  ]);

  buildContextMenuSVG(t, "menu-import.svg", "ZotMeasure Import (5) context menu", 214, [
    { label: "From Zotero", key: "z" },
    { label: "From JSON File…", key: "j" }
  ]);

  buildContextMenuSVG(t, "menu-export.svg", "ZotMeasure Export (6) context menu", 284, [
    { label: "Copy TSV (Excel/Sheets)", key: "t" },
    { label: "Copy Markdown Table", key: "d" },
    { label: "Copy LaTeX Table", key: "k" },
    "---",
    { label: "Export CSV…", key: "v" },
    { label: "Export Points CSV (Tidy)…", key: "i" },
    { label: "Export Synced Wide CSV…", key: "s" },
    { label: "Export Markdown…", key: "w" },
    { label: "Export JSON…", key: "j" },
    { label: "Export Active Plot SVG…", key: "u" },
    { label: "Export Active Plot PNG (with PDF)…", key: "p" },
    { label: "Export Active Plot SVG (with PDF)…", key: "g" },
    { label: "Create Child Note", key: "h" },
    { label: "Batch Export Selected Items (CSV)…", key: "b" }
  ]);
}

buildAllForTheme(THEMES.light);
buildAllForTheme(THEMES.dark);
console.log("Generated 12 light SVGs in", LIGHT_DIR, "and 12 dark SVGs in", DARK_DIR);
