<div align="center">

# 🏋️ FitAI Coach

[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Vision_0.10-007FFF?style=for-the-badge&logo=google&logoColor=white)](https://developers.google.com/mediapipe)
[![NVIDIA NIM](https://img.shields.io/badge/NVIDIA-NIM_API-76B900?style=for-the-badge&logo=nvidia&logoColor=white)](https://build.nvidia.com/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![CSS3](https://img.shields.io/badge/CSS-Custom_Properties-1572B6?style=for-the-badge&logo=css3&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/CSS)

<img src="./public/banner.png" alt="FitAI Coach Banner" width="100%" style="border-radius: 12px; margin: 20px 0; box-shadow: 0 4px 20px rgba(0,0,0,0.5);"/>

**An ultra-premium, real-time AI-powered fitness form correction assistant running entirely in the browser.**

*FitAI Coach leverages cutting-edge computer vision to track skeletal posture, compute joint angle vectors, detect form violations, and deliver instant audio-visual coaching. It features a fully-integrated NVIDIA NIM LLM Generator to provide bespoke dietary and workout regimes tailored to each user's profile.*

</div>

---

## 🎯 Key Capabilities

- **⚡ Client-Side Pose Estimation**: Powered by Google MediaPipe's Pose Landmarker model running on WebAssembly (WASM) and GPU-accelerated environments, delivering near-zero latency inference.
- **🎙️ Real-time Audio Coaching**: Utilizes the Web Speech API's voice synthesis engine to announce reps, track timer holds, and speak instant corrective coaching tips.
- **🧠 AI Chat Assistant**: Integrates with the **NVIDIA NIM API** (using the `meta/llama-3.1-70b-instruct` model, powered by an NVIDIA API key, completely independent of Google/Gemini APIs) to provide interactive, conversational guidance for workout programs, exercises, and nutrition. Strictly configured to only answer fitness and diet queries.
- **📊 Interactive HUD Overlay Canvas**:
  - *Skeletal Overlay*: Real-time canvas overlay rendering key nodes and bones (color-coded Gold for correct form, Crimson for violating joints).
  - *Progress Angle Meter*: Beautiful SVG-based circle gauge tracking joint range of motion and form score.
  - *Dynamic Warnings HUD Banner*: Live top-level correction tips and posture status.
- **💾 Session Database & Logs**:
  - *Chronological Ticker Console*: Monospaced scrolling log terminal reporting real-time activities and system status.
  - *Saved Workout History*: Persists completed sets and statistics (date, duration, reps, average form score) directly to the browser's `LocalStorage`.
- **🔌 Flexible Input Feed**: Switch instantly between your live Web Camera feed or custom local MP4 video file uploads for offline form analysis.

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
    M[Chat Input & Suggestions] -->|NVIDIA NIM API| N[AI Chat Bubble]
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

### 4. NVIDIA NIM Chat Pipeline
- **Profile-Driven Context**: Dynamically injects the user's input **Height (cm)** and **Weight (kg)** into the system prompt. This guides the AI to personalize exercise splits, calorie targets, and meal plans specifically to the user's measurements.
- **Strict Scope Enforcer**: Sends full conversational context (`chatHistory`) to the `meta/llama-3.1-70b-instruct` model on the NVIDIA NIM API (authenticated via the `VITE_NVIDIA_API_KEY` environment variable, rather than any Google API services). A strict system instruction prompt restricts responses strictly to workouts, exercise form, and nutrition, gracefully declining other topics.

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

- 🌐 [index.html](file:///c:/self-project/ai-fitness-trainer/index.html) — Application dashboard, HUD canvas, and terminal/history grids.
- ⚙️ [vite.config.js](file:///c:/self-project/ai-fitness-trainer/vite.config.js) — Bundler and development server configurations.
- 📂 [src/](file:///c:/self-project/ai-fitness-trainer/src/)
  - 🚀 [main.js](file:///c:/self-project/ai-fitness-trainer/src/main.js) — Entrypoint, frame rendering loop, and tab coordinator.
  - 🧠 [pose-detector.js](file:///c:/self-project/ai-fitness-trainer/src/pose-detector.js) — MediaPipe WASM model loader and inference wrapper.
  - 📏 [analyzers.js](file:///c:/self-project/ai-fitness-trainer/src/analyzers.js) — Geometric vector math and FSM exercise state rule engines.
  - 🎨 [ui.js](file:///c:/self-project/ai-fitness-trainer/src/ui.js) — Canvas drawer, audio synthesizer, and dashboard UI updater.
  - 💅 [style.css](file:///c:/self-project/ai-fitness-trainer/src/style.css) — Custom stylesheet defining glassmorphism, HUD grids, and visual theme.

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18.0.0 or higher)
- A modern web browser supporting WebGL and Webcam access (Chrome, Edge, or Safari recommended)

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
   Create a `.env` file in the root directory of the project and add your NVIDIA API key (note: this project requires an NVIDIA NIM API key, not a Google API/Gemini key):
   ```env
   VITE_NVIDIA_API_KEY=your_nvidia_api_key_here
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

<div align="center">
Made with ❤️ for smart, safe, and effective workouts.
</div>