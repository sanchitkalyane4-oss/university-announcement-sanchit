# Database Documentation

## PostgreSQL Schema

### Table: `announcements`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary Key |
| `title` | `VARCHAR(500)` | Not Null |
| `original_text` | `TEXT` | Not Null (preserved verbatim after normalization) |
| `original_filename` | `VARCHAR(255)` | Nullable |
| `file_url` | `VARCHAR(512)` | Nullable |
| `category` | `VARCHAR(100)` | Indexed |
| `priority` | `VARCHAR(20)` | Indexed (`HIGH`, `MEDIUM`, `LOW`) |
| `priority_reason` | `TEXT` | Nullable |
| `source_type` | `VARCHAR(20)` | `pdf` or `text` |
| `processing_status` | `VARCHAR(20)` | `pending`, `processing`, `completed`, `failed` |
| `content_hash` | `VARCHAR(64)` | Indexed SHA-256 hash for duplicate protection |
| `created_at` | `TIMESTAMPTZ` | Indexed |
| `updated_at` | `TIMESTAMPTZ` | Auto-updated |

### Table: `ai_summaries`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary Key |
| `announcement_id` | `UUID` | Unique FK -> `announcements.id` (`ON DELETE CASCADE`) |
| `organization` | `VARCHAR(255)` | Nullable |
| `event_name` | `VARCHAR(255)` | Nullable |
| `short_summary` | `TEXT` | Not Null |
| `detailed_summary` | `TEXT` | Not Null |
| `main_purpose` | `TEXT` | Not Null |
| `student_friendly_explanation` | `TEXT` | Nullable |
| `important_points` | `JSONB` | Array of strings |
| `extracted_dates` | `JSONB` | Array of `{label, date_text, iso_date, date_type}` |
| `venue` | `VARCHAR(500)` | Nullable |
| `timings` | `VARCHAR(255)` | Nullable |
| `instructions` | `JSONB` | Array of strings |
| `required_actions` | `JSONB` | Array of strings |
| `contact_information` | `JSONB` | Array of strings |
| `missing_information` | `JSONB` | Array of strings |
| `ai_model` | `VARCHAR(120)` | Not Null |
| `created_at` | `TIMESTAMPTZ` | Not Null |

## Migrations
Run migrations with Alembic:
```bash
cd backend
alembic upgrade head
```
