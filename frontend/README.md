# Fog Mode (Kohra) Frontend

Passenger-first **Light Winter Theme** web app built with **React 18 + TypeScript + Vite + Tailwind CSS + Recharts**.

## Local Development

1. Copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL` (either your live AWS API Gateway URL or `http://127.0.0.1:3000` with `python backend/local_server.py`).
2. Install & start:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

## Production Build & AWS Amplify Hosting

- Build command: `npm run build` (output: `dist/`)
- Amplify config: `frontend/amplify.yml`
- Set `VITE_API_BASE_URL` in **AWS Amplify Console → Environment variables** to your live `ap-south-1` API Gateway URL.
