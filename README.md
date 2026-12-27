# STUDIOFLOW AI

Autonomous professional wedding photography post-production and album automation studio.

## Workflow
`UPLOAD -> ANALYZE -> PLAN -> EDIT -> ENHANCE -> ORGANIZE -> DESIGN -> QUALITY CHECK -> EXPORT`

## Architecture
- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (obsidian/charcoal, warm ivory typography, muted champagne accents).
- **Backend**: Node.js + Express (`server.ts`) hosting Vite in development and static assets in production.
- **Image Engine**: `sharp` (libvips) for integrity validation, auto-orientation, thumbnails, deterministic exposure/gamma/RGB white balance/album colour anchor/contrast/median denoise/natural sharpening/vignette/feathered face-aware local clarity, TIFF/JPEG/PNG output with DPI metadata; `exifr` for EXIF metadata; `adm-zip` for ZIP extraction; `pdf-lib` for print-ready PDF proofs with bleed & center-gutter guides.
- **AI Engine**: Server-side `@google/genai` Interactions API (`gemini-helium` default) for structured JSON photo analysis, safety-locked region detection, editing plan generation, and paired-reference style inference.
- **Persistence & Auth**: Firebase Google Authentication + Firestore metadata sync (`firebase-applet-config.json` & hardened `firestore.rules`) paired with isolated server filesystem storage (`data/storage/{ownerId}/{projectId}/`) keeping immutable originals strictly separate from edited derivatives and exports.
- **Job Queue**: Persistent server-side background job manager supporting concurrency, checkpointing, cancellation, resume, failure isolation, retries, and chronological logs.

## Environment Variables (`.env.example`)
- `GEMINI_API_KEY`: Server-side Gemini API key (configured via Secrets panel).
- `GEMINI_ANALYSIS_MODEL`: Optional override (default `gemini-helium`).
- `GEMINI_IMAGE_MODEL`: Optional paid image model for Tier 3 generative object removal (left blank by default; flagged distractions are held for review when unconfigured).
- `SESSION_SECRET`: Optional HMAC signing secret for guest studio tokens and signed media URLs.
- `STORAGE_DIR`: Optional directory path for project images (default `./data/storage`).

## Running Locally & Verification
- Unit tests: `npx --yes tsx --test server/imageMath.test.ts`
- Development server: `npm run dev` (starts Express + Vite on port 3000)
- Type check: `npm run lint`
- Production build: `npm run build`
