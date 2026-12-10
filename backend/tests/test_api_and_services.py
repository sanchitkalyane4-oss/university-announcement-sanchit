import json
from unittest.mock import patch
import fitz
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.community import User
from app.schemas.announcement import AIStructuredOutput, ExtractedDateItem
from app.services.ai_service import AIServiceError

TEST_ADMIN_KEY = "test-admin-secret-key"


@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session, monkeypatch):
    monkeypatch.setenv("ADMIN_API_KEY", TEST_ADMIN_KEY)
    monkeypatch.setenv("LLM_API_KEY", "test-llm-key")
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    get_settings.cache_clear()

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    get_settings.cache_clear()


@pytest.fixture()
def admin_headers(db_session):
    admin = User(
        name="Test Super Admin",
        email="superadmin@test.local",
        password_hash=hash_password("superpass123"),
        role="superadmin",
        profile_completed=True,
    )
    db_session.add(admin)
    db_session.commit()
    db_session.refresh(admin)
    token = create_access_token(admin.id, admin.role)
    return {"Authorization": f"Bearer {token}"}


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    if text:
        page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def _sample_ai_output(
    *,
    title: str = "Semester End Examination Schedule",
    category: str = "Examination",
    priority: str = "HIGH",
    dates: list[ExtractedDateItem] | None = None,
) -> tuple[AIStructuredOutput, str]:
    output = AIStructuredOutput(
        title=title,
        organization="Office of Controller of Examinations, REVA University",
        event_name=title,
        short_summary="Students must submit exam registration forms before 15 December 2026.",
        detailed_summary=(
            "The Office of Controller of Examinations has released the Semester End Examination "
            "schedule and registration instructions for all undergraduate students."
        ),
        main_purpose="Inform students about exam registration deadlines and examination dates.",
        student_friendly_explanation="Register for your exams before 15 December 2026 and carry your hall ticket.",
        category=category,
        priority=priority,
        priority_reason="Contains mandatory examination registration deadline and hall ticket rules.",
        important_points=[
            "Hall tickets are mandatory for entry.",
            "Late submissions will incur a penalty fee.",
        ],
        important_dates=dates
        if dates is not None
        else [
            ExtractedDateItem(
                label="Circular Date",
                date_text="01 December 2026",
                iso_date="2026-12-01",
                date_type="circular_date",
            ),
            ExtractedDateItem(
                label="Registration Deadline",
                date_text="15 December 2026",
                iso_date="2026-12-15",
                date_type="registration_deadline",
            ),
            ExtractedDateItem(
                label="Examination Start Date",
                date_text="22 December 2026",
                iso_date="2026-12-22",
                date_type="examination_date",
            ),
        ],
        venue="REVA University Main Campus",
        timings="9:30 AM to 12:30 PM",
        instructions=["Carry university ID card and printed hall ticket."],
        required_actions=["Complete exam registration on the student portal."],
        contact_information=["coe@reva.edu.in"],
        missing_information=[],
    )
    return output, "gemini:gemini-2.5-flash"


def test_health_endpoint(client: TestClient):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"


def test_valid_pdf_preview_and_upload(client: TestClient, admin_headers):
    pdf_bytes = _make_pdf_bytes(
        "REVA University Examination Circular dated 01 Dec 2026. "
        "Last date for registration is 15 December 2026. Exams start 22 December 2026."
    )
    # Unauthenticated upload blocked
    assert (
        client.post(
            "/api/v1/announcements/upload",
            files={"file": ("exam_circular.pdf", pdf_bytes, "application/pdf")},
        ).status_code
        == 401
    )

    preview_resp = client.post(
        "/api/v1/announcements/preview-pdf",
        headers=admin_headers,
        files={"file": ("exam_circular.pdf", pdf_bytes, "application/pdf")},
    )
    assert preview_resp.status_code == 200
    assert preview_resp.json()["page_count"] == 1
    assert "REVA University" in preview_resp.json()["extracted_text"]

    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(),
    ):
        upload_resp = client.post(
            "/api/v1/announcements/upload",
            headers=admin_headers,
            files={"file": ("exam_circular.pdf", pdf_bytes, "application/pdf")},
            data={"auto_summarize": "true"},
        )
    assert upload_resp.status_code == 201
    data = upload_resp.json()
    assert data["source_type"] == "pdf"
    assert data["category"] == "Examination"
    assert data["priority"] == "HIGH"
    assert len(data["ai_summary"]["extracted_dates"]) == 3


def test_invalid_pdf_and_scanned_pdf_rejected(client: TestClient, admin_headers):
    # Non-PDF file
    bad_ext = client.post(
        "/api/v1/announcements/upload",
        headers=admin_headers,
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # Fake PDF bytes
    fake_pdf = client.post(
        "/api/v1/announcements/upload",
        headers=admin_headers,
        files={"file": ("fake.pdf", b"not actually a pdf", "application/pdf")},
    )
    assert fake_pdf.status_code == 400

    # Scanned/blank PDF with no extractable text
    blank_pdf = _make_pdf_bytes("")
    scanned = client.post(
        "/api/v1/announcements/upload",
        headers=admin_headers,
        files={"file": ("scanned.pdf", blank_pdf, "application/pdf")},
    )
    assert scanned.status_code == 422
    assert "OCR is not supported" in scanned.json()["detail"]


def test_empty_and_duplicate_text_submission(client: TestClient, admin_headers):
    empty_resp = client.post(
        "/api/v1/announcements/text",
        headers=admin_headers,
        json={"title": "Empty", "text": "   too short   "},
    )
    assert empty_resp.status_code == 422

    notice_text = (
        "REVA University declares a holiday on 26 January 2027 on account of Republic Day. "
        "All classes and laboratories will remain closed."
    )
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="Republic Day Holiday Notice",
            category="Holidays",
            priority="LOW",
            dates=[
                ExtractedDateItem(
                    label="Holiday Date",
                    date_text="26 January 2027",
                    iso_date="2027-01-26",
                    date_type="event_date",
                )
            ],
        ),
    ):
        first = client.post(
            "/api/v1/announcements/text",
            headers=admin_headers,
            json={"text": notice_text},
        )
        assert first.status_code == 201

    dup = client.post(
        "/api/v1/announcements/text",
        headers=admin_headers,
        json={"text": notice_text},
    )
    assert dup.status_code == 409
    assert "Duplicate announcement" in dup.json()["detail"]


def test_missing_deadline_and_placement_and_long_text(client: TestClient, admin_headers):
    long_body = (
        "REVA University Placement Cell Notice: Infosys Campus Recruitment Drive for 2027 batch "
        "CSE AIML and AIDS students. Venue: Swami Vivekananda Block Auditorium. "
    ) * 20
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="Infosys Campus Recruitment Drive",
            category="Placements",
            priority="MEDIUM",
            dates=[],
        ),
    ):
        resp = client.post(
            "/api/v1/announcements/text",
            headers=admin_headers,
            json={"text": long_body},
        )
    assert resp.status_code == 201
    assert resp.json()["ai_summary"]["extracted_dates"] == []


def test_ai_failure_and_malformed_response_handling(client: TestClient, admin_headers):
    text = (
        "Workshop on Applied Machine Learning hosted by School of CSE AIML on 10 February 2027 "
        "at Seminar Hall 2."
    )
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        side_effect=AIServiceError("Gemini API timeout", status_code=502),
    ):
        resp = client.post(
            "/api/v1/announcements/text",
            headers=admin_headers,
            json={"text": text},
        )
    assert resp.status_code == 502

    # Verify malformed JSON from LLM triggers retry and fails cleanly
    with patch(
        "app.services.ai_service._call_gemini",
        return_value="{not valid json",
    ):
        from app.services.ai_service import analyze_announcement_with_ai

        with pytest.raises(AIServiceError):
            analyze_announcement_with_ai(text, max_retries=1)


def test_search_filter_dashboard_and_admin_operations(client: TestClient, admin_headers):
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="Mid-Term Examination Guidelines",
            category="Examination",
            priority="HIGH",
        ),
    ):
        created = client.post(
            "/api/v1/announcements/text",
            headers=admin_headers,
            json={
                "text": "Mandatory mid-term examination guidelines for all Semester III students."
            },
        )
    assert created.status_code == 201
    ann_id = created.json()["id"]

    # Search
    search_resp = client.get("/api/v1/announcements/search", params={"q": "Mid-Term"})
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1

    # Category & priority filter
    filter_resp = client.get(
        "/api/v1/announcements", params={"category": "Examination", "priority": "HIGH"}
    )
    assert filter_resp.status_code == 200
    assert filter_resp.json()["total"] == 1

    # Dashboard stats & upcoming deadlines
    stats_resp = client.get("/api/v1/dashboard/statistics")
    assert stats_resp.status_code == 200
    assert stats_resp.json()["total_announcements"] == 1
    assert stats_resp.json()["high_priority_count"] == 1

    deadlines_resp = client.get("/api/v1/dashboard/upcoming-deadlines")
    assert deadlines_resp.status_code == 200
    # Circular date should be excluded from upcoming deadlines
    assert all(d["date_type"] != "circular_date" for d in deadlines_resp.json())

    # Admin update
    auth_update = client.patch(
        f"/api/v1/announcements/{ann_id}",
        headers=admin_headers,
        json={"category": "Academic Notices", "priority": "MEDIUM"},
    )
    assert auth_update.status_code == 200
    assert auth_update.json()["category"] == "Academic Notices"
    assert auth_update.json()["priority"] == "MEDIUM"

    # Authorized admin delete
    deleted = client.delete(
        f"/api/v1/announcements/{ann_id}",
        headers=admin_headers,
    )
    assert deleted.status_code == 204

    not_found = client.get(f"/api/v1/announcements/{ann_id}")
    assert not_found.status_code == 404


def test_database_connection_failure_handled(client: TestClient):
    def broken_db():
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    app.dependency_overrides[get_db] = broken_db
    resp = client.get("/api/v1/announcements")
    assert resp.status_code == 503
    assert "unavailable" in resp.json()["detail"].lower()


def test_draft_workflow_and_grounded_qa(client: TestClient, admin_headers):
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="Draft Academic Circular",
            category="Academic Notices",
            priority="MEDIUM",
        ),
    ):
        draft = client.post(
            "/api/v1/announcements/text",
            headers=admin_headers,
            json={
                "text": "Draft academic notice for B.Tech CSE Semester III students.",
                "is_published": False,
            },
        )
    assert draft.status_code == 201
    ann_id = draft.json()["id"]
    assert draft.json()["is_published"] is False

    # Hidden from student list, visible with include_drafts=true
    student_list = client.get("/api/v1/announcements")
    assert student_list.json()["total"] == 0

    admin_list = client.get(
        "/api/v1/announcements",
        headers=admin_headers,
        params={"include_drafts": "true"},
    )
    assert admin_list.json()["total"] == 1

    # Publish it
    pub = client.patch(
        f"/api/v1/announcements/{ann_id}",
        headers=admin_headers,
        json={"is_published": True},
    )
    assert pub.status_code == 200
    assert pub.json()["is_published"] is True

    # Grounded Q&A
    with patch(
        "app.api.v1.announcements.ask_question_about_announcement",
        return_value=("This notice applies to B.Tech CSE Semester III students.", True, "gemini:gemini-3.5-flash-lite"),
    ):
        qa_resp = client.post(
            f"/api/v1/announcements/{ann_id}/ask",
            json={"question": "Who is this notice for?"},
        )
    assert qa_resp.status_code == 200
    assert qa_resp.json()["grounded"] is True
    assert "Semester III" in qa_resp.json()["answer"]


def test_role_based_communities_and_approval_flow(client: TestClient):
    # Register Community Admin (Team Lead) & Student
    lead_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Team Lead",
            "email": "lead@reva.edu.in",
            "password": "password123",
            "role": "community_admin",
        },
    )
    assert lead_reg.status_code == 201
    lead_headers = {"Authorization": f"Bearer {lead_reg.json()['access_token']}"}

    student_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Student Member",
            "email": "student@reva.edu.in",
            "password": "password123",
            "role": "student",
        },
    )
    assert student_reg.status_code == 201
    student_headers = {"Authorization": f"Bearer {student_reg.json()['access_token']}"}

    # Student cannot create a community
    forbidden_create = client.post(
        "/api/v1/communities",
        headers=student_headers,
        json={"name": "Unauthorized Club", "category": "Club"},
    )
    assert forbidden_create.status_code == 403

    # Team Lead creates private community
    comm_resp = client.post(
        "/api/v1/communities",
        headers=lead_headers,
        json={
            "name": "Project NOIR Core Team",
            "description": "Private team updates",
            "category": "Project Team",
        },
    )
    assert comm_resp.status_code == 201
    comm_id = comm_resp.json()["id"]
    invite_code = comm_resp.json()["invite_code"]
    assert invite_code.startswith("NOIR-")

    # Student requests to join via invite code
    join_resp = client.post(
        "/api/v1/communities/join",
        headers=student_headers,
        json={"invite_code": invite_code},
    )
    assert join_resp.status_code == 201
    assert join_resp.json()["status"] == "pending"

    # Pending student cannot enter community yet
    blocked = client.get(f"/api/v1/communities/{comm_id}", headers=student_headers)
    assert blocked.status_code == 403

    # Lead views pending requests and approves student
    reqs = client.get(f"/api/v1/communities/{comm_id}/requests", headers=lead_headers)
    assert reqs.status_code == 200
    pending_row = next(r for r in reqs.json() if r["status"] == "pending")

    approve = client.patch(
        f"/api/v1/communities/{comm_id}/requests/{pending_row['id']}",
        headers=lead_headers,
        json={"action": "approve"},
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "approved"

    # Lead posts private announcement to community
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="Team Sprint Review Meeting",
            category="Events",
            priority="MEDIUM",
        ),
    ):
        priv_ann = client.post(
            "/api/v1/announcements/text",
            headers=lead_headers,
            json={
                "text": "Private Project NOIR Sprint Review on Friday at 4 PM in Lab 3.",
                "community_id": comm_id,
            },
        )
    assert priv_ann.status_code == 201
    priv_id = priv_ann.json()["id"]

    # Campus-wide list must NOT leak private community announcements
    public_list = client.get("/api/v1/announcements")
    assert public_list.json()["total"] == 0

    # Unauthenticated user cannot view private announcement
    assert client.get(f"/api/v1/announcements/{priv_id}").status_code == 401

    # Approved student CAN view private announcement & community feed
    assert client.get(f"/api/v1/announcements/{priv_id}", headers=student_headers).status_code == 200
    comm_feed = client.get(
        "/api/v1/announcements",
        headers=student_headers,
        params={"community_id": comm_id},
    )
    assert comm_feed.status_code == 200
    assert comm_feed.json()["total"] == 1


def test_community_chat_summarize_and_assist(client: TestClient):
    lead_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Club Manager",
            "email": "manager@reva.edu.in",
            "password": "password123",
            "role": "community_admin",
        },
    )
    lead_headers = {"Authorization": f"Bearer {lead_reg.json()['access_token']}"}

    student_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Member One",
            "email": "member1@reva.edu.in",
            "password": "password123",
            "role": "student",
        },
    )
    student_headers = {"Authorization": f"Bearer {student_reg.json()['access_token']}"}

    comm = client.post(
        "/api/v1/communities",
        headers=lead_headers,
        json={"name": "Robotics Club", "category": "Club"},
    ).json()
    comm_id = comm["id"]

    # Non-member blocked from chat
    assert (
        client.get(f"/api/v1/communities/{comm_id}/chat/messages", headers=student_headers).status_code
        == 403
    )

    # Join & approve
    client.post(
        "/api/v1/communities/join",
        headers=student_headers,
        json={"invite_code": comm["invite_code"]},
    )
    reqs = client.get(f"/api/v1/communities/{comm_id}/requests", headers=lead_headers).json()
    pending = next(r for r in reqs if r["status"] == "pending")
    client.patch(
        f"/api/v1/communities/{comm_id}/requests/{pending['id']}",
        headers=lead_headers,
        json={"action": "approve"},
    )

    # Lead sends messages while student hasn't read yet
    m1 = client.post(
        f"/api/v1/communities/{comm_id}/chat/messages",
        headers=lead_headers,
        json={"content": "Meeting tomorrow at 4 PM in Robotics Lab."},
    )
    assert m1.status_code == 201

    history = client.get(f"/api/v1/communities/{comm_id}/chat/messages", headers=student_headers)
    assert history.status_code == 200
    assert history.json()["unread_count"] == 1

    # One-shot missed chat summary
    with patch(
        "app.api.v1.chat.summarize_community_chat",
        return_value=(
            {
                "tldr": "Club Manager scheduled a meeting tomorrow at 4 PM in Robotics Lab.",
                "decisions": ["Meet tomorrow at 4 PM"],
                "action_items": ["Attend meeting in Robotics Lab"],
                "open_questions": [],
            },
            "gemini:gemini-3.5-flash-lite",
        ),
    ):
        sum_resp = client.post(
            f"/api/v1/communities/{comm_id}/chat/summarize",
            headers=student_headers,
            json={"scope": "unread"},
        )
    assert sum_resp.status_code == 200
    assert sum_resp.json()["message_count"] == 1
    assert "4 PM" in sum_resp.json()["tldr"]

    # Mark read resets unread_count to 0
    assert client.post(f"/api/v1/communities/{comm_id}/chat/read", headers=student_headers).status_code == 200
    after_read = client.get(f"/api/v1/communities/{comm_id}/chat/messages", headers=student_headers)
    assert after_read.json()["unread_count"] == 0

    # AI writing assistant
    with patch(
        "app.api.v1.chat.assist_chat_message",
        return_value=(
            "Hey team, tomorrow's meeting is at 4:00 PM. Please bring your laptops.",
            "gemini:gemini-3.5-flash-lite",
        ),
    ):
        assist_resp = client.post(
            f"/api/v1/communities/{comm_id}/chat/assist",
            headers=student_headers,
            json={"draft": "hey guys tomorw meting 4pm plz bring lptp", "mode": "fix_grammar"},
        )
    assert assist_resp.status_code == 200
    assert "laptops" in assist_resp.json()["improved_text"]


def test_calendar_ics_feed_and_google_status(client: TestClient, admin_headers):
    g_status = client.get("/api/v1/auth/google/status")
    assert g_status.status_code == 200
    assert isinstance(g_status.json()["configured"], bool)

    # Create announcement with future deadline
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="REVA Tech Symposium",
            category="Events",
            priority="MEDIUM",
            dates=[
                ExtractedDateItem(
                    label="Circular Date",
                    date_text="05 December 2026",
                    iso_date="2026-12-05",
                    date_type="circular_date",
                ),
                ExtractedDateItem(
                    label="Registration Deadline",
                    date_text="20 December 2027",
                    iso_date="2027-12-20",
                    date_type="registration_deadline",
                ),
            ],
        ),
    ):
        client.post(
            "/api/v1/announcements/text",
            headers=admin_headers,
            json={"text": "REVA Tech Symposium registration deadline is 20 December 2027."},
        )

    feed = client.get("/api/v1/calendar/feed.ics")
    assert feed.status_code == 200
    assert "text/calendar" in feed.headers["content-type"]
    assert "BEGIN:VCALENDAR" in feed.text
    assert "20271220" in feed.text
    assert "Circular Date" not in feed.text


def test_user_academic_profile_and_onboarding(client: TestClient):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Shiva Bhalke",
            "email": "shiva.test@gmail.com",
            "password": "password123",
            "role": "student",
            "srn": "r24cs001",
            "class_section": "CSE-AIML A",
            "semester": "Semester III",
            "department": "School of CSE",
            "outlook_email": "25010800051@reva.edu.in",
        },
    )
    assert reg.status_code == 201
    user_data = reg.json()["user"]
    assert user_data["srn"] == "R24CS001"
    assert user_data["class_section"] == "CSE-AIML A"
    assert user_data["outlook_email"] == "25010800051@reva.edu.in"
    assert user_data["profile_completed"] is True

    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    upd = client.patch(
        "/api/v1/auth/me/profile",
        headers=headers,
        json={"role": "community_admin", "class_section": "CSE-AIML B"},
    )
    assert upd.status_code == 200
    assert upd.json()["user"]["role"] == "community_admin"
    assert upd.json()["user"]["class_section"] == "CSE-AIML B"


def test_superadmin_and_dept_admin_isolation(client: TestClient, admin_headers):
    # Super Admin creates CSE_AIML and CSE_AIDS dept admins
    aiml_admin = client.post(
        "/api/v1/superadmin/admins",
        headers=admin_headers,
        json={
            "name": "AIML Admin",
            "email": "aiml.admin@reva.edu.in",
            "password": "password123",
            "role": "dept_admin",
            "department": "CSE_AIML",
        },
    )
    assert aiml_admin.status_code == 201

    aids_admin = client.post(
        "/api/v1/superadmin/admins",
        headers=admin_headers,
        json={
            "name": "AIDS Admin",
            "email": "aids.admin@reva.edu.in",
            "password": "password123",
            "role": "dept_admin",
            "department": "CSE_AIDS",
        },
    )
    assert aids_admin.status_code == 201

    # Register students in CSE_AIML and CSE_AIDS
    s1 = client.post(
        "/api/v1/auth/register",
        json={
            "name": "AIML Student",
            "email": "s1@gmail.com",
            "password": "password123",
            "role": "student",
            "department": "CSE_AIML",
            "srn": "R24AIML01",
        },
    )
    s2 = client.post(
        "/api/v1/auth/register",
        json={
            "name": "AIDS Student",
            "email": "s2@gmail.com",
            "password": "password123",
            "role": "student",
            "department": "CSE_AIDS",
            "srn": "R24AIDS01",
        },
    )
    s1_headers = {"Authorization": f"Bearer {s1.json()['access_token']}"}
    assert s2.status_code == 201

    # Student cannot access admin or superadmin routes
    assert client.get("/api/v1/admin/students", headers=s1_headers).status_code == 403
    assert client.get("/api/v1/superadmin/admins", headers=s1_headers).status_code == 403

    # Login as AIML Admin -> sees ONLY CSE_AIML student
    aiml_login = client.post(
        "/api/v1/auth/login",
        json={"email": "aiml.admin@reva.edu.in", "password": "password123"},
    )
    aiml_headers = {"Authorization": f"Bearer {aiml_login.json()['access_token']}"}
    students_resp = client.get("/api/v1/admin/students", headers=aiml_headers)
    assert students_resp.status_code == 200
    assert len(students_resp.json()) == 1
    assert students_resp.json()[0]["srn"] == "R24AIML01"

    # Login as AIDS Admin -> posts AIDS notice; AIML Admin cannot delete it
    aids_login = client.post(
        "/api/v1/auth/login",
        json={"email": "aids.admin@reva.edu.in", "password": "password123"},
    )
    aids_headers = {"Authorization": f"Bearer {aids_login.json()['access_token']}"}
    with patch(
        "app.services.announcement_service.analyze_announcement_with_ai",
        return_value=_sample_ai_output(
            title="AIDS Lab Schedule",
            category="Academic Notices",
            priority="MEDIUM",
        ),
    ):
        aids_notice = client.post(
            "/api/v1/announcements/text",
            headers=aids_headers,
            json={"text": "CSE_AIDS Lab Schedule updated for Semester III."},
        )
    assert aids_notice.status_code == 201
    assert aids_notice.json()["target_department"] == "CSE_AIDS"

    assert (
        client.delete(
            f"/api/v1/announcements/{aids_notice.json()['id']}",
            headers=aiml_headers,
        ).status_code
        == 403
    )

    # Super Admin lists all users and completely deletes s1
    all_users = client.get("/api/v1/superadmin/users", headers=admin_headers)
    assert all_users.status_code == 200
    s1_id = s1.json()["user"]["id"]
    del_s1 = client.delete(f"/api/v1/superadmin/users/{s1_id}", headers=admin_headers)
    assert del_s1.status_code == 204
    # Deleted user's token is rejected and user is gone
    assert client.get("/api/v1/auth/me", headers=s1_headers).status_code == 401
