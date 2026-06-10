import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

export class PoseDetector {
  constructor() {
    this.poseLandmarker = null;
    this.isLoaded = false;
  }

  async init(onProgress) {
    if (this.isLoaded) return;
    
    try {
      if (onProgress) onProgress("Loading WebAssembly vision assets...");
      
      // Load FilesetResolver for WASM tasks
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm"
      );

      if (onProgress) onProgress("Initializing Pose Landmarker neural network...");

      // Create PoseLandmarker instance
      this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      this.isLoaded = true;
      if (onProgress) onProgress("Model loaded successfully!");
    } catch (error) {
      console.error("Error loading MediaPipe Pose Landmarker:", error);
      throw new Error(`Failed to load ML Model: ${error.message}`);
    }
  }

  /**
   * Run pose detection on a single frame of a video element
   * @param {HTMLVideoElement} video - The video element
   * @param {number} timestamp - The frame timestamp in milliseconds
   */
  detect(video, timestamp) {
    if (!this.isLoaded || !this.poseLandmarker) {
      throw new Error("Pose detector is not initialized yet.");
    }
    
    // MediaPipe requires the frame and a timestamp to run tracking across time
    return this.poseLandmarker.detectForVideo(video, timestamp);
  }
}
