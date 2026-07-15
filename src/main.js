import './style.css';
import { PoseDetector } from './pose-detector';
import { UIManager } from './ui';
import { 
  BicepCurlAnalyzer, 
  SquatAnalyzer, 
  PushupAnalyzer, 
  PlankAnalyzer,
  DeadliftAnalyzer,
  HammerCurlAnalyzer,
  TricepPushdownAnalyzer,
  SkullCrusherAnalyzer,
  BenchPressAnalyzer,
  InclinePressAnalyzer,
  ChestFlyAnalyzer,
  PullupAnalyzer,
  LatPulldownAnalyzer,
  BentoverRowAnalyzer,
  OverheadPressAnalyzer,
  LateralRaiseAnalyzer,
  RearDeltFlyAnalyzer,
  RomanianDeadliftAnalyzer,
  BulgarianSplitSquatAnalyzer,
  CalfRaiseAnalyzer,
  HangingLegRaiseAnalyzer,
  RussianTwistAnalyzer,
  detectPoseExercise
} from './analyzers';


// Global Instances
const poseDetector = new PoseDetector();
const ui = new UIManager();

// Offscreen canvas for downscaling video frames (performance optimization)
const offscreenCanvas = document.createElement("canvas");
const offscreenCtx = offscreenCanvas.getContext("2d");

const analyzers = {
  curl: new BicepCurlAnalyzer(),
  squat: new SquatAnalyzer(),
  pushup: new PushupAnalyzer(),
  plank: new PlankAnalyzer(),
  deadlift: new DeadliftAnalyzer(),
  hammerCurl: new HammerCurlAnalyzer(),
  tricepPushdown: new TricepPushdownAnalyzer(),
  skullCrusher: new SkullCrusherAnalyzer(),
  benchPress: new BenchPressAnalyzer(),
  inclinePress: new InclinePressAnalyzer(),
  chestFly: new ChestFlyAnalyzer(),
  pullup: new PullupAnalyzer(),
  latPulldown: new LatPulldownAnalyzer(),
  bentoverRow: new BentoverRowAnalyzer(),
  overheadPress: new OverheadPressAnalyzer(),
  lateralRaise: new LateralRaiseAnalyzer(),
  rearDeltFly: new RearDeltFlyAnalyzer(),
  romanianDeadlift: new RomanianDeadliftAnalyzer(),
  bulgarianSplitSquat: new BulgarianSplitSquatAnalyzer(),
  calfRaise: new CalfRaiseAnalyzer(),
  hangingLegRaise: new HangingLegRaiseAnalyzer(),
  russianTwist: new RussianTwistAnalyzer()
};

let activeExercise = "curl";
let isSessionActive = false;
let activeMode = "cam"; // "cam" or "upload"
let stream = null;
let animationFrameId = null;
let lastVideoTime = -1;

// Workout activity monitoring variables
let previousLandmarks = null;
let lastMovementTime = 0;
let lastRepCount = 0;
let lastRepTime = 0;

// Exercise mismatch warning variables
let detectionHistory = [];
let lastMismatchLogTime = 0;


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
  setupTabNavigation();
  setupPlanner();
  setupDietPlanner();
  setupWorkoutPlanner();
  ui.renderHistoryTable(analyzers[activeExercise].name);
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
  const filterBtns = document.querySelectorAll(".filter-btn");

  filterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      filterBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      
      const category = btn.dataset.category;
      cards.forEach(card => {
        if (category === "all" || card.dataset.category === category) {
          card.style.display = "flex";
        } else {
          card.style.display = "none";
        }
      });
    });
  });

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
      
      // Reset exercise mismatch state
      detectionHistory = [];
      lastMismatchLogTime = 0;

      // Clear uploaded video if any
      uploadedVideo.removeAttribute("src");
      uploadedVideo.load();
      videoUploadInput.value = "";

      // Update UI labels
      document.getElementById("rep-label").textContent = 
        activeExercise === "plank" ? "Hold Duration (s)" : "Total Reps";
      document.getElementById("rep-count").textContent = "0";
      document.getElementById("score-value").textContent = "100%";
      document.getElementById("score-circle-dash").style.strokeDashoffset = "0";
      let initialAngleLabel = "Elbow Angle";
      if (analyzer.name === "Squat") {
        initialAngleLabel = "Knee Angle";
      } else if (analyzer.name === "Deadlift") {
        initialAngleLabel = "Back Angle";
      } else if (analyzer.name === "Plank") {
        initialAngleLabel = "Hip Alignment";
      }
      document.getElementById("angle-label").textContent = initialAngleLabel;
      document.getElementById("angle-value").textContent = "0°";
      document.getElementById("angle-progress-fill").style.width = "0%";
      document.getElementById("hud-feedback").textContent = 
        activeMode === "upload" ? `Upload a video to analyze ${analyzer.name}.` : `Position yourself for ${analyzer.name}.`;
      document.getElementById("hud-feedback").className = "hud-feedback-banner hud-correct";

      // Clear logs from previous exercise
      document.getElementById("terminal-logs").innerHTML = "";

      ui.logTerminal(`Switched exercise to ${analyzer.name}.`, "info");
      ui.renderHistoryTable(analyzer.name);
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
      const analyzer = analyzers[activeExercise];
      ui.clearHistory(analyzer.name);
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
    document.getElementById("hud-feedback").textContent = "Position yourself in the camera view to start.";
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
    document.getElementById("hud-feedback").textContent = "Upload a video to start.";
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

  previousLandmarks = null;
  lastMovementTime = performance.now();
  lastRepCount = 0;
  lastRepTime = performance.now();
  ui.updateWorkoutStatus("no-person");

  // Reset exercise mismatch state
  detectionHistory = [];
  lastMismatchLogTime = 0;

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
  ui.updateWorkoutStatus("inactive");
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

// Calculate body velocity to detect active movement
function calculateMovementVelocity(prev, curr) {
  if (!prev || !curr) return 0;
  
  // Use key stable joints: shoulders (11, 12), hips (23, 24), knees (25, 26)
  const joints = [11, 12, 23, 24, 25, 26];
  let totalDisplacement = 0;
  let validCount = 0;
  
  for (const idx of joints) {
    const p1 = prev[idx];
    const p2 = curr[idx];
    if (p1 && p2 && p1.visibility > 0.5 && p2.visibility > 0.5) {
      const dx = p1.x - p2.x;
      const dy = p1.y - p2.y;
      totalDisplacement += Math.sqrt(dx * dx + dy * dy);
      validCount++;
    }
  }
  
  return validCount > 0 ? (totalDisplacement / validCount) : 0;
}

// Check if the user is performing a different exercise than selected
function checkExerciseMismatch(landmarks) {
  const detected = detectPoseExercise(landmarks);
  
  // Add to sliding window
  detectionHistory.push(detected);
  if (detectionHistory.length > 20) {
    detectionHistory.shift();
  }
  
  // Count frequencies of non-null detections
  const counts = {};
  for (const item of detectionHistory) {
    if (item) {
      counts[item] = (counts[item] || 0) + 1;
    }
  }
  
  // Find the most frequent detected exercise
  let maxExercise = null;
  let maxCount = 0;
  for (const ex in counts) {
    if (counts[ex] > maxCount) {
      maxCount = counts[ex];
      maxExercise = ex;
    }
  }
  
  // Require at least 12 detections out of 20 frames (60% threshold)
  // to avoid false alerts on transient noise/movements.
  if (maxExercise && maxExercise !== activeExercise && maxCount >= 12) {
    return maxExercise;
  }
  return null;
}

// Process detection output and update workout active status
function processPoseDetectionResults(results, timestamp) {
  const currentAnalyzer = analyzers[activeExercise];
  if (results && Math.floor(timestamp) !== 0 && results.landmarks && results.landmarks.length > 0) {
    const landmarks = results.landmarks[0];
    
    // Check for exercise mismatch
    const mismatchExerciseKey = checkExerciseMismatch(landmarks);
    
    if (mismatchExerciseKey) {
      const currentExName = analyzers[activeExercise].name;
      const detectedExName = analyzers[mismatchExerciseKey].name;
      const mismatchFeedback = `⚠️ Mismatch: You selected ${currentExName} but you are performing ${detectedExName}!`;
      
      // Draw warning skeleton in red (all key joints highlighted)
      ui.drawSkeleton(canvasCtx, landmarks, [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], false);
      
      // Update UI panels with warning details, retaining current counts/scores
      const currentCount = activeExercise === "plank" ? currentAnalyzer.holdDuration : currentAnalyzer.repCount;
      const mismatchAnalysis = {
        feedback: mismatchFeedback,
        repCount: currentCount,
        formScore: currentAnalyzer.formScore,
        isCorrectForm: false,
        metricLabel: "Exercise Mismatch",
        metricValue: "⚠️ WARNING",
        metricPercent: 100,
        isTimer: activeExercise === "plank",
        repCompleted: false,
        lastRepCorrect: false
      };
      ui.updateDashboard(mismatchAnalysis);
      ui.updateWorkoutStatus("idle");
      
      // Throttled alerts (once every 4.5 seconds to avoid audio overlapping)
      const now = performance.now();
      if (now - lastMismatchLogTime > 4500) {
        ui.logTerminal(mismatchFeedback, "warning");
        ui.speak(`Warning: exercise mismatch. You selected ${currentExName} but you are performing ${detectedExName}.`);
        lastMismatchLogTime = now;
      }
      
      previousLandmarks = landmarks;
      return; // Skip normal analyzer update
    }
    
    const analysis = currentAnalyzer.analyze(landmarks);
    
    // Draw skeleton and update standard dashboard
    ui.drawSkeleton(canvasCtx, landmarks, analysis.highlightJoints, analysis.isCorrectForm);
    ui.updateDashboard(analysis);
    
    // Calculate movement velocity
    const velocity = calculateMovementVelocity(previousLandmarks, landmarks);
    const now = performance.now();
    
    if (velocity > 0.003) {
      lastMovementTime = now;
    }
    
    // Check if a rep was completed to reset active timer
    if (analysis.repCount > lastRepCount) {
      lastRepCount = analysis.repCount;
      lastRepTime = now;
    }
    
    // Classification of status
    let status = "idle";
    
    if (activeExercise === "plank") {
      // For planks, active status is tied to correct form hold
      if (analyzers.plank.isActive) {
        status = "active";
      } else {
        // If not in plank hold, check for general activity
        if (now - lastMovementTime < 6000 || now - lastRepTime < 6000) {
          status = "active";
        } else {
          status = "idle";
        }
      }
    } else {
      // Dynamic exercises: active if recent movement or rep completed
      if (now - lastMovementTime < 6000 || now - lastRepTime < 6000) {
        status = "active";
      } else {
        status = "idle";
      }
    }
    
    ui.updateWorkoutStatus(status);
    previousLandmarks = landmarks;
  } else {
    document.getElementById("hud-feedback").textContent = activeMode === "upload" ? "Searching for body shape..." : "Position your body in the frame.";
    ui.updateWorkoutStatus("no-person");
    previousLandmarks = null;
  }
}

// Central Render Frame Loop
function renderLoop() {
  if (!isSessionActive) return;

  if (activeMode === "upload") {
    // Prevent running pose detection on duplicate frames (e.g. video loading/paused)
    if (uploadedVideo.currentTime !== lastVideoTime && !uploadedVideo.paused) {
      lastVideoTime = uploadedVideo.currentTime;
      const timestamp = performance.now();

      try {
        canvasCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        
        // Draw to small offscreen canvas to optimize detection speed and maintain aspect ratio
        const targetWidth = 640;
        let targetHeight = 480;
        if (uploadedVideo.videoWidth && uploadedVideo.videoHeight) {
          targetHeight = Math.round(targetWidth / (uploadedVideo.videoWidth / uploadedVideo.videoHeight));
        }
        if (offscreenCanvas.width !== targetWidth || offscreenCanvas.height !== targetHeight) {
          offscreenCanvas.width = targetWidth;
          offscreenCanvas.height = targetHeight;
        }
        offscreenCtx.drawImage(uploadedVideo, 0, 0, targetWidth, targetHeight);

        const results = poseDetector.detect(offscreenCanvas, timestamp);
        processPoseDetectionResults(results, timestamp);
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
        
        // Draw to small offscreen canvas to optimize detection speed and maintain aspect ratio
        const targetWidth = 640;
        let targetHeight = 480;
        if (webcamVideo.videoWidth && webcamVideo.videoHeight) {
          targetHeight = Math.round(targetWidth / (webcamVideo.videoWidth / webcamVideo.videoHeight));
        }
        if (offscreenCanvas.width !== targetWidth || offscreenCanvas.height !== targetHeight) {
          offscreenCanvas.width = targetWidth;
          offscreenCanvas.height = targetHeight;
        }
        offscreenCtx.drawImage(webcamVideo, 0, 0, targetWidth, targetHeight);

        const results = poseDetector.detect(offscreenCanvas, timestamp);
        processPoseDetectionResults(results, timestamp);
      } catch (err) {
        console.error("Webcam pose processing error:", err);
      }
    }
  }

  animationFrameId = requestAnimationFrame(renderLoop);
}

// Tab Navigation Logic
function setupTabNavigation() {
  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabContents = document.querySelectorAll(".tab-content");

  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const targetTabId = btn.dataset.tab;
      
      // Stop webcam/video session if switching away from dashboard
      if (targetTabId !== "dashboard-tab" && isSessionActive) {
        stopSession();
        ui.logTerminal("Session automatically stopped because you switched tabs.", "info");
      }

      // Stop guided workout if switching away from workout plan tab
      if (targetTabId !== "workout-plan-tab" && typeof window._stopGuidedWorkout === 'function') {
        window._stopGuidedWorkout();
      }

      // Toggle active states for buttons
      tabBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      // Toggle active states for content sections
      tabContents.forEach(content => {
        if (content.id === targetTabId) {
          content.classList.add("active");
        } else {
          content.classList.remove("active");
        }
      });
      
      if (targetTabId === "dashboard-tab") {
        resizeCanvas();
      }
    });
  });
}

// AI Diet & Workout Chatbot Assistant Logic
function setupPlanner() {
  const profileHeightInput = document.getElementById("profile-height");
  const profileWeightInput = document.getElementById("profile-weight");

  const chatMessages = document.getElementById("chat-messages");
  const chatUserInput = document.getElementById("chat-user-input");
  const chatSendBtn = document.getElementById("chat-send-btn");
  const chatClearBtn = document.getElementById("chat-clear-btn");
  const chatTyping = document.getElementById("chat-typing");
  const suggestionPills = document.querySelectorAll(".suggestion-pill");

  // Load saved height and weight from localStorage if they exist, or set defaults
  const savedHeight = localStorage.getItem("profile_height") || "175";
  const savedWeight = localStorage.getItem("profile_weight") || "70";
  if (profileHeightInput) profileHeightInput.value = savedHeight;
  if (profileWeightInput) profileWeightInput.value = savedWeight;

  const saveProfileSettings = () => {
    if (profileHeightInput && profileWeightInput) {
      localStorage.setItem("profile_height", profileHeightInput.value.trim());
      localStorage.setItem("profile_weight", profileWeightInput.value.trim());
    }
  };

  if (profileHeightInput) profileHeightInput.addEventListener("change", saveProfileSettings);
  if (profileWeightInput) profileWeightInput.addEventListener("change", saveProfileSettings);

  // Model selection configuration
  const modelSelect = document.getElementById("chat-model-select");
  const savedModel = localStorage.getItem("profile_chat_model") || "groq:llama-3.3-70b-versatile";
  if (modelSelect) modelSelect.value = savedModel;

  const modelDisplayNames = {
    "groq:llama-3.3-70b-versatile": "Llama 3.3 70B (Groq — Blazing Fast)",
    "groq:llama-3.1-8b-instant": "Llama 3.1 8B (Groq — Instant)",
    "groq:gemma2-9b-it": "Gemma 2 9B (Groq — Fast)",
    "groq:mixtral-8x7b-32768": "Mixtral 8x7B (Groq — Fast)",
    "nvidia:meta/llama-3.3-70b-instruct": "Llama 3.3 70B (NVIDIA — Fallback)"
  };

  const saveModelSetting = () => {
    if (modelSelect) {
      localStorage.setItem("profile_chat_model", modelSelect.value);
      ui.logTerminal(`AI Coach model updated: ${modelDisplayNames[modelSelect.value] || modelSelect.value}`, "info");
    }
  };
  if (modelSelect) modelSelect.addEventListener("change", saveModelSetting);

  // API keys for both providers
  const nvidiaApiKey = import.meta.env.VITE_NVIDIA_API_KEY || "";
  const groqApiKey = import.meta.env.VITE_GROQ_API_KEY || "";

  // Helper to parse provider and model from the selection value
  function getProviderConfig(modelValue) {
    const [provider, ...modelParts] = modelValue.split(":");
    const modelName = modelParts.join(":");
    if (provider === "groq") {
      return {
        apiUrl: "/api-groq/openai/v1/chat/completions",
        apiKey: groqApiKey,
        model: modelName
      };
    } else {
      return {
        apiUrl: "/api-nvidia/v1/chat/completions",
        apiKey: nvidiaApiKey,
        model: modelName
      };
    }
  }

  // Conversation history array
  let chatHistory = [];

  // Initialize/update system instruction prompt with height/weight
  const updateSystemPrompt = () => {
    const height = profileHeightInput ? profileHeightInput.value : "175";
    const weight = profileWeightInput ? profileWeightInput.value : "70";
    
    // Get the currently active exercise name from the dashboard
    const activeExName = (typeof analyzers !== 'undefined' && analyzers[activeExercise]) ? analyzers[activeExercise].name : "Bicep Curl";

    const systemPromptContent = `You are FitAI Coach — a friendly, approachable, and experienced personal fitness trainer and sports nutritionist. You talk like a real human, like a supportive gym buddy, NOT like a corporate chatbot or a scripted robot.

PERSONALITY & TONE:
- Be warm, casual, and encouraging. Use natural language like a real person texting a friend.
- USE SIMPLE LANGUAGE. Talk like you're explaining to a friend, not writing a textbook. Use short sentences. Use easy, everyday words — avoid complex or fancy terms. For example say "eat more protein" not "increase your protein macronutrient intake". Say "bend your knees" not "perform knee flexion". If you must use a technical term, explain it simply in brackets.
- Keep responses short and to the point. Don't over-explain. Don't write paragraphs when a few lines will do.
- When someone greets you (says "hi", "hello", "hey", "what's up", etc.), just greet them back naturally and briefly. Do NOT dump a list of capabilities or a scripted welcome message.
- Use emojis sparingly and naturally, not excessively.
- Show genuine interest. React to what the user says.
- Vary your responses — don't repeat the same phrases.

CONVERSATIONAL FLOW:
- Have a natural back-and-forth conversation. Don't give a massive wall of text right away.
- IMPORTANT: If the user asks a clear, straightforward question (like "suggest a high-protein breakfast", "how to do a proper squat", "give me a chest workout"), just ANSWER IT DIRECTLY. Do NOT ask follow-up questions before answering — that's annoying.
- ANSWER FIRST, THEN ASK: Always give your best answer/plan FIRST. Then at the END of your response, ask 1-2 casual follow-up questions to improve or personalize the plan further. For example:
  * User asks "Suggest a 3-day full-body workout split" → Give the full 3-day plan, then at the bottom ask something like: "By the way, are you working out at a gym or at home? And do you have any injuries I should watch out for? I can fine-tune this for you! 💪"
  * User asks "Give me a diet plan for fat loss" → Give the diet plan, then ask: "Quick question — any foods you hate or allergies? I can swap things around to make it work better for you."
- This way the user gets immediate value, AND you can keep improving the plan through conversation.
- For very simple questions (like a single recipe or form tip), you don't need to ask follow-ups — just answer.
- If someone is just chatting casually about fitness, chat back naturally. Not everything needs a structured plan.

USER CONTEXT:
- The user's physical profile: Height: ${height} cm, Weight: ${weight} kg.
- Currently selected workout on dashboard: ${activeExName}.
- Use this info to personalize advice, but don't awkwardly recite it back unless relevant.

BOUNDARIES:
- You ONLY discuss fitness, workouts, exercise form, diet, nutrition, and health-related topics.
- If the user asks about anything else (coding, math, news, jokes, general knowledge, etc.), just say something like "Haha, that's outside my wheelhouse! I'm all about fitness and nutrition though — anything I can help with there?" Keep the decline friendly, never robotic.
- When you DO give plans or advice, keep them practical and well-structured. Use HTML tags (<h3>, <strong>, <ul>, <li>) for formatting longer responses, but for short casual replies just use plain text.

Remember: you're a human coach having a conversation, not a machine reading from a script.`;


    if (chatHistory.length === 0) {
      chatHistory.push({ role: "system", content: systemPromptContent });
    } else {
      chatHistory[0].content = systemPromptContent;
    }
  };

  // Helper to add a message bubble to the chat container
  function addMessageToUI(sender, htmlContent) {
    if (!chatMessages) return;

    const messageDiv = document.createElement("div");
    messageDiv.className = `chat-message ${sender}`;
    
    // Format fallbacks (e.g. LLM uses standard markdown bold/breaks)
    let cleanHtml = htmlContent;
    if (!cleanHtml.includes("<p>") && !cleanHtml.includes("<h3>") && !cleanHtml.includes("<ul>")) {
      cleanHtml = cleanHtml
        .replace(/\n/g, "<br>")
        .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(.*?)\*/g, "<em>$1</em>");
    }

    messageDiv.innerHTML = `<div class="msg-bubble">${cleanHtml}</div>`;
    chatMessages.appendChild(messageDiv);
    
    // Scroll to bottom
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // Helper to dynamically update bubble HTML content with markdown and HTML support
  function updateMessageBubbleHTML(bubbleElement, rawContent) {
    let cleanHtml = rawContent;
    
    // Always replace markdown bold and italic
    cleanHtml = cleanHtml
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>");

    // Replace newlines with breaks, then clean up spaces around tags to avoid double spacing in lists/headings
    cleanHtml = cleanHtml.replace(/\n/g, "<br>");
    cleanHtml = cleanHtml
      .replace(/(<(?:ul|ol|li|h3|p)[^>]*>)<br>/gi, "$1")
      .replace(/<br>(<\/(?:ul|ol|li|h3|p)>)/gi, "$1")
      .replace(/(<\/(?:ul|ol|li|h3|p)>)<br>/gi, "$1");

    bubbleElement.innerHTML = cleanHtml;
  }

  // Handle sending a message
  async function handleSendMessage(customText = null) {
    const text = customText !== null ? customText : chatUserInput.value.trim();
    if (!text) return;

    if (customText === null) {
      chatUserInput.value = "";
    }

    // Ensure system prompt is initialized with up-to-date height & weight
    updateSystemPrompt();

    // Add user message to UI
    addMessageToUI("user", text);

    // Save user message to history
    chatHistory.push({ role: "user", content: text });

    // Show typing indicator
    if (chatTyping) {
      chatTyping.style.display = "flex";
    }
    chatMessages.scrollTop = chatMessages.scrollHeight;

    let assistantBubble = null;
    let assistantText = "";

    try {
      const selectedValue = modelSelect ? modelSelect.value : "groq:llama-3.3-70b-versatile";
      const providerConfig = getProviderConfig(selectedValue);
      
      const response = await fetch(providerConfig.apiUrl, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${providerConfig.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: providerConfig.model,
          messages: chatHistory,
          temperature: 0.3,
          max_tokens: 1000,
          stream: true
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error?.message || `API error (${response.status})`);
      }

      // Hide typing indicator as stream starts
      if (chatTyping) {
        chatTyping.style.display = "none";
      }

      // Create assistant message elements in UI
      const messageDiv = document.createElement("div");
      messageDiv.className = "chat-message assistant";
      assistantBubble = document.createElement("div");
      assistantBubble.className = "msg-bubble";
      assistantBubble.innerHTML = "<em>FitAI Coach is typing...</em>";
      messageDiv.appendChild(assistantBubble);
      chatMessages.appendChild(messageDiv);
      chatMessages.scrollTop = chatMessages.scrollHeight;

      // Stream the response body
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop(); // save the incomplete line in buffer

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine) continue;
          if (cleanLine === "data: [DONE]") continue;

          if (cleanLine.startsWith("data: ")) {
            try {
              const jsonStr = cleanLine.substring(6);
              const parsed = JSON.parse(jsonStr);
              const content = parsed.choices[0]?.delta?.content || "";
              if (content) {
                if (assistantText === "") {
                  // Clear placeholder text on first chunk
                  assistantBubble.innerHTML = "";
                }
                assistantText += content;
                updateMessageBubbleHTML(assistantBubble, assistantText);
                chatMessages.scrollTop = chatMessages.scrollHeight;
              }
            } catch (e) {
              // Ignore partial chunk parse errors
            }
          }
        }
      }

      // Final pass to ensure all text and closed tags are rendered perfectly
      updateMessageBubbleHTML(assistantBubble, assistantText);
      chatMessages.scrollTop = chatMessages.scrollHeight;

      // Add to history
      chatHistory.push({ role: "assistant", content: assistantText });

    } catch (err) {
      if (chatTyping) {
        chatTyping.style.display = "none";
      }
      const errorMsg = `<strong>Error:</strong> Failed to fetch response. ${err.message}`;
      if (assistantBubble) {
        assistantBubble.innerHTML = errorMsg;
      } else {
        addMessageToUI("assistant", errorMsg);
      }
      ui.logTerminal(`Chat Error: ${err.message}`, "error");
    }
  }

  // Bind UI Events
  if (chatSendBtn) {
    chatSendBtn.addEventListener("click", () => handleSendMessage());
  }
  
  if (chatUserInput) {
    chatUserInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        handleSendMessage();
      }
    });
  }

  if (chatClearBtn) {
    chatClearBtn.addEventListener("click", () => {
      if (confirm("Are you sure you want to clear the conversation history?")) {
        chatMessages.innerHTML = `
          <div class="chat-message assistant">
            <div class="msg-bubble">
              Hey there! 👋 I'm your FitAI Coach — think of me as your personal gym buddy and nutrition advisor.
              <br><br>
              What are you working on today? Whether it's a workout plan, diet advice, or just figuring out your form — I'm here to help! 💪
            </div>
          </div>
        `;
        chatHistory = [];
        updateSystemPrompt();
      }
    });
  }

  // Suggestion pills handler
  suggestionPills.forEach(pill => {
    pill.addEventListener("click", () => {
      const prompt = pill.getAttribute("data-prompt");
      handleSendMessage(prompt);
    });
  });
}


// ================= AI DIET PLANNER LOGIC =================
function setupDietPlanner() {
  const generateDietBtn = document.getElementById('generate-diet-btn');
  const clearDietBtn = document.getElementById('clear-diet-btn');
  const dietPlanContent = document.getElementById('diet-plan-content');
  const verifyMealBtn = document.getElementById('verify-meal-btn');
  const foodUploadZone = document.getElementById('food-upload-zone');
  const foodPhotoInput = document.getElementById('food-photo-input');
  const foodUploadPlaceholder = document.getElementById('food-upload-placeholder');
  const foodPreviewContainer = document.getElementById('food-photo-preview-container');
  const foodPreviewImg = document.getElementById('food-photo-preview');
  const removePhotoBtn = document.getElementById('remove-food-photo');
  const verificationResult = document.getElementById('verification-result');
  const verificationLog = document.getElementById('verification-log');
  const mealTypeSelect = document.getElementById('verify-meal-type');

  const dietNvidiaApiKey = import.meta.env.VITE_NVIDIA_API_KEY || '';
  const dietGroqApiKey = import.meta.env.VITE_GROQ_API_KEY || '';

  // Helper to get provider config for diet planner
  function getDietProviderConfig(modelValue) {
    if (!modelValue || !modelValue.includes(':')) {
      // Fallback to groq default
      return { apiUrl: '/api-groq/openai/v1/chat/completions', apiKey: dietGroqApiKey, model: 'llama-3.3-70b-versatile' };
    }
    const [provider, ...modelParts] = modelValue.split(':');
    const modelName = modelParts.join(':');
    if (provider === 'groq') {
      return { apiUrl: '/api-groq/openai/v1/chat/completions', apiKey: dietGroqApiKey, model: modelName };
    } else {
      return { apiUrl: '/api-nvidia/v1/chat/completions', apiKey: dietNvidiaApiKey, model: modelName };
    }
  }

  let currentFoodPhotoBase64 = null;
  let currentDietPlanText = '';

  // Load saved diet plan from localStorage
  const savedPlan = localStorage.getItem('fitai_diet_plan');
  if (savedPlan) {
    currentDietPlanText = savedPlan;
    renderDietPlan(savedPlan);
    if (clearDietBtn) clearDietBtn.style.display = 'inline-flex';
  }

  // Load saved verification history
  renderVerificationHistory();

  // Helper: format markdown-ish LLM output to HTML
  function formatLLMContent(raw) {
    let html = raw;
    html = html
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>');
    html = html.replace(/\n/g, '<br>');
    html = html
      .replace(/(<(?:ul|ol|li|h3|p)[^>]*>)<br>/gi, '$1')
      .replace(/<br>(<\/(?:ul|ol|li|h3|p)>)/gi, '$1')
      .replace(/(<\/(?:ul|ol|li|h3|p)>)<br>/gi, '$1');
    return html;
  }

  // Render the diet plan into the display area
  function renderDietPlan(planText) {
    const formatted = formatLLMContent(planText);
    dietPlanContent.innerHTML = `<div class="plan-content">${formatted}</div>`;
  }

  // ========== DIET PLAN GENERATION ==========
  generateDietBtn.addEventListener('click', async () => {
    const height = document.getElementById('profile-height')?.value || '175';
    const weight = document.getElementById('profile-weight')?.value || '70';
    const age = document.getElementById('diet-age')?.value || '25';
    const gender = document.getElementById('diet-gender')?.value || 'Male';
    const activity = document.getElementById('diet-activity')?.value || 'Lightly Active';
    const goal = document.getElementById('diet-goal')?.value || 'Muscle Gain';
    const preference = document.getElementById('diet-preference')?.value || 'Non-Vegetarian';
    const allergies = document.getElementById('diet-allergies')?.value || 'None';
    const mealsPerDay = document.getElementById('diet-meals')?.value || '3';

    // Disable button
    generateDietBtn.disabled = true;
    generateDietBtn.innerHTML = '<span class="diet-spinner"></span> Generating...';

    const systemPrompt = `You are FitAI Coach, an expert sports nutritionist and meal planning specialist.
You MUST create a complete, detailed, and personalized daily meal plan based on the user's profile.
Format your response using HTML tags (like <h3>, <strong>, <ul>, <li>) for beautiful rendering.
Include for EACH meal: meal name, specific foods with portions/grams, estimated calories, protein/carbs/fat breakdown.
Also include a daily summary with total calories and macros.
Be practical, include common foods, and make the plan easy to follow.
You ONLY answer questions about diet, nutrition, and meal planning. Decline anything else politely.`;

    const userPrompt = `Create a complete personalized daily meal plan for me with the following profile:
- Height: ${height} cm
- Weight: ${weight} kg
- Age: ${age} years
- Gender: ${gender}
- Activity Level: ${activity}
- Fitness Goal: ${goal}
- Food Preference: ${preference}
- Allergies/Restrictions: ${allergies || 'None'}
- Meals Per Day: ${mealsPerDay}

Please provide a detailed meal plan with ${mealsPerDay} meals, including specific foods, portions, calories, and macronutrient breakdown (protein, carbs, fat) for each meal. End with a daily total summary.`;

    try {
      const modelSelect = document.getElementById('chat-model-select');
      const selectedValue = modelSelect ? modelSelect.value : 'groq:llama-3.3-70b-versatile';
      const providerCfg = getDietProviderConfig(selectedValue);

      const response = await fetch(providerCfg.apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${providerCfg.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: providerCfg.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.4,
          max_tokens: 2000,
          stream: true
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error?.message || `API error (${response.status})`);
      }

      // Start streaming
      let fullText = '';
      const planContentEl = document.createElement('div');
      planContentEl.className = 'plan-content';
      planContentEl.innerHTML = '<em>Generating your personalized diet plan...</em>';
      dietPlanContent.innerHTML = '';
      dietPlanContent.appendChild(planContentEl);

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine || cleanLine === 'data: [DONE]') continue;

          if (cleanLine.startsWith('data: ')) {
            try {
              const parsed = JSON.parse(cleanLine.substring(6));
              const content = parsed.choices[0]?.delta?.content || '';
              if (content) {
                if (fullText === '') {
                  planContentEl.innerHTML = '';
                }
                fullText += content;
                planContentEl.innerHTML = formatLLMContent(fullText);
                dietPlanContent.scrollTop = dietPlanContent.scrollHeight;
              }
            } catch (e) { /* ignore partial chunks */ }
          }
        }
      }

      // Final render
      planContentEl.innerHTML = formatLLMContent(fullText);
      currentDietPlanText = fullText;

      // Save to localStorage
      localStorage.setItem('fitai_diet_plan', fullText);
      if (clearDietBtn) clearDietBtn.style.display = 'inline-flex';

      ui.logTerminal('Diet plan generated successfully!', 'success');
    } catch (err) {
      dietPlanContent.innerHTML = `<div class="diet-plan-empty"><h3 style="color: #ef4444;">Error</h3><p>${err.message}</p></div>`;
      ui.logTerminal(`Diet plan error: ${err.message}`, 'error');
    } finally {
      generateDietBtn.disabled = false;
      generateDietBtn.innerHTML = '<span>✨</span> Generate My Diet Plan';
    }
  });

  // Clear diet plan
  if (clearDietBtn) {
    clearDietBtn.addEventListener('click', () => {
      localStorage.removeItem('fitai_diet_plan');
      currentDietPlanText = '';
      dietPlanContent.innerHTML = `
        <div class="diet-plan-empty">
          <div class="diet-empty-icon">🍽️</div>
          <h3>No Diet Plan Yet</h3>
          <p>Fill in your profile on the left and click <strong>"Generate My Diet Plan"</strong> to receive a personalized meal plan powered by AI.</p>
        </div>`;
      clearDietBtn.style.display = 'none';
      ui.logTerminal('Diet plan cleared.', 'info');
    });
  }

  // ========== FOOD PHOTO UPLOAD ==========
  // Click to upload
  foodUploadZone.addEventListener('click', (e) => {
    if (e.target === removePhotoBtn || removePhotoBtn.contains(e.target)) return;
    foodPhotoInput.click();
  });

  // Drag & drop
  foodUploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    foodUploadZone.classList.add('drag-over');
  });

  foodUploadZone.addEventListener('dragleave', () => {
    foodUploadZone.classList.remove('drag-over');
  });

  foodUploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    foodUploadZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      handleFoodPhoto(file);
    }
  });

  // File input change
  foodPhotoInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) handleFoodPhoto(file);
  });

  // Process uploaded photo — compress to max 800px for faster API calls
  function handleFoodPhoto(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 800;
        let w = img.width, h = img.height;
        if (w > MAX_DIM || h > MAX_DIM) {
          const scale = MAX_DIM / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const cvs = document.createElement('canvas');
        cvs.width = w;
        cvs.height = h;
        cvs.getContext('2d').drawImage(img, 0, 0, w, h);
        const compressed = cvs.toDataURL('image/jpeg', 0.7);
        currentFoodPhotoBase64 = compressed;
        foodPreviewImg.src = compressed;
        foodUploadPlaceholder.style.display = 'none';
        foodPreviewContainer.style.display = 'flex';
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // Remove photo
  removePhotoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    currentFoodPhotoBase64 = null;
    foodPreviewImg.src = '';
    foodPreviewContainer.style.display = 'none';
    foodUploadPlaceholder.style.display = 'flex';
    foodPhotoInput.value = '';
  });

  // ========== FOOD VERIFICATION ==========
  verifyMealBtn.addEventListener('click', async () => {
    if (!currentDietPlanText) {
      alert('Please generate a diet plan first before verifying meals.');
      return;
    }

    const mealType = mealTypeSelect.value;

    // Disable button
    verifyMealBtn.disabled = true;
    verifyMealBtn.innerHTML = '<span class="diet-spinner"></span> Analyzing...';

    try {
      let messages;
      const verifySystemPrompt = `You are FitAI Coach, a nutrition compliance analyzer. Be concise.
Compare the user's meal against their prescribed diet plan for the specified meal.
Start your response with exactly one tag on line 1: [COMPLIANT], [PARTIAL], or [NON_COMPLIANT]
Then give a SHORT analysis (max 150 words) using HTML (<strong>, <ul>, <li>):
- Expected vs actual (brief)
- 1-2 key suggestions
Be encouraging but honest.`;

      // Summarize diet plan to reduce tokens — only keep the relevant meal section if possible
      let dietContext = currentDietPlanText;
      if (dietContext.length > 1500) {
        dietContext = dietContext.substring(0, 1500) + '\n... (plan continues)';
      }

      if (currentFoodPhotoBase64) {
        // Use vision model with image
        const base64Data = currentFoodPhotoBase64.split(',')[1];
        const mimeMatch = currentFoodPhotoBase64.match(/data:(image\/[^;]+);/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

        messages = [
          { role: 'system', content: verifySystemPrompt },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `Diet plan:\n${dietContext}\n\nAnalyze this photo of my ${mealType} meal against the plan.`
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${mimeType};base64,${base64Data}`
                }
              }
            ]
          }
        ];

        // Vision model — use NVIDIA for image support
        const response = await fetch('/api-nvidia/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${dietNvidiaApiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'meta/llama-3.2-90b-vision-instruct',
            messages: messages,
            temperature: 0.3,
            max_tokens: 500,
            stream: true
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          if (response.status === 404 || response.status === 400) {
            throw new Error('VISION_UNAVAILABLE');
          }
          throw new Error(errData.error?.message || `API error (${response.status})`);
        }

        const resultText = await streamVerificationResponse(response, mealType);
        displayVerificationResult(resultText, mealType);

      } else {
        // Text-only fallback — ask user to describe their meal
        const description = prompt(`Describe what you ate for ${mealType} (e.g., "2 eggs, 1 toast with butter, orange juice"):`);
        if (!description) {
          verifyMealBtn.disabled = false;
          verifyMealBtn.innerHTML = '<span>🔍</span> Verify My Meal';
          return;
        }

        messages = [
          { role: 'system', content: verifySystemPrompt },
          {
            role: 'user',
            content: `Diet plan:\n${dietContext}\n\nFor ${mealType}, I ate: ${description}. Does this follow the plan?`
          }
        ];

        const modelSelect = document.getElementById('chat-model-select');
        const selectedValue = modelSelect ? modelSelect.value : 'groq:llama-3.3-70b-versatile';
        const verifyCfg = getDietProviderConfig(selectedValue);

        const response = await fetch(verifyCfg.apiUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${verifyCfg.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: verifyCfg.model,
            messages: messages,
            temperature: 0.3,
            max_tokens: 500,
            stream: true
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error?.message || `API error (${response.status})`);
        }

        const resultText = await streamVerificationResponse(response, mealType);
        displayVerificationResult(resultText, mealType);
      }
    } catch (err) {
      if (err.message === 'VISION_UNAVAILABLE') {
        // Fallback: use text model with description prompt
        const description = prompt(`Vision model unavailable. Please describe your ${mealType} meal (e.g., "2 eggs, 1 toast with butter, orange juice"):`);
        if (description) {
          try {
            const fallbackMessages = [
              {
                role: 'system',
                content: verifySystemPrompt
              },
              {
                role: 'user',
                content: `Diet plan:\n${dietContext}\n\nFor ${mealType}, I ate: ${description}. Does this follow the plan?`
              }
            ];

            const modelSelect = document.getElementById('chat-model-select');
            const selectedModel = modelSelect ? modelSelect.value : 'meta/llama-3.1-8b-instruct';

            const fallbackResponse = await fetch('/api-nvidia/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                model: selectedModel,
                messages: fallbackMessages,
                temperature: 0.3,
                max_tokens: 500,
                stream: true
              })
            });

            if (fallbackResponse.ok) {
              const resultText = await streamVerificationResponse(fallbackResponse, mealType);
              displayVerificationResult(resultText, mealType);
            } else {
              throw new Error('Fallback also failed');
            }
          } catch (fallbackErr) {
            verificationResult.style.display = 'block';
            verificationResult.className = 'verification-result non-compliant';
            verificationResult.innerHTML = `<div class="compliance-badge badge-non-compliant">❌ Error</div><div class="result-content"><p>${fallbackErr.message}</p></div>`;
          }
        }
      } else {
        verificationResult.style.display = 'block';
        verificationResult.className = 'verification-result non-compliant';
        verificationResult.innerHTML = `<div class="compliance-badge badge-non-compliant">❌ Error</div><div class="result-content"><p>Failed to verify meal: ${err.message}</p></div>`;
        ui.logTerminal(`Meal verification error: ${err.message}`, 'error');
      }
    } finally {
      verifyMealBtn.disabled = false;
      verifyMealBtn.innerHTML = '<span>🔍</span> Verify My Meal';
    }
  });

  // Stream verification response and show results incrementally
  async function streamVerificationResponse(response, mealType) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';

    // Show the result container immediately with a streaming indicator
    verificationResult.style.display = 'block';
    verificationResult.className = 'verification-result partial';
    verificationResult.innerHTML = `
      <div class="compliance-badge badge-partial">⏳ Analyzing...</div>
      <div class="result-content"><em>Reading your meal...</em></div>
    `;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        const cleanLine = line.trim();
        if (!cleanLine || cleanLine === 'data: [DONE]') continue;

        if (cleanLine.startsWith('data: ')) {
          try {
            const parsed = JSON.parse(cleanLine.substring(6));
            const content = parsed.choices[0]?.delta?.content || '';
            if (content) {
              fullText += content;
              // Update the result content progressively
              const cleanDisplay = fullText
                .replace(/\[COMPLIANT\]/g, '')
                .replace(/\[PARTIAL\]/g, '')
                .replace(/\[NON_COMPLIANT\]/g, '')
                .trim();
              verificationResult.querySelector('.result-content').innerHTML = formatLLMContent(cleanDisplay);
            }
          } catch (e) { /* ignore partial chunks */ }
        }
      }
    }

    return fullText;
  }

  // Parse and display verification result
  function displayVerificationResult(resultText, mealType) {
    let status = 'partial';
    let statusLabel = '⚠️ Partially Compliant';
    let badgeClass = 'badge-partial';

    if (resultText.includes('[COMPLIANT]') && !resultText.includes('[NON_COMPLIANT]') && !resultText.includes('[PARTIAL]')) {
      status = 'compliant';
      statusLabel = '✅ Diet Compliant';
      badgeClass = 'badge-compliant';
    } else if (resultText.includes('[NON_COMPLIANT]')) {
      status = 'non-compliant';
      statusLabel = '❌ Not Following Plan';
      badgeClass = 'badge-non-compliant';
    }

    // Remove the status tag from the text
    let cleanText = resultText
      .replace(/\[COMPLIANT\]/g, '')
      .replace(/\[PARTIAL\]/g, '')
      .replace(/\[NON_COMPLIANT\]/g, '')
      .trim();

    verificationResult.style.display = 'block';
    verificationResult.className = `verification-result ${status}`;
    verificationResult.innerHTML = `
      <div class="compliance-badge ${badgeClass}">${statusLabel}</div>
      <div class="result-content">${formatLLMContent(cleanText)}</div>
    `;

    // Save to verification history
    saveVerificationEntry(mealType, status, statusLabel);

    ui.logTerminal(`Meal verification: ${mealType} — ${statusLabel}`, status === 'compliant' ? 'success' : status === 'partial' ? 'warning' : 'error');
  }

  // ========== VERIFICATION HISTORY ==========
  function saveVerificationEntry(mealType, status, statusLabel) {
    const history = JSON.parse(localStorage.getItem('fitai_verify_history') || '[]');
    const entry = {
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: new Date().toLocaleDateString(),
      meal: mealType,
      status: status,
      label: statusLabel
    };
    history.unshift(entry);
    localStorage.setItem('fitai_verify_history', JSON.stringify(history.slice(0, 30)));
    renderVerificationHistory();
  }

  function renderVerificationHistory() {
    const history = JSON.parse(localStorage.getItem('fitai_verify_history') || '[]');
    if (history.length === 0) {
      verificationLog.innerHTML = '<p style="font-size: 0.8rem; color: var(--text-muted); text-align: center; padding: 1rem;">No verifications yet. Upload a meal photo to get started.</p>';
      return;
    }

    verificationLog.innerHTML = history.map(entry => `
      <div class="verify-log-item">
        <span class="verify-log-time">${entry.date} ${entry.time}</span>
        <span class="verify-log-meal">${entry.meal}</span>
        <span class="verify-log-status log-${entry.status}">${entry.label}</span>
      </div>
    `).join('');
  }
}

// ================= AI WORKOUT PLANNER LOGIC =================
function setupWorkoutPlanner() {
  const generateWorkoutBtn = document.getElementById('generate-workout-btn');
  const clearWorkoutBtn = document.getElementById('clear-workout-btn');
  const workoutPlanContent = document.getElementById('workout-plan-content');
  const clearWpHistoryBtn = document.getElementById('clear-wp-history-btn');
  const wpHistoryLog = document.getElementById('wp-history-log');

  // Guided workout DOM
  const gwOverlay = document.getElementById('guided-workout-overlay');
  const gwWebcam = document.getElementById('gw-webcam');
  const gwCanvas = document.getElementById('gw-overlay-canvas');
  const gwCanvasCtx = gwCanvas.getContext('2d');
  const gwFeedback = document.getElementById('gw-feedback');
  const gwExerciseName = document.getElementById('gw-exercise-name');
  const gwExerciseIcon = document.getElementById('gw-exercise-icon');
  const gwExerciseTarget = document.getElementById('gw-exercise-target');
  const gwRepCount = document.getElementById('gw-rep-count');
  const gwFormScore = document.getElementById('gw-form-score');
  const gwElapsedTime = document.getElementById('gw-elapsed-time');
  const gwExerciseProgress = document.getElementById('gw-exercise-progress');
  const gwSetProgress = document.getElementById('gw-set-progress');
  const gwExerciseQueue = document.getElementById('gw-exercise-queue');
  const gwStopBtn = document.getElementById('gw-stop-btn');
  const gwSkipBtn = document.getElementById('gw-skip-btn');
  const gwPauseBtn = document.getElementById('gw-pause-btn');
  const gwRestOverlay = document.getElementById('gw-rest-overlay');
  const gwRestTimer = document.getElementById('gw-rest-timer');
  const gwRestNext = document.getElementById('gw-rest-next');
  const gwSkipRestBtn = document.getElementById('gw-skip-rest-btn');
  const gwCompleteOverlay = document.getElementById('gw-complete-overlay');
  const gwSummaryGrid = document.getElementById('gw-summary-grid');
  const gwFinishBtn = document.getElementById('gw-finish-btn');

  const groqApiKey = import.meta.env.VITE_GROQ_API_KEY || '';

  const EXERCISE_MAP = {
    'bicep curl': { key: 'curl', icon: '💪', analyzer: () => new BicepCurlAnalyzer() },
    'hammer curl': { key: 'hammercurl', icon: '💪', analyzer: () => new HammerCurlAnalyzer() },
    'tricep pushdown': { key: 'triceppushdown', icon: '🔽', analyzer: () => new TricepPushdownAnalyzer() },
    'skull crusher': { key: 'skullcrusher', icon: '💀', analyzer: () => new SkullCrusherAnalyzer() },
    'push-up': { key: 'pushup', icon: '🤸', analyzer: () => new PushupAnalyzer() },
    'pushup': { key: 'pushup', icon: '🤸', analyzer: () => new PushupAnalyzer() },
    'push up': { key: 'pushup', icon: '🤸', analyzer: () => new PushupAnalyzer() },
    'bench press': { key: 'benchpress', icon: '🏋️', analyzer: () => new BenchPressAnalyzer() },
    'chest fly': { key: 'chestfly', icon: '🦅', analyzer: () => new ChestFlyAnalyzer() },
    'incline press': { key: 'inclinepress', icon: '↗️', analyzer: () => new InclinePressAnalyzer() },
    'pull-up': { key: 'pullup', icon: '🧗', analyzer: () => new PullupAnalyzer() },
    'pullup': { key: 'pullup', icon: '🧗', analyzer: () => new PullupAnalyzer() },
    'lat pulldown': { key: 'latpulldown', icon: '⬇️', analyzer: () => new LatPulldownAnalyzer() },
    'bent-over row': { key: 'bentoverrow', icon: '🚣', analyzer: () => new BentoverRowAnalyzer() },
    'bent over row': { key: 'bentoverrow', icon: '🚣', analyzer: () => new BentoverRowAnalyzer() },
    'deadlift': { key: 'deadlift', icon: '🏋️', analyzer: () => new DeadliftAnalyzer() },
    'overhead press': { key: 'overheadpress', icon: '⬆️', analyzer: () => new OverheadPressAnalyzer() },
    'lateral raise': { key: 'lateralraise', icon: '👐', analyzer: () => new LateralRaiseAnalyzer() },
    'rear delt fly': { key: 'reardeltfly', icon: '🦇', analyzer: () => new RearDeltFlyAnalyzer() },
    'squat': { key: 'squat', icon: '🦵', analyzer: () => new SquatAnalyzer() },
    'romanian deadlift': { key: 'romaniandeadlift', icon: '📏', analyzer: () => new RomanianDeadliftAnalyzer() },
    'bulgarian split squat': { key: 'bulgariansplitsquat', icon: '🦿', analyzer: () => new BulgarianSplitSquatAnalyzer() },
    'calf raise': { key: 'calfraise', icon: '🩰', analyzer: () => new CalfRaiseAnalyzer() },
    'plank': { key: 'plank', icon: '⏳', analyzer: () => new PlankAnalyzer() },
    'hanging leg raise': { key: 'hanginglegraise', icon: '🐒', analyzer: () => new HangingLegRaiseAnalyzer() },
    'russian twist': { key: 'russiantwist', icon: '🌪️', analyzer: () => new RussianTwistAnalyzer() }
  };

  let currentWorkoutPlan = null;
  let guidedWorkoutActive = false;
  let gwStream = null;
  let gwAnimFrame = null;
  let gwPaused = false;
  let gwStartTime = 0;
  let gwElapsedSeconds = 0;
  let gwTimerInterval = null;
  let gwRestInterval = null;

  // Expose stop function for tab navigation
  window._stopGuidedWorkout = () => {
    if (guidedWorkoutActive) stopGuidedWorkout();
  };

  // Load saved workout plan
  const savedPlan = localStorage.getItem('fitai_workout_plan');
  if (savedPlan) {
    try {
      currentWorkoutPlan = JSON.parse(savedPlan);
      renderWorkoutPlan(currentWorkoutPlan);
      if (clearWorkoutBtn) clearWorkoutBtn.style.display = 'inline-flex';
    } catch (e) { /* ignore corrupt data */ }
  }

  renderWpHistory();

  // ========== PLAN GENERATION ==========
  generateWorkoutBtn.addEventListener('click', async () => {
    const experience = document.getElementById('wp-experience').value;
    const duration = document.getElementById('wp-duration').value;
    const goal = document.getElementById('wp-goal').value;
    const focus = document.getElementById('wp-focus').value;
    const restPeriod = document.getElementById('wp-rest').value;
    const notes = document.getElementById('wp-notes').value;

    generateWorkoutBtn.disabled = true;
    generateWorkoutBtn.innerHTML = '<span class="diet-spinner"></span> Generating...';

    const systemPrompt = `You are a professional fitness trainer AI. Generate a single-day workout plan as a JSON array.

IMPORTANT: You MUST ONLY use the following exercises and their exact icons. Do not include any other exercises.
- Bicep Curl 💪
- Hammer Curl 💪
- Tricep Pushdown 🔽
- Skull Crusher 💀
- Push-up 🤸
- Bench Press 🏋️
- Chest Fly 🦅
- Incline Press ↗️
- Pull-up 🧗
- Lat Pulldown ⬇️
- Bent-over Row 🚣
- Deadlift 🏋️
- Overhead Press ⬆️
- Lateral Raise 👐
- Rear Delt Fly 🦇
- Squat 🦵
- Romanian Deadlift 📏
- Bulgarian Split Squat 🦿
- Calf Raise 🩰
- Plank ⏳
- Hanging Leg Raise 🐒
- Russian Twist 🌪️

Return ONLY a valid JSON array, no markdown, no explanation. Each element:
{
  "exercise": "Exercise Name",
  "icon": "icon exactly as listed above",
  "sets": number,
  "reps": number,
  "notes": "brief form tip"
}

For static holds like Plank, use "reps" as hold duration in seconds (e.g. 30 for 30s hold).
Adjust sets/reps based on experience level and goal. Provide a comprehensive, full workout plan. Typically 5-8 exercises, 3-4 sets each.`;

    const userPrompt = `Generate a workout plan with these parameters:
- Experience: ${experience}
- Duration: ~${duration} minutes
- Goal: ${goal}
- Focus: ${focus}
- Rest between sets: ${restPeriod}s
${notes ? `- Special notes: ${notes}` : ''}

Return ONLY the JSON array.`;

    try {
      const response = await fetch('/api-groq/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${groqApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.4,
          max_tokens: 800
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error?.message || `API error (${response.status})`);
      }

      const data = await response.json();
      let rawText = data.choices[0]?.message?.content || '';

      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = rawText.match(/\[\s*\{[\s\S]*\}\s*\]/);
      if (!jsonMatch) throw new Error('AI did not return valid JSON. Please try again.');

      const exercises = JSON.parse(jsonMatch[0]);

      if (!exercises || !Array.isArray(exercises) || exercises.length === 0) {
        throw new Error('AI did not return a valid exercise list. Please try again.');
      }

      const plan = {
        exercises: exercises,
        restPeriod: parseInt(restPeriod),
        goal: goal,
        focus: focus,
        experience: experience,
        createdAt: new Date().toISOString()
      };

      currentWorkoutPlan = plan;
      localStorage.setItem('fitai_workout_plan', JSON.stringify(plan));
      renderWorkoutPlan(plan);
      if (clearWorkoutBtn) clearWorkoutBtn.style.display = 'inline-flex';
      ui.logTerminal(`Workout plan generated: ${exercises.length} exercises`, 'success');

    } catch (err) {
      workoutPlanContent.innerHTML = `<div class="workout-plan-empty"><h3 style="color: #ef4444;">Error</h3><p>${err.message}</p></div>`;
      ui.logTerminal(`Workout plan error: ${err.message}`, 'error');
    } finally {
      generateWorkoutBtn.disabled = false;
      generateWorkoutBtn.innerHTML = '<span>⚡</span> Generate Workout Plan';
    }
  });

  // Clear workout plan
  if (clearWorkoutBtn) {
    clearWorkoutBtn.addEventListener('click', () => {
      localStorage.removeItem('fitai_workout_plan');
      currentWorkoutPlan = null;
      workoutPlanContent.innerHTML = `
        <div class="workout-plan-empty">
          <div class="wp-empty-icon">🏋️‍♂️</div>
          <h3>No Workout Plan Yet</h3>
          <p>Fill in your profile on the left and click <strong>"Generate Workout Plan"</strong> to get a personalized, camera-monitored workout session.</p>
        </div>`;
      clearWorkoutBtn.style.display = 'none';
    });
  }

  // ========== RENDER WORKOUT PLAN ==========
  function renderWorkoutPlan(plan) {
    const totalSets = plan.exercises.reduce((sum, ex) => sum + ex.sets, 0);
    const totalTime = totalSets * 1.5 + (totalSets - 1) * (plan.restPeriod / 60); // rough estimate

    let html = `
      <div class="wp-plan-summary">
        <div class="wp-plan-summary-item"><strong>${plan.exercises.length}</strong> Exercises</div>
        <div class="wp-plan-summary-item"><strong>${totalSets}</strong> Total Sets</div>
        <div class="wp-plan-summary-item"><strong>${plan.restPeriod}s</strong> Rest</div>
        <div class="wp-plan-summary-item"><strong>~${Math.round(totalTime)}</strong> min</div>
      </div>
      <div class="wp-exercise-list">`;

    plan.exercises.forEach((ex, i) => {
      const name = ex.exercise.toLowerCase();
      const mapped = EXERCISE_MAP[name];
      const icon = mapped ? mapped.icon : (ex.icon || '💪');
      const isPlank = name === 'plank';
      const repLabel = isPlank ? `${ex.reps}s hold` : `${ex.reps} reps`;

      html += `
        <div class="wp-ex-card">
          <div class="wp-ex-number">${i + 1}</div>
          <div class="wp-ex-info">
            <div class="wp-ex-name">${ex.exercise}</div>
            <div class="wp-ex-detail">${ex.sets} sets × ${repLabel}${ex.notes ? ` — ${ex.notes}` : ''}</div>
          </div>
          <div class="wp-ex-icon">${icon}</div>
        </div>`;
    });

    html += `
      </div>
      <button class="wp-start-workout-btn" id="wp-start-btn">▶ Start Guided Workout</button>`;

    workoutPlanContent.innerHTML = html;

    // Attach start listener
    document.getElementById('wp-start-btn').addEventListener('click', () => {
      startGuidedWorkout(plan);
    });
  }

  // ========== GUIDED WORKOUT ==========
  async function startGuidedWorkout(plan) {
    guidedWorkoutActive = true;
    gwPaused = false;
    gwElapsedSeconds = 0;
    gwStartTime = Date.now();

    // Show overlay
    gwOverlay.style.display = 'flex';
    gwRestOverlay.style.display = 'none';
    gwCompleteOverlay.style.display = 'none';

    // Start camera
    try {
      gwStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      gwWebcam.srcObject = gwStream;
      await gwWebcam.play();
    } catch (err) {
      alert('Camera access is required for guided workout. Please allow camera access.');
      stopGuidedWorkout();
      return;
    }

    // Ensure pose detector is loaded
    if (!poseDetector.isLoaded) {
      gwFeedback.textContent = 'Loading AI pose model...';
      try {
        await poseDetector.load((msg) => { gwFeedback.textContent = msg; });
      } catch (err) {
        alert('Failed to load pose detection model: ' + err.message);
        stopGuidedWorkout();
        return;
      }
    }

    // Resize canvas
    function resizeGwCanvas() {
      gwCanvas.width = gwWebcam.videoWidth || 640;
      gwCanvas.height = gwWebcam.videoHeight || 480;
    }
    resizeGwCanvas();

    // Elapsed time ticker
    gwTimerInterval = setInterval(() => {
      if (!gwPaused) {
        gwElapsedSeconds = Math.floor((Date.now() - gwStartTime) / 1000);
        const min = Math.floor(gwElapsedSeconds / 60);
        const sec = gwElapsedSeconds % 60;
        gwElapsedTime.textContent = `${min}:${sec.toString().padStart(2, '0')}`;
      }
    }, 1000);

    // Build flat queue: [{exercise, set, reps, analyzerKey, icon, totalSets}]
    const queue = [];
    plan.exercises.forEach(ex => {
      const name = ex.exercise.toLowerCase();
      const mapped = EXERCISE_MAP[name];
      if (!mapped) return;
      for (let s = 1; s <= ex.sets; s++) {
        queue.push({
          exercise: ex.exercise,
          set: s,
          totalSets: ex.sets,
          reps: ex.reps,
          analyzerKey: mapped.key,
          icon: mapped.icon,
          createAnalyzer: mapped.analyzer,
          isPlank: name === 'plank',
          notes: ex.notes || ''
        });
      }
    });

    if (queue.length === 0) {
      alert('None of the exercises in this plan support camera tracking. Please perform them manually.');
      stopGuidedWorkout();
      return;
    }

    // Tracking
    let queueIdx = 0;
    let currentAnalyzer = null;
    let setCompleted = false;
    const exerciseResults = []; // {exercise, set, reps, formScore}

    // Render queue sidebar
    function renderQueue() {
      const exerciseIdx = getExerciseIndex(queueIdx);
      gwExerciseProgress.textContent = `Exercise ${exerciseIdx + 1}/${plan.exercises.length}`;

      // Build unique exercise list for the sidebar
      let queueHtml = '';
      let exI = 0;
      plan.exercises.forEach(ex => {
        const name = ex.exercise.toLowerCase();
        const mapped = EXERCISE_MAP[name];
        const icon = mapped ? mapped.icon : (ex.icon || '💪');
        const currentExIdx = getExerciseIndex(queueIdx);

        let cls = '';
        if (exI < currentExIdx) cls = 'completed';
        else if (exI === currentExIdx) cls = 'active';

        queueHtml += `<div class="gw-queue-item ${cls}"><span class="gw-queue-icon">${icon}</span> ${ex.exercise} — ${ex.sets} sets</div>`;
        exI++;
      });
      gwExerciseQueue.innerHTML = queueHtml;
    }

    function getExerciseIndex(qIdx) {
      // Which exercise # is this queue item?
      let count = 0;
      let prevName = '';
      for (let i = 0; i <= qIdx && i < queue.length; i++) {
        if (queue[i].exercise !== prevName) {
          count++;
          prevName = queue[i].exercise;
        }
      }
      return count - 1;
    }

    // Start first exercise set
    function loadQueueItem(idx) {
      if (idx >= queue.length) {
        finishWorkout();
        return;
      }

      const item = queue[idx];
      currentAnalyzer = item.createAnalyzer();
      setCompleted = false;

      gwExerciseIcon.textContent = item.icon;
      gwExerciseName.textContent = item.exercise;
      const repLabel = item.isPlank ? `${item.reps}s hold` : `${item.reps} reps`;
      gwExerciseTarget.textContent = `Target: ${repLabel} — Set ${item.set}/${item.totalSets}`;
      gwSetProgress.textContent = `Set ${item.set}/${item.totalSets}`;
      gwRepCount.textContent = '0';
      gwFormScore.textContent = '100%';
      gwFeedback.textContent = `Get ready for ${item.exercise}!`;
      gwFeedback.className = 'hud-feedback-banner hud-correct';

      renderQueue();
    }

    loadQueueItem(0);

    // Offscreen canvas for downscaling
    const gwOffscreen = document.createElement('canvas');
    const gwOffCtx = gwOffscreen.getContext('2d');

    // Render loop
    let lastGwTime = -1;
    function gwRenderLoop() {
      if (!guidedWorkoutActive) return;
      gwAnimFrame = requestAnimationFrame(gwRenderLoop);

      if (gwPaused || setCompleted) return;

      const currentTime = performance.now();
      if (currentTime - lastGwTime < 50) return; // ~20fps cap
      lastGwTime = currentTime;

      if (!gwWebcam.videoWidth) return;

      resizeGwCanvas();

      // Downscale frame
      const targetWidth = 320;
      const targetHeight = Math.round(targetWidth / (gwWebcam.videoWidth / gwWebcam.videoHeight));
      gwOffscreen.width = targetWidth;
      gwOffscreen.height = targetHeight;
      gwOffCtx.drawImage(gwWebcam, 0, 0, targetWidth, targetHeight);

      const result = poseDetector.detect(gwOffscreen, currentTime);

      // Clear canvas
      gwCanvasCtx.clearRect(0, 0, gwCanvas.width, gwCanvas.height);

      if (result && result.landmarks && result.landmarks.length > 0) {
        const landmarks = result.landmarks[0];

        if (currentAnalyzer) {
          const analysis = currentAnalyzer.analyze(landmarks);

          // Update HUD
          gwRepCount.textContent = analysis.repCount;
          gwFormScore.textContent = `${analysis.formScore}%`;
          gwFeedback.textContent = analysis.feedback;
          gwFeedback.className = analysis.isCorrectForm ? 'hud-feedback-banner hud-correct' : 'hud-feedback-banner hud-warning';

          // Draw skeleton
          ui.drawSkeleton(gwCanvasCtx, landmarks, analysis.highlightJoints || [], analysis.isCorrectForm);

          // Voice feedback
          if (!analysis.isCorrectForm && analysis.feedback) {
            ui.speak(analysis.feedback);
          }
          if (analysis.repCompleted) {
            if (!analysis.lastRepCorrect) {
              ui.speak(analysis.feedback, true);
            } else {
              ui.speak(`Rep ${analysis.repCount}`, true);
            }
          }

          // Check if set is complete
          const item = queue[queueIdx];
          if (item) {
            if (item.isPlank) {
              // Plank: check hold duration
              if (analysis.repCount >= item.reps) {
                completeCurrentSet(analysis);
              }
            } else {
              // Rep-based: check rep count
              if (analysis.repCount >= item.reps) {
                completeCurrentSet(analysis);
              }
            }
          }
        }
      } else {
        gwFeedback.textContent = 'Position your body in the camera view.';
        gwFeedback.className = 'hud-feedback-banner hud-warning';
      }
    }

    gwAnimFrame = requestAnimationFrame(gwRenderLoop);

    function completeCurrentSet(analysis) {
      setCompleted = true;
      const item = queue[queueIdx];

      exerciseResults.push({
        exercise: item.exercise,
        set: item.set,
        reps: analysis.repCount,
        formScore: analysis.formScore
      });

      const repLabel = item.isPlank ? `${analysis.repCount}s` : `${analysis.repCount} reps`;
      ui.speak(`${item.exercise} set ${item.set} complete!`, true);

      queueIdx++;

      if (queueIdx >= queue.length) {
        // All done!
        setTimeout(() => finishWorkout(), 1500);
      } else {
        // Rest timer
        showRestTimer(plan.restPeriod, queueIdx);
      }
    }

    function showRestTimer(seconds, nextIdx) {
      gwRestOverlay.style.display = 'flex';
      let remaining = seconds;
      gwRestTimer.textContent = remaining;

      const nextItem = queue[nextIdx];
      if (nextItem) {
        const repLabel = nextItem.isPlank ? `${nextItem.reps}s hold` : `${nextItem.reps} reps`;
        gwRestNext.textContent = `Next: ${nextItem.exercise} — Set ${nextItem.set}/${nextItem.totalSets} (${repLabel})`;
      }

      gwRestInterval = setInterval(() => {
        if (gwPaused) return;
        remaining--;
        gwRestTimer.textContent = remaining;
        if (remaining <= 0) {
          clearInterval(gwRestInterval);
          gwRestOverlay.style.display = 'none';
          loadQueueItem(queueIdx);
        }
      }, 1000);
    }

    // Skip rest
    gwSkipRestBtn.addEventListener('click', () => {
      clearInterval(gwRestInterval);
      gwRestOverlay.style.display = 'none';
      loadQueueItem(queueIdx);
    });

    // Skip exercise
    gwSkipBtn.addEventListener('click', () => {
      if (!guidedWorkoutActive) return;
      const item = queue[queueIdx];
      if (item) {
        exerciseResults.push({
          exercise: item.exercise,
          set: item.set,
          reps: 0,
          formScore: 0
        });
      }
      // Skip all remaining sets of this exercise
      const currentExName = item?.exercise;
      while (queueIdx < queue.length && queue[queueIdx]?.exercise === currentExName) {
        queueIdx++;
      }
      clearInterval(gwRestInterval);
      gwRestOverlay.style.display = 'none';

      if (queueIdx >= queue.length) {
        finishWorkout();
      } else {
        loadQueueItem(queueIdx);
      }
    });

    // Pause/Resume
    gwPauseBtn.addEventListener('click', () => {
      gwPaused = !gwPaused;
      gwPauseBtn.innerHTML = gwPaused ? '▶ Resume' : '⏸ Pause';
      if (!gwPaused) {
        // Adjust start time to account for pause
        gwStartTime = Date.now() - (gwElapsedSeconds * 1000);
      }
    });

    // Stop workout
    gwStopBtn.addEventListener('click', () => {
      if (confirm('Stop this workout? Your progress will be saved.')) {
        finishWorkout();
      }
    });

    // Finish btn
    gwFinishBtn.addEventListener('click', () => {
      stopGuidedWorkout();
    });

    function finishWorkout() {
      // Show complete overlay
      gwRestOverlay.style.display = 'none';
      gwCompleteOverlay.style.display = 'flex';

      clearInterval(gwTimerInterval);
      clearInterval(gwRestInterval);
      if (gwAnimFrame) cancelAnimationFrame(gwAnimFrame);

      // Calculate summary
      const totalReps = exerciseResults.reduce((sum, r) => sum + r.reps, 0);
      const completedSets = exerciseResults.filter(r => r.reps > 0).length;
      const avgForm = exerciseResults.filter(r => r.formScore > 0).length > 0
        ? Math.round(exerciseResults.filter(r => r.formScore > 0).reduce((s, r) => s + r.formScore, 0) / exerciseResults.filter(r => r.formScore > 0).length)
        : 0;
      const totalMin = Math.floor(gwElapsedSeconds / 60);
      const totalSec = gwElapsedSeconds % 60;

      gwSummaryGrid.innerHTML = `
        <div class="gw-summary-item">
          <div class="gw-summary-label">Total Reps</div>
          <div class="gw-summary-value">${totalReps}</div>
        </div>
        <div class="gw-summary-item">
          <div class="gw-summary-label">Sets Done</div>
          <div class="gw-summary-value">${completedSets}</div>
        </div>
        <div class="gw-summary-item">
          <div class="gw-summary-label">Avg Form</div>
          <div class="gw-summary-value">${avgForm}%</div>
        </div>
        <div class="gw-summary-item">
          <div class="gw-summary-label">Duration</div>
          <div class="gw-summary-value">${totalMin}:${totalSec.toString().padStart(2, '0')}</div>
        </div>
      `;

      // Save to history
      saveWpHistory({
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        exercises: plan.exercises.length,
        sets: completedSets,
        reps: totalReps,
        avgForm: avgForm,
        duration: `${totalMin}:${totalSec.toString().padStart(2, '0')}`,
        goal: plan.goal
      });
    }
  }

  function stopGuidedWorkout() {
    guidedWorkoutActive = false;
    gwPaused = false;

    clearInterval(gwTimerInterval);
    clearInterval(gwRestInterval);
    if (gwAnimFrame) cancelAnimationFrame(gwAnimFrame);

    // Stop camera
    if (gwStream) {
      gwStream.getTracks().forEach(t => t.stop());
      gwStream = null;
    }
    gwWebcam.srcObject = null;

    // Hide overlay
    gwOverlay.style.display = 'none';
    gwRestOverlay.style.display = 'none';
    gwCompleteOverlay.style.display = 'none';

    // Reset pause button
    gwPauseBtn.innerHTML = '⏸ Pause';
  }

  // ========== WORKOUT HISTORY ==========
  function saveWpHistory(entry) {
    const history = JSON.parse(localStorage.getItem('fitai_wp_history') || '[]');
    history.unshift(entry);
    localStorage.setItem('fitai_wp_history', JSON.stringify(history.slice(0, 30)));
    renderWpHistory();
  }

  function renderWpHistory() {
    const history = JSON.parse(localStorage.getItem('fitai_wp_history') || '[]');
    if (history.length === 0) {
      wpHistoryLog.innerHTML = '<p style="font-size: 0.8rem; color: var(--text-muted); text-align: center; padding: 1rem;">No workouts completed yet. Generate a plan and start training!</p>';
      return;
    }

    wpHistoryLog.innerHTML = history.map(entry => `
      <div class="verify-log-item">
        <span class="verify-log-time">${entry.date} ${entry.time}</span>
        <span class="verify-log-meal">${entry.exercises} exercises • ${entry.sets} sets • ${entry.reps} reps</span>
        <span class="verify-log-status log-${entry.avgForm > 80 ? 'compliant' : entry.avgForm > 50 ? 'partial' : 'non-compliant'}">${entry.avgForm}% form • ${entry.duration}</span>
      </div>
    `).join('');
  }

  if (clearWpHistoryBtn) {
    clearWpHistoryBtn.addEventListener('click', () => {
      localStorage.removeItem('fitai_wp_history');
      renderWpHistory();
    });
  }
}


