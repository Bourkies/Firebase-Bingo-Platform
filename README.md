# Firebase Bingo Platform (SPA Edition)

An interactive, real-time community Bingo platform designed for gaming clans and Discord servers, featuring dynamic tile boards, prerequisite unlock logic, live leaderboards, and Discord OAuth authentication.

---

## 🚀 Key Features

* **Single Page Application (SPA):** Built with React, TypeScript, Vite, and Zustand for instantaneous navigation and state management.
* **Discord-First Identity:** Sign in directly with Discord; automatically fetch server avatars and display names.
* **SVG Polygon Tile Engine:** Crisp 360° borders and glowing overlays for all shapes including **triangles, hexagons, rectangles, and custom polygons**.
* **Virtual Resolution Canvas:** High-precision pan/zoom board that scales smoothly across ultra-wide monitors, laptops, and mobile screens.
* **Cost-Optimized Firestore Architecture:** Single-document board bundling, team progress caching, and pre-aggregated leaderboards.
* **Submission Moderation Queue:** Review workflow for administrators with link evidence previews and audit diff histories.

---

## 🛠️ Tech Stack

* **Frontend:** React 19/18 + TypeScript + Vite + Zustand
* **Styling:** CSS Custom Properties / Modern Dark & Light Themes
* **Database & Hosting:** Google Cloud Firestore + Firebase Hosting
* **Authentication:** Discord OAuth2 via Firebase Cloud Functions (Custom Tokens)
* **Testing & Tools:** Vitest + Firebase Local Emulator Suite

---

## 💻 Local Development Setup

### Prerequisites
* [Node.js](https://nodejs.org/) (v18 or higher)
* [Firebase CLI](https://firebase.google.com/docs/cli) (`npm install -g firebase-tools`)

### Quick Start
1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd Firebase-Bingo-Platform
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start local Firebase Emulators:**
   ```bash
   firebase emulators:start
   ```

4. **Start the Vite development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

---

## 🤖 AI Agent Guidelines

If you are an AI assistant working on this repository, please consult [`AGENTS.md`](./AGENTS.md) and [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) before writing or modifying any code.
