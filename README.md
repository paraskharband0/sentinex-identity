# Sentinex Identity — Real-Time Deepfake & Liveness Verification Platform

An enterprise-grade, zero-video biometric KYC & anti-spoofing platform built with **MediaPipe Tasks Vision**, **2D FFT Spectral Forensics (Web Worker)**, **POS rPPG Biological Pulse Estimation**, **Neural Object Detection**, and **Node.js + Fastify + WebSockets**.

**Live Demo:** https://sentinex-identity-production.up.railway.app

## Core Architecture

- **Frontend (`apps/web`) — React + TypeScript + Vite + Tailwind CSS**
  - **Overview (`/`):** Enterprise landing page with a real-time 60 FPS **468-point canonical 3D holographic face HUD** (`OrbCanvas3D`, powered by MediaPipe's official 468-vertex / 898-triangle model), standards strip, 6-engine fusion breakdown, industry solutions, and interactive SDK snippet tabs.
  - **Biodata & Identity Registry (`/enroll`):**
    - Enroll profiles with webcam or uploaded reference photo, auto-generated **`STX-YYYY-XXXXXX`** IDs, and searchable registry (`GET /api/profiles?q=...`).
    - **Anti-Sybil Duplicate Guard** blocking duplicate faces (`>= 84%` cosine similarity) and duplicate emails (`409 Conflict`).
    - **Cross-Device Password Login (`POST /api/auth/login`):** Register with a password (hashed with Node.js `crypto.scryptSync` + per-user random salt, verified via `crypto.timingSafeEqual`) to unlock your enrolled ID from any other device while keeping unauthenticated devices strictly isolated.
  - **Live Verification Studio (`/verify`):**
    - Always-on **478-point 3D holographic face mesh** with cross-surface triangulation & nose pose reticle (`M` key toggles on/off).
    - **Pre-Test Face Recognition Gate** scanning the user against enrolled biodata and pinning a **Biodata Matched** card in the right sidebar before starting active liveness.
    - **MediaPipe `ObjectDetector` (`efficientdet_lite0`, `scoreThreshold: 0.50`)** blocking physical `cell phone`, `laptop`, `tv`, and `book` spoofs in real time.
    - **4-Step Randomized Active Liveness** drawn from 6 gestures (`TURN_LEFT`, `TURN_RIGHT`, `LOOK_UP`, `BLINK_TWICE`, `SMILE`, `OPEN_MOUTH`) with on-camera action banners and directional arrows.
    - **Side-by-Side Identity Comparison** using a lighting/background-invariant 64-d face descriptor (with best-keyframe matching and an optional `arcface_r50.onnx` server hook).
    - **Plain-English Rejection Explanations** detailing why any check failed and how to fix it.
    - **Off-Thread 2D FFT Forensics Web Worker** detecting OLED/LCD moiré grids, PWM scanline ratios, rectangular bezel edges, color-cast shifts, glare, and Laplacian blur.
    - **POS rPPG Pulse Estimator** plotting live blood-volume pulse waveform, BPM, and spectral SNR.
    - **Single-Device Isolation (`DEV-XXXXXX`)** with SHA-256 sealed local keyframes, audio chimes (`S` key), and live moment-by-moment **Forensic Event Feed**.
  - **CV Forensics Lab (`/forensics`):** Upload any image (or click **Demo: Screen Replay**) for live **ELA Compression Heatmap**, **Sobel Bezel Edges**, and **2D FFT Spectrum** analysis.
  - **Audit & Analytics (`/history`):** Device-isolated KPI cards, risk trend bar chart, search/verdict filters, JSON/CSV export, and Clear.
  - **Architecture & Simulator (`/technology`):** 5-layer pipeline walkthrough and interactive `RISK_WEIGHTS` Risk Engine simulator.
- **Backend (`apps/api`) — Node.js + Fastify + WebSockets**
  - Single-use cryptographic nonces, motion-physics & dHash replay validation, single active session per device, and weighted `PASS | REVIEW | REJECT` risk scoring.
  - Cross-device password authentication (`POST /api/auth/login`) using salted `scrypt` hashing + `timingSafeEqual`, plus Anti-Sybil duplicate-face/email blocking and `POST /api/verify/match`.
  - Automatic single-service production mode serving both `apps/web/dist` and `/api/*` + `/ws/*`.
  - Ready-to-use PostgreSQL (`pgvector`) + Redis schema (`apps/api/src/db/schema.sql`) with zero-setup in-memory fallback.
- **Shared Contracts (`packages/shared`)** — Zod schemas, TypeScript types, and `RISK_WEIGHTS`.

## Local Development

```bash
npm install
npm run dev:api   # Fastify API & WebSocket server (port 4000)
npm run dev:web   # Vite React client (port 5173)
```

## Production Deployment (Railway)

Includes a multi-stage `Dockerfile` and `railway.json` for single-service deployment with HTTPS & WSS.

```bash
npm run build
```

## License

MIT
