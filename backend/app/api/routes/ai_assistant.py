"""
AgriConnect AI - AI Agricultural Assistant Routes
"""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from beanie import PydanticObjectId

from app.core.security import get_current_user
from app.models.user import User
from app.models.ai_conversation import AIConversation
from app.services.ai.agent_service import run_agricultural_chat

router = APIRouter()


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=3000)
    language: str = Field(default="auto", min_length=2, max_length=16, pattern="^[a-zA-Z_-]+$")
    conversation_id: Optional[str] = None


@router.post("/chat")
async def chat_with_assistant(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
):
    """Send a message to the LangChain + OpenRouter agricultural AI assistant."""
    return await run_agricultural_chat(
        user=current_user,
        message=payload.message,
        language=payload.language,
        conversation_id=payload.conversation_id,
        is_voice=False,
    )


@router.get("/conversations")
async def list_conversations(current_user: User = Depends(get_current_user)):
    """List past AI conversations for the authenticated user."""
    convos = (
        await AIConversation.find(AIConversation.user_id == str(current_user.id))
        .sort("-updated_at")
        .limit(30)
        .to_list()
    )
    return [
        {
            "id": str(c.id),
            "title": c.title,
            "language": c.language,
            "is_voice": c.is_voice,
            "message_count": len(c.messages),
            "updated_at": c.updated_at,
        }
        for c in convos
    ]


@router.get("/conversations/{conversation_id}")
async def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
):
    """Get full message history for a specific AI conversation."""
    try:
        convo = await AIConversation.get(PydanticObjectId(conversation_id))
    except Exception:
        convo = None

    if not convo or convo.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {
        "id": str(convo.id),
        "title": convo.title,
        "language": convo.language,
        "is_voice": convo.is_voice,
        "messages": convo.messages,
        "created_at": convo.created_at,
        "updated_at": convo.updated_at,
    }


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
):
    """Delete an AI conversation."""
    try:
        convo = await AIConversation.get(PydanticObjectId(conversation_id))
    except Exception:
        convo = None

    if not convo or convo.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    await convo.delete()
    return {"success": True, "message": "Conversation deleted."}
