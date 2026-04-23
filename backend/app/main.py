from __future__ import annotations

import asyncio
import json
import os
from datetime import datetime
from typing import Any

from pydantic import BaseModel
from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from sqlalchemy import desc, select, func
from sqlalchemy.orm import Session

from .config import batch_config, settings
from .db import Base, SessionLocal, engine
from .fl import average_weight_sets, normalize_weights
from .models import Chat, EmotionReport, FLState, FLUpdate, Message, ModelVersion, PHQReport, TrainingLog, User, WeightUpdate
from .ollama_client import generate_reply, generate_reply_stream
from .schemas import (
    AuthPayload, BatchConfigIn, BatchConfigOut, ChatCreateIn, ChatSendIn, ChatStreamIn,
    EmotionReportIn, FLUpdateIn, LoginPayload, ModelVersionOut, PHQReportIn, TokenResponse, WeightUpdateIn,
)
from .security import create_access_token, hash_password, verify_password, decode_token
from .services import (
    build_dashboard_status, build_report_payload, create_chat_title, ensure_global_state,
    get_latest_model_version, get_queue_size, make_chat_context, phq_severity,
    run_batch_aggregation, support_label_from_state,
)

Base.metadata.create_all(bind=engine)

os.makedirs(os.path.join("storage", "models"), exist_ok=True)

app = FastAPI(title=settings.app_name)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/storage/models", StaticFiles(directory=os.path.join("storage", "models")), name="model_files")

bearer = HTTPBearer(auto_error=False)


def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _user_to_dict(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "created_at": user.created_at.isoformat(),
    }


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(db_session),
) -> User:
    if not credentials:
        raise HTTPException(status_code=401, detail="Missing authorization token")
    try:
        payload = decode_token(credentials.credentials)
        user_id = int(payload.get("sub"))
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user



class ConnectionManager:

    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        dead = []
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                dead.append(connection)
        for conn in dead:
            self.disconnect(conn)


ws_manager = ConnectionManager()



async def periodic_batch_check():

    while True:
        try:
            db = SessionLocal()
            queue_size = get_queue_size(db, "emotion_cnn")
            db.close()
            print(f"[FedMind] Queue check: {queue_size} pending / {batch_config.batch_size} threshold")

            if queue_size >= batch_config.batch_size and not batch_config.training_running:
                print(f"[FedMind] Triggering batch aggregation ({queue_size} items)...")
                result = run_batch_aggregation("emotion_cnn", dp_epsilon=1.0)
                if result:
                    print(f"[FedMind] Aggregation complete: round {result['round']}")
                    db = SessionLocal()
                    status = build_dashboard_status(db, "emotion_cnn")
                    db.close()
                    await ws_manager.broadcast(status)

        except Exception as e:
            print(f"Periodic batch check error: {e}")

        await asyncio.sleep(60)


def seed_initial_model():
    db = SessionLocal()
    try:
        from .services import get_latest_model_version, ensure_global_state
        from .models import ModelVersion
        import numpy as np

        latest = get_latest_model_version(db, "emotion_cnn")
        if not latest:
            print("[FedMind] First boot detected. Seeding Initial V1 Global CNN Weights...")
            rng = np.random.default_rng(2025)
            limit = np.sqrt(6 / (128 + 7))
            weights = [
                {
                    "shape": [128, 7],
                    "values": rng.uniform(-limit, limit, size=(128, 7)).flatten().tolist()
                },
                {
                    "shape": [7],
                    "values": np.zeros(7).tolist()
                }
            ]
            state = ensure_global_state(db, "emotion_cnn")
            state.global_weights_json = json.dumps(weights)
            state.round_number = 1
            state.sample_count = 0
            
            model_dir = os.path.join("storage", "models", "emotion_cnn", "v1")
            os.makedirs(model_dir, exist_ok=True)
            
            with open(os.path.join(model_dir, "weights.json"), "w") as f:
                json.dump(weights, f)
                
            manifest = {
                "format": "fedmind-weights-v1",
                "model_name": "emotion_cnn",
                "version": 1,
                "generatedBy": "FedMind Startup Seed",
                "weightsManifest": [{
                    "paths": ["weights.json"],
                    "weights": [
                        {"name": f"layer_{i}", "shape": layer["shape"], "dtype": "float32"}
                        for i, layer in enumerate(weights)
                    ]
                }]
            }
            with open(os.path.join(model_dir, "model.json"), "w") as f:
                json.dump(manifest, f, indent=2)

    
            db.add(ModelVersion(
                model_name="emotion_cnn",
                version=1,
                accuracy=0.1428, loss=1.9,
                precision_score=0.1428, recall=0.1428, f1_score=0.1428, confidence=0.0,
                path=model_dir
            ))
            db.commit()
            print("[FedMind] V1 Model Successfully Seeded!")
    except Exception as e:
        print(f"Failed to seed initial model: {e}")
        db.rollback()
    finally:
        db.close()

@app.on_event("startup")
async def startup_event():
    seed_initial_model()
    asyncio.create_task(periodic_batch_check())



@app.get("/api/health")
def health():
    return {"ok": True, "app": settings.app_name}

@app.post("/api/auth/register", response_model=TokenResponse)
def register(payload: AuthPayload, db: Session = Depends(db_session)):
    email = payload.email.strip().lower()
    if not payload.password or len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    existing = db.execute(select(User).where(User.email == email)).scalars().first()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered")

    user = User(name=payload.name or email.split("@")[0], email=email, password_hash=hash_password(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": str(user.id), "email": user.email})
    return TokenResponse(access_token=token, user=_user_to_dict(user))

@app.post("/api/auth/login", response_model=TokenResponse)
def login(payload: LoginPayload, db: Session = Depends(db_session)):
    email = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalars().first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token({"sub": str(user.id), "email": user.email})
    return TokenResponse(access_token=token, user=_user_to_dict(user))

@app.get("/api/auth/me")
def me(user: User = Depends(get_current_user)):
    return {"user": _user_to_dict(user)}

@app.post("/api/phq9/report")
def submit_phq9_report(payload: PHQReportIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    score = int(payload.score)
    severity, severity_key = phq_severity(score)
    support_label = payload.support_label or support_label_from_state(score, "neutral")
    report = PHQReport(
        user_id=user.id,
        client_id=payload.client_id,
        score=score,
        severity=severity,
        support_label=support_label,
        answers_json=json.dumps(payload.answers),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {
        "id": report.id,
        "score": report.score,
        "severity": report.severity,
        "support_label": report.support_label,
        "created_at": report.created_at.isoformat(),
    }

@app.post("/api/emotion/report")
def submit_emotion_report(payload: EmotionReportIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    report = EmotionReport(
        user_id=user.id,
        client_id=payload.client_id,
        dominant_emotion=payload.dominant_emotion,
        scores_json=json.dumps(payload.scores),
        support_label=payload.support_label,
        face_found=payload.face_found,
        confirmed_emotion=payload.confirmed_emotion,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {
        "id": report.id,
        "dominant_emotion": report.dominant_emotion,
        "support_label": report.support_label,
        "face_found": report.face_found,
        "created_at": report.created_at.isoformat(),
    }

@app.get("/api/reports/latest")
def latest_report(user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    return build_report_payload(db, user.id)

@app.get("/api/reports/phq-history")
def phq_history(limit: int = 20, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    rows = db.execute(
        select(PHQReport).where(PHQReport.user_id == user.id).order_by(desc(PHQReport.created_at)).limit(limit)
    ).scalars().all()
    return {
        "items": [
            {"id": r.id, "score": r.score, "severity": r.severity, "support_label": r.support_label, "created_at": r.created_at.isoformat()}
            for r in reversed(rows)
        ]
    }

@app.get("/api/reports/emotion-history")
def emotion_history(limit: int = 20, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    rows = db.execute(
        select(EmotionReport).where(EmotionReport.user_id == user.id).order_by(desc(EmotionReport.created_at)).limit(limit)
    ).scalars().all()
    return {
        "items": [
            {
                "id": r.id,
                "dominant_emotion": r.dominant_emotion,
                "scores": json.loads(r.scores_json or "{}"),
                "support_label": r.support_label,
                "face_found": r.face_found,
                "created_at": r.created_at.isoformat(),
            }
            for r in reversed(rows)
        ]
    }

@app.get("/api/dashboard/summary")
def dashboard_summary(user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    phq = db.execute(select(PHQReport).where(PHQReport.user_id == user.id).order_by(desc(PHQReport.created_at)).limit(1)).scalars().first()
    emotion = db.execute(select(EmotionReport).where(EmotionReport.user_id == user.id).order_by(desc(EmotionReport.created_at)).limit(1)).scalars().first()
    chat_count = db.scalar(select(func.count()).select_from(Chat).where(Chat.user_id == user.id)) or 0
    message_count = db.scalar(select(func.count()).select_from(Message).join(Chat, Chat.id == Message.chat_id).where(Chat.user_id == user.id)) or 0
    return {
        "user": _user_to_dict(user),
        "chat_count": chat_count,
        "message_count": message_count,
        "phq": None if not phq else {"score": phq.score, "severity": phq.severity, "support_label": phq.support_label, "created_at": phq.created_at.isoformat()},
        "emotion": None if not emotion else {"dominant_emotion": emotion.dominant_emotion, "scores": json.loads(emotion.scores_json), "support_label": emotion.support_label, "face_found": emotion.face_found, "created_at": emotion.created_at.isoformat()},
    }

@app.get("/api/chats")
def list_chats(user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    chats = db.execute(select(Chat).where(Chat.user_id == user.id).order_by(desc(Chat.updated_at))).scalars().all()
    payload = []
    for chat in chats:
        last_message = db.execute(select(Message).where(Message.chat_id == chat.id).order_by(desc(Message.created_at)).limit(1)).scalars().first()
        payload.append({
            "id": chat.id,
            "title": chat.title,
            "status": chat.status,
            "created_at": chat.created_at.isoformat(),
            "updated_at": chat.updated_at.isoformat(),
            "last_message": None if not last_message else {
                "role": last_message.role,
                "content": last_message.content,
                "created_at": last_message.created_at.isoformat(),
            },
        })
    return {"items": payload}

@app.post("/api/chats")
def create_chat(payload: ChatCreateIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    chat = Chat(user_id=user.id, title=payload.title or "New Chat", status="ACTIVE")
    db.add(chat)
    db.commit()
    db.refresh(chat)
    return {"chat": {"id": chat.id, "title": chat.title, "status": chat.status, "created_at": chat.created_at.isoformat()}}

@app.get("/api/chats/{chat_id}/messages")
def get_messages(chat_id: int, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    chat = db.get(Chat, chat_id)
    if not chat or chat.user_id != user.id:
        raise HTTPException(status_code=404, detail="Chat not found")
    messages = db.execute(select(Message).where(Message.chat_id == chat_id).order_by(Message.created_at.asc())).scalars().all()
    return {"items": [{"id": m.id, "chat_id": m.chat_id, "role": m.role, "content": m.content, "created_at": m.created_at.isoformat()} for m in messages]}

@app.post("/api/chat/send")
async def send_chat(payload: ChatSendIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    message_text = (payload.message or "").strip()
    if not message_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    chat = None
    if payload.chat_id:
        chat = db.get(Chat, payload.chat_id)
        if not chat or chat.user_id != user.id:
            raise HTTPException(status_code=404, detail="Chat not found")
    else:
        chat = Chat(user_id=user.id, title=create_chat_title(message_text), status="ACTIVE")
        db.add(chat)
        db.commit()
        db.refresh(chat)

    db.add(Message(chat_id=chat.id, role="USER", content=message_text))
    db.commit()

    history_rows = db.execute(select(Message).where(Message.chat_id == chat.id).order_by(Message.created_at.asc())).scalars().all()
    history = [
        {"role": "user" if m.role == "USER" else "assistant", "content": m.content}
        for m in history_rows[-10:]
        if m.role in {"USER", "ASSISTANT"}
    ]
    context = make_chat_context(db, user.id)
    reply = await generate_reply(message_text, context=context, history=history[:-1])

    db.add(Message(chat_id=chat.id, role="ASSISTANT", content=reply))
    if chat.title == "New Chat":
        chat.title = create_chat_title(message_text)
    chat.status = "ACTIVE"
    db.commit()
    db.refresh(chat)

    return {
        "chat": {"id": chat.id, "title": chat.title, "status": chat.status},
        "reply": reply,
    }

@app.post("/api/fl/update")
def fl_update(payload: FLUpdateIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    normalized = normalize_weights(payload.weights)
    state = ensure_global_state(db, payload.model_name)
    merged = average_weight_sets(
        json.loads(state.global_weights_json or "[]"),
        normalized,
        int(state.sample_count or 0),
        int(payload.sample_count or 0),
    )
    state.global_weights_json = json.dumps(merged)
    state.sample_count = int(state.sample_count or 0) + int(payload.sample_count or 0)
    state.round_number = int(state.round_number or 0) + 1
    state.updated_at = datetime.utcnow()
    db.add(FLUpdate(
        user_id=user.id,
        client_id=payload.client_id,
        model_name=payload.model_name,
        weights_json=json.dumps(normalized),
        sample_count=payload.sample_count,
        round_number=state.round_number,
    ))
    db.commit()
    db.refresh(state)
    return {
        "model_name": state.model_name,
        "round_number": state.round_number,
        "sample_count": state.sample_count,
        "weights": json.loads(state.global_weights_json or "[]"),
    }

@app.get("/api/fl/global")
def fl_global(model_name: str = "support_model", user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    state = ensure_global_state(db, model_name)
    return {
        "model_name": state.model_name,
        "round_number": state.round_number,
        "sample_count": state.sample_count,
        "weights": json.loads(state.global_weights_json or "[]"),
    }

@app.get("/api/fl/status")
def fl_status(user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    states = db.execute(select(FLState)).scalars().all()
    return {
        "items": [
            {"model_name": s.model_name, "round_number": s.round_number, "sample_count": s.sample_count, "updated_at": s.updated_at.isoformat()}
            for s in states
        ]
    }


@app.get("/api/model/version")
def model_version(model_name: str = "emotion_cnn", db: Session = Depends(db_session)):
    latest = get_latest_model_version(db, model_name)
    if not latest:
        return {"version": 0, "model_name": model_name, "available": False}
    return {
        "version": latest.version,
        "model_name": latest.model_name,
        "accuracy": latest.accuracy,
        "loss": latest.loss,
        "precision": latest.precision_score,
        "recall": latest.recall,
        "f1": latest.f1_score,
        "confidence": latest.confidence,
        "available": True,
    }

@app.get("/api/model/download/{model_name}/{version}/{filename}")
def model_download(model_name: str, version: int, filename: str):
    file_path = os.path.join("storage", "models", model_name, f"v{version}", filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Model file not found")
    return FileResponse(file_path, media_type="application/json")


@app.post("/api/fl/weight-update")
def submit_weight_update(payload: WeightUpdateIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    normalized = normalize_weights(payload.weights)
    update = WeightUpdate(
        client_id=payload.client_id,
        model_name=payload.model_name,
        weights_json=json.dumps(normalized),
        sample_count=payload.sample_count,
    )
    db.add(update)
    db.commit()
    db.refresh(update)

    queue_size = get_queue_size(db, payload.model_name)
    return {
        "id": update.id,
        "queue_size": queue_size,
        "batch_threshold": batch_config.batch_size,
        "will_trigger": queue_size >= batch_config.batch_size,
    }



@app.get("/api/config")
def get_config():
    return batch_config.to_dict()

@app.post("/api/config")
def update_config(payload: BatchConfigIn):
    if batch_config.training_running:
        raise HTTPException(status_code=409, detail="Cannot modify config while training is running")
    if payload.batch_size is not None:
        if payload.batch_size < 1:
            raise HTTPException(status_code=400, detail="Batch size must be >= 1")
        batch_config.batch_size = payload.batch_size
    if payload.interval_seconds is not None:
        if payload.interval_seconds < 5:
            raise HTTPException(status_code=400, detail="Interval must be >= 5 seconds")
        batch_config.interval_seconds = payload.interval_seconds
    return batch_config.to_dict()



@app.post("/api/fl/trigger-batch")
async def trigger_batch(model_name: str = "emotion_cnn", user: User = Depends(get_current_user)):
    if batch_config.training_running:
        raise HTTPException(status_code=409, detail="Training is already running")
    result = run_batch_aggregation(model_name, dp_epsilon=1.0)
    if not result:
        return {"triggered": False, "message": "Not enough updates in queue"}

    db = SessionLocal()
    try:
        status = build_dashboard_status(db, model_name)
        await ws_manager.broadcast(status)
    finally:
        db.close()

    return {"triggered": True, "result": result}



@app.get("/api/dashboard/fl-status")
def dashboard_fl_status(model_name: str = "emotion_cnn", db: Session = Depends(db_session)):
    return build_dashboard_status(db, model_name)



@app.websocket("/ws/status")
async def websocket_status(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            db = SessionLocal()
            try:
                status = build_dashboard_status(db, "emotion_cnn")
            finally:
                db.close()
            await websocket.send_json(status)
            await asyncio.sleep(3)
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


@app.post("/api/chat-stream")
async def chat_stream(payload: ChatStreamIn, user: User = Depends(get_current_user), db: Session = Depends(db_session)):
    message_text = (payload.message or "").strip()
    if not message_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    chat = None
    if payload.chat_id:
        chat = db.get(Chat, payload.chat_id)
        if not chat or chat.user_id != user.id:
            raise HTTPException(status_code=404, detail="Chat not found")
    else:
        chat = Chat(user_id=user.id, title=create_chat_title(message_text), status="ACTIVE")
        db.add(chat)
        db.commit()
        db.refresh(chat)

    db.add(Message(chat_id=chat.id, role="USER", content=message_text))
    db.commit()

    history_rows = db.execute(select(Message).where(Message.chat_id == chat.id).order_by(Message.created_at.asc())).scalars().all()
    history = [
        {"role": "user" if m.role == "USER" else "assistant", "content": m.content}
        for m in history_rows[-10:]
        if m.role in {"USER", "ASSISTANT"}
    ]
    context = make_chat_context(db, user.id)

    chat_id = chat.id
    chat_title = chat.title
    if chat_title == "New Chat":
        chat_title = create_chat_title(message_text)
        chat.title = chat_title
        db.commit()

    async def event_stream():
        full_reply = []
        yield f"data: {json.dumps({'type': 'meta', 'chat_id': chat_id, 'title': chat_title})}\n\n"

        async for chunk in generate_reply_stream(message_text, context=context, history=history[:-1]):
            full_reply.append(chunk)
            yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"

        complete_reply = "".join(full_reply)
        save_db = SessionLocal()
        try:
            save_db.add(Message(chat_id=chat_id, role="ASSISTANT", content=complete_reply))
            save_db.commit()
        finally:
            save_db.close()

        yield f"data: {json.dumps({'type': 'done', 'chat_id': chat_id})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/api/training/history")
def training_history(model_name: str = "emotion_cnn", limit: int = 50, db: Session = Depends(db_session)):
    from .services import get_training_history
    return {"items": get_training_history(db, model_name, limit)}


class SuggestionIn(BaseModel):
    phq_score: int = 0
    severity: str = "Minimal"
    dominant_emotion: str = "neutral"
    support_label: str = "low"



@app.post("/api/suggestions/stream")
async def suggestions_stream(
    payload: SuggestionIn,
    user: User = Depends(get_current_user),
):
    prompt = (
        f"You are FedMind, a warm and professional mental-health assistant. "
        f"The user just completed a wellbeing assessment:\n"
        f"- PHQ-9 score: {payload.phq_score} ({payload.severity})\n"
        f"- Dominant emotion: {payload.dominant_emotion}\n"
        f"- Support level needed: {payload.support_label}\n\n"
        f"Give 4-5 short, empathetic, actionable wellbeing suggestions tailored specifically to "
        f"these results. Use markdown bullet points. Be warm, non-diagnostic, and encouraging. "
        f"Do NOT restate the numbers — go straight to helpful advice."
    )

    async def event_stream():
        async for chunk in generate_reply_stream(prompt, context="", history=None):
            yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")

