# Testing Documentation

## Running Backend Tests
```bash
cd backend
.venv/bin/pytest -v
```

## Covered Test Scenarios (`backend/tests/test_api_and_services.py`)
1. Health check endpoint (`GET /health`).
2. Valid PDF preview and upload with PyMuPDF text extraction.
3. Invalid file extension, corrupted/non-PDF bytes, and scanned/blank PDF rejection (explicit OCR-not-supported message).
4. Empty/short text validation and duplicate submission protection (`409 Conflict`).
5. Long announcement processing and missing-deadline handling.
6. AI provider failure (`502`) and malformed JSON retry handling.
7. Keyword search, category filtering, priority filtering, dashboard statistics, and upcoming deadlines filtering (`circular_date` excluded).
8. Protected admin updates (`401` without `X-Admin-Key`, `200` with valid key) and deletion (`204` + `404` verification).
9. Database connection failure handling (`503 Service Unavailable`).
