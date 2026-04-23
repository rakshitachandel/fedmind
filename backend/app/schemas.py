from __future__ import annotations

from typing import Any, Optional
from pydantic import BaseModel

class AuthPayload(BaseModel):
    name: Optional[str] = None
    email: str
    password: str

class LoginPayload(BaseModel):
    email: str
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict[str, Any]

class PHQReportIn(BaseModel):
    client_id: str
    score: int
    level: str
    answers: list[int]
    support_label: Optional[str] = None

class EmotionReportIn(BaseModel):
    client_id: str
    dominant_emotion: str
    scores: dict[str, float]
    support_label: str
    face_found: bool = True
    confirmed_emotion: str = ""

class ChatCreateIn(BaseModel):
    title: str = "New Chat"

class ChatSendIn(BaseModel):
    chat_id: Optional[int] = None
    message: str

class FLUpdateIn(BaseModel):
    client_id: str
    model_name: str = "support_model"
    weights: list[dict[str, Any]]
    sample_count: int = 0

class FLGlobalOut(BaseModel):
    model_name: str
    round_number: int
    sample_count: int
    weights: list[dict[str, Any]]


class WeightUpdateIn(BaseModel):
    client_id: str
    model_name: str = "emotion_cnn"
    weights: list[dict[str, Any]]
    sample_count: int = 0

class BatchConfigIn(BaseModel):
    batch_size: Optional[int] = None
    interval_seconds: Optional[int] = None

class BatchConfigOut(BaseModel):
    batch_size: int
    interval_seconds: int
    training_running: bool
    queue_size: int

class ModelVersionOut(BaseModel):
    model_name: str
    version: int
    accuracy: float = 0.0
    loss: float = 0.0
    precision_score: float = 0.0
    recall: float = 0.0
    f1_score: float = 0.0
    confidence: float = 0.0
    path: str = ""

class DashboardStatusOut(BaseModel):
    queue_size: int = 0
    training_status: str = "idle"
    batch_config: dict[str, Any] = {}
    last_batch_size: int = 0
    model: dict[str, Any] = {}
    training_history: list[dict[str, Any]] = []

class ChatStreamIn(BaseModel):
    chat_id: Optional[int] = None
    message: str
