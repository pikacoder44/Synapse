<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/assets/brand/synapse-logo.svg">
  <img src="public/assets/brand/synapse-logo-light.svg" alt="Synapse" height="48">
</picture>

# Synapse — Multi-game platform to train and benchmark your cognitive skills

> **Live Application:** [synapse-pi-beige.vercel.app](https://synapse-pi-beige.vercel.app)  
> **Developer:** Syed Muhammad Hashir Ali ([hashir.dev](https://hashir-dev-delta.vercel.app/))

Synapse is a high-precision, web-based cognitive training suite designed to measure, train, and benchmark fundamental spatial perception, color discrimination, and visual reaction speed. Built with a dark charcoal design system, Synapse provides instant performance feedback and global leaderboard tracking across three core cognitive modules.

---

## 🎮 Cognitive Modules

### 1. 📏 ScaleGuess (Spatial & Dimensional Estimation)
- **Concept:** Estimate the real-world scale of objects across multi-order logarithmic dimensions—from sub-micron molecular structures ($\text{nm}/\mu\text{m}$) to planetary scales ($\text{km}$).
- **Engine:** SVG vector rendering with unpadded scale transformations to ensure 100% geometric accuracy.
- **Scoring:** Precision-based scoring curve using logarithmic deviation from real-world metric attributes.

### 2. 🎨 Not Color Blind (HSB Color Memory & Discrimination)
- **Concept:** Train fine-grained color perception and working visual memory under strict time constraints.
- **Engine:** Dynamic HSB (Hue, Saturation, Brightness) color manipulation algorithms.
- **Gameplay:** Memorize a target swatch within 5 seconds, then reconstruct the exact shade using 3-axis interactive sliders.

### 3. ⚡ Human Benchmark (Visual Reflex Speed)
- **Concept:** Benchmark millisecond-level neural reaction latency.
- **Engine:** High-frequency event loop tracking with anti-anticipation logic (false start detection).
- **Analytics:** 5-round average reaction time tracking ($\text{ms}$) with latency distribution breakdowns.

---

## 🛠️ Tech Stack & Architecture

Synapse is engineered as a Vercel Multi-Service project, separating client-side rendering from serverless REST API microservices:

### **Frontend**
- **Framework:** React 19 + Vite
- **Styling:** Tailwind CSS v4 (custom design tokens, dark theme)
- **Icons:** Lucide React
- **Type Safety:** TypeScript (Strict mode)

### **Backend & Database**
- **Runtime:** Node.js + Express.js
- **Database:** PostgreSQL (Supabase) with zero-config in-memory fallback for local development
- **Authentication:** JWT in HttpOnly cookies, with Google and GitHub OAuth
- **Deployment:** Vercel Multi-Service (`vercel.json` routing architecture)

---

## 🚀 Getting Started Locally

### Prerequisites
- Node.js (v20.19 or higher)
- npm or pnpm

### 1. Clone the Repository
```bash
git clone https://github.com/pikacoder44/Synapse.git
cd Synapse
```

### 2. Install Dependencies
Install root and server dependencies:
```bash
npm install
npm install --prefix server
```

### 3. Set Up Environment Variables
Copy `.env.example` to `.env.local` (client) and `server/.env.example` to `server/.env` (server). Both files describe each variable. Without `DATABASE_URL` the server uses an in-memory store (development only).

### 4. Run Development Servers
One command starts the Express API (`:3001`) and the Vite client (`:5173`):
```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## 📊 Quality Assurance & Verification
```bash
npm run lint && npx tsc -b && npx tsc --noEmit --project server/tsconfig.json
npm test                      # API and rule tests, in memory
npm run build && npm run build --prefix server
```
`TEST_DATABASE_URL=postgresql://... npm test` runs the same tests against a local PostgreSQL. Never point it at a shared database.

---

## 🚢 Production Deployment & Security

The API listens at once and prepares the database behind it, retrying until it succeeds. `/api/health` answers 503 until `database.connected` and `database.initialized` are both true.

- Set `DATABASE_URL` and a long random `JWT_SECRET`; the server will not start without them in production.
- Serve the client and `/api` from one origin (`vercel.json` does); sessions are HttpOnly same-site cookies.
- Database changes are applied at server start and are additive only.
- Scores are computed and validated by the server, but game rounds are played in the browser, so a determined player can still submit invented results.

---

## 👨‍💻 Author
**Syed Muhammad Hashir Ali**  
Backend & Full-Stack Software Engineer  
- **Portfolio:** [hashir.dev](https://hashir-dev-delta.vercel.app/)  
- **GitHub:** [@pikacoder44](https://github.com/pikacoder44)  
- **LinkedIn:** [syedmhashirali](https://www.linkedin.com/in/syedmhashirali/)  
- **Email:** hashiralibusiness@gmail.com  

---

## 📄 License
This project is licensed under the [MIT License](LICENSE).
