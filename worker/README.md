# Groceries Store — Segregated Backend Worker

Standalone Python FastAPI service for heavy AI & external barcode work so the Next.js storefront on Vercel never hits the 10-second serverless timeout.

## Endpoints
- `GET /health` — Shows loaded key counts (`HF_TOKENS`, `GEMINI_API_KEYS`, `GROQ_API_KEYS`, `OPENAI_API_KEYS`).
- `GET /barcode/{code}` — Multi-API external barcode lookup (Open Food Facts, Open Beauty Facts, Open Prices, Google Books, UPCitemdb).
- `POST /recognize` — Google Lens-style visual product recognition & guessing (reads all text/edition/volume, or visually guesses unlabeled items).
- `POST /generate-studio` — Studio packshot generation/relighting (`FLUX.1-Kontext-dev`, `Qwen-Image-Edit`, `gpt-image-1`, `gemini-2.5-flash-image`) → `800×800` WebP → uploads to Supabase Storage (`product-images`).

## Deploy Free on Hugging Face Spaces (Docker)
1. Create a new **Docker Space** on `huggingface.co/spaces`.
2. Push the `worker/` folder contents (`Dockerfile`, `requirements.txt`, `main.py`).
3. Add Space **Secrets** (Settings → Variables and secrets):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `HF_TOKENS` (comma-separated free Hugging Face tokens)
   - `GEMINI_API_KEYS` (comma-separated)
   - `GROQ_API_KEYS` (comma-separated)
   - `OPENAI_API_KEYS` (optional)
   - `WORKER_SECRET` (optional shared secret matching Vercel)
4. Copy your Space URL (e.g. `https://your-name-groceries-worker.hf.space`) and set `BACKEND_WORKER_URL` in Vercel & `.env.local`.
