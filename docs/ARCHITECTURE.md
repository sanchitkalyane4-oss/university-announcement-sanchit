# Architecture Documentation

## Modular Monolith Overview

Project NOIR follows a clean **modular monolith** architecture separating the Next.js frontend from the FastAPI backend:

- **Frontend (`frontend/`)**: Next.js App Router application communicating with FastAPI over REST (`NEXT_PUBLIC_API_BASE_URL`). Uses TanStack Query for server-state caching, React Hook Form + Zod for client-side validation, and Tailwind CSS for responsive styling.
- **Backend (`backend/app/`)**:
  - `api/v1/`: HTTP route handlers (`health.py`, `announcements.py`, `dashboard.py`) with Pydantic request/response validation.
  - `services/`:
    - `pdf_service.py`: File type, magic-byte, and size validation; PyMuPDF text extraction; scanned-PDF detection; Unicode/whitespace normalization.
    - `ai_service.py`: Env-configurable LLM client (`gemini`, `openai`, `openai_compatible`), prompt-injection isolation (`<untrusted_announcement_document>`), Pydantic validation (`AIStructuredOutput`), and automatic retry on transient or malformed responses.
    - `announcement_service.py`: Duplicate detection via SHA-256 content hashing, persistence, search/filtering, dashboard aggregations, and admin mutations.
  - `models/`: SQLAlchemy 2.x ORM models (`Announcement`, `AISummary`).
  - `core/`: Settings (`config.py`), DB session management (`database.py`), admin key auth, filename sanitization, and AI rate limiting (`security.py`).
