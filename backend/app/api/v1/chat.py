from collections import defaultdict
from datetime import datetime, timedelta, timezone
from uuid import UUID
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload
from app.api.v1.communities import require_community_membership
from app.core.database import SessionLocal, get_db
from app.core.security import _decode_token, enforce_ai_rate_limit, get_current_user
from app.models.community import CommunityChatCursor, CommunityMessage, User
from app.schemas.community import (
    ChatAssistRequest,
    ChatAssistResponse,
    ChatHistoryResponse,
    ChatMessageCreate,
    ChatMessageResponse,
    ChatSummarizeRequest,
    ChatSummaryResponse,
)
from app.services.ai_service import (
    AIServiceError,
    assist_chat_message,
    summarize_community_chat,
)

router = APIRouter(tags=["Community Chat"])


class CommunityChatManager:
    """In-memory WebSocket connection manager scoped per community."""

    def __init__(self) -> None:
        self.rooms: dict[UUID, set[WebSocket]] = defaultdict(set)

    async def connect(self, community_id: UUID, websocket: WebSocket) -> None:
        await websocket.accept()
        self.rooms[community_id].add(websocket)

    def disconnect(self, community_id: UUID, websocket: WebSocket) -> None:
        self.rooms[community_id].discard(websocket)
        if not self.rooms[community_id]:
            self.rooms.pop(community_id, None)

    async def broadcast(self, community_id: UUID, payload: dict) -> None:
        dead: list[WebSocket] = []
        for ws in list(self.rooms.get(community_id, ())):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(community_id, ws)


chat_manager = CommunityChatManager()


def _serialize_message(msg: CommunityMessage, sender: User) -> ChatMessageResponse:
    return ChatMessageResponse(
        id=msg.id,
        community_id=msg.community_id,
        sender_id=msg.sender_id,
        sender_name=sender.name,
        sender_role=sender.role,
        content=msg.content,
        created_at=msg.created_at,
    )


@router.websocket("/ws/communities/{community_id}")
async def community_chat_websocket(
    websocket: WebSocket,
    community_id: UUID,
    token: str = Query(...),
) -> None:
    """Real-time WebSocket endpoint for approved community members."""
    db = SessionLocal()
    try:
        payload = _decode_token(token)
        user_uuid = UUID(payload.get("sub", ""))
        user = db.execute(select(User).where(User.id == user_uuid)).scalar_one_or_none()
        if user is None:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        require_community_membership(db, community_id, user)
    except Exception:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        db.close()
        return

    await chat_manager.connect(community_id, websocket)
    try:
        while True:
            data = await websocket.receive_json()
            raw_content = str(data.get("content", "")).strip()
            if not raw_content or len(raw_content) > 4000:
                continue
            msg = CommunityMessage(
                community_id=community_id,
                sender_id=user.id,
                content=raw_content,
            )
            db.add(msg)
            db.commit()
            db.refresh(msg)
            serialized = _serialize_message(msg, user).model_dump(mode="json")
            await chat_manager.broadcast(community_id, serialized)
    except WebSocketDisconnect:
        chat_manager.disconnect(community_id, websocket)
    finally:
        db.close()


@router.get(
    "/api/v1/communities/{community_id}/chat/messages",
    response_model=ChatHistoryResponse,
)
def get_chat_messages(
    community_id: UUID,
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatHistoryResponse:
    """Fetch recent chat messages and unread count for an approved member."""
    require_community_membership(db, community_id, current_user)

    cursor = db.execute(
        select(CommunityChatCursor).where(
            CommunityChatCursor.community_id == community_id,
            CommunityChatCursor.user_id == current_user.id,
        )
    ).scalar_one_or_none()

    last_read_at = cursor.last_read_at if cursor else None

    if last_read_at is not None:
        unread_count = db.execute(
            select(func.count(CommunityMessage.id)).where(
                CommunityMessage.community_id == community_id,
                CommunityMessage.created_at > last_read_at,
                CommunityMessage.sender_id != current_user.id,
            )
        ).scalar_one()
    else:
        unread_count = db.execute(
            select(func.count(CommunityMessage.id)).where(
                CommunityMessage.community_id == community_id,
                CommunityMessage.sender_id != current_user.id,
            )
        ).scalar_one()

    rows = (
        db.execute(
            select(CommunityMessage)
            .options(joinedload(CommunityMessage.sender))
            .where(CommunityMessage.community_id == community_id)
            .order_by(CommunityMessage.created_at.desc())
            .limit(limit)
        )
        .scalars()
        .all()
    )
    rows.reverse()

    return ChatHistoryResponse(
        messages=[_serialize_message(m, m.sender) for m in rows],
        unread_count=unread_count,
        last_read_at=last_read_at,
    )


@router.post(
    "/api/v1/communities/{community_id}/chat/messages",
    response_model=ChatMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_chat_message(
    community_id: UUID,
    payload: ChatMessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatMessageResponse:
    """Send a chat message via REST and broadcast to connected WebSocket clients."""
    require_community_membership(db, community_id, current_user)
    cleaned = payload.content.strip()
    if not cleaned:
        raise HTTPException(status_code=422, detail="Message cannot be empty.")

    msg = CommunityMessage(
        community_id=community_id,
        sender_id=current_user.id,
        content=cleaned,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)

    response = _serialize_message(msg, current_user)
    await chat_manager.broadcast(community_id, response.model_dump(mode="json"))
    return response


@router.post("/api/v1/communities/{community_id}/chat/read")
def mark_chat_read(
    community_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Update the member's last_read_at cursor to now."""
    require_community_membership(db, community_id, current_user)
    now = datetime.now(timezone.utc)
    cursor = db.execute(
        select(CommunityChatCursor).where(
            CommunityChatCursor.community_id == community_id,
            CommunityChatCursor.user_id == current_user.id,
        )
    ).scalar_one_or_none()
    if cursor is None:
        cursor = CommunityChatCursor(
            community_id=community_id, user_id=current_user.id, last_read_at=now
        )
        db.add(cursor)
    else:
        cursor.last_read_at = now
    db.commit()
    return {"last_read_at": now.isoformat()}


@router.post(
    "/api/v1/communities/{community_id}/chat/summarize",
    response_model=ChatSummaryResponse,
)
def summarize_missed_chat(
    request: Request,
    community_id: UUID,
    payload: ChatSummarizeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatSummaryResponse:
    """Generate a one-shot structured AI catch-up summary of missed/recent chat messages."""
    require_community_membership(db, community_id, current_user)
    enforce_ai_rate_limit(request)

    stmt = (
        select(CommunityMessage)
        .options(joinedload(CommunityMessage.sender))
        .where(CommunityMessage.community_id == community_id)
    )

    if payload.scope == "unread":
        cursor = db.execute(
            select(CommunityChatCursor).where(
                CommunityChatCursor.community_id == community_id,
                CommunityChatCursor.user_id == current_user.id,
            )
        ).scalar_one_or_none()
        if cursor is not None:
            stmt = stmt.where(CommunityMessage.created_at > cursor.last_read_at)
        stmt = stmt.order_by(CommunityMessage.created_at.asc()).limit(200)
        messages = list(db.execute(stmt).scalars().all())
    elif payload.scope == "last_24h":
        since = datetime.now(timezone.utc) - timedelta(hours=24)
        stmt = (
            stmt.where(CommunityMessage.created_at >= since)
            .order_by(CommunityMessage.created_at.asc())
            .limit(200)
        )
        messages = list(db.execute(stmt).scalars().all())
    else:
        messages = list(
            db.execute(stmt.order_by(CommunityMessage.created_at.desc()).limit(50))
            .scalars()
            .all()
        )
        messages.reverse()

    if not messages:
        return ChatSummaryResponse(
            tldr="No messages found for the selected catch-up window.",
            decisions=[],
            action_items=[],
            open_questions=[],
            message_count=0,
            ai_model="none",
        )

    lines = [
        f"[{m.created_at.strftime('%Y-%m-%d %H:%M')}] {m.sender.name}: {m.content}"
        for m in messages
    ]
    try:
        summary, model_label = summarize_community_chat(lines)
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ChatSummaryResponse(
        tldr=summary["tldr"],
        decisions=summary["decisions"],
        action_items=summary["action_items"],
        open_questions=summary["open_questions"],
        message_count=len(messages),
        ai_model=model_label,
    )


@router.post(
    "/api/v1/communities/{community_id}/chat/assist",
    response_model=ChatAssistResponse,
)
def polish_chat_draft(
    request: Request,
    community_id: UUID,
    payload: ChatAssistRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatAssistResponse:
    """Fix spelling, grammar, and sentence formation on a draft message before sending."""
    require_community_membership(db, community_id, current_user)
    enforce_ai_rate_limit(request)

    try:
        improved, model_label = assist_chat_message(payload.draft.strip(), payload.mode)
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ChatAssistResponse(improved_text=improved, ai_model=model_label)
