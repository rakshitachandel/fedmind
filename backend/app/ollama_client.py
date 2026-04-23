from __future__ import annotations

from typing import Any, AsyncGenerator
from openai import AsyncOpenAI
from .config import settings

SYSTEM_PROMPT = """You are FedMind, a supportive mental health assistant.
Be warm, brief, non-judgmental, and practical.
Do not diagnose. Encourage professional help when risk is high.
If the user mentions self-harm, respond with immediate safety-oriented support and crisis guidance.
"""

client = AsyncOpenAI(
    base_url="http://localhost:11434/v1",
    api_key="ollama"
)


async def generate_reply(
    user_message: str,
    context: str,
    history: list[dict[str, str]] | None = None
) -> str:

    messages: list[dict[str, str]] = [
        {"role": "system", "content": SYSTEM_PROMPT}
    ]

    if context:
        messages.append({"role": "system", "content": context})

    if history:
        messages.extend(history[-8:])

    messages.append({"role": "user", "content": user_message})

    try:
        response = await client.chat.completions.create(
            model=settings.ollama_model,
            messages=messages,
            temperature=0.6,
        )

        text = response.choices[0].message.content

        if text and text.strip():
            return text.strip()

    except Exception as e:
        print("Ollama error:", e)

    return (
        "I am here with you. Try one small step: slow breathing, a glass of water, or a 2-minute walk. "
        "If things feel overwhelming or unsafe, please reach out to someone you trust or local emergency support."
    )


async def generate_reply_stream(
    user_message: str,
    context: str,
    history: list[dict[str, str]] | None = None,
) -> AsyncGenerator[str, None]:
    messages: list[dict[str, str]] = [
        {"role": "system", "content": SYSTEM_PROMPT}
    ]

    if context:
        messages.append({"role": "system", "content": context})

    if history:
        messages.extend(history[-8:])

    messages.append({"role": "user", "content": user_message})

    try:
        stream = await client.chat.completions.create(
            model=settings.ollama_model,
            messages=messages,
            temperature=0.6,
            stream=True,
        )

        async for chunk in stream:
            delta = chunk.choices[0].delta if chunk.choices else None
            if delta and delta.content:
                yield delta.content

    except Exception as e:
        print("Ollama streaming error:", e)
        yield (
            "I am here with you. Try one small step: slow breathing, a glass of water, or a 2-minute walk. "
            "If things feel overwhelming or unsafe, please reach out to someone you trust or local emergency support."
        )