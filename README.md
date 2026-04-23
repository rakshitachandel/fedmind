# FedMind Complete Project

## What is included

- React frontend with local webcam emotion detection
- PHQ-9 survey flow
- Backend auth with JWT
- Chatbot backend using Ollama
- Report storage for survey + emotions
- Federated learning endpoints for the local support model

## Backend

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Frontend

```bash
cp .env.example .env
npm install
npm run dev
```

## Ollama

Run Ollama locally and make sure the model name in `backend/.env` exists. The default is `llama3.1`. If Ollama is not available, the backend returns a safe fallback reply.

## Emotion model files

The frontend uses the existing local face-api model files from `public/models`. No webcam image is sent to the backend.
