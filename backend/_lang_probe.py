import httpx
from app.core.config import settings

url = settings.VOICE_CHAT_API_URL
headers = {"Accept": "application/json", "ngrok-skip-browser-warning": "true"}
samples = [
    ("kannada", "ಟೊಮೇಟೊ"),
    ("kannada", "ಬೆಲೆ ಎಷ್ಟು"),
    ("marathi", "किंमत"),
    ("marathi", "टोमॅटो"),
    ("bengali", "দাম"),
    ("bengali", "টমেটো"),
    ("auto", "দাম কত"),
    ("bengali", "আজকের দাম কত"),
    ("auto", "આજે ટમેટા"),
    ("hindi", "આજે ટમેટાનો ભાવ શું છે?"),
    ("english", "આજે ટમેટાનો ભાવ શું છે?"),
    ("hindi", "آج ٹماٹر کی قیمت کیا ہے؟"),
]
for lang, text in samples:
    response = httpx.post(url, json={"text": text, "language": lang}, headers=headers, timeout=45)
    data = response.json()
    print(lang, "err=", data.get("error"), "det=", data.get("detected_language"), "text=", text)
