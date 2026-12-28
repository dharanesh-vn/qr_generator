/**
 * ZenQR — script.js
 * ═══════════════════════════════════════════════════════════════
 *
 * QR Library : qrcodejs (davidshimjs) via cdnjs
 *              → window.QRCode — class-based, renders to canvas/img
 *              → Most reliable cross-browser CDN QR library
 *
 * QR Output  : qrcodejs renders a hidden canvas → we trace its
 *              pixel data → build a clean, scalable SVG manually.
 *              This gives: ✓ working generation, ✓ true SVG export,
 *              ✓ high-res PNG export, ✓ enforced quiet zone.
 *
 * Standards  : ISO/IEC 18004 — black (#000) on white (#fff) only.
 *
 * ═══════════════════════════════════════════════════════════════
 */

'use strict';

/* ─────────────────────────────────────────────────────────────
   LIBRARY GUARD
   If qrcodejs failed to load (network issue, CDN down), surface
   a clear message instead of crashing with a cryptic JS error.
───────────────────────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
  if (typeof QRCode === 'undefined') {
    const t = document.getElementById('toast');
    if (t) {
      t.textContent = '⚠ QR library failed to load — check your internet connection and refresh.';
      t.className = 'toast err show';
    }
    console.error('[ZenQR] qrcodejs not loaded. Is cdnjs reachable?');
    return;
  }
  initApp();
});

/* ─────────────────────────────────────────────────────────────
   CONSTANTS
───────────────────────────────────────────────────────────── */
const QR_DARK  = '#000000';
const QR_LIGHT = '#ffffff';
const HIST_KEY = 'zenqr_v4';
const HIST_MAX = 40;

// Approximate max bytes per ECC level (QR spec, alphanumeric mode)
const ECC_CAP = { L: 4296, M: 3391, Q: 2420, H: 1852 };

// qrcodejs CorrectLevel — resolved after library loads
let ECC_MAP = {};

/* ─────────────────────────────────────────────────────────────
   STATE
───────────────────────────────────────────────────────────── */
let svgString  = null;  // current SVG markup string
let exportCanvas = null; // offscreen canvas for PNG export
let historyArr = [];
let toastTimer = null;

/* ─────────────────────────────────────────────────────────────
   MAIN INIT  (called once qrcodejs is confirmed loaded)
───────────────────────────────────────────────────────────── */
function initApp() {
  /* Map ECC levels after library is confirmed available */
  ECC_MAP = {
    L: QRCode.CorrectLevel.L,
    M: QRCode.CorrectLevel.M,
    Q: QRCode.CorrectLevel.Q,
    H: QRCode.CorrectLevel.H
  };

  /* DOM refs */
  const $ = id => document.getElementById(id);
  const qrText        = $('qrText');
  const sizeSelect    = $('sizeSelect');
  const eccSelect     = $('eccSelect');
  const quietSelect   = $('quietSelect');
  const fmtSelect     = $('fmtSelect');
  const roundedChk    = $('roundedChk');
  const generateBtn   = $('generateBtn');
  const dlSvgBtn      = $('dlSvgBtn');
  const dlPngBtn      = $('dlPngBtn');
  const copyBtn       = $('copyBtn');
  const shareBtn      = $('shareBtn');
  const clearBtn      = $('clearBtn');
  const qrStage       = $('qrStage');
  const qrIdle        = $('qrIdle');
  const qrOut         = $('qrOut');
  const badgeRow      = $('badgeRow');
  const printTip      = $('printTip');
  const histList      = $('histList');
  const histCount     = $('histCount');
  const clearHistBtn  = $('clearHistBtn');
  const exportHistBtn = $('exportHistBtn');
  const importHistBtn = $('importHistBtn');
  const importFile    = $('importFile');
  const histSearch    = $('histSearch');
  const charDisplay   = $('charDisplay');
  const charHint      = $('charHint');
  const themeSwitch   = $('themeSwitch');
  const toastEl       = $('toast');

  /* ── Helpers ─────────────────────────────────────────────── */

  function showToast(msg, type = 'info') {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.className   = `toast ${type} show`;
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3400);
  }

  function escHtml(str) {
    return String(str).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fileStamp() {
    return new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 15);
  }

  function setExportEnabled(on) {
    [dlSvgBtn, dlPngBtn, copyBtn, shareBtn].forEach(b => (b.disabled = !on));
  }

  /* ── Character counter ───────────────────────────────────── */

  function updateCharCounter() {
    const len = qrText.value.length;
    const cap = ECC_CAP[eccSelect.value] || 2953;
    const pct = len / cap;
    charDisplay.textContent = `${len} / 2953`;
    charDisplay.className   =
      'char-num mono' + (pct > 0.9 ? ' danger' : pct > 0.7 ? ' warn' : '');
    if (!len)        charHint.textContent = '';
    else if (pct > 0.9) charHint.textContent = '⚠ Near capacity';
    else if (len > 80)  charHint.textContent = 'H ECC recommended for print';
    else                charHint.textContent = '';
  }

  /* ══════════════════════════════════════════════════════════
     QR CANVAS RENDERING (via qrcodejs)
     ════════════════════════════════════════════════════════ */

  /**
   * renderToCanvas(text, size, ecc) → Promise<HTMLCanvasElement>
   *
   * Creates a hidden off-screen div, lets qrcodejs render into it,
   * then extracts/normalises a <canvas> regardless of browser.
   *
   * qrcodejs uses <canvas> on most browsers and falls back to
   * <img> on IE/older webkit — we handle both cases.
   */
  function renderToCanvas(text, size, ecc) {
    return new Promise((resolve, reject) => {
      const host = document.createElement('div');
      host.style.cssText =
        'position:fixed;left:-99999px;top:-99999px;' +
        `width:${size}px;height:${size}px;overflow:hidden;`;
      document.body.appendChild(host);

      let done = false;

      const cleanup = () => {
        if (document.body.contains(host)) document.body.removeChild(host);
      };

      const finish = (result) => {
        if (done) return;
        done = true;
        cleanup();
        resolve(result);
      };

      const fail = (reason) => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error(reason));
      };

      // Hard timeout fallback
      const timeout = setTimeout(() => fail('QR generation timed out (8 s).'), 8000);

      try {
        new QRCode(host, {
          text,
          width:        size,
          height:       size,
          colorDark:    QR_DARK,
          colorLight:   QR_LIGHT,
          correctLevel: ECC_MAP[ecc] || QRCode.CorrectLevel.M
        });
      } catch (e) {
        clearTimeout(timeout);
        fail('qrcodejs error: ' + (e.message || e));
        return;
      }

      /* Extract canvas/img from the host div.
         qrcodejs renders synchronously but paints asynchronously,
         so we poll via rAF until the element appears. */
      function extract() {
        const canvas = host.querySelector('canvas');
        const img    = host.querySelector('img');

        if (canvas && canvas.width > 0) {
          clearTimeout(timeout);
          finish(canvas);
          return;
        }

        if (img && img.src) {
          if (img.complete && img.naturalWidth > 0) {
            clearTimeout(timeout);
            const c   = document.createElement('canvas');
            c.width   = size; c.height = size;
            const ctx = c.getContext('2d');
            ctx.fillStyle = QR_LIGHT;
            ctx.fillRect(0, 0, size, size);
            ctx.drawImage(img, 0, 0, size, size);
            finish(c);
            return;
          }
          img.onload = () => {
            clearTimeout(timeout);
            const c   = document.createElement('canvas');
            c.width   = size; c.height = size;
            const ctx = c.getContext('2d');
            ctx.fillStyle = QR_LIGHT;
            ctx.fillRect(0, 0, size, size);
            ctx.drawImage(img, 0, 0, size, size);
            finish(c);
          };
          img.onerror = () => {
            clearTimeout(timeout);
            fail('QR image element failed to load.');
          };
          return; // wait for onload
        }

        requestAnimationFrame(extract); // try again next frame
      }

      // Two frames grace period for qrcodejs to initialise
      requestAnimationFrame(() => requestAnimationFrame(extract));
    });
  }

  /* ══════════════════════════════════════════════════════════
     QUIET ZONE ENFORCEMENT
     ════════════════════════════════════════════════════════ */

  /**
   * enforceQuietZone(src, marginModules, targetSize) → HTMLCanvasElement
   *
   * qrcodejs always adds 4 modules of quiet zone internally.
   * This function:
   *   1. Finds the bounding box of the actual QR content (dark pixels)
   *   2. Crops to that content
   *   3. Re-renders onto a new canvas adding exactly `marginModules`
   *      modules of white padding on every side.
   */
  function enforceQuietZone(src, marginModules, targetSize) {
    const ctx  = src.getContext('2d');
    const W    = src.width;
    const imgd = ctx.getImageData(0, 0, W, W);
    const px   = imgd.data;

    // Find bounding box of dark (R < 128) pixels
    let x0 = W, y0 = W, x1 = 0, y1 = 0;
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        if (px[(y * W + x) * 4] < 128) {
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x > x1) x1 = x;
          if (y > y1) y1 = y;
        }
      }
    }

    // No dark pixels found → return original
    if (x1 === 0 && y1 === 0) return src;

    const contentW = x1 - x0 + 1;
    const contentH = y1 - y0 + 1;

    // Estimate module size in pixels
    // contentW ≈ numModules * modPx  (numModules for a V1 QR ≈ 21)
    // Use a conservative lower bound of 17 to avoid over-clipping
    const estModPx = Math.max(1, Math.min(
      Math.floor(contentW / 17),
      Math.floor(contentH / 17)
    ));
    const marginPx = marginModules * estModPx;

    const out    = document.createElement('canvas');
    out.width    = targetSize;
    out.height   = targetSize;
    const outCtx = out.getContext('2d');

    // Fill white
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, targetSize, targetSize);

    // Draw content portion scaled to (targetSize - 2*marginPx)
    const drawSize = targetSize - marginPx * 2;
    if (drawSize < 50) {
      // Margin too large — just draw the whole source
      outCtx.drawImage(src, 0, 0, targetSize, targetSize);
      return out;
    }

    outCtx.imageSmoothingEnabled = false;
    outCtx.drawImage(
      src,
      x0, y0, contentW, contentH,        // source: content only
      marginPx, marginPx, drawSize, drawSize  // dest: with our margin
    );

    return out;
  }

  /* ══════════════════════════════════════════════════════════
     CANVAS → SVG  (pixel trace)
     ════════════════════════════════════════════════════════ */

  /**
   * buildSVG(canvas, rounded) → string
   *
   * Reads the canvas pixel grid, detects the module size,
   * builds a compact SVG using horizontal <rect> runs.
   *
   * Output is a self-contained, viewBox-based SVG that:
   *   • Has explicit white background rect
   *   • Uses shape-rendering="crispEdges" for pixel-perfect output
   *   • Is fully scalable (no fixed width/height attributes)
   *   • Optionally clips to rounded corners via <clipPath>
   */
  function buildSVG(canvas, rounded) {
    const ctx  = canvas.getContext('2d');
    const W    = canvas.width;
    const H    = canvas.height;
    const imgd = ctx.getImageData(0, 0, W, H);
    const px   = imgd.data;

    // ── Detect module size ──
    // Scan rows in the middle third to find the smallest dark run
    let modPx = 1;
    const rowScan = [
      Math.floor(H * 0.10),
      Math.floor(H * 0.20),
      Math.floor(H * 0.50)
    ];
    outer:
    for (const y of rowScan) {
      for (let x = 0; x < W; x++) {
        if (px[(y * W + x) * 4] < 80) {
          let run = 0;
          while (x + run < W && px[(y * W + x + run) * 4] < 80) run++;
          if (run >= 1) { modPx = run; break outer; }
        }
      }
    }

    const cols = Math.round(W / modPx);
    const rows = Math.round(H / modPx);

    // ── Build boolean module grid ──
    const grid = new Uint8Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = Math.floor(c * modPx + modPx * 0.5);
        const sy = Math.floor(r * modPx + modPx * 0.5);
        // Clamp to canvas bounds
        const bx = Math.min(sx, W - 1);
        const by = Math.min(sy, H - 1);
        grid[r * cols + c] = (px[(by * W + bx) * 4] < 128) ? 1 : 0;
      }
    }

    // ── Build SVG rects (merge horizontal runs) ──
    const rx = rounded ? Math.max(0.5, modPx * 0.28) : 0;
    let rects = '';

    for (let r = 0; r < rows; r++) {
      let c = 0;
      while (c < cols) {
        if (!grid[r * cols + c]) { c++; continue; }
        let runLen = 1;
        while (c + runLen < cols && grid[r * cols + c + runLen]) runLen++;

        const x = c * modPx;
        const y = r * modPx;
        const w = runLen * modPx;

        rects += rx > 0
          ? `<rect x="${x}" y="${y}" width="${w}" height="${modPx}" rx="${rx}" ry="${rx}"/>`
          : `<rect x="${x}" y="${y}" width="${w}" height="${modPx}"/>`;

        c += runLen;
      }
    }

    // ── Assemble SVG ──
    const clipId   = 'rc';
    const cornerR  = Math.round(Math.min(W, H) * 0.06);
    const clipDefs = rounded
      ? `<defs><clipPath id="${clipId}"><rect width="${W}" height="${H}" rx="${cornerR}" ry="${cornerR}"/></clipPath></defs>`
      : '';
    const gOpen  = rounded ? `<g clip-path="url(#${clipId})" fill="#000">` : '<g fill="#000">';

    return (
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">\n` +
      (clipDefs ? `  ${clipDefs}\n` : '') +
      `  <rect width="${W}" height="${H}" fill="#fff"/>\n` +
      `  ${gOpen}${rects}</g>\n` +
      `</svg>`
    );
  }

  /* ── Rounded mask on export canvas ──────────────────────── */
  function applyRoundedMask(canvas) {
    const ctx = canvas.getContext('2d');
    const W   = canvas.width, H = canvas.height;
    const r   = Math.min(W, H) * 0.06;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.moveTo(r, 0);        ctx.lineTo(W - r, 0);  ctx.quadraticCurveTo(W, 0,   W, r);
    ctx.lineTo(W, H - r);   ctx.quadraticCurveTo(W, H,   W - r, H);
    ctx.lineTo(r, H);        ctx.quadraticCurveTo(0, H,   0, H - r);
    ctx.lineTo(0, r);        ctx.quadraticCurveTo(0, 0,   r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ── Flatten canvas with white background ────────────────── */
  function flattenCanvas(src) {
    const out = document.createElement('canvas');
    out.width = src.width; out.height = src.height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);
    return out;
  }

  /* ── Show preview badges ─────────────────────────────────── */
  function showBadges(ecc, size, rounded) {
    badgeRow.innerHTML =
      `<span class="badge b-fmt">SVG + PNG</span>` +
      `<span class="badge b-size">${size}px</span>` +
      `<span class="badge b-ecc">ECC ${ecc}</span>` +
      (rounded ? `<span class="badge b-rnd">Rounded</span>` : '');
  }

  /* ══════════════════════════════════════════════════════════
     GENERATE
     ════════════════════════════════════════════════════════ */

  async function generate() {
    const text   = qrText.value.trim();
    if (!text) {
      showToast('Enter some text or a URL first.', 'err');
      qrText.focus();
      return;
    }

    const size    = parseInt(sizeSelect.value, 10)  || 512;
    const ecc     = eccSelect.value                  || 'M';
    const margin  = parseInt(quietSelect.value, 10)  || 4;
    const rounded = roundedChk.checked;

    // ── Show spinner ──
    qrIdle.style.display = 'none';
    qrOut.className      = 'qr-out show';
    qrOut.innerHTML      = '<div class="spinner"></div>';
    qrStage.classList.remove('has-qr');
    badgeRow.innerHTML   = '';
    printTip.classList.add('hidden');
    setExportEnabled(false);

    try {
      // 1 — Render QR to canvas via qrcodejs
      const raw = await renderToCanvas(text, size, ecc);

      // 2 — Enforce quiet zone (re-crops + re-margins)
      const canvas = enforceQuietZone(raw, margin, size);

      // 3 — Apply rounded mask to export canvas if needed
      if (rounded) applyRoundedMask(canvas);

      // 4 — Build SVG from pixel data
      const svg = buildSVG(canvas, rounded);

      // 5 — Store for export
      svgString    = svg;
      exportCanvas = canvas;

      // 6 — Inject SVG into preview
      qrOut.innerHTML = svg;
      const svgEl = qrOut.querySelector('svg');
      if (svgEl) svgEl.style.cssText = 'max-width:100%;max-height:340px;height:auto;display:block;';

      // 7 — Update UI
      qrStage.classList.add('has-qr');
      setExportEnabled(true);
      showBadges(ecc, size, rounded);
      printTip.classList.remove('hidden');

      // 8 — Save to history
      addToHistory(text, svg, ecc, size, margin);

      showToast('QR code generated!', 'ok');

    } catch (err) {
      console.error('[ZenQR] generate():', err);
      qrOut.innerHTML = `
        <div style="text-align:center;padding:28px 20px">
          <i class="fas fa-triangle-exclamation"
             style="font-size:2rem;color:#ef4444;display:block;margin-bottom:10px"></i>
          <strong style="font-size:.9rem;color:#374151;display:block;margin-bottom:4px">
            Generation failed
          </strong>
          <span style="font-size:.75rem;color:#9ca3af">
            ${escHtml(err.message || 'Unknown error')}
          </span>
        </div>`;
      showToast('Failed: ' + (err.message || 'unknown error'), 'err');
    }
  }

  /* ══════════════════════════════════════════════════════════
     EXPORT ACTIONS
     ════════════════════════════════════════════════════════ */

  function downloadSVG() {
    if (!svgString) { showToast('Generate a QR code first.', 'err'); return; }
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = Object.assign(document.createElement('a'), {
      href: url, download: `zenqr_${fileStamp()}.svg`
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('SVG downloaded — print at any size!', 'ok');
  }

  function downloadPNG() {
    if (!exportCanvas) { showToast('Generate a QR code first.', 'err'); return; }
    const a = Object.assign(document.createElement('a'), {
      download: `zenqr_${fileStamp()}.png`,
      href: flattenCanvas(exportCanvas).toDataURL('image/png')
    });
    a.click();
    showToast(`PNG downloaded (${exportCanvas.width} × ${exportCanvas.height} px)`, 'ok');
  }

  async function copyQR() {
    if (!exportCanvas) { showToast('Generate a QR code first.', 'err'); return; }
    try {
      const blob = await new Promise(res => flattenCanvas(exportCanvas).toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('Image copied to clipboard!', 'ok');
    } catch {
      // Fallback: copy SVG text (works without HTTPS restriction)
      if (svgString) {
        try {
          await navigator.clipboard.writeText(svgString);
          showToast('SVG markup copied (image copy needs HTTPS).', 'info');
        } catch {
          showToast('Copy failed — please download instead.', 'err');
        }
      } else {
        showToast('Copy failed — please download instead.', 'err');
      }
    }
  }

  async function shareQR() {
    if (!exportCanvas) { showToast('Generate a QR code first.', 'err'); return; }
    try {
      const flat = flattenCanvas(exportCanvas);
      const blob = await new Promise(res => flat.toBlob(res, 'image/png'));
      const file = new File([blob], 'zenqr.png', { type: 'image/png' });
      const data = {
        title: 'ZenQR Code',
        text:  qrText.value.trim().slice(0, 120),
        files: [file]
      };
      if (navigator.share && navigator.canShare?.(data)) {
        await navigator.share(data);
        showToast('Shared!', 'ok');
      } else if (navigator.share) {
        // File sharing not supported (e.g. desktop Safari) — share text only
        await navigator.share({ title: data.title, text: data.text });
        showToast('Shared (file not supported in this browser).', 'info');
      } else {
        showToast('Web Share not supported in this browser.', 'err');
      }
    } catch (e) {
      if (e.name !== 'AbortError') showToast('Share failed.', 'err');
    }
  }

  function clearAll() {
    qrText.value      = '';
    svgString         = null;
    exportCanvas      = null;
    qrOut.className   = 'qr-out';
    qrOut.innerHTML   = '';
    qrIdle.style.display = '';
    qrStage.classList.remove('has-qr');
    badgeRow.innerHTML   = '';
    printTip.classList.add('hidden');
    setExportEnabled(false);
    updateCharCounter();
    showToast('Cleared', 'info');
  }

  /* ══════════════════════════════════════════════════════════
     HISTORY
     Stores: text, svg (for thumbnail), ecc, size, margin, ts
     SVG string is small text — far leaner than base64 PNG blobs.
     ════════════════════════════════════════════════════════ */

  function loadHistory() {
    try {
      historyArr = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
    } catch {
      historyArr = [];
    }
    renderHistory();
  }

  function persistHistory() {
    try {
      localStorage.setItem(HIST_KEY, JSON.stringify(historyArr.slice(0, HIST_MAX)));
    } catch {
      // Storage quota — trim aggressively and retry
      historyArr = historyArr.slice(0, 15);
      try { localStorage.setItem(HIST_KEY, JSON.stringify(historyArr)); } catch { /* full */ }
    }
    renderHistory();
  }

  function addToHistory(text, svg, ecc, size, margin) {
    // Deduplicate by exact text
    const existing = historyArr.findIndex(h => h.text === text);
    if (existing !== -1) historyArr.splice(existing, 1);
    historyArr.unshift({ text, svg, ecc, size, margin, ts: Date.now() });
    persistHistory();
  }

  function renderHistory() {
    const term  = (histSearch.value || '').toLowerCase().trim();
    const items = historyArr.filter(h => h.text.toLowerCase().includes(term));
    histCount.textContent = historyArr.length;

    if (!items.length) {
      histList.innerHTML = `
        <div class="hist-empty">
          <i class="fas fa-clock-rotate-left" aria-hidden="true"></i>
          <p>${historyArr.length === 0 ? 'No QR codes yet' : 'No matches found'}</p>
        </div>`;
      return;
    }

    histList.innerHTML = items.map((item, idx) => {
      const short = item.text.length > 40
        ? item.text.slice(0, 37) + '…'
        : item.text;
      const date = new Date(item.ts).toLocaleString(undefined, {
        dateStyle: 'short', timeStyle: 'short'
      });
      return `
        <div class="hist-item" data-idx="${idx}" tabindex="0" role="button"
             aria-label="Load: ${escHtml(short)}">
          <div class="hist-thumb" aria-hidden="true">${item.svg || ''}</div>
          <div class="hist-info">
            <div class="hist-text">${escHtml(short)}</div>
            <div class="hist-meta">
              <span>${escHtml(item.ecc || 'M')} ECC</span>
              <span>${item.size || 512}px</span>
              <span>${date}</span>
            </div>
          </div>
          <button class="hist-del" data-idx="${idx}"
                  title="Delete" aria-label="Delete this entry">
            <i class="fas fa-xmark" aria-hidden="true"></i>
          </button>
        </div>`;
    }).join('');

    // Click / keyboard to load
    histList.querySelectorAll('.hist-item').forEach(el => {
      const handler = e => {
        if (e.target.closest('.hist-del')) return;
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const item = items[+el.dataset.idx];
        if (item) recallHistoryItem(item);
      };
      el.addEventListener('click', handler);
      el.addEventListener('keydown', handler);
    });

    // Delete buttons
    histList.querySelectorAll('.hist-del').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const item = items[+btn.dataset.idx];
        const oi   = historyArr.findIndex(h => h.ts === item.ts);
        if (oi !== -1) {
          historyArr.splice(oi, 1);
          persistHistory();
          showToast('Entry deleted.', 'info');
        }
      });
    });
  }

  function recallHistoryItem(item) {
    qrText.value       = item.text;
    eccSelect.value    = item.ecc    || 'M';
    sizeSelect.value   = String(item.size   || 512);
    quietSelect.value  = String(item.margin || 4);
    updateCharCounter();
    generate();
    showToast('Loaded from history.', 'info');
  }

  function clearHistory() {
    if (!confirm('Delete all QR history? This cannot be undone.')) return;
    historyArr = [];
    persistHistory();
    showToast('History cleared.', 'info');
  }

  function exportHistoryJSON() {
    if (!historyArr.length) { showToast('History is empty.', 'err'); return; }
    // Strip SVG blobs from export to keep file size small
    const exportData = historyArr.map(({ svg, ...rest }) => rest);
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = Object.assign(document.createElement('a'), {
      href: url, download: `zenqr_history_${fileStamp()}.json`
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Exported ${historyArr.length} entries.`, 'ok');
  }

  function importHistoryJSON(file) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const imported = JSON.parse(e.target.result);
        if (!Array.isArray(imported)) throw new Error('Expected a JSON array.');
        const existing = new Set(historyArr.map(h => h.ts));
        const fresh    = imported.filter(h => h.text && h.ts && !existing.has(h.ts));
        historyArr     = [...fresh, ...historyArr].slice(0, HIST_MAX);
        persistHistory();
        showToast(`Imported ${fresh.length} new entries.`, 'ok');
      } catch (err) {
        showToast('Import failed: ' + err.message, 'err');
      }
    };
    reader.readAsText(file);
  }

  /* ══════════════════════════════════════════════════════════
     THEME
     ════════════════════════════════════════════════════════ */

  function initTheme() {
    const saved = localStorage.getItem('zenqr_theme');
    // If no preference saved, follow OS
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = saved === 'dark' || (!saved && prefersDark);
    document.body.classList.toggle('dark', dark);
    themeSwitch.checked = dark;
  }

  function applyTheme() {
    const dark = themeSwitch.checked;
    document.body.classList.toggle('dark', dark);
    localStorage.setItem('zenqr_theme', dark ? 'dark' : 'light');
  }

  // React to OS theme changes (only if user hasn't set preference)
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    if (!localStorage.getItem('zenqr_theme')) {
      document.body.classList.toggle('dark', e.matches);
      themeSwitch.checked = e.matches;
    }
  });

  /* ══════════════════════════════════════════════════════════
     EVENT WIRING
     ════════════════════════════════════════════════════════ */

  generateBtn  .addEventListener('click',  generate);
  dlSvgBtn     .addEventListener('click',  downloadSVG);
  dlPngBtn     .addEventListener('click',  downloadPNG);
  copyBtn      .addEventListener('click',  copyQR);
  shareBtn     .addEventListener('click',  shareQR);
  clearBtn     .addEventListener('click',  clearAll);
  clearHistBtn .addEventListener('click',  clearHistory);
  exportHistBtn.addEventListener('click',  exportHistoryJSON);
  importHistBtn.addEventListener('click',  () => importFile.click());
  importFile   .addEventListener('change', e => {
    if (e.target.files[0]) importHistoryJSON(e.target.files[0]);
    e.target.value = '';
  });
  histSearch   .addEventListener('input',  renderHistory);
  eccSelect    .addEventListener('change', updateCharCounter);
  qrText       .addEventListener('input',  updateCharCounter);
  themeSwitch  .addEventListener('change', applyTheme);

  // Ctrl/Cmd + Enter → generate
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      generate();
    }
  });

  /* ══════════════════════════════════════════════════════════
     INIT
     ════════════════════════════════════════════════════════ */
  initTheme();
  loadHistory();
  updateCharCounter();
}