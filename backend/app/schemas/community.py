from datetime import datetime
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field

UserRoleLiteral = Literal["student", "community_admin", "college_admin"]
CommunityCategoryLiteral = Literal["Club", "Project Team", "Department", "Other"]
MembershipActionLiteral = Literal["approve", "reject"]


class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["student", "community_admin"] = "student"
    srn: str | None = Field(default=None, max_length=40)
    class_section: str | None = Field(default=None, max_length=40)
    semester: str | None = Field(default=None, max_length=30)
    department: str | None = Field(default=None, max_length=150)
    outlook_email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)


class AdminCreateUserRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["dept_admin", "general_admin"]
    department: str | None = Field(default=None, max_length=150)


class UserProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    role: Literal["student", "community_admin"] | None = None
    srn: str | None = Field(default=None, max_length=40)
    class_section: str | None = Field(default=None, max_length=40)
    semester: str | None = Field(default=None, max_length=30)
    department: str | None = Field(default=None, max_length=150)
    outlook_email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)


class UserLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    role: str
    department: str | None = None
    job_title: str | None = None
    srn: str | None = None
    class_section: str | None = None
    semester: str | None = None
    outlook_email: str | None = None
    phone: str | None = None
    profile_completed: bool = False
    microsoft_id: str | None = None
    google_id: str | None = None
    created_at: datetime


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class CommunityCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=180)
    description: str | None = Field(default=None, max_length=1000)
    category: CommunityCategoryLiteral = "Club"


class CommunityJoinRequest(BaseModel):
    invite_code: str = Field(..., min_length=4, max_length=24)


class MembershipDecisionRequest(BaseModel):
    action: MembershipActionLiteral


class CommunityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str | None = None
    category: str
    invite_code: str
    created_by: UUID
    is_active: bool
    created_at: datetime


class MyCommunityItem(BaseModel):
    community: CommunityResponse
    member_role: str
    status: str
    requested_at: datetime
    approved_at: datetime | None = None


class MembershipRequestItem(BaseModel):
    id: UUID
    community_id: UUID
    user_id: UUID
    user_name: str
    user_email: str
    member_role: str
    status: str
    requested_at: datetime
    approved_at: datetime | None = None


class ChatMessageCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)


class ChatMessageResponse(BaseModel):
    id: UUID
    community_id: UUID
    sender_id: UUID
    sender_name: str
    sender_role: str
    content: str
    created_at: datetime


class ChatHistoryResponse(BaseModel):
    messages: list[ChatMessageResponse]
    unread_count: int
    last_read_at: datetime | None = None


class ChatSummarizeRequest(BaseModel):
    scope: Literal["unread", "last_24h", "last_50"] = "unread"


class ChatSummaryResponse(BaseModel):
    tldr: str
    decisions: list[str]
    action_items: list[str]
    open_questions: list[str]
    message_count: int
    ai_model: str


class ChatAssistRequest(BaseModel):
    draft: str = Field(..., min_length=2, max_length=2000)
    mode: Literal["fix_grammar", "make_formal", "make_concise"] = "fix_grammar"


class ChatAssistResponse(BaseModel):
    improved_text: str
    ai_model: str
