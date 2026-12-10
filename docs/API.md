# REST API Documentation

Interactive OpenAPI / Swagger documentation is served by FastAPI at `/docs` and ReDoc at `/redoc`.

## Endpoints

### Health
- `GET /health` — Service, database connectivity, and LLM configuration status.

### Announcements
- `POST /api/v1/announcements/preview-pdf` — Extract and return normalized PDF text for preview without saving.
- `POST /api/v1/announcements/upload` — Upload PDF (`multipart/form-data`), extract text, save record, and run AI summarization.
- `POST /api/v1/announcements/text` — Submit manual text (`JSON`), save record, and run AI summarization.
- `GET /api/v1/announcements` — Paginated list with `category`, `priority`, `date_from`, and `date_to` filters.
- `GET /api/v1/announcements/search` — Keyword search (`q`) with optional filters and pagination.
- `GET /api/v1/announcements/{id}` — Retrieve full announcement and AI summary.
- `POST /api/v1/announcements/{id}/summarize` — Run or retry AI summarization.
- `PATCH /api/v1/announcements/{id}` — Admin override for `category`, `priority`, `priority_reason` (requires `X-Admin-Key` header).
- `DELETE /api/v1/announcements/{id}` — Admin delete (requires `X-Admin-Key` header).

### Dashboard
- `GET /api/v1/dashboard/statistics` — Total counts, priority breakdown, category counts, and upcoming deadlines count.
- `GET /api/v1/dashboard/recent` — Latest processed announcements.
- `GET /api/v1/dashboard/upcoming-deadlines` — Non-circular extracted dates sorted chronologically.
