/**
 * Calculates the 2D angle between three landmarks where b is the vertex.
 * Coordinates are normalized [0, 1] relative to image width/height.
 */
export function calculateAngle(a, b, c) {
  if (!a || !b || !c) return 0;
  
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) {
    angle = 360.0 - angle;
  }
  return angle;
}

/**
 * Calculates the angle of a segment (a -> b) relative to the vertical gravity vector [0, 1].
 */
export function calculateVerticalAngle(a, b) {
  if (!a || !b) return 0;
  // dy represents vertical displacement, dx represents horizontal
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const radians = Math.atan2(dy, dx);
  let angle = (radians * 180.0) / Math.PI;
  // Calculate angle relative to vertical down line (90 degrees)
  let devFromVertical = Math.abs(angle - 90);
  if (devFromVertical > 90) {
    devFromVertical = 180 - devFromVertical;
  }
  return devFromVertical;
}

/**
 * Checks landmark visibility.
 */
export function areLandmarksVisible(landmarks, indices, threshold = 0.5) {
  return indices.every(idx => landmarks[idx] && landmarks[idx].visibility > threshold);
}

export class BicepCurlAnalyzer {
  constructor() {
    this.name = "Bicep Curl";
    this.repCount = 0;
    this.state = "DOWN"; // DOWN, CURLING, UP
    this.feedback = "Get ready to curl!";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings = new Set();
    this.lastFeedbackTime = 0;
  }

  reset() {
    this.repCount = 0;
    this.state = "DOWN";
    this.feedback = "Get ready to curl!";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings.clear();
  }

  analyze(landmarks) {
    // MediaPipe Pose landmarks:
    // Left: Shoulder(11), Elbow(13), Wrist(15)
    // Right: Shoulder(12), Elbow(14), Wrist(16)
    
    // Choose the side with better average visibility
    const leftVisible = areLandmarksVisible(landmarks, [11, 13, 15]);
    const rightVisible = areLandmarksVisible(landmarks, [12, 14, 16]);

    if (!leftVisible && !rightVisible) {
      this.feedback = "Position your full upper body in the frame.";
      return { 
        feedback: this.feedback, 
        repCount: this.repCount, 
        formScore: this.formScore, 
        currentAngle: 0,
        highlightJoints: []
      };
    }

    const side = (rightVisible && (!leftVisible || landmarks[14].visibility > landmarks[13].visibility)) ? "right" : "left";
    
    const shoulderIdx = side === "right" ? 12 : 11;
    const elbowIdx = side === "right" ? 14 : 13;
    const wristIdx = side === "right" ? 16 : 15;

    const shoulder = landmarks[shoulderIdx];
    const elbow = landmarks[elbowIdx];
    const wrist = landmarks[wristIdx];

    // Calculate elbow flexion angle
    const elbowAngle = calculateAngle(shoulder, elbow, wrist);
    
    // Calculate upper arm deviation from vertical
    const upperArmSwing = calculateVerticalAngle(shoulder, elbow);
    
    let isCorrectForm = true;
    let localFeedback = "Good arm position.";
    const jointsToHighlight = [];

    // Form evaluation rules
    if (upperArmSwing > 25) {
      isCorrectForm = false;
      localFeedback = "Keep your elbow locked at your side!";
      this.currentRepWarnings.add("swung_elbow");
      jointsToHighlight.push(shoulderIdx, elbowIdx);
    }

    // State machine for rep counting
    if (this.state === "DOWN") {
      if (elbowAngle < 40) {
        this.state = "UP";
        if (isCorrectForm) {
          localFeedback = "Perfect contraction! Now lower slowly.";
        }
      } else if (elbowAngle > 40 && elbowAngle < 100) {
        this.state = "CURLING";
        localFeedback = "Keep curling up...";
      }
    } else if (this.state === "CURLING") {
      if (elbowAngle < 40) {
        this.state = "UP";
        if (isCorrectForm) {
          localFeedback = "Top of the rep! Control the descent.";
        }
      }
    } else if (this.state === "UP") {
      if (elbowAngle > 140) {
        // Rep completed!
        this.state = "DOWN";
        this.repCount++;
        
        // Calculate form score for this rep
        let repScore = 100;
        if (this.currentRepWarnings.has("swung_elbow")) repScore -= 40;
        this.repScores.push(repScore);
        
        // Average form score
        const total = this.repScores.reduce((sum, score) => sum + score, 0);
        this.formScore = Math.round(total / this.repScores.length);
        
        localFeedback = `Rep ${this.repCount} complete! Form: ${repScore === 100 ? 'Excellent' : 'Watch your elbows'}`;
        this.currentRepWarnings.clear();
      }
    }

    this.feedback = localFeedback;

    return {
      feedback: this.feedback,
      repCount: this.repCount,
      formScore: this.formScore,
      currentAngle: Math.round(elbowAngle),
      highlightJoints: jointsToHighlight,
      isCorrectForm: isCorrectForm,
      metricLabel: "Elbow Angle",
      metricValue: `${Math.round(elbowAngle)}°`,
      metricPercent: Math.min(100, Math.max(0, ((180 - elbowAngle) / 140) * 100))
    };
  }
}

export class SquatAnalyzer {
  constructor() {
    this.name = "Squat";
    this.repCount = 0;
    this.state = "STAND"; // STAND, SQUATTING, BOTTOM
    this.feedback = "Get ready to squat!";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings = new Set();
    this.reachedDepth = false;
  }

  reset() {
    this.repCount = 0;
    this.state = "STAND";
    this.feedback = "Get ready to squat!";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings.clear();
    this.reachedDepth = false;
  }

  analyze(landmarks) {
    // Squat joints:
    // Left side: Shoulder(11), Hip(23), Knee(25), Ankle(27)
    // Right side: Shoulder(12), Hip(24), Knee(26), Ankle(28)
    
    const leftVisible = areLandmarksVisible(landmarks, [11, 23, 25, 27]);
    const rightVisible = areLandmarksVisible(landmarks, [12, 24, 26, 28]);

    if (!leftVisible && !rightVisible) {
      this.feedback = "Position your full body in the frame.";
      return { 
        feedback: this.feedback, 
        repCount: this.repCount, 
        formScore: this.formScore, 
        currentAngle: 0,
        highlightJoints: []
      };
    }

    const side = (rightVisible && (!leftVisible || landmarks[26].visibility > landmarks[25].visibility)) ? "right" : "left";
    
    const shoulderIdx = side === "right" ? 12 : 11;
    const hipIdx = side === "right" ? 24 : 23;
    const kneeIdx = side === "right" ? 26 : 25;
    const ankleIdx = side === "right" ? 28 : 27;

    const shoulder = landmarks[shoulderIdx];
    const hip = landmarks[hipIdx];
    const knee = landmarks[kneeIdx];
    const ankle = landmarks[ankleIdx];

    // Calculate Knee Angle (Hip-Knee-Ankle)
    const kneeAngle = calculateAngle(hip, knee, ankle);
    
    // Calculate back angle (Shoulder-Hip relative to vertical)
    const backAngle = calculateVerticalAngle(shoulder, hip);

    let isCorrectForm = true;
    let localFeedback = "Good posture.";
    const jointsToHighlight = [];

    // Check back alignment (avoid leaning too far forward)
    if (backAngle > 40) {
      isCorrectForm = false;
      localFeedback = "Keep your chest up! Back is leaning too far forward.";
      this.currentRepWarnings.add("lean_forward");
      jointsToHighlight.push(shoulderIdx, hipIdx);
    }

    // State machine
    if (this.state === "STAND") {
      if (kneeAngle < 140) {
        this.state = "SQUATTING";
        this.reachedDepth = false;
        localFeedback = "Squatting down...";
      }
    } else if (this.state === "SQUATTING") {
      if (kneeAngle < 100) {
        this.state = "BOTTOM";
        this.reachedDepth = true;
        if (isCorrectForm) {
          localFeedback = "Excellent depth! Drive back up.";
        }
      }
    } else if (this.state === "BOTTOM") {
      if (kneeAngle > 160) {
        // Squat complete!
        this.state = "STAND";
        this.repCount++;
        
        let repScore = 100;
        if (!this.reachedDepth) {
          repScore -= 40;
          this.currentRepWarnings.add("shallow_depth");
        }
        if (this.currentRepWarnings.has("lean_forward")) repScore -= 30;
        this.repScores.push(repScore);

        const total = this.repScores.reduce((sum, score) => sum + score, 0);
        this.formScore = Math.round(total / this.repScores.length);
        
        localFeedback = `Rep ${this.repCount} complete! Form: ${repScore === 100 ? 'Great' : (this.currentRepWarnings.has("shallow_depth") ? 'Go lower next time' : 'Chest up')}`;
        this.currentRepWarnings.clear();
      } else if (kneeAngle > 120 && !this.reachedDepth) {
        // User starts moving up but didn't hit depth
        localFeedback = "Go deeper! Lower hips below knee level.";
        this.currentRepWarnings.add("shallow_depth");
        jointsToHighlight.push(hipIdx, kneeIdx);
      }
    }

    this.feedback = localFeedback;

    return {
      feedback: this.feedback,
      repCount: this.repCount,
      formScore: this.formScore,
      currentAngle: Math.round(kneeAngle),
      highlightJoints: jointsToHighlight,
      isCorrectForm: isCorrectForm,
      metricLabel: "Knee Angle",
      metricValue: `${Math.round(kneeAngle)}°`,
      metricPercent: Math.min(100, Math.max(0, ((180 - kneeAngle) / 100) * 100))
    };
  }
}

export class PushupAnalyzer {
  constructor() {
    this.name = "Push-up";
    this.repCount = 0;
    this.state = "UP"; // UP, DOWN, DESCENDING
    this.feedback = "Get in high plank position.";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings = new Set();
    this.reachedDepth = false;
  }

  reset() {
    this.repCount = 0;
    this.state = "UP";
    this.feedback = "Get in high plank position.";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings.clear();
    this.reachedDepth = false;
  }

  analyze(landmarks) {
    // Pushup joints:
    // Left: Shoulder(11), Elbow(13), Wrist(15) | Body: Shoulder(11), Hip(23), Ankle(27)
    // Right: Shoulder(12), Elbow(14), Wrist(16) | Body: Shoulder(12), Hip(24), Ankle(28)
    
    const leftVisible = areLandmarksVisible(landmarks, [11, 13, 15, 23, 27]);
    const rightVisible = areLandmarksVisible(landmarks, [12, 14, 16, 24, 28]);

    if (!leftVisible && !rightVisible) {
      this.feedback = "Position your entire profile in the frame.";
      return { 
        feedback: this.feedback, 
        repCount: this.repCount, 
        formScore: this.formScore, 
        currentAngle: 0,
        highlightJoints: []
      };
    }

    const side = (rightVisible && (!leftVisible || landmarks[14].visibility > landmarks[13].visibility)) ? "right" : "left";
    
    const shoulderIdx = side === "right" ? 12 : 11;
    const elbowIdx = side === "right" ? 14 : 13;
    const wristIdx = side === "right" ? 16 : 15;
    const hipIdx = side === "right" ? 24 : 23;
    const ankleIdx = side === "right" ? 28 : 27;

    const shoulder = landmarks[shoulderIdx];
    const elbow = landmarks[elbowIdx];
    const wrist = landmarks[wristIdx];
    const hip = landmarks[hipIdx];
    const ankle = landmarks[ankleIdx];

    // Calculate elbow bending
    const elbowAngle = calculateAngle(shoulder, elbow, wrist);
    
    // Calculate hips straightness (Shoulder-Hip-Ankle alignment)
    const hipAlignment = calculateAngle(shoulder, hip, ankle);

    let isCorrectForm = true;
    let localFeedback = "Nice straight line.";
    const jointsToHighlight = [];

    // Body alignment rule: Hips must not sag or pike
    if (hipAlignment < 160) {
      isCorrectForm = false;
      localFeedback = "Keep your hips flat! Straight line from shoulder to ankle.";
      this.currentRepWarnings.add("sagging_hips");
      jointsToHighlight.push(shoulderIdx, hipIdx, ankleIdx);
    }

    // State machine
    if (this.state === "UP") {
      if (elbowAngle < 140) {
        this.state = "DESCENDING";
        this.reachedDepth = false;
        localFeedback = "Lowering chest...";
      }
    } else if (this.state === "DESCENDING") {
      if (elbowAngle < 95) {
        this.state = "DOWN";
        this.reachedDepth = true;
        if (isCorrectForm) {
          localFeedback = "Great depth! Push back up.";
        }
      }
    } else if (this.state === "DOWN") {
      if (elbowAngle > 150) {
        // Push-up completed!
        this.state = "UP";
        this.repCount++;
        
        let repScore = 100;
        if (!this.reachedDepth) {
          repScore -= 40;
          this.currentRepWarnings.add("shallow_pushup");
        }
        if (this.currentRepWarnings.has("sagging_hips")) repScore -= 40;
        this.repScores.push(repScore);

        const total = this.repScores.reduce((sum, score) => sum + score, 0);
        this.formScore = Math.round(total / this.repScores.length);
        
        localFeedback = `Rep ${this.repCount} complete! Form: ${repScore === 100 ? 'Perfect' : (this.currentRepWarnings.has("sagging_hips") ? 'Flat hips' : 'Go lower')}`;
        this.currentRepWarnings.clear();
      } else if (elbowAngle > 130 && !this.reachedDepth) {
        localFeedback = "Go lower! Chest should nearly touch the ground.";
        this.currentRepWarnings.add("shallow_pushup");
        jointsToHighlight.push(elbowIdx);
      }
    }

    this.feedback = localFeedback;

    return {
      feedback: this.feedback,
      repCount: this.repCount,
      formScore: this.formScore,
      currentAngle: Math.round(elbowAngle),
      highlightJoints: jointsToHighlight,
      isCorrectForm: isCorrectForm,
      metricLabel: "Elbow Angle",
      metricValue: `${Math.round(elbowAngle)}°`,
      metricPercent: Math.min(100, Math.max(0, ((180 - elbowAngle) / 100) * 100))
    };
  }
}

export class PlankAnalyzer {
  constructor() {
    this.name = "Plank";
    this.holdDuration = 0; // in seconds
    this.isActive = false;
    this.startTime = null;
    this.totalActiveTime = 0;
    this.feedback = "Get in forearm plank position.";
    this.formScore = 100;
    this.formTicks = 0;
    this.goodFormTicks = 0;
    this.lastSecond = 0;
  }

  reset() {
    this.holdDuration = 0;
    this.isActive = false;
    this.startTime = null;
    this.totalActiveTime = 0;
    this.feedback = "Get in forearm plank position.";
    this.formScore = 100;
    this.formTicks = 0;
    this.goodFormTicks = 0;
    this.lastSecond = 0;
  }

  analyze(landmarks) {
    // Plank joints:
    // Left: Elbow(13), Shoulder(11), Hip(23), Knee(25), Ankle(27)
    // Right: Elbow(14), Shoulder(12), Hip(24), Knee(26), Ankle(28)
    
    const leftVisible = areLandmarksVisible(landmarks, [11, 13, 23, 25, 27]);
    const rightVisible = areLandmarksVisible(landmarks, [12, 14, 24, 26, 28]);

    if (!leftVisible && !rightVisible) {
      this.isActive = false;
      this.startTime = null;
      this.feedback = "Align full side profile inside the frame.";
      return { 
        feedback: this.feedback, 
        repCount: 0, 
        holdDuration: 0,
        formScore: this.formScore, 
        currentAngle: 0,
        highlightJoints: []
      };
    }

    const side = (rightVisible && (!leftVisible || landmarks[14].visibility > landmarks[13].visibility)) ? "right" : "left";
    
    const elbowIdx = side === "right" ? 14 : 13;
    const shoulderIdx = side === "right" ? 12 : 11;
    const hipIdx = side === "right" ? 24 : 23;
    const kneeIdx = side === "right" ? 26 : 25;
    const ankleIdx = side === "right" ? 28 : 27;

    const elbow = landmarks[elbowIdx];
    const shoulder = landmarks[shoulderIdx];
    const hip = landmarks[hipIdx];
    const knee = landmarks[kneeIdx];
    const ankle = landmarks[ankleIdx];

    // Measure body line (Shoulder-Hip-Ankle alignment)
    const hipAlignment = calculateAngle(shoulder, hip, ankle);
    // Measure hip-knee-ankle (should be close to 180 degrees, straight legs)
    const kneeAlignment = calculateAngle(hip, knee, ankle);
    
    // Check if shoulders are stacked over elbows (vertical alignment)
    const shoulderElbowDev = calculateVerticalAngle(elbow, shoulder);

    let isCorrectForm = true;
    let localFeedback = "Perfect plank position! Hold it.";
    const jointsToHighlight = [];

    // Body straightness check
    if (hipAlignment < 162) {
      isCorrectForm = false;
      localFeedback = "Lower your hips! Keep a straight line.";
      jointsToHighlight.push(shoulderIdx, hipIdx, ankleIdx);
    } else if (hipAlignment > 195) {
      isCorrectForm = false;
      localFeedback = "Hips are sagging! Squeeze core and glutes.";
      jointsToHighlight.push(shoulderIdx, hipIdx, ankleIdx);
    }

    if (kneeAlignment < 165) {
      isCorrectForm = false;
      localFeedback = "Straighten your legs!";
      jointsToHighlight.push(hipIdx, kneeIdx, ankleIdx);
    }

    // Shoulder vertical stacking check
    if (shoulderElbowDev > 25) {
      // Don't count as a complete failure, but flag and suggest adjustment
      localFeedback = "Stack elbows directly under your shoulders.";
      jointsToHighlight.push(elbowIdx, shoulderIdx);
    }

    // Start timer if in pose
    const now = performance.now();
    
    if (isCorrectForm) {
      if (!this.isActive) {
        this.isActive = true;
        this.startTime = now - (this.totalActiveTime * 1000);
      }
      
      const secondsActive = Math.floor((now - this.startTime) / 1000);
      if (secondsActive > this.holdDuration) {
        this.holdDuration = secondsActive;
      }
      this.totalActiveTime = (now - this.startTime) / 1000;
      
      // Update score ticks
      this.formTicks++;
      this.goodFormTicks++;
    } else {
      // Pauses timer or penalizes
      this.isActive = false;
      this.startTime = null;
      
      this.formTicks++;
      // Score decreases if form is bad
    }

    // Calculate dynamic form score
    if (this.formTicks > 0) {
      this.formScore = Math.round((this.goodFormTicks / this.formTicks) * 100);
    }

    this.feedback = localFeedback;

    return {
      feedback: this.feedback,
      repCount: this.holdDuration, // We feed holdDuration as repCount in dashboard for consistency
      formScore: this.formScore,
      currentAngle: Math.round(hipAlignment),
      highlightJoints: jointsToHighlight,
      isCorrectForm: isCorrectForm,
      metricLabel: "Hip Alignment",
      metricValue: `${Math.round(hipAlignment)}°`,
      metricPercent: Math.min(100, Math.max(0, ((hipAlignment - 120) / 60) * 100)),
      isTimer: true
    };
  }
}

export class DeadliftAnalyzer {
  constructor() {
    this.name = "Deadlift";
    this.repCount = 0;
    this.state = "STAND"; // STAND, DOWN
    this.feedback = "Stand upright to start.";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings = new Set();
    this.reachedSetup = false;
  }

  reset() {
    this.repCount = 0;
    this.state = "STAND";
    this.feedback = "Stand upright to start.";
    this.formScore = 100;
    this.repScores = [];
    this.currentRepWarnings.clear();
    this.reachedSetup = false;
  }

  analyze(landmarks) {
    // Left side: Shoulder(11), Hip(23), Knee(25), Ankle(27)
    // Right side: Shoulder(12), Hip(24), Knee(26), Ankle(28)
    
    const leftVisible = areLandmarksVisible(landmarks, [11, 23, 25, 27]);
    const rightVisible = areLandmarksVisible(landmarks, [12, 24, 26, 28]);

    if (!leftVisible && !rightVisible) {
      this.feedback = "Position your full body profile in the frame.";
      return { 
        feedback: this.feedback, 
        repCount: this.repCount, 
        formScore: this.formScore, 
        currentAngle: 0,
        highlightJoints: []
      };
    }

    const side = (rightVisible && (!leftVisible || landmarks[26].visibility > landmarks[25].visibility)) ? "right" : "left";
    
    const shoulderIdx = side === "right" ? 12 : 11;
    const hipIdx = side === "right" ? 24 : 23;
    const kneeIdx = side === "right" ? 26 : 25;
    const ankleIdx = side === "right" ? 28 : 27;

    const shoulder = landmarks[shoulderIdx];
    const hip = landmarks[hipIdx];
    const knee = landmarks[kneeIdx];
    const ankle = landmarks[ankleIdx];

    // Calculate joint angles
    const kneeAngle = calculateAngle(hip, knee, ankle);
    const hipAngle = calculateAngle(shoulder, hip, knee);
    const backAngle = calculateVerticalAngle(shoulder, hip);

    let isCorrectForm = true;
    let localFeedback = "Good back position.";
    const jointsToHighlight = [];

    // Form warning: Hips rising too fast (Stripper deadlift)
    // Knees are almost straight, but hip is still closed and torso is forward
    if (kneeAngle > 150 && hipAngle < 130 && backAngle > 35) {
      isCorrectForm = false;
      localFeedback = "Hips rising too fast! Keep chest up and drive legs.";
      this.currentRepWarnings.add("hips_rising_fast");
      jointsToHighlight.push(hipIdx, kneeIdx, shoulderIdx);
    }

    // Form warning: Spine rounding / Leaning too far forward / Too horizontal back
    if (backAngle > 75) {
      isCorrectForm = false;
      localFeedback = "Keep chest up! Back is too horizontal.";
      this.currentRepWarnings.add("back_too_horizontal");
      jointsToHighlight.push(shoulderIdx, hipIdx);
    }

    // State Machine
    if (this.state === "STAND") {
      // Transition to DOWN when user bends down to grab the bar
      if (kneeAngle < 130 && hipAngle < 115) {
        this.state = "DOWN";
        this.reachedSetup = true;
        localFeedback = "Bottom position. Pull up to lift!";
      }
    } else if (this.state === "DOWN") {
      // Transition back to STAND when they lockout at the top
      if (kneeAngle > 160 && hipAngle > 155 && backAngle < 20) {
        this.state = "STAND";
        this.repCount++;
        
        let repScore = 100;
        if (this.currentRepWarnings.has("hips_rising_fast")) repScore -= 40;
        if (this.currentRepWarnings.has("back_too_horizontal")) repScore -= 30;
        
        this.repScores.push(repScore);

        const total = this.repScores.reduce((sum, score) => sum + score, 0);
        this.formScore = Math.round(total / this.repScores.length);
        
        let issues = [];
        if (this.currentRepWarnings.has("hips_rising_fast")) issues.push("Watch hips");
        if (this.currentRepWarnings.has("back_too_horizontal")) issues.push("Flat back");
        
        localFeedback = `Rep ${this.repCount} complete! Form: ${repScore === 100 ? 'Excellent' : issues.join(', ')}`;
        this.currentRepWarnings.clear();
      }
    }

    this.feedback = localFeedback;

    // We can map metricPercent to show how upright the torso is (0% = horizontal/bent, 100% = upright/vertical)
    // backAngle ranges from ~0° (upright) to ~80° (bent)
    const metricPercent = Math.min(100, Math.max(0, ((80 - backAngle) / 80) * 100));

    return {
      feedback: this.feedback,
      repCount: this.repCount,
      formScore: this.formScore,
      currentAngle: Math.round(backAngle),
      highlightJoints: jointsToHighlight,
      isCorrectForm: isCorrectForm,
      metricLabel: "Back Angle",
      metricValue: `${Math.round(backAngle)}°`,
      metricPercent: metricPercent
    };
  }
}

