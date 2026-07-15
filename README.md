<div align="center">

# 🏋️ FitAI Coach

[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Vision_0.10-007FFF?style=for-the-badge&logo=google&logoColor=white)](https://developers.google.com/mediapipe)
[![Groq](https://img.shields.io/badge/Groq-LLM_API-F55036?style=for-the-badge&logo=data:image/svg+xml;base64,&logoColor=white)](https://console.groq.com/)
[![NVIDIA NIM](https://img.shields.io/badge/NVIDIA-NIM_API-76B900?style=for-the-badge&logo=nvidia&logoColor=white)](https://build.nvidia.com/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![CSS3](https://img.shields.io/badge/CSS-Custom_Properties-1572B6?style=for-the-badge&logo=css3&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/CSS)

<img src="./public/banner.png" alt="FitAI Coach Banner" width="100%" style="border-radius: 12px; margin: 20px 0; box-shadow: 0 4px 20px rgba(0,0,0,0.5);"/>

**An ultra-premium, real-time AI-powered fitness platform running entirely in the browser.**

*FitAI Coach combines cutting-edge computer vision for skeletal pose tracking and form correction with a multi-model AI backend (Groq & NVIDIA NIM) to deliver personalized diet plans, guided workout sessions, food photo verification, and a conversational fitness chat assistant — all from a single, beautiful dashboard.*

</div>

---

## 🎯 Key Capabilities

- **⚡ Client-Side Pose Estimation**: Powered by Google MediaPipe's Pose Landmarker model running on WebAssembly (WASM) and GPU-accelerated environments, delivering near-zero latency inference.
- **🎙️ Real-time Audio Coaching**: Utilizes the Web Speech API's voice synthesis engine to announce reps, track timer holds, and speak instant corrective coaching tips.
- **🧠 Multi-Model AI Chat Assistant**: Conversational fitness coach powered by **Groq** (primary, blazing-fast inference) and **NVIDIA NIM** (fallback), with selectable models including Llama 3.3 70B, Llama 3.1 8B, Gemma 2 9B, and Mixtral 8x7B. Strictly scoped to fitness and nutrition topics.
- **🥗 AI Diet Planner**: Generates complete personalized daily meal plans based on your profile (age, gender, height, weight, activity level, fitness goal, food preference, allergies, and meals-per-day).
- **📸 Food Photo Verification**: Upload a photo of your meal and the AI (using NVIDIA's Llama 3.2 90B Vision model) checks if you're following your diet plan correctly — with compliance scoring and a verification history log.
- **🏋️ AI Workout Planner & Guided Workout Mode**: AI generates a structured workout session using camera-monitored exercises. Then launch a **full-screen guided workout overlay** with live pose detection, real-time rep counting, form scoring, rest timers, exercise queuing, and a completion summary.
- **📊 Interactive HUD Overlay Canvas**:
  - *Skeletal Overlay*: Real-time canvas overlay rendering key nodes and bones (color-coded Gold for correct form, Crimson for violating joints).
  - *Progress Angle Meter*: Beautiful SVG-based circle gauge tracking joint range of motion and form score.
  - *Dynamic Warnings HUD Banner*: Live top-level correction tips and posture status.
- **💾 Session Database & Logs**:
  - *Chronological Ticker Console*: Monospaced scrolling log terminal reporting real-time activities and system status.
  - *Saved Workout History*: Persists completed sets and statistics (date, duration, reps, average form score) directly to the browser's `LocalStorage`.
- **🔌 Flexible Input Feed**: Switch instantly between your live Web Camera feed or custom local MP4 video file uploads for offline form analysis.
- **🔀 Exercise Mismatch Detection**: Automatically detects when the exercise you're performing doesn't match the selected exercise and warns you in real-time.

---

## 📐 Exercise Suite Matrix

FitAI Coach incorporates dedicated physics engines for complex exercises:

| Exercise | Target Joint / Segment | Primary Metric | Form Check Constraints | Audio Coaching Warnings |
| :--- | :--- | :--- | :--- | :--- |
| **💪 Bicep Curl** | Elbow | Elbow Flexion angle | Upper arm deviation from vertical < 25° | "Keep your elbow locked at your side!" |
| **🦵 Squat** | Knee & Hip | Knee flexion & Back inclination | Knee angle < 100° (depth), Chest lean angle < 40° | "Go deeper! Lower hips below knee level", "Keep chest up!" |
| **🤸 Push-up** | Elbow & Core | Elbow flexion & Hip alignment | Elbow angle < 95° (depth), Hip alignment angle > 160° | "Go lower! Chest to floor", "Keep hips flat!" |
| **⏳ Plank** | Core & Knee | Hip & Knee alignment | Hip angle 162°–195° (no sag/pike), Knee alignment > 165° | "Hips are sagging! Squeeze core", "Lower hips", "Straighten legs" |
| **🏋️ Deadlift** | Spine & Knee | Torso inclination & Knee extension | Back inclination < 75° (flat back), Hips rising ahead of knees | "Hips rising too fast! Keep chest up", "Keep chest up! Back is too horizontal" |

---

## 🗂️ Application Tabs

FitAI Coach is organized into **4 main tabs**:

### 1. 🎛️ Coach Dashboard
The core real-time form correction interface. Includes live webcam/video feed with skeletal overlay, exercise selection cards, live session metrics (reps, form quality gauge, workout status), joint angle meter, feedback engine terminal logs, and session history table.

### 2. 💬 AI Chat Assistant
A conversational AI fitness coach. Features a physical profile panel (height, weight), model selection dropdown (5 models across Groq and NVIDIA), suggestion pills for quick prompts, and a full chat interface with streamed responses. The AI is personality-driven — friendly, casual, and practical.

### 3. 🥗 AI Diet Planner
A dedicated diet generation and compliance tracking tab:
- **Diet Profile Form**: Age, gender, activity level, fitness goal, food preference, allergies, and meals-per-day.
- **AI Diet Plan Generation**: Streamed meal plan with per-meal calorie and macronutrient breakdowns.
- **Food Photo Verification**: Upload a food photo (with drag-and-drop support) and the AI vision model analyzes compliance against your plan. Results are tagged as ✅ Compliant, ⚠️ Partially Compliant, or ❌ Not Following Plan.
- **Verification History Log**: Tracks all past meal verifications with timestamps.

### 4. 🏋️ AI Workout Planner
AI-generated workout sessions with real-time guided execution:
- **Workout Profile Form**: Experience level, session duration, workout goal, focus area, rest period, and special notes.
- **AI Plan Generation**: Generates a structured workout using the 5 camera-monitored exercises.
- **Guided Workout Mode**: A full-screen overlay featuring:
  - Live camera feed with pose detection overlay
  - Current exercise card with rep/set targets
  - Real-time rep counter & form score
  - Exercise queue showing upcoming exercises
  - Configurable rest timer between sets
  - Pause, skip, and stop controls
  - Workout completion summary with total stats
- **Workout History Log**: Records completed guided workout sessions.

---

## ⚙️ Architecture & Pipeline Flow

The engine operates on a reactive frame loop, transforming raw video frames into instant UI feedback:

```mermaid
graph TD
    A[Webcam / Video Input] -->|Video Frames| B[Offscreen Canvas scale/mirror]
    B -->|Frames 640x480| C[MediaPipe Pose Landmarker]
    C -->|33 Body Landmarks| D{Active Analyzer}
    D -->|Bicep Curl| E[BicepCurlAnalyzer]
    D -->|Squat| F[SquatAnalyzer]
    D -->|Push-up| G[PushupAnalyzer]
    D -->|Plank| H[PlankAnalyzer]
    D -->|Deadlift| I[DeadliftAnalyzer]
    E & F & G & H & I -->|Metrics, FSM State & Warnings| J[Dashboard & HUD Engine]
    J -->|Skeletal Overlay Canvas| K[Visual HUD Display]
    J -->|Dynamic Alerts & Meters| K
    J -->|Audio Feedback Queue| L[Web Speech Synth]
    M[Chat / Diet / Workout Input] -->|Groq or NVIDIA NIM API| N[AI Response Stream]
    O[Food Photo Upload] -->|NVIDIA Vision Model| P[Compliance Analysis]
    Q[Workout Planner] -->|Guided Mode| R[Full-Screen Overlay + Pose Detection]
```

---

## 🧠 Core Engineering Principles

### 1. Vector Mathematics & Angle Calculation
Posture is evaluated using 2D coordinate vectors generated by MediaPipe landmark coordinates:
- **Joint Flexion ($\theta$)**: Calculated using 2D coordinate trigonometry. For vertex $B$ between points $A$ and $C$:
  $$\theta = \left| \text{atan2}(C_y - B_y, C_x - B_x) - \text{atan2}(A_y - B_y, A_x - B_x) \right| \times \frac{180}{\pi}$$
  If $\theta > 180^\circ$, it is normalized to $\theta = 360^\circ - \theta$.
- **Vertical Deviation**: Measures a segment (e.g. Shoulder to Elbow) deviation relative to a vertical gravity vector $[0, 1]$ to check for arm swing or torso lean:
  $$\theta_{\text{vertical}} = \left| \text{atan2}(B_y - A_y, B_x - A_x) \times \frac{180}{\pi} - 90^\circ \right|$$

### 2. State Machine Design
Exercises are tracked using a Finite State Machine (FSM) to handle rep transitions and depth completion.

```mermaid
stateDiagram-v2
    state "Squat State Machine" as SquatFSM {
        [*] --> STAND: Initialize
        STAND --> SQUATTING: Knee Angle < 140°
        SQUATTING --> BOTTOM: Knee Angle < 100°
        BOTTOM --> STAND: Knee Angle > 160° (Increment Rep)
        BOTTOM --> SQUATTING: Knee Angle > 120° but did not reach bottom (Flag Shallow depth)
    }

    state "Bicep Curl State Machine" as CurlFSM {
        [*] --> DOWN: Initialize
        DOWN --> CURLING: Elbow Angle 40° - 100°
        CURLING --> UP: Elbow Angle < 40°
        DOWN --> UP: Elbow Angle < 40° (Fast contraction)
        UP --> DOWN: Elbow Angle > 140° (Increment Rep)
    }

    state "Push-up State Machine" as PushupFSM {
        [*] --> UP_P: Initialize
        UP_P --> DESCENDING: Elbow Angle < 140°
        DESCENDING --> DOWN_P: Elbow Angle < 95°
        DOWN_P --> UP_P: Elbow Angle > 150° (Increment Rep)
    }

    state "Deadlift State Machine" as DeadliftFSM {
        [*] --> STAND_D: Initialize
        STAND_D --> DOWN_D: Knee Angle < 130° & Hip Angle < 115°
        DOWN_D --> STAND_D: Knee Angle > 160° & Hip Angle > 155° & Back Angle < 20° (Increment Rep)
    }
```

### 3. Audio Rate Throttling
To prevent overlapping speech and speech synthesizer flooding, voice tips are regulated via a smart queue system with a **3.5s throttle window** for general corrections. Urgent milestones like rep completion bypass the throttle to ensure immediate audio confirmation.

### 4. Multi-Provider AI Pipeline
FitAI Coach supports **two LLM providers** with seamless switching:

| Provider | Use Case | Models | Speed |
| :--- | :--- | :--- | :--- |
| **Groq** (Primary) | Chat, Diet Plans, Workout Plans | Llama 3.3 70B, Llama 3.1 8B, Gemma 2 9B, Mixtral 8x7B | ⚡ Blazing Fast |
| **NVIDIA NIM** (Fallback + Vision) | Chat fallback, Food photo verification | Llama 3.3 70B Instruct, Llama 3.2 90B Vision | 🟢 Reliable |

- **Profile-Driven Context**: Dynamically injects the user's **Height (cm)** and **Weight (kg)** into the system prompt. This guides the AI to personalize exercise splits, calorie targets, and meal plans.
- **Strict Scope Enforcer**: All AI responses are constrained to fitness, exercise form, diet, and nutrition. Non-fitness queries are gracefully declined.
- **Streamed Responses**: All AI interactions use Server-Sent Events (SSE) streaming for real-time token-by-token rendering.

### 5. Guided Workout Engine
The workout planner includes a full guided workout engine:
- AI generates a structured JSON workout plan with exercises, sets, and reps.
- The guided overlay opens a separate camera feed with its own pose detection loop.
- Exercises auto-advance when target reps/hold times are reached.
- Configurable rest timers with skip functionality.
- A completion summary aggregates total reps, form scores, and elapsed time.

---

## 🎨 Design System & Premium Aesthetics

FitAI Coach is designed using modern CSS with custom properties:

- **Background Palette**: Midnight Onyx (`#080B11`) with subtle radial glow spots, card structures in Satin Slate Navy (`#111622`).
- **Accents**: Polished Gold (`#D4AF37`) and Champagne Gold (`#C5A880`) for standard and correct metrics. Crimson Red (`#9B1C1C`) for violations.
- **Glassmorphism**: Sleek overlays, blurring backdrop-filters (`blur(20px)`), and thin borders.
- **Typography**: Inter (UI display text), Playfair Display (logo and headers), and JetBrains Mono (terminal logs console).

---

## 📁 Project Structure

Navigate through the codebase using these file links:

- 🌐 [index.html](file:///c:/self-project/ai-fitness-trainer/index.html) — Application shell with 4-tab layout (Dashboard, Chat, Diet Planner, Workout Planner), guided workout overlay, and all UI panels.
- ⚙️ [vite.config.js](file:///c:/self-project/ai-fitness-trainer/vite.config.js) — Bundler config with dev server proxies for Groq and NVIDIA NIM APIs.
- 🔒 [.env](file:///c:/self-project/ai-fitness-trainer/.env) — Environment variables for `VITE_NVIDIA_API_KEY` and `VITE_GROQ_API_KEY` (git-ignored).
- 📂 [src/](file:///c:/self-project/ai-fitness-trainer/src/)
  - 🚀 [main.js](file:///c:/self-project/ai-fitness-trainer/src/main.js) — Entrypoint: frame rendering loop, tab coordination, multi-provider AI chat, diet planner (generation + food verification), workout planner (generation + guided workout overlay engine).
  - 🧠 [pose-detector.js](file:///c:/self-project/ai-fitness-trainer/src/pose-detector.js) — MediaPipe WASM model loader and inference wrapper.
  - 📏 [analyzers.js](file:///c:/self-project/ai-fitness-trainer/src/analyzers.js) — Geometric vector math, FSM exercise state rule engines, and exercise mismatch auto-detection.
  - 🎨 [ui.js](file:///c:/self-project/ai-fitness-trainer/src/ui.js) — Canvas drawer, audio synthesizer, and dashboard UI updater.
  - 💅 [style.css](file:///c:/self-project/ai-fitness-trainer/src/style.css) — Custom stylesheet defining glassmorphism, HUD grids, diet planner, workout planner, guided overlay, and visual theme.

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18.0.0 or higher)
- A modern web browser supporting WebGL and Webcam access (Chrome, Edge, or Safari recommended)
- **Groq API Key** — Get one free at [console.groq.com](https://console.groq.com/) (primary LLM provider)
- **NVIDIA NIM API Key** — Get one at [build.nvidia.com](https://build.nvidia.com/) (fallback LLM + vision model for food photo verification)

### Installation & Launch

1. **Clone the repository and enter directory**:
   ```bash
   git clone <repository-url>
   cd ai-fitness-trainer
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in the root directory of the project and add both API keys:
   ```env
   VITE_NVIDIA_API_KEY=your_nvidia_api_key_here
   VITE_GROQ_API_KEY=your_groq_api_key_here
   ```

4. **Start the local development server**:
   ```bash
   npm run dev
   ```
   *The app will be served locally at `http://localhost:3000/`.*

5. **Build for production**:
   ```bash
   npm run build
   ```
   *Outputs optimized client bundles in the `dist/` directory, ready to deploy.*

---

## 🔧 Vite Proxy Configuration

The dev server uses reverse proxies to avoid CORS issues when calling external LLM APIs directly from the browser:

| Route | Target | Purpose |
| :--- | :--- | :--- |
| `/api-groq/*` | `https://api.groq.com` | Groq LLM API (primary) |
| `/api-nvidia/*` | `https://integrate.api.nvidia.com` | NVIDIA NIM API (fallback + vision) |

---

<div align="center">
Made with ❤️ for smart, safe, and effective workouts.
</div>