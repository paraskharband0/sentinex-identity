import { clamp, type ChallengeStep, type HeadPose } from "@kyc/shared";

export interface ChallengeInput {
  ts: number;
  headPose: HeadPose;
  blinkLeft: number;
  blinkRight: number;
  smile: number;
  jawOpen: number;
  facePresent: boolean;
}

export interface ChallengeUpdate {
  activeIndex: number;
  stepProgress: number; // 0..1
  completedStep: ChallengeStep | null;
  allCompleted: boolean;
  hint: string;
}

/**
 * Deterministic state machine tracking randomized active-liveness challenges
 * with hold timers and blink hysteresis.
 */
export class ActiveChallengeEngine {
  private challenges: ChallengeStep[] = [];
  private activeIndex = 0;
  private holdStartTs: number | null = null;
  private blinkCount = 0;
  private eyesCurrentlyClosed = false;

  load(challenges: ChallengeStep[]): void {
    this.challenges = challenges;
    this.activeIndex = 0;
    this.holdStartTs = null;
    this.blinkCount = 0;
    this.eyesCurrentlyClosed = false;
  }

  getActiveStep(): ChallengeStep | null {
    return this.challenges[this.activeIndex] ?? null;
  }

  update(input: ChallengeInput): ChallengeUpdate {
    const step = this.getActiveStep();
    if (!step) {
      return {
        activeIndex: this.activeIndex,
        stepProgress: 1,
        completedStep: null,
        allCompleted: true,
        hint: "All challenges complete",
      };
    }

    if (!input.facePresent) {
      this.holdStartTs = null;
      return {
        activeIndex: this.activeIndex,
        stepProgress: 0,
        completedStep: null,
        allCompleted: false,
        hint: "Position your face inside the oval",
      };
    }

    if (step.type === "BLINK_TWICE") {
      const avgBlink = (input.blinkLeft + input.blinkRight) / 2;
      if (avgBlink > 0.45 && !this.eyesCurrentlyClosed) {
        this.eyesCurrentlyClosed = true;
      } else if (avgBlink < 0.22 && this.eyesCurrentlyClosed) {
        this.eyesCurrentlyClosed = false;
        this.blinkCount++;
      }

      const progress = clamp(this.blinkCount / 2, 0, 1);
      if (this.blinkCount >= 2) {
        this.activeIndex++;
        this.blinkCount = 0;
        this.eyesCurrentlyClosed = false;
        return {
          activeIndex: this.activeIndex,
          stepProgress: 1,
          completedStep: step,
          allCompleted: this.activeIndex >= this.challenges.length,
          hint: "Great!",
        };
      }

      return {
        activeIndex: this.activeIndex,
        stepProgress: progress,
        completedStep: null,
        allCompleted: false,
        hint: `Blinks detected: ${this.blinkCount} / 2`,
      };
    }

    let conditionMet = false;
    let hint = step.instruction;

    switch (step.type) {
      case "TURN_LEFT":
        conditionMet = input.headPose.yaw <= -14;
        hint = conditionMet
          ? "Hold steady..."
          : `Turn head left (${input.headPose.yaw.toFixed(0)}°)`;
        break;
      case "TURN_RIGHT":
        conditionMet = input.headPose.yaw >= 14;
        hint = conditionMet
          ? "Hold steady..."
          : `Turn head right (${input.headPose.yaw.toFixed(0)}°)`;
        break;
      case "LOOK_UP":
        conditionMet = input.headPose.pitch <= -10;
        hint = conditionMet
          ? "Hold steady..."
          : `Tilt chin slightly up (${input.headPose.pitch.toFixed(0)}°)`;
        break;
      case "SMILE":
        conditionMet = input.smile >= 0.45;
        hint = conditionMet
          ? "Hold that smile..."
          : `Smile naturally (${Math.round(input.smile * 100)}%)`;
        break;
      case "OPEN_MOUTH":
        conditionMet = input.jawOpen >= 0.38;
        hint = conditionMet
          ? "Hold steady..."
          : `Open your mouth slightly (${Math.round(input.jawOpen * 100)}%)`;
        break;
    }

    if (conditionMet) {
      if (this.holdStartTs === null) {
        this.holdStartTs = input.ts;
      }
      const heldMs = input.ts - this.holdStartTs;
      const progress = clamp(heldMs / Math.max(1, step.minHoldMs), 0, 1);

      if (heldMs >= step.minHoldMs) {
        this.activeIndex++;
        this.holdStartTs = null;
        return {
          activeIndex: this.activeIndex,
          stepProgress: 1,
          completedStep: step,
          allCompleted: this.activeIndex >= this.challenges.length,
          hint: "Verified!",
        };
      }

      return {
        activeIndex: this.activeIndex,
        stepProgress: progress,
        completedStep: null,
        allCompleted: false,
        hint,
      };
    }

    this.holdStartTs = null;
    return {
      activeIndex: this.activeIndex,
      stepProgress: 0,
      completedStep: null,
      allCompleted: false,
      hint,
    };
  }
}
