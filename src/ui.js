// Core connections to draw the skeleton
const POSE_CONNECTIONS = [
  // Torso
  [11, 12], [11, 23], [12, 24], [23, 24],
  // Left Arm
  [11, 13], [13, 15],
  // Right Arm
  [12, 14], [14, 16],
  // Left Leg
  [23, 25], [25, 27],
  // Right Leg
  [24, 26], [26, 28]
];

export class UIManager {
  constructor() {
    this.speechThrottleTime = 3500; // Speak at most once every 3.5s
    this.lastSpokenTime = 0;
    this.lastSpokenRep = 0;
    this.synth = window.speechSynthesis;
    this.terminalHistory = [];
  }

  /**
   * Speak a text message with throttling
   * @param {string} text - Message to say
   * @param {boolean} force - Force play, bypassing throttle (useful for rep counts)
   */
  speak(text, force = false) {
    if (!this.synth) return;
    
    const now = performance.now();
    if (force || (now - this.lastSpokenTime > this.speechThrottleTime)) {
      // Cancel previous utterances to avoid queuing delay
      this.synth.cancel();
      
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      this.synth.speak(utterance);
      this.lastSpokenTime = now;
    }
  }

  /**
   * Draw MediaPipe skeleton onto overlay canvas
   */
  drawSkeleton(ctx, landmarks, highlightJoints = [], isCorrect = true) {
    if (!landmarks || landmarks.length === 0) return;

    const width = ctx.canvas.width;
    const height = ctx.canvas.height;

    // Draw connection lines
    ctx.lineWidth = 4;
    ctx.shadowBlur = 4;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';

    for (const [startIdx, endIdx] of POSE_CONNECTIONS) {
      const p1 = landmarks[startIdx];
      const p2 = landmarks[endIdx];

      // Only draw if both points have high visibility
      if (p1 && p2 && p1.visibility > 0.5 && p2.visibility > 0.5) {
        const x1 = p1.x * width;
        const y1 = p1.y * height;
        const x2 = p2.x * width;
        const y2 = p2.y * height;

        // Check if this connection includes a highlighted joint (violating form)
        const isHighlighted = highlightJoints.includes(startIdx) || highlightJoints.includes(endIdx);

        // Gradient for connections
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        if (isHighlighted) {
          grad.addColorStop(0, '#9B1C1C'); // Crimson Red
          grad.addColorStop(1, '#ef4444');
        } else if (!isCorrect) {
          grad.addColorStop(0, '#F59E0B'); // Warning Amber
          grad.addColorStop(1, '#D4AF37');
        } else {
          grad.addColorStop(0, '#D4AF37'); // Gold
          grad.addColorStop(1, '#C5A880'); // Champagne
        }

        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // Draw joint nodes
    for (let i = 0; i < landmarks.length; i++) {
      // Only draw key joints to keep UI clean (shoulders, elbows, wrists, hips, knees, ankles)
      const keyJoints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
      if (!keyJoints.includes(i)) continue;

      const p = landmarks[i];
      if (p && p.visibility > 0.5) {
        const x = p.x * width;
        const y = p.y * height;

        const isHighlighted = highlightJoints.includes(i);
        
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, 2 * Math.PI);
        
        if (isHighlighted) {
          ctx.fillStyle = '#9B1C1C'; // Crimson fill
          ctx.shadowColor = '#9B1C1C';
          ctx.shadowBlur = 8;
        } else {
          ctx.fillStyle = '#F8FAFC'; // Ivory center
          ctx.shadowColor = '#D4AF37'; // Gold shadow
          ctx.shadowBlur = 6;
        }
        
        ctx.fill();
        
        // Add outer outline ring
        ctx.strokeStyle = isHighlighted ? '#ef4444' : '#D4AF37';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }

    // Reset shadow blur
    ctx.shadowBlur = 0;
  }

  /**
   * Update all DOM panels with the latest analysis data
   */
  updateDashboard(data) {
    if (!data) return;

    // 1. Rep Count Update
    const repCountEl = document.getElementById("rep-count");
    if (repCountEl) {
      const prevVal = parseInt(repCountEl.textContent);
      repCountEl.textContent = data.repCount;
      if (prevVal !== data.repCount && data.repCount > 0) {
        // Increment animation class
        repCountEl.classList.add("rep-bounce");
        setTimeout(() => repCountEl.classList.remove("rep-bounce"), 500);

        // Vocalize new rep count
        if (!data.isTimer && data.repCompleted && !data.lastRepCorrect) {
          this.speak(data.feedback, true);
        } else {
          this.speak(`${data.isTimer ? "" : "Rep"} ${data.repCount}`, true);
        }
        this.lastSpokenRep = data.repCount;

        // Log completion in terminal
        if (!data.isTimer && data.repCompleted && !data.lastRepCorrect) {
          this.logTerminal(data.feedback, "warning");
        } else {
          const sessionLabel = data.isTimer ? `Held plank for ${data.repCount}s` : `Completed Rep ${data.repCount}`;
          this.logTerminal(`${sessionLabel} (Form: ${data.formScore}%)`, "success");
        }
      }
    }

    // 2. Form Score Gauge
    const scoreValEl = document.getElementById("score-value");
    const scoreCircleEl = document.getElementById("score-circle-dash");
    if (scoreValEl) {
      scoreValEl.textContent = `${data.formScore}%`;
      if (scoreCircleEl) {
        // Dasharray formula based on SVG radius 40 (circumference = 2 * PI * 40 = 251.2)
        const offset = 251.2 - (data.formScore / 100) * 251.2;
        scoreCircleEl.style.strokeDashoffset = offset;

        // Dynamic coloring of gauge
        if (data.formScore > 80) {
          scoreCircleEl.style.stroke = "url(#gold-bronze-grad)";
        } else if (data.formScore > 50) {
          scoreCircleEl.style.stroke = "#f59e0b"; // Warning orange
        } else {
          scoreCircleEl.style.stroke = "#9B1C1C"; // Crimson red
        }
      }
    }

    // 3. Dynamic Angle Bar & Value
    const angleLabelEl = document.getElementById("angle-label");
    const angleValEl = document.getElementById("angle-value");
    const angleProgressEl = document.getElementById("angle-progress-fill");
    
    if (angleLabelEl) angleLabelEl.textContent = data.metricLabel || "Joint Angle";
    if (angleValEl) angleValEl.textContent = data.metricValue || "0°";
    if (angleProgressEl) {
      angleProgressEl.style.width = `${data.metricPercent || 0}%`;
      // Update color based on correctness
      if (data.isCorrectForm) {
        angleProgressEl.style.background = "linear-gradient(90deg, #C5A880, #D4AF37)";
      } else {
        angleProgressEl.style.background = "linear-gradient(90deg, #F59E0B, #9B1C1C)";
      }
    }

    // 4. Action Overlay HUD
    const hudFeedbackEl = document.getElementById("hud-feedback");
    if (hudFeedbackEl) {
      hudFeedbackEl.textContent = data.feedback;
      if (data.isCorrectForm) {
        hudFeedbackEl.className = "hud-correct";
      } else {
        hudFeedbackEl.className = "hud-warning";
      }
    }

    // 5. Throttled audio correction voice cues
    if (!data.isCorrectForm && data.feedback !== "Position your body in the frame." && !data.repCompleted) {
      this.speak(data.feedback);
    }
  }

  /**
   * Log message to scrolling terminal
   */
  logTerminal(message, type = "info") {
    const termEl = document.getElementById("terminal-logs");
    if (!termEl) return;

    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const logItem = document.createElement("div");
    logItem.className = `log-line log-${type}`;
    
    let icon = "⚙️";
    if (type === "success") icon = "✅";
    if (type === "warning") icon = "⚠️";
    if (type === "error") icon = "❌";

    logItem.innerHTML = `<span class="log-time">[${timestamp}]</span> <span class="log-icon">${icon}</span> <span class="log-text">${message}</span>`;
    
    termEl.appendChild(logItem);
    
    // Auto scroll to bottom
    termEl.scrollTop = termEl.scrollHeight;

    // Keep history length reasonable
    if (termEl.childElementCount > 30) {
      termEl.removeChild(termEl.firstChild);
    }
  }

  /**
   * Save completed set to local storage
   */
  saveWorkoutSession(exerciseName, reps, score) {
    if (reps === 0) return;
    
    try {
      const history = JSON.parse(localStorage.getItem("ai_fitness_history") || "[]");
      const record = {
        id: Date.now(),
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        exercise: exerciseName,
        reps: reps,
        score: score
      };
      history.unshift(record); // Add to beginning
      localStorage.setItem("ai_fitness_history", JSON.stringify(history.slice(0, 50))); // Keep last 50
      
      this.logTerminal(`Saved session: ${reps} ${exerciseName === "Plank" ? "seconds" : "reps"} with ${score}% form score!`, "info");
      this.renderHistoryTable(exerciseName);
    } catch (e) {
      console.error("Local storage save error:", e);
    }
  }

  /**
   * Render localStorage workout history to DOM table
   */
  renderHistoryTable(filterExerciseName = null) {
    const tbody = document.getElementById("history-tbody");
    if (!tbody) return;

    try {
      const history = JSON.parse(localStorage.getItem("ai_fitness_history") || "[]");
      
      let filteredHistory = history;
      if (filterExerciseName) {
        filteredHistory = history.filter(item => item.exercise === filterExerciseName);
      }

      if (filteredHistory.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="history-empty">No workouts logged for ${filterExerciseName || 'this exercise'} yet. Start exercising!</td></tr>`;
        return;
      }

      tbody.innerHTML = filteredHistory.map(item => `
        <tr>
          <td>${item.date} <span class="history-time">${item.time}</span></td>
          <td class="history-ex-cell">${item.exercise}</td>
          <td><strong>${item.reps}</strong>${item.exercise === "Plank" ? "s" : ""}</td>
          <td>
            <span class="badge ${item.score > 80 ? 'badge-high' : item.score > 50 ? 'badge-mid' : 'badge-low'}">
              ${item.score}%
            </span>
          </td>
        </tr>
      `).join("");
    } catch (e) {
      tbody.innerHTML = `<tr><td colspan="4" class="history-empty">Failed to load history.</td></tr>`;
    }
  }

  clearHistory(exerciseName = null) {
    localStorage.removeItem("ai_fitness_history");
    this.renderHistoryTable(exerciseName);
    this.logTerminal("Cleared workout history.", "error");
  }

  /**
   * Update the workout activity status UI
   * @param {string} status - 'inactive', 'no-person', 'idle', 'active'
   */
  updateWorkoutStatus(status) {
    const statusEl = document.getElementById("workout-status");
    if (!statusEl) return;

    let text = "Inactive";
    let color = "var(--text-muted)";
    let shadow = "none";

    switch(status) {
      case "inactive":
        text = "Inactive";
        color = "var(--text-muted)";
        break;
      case "no-person":
        text = "No Person";
        color = "var(--danger)";
        shadow = "0 0 12px rgba(155, 28, 28, 0.55)";
        break;
      case "idle":
        text = "Idle / Rest";
        color = "var(--warning)";
        shadow = "0 0 12px rgba(245, 158, 11, 0.55)";
        break;
      case "active":
        text = "Active";
        color = "var(--success)";
        shadow = "0 0 15px rgba(16, 185, 129, 0.7)";
        break;
    }

    statusEl.textContent = text;
    statusEl.style.color = color;
    statusEl.style.textShadow = shadow;
  }
}
