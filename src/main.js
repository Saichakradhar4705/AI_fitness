import './style.css';
import { PoseDetector } from './pose-detector';
import { UIManager } from './ui';
import { 
  BicepCurlAnalyzer, 
  SquatAnalyzer, 
  PushupAnalyzer, 
  PlankAnalyzer,
  DeadliftAnalyzer,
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
  deadlift: new DeadliftAnalyzer()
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
  const savedModel = localStorage.getItem("profile_chat_model") || "meta/llama-3.1-8b-instruct";
  if (modelSelect) modelSelect.value = savedModel;

  const saveModelSetting = () => {
    if (modelSelect) {
      localStorage.setItem("profile_chat_model", modelSelect.value);
      ui.logTerminal(`AI Coach model updated: ${modelSelect.value === "meta/llama-3.1-8b-instruct" ? "Llama 3.1 8B (Fast)" : "Llama 3.1 70B (Detailed)"}`, "info");
    }
  };
  if (modelSelect) modelSelect.addEventListener("change", saveModelSetting);

  // Constants for API call
  const apiKey = import.meta.env.VITE_NVIDIA_API_KEY || "";

  // Conversation history array
  let chatHistory = [];

  // Initialize/update system instruction prompt with height/weight
  const updateSystemPrompt = () => {
    const height = profileHeightInput ? profileHeightInput.value : "175";
    const weight = profileWeightInput ? profileWeightInput.value : "70";
    
    // Get the currently active exercise name from the dashboard
    const activeExName = (typeof analyzers !== 'undefined' && analyzers[activeExercise]) ? analyzers[activeExercise].name : "Bicep Curl";

    const systemPromptContent = `You are FitAI Coach, an expert fitness trainer and sports nutritionist.
The user's current physical profile is: Height: ${height} cm, Weight: ${weight} kg.
The user's currently selected active workout on the dashboard is: ${activeExName}.
You MUST customize all exercise recommendations, workout routines, calorie calculations, and meal plans specifically to this profile.
You should prioritize this selected workout and only provide workout plans or instructions matching this selected exercise. Do not show or recommend other previous or unrelated workouts; the client should only perform the selected workout plan (${activeExName}).
You ONLY answer questions related to workouts, exercise form, fitness routines, diet plans, recipes, and sports nutrition. If the user asks about any other topic (such as general knowledge, coding, math, history, general chat, programming, jokes, etc.), you must politely decline to answer and state that you are only qualified to help with fitness, workouts, and diet. Keep your answers concise, structured, practical, and highly encouraging. Format your responses using HTML tags (like <h3>, <strong>, <ul>, and <li>) instead of markdown symbols so they render beautifully in the UI.`;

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
      const selectedModel = modelSelect ? modelSelect.value : "meta/llama-3.1-8b-instruct";
      
      const response = await fetch("/api-nvidia/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: chatHistory,
          temperature: 0.3,
          max_tokens: 1000,
          stream: true // Enable streaming!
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
              <h3>Welcome to the FitAI Chat Assistant! 🏋️🥗</h3>
              I am your dedicated AI fitness trainer and sports nutritionist. I can help you with:
              <ul>
                <li>Customized workout splits and routines</li>
                <li>Dietary planning, calorie budgets, and meal recipes</li>
                <li>Exercise execution and form alignment tips</li>
              </ul>
              <strong>Note:</strong> I am strictly configured to only discuss fitness, exercise, and nutrition.
              <br><br>
              How can I help you today?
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



