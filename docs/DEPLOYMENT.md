# Deployment Guide

## 1. Backend & PostgreSQL on Render
1. Push this repository to GitHub.
2. In Render, create a **Blueprint** from the repository (uses `render.yaml`) or manually provision:
   - A **Managed PostgreSQL** instance.
   - A **Python Web Service** with root directory `backend`:
     - Build Command: `pip install -r requirements.txt`
     - Pre-Deploy Command: `alembic upgrade head`
     - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
3. Set environment variables in Render:
   - `DATABASE_URL` (from Managed PostgreSQL)
   - `LLM_PROVIDER` (`gemini`, `openai`, or `openai_compatible`)
   - `LLM_MODEL` (e.g., `gemini-2.5-flash`)
   - `LLM_API_KEY` (your secret API key)
   - `ADMIN_API_KEY` (strong random secret)
   - `CORS_ORIGINS` (your Vercel production URL, e.g., `https://noir-m50.vercel.app`)

## 2. Frontend on Vercel
1. Import the GitHub repository in Vercel and set the **Root Directory** to `frontend`.
2. Add environment variable:
   - `NEXT_PUBLIC_API_BASE_URL` = your Render backend URL (e.g., `https://noir-announcement-summarizer-api.onrender.com`)
3. Deploy and verify `GET /health` and end-to-end announcement processing.
