import './style.css';
import { PoseDetector } from './pose-detector';
import { UIManager } from './ui';
import { 
  BicepCurlAnalyzer, 
  SquatAnalyzer, 
  PushupAnalyzer, 
  PlankAnalyzer 
} from './analyzers';


// Global Instances
const poseDetector = new PoseDetector();
const ui = new UIManager();

const analyzers = {
  curl: new BicepCurlAnalyzer(),
  squat: new SquatAnalyzer(),
  pushup: new PushupAnalyzer(),
  plank: new PlankAnalyzer()
};

let activeExercise = "curl";
let isSessionActive = false;
let activeMode = "cam"; // "cam" or "upload"
let stream = null;
let animationFrameId = null;
let lastVideoTime = -1;

// DOM Elements
const webcamVideo = document.getElementById("webcam");
const uploadedVideo = document.getElementById("uploaded-video");
const overlayCanvas = document.getElementById("overlay-canvas");
const canvasCtx = overlayCanvas.getContext("2d");
const videoWrapper = document.getElementById("video-wrapper");

const startStopBtn = document.getElementById("start-stop-btn");
const resetSessionBtn = document.getElementById("reset-session-btn");
const modeCamBtn = document.getElementById("mode-cam-btn");
const modeUploadBtn = document.getElementById("mode-upload-btn");
const videoUploadInput = document.getElementById("video-upload");
const uploadLabel = document.getElementById("upload-label");
const loadingOverlay = document.getElementById("loading-overlay");
const loadingStatus = document.getElementById("loading-status");
const clearHistoryBtn = document.getElementById("clear-history-btn");

// Initialization
document.addEventListener("DOMContentLoaded", () => {
  setupExerciseSelection();
  setupControls();
  ui.renderHistoryTable();
  ui.logTerminal("System ready. Select an exercise and click 'Start Session'.", "info");

  // Keep canvas size responsive
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
});

function resizeCanvas() {
  const rect = webcamVideo.getBoundingClientRect();
  overlayCanvas.width = rect.width || 640;
  overlayCanvas.height = rect.height || 480;
}



// Exercise Selection Logic
function setupExerciseSelection() {
  const cards = document.querySelectorAll(".exercise-card");
  cards.forEach(card => {
    card.addEventListener("click", () => {
      if (isSessionActive) {
        ui.logTerminal("Please stop the current session before switching exercises.", "warning");
        ui.speak("Please stop session before switching exercises");
        return;
      }

      cards.forEach(c => c.classList.remove("active"));
      card.classList.add("active");
      
      activeExercise = card.dataset.exercise;
      const analyzer = analyzers[activeExercise];
      analyzer.reset();

      // Update UI labels
      document.getElementById("rep-label").textContent = 
        activeExercise === "plank" ? "Hold Duration (s)" : "Total Reps";
      document.getElementById("rep-count").textContent = "0";
      document.getElementById("score-value").textContent = "100%";
      document.getElementById("score-circle-dash").style.strokeDashoffset = "0";
      document.getElementById("angle-label").textContent = analyzer.name === "Squat" ? "Knee Angle" : "Elbow Angle";
      document.getElementById("angle-value").textContent = "0°";
      document.getElementById("angle-progress-fill").style.width = "0%";
      document.getElementById("hud-feedback").textContent = `Position yourself for ${analyzer.name}.`;
      document.getElementById("hud-feedback").className = "hud-feedback-banner hud-correct";

      ui.logTerminal(`Switched exercise to ${analyzer.name}.`, "info");
      ui.speak(`Switched to ${analyzer.name}`);
    });
  });
}

// Controls Logic
function setupControls() {
  // Start/Stop
  startStopBtn.addEventListener("click", toggleSession);

  // Reset
  resetSessionBtn.addEventListener("click", () => {
    const analyzer = analyzers[activeExercise];
    analyzer.reset();
    document.getElementById("rep-count").textContent = "0";
    document.getElementById("score-value").textContent = "100%";
    document.getElementById("score-circle-dash").style.strokeDashoffset = "0";
    ui.logTerminal(`Reset metrics for ${analyzer.name}.`, "info");
    ui.speak("Metrics reset");
  });

  // Clear History
  clearHistoryBtn.addEventListener("click", () => {
    if (confirm("Are you sure you want to delete all saved workout histories?")) {
      ui.clearHistory();
    }
  });

  // Switch Webcam / Upload mode
  modeCamBtn.addEventListener("click", () => {
    if (isSessionActive) return;
    modeCamBtn.classList.add("active");
    modeUploadBtn.classList.remove("active");
    uploadLabel.style.display = "none";
    webcamVideo.style.display = "block";
    uploadedVideo.style.display = "none";
    videoWrapper.classList.remove("no-mirror");
    activeMode = "cam";
    ui.logTerminal("Switched input to Webcam.", "info");
  });

  modeUploadBtn.addEventListener("click", () => {
    if (isSessionActive) return;
    modeUploadBtn.classList.add("active");
    modeCamBtn.classList.remove("active");
    uploadLabel.style.display = "flex";
    webcamVideo.style.display = "none";
    uploadedVideo.style.display = "block";
    videoWrapper.classList.add("no-mirror"); // Don't mirror uploaded files
    activeMode = "upload";
    ui.logTerminal("Switched input to Video Upload.", "info");
  });

  // File Upload
  videoUploadInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (isSessionActive) {
      stopSession();
    }

    const fileUrl = URL.createObjectURL(file);
    uploadedVideo.src = fileUrl;
    uploadedVideo.load();
    ui.logTerminal(`Loaded video file: ${file.name}. Click 'Start Session' to analyze.`, "success");
    
    uploadedVideo.onloadedmetadata = () => {
      resizeCanvas();
    };
  });
}

// Session Management
async function toggleSession() {
  if (isSessionActive) {
    stopSession();
  } else {
    await startSession();
  }
}

async function startSession() {
  const analyzer = analyzers[activeExercise];
  analyzer.reset();

  // Show loading indicator if model is loading
  if (!poseDetector.isLoaded) {
    loadingOverlay.style.display = "flex";
    try {
      await poseDetector.init((status) => {
        loadingStatus.textContent = status;
      });
      loadingOverlay.style.display = "none";
    } catch (err) {
      loadingStatus.innerHTML = `<span style="color:#ef4444;">Error: ${err.message}</span>`;
      ui.logTerminal(`Model Load Failed: ${err.message}`, "error");
      return;
    }
  }

  isSessionActive = true;
  startStopBtn.innerHTML = "🔴 Stop Session";
  startStopBtn.style.background = "var(--danger)";
  startStopBtn.style.borderColor = "var(--danger)";
  startStopBtn.style.color = "#ffffff";
  startStopBtn.style.boxShadow = "var(--glow-danger)";

  ui.logTerminal(`Starting ${analyzer.name} session.`, "success");
  ui.speak(`Starting ${analyzer.name} session. Get ready.`, true);

  if (activeMode === "cam") {
    try {
      // Start camera feed
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false
      });
      webcamVideo.srcObject = stream;
      webcamVideo.onloadedmetadata = () => {
        webcamVideo.play();
        resizeCanvas();
        lastVideoTime = -1;
        // Start render frame loop
        animationFrameId = requestAnimationFrame(renderLoop);
      };
    } catch (err) {
      ui.logTerminal(`Camera Access Denied: ${err.message}`, "error");
      ui.speak("Camera access failed. Please grant permission.");
      stopSession();
    }
  } else {
    // Video upload mode
    if (!uploadedVideo.src) {
      ui.logTerminal("No video file selected! Upload a file first.", "warning");
      ui.speak("Please select a video file first.");
      stopSession();
      return;
    }
    
    uploadedVideo.play();
    resizeCanvas();
    lastVideoTime = -1;
    animationFrameId = requestAnimationFrame(renderLoop);
  }
}

function stopSession() {
  isSessionActive = false;
  startStopBtn.innerHTML = "🟢 Start Session";
  startStopBtn.style.background = "var(--primary)";
  startStopBtn.style.borderColor = "var(--primary)";
  startStopBtn.style.color = "#080B11";
  startStopBtn.style.boxShadow = "var(--glow-primary)";

  // Cancel loop
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  // Stop camera stream
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }
  webcamVideo.srcObject = null;

  if (activeMode === "upload") {
    uploadedVideo.pause();
  }

  // Clear Canvas overlay
  canvasCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

  // Save stats
  const analyzer = analyzers[activeExercise];
  const countVal = activeExercise === "plank" ? analyzer.holdDuration : analyzer.repCount;
  
  if (countVal > 0) {
    ui.saveWorkoutSession(analyzer.name, countVal, analyzer.formScore);
    ui.logTerminal(`Session stopped. Total score: ${analyzer.formScore}%. Stats saved.`, "info");
    ui.speak(`Session stopped. Good job!`, true);
  } else {
    ui.logTerminal("Session stopped. No reps recorded.", "info");
    ui.speak("Session stopped.", true);
  }
}

// Central Render Frame Loop
function renderLoop() {
  if (!isSessionActive) return;

  const currentAnalyzer = analyzers[activeExercise];

  if (activeMode === "upload") {
    // Prevent running pose detection on duplicate frames (e.g. video loading/paused)
    if (uploadedVideo.currentTime !== lastVideoTime && !uploadedVideo.paused) {
      lastVideoTime = uploadedVideo.currentTime;
      const timestamp = performance.now(); // We can use high-res time for prediction

      try {
        canvasCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        
        const results = poseDetector.detect(uploadedVideo, timestamp);
        if (results && results.landmarks && results.landmarks.length > 0) {
          const analysis = currentAnalyzer.analyze(results.landmarks[0]);
          ui.drawSkeleton(canvasCtx, results.landmarks[0], analysis.highlightJoints, analysis.isCorrectForm);
          ui.updateDashboard(analysis);
        } else {
          document.getElementById("hud-feedback").textContent = "Searching for body shape...";
        }
      } catch (err) {
        console.error("Pose processing error:", err);
      }
    }
  } else {
    // Webcam Mode
    if (webcamVideo.readyState >= 2) {
      const timestamp = performance.now();
      try {
        canvasCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        
        const results = poseDetector.detect(webcamVideo, timestamp);
        if (results && results.landmarks && results.landmarks.length > 0) {
          const analysis = currentAnalyzer.analyze(results.landmarks[0]);
          ui.drawSkeleton(canvasCtx, results.landmarks[0], analysis.highlightJoints, analysis.isCorrectForm);
          ui.updateDashboard(analysis);
        } else {
          document.getElementById("hud-feedback").textContent = "Position your body in the frame.";
        }
      } catch (err) {
        console.error("Webcam pose processing error:", err);
      }
    }
  }

  animationFrameId = requestAnimationFrame(renderLoop);
}


