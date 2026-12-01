# AgriConnect AI — API Reference

Base URL: `http://localhost:8000`
Interactive OpenAPI Docs: `http://localhost:8000/docs`

## Health
- `GET /` — App status
- `GET /health` — Live MongoDB ping & collection list

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Free `farmer` or `buyer` registration
- `POST /api/auth/login` — Email/password login -> JWT access + refresh tokens
- `POST /api/auth/token` — OAuth2 form login for Swagger UI
- `POST /api/auth/refresh` — Exchange refresh token for fresh token pair
- `GET /api/auth/me` — Current authenticated user

## Users (`/api/users`)
- `GET /api/users/me` — Full profile
- `PUT /api/users/me` — Update profile & farm GPS coordinates
- `POST /api/users/me/avatar` — Upload profile image
- `PUT /api/users/me/password` — Change password
- `GET /api/users/{user_id}/public` — Public farmer/buyer profile

## Marketplace Products (`/api/products`)
- `POST /api/products/` — Create crop listing (Farmer)
- `POST /api/products/{id}/images` — Upload crop photos (Farmer)
- `GET /api/products/` — Search, filter, sort active listings
- `GET /api/products/my-listings` — Farmer's own listings
- `GET /api/products/{id}` — Listing details
- `PUT /api/products/{id}` — Update listing (Farmer)
- `DELETE /api/products/{id}` — Delete listing (Farmer / Admin)

## Live Bidding (`/api/bids`)
- `POST /api/bids/` — Place/increase bid (Buyer, atomic concurrency guard)
- `GET /api/bids/product/{product_id}` — Listing bid summary & history
- `GET /api/bids/my-bids` — Buyer's bids + settlement status
- `GET /api/bids/farmer/incoming` — Farmer's incoming bids
- `PUT /api/bids/{bid_id}/accept` — Accept bid & create pending transaction (Farmer)
- `PUT /api/bids/{bid_id}/reject` — Reject bid & recalculate highest bid (Farmer)

## Razorpay Test Mode & Wallet (`/api/payment`, `/api/wallet`, `/api/transactions`)
- `POST /api/payment/create-order` — Create Razorpay order (`transaction` or `wallet_topup`)
- `POST /api/payment/verify` — Verify HMAC-SHA256 Razorpay signature & settle
- `GET /api/wallet/balance` — Buyer wallet balance
- `GET /api/wallet/history` — Wallet credit/debit ledger
- `POST /api/wallet/pay-transaction/{tx_id}` — Atomic wallet payment for accepted bid
- `GET /api/transactions/` — User transaction history
- `GET /api/transactions/{tx_id}` — Transaction receipt

## Farmer Rewards (`/api/rewards`)
- `GET /api/rewards/me` — Points balance, tier progress & history
- `GET /api/rewards/rules` — Active reward rules
- `POST /api/rewards/redeem` — Redeem points for discount voucher

## Equipment Marketplace (`/api/equipment`)
- `POST /api/equipment/`, `POST /api/equipment/{id}/images`, `GET /api/equipment/`, `DELETE /api/equipment/{id}`

## Market Intelligence & ML (`/api/market`)
- `GET /api/market/prices` — Stored market records (price, MSP, arrivals, source, date) + `latest_updated_at`
- `POST /api/market/sync` — Sync from `data.gov.in` Agmarknet API, optionally filtered by crop (`commodity`) and state; requires `DATA_GOV_API_KEY`
- `POST /api/market/import-csv` — Import dated Agmarknet or commodity price/arrival CSV records; repeat uploads update matching rows
- `GET /api/market/benchmark` — Compare a listing's expected price (INR/quintal) with its crop's stored recent price band; optionally scope to state and district
- `GET /api/market/predict` — Per-crop price, arrival, and source-provided demand forecasts; optional expected-price comparison; platform bid-count forecast; chronological baseline metrics
- `POST /api/market/recommend` — Rank named markets by forecast price minus farmer-provided or imported transport cost per quintal; returns an unavailable reason if location, price history, or cost data is missing

## AI & Voice (`/api/ai`, `/api/voice`)
- `POST /api/ai/chat`, `GET /api/ai/conversations`, `GET /api/ai/conversations/{id}`, `DELETE /api/ai/conversations/{id}`
- `POST /api/voice/browser-chat` — Accept microphone audio, transcribe and synthesize with Deepgram, forward the transcript to the configured external chat API (`{text, language: "auto"}`), and save the turn; requires backend `DEEPGRAM_API_KEY`
- `POST /api/voice/external-chat` — Legacy ElevenLabs transcription and speech endpoint
- `GET /api/voice/status`, `POST /api/voice/transcribe`, `POST /api/voice/synthesize`, `POST /api/voice/converse` (legacy OpenRouter voice path), `GET /api/voice/agent-signed-url`

## Chat, Notifications & Admin (`/api/chat`, `/api/notifications`, `/api/admin`, `/ws`)
- `POST /api/chat/send`, `GET /api/chat/conversations`, `GET /api/chat/messages/{user_id}`
- `GET /api/notifications/`, `PUT /api/notifications/{id}/read`, `PUT /api/notifications/read-all`
- `POST /api/admin/reports` (authenticated users)
- `GET /api/admin/stats`, `/users`, `/users/{id}/toggle-active`, `/listings`, `/bids`, `/transactions`, `/rewards`, `PUT /api/admin/reward-rules`, `GET /api/admin/reports`, `PUT /api/admin/reports/{id}` (Admin only)
- `WS /ws/{user_id}?token={jwt}` — Real-time bidding rooms, notifications, chat, wallet & listing updates
