# AgriConnect AI — Intelligent Farmer-to-Market Direct Trading & Real-Time Bidding Platform

AgriConnect AI connects farmers directly with buyers through a transparent, stock-market-style real-time bidding marketplace, eliminating unnecessary middlemen. It integrates **MongoDB** for persistence, **FastAPI + WebSockets** for real-time trading, **Razorpay Test Mode** for payments and prepaid wallet top-ups, **OpenRouter + LangChain** for tool-grounded agricultural AI assistance, **Deepgram** for voice transcription and speech generation, **Scikit-learn** for short-horizon price and arrival forecasting from dated market records, and **Leaflet / OpenStreetMap** for farm location mapping.

---

## Key Features

1. **Free Farmer Registration & Role-Based Access (`farmer`, `buyer`, `admin`)**:
   - Secure JWT authentication (`access` + `refresh` tokens) with `bcrypt` password hashing.
   - Public registration restricted to `farmer` and `buyer`; admin accounts are created securely via CLI (`backend/scripts/create_admin.py`).
2. **Real-Time Farmer-to-Buyer Marketplace**:
   - Crop listings with images, quantity, quality grade, harvest date, expected minimum price, and Leaflet GPS coordinates.
   - Live marketplace broadcasts over WebSockets whenever listings are added, updated, or sold.
3. **Stock-Market-Style Live Bidding**:
   - Multiple buyers compete in real time; atomic MongoDB conditional updates prevent race conditions on simultaneous bids.
   - Live highest bid, participating buyer count, bid history, instant farmer acceptance/rejection, and automatic closure once accepted.
4. **Razorpay Test Mode Payments & Buyer Prepaid Wallet**:
   - Pay for accepted bids directly via **Razorpay Test Mode** or via the **Buyer Prepaid Wallet** (topped up through Razorpay Test Mode with HMAC-SHA256 signature verification and atomic overdraft protection).
5. **Farmer Loyalty Reward Points**:
   - Automatic point awards on completed transactions, tier progression (`Bronze` -> `Silver` -> `Gold` -> `Platinum`), voucher redemption, and admin-configurable reward rules.
6. **AI Agricultural Assistant (OpenRouter + LangChain)**:
   - Grounded in live MongoDB tools (queries actual listings, stored market prices, transactions, and reward points — never fabricates business data).
7. **Voice Assistant**:
   - Voice mode records microphone audio, automatically detects the spoken language with Deepgram, sends the transcript and detected language to `VOICE_CHAT_API_URL`, and uses a matching Deepgram voice for the reply when available. Typed messages continue to use the existing OpenRouter assistant.
8. **Multilingual Interface (`en` / `kn`) & Dark Mode**:
   - Central JSON translation dictionaries (`frontend/src/i18n/locales/en.json`, `kn.json`) ready for adding further Indian languages.
9. **Agricultural Equipment Marketplace**:
   - Real database-backed listings for tractors, harvesters, irrigation equipment, sprayers, and tools.
10. **Market Intelligence & Scikit-learn ML**:
    - Imports dated Agmarknet CSV records, including commodity-level price, MSP and arrival exports, or syncs records from `data.gov.in`.
    - Builds separate per-crop price and arrival forecasts with lag and rolling-average features. A scaled Ridge model is selected only when it beats last-value, 7-observation-mean, and 7-day seasonal baselines on a recursive chronological holdout. Missing source values remain missing.
    - Shows a simple baseline after 8 observations. It selects Ridge only after 42 observations and only if Ridge improves at least 10% over the best simple baseline across three rolling 7-observation holdouts. A single month supports only a short-horizon estimate; it is not enough to establish yearly seasonality.
    - Forecasts platform bid counts separately when dated bid history is available. This measures activity inside AgriConnect, not total crop demand. The supplied CSV has arrivals (supply) but no market-wide demand measurements.
    - Market-specific recommendations require source rows with market/location fields. A crop-only dataset supports crop-level trends but cannot identify a best mandi. Arrivals are a supply measure, not a direct measure of demand.
11. **Real-Time Notifications, Farmer-Buyer Chat & Admin Dashboard**:
    - Instant WebSocket notifications, persistent direct chat with unread counts, moderation reports, and admin oversight.

---

## Technology Stack

- **Frontend**: React 18, Vite, Tailwind CSS, Framer Motion, Chart.js, Leaflet + OpenStreetMap, Lucide Icons
- **Backend**: Python 3.12, FastAPI, WebSockets, Motor + Beanie ODM, Pydantic v2
- **Database**: MongoDB (Local Windows Service — **no Docker**)
- **Payments**: Razorpay Test Mode (`razorpay` Python SDK + Checkout.js)
- **AI & ML**: OpenRouter + LangChain, Scikit-learn, Pandas, NumPy
- **Voice**: Deepgram STT/TTS with automatic language detection; voice chat asks the configured `VOICE_CHAT_API_URL` to reply in the detected language and uses a matching Deepgram voice when available (typed chat remains OpenRouter). Legacy ElevenLabs endpoints remain available separately.

---

## Prerequisites (Windows 11)

- **Python 3.11+** (tested on Python 3.12.4)
- **Node.js 18+** & npm
- **MongoDB Community Server 7.x / 8.x** running locally on `mongodb://localhost:27017`

---

## Local Setup & Running Instructions

### 1. Backend Setup
```powershell
cd C:\Users\manis\agriconnect-ai\backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` with your keys (never commit `.env`):
- `JWT_SECRET_KEY`: random strong secret string
- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`: Razorpay **Test Mode** keys (`rzp_test_...`)
- `OPENROUTER_API_KEY`: API key from https://openrouter.ai/
- `DEEPGRAM_API_KEY`: API key from https://console.deepgram.com/ for voice transcription and speech generation.
- `ELEVENLABS_API_KEY` / `ELEVENLABS_VOICE_ID` *(optional; legacy endpoints only)*: used only by the retained legacy ElevenLabs routes.
- `DATA_GOV_API_KEY` *(optional)*: free API key from https://data.gov.in/ for Agmarknet sync

Verify MongoDB connection & indexes:
```powershell
.\venv\Scripts\python.exe scripts\verify_db.py
```

*(Optional)* Create an Administrator account:
```powershell
.\venv\Scripts\python.exe scripts\create_admin.py
```

Start FastAPI server:
```powershell
.\venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
- Swagger UI: http://localhost:8000/docs
- Health Check: http://localhost:8000/health

### 2. Frontend Setup
```powershell
cd C:\Users\manis\agriconnect-ai\frontend
copy .env.example .env
npm install
npm run dev
```
Open http://localhost:5173 in your browser.

### 3. Import Market Forecast Data
Sign in, open **Market Intelligence**, choose **Import market CSV**, and select `backend/data/agri_market_schema_transformed.csv` for the supplied national crop-level series. To exercise local-market ranking and demand forecasting end to end, generate and import `backend/data/agri_market_demo_synthetic.csv`; it has fictional markets and generated values, clearly labeled in the UI as synthetic. See [backend/data/README.md](backend/data/README.md) for data limits and the chronological model evaluation command. Synthetic results validate the demo path only, not real market accuracy.

---

## External Service Credits & Free-Tier Notes

| Service | Free Tier / Test Mode | Usage Limits & Notes |
|---|---|---|
| **MongoDB Community** | Free (local) | Runs directly on Windows 11; no cloud limits |
| **Razorpay Test Mode** | Unlimited test payments | Uses `rzp_test_` keys; test UPI `success@razorpay` or test cards; zero real money |
| **OpenRouter** | Model availability and pricing vary | The configured `meta-llama/llama-3.1-8b-instruct` model may incur usage charges; check its current pricing in OpenRouter |
| **Browser speech APIs** | Included with supported browsers | Speech recognition availability and installed voices vary by browser and operating system |
| **data.gov.in (Agmarknet)** | Free public API key | Subject to daily API call limits; CSV upload also supported |
| **OpenStreetMap / Leaflet** | Free | Standard tile usage policy applies |

---

## Testing

Run the full automated backend integration test suite:
```powershell
cd C:\Users\manis\agriconnect-ai\backend
.\venv\Scripts\pytest.exe -v
```

Verify frontend production build:
```powershell
cd C:\Users\manis\agriconnect-ai\frontend
npm run build
```

---

## Troubleshooting

- **MongoDB not connecting**: Ensure the `MongoDB` Windows service is running (`Get-Service MongoDB` or `services.msc`).
- **Razorpay / OpenRouter returning HTTP 503**: Confirm the corresponding keys in `backend/.env` are filled in (not placeholder values) and restart `uvicorn`.
- **Voice chat returning HTTP 503**: Confirm `DEEPGRAM_API_KEY` is set in `backend/.env` and restart the backend.
- **Legacy ElevenLabs endpoints returning HTTP 503**: Confirm the ElevenLabs keys in `backend/.env` are filled in; the active voice chat uses Deepgram.
- **Microphone blocked in Voice Assistant**: Allow microphone permission in your browser on `http://localhost:5173`.
- **Insufficient ML prediction data**: A baseline needs at least 8 dated observations per crop and target. Ridge model selection needs at least 42 observations for three rolling validation windows. Sync from `data.gov.in` or upload a dated market CSV.
