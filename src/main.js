import './style.css';
import { PoseDetector } from './pose-detector';
import { UIManager } from './ui';
import { 
  BicepCurlAnalyzer, 
  SquatAnalyzer, 
  PushupAnalyzer, 
  PlankAnalyzer,
  DeadliftAnalyzer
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

// AI Diet & Workout Plan Generator Logic
function setupPlanner() {
  const plannerForm = document.getElementById("plan-generation-form");
  const demoToggle = document.getElementById("demo-mode-toggle");
  const apiKeyInput = document.getElementById("api-key-input");
  
  // Load saved configuration from localStorage
  const savedKey = localStorage.getItem("nvapi_key") || "";
  if (savedKey) {
    apiKeyInput.value = savedKey;
  }
  const savedModel = localStorage.getItem("nvapi_model") || "meta/llama-3.1-70b-instruct";
  document.getElementById("api-model-select").value = savedModel;
  
  const savedDemoMode = localStorage.getItem("nvapi_demo_mode");
  if (savedDemoMode !== null) {
    demoToggle.checked = savedDemoMode === "true";
  }

  // Load plan history list
  renderSavedPlans();

  plannerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    
    const isDemoMode = demoToggle.checked;
    const apiKey = apiKeyInput.value.trim();
    const model = document.getElementById("api-model-select").value;

    // Save configurations
    localStorage.setItem("nvapi_key", apiKey);
    localStorage.setItem("nvapi_model", model);
    localStorage.setItem("nvapi_demo_mode", isDemoMode);

    if (!isDemoMode && !apiKey) {
      alert("Please enter your NVIDIA API Key or enable Demo Mode to proceed.");
      return;
    }

    // Collect profile data
    const profile = {
      gender: document.getElementById("profile-gender").value,
      age: parseInt(document.getElementById("profile-age").value),
      weight: parseFloat(document.getElementById("profile-weight").value),
      height: parseFloat(document.getElementById("profile-height").value),
      goal: document.getElementById("profile-goal").value,
      activity: document.getElementById("profile-activity").value,
      frequency: document.getElementById("profile-frequency").value,
      equipment: document.getElementById("profile-equipment").value,
      diet: document.getElementById("profile-diet").value,
      allergies: document.getElementById("profile-allergies").value.trim() || "None"
    };

    // Show loading card
    document.getElementById("planner-empty-state").style.display = "none";
    document.getElementById("planner-output-card").style.display = "none";
    const loadingCard = document.getElementById("planner-loading-card");
    const loadingStatus = document.getElementById("planner-loading-status");
    loadingCard.style.display = "flex";

    // Dynamic loading updates
    const stages = [
      "Analyzing physical profile...",
      "Calibrating daily energy expenditure (TDEE)...",
      "Drafting custom workout splits...",
      "Formulating nutrient macros...",
      "Optimizing meal schedule...",
      "Polishing final custom plan..."
    ];
    let stageIdx = 0;
    loadingStatus.textContent = stages[0];
    const stageInterval = setInterval(() => {
      stageIdx = (stageIdx + 1) % stages.length;
      loadingStatus.textContent = stages[stageIdx];
    }, 1200);

    try {
      let result;
      if (isDemoMode) {
        result = await generateDemoPlan(profile);
      } else {
        result = await fetchNvidiaPlan(profile, apiKey, model);
      }

      clearInterval(stageInterval);
      loadingCard.style.display = "none";
      displayPlan(profile, result);

    } catch (err) {
      clearInterval(stageInterval);
      loadingCard.style.display = "none";
      document.getElementById("planner-empty-state").style.display = "flex";
      alert(`Failed to generate plan: ${err.message}`);
      ui.logTerminal(`Plan Generation Error: ${err.message}`, "error");
    }
  });

  // Action: Save Plan
  document.getElementById("save-plan-btn").addEventListener("click", () => {
    const activePlan = window.currentGeneratedPlan;
    if (!activePlan) return;

    savePlanToHistory(activePlan);
  });

  // Action: Copy Plan Text
  document.getElementById("copy-plan-btn").addEventListener("click", () => {
    const activePlan = window.currentGeneratedPlan;
    if (!activePlan) return;

    const fullText = `GOAL: ${activePlan.goal}\n\n--- WORKOUT SPLIT ---\n${activePlan.workoutRaw}\n\n--- DIET PLAN ---\n${activePlan.dietRaw}`;
    navigator.clipboard.writeText(fullText).then(() => {
      alert("Plan copied to clipboard!");
    }).catch(err => {
      console.error("Copy failed:", err);
    });
  });
}

// Query NVIDIA integrate NIM API
async function fetchNvidiaPlan(profile, apiKey, model) {
  const userPrompt = `Generate a fully customized diet and workout plan based on this user profile:
- Gender: ${profile.gender}
- Age: ${profile.age} years old
- Weight: ${profile.weight} kg
- Height: ${profile.height} cm
- Primary Goal: ${profile.goal}
- Activity Level: ${profile.activity}
- Workout Frequency: ${profile.frequency}
- Equipment Available: ${profile.equipment}
- Dietary Preference: ${profile.diet}
- Allergies/Restrictions: ${profile.allergies}

Please provide the plan divided strictly into two separate parts using the special delimiters [WORKOUT_PLAN_START], [WORKOUT_PLAN_END], [DIET_PLAN_START], and [DIET_PLAN_END].

Inside [WORKOUT_PLAN_START] and [WORKOUT_PLAN_END], generate a daily workout program matching the equipment and frequency. Use HTML tags (like <h3> for days/sections, <strong>, and <ul>/<li> for lists of exercises, sets, and reps) to structure it beautifully without using any markdown symbols.

Inside [DIET_PLAN_START] and [DIET_PLAN_END], generate a nutritional plan. Calculate their estimated TDEE and target calories/macros. Provide a meal split (Breakfast, Lunch, Dinner, Snacks) with calories and macros for each meal matching their dietary preference and avoiding any allergies. Use HTML tags (<h3>, <strong>, <ul>, <li>) to structure it beautifully without using any markdown symbols.`;

  const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: model,
      messages: [
        {
          role: "system",
          content: "You are an expert fitness coach and sports nutritionist. You generate highly detailed, personalized workout routines and meal plans. You always output responses that strictly use HTML elements for formatting and include the required delimiters: [WORKOUT_PLAN_START], [WORKOUT_PLAN_END], [DIET_PLAN_START], and [DIET_PLAN_END]."
        },
        {
          role: "user",
          content: userPrompt
        }
      ],
      temperature: 0.2,
      max_tokens: 1500
    })
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error?.message || `API error (${response.status})`);
  }

  const data = await response.json();
  const text = data.choices[0]?.message?.content || "";

  // Extract sections using regex
  const workoutMatch = text.match(/\[WORKOUT_PLAN_START\]([\s\S]*?)\[WORKOUT_PLAN_END\]/);
  const dietMatch = text.match(/\[DIET_PLAN_START\]([\s\S]*?)\[DIET_PLAN_END\]/);

  if (!workoutMatch || !dietMatch) {
    console.warn("Could not find delimiters in Nvidia response, using fallback parsing.");
    return fallbackParseResponse(text);
  }

  return {
    workoutHtml: workoutMatch[1].trim(),
    dietHtml: dietMatch[1].trim(),
    workoutRaw: workoutMatch[1].replace(/<[^>]*>/g, '').trim(),
    dietRaw: dietMatch[1].replace(/<[^>]*>/g, '').trim()
  };
}

function fallbackParseResponse(text) {
  const halfLength = Math.floor(text.length / 2);
  const cleanHtml = text
    .replace(/\n/g, '<br>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>');
  
  return {
    workoutHtml: `<h3>Workout Plan</h3><p>${cleanHtml.substring(0, halfLength)}</p>`,
    dietHtml: `<h3>Diet Plan</h3><p>${cleanHtml.substring(halfLength)}</p>`,
    workoutRaw: text.substring(0, halfLength),
    dietRaw: text.substring(halfLength)
  };
}

// Local Customized Plan Generator (Demo Mode fallback)
async function generateDemoPlan(profile) {
  // Simulate delay for realism
  await new Promise(resolve => setTimeout(resolve, 2200));

  // TDEE calculation (Mifflin-St Jeor)
  let bmr = 10 * profile.weight + 6.25 * profile.height - 5 * profile.age;
  if (profile.gender === "Male") bmr += 5;
  else if (profile.gender === "Female") bmr -= 161;
  
  let multiplier = 1.2;
  if (profile.activity === "Lightly Active") multiplier = 1.375;
  else if (profile.activity === "Moderately Active") multiplier = 1.55;
  else if (profile.activity === "Very Active") multiplier = 1.725;

  const tdee = Math.round(bmr * multiplier);

  // Target calories based on goal
  let targetCalories = tdee;
  if (profile.goal === "Fat Loss") {
    targetCalories = tdee - 500;
  } else if (profile.goal === "Muscle Gain") {
    targetCalories = tdee + 300;
  } else if (profile.goal === "Strength") {
    targetCalories = tdee + 150;
  }

  // Calculate macros
  let pRatio = 0.3, cRatio = 0.4, fRatio = 0.3;
  if (profile.diet === "Keto (Low-carb)") {
    pRatio = 0.25; cRatio = 0.05; fRatio = 0.7;
  } else if (profile.diet === "High Protein") {
    pRatio = 0.4; cRatio = 0.35; fRatio = 0.25;
  }

  const pGrams = Math.round((targetCalories * pRatio) / 4);
  const cGrams = Math.round((targetCalories * cRatio) / 4);
  const fGrams = Math.round((targetCalories * fRatio) / 9);

  let workoutHtml = "";
  if (profile.equipment === "Bodyweight Only") {
    workoutHtml = `
      <h3>Bodyweight / Calisthenics Program</h3>
      <p>Rest 60-90s between sets. Focus on form control and core engagement.</p>
      
      <h3>Day 1: Upper Body Push & Pull</h3>
      <ul>
        <li><strong>Decline Push-ups</strong>: 3 sets x 10-15 reps (Chest focus)</li>
        <li><strong>Inverted Bodyweight Rows</strong>: 3 sets x 8-12 reps (Lats focus)</li>
        <li><strong>Pike Push-ups</strong>: 3 sets x 8-10 reps (Shoulders focus)</li>
        <li><strong>Pull-ups / Chin-ups</strong>: 3 sets x Max reps (Upper back & biceps)</li>
        <li><strong>Plank Hold</strong>: 3 sets x 45-60 seconds (Core stability)</li>
      </ul>

      <h3>Day 2: Lower Body & Core</h3>
      <ul>
        <li><strong>Bodyweight Squats</strong>: 4 sets x 15-20 reps (Quadriceps & glutes)</li>
        <li><strong>Single-Leg Romanian Deadlifts</strong>: 3 sets x 10-12 reps/side (Hamstrings)</li>
        <li><strong>Walking Lunges</strong>: 3 sets x 12 reps/side (Quads & balance)</li>
        <li><strong>Calf Raises (on step)</strong>: 3 sets x 15-20 reps (Calves)</li>
        <li><strong>Bicycle Crunches</strong>: 3 sets x 15-20 reps (Abs)</li>
      </ul>

      <h3>Day 3: Full Body Conditioning</h3>
      <ul>
        <li><strong>Burpees</strong>: 3 sets x 10 reps (Cardio & power)</li>
        <li><strong>Glute Bridges</strong>: 3 sets x 15 reps (Glutes & lower back)</li>
        <li><strong>Diamond Push-ups</strong>: 3 sets x 8-12 reps (Triceps & inner chest)</li>
        <li><strong>Superman Holds</strong>: 3 sets x 30 seconds (Lower back)</li>
        <li><strong>Mountain Climbers</strong>: 3 sets x 40 seconds (Conditioning)</li>
      </ul>
    `;
  } else if (profile.equipment === "Dumbbells Only") {
    workoutHtml = `
      <h3>Dumbbell-Only Training Guide</h3>
      <p>Maximize mechanical tension using dumbbells. Rest 90 seconds between sets.</p>

      <h3>Day 1: Push Day (Chest, Shoulders, Triceps)</h3>
      <ul>
        <li><strong>Dumbbell Flat Press</strong>: 4 sets x 8-12 reps (Chest hypertrophy)</li>
        <li><strong>Dumbbell Overhead Press</strong>: 3 sets x 10-12 reps (Shoulders)</li>
        <li><strong>Dumbbell Incline Flyes</strong>: 3 sets x 12 reps (Upper chest)</li>
        <li><strong>Dumbbell Lateral Raises</strong>: 3 sets x 12-15 reps (Lateral delts)</li>
        <li><strong>Overhead Dumbbell Extension</strong>: 3 sets x 10-12 reps (Triceps)</li>
      </ul>

      <h3>Day 2: Pull Day (Back, Biceps, Rear Delts)</h3>
      <ul>
        <li><strong>Dumbbell Bent-over Rows</strong>: 4 sets x 8-12 reps (Upper back thickness)</li>
        <li><strong>One-arm Dumbbell Rows</strong>: 3 sets x 10 reps/side (Lats focus)</li>
        <li><strong>Dumbbell Bicep Curls</strong>: 3 sets x 12 reps (Biceps brachii)</li>
        <li><strong>Dumbbell Hammer Curls</strong>: 3 sets x 10-12 reps (Brachialis)</li>
        <li><strong>Dumbbell Rear Delt Flyes</strong>: 3 sets x 12-15 reps (Rear delts)</li>
      </ul>

      <h3>Day 3: Legs & Core</h3>
      <ul>
        <li><strong>Goblet Squats</strong>: 4 sets x 10-12 reps (Quads & core)</li>
        <li><strong>Dumbbell Romanian Deadlifts</strong>: 4 sets x 8-12 reps (Hamstrings & glutes)</li>
        <li><strong>Dumbbell Bulgarian Split Squats</strong>: 3 sets x 8-10 reps/side (Quads & glutes)</li>
        <li><strong>Standing Calf Raises</strong>: 3 sets x 15 reps (Calves)</li>
        <li><strong>Russian Twists (weighted)</strong>: 3 sets x 20 reps (Core rotators)</li>
      </ul>
    `;
  } else {
    // Full Gym
    workoutHtml = `
      <h3>Barbell & Machine Strength Program</h3>
      <p>Focus on compound movement efficiency. Rest 2-3 minutes on heavy compounds.</p>

      <h3>Day 1: Push Workout</h3>
      <ul>
        <li><strong>Barbell Bench Press</strong>: 4 sets x 6-8 reps (Chest power)</li>
        <li><strong>Seated Dumbbell Shoulder Press</strong>: 3 sets x 8-10 reps (Front Delts)</li>
        <li><strong>Incline Cable Flyes</strong>: 3 sets x 12 reps (Chest squeeze)</li>
        <li><strong>Cable Lateral Raises</strong>: 3 sets x 12-15 reps (Side Delts)</li>
        <li><strong>Triceps Pushdowns (Rope)</strong>: 3 sets x 10-12 reps (Triceps)</li>
      </ul>

      <h3>Day 2: Pull Workout</h3>
      <ul>
        <li><strong>Barbell Deadlift</strong>: 3 sets x 5 reps (Posterior chain strength)</li>
        <li><strong>Lat Pulldowns (Wide Grip)</strong>: 3 sets x 8-12 reps (Upper back width)</li>
        <li><strong>Seated Cable Rows</strong>: 3 sets x 10 reps (Mid-back thickness)</li>
        <li><strong>Barbell Bicep Curls</strong>: 3 sets x 10 reps (Bicep hypertrophy)</li>
        <li><strong>Face Pulls</strong>: 3 sets x 15 reps (Rear delts & rotator cuff)</li>
      </ul>

      <h3>Day 3: Legs & Core</h3>
      <ul>
        <li><strong>Barbell Back Squats</strong>: 4 sets x 6-8 reps (Quads & glutes)</li>
        <li><strong>Leg Press</strong>: 3 sets x 10-12 reps (Quad volume)</li>
        <li><strong>Lying Leg Curls</strong>: 3 sets x 10-12 reps (Hamstring isolation)</li>
        <li><strong>Standing Calf Raises</strong>: 4 sets x 12 reps (Calf strength)</li>
        <li><strong>Hanging Leg Raises</strong>: 3 sets x 12-15 reps (Lower abs)</li>
      </ul>
    `;
  }

  const dietHtml = `
    <h3>Daily Calorie & Macro Budget</h3>
    <ul>
      <li><strong>Total Calories</strong>: ${targetCalories} kcal / day</li>
      <li><strong>Protein Target</strong>: ${pGrams}g (${Math.round(pRatio * 100)}%)</li>
      <li><strong>Carbohydrate Target</strong>: ${cGrams}g (${Math.round(cRatio * 100)}%)</li>
      <li><strong>Fat Target</strong>: ${fGrams}g (${Math.round(fRatio * 100)}%)</li>
    </ul>

    <h3>Meal Plan Breakdown (${profile.diet})</h3>
    <p><em>Exclusions: ${profile.allergies}</em></p>
    
    <h3>Breakfast (approx. 25% of calories)</h3>
    <ul>
      <li><strong>Balanced Option</strong>: 3 Scrambled Eggs + 2 slices of whole wheat toast + 1 banana.</li>
      <li><strong>Keto Option</strong>: 3 Scrambled Eggs cooked in butter + 2 slices of bacon + half an avocado.</li>
      <li><strong>Vegan/Veg Option</strong>: Tofu scramble with spinach, cherry tomatoes + 1/2 avocado on sourdough.</li>
    </ul>

    <h3>Lunch (approx. 35% of calories)</h3>
    <ul>
      <li><strong>Balanced Option</strong>: 150g Grilled Chicken breast + 1 cup brown rice + steamed broccoli with olive oil.</li>
      <li><strong>Keto Option</strong>: 150g Baked Salmon + sautéed asparagus in garlic butter + large leafy green salad with olive oil dressing.</li>
      <li><strong>Vegan Option</strong>: Lentil and chickpea curry served over quinoa with a side of mixed greens.</li>
    </ul>

    <h3>Dinner (approx. 30% of calories)</h3>
    <ul>
      <li><strong>Balanced Option</strong>: 150g Lean Sirloin steak + 1 baked sweet potato + grilled zucchini.</li>
      <li><strong>Keto Option</strong>: Grilled Ribeye steak + cauliflower mash with butter and cheese.</li>
      <li><strong>Vegan Option</strong>: Pan-seared Tempeh + stir-fried mixed vegetables in sesame-ginger sauce + wild rice.</li>
    </ul>

    <h3>Snacks & Post-Workout (approx. 10% of calories)</h3>
    <ul>
      <li>Whey or Soy Protein Shake (1 scoop) blended with water or almond milk.</li>
      <li>One handful of mixed raw nuts (almonds/walnuts).</li>
    </ul>
  `;

  return {
    workoutHtml: workoutHtml,
    dietHtml: dietHtml,
    workoutRaw: workoutHtml.replace(/<[^>]*>/g, '').trim(),
    dietRaw: dietHtml.replace(/<[^>]*>/g, '').trim()
  };
}

// Display generated plan in UI columns
function displayPlan(profile, planData) {
  window.currentGeneratedPlan = {
    id: Date.now(),
    date: new Date().toLocaleDateString(),
    goal: profile.goal.toUpperCase(),
    workoutHtml: planData.workoutHtml,
    dietHtml: planData.dietHtml,
    workoutRaw: planData.workoutRaw,
    dietRaw: planData.dietRaw
  };

  document.getElementById("generated-plan-title").textContent = `Plan for ${profile.gender}, ${profile.age} yrs`;
  document.getElementById("generated-plan-meta").textContent = `Goal: ${profile.goal} (${profile.weight}kg, ${profile.height}cm)`;
  
  document.getElementById("workout-plan-content").innerHTML = planData.workoutHtml;
  document.getElementById("diet-plan-content").innerHTML = planData.dietHtml;

  document.getElementById("planner-output-card").style.display = "block";
}

// Save Plan to history
function savePlanToHistory(plan) {
  try {
    const history = JSON.parse(localStorage.getItem("ai_plan_history") || "[]");
    
    if (history.some(p => p.id === plan.id)) {
      alert("Plan is already saved in history!");
      return;
    }

    history.unshift(plan);
    localStorage.setItem("ai_plan_history", JSON.stringify(history.slice(0, 10)));
    
    renderSavedPlans();
    alert("Plan successfully saved to history!");
  } catch (e) {
    console.error("Local storage plan save error:", e);
  }
}

// Render Saved Plans from LocalStorage
function renderSavedPlans() {
  const container = document.getElementById("saved-plans-list");
  if (!container) return;

  try {
    const history = JSON.parse(localStorage.getItem("ai_plan_history") || "[]");
    
    if (history.length === 0) {
      container.innerHTML = `<div class="empty-history-text" style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 1.5rem 0;">No saved plans yet.</div>`;
      return;
    }

    container.innerHTML = history.map(plan => `
      <div class="saved-plan-item" data-id="${plan.id}">
        <div class="saved-plan-info">
          <div class="saved-plan-title-text">${plan.date} - ${plan.goal}</div>
          <div class="saved-plan-meta-text">Click to load routine & diet targets</div>
        </div>
        <button class="delete-plan-btn" data-id="${plan.id}" title="Delete Plan">
          🗑️
        </button>
      </div>
    `).join("");

    // Setup reload triggers
    container.querySelectorAll(".saved-plan-item").forEach(item => {
      item.addEventListener("click", (e) => {
        if (e.target.classList.contains("delete-plan-btn") || e.target.parentElement.classList.contains("delete-plan-btn")) {
          return;
        }

        const id = parseInt(item.dataset.id);
        const plan = history.find(p => p.id === id);
        if (plan) {
          window.currentGeneratedPlan = plan;
          
          document.getElementById("generated-plan-title").textContent = `Saved Plan (${plan.date})`;
          document.getElementById("generated-plan-meta").textContent = `Goal: ${plan.goal}`;
          document.getElementById("workout-plan-content").innerHTML = plan.workoutHtml;
          document.getElementById("diet-plan-content").innerHTML = plan.dietHtml;

          document.getElementById("planner-empty-state").style.display = "none";
          document.getElementById("planner-output-card").style.display = "block";
          
          document.getElementById("planner-output-card").scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Setup delete triggers
    container.querySelectorAll(".delete-plan-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (confirm("Are you sure you want to delete this saved plan?")) {
          const id = parseInt(btn.dataset.id);
          deletePlanFromHistory(id);
        }
      });
    });

  } catch (e) {
    container.innerHTML = `<div class="empty-history-text" style="color: #ef4444;">Failed to load saved plan history.</div>`;
  }
}

function deletePlanFromHistory(id) {
  try {
    let history = JSON.parse(localStorage.getItem("ai_plan_history") || "[]");
    history = history.filter(p => p.id !== id);
    localStorage.setItem("ai_plan_history", JSON.stringify(history));
    renderSavedPlans();
  } catch (e) {
    console.error("Delete plan error:", e);
  }
}



