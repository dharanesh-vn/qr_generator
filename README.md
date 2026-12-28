# ZenQR — Smart QR Code Generator

---

## Table of Contents

1. [Overview](#overview)
2. [Features](#features)
3. [Project Structure](#project-structure)
4. [How It Works](#how-it-works)
5. [Running Locally](#running-locally)
6. [Deploying to Vercel](#deploying-to-vercel)
7. [How to Use the App](#how-to-use-the-app)
8. [Export Formats Explained](#export-formats-explained)
9. [Settings Reference](#settings-reference)
10. [Browser Support](#browser-support)
11. [Technical Notes](#technical-notes)
12. [Privacy](#privacy)

---

## Overview

ZenQR is a production-grade, zero-dependency QR code generator that runs entirely in your browser.
No server. No uploads. No tracking. Every QR code is generated locally using pixel-perfect
ISO-standard encoding, then exported as a scalable SVG (ideal for print) and high-resolution PNG.

---

## Features

| Feature | Detail |
|---|---|
| **SVG output** | Infinitely scalable — print on a business card or a billboard |
| **PNG output** | Up to 3508 × 3508 px (A4 at 300 DPI) |
| **ISO 18004 compliant** | Black on white, quiet zone enforced, correct ECC levels |
| **Quiet zone control** | 2 / 4 (ISO standard) / 6 / 8 modules |
| **Error correction** | L · M · Q · H — user selectable |
| **History** | Up to 40 entries, searchable, export/import as JSON |
| **Dark / Light theme** | Follows OS preference, user-overridable, persisted |
| **Keyboard shortcut** | `Ctrl + Enter` (or `Cmd + Enter` on Mac) to generate |
| **Native share** | Share PNG via Web Share API (mobile / supported browsers) |
| **Clipboard copy** | Copy as image (HTTPS) or SVG text (fallback) |
| **Print support** | `Ctrl+P` hides all UI, centres the QR code |
| **Zero backend** | Pure HTML + CSS + JS — no framework, no build step |
| **Vercel-ready** | `vercel.json` included with caching + security headers |

---

## Project Structure

```
qr-code-generator/
│
├── index.html          ← Single-page application entry point
│
├── css/
│   └── style.css       ← All styles (variables, layout, components, dark mode, responsive)
│
├── js/
│   └── script.js       ← All application logic (QR generation, SVG builder, history, theme)
│
├── vercel.json         ← Vercel deployment config (routing, caching, security headers)
│
└── README.md           ← This file
```

No `node_modules`. No `package.json`. No bundler. Drop the folder onto any static host and it works.

---

## How It Works

### QR Generation Pipeline

```
User input
    │
    ▼
qrcodejs library (via cdnjs CDN)
    │  Renders QR into a hidden off-screen canvas
    │  Uses correct ECC level (L/M/Q/H)
    ▼
Quiet zone enforcement
    │  Detects bounding box of actual QR content
    │  Re-renders with user's chosen margin (2–8 modules)
    ▼
Pixel tracer → SVG builder
    │  Reads canvas pixel data
    │  Detects module size automatically
    │  Builds compact SVG using horizontal <rect> runs
    │  Adds white background rect, optional rounded clip
    ▼
Preview (SVG injected into DOM)
    │
    ├── SVG download  → Blob URL → <a download>
    ├── PNG download  → canvas.toDataURL() → <a download>
    ├── Clipboard     → canvas.toBlob() → ClipboardItem
    └── Share         → canvas.toBlob() → File → navigator.share()
```

### Why qrcodejs + manual SVG (not a dedicated SVG library)?

`qrcodejs` (davidshimjs) is the most battle-tested browser QR library — it works on every
major browser including older mobile browsers with zero configuration. It does not natively
output SVG, so we render to its canvas, read the pixel data, detect the module grid, and
reconstruct a clean scalable SVG ourselves. This gives us:

- ✅ Reliable QR generation (proven library, 10+ years of browser usage)
- ✅ True SVG output (infinitely scalable, print-safe)
- ✅ Full control over quiet zone, corner radius, background
- ✅ No abandoned or experimental dependencies

---

## Running Locally

### Option A — Python (zero install)

```bash
# Python 3
cd qr-code-generator
python -m http.server 8000
```

Then open: **http://localhost:8000**

### Option B — Node.js (npx, zero install)

```bash
cd qr-code-generator
npx serve .
```

Then open the URL shown in the terminal (usually http://localhost:3000).

### Option C — VS Code Live Server

1. Install the **Live Server** extension in VS Code
2. Right-click `index.html` → **Open with Live Server**

### Option D — Any static server

The app is pure static files. Serve the `qr-code-generator/` folder root from any HTTP
server (nginx, Apache, IIS, Caddy — anything).

> ⚠️ **Do not open `index.html` directly as a `file://` URL.**
> The clipboard copy feature requires HTTPS or localhost.
> Fonts and the QR library load from CDNs — you need a network connection.

---

## Deploying to Vercel

### Method 1 — Vercel CLI (recommended)

```bash
# Install Vercel CLI globally (once)
npm install -g vercel

# Inside the project folder
cd qr-code-generator
vercel

# Follow the prompts:
#   Set up and deploy? → Y
#   Which scope?       → your account
#   Link to existing?  → N
#   Project name?      → zenqr (or anything)
#   Directory?         → ./  (current directory)
```

Your app will be live at `https://zenqr-xxxx.vercel.app` in under 30 seconds.

### Method 2 — Vercel Dashboard (drag and drop)

1. Go to [vercel.com](https://vercel.com) and log in
2. Click **Add New → Project**
3. Click **Upload** and drag the entire `qr-code-generator/` folder
4. Click **Deploy**

Done. No configuration needed — `vercel.json` handles everything.

### Method 3 — GitHub → Vercel (continuous deployment)

1. Push the `qr-code-generator/` folder to a GitHub repository
2. Go to [vercel.com](https://vercel.com) → **Add New → Project**
3. Import your GitHub repo
4. Set **Root Directory** to `qr-code-generator` (if it's inside a larger repo)
   or leave blank if the repo root is the project folder
5. Click **Deploy**

Every `git push` to the main branch will auto-deploy.

### What `vercel.json` does

| Setting | Purpose |
|---|---|
| `@vercel/static` build | Serves as a pure static site (no serverless functions) |
| Security headers | `X-Frame-Options`, `X-XSS-Protection`, `Referrer-Policy`, etc. |
| CSS/JS cache headers | `Cache-Control: immutable` — browsers cache assets forever |
| HTML cache header | `must-revalidate` — always fresh HTML, cached assets |

---

## How to Use the App

### Step 1 — Enter your content (Section 01)

Type or paste anything into the **Content** box:
- A URL: `https://example.com`
- Plain text: `Hello, World!`
- Email: `mailto:name@example.com`
- Phone: `tel:+919876543210`
- WiFi credentials: `WIFI:T:WPA;S:MyNetwork;P:password;;`
- SMS: `SMSTO:+919876543210:Hello`
- vCard contact data

The character counter shows usage vs. the 2953-character maximum.

### Step 2 — Configure settings (Section 02)

| Setting | Recommendation |
|---|---|
| **Export Size** | 512px for web · 2048px for print · 3508px for A4 300 DPI |
| **Error Correction** | M (default) for most uses · Q/H if adding a logo or for stickers |
| **Quiet Zone** | 4 modules (ISO standard) · 6–8 for printed materials |
| **Export Format** | SVG + PNG is best — SVG for print, PNG for digital |
| **Rounded corners** | Optional cosmetic effect — keep off for critical scanning environments |

### Step 3 — Generate

Click **Generate QR Code** or press `Ctrl + Enter` (Windows/Linux) / `Cmd + Enter` (Mac).

The preview appears on the right. Coloured badges confirm your settings.

### Step 4 — Export

| Button | What it does |
|---|---|
| **SVG** | Downloads a scalable vector file — use for print, Illustrator, Figma |
| **PNG** | Downloads a raster PNG at your chosen resolution |
| **Copy** | Copies the QR as a PNG image to clipboard (needs HTTPS) |
| **Share** | Opens the native share sheet on mobile (Android/iOS) |

### Step 5 — History (Section 05)

- Every generated QR is automatically saved to browser history (up to 40 entries)
- Click any history item to regenerate it instantly
- Use the search box to filter by content
- **Export** saves history as a JSON file you can back up
- **Import** merges a previously exported JSON back in
- Individual entries can be deleted with the × button

---

## Export Formats Explained

### SVG (Scalable Vector Graphics) — recommended for print

- **Infinite resolution** — looks sharp at any size, from 1cm to 10m
- **Small file size** — typically 5–30 KB as text
- **Opens in**: browsers, Illustrator, Inkscape, Figma, Affinity Designer
- **Best for**: business cards, posters, signage, packaging, anything printed

### PNG (Portable Network Graphics) — recommended for digital

- **Lossless raster** — exact pixel data, no compression artifacts
- **White background stamped** — never transparent (transparent QR breaks scanners)
- **Best for**: websites, apps, email, social media, Word/PowerPoint documents
- **At 3508px**: full A4 at 300 DPI — sufficient for professional print if SVG is unavailable

> **Print tip**: Always use SVG when printing. PNG at 512px printed at A4 size = ~44 DPI,
> which will look blurry. SVG at any size = perfect.

---

## Settings Reference

### Error Correction Level

Controls how much of the QR code can be damaged/obscured and still scan correctly.

| Level | Recovery | Use case |
|---|---|---|
| **L — 7%** | Low | Maximum data density, ideal environment |
| **M — 15%** | Medium | Default, general purpose |
| **Q — 25%** | High | When adding a logo, outdoor stickers |
| **H — 30%** | Highest | Harsh environments, damaged surfaces |

Higher ECC = more redundancy = fewer data characters fit in the same QR.

### Quiet Zone

The white border around the QR code. ISO 18004 mandates a minimum of **4 modules**.
Scanners rely on this border to locate the QR code — too little quiet zone = scan failure.

| Value | When to use |
|---|---|
| 2 modules | Only when space is extremely limited and environment is ideal |
| 4 modules | **ISO standard** — use for all digital uses |
| 6 modules | Printed materials with slight bleed risk |
| 8 modules | Dark backgrounds, tight print tolerances, packaging |

### Export Size

| Size | DPI at A4 | Use case |
|---|---|---|
| 256 px | ~22 DPI | Preview only |
| 512 px | ~44 DPI | Web, email, apps |
| 1024 px | ~87 DPI | Small prints (business card) |
| 2048 px | ~174 DPI | Medium prints |
| 3508 px | 300 DPI | A4 professional print |

> For print: always prefer SVG. PNG sizes are for environments where SVG is not accepted.

---

## Browser Support

| Browser | Version | Notes |
|---|---|---|
| Chrome / Edge | 80+ | Full support including clipboard image copy |
| Firefox | 75+ | Full support |
| Safari (macOS) | 14+ | Full support; file share limited |
| Safari (iOS) | 14+ | Full support; clipboard copy may need HTTPS |
| Samsung Internet | 12+ | Full support |
| Opera | 67+ | Full support |

**Clipboard image copy** requires HTTPS (or `localhost`). On plain `http://` it falls
back to copying the SVG markup as text.

**Web Share with file** requires Chrome for Android, Safari iOS 15+, or other browsers
with `navigator.canShare({ files })` support.

---

## Technical Notes

- **No build step** — vanilla HTML, CSS, JavaScript. Open and serve.
- **No framework** — zero React, Vue, Angular. Faster load, simpler debugging.
- **CDN dependencies**:
  - `qrcodejs 1.0.0` — via cdnjs (Cloudflare)
  - `Font Awesome 6.5.2` — via cdnjs
  - `Outfit` + `DM Mono` fonts — via Google Fonts
- **localStorage** stores: history (metadata + SVG text) and theme preference.
  No cookies, no analytics, no third-party data sharing.
- **SVG generation** uses a horizontal-run rect merger — SVG files are 3–5× smaller
  than naive per-module output.
- **Quiet zone** is enforced by detecting the dark-pixel bounding box of the qrcodejs
  canvas output and re-rendering with the requested module margin.

---

## Privacy

- **Zero server communication** for QR generation — everything runs in your browser
- CDN requests (fonts, QR library, icons) go to Google Fonts, cdnjs (Cloudflare) — standard
- No analytics, no cookies, no localStorage beyond your history and theme preference
- History is stored only in your browser's localStorage — never transmitted anywhere
- Clearing browser data removes all stored history

---

*Built with pure HTML · CSS · JavaScript — no framework, no build tooling, no lock-in.*