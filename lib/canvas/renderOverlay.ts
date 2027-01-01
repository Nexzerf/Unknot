import { LM, TRACKED_JOINTS, type PoseFrame, type Side } from "@/lib/ai/landmarks";
import type { Baseline } from "@/lib/biomechanics/calibration";
import type { EvaluationStatus, ExerciseId } from "@/lib/biomechanics/exercises";
import { MIN_VISIBILITY } from "@/lib/biomechanics/features";
import { buildGhost, type Point } from "./ghostGuide";

type Rgb = readonly [number, number, number];
const PEARL: Rgb = [255, 255, 255];
const GREEN: Rgb = [52, 199, 89];
const AMBER_RGB = "255, 159, 10";

const FRONT_BONES: readonly (readonly [number, number])[] = [
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
];

/** Everything the renderer needs. Written by the pose loop, read on every animation frame. */
export interface OverlayState {
  frame: PoseFrame | null;
  status: EvaluationStatus;
  problemJoints: readonly number[];
  /** Ghost guide, hidden while null (calibration, rest). */
  guide: { exerciseId: ExerciseId; side: Side | null; baseline: Baseline } | null;
  sideView: boolean;
}

interface JointView {
  x: number;
  y: number;
  alpha: number;
  warn: number;
}

const mix = (from: Rgb, to: Rgb, t: number): string =>
  `${Math.round(from[0] + (to[0] - from[0]) * t)}, ${Math.round(from[1] + (to[1] - from[1]) * t)}, ${Math.round(from[2] + (to[2] - from[2]) * t)}`;

/** Frame-rate independent easing toward a target. */
const ease = (current: number, target: number, dt: number, timeConstant: number): number =>
  current + (target - current) * (1 - Math.exp(-dt / timeConstant));

/**
 * Draws the skeleton and ghost guide at display rate. Inference delivers poses at 10-30 FPS; this
 * class glides the drawn joints between them, so motion and colour stay smooth at 60 FPS.
 */
export class OverlayRenderer {
  private readonly joints = new Map<number, JointView>();
  private aligned = 0;
  private guideAlpha = 0;
  private lastGuide: OverlayState["guide"] = null;
  private lastTime: number | null = null;
  private aspect = 16 / 9;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** Matches the backing store to the element. Call when the element or pixel ratio changes. */
  resize(width: number, height: number, pixelRatio: number): void {
    const ratio = Math.min(pixelRatio, 2);
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  render(state: OverlayState, time: number): void {
    const context = this.canvas.getContext("2d");
    if (!context) return;
    const dt = this.lastTime === null ? 16 : Math.min(time - this.lastTime, 100);
    this.lastTime = time;
    const { width, height } = this.canvas;
    context.clearRect(0, 0, width, height);

    this.advance(state, dt);
    if (this.joints.size === 0) return;

    const aspect = state.frame?.aspect ?? this.aspect;
    this.aspect = aspect;
    // Same geometry as `object-fit: cover`, so the overlay sits exactly on the video.
    const scale = Math.max(width / aspect, height);
    const offsetX = (width - scale * aspect) / 2;
    const offsetY = (height - scale) / 2;
    const toPixel = (point: Point): Point => ({
      x: offsetX + point.x * scale,
      y: offsetY + point.y * scale,
    });

    context.lineCap = "round";
    context.lineJoin = "round";
    if (this.lastGuide && this.guideAlpha > 0.01) {
      this.drawGuide(context, this.lastGuide, toPixel, scale);
    }
    this.drawSkeleton(context, state, toPixel, Math.max(2.5, height * 0.0052));
  }

  private advance(state: OverlayState, dt: number): void {
    const { frame } = state;
    for (const index of TRACKED_JOINTS) {
      const point = frame?.landmarks[index];
      const seen = point !== undefined && point.visibility >= MIN_VISIBILITY;
      const warnTarget = state.problemJoints.includes(index) ? 1 : 0;
      let view = this.joints.get(index);
      if (!view) {
        if (!point || !seen || !frame) continue;
        view = { x: point.x * frame.aspect, y: point.y, alpha: 0, warn: 0 };
        this.joints.set(index, view);
      }
      if (point && seen && frame) {
        const target = { x: point.x * frame.aspect, y: point.y };
        if (view.alpha < 0.05) {
          view.x = target.x;
          view.y = target.y;
        } else {
          view.x = ease(view.x, target.x, dt, 45);
          view.y = ease(view.y, target.y, dt, 45);
        }
      }
      view.alpha = ease(view.alpha, seen ? 1 : 0, dt, 140);
      view.warn = ease(view.warn, warnTarget, dt, 160);
    }
    this.aligned = ease(this.aligned, state.status === "aligned" ? 1 : 0, dt, 180);
    if (state.guide) this.lastGuide = state.guide;
    // The guide steps back once the user matches it.
    const guideTarget = state.guide ? (state.status === "aligned" ? 0.35 : 1) : 0;
    this.guideAlpha = ease(this.guideAlpha, guideTarget, dt, 220);
  }

  private drawGuide(
    context: CanvasRenderingContext2D,
    guide: NonNullable<OverlayState["guide"]>,
    toPixel: (point: Point) => Point,
    scale: number,
  ): void {
    const required = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.NOSE, LM.LEFT_EAR, LM.RIGHT_EAR];
    if (required.some((index) => !this.joints.has(index))) return;
    const ghost = buildGhost(
      guide.exerciseId,
      guide.side,
      (index) => this.joints.get(index) ?? { x: 0, y: 0 },
      guide.baseline,
    );
    const unit = guide.exerciseId === "chin-tuck" ? guide.baseline.neckLength * 1.6 : guide.baseline.shoulderWidth;
    const thickness = unit * ghost.thickness * scale;
    const tint = mix(PEARL, GREEN, this.aligned);

    context.save();
    context.globalAlpha = this.guideAlpha;
    // One path for the whole body, so overlapping limbs never add up to darker patches.
    const body = new Path2D();
    for (const limb of ghost.limbs) {
      limb.map(toPixel).forEach((point, index) => {
        if (index === 0) body.moveTo(point.x, point.y);
        else body.lineTo(point.x, point.y);
      });
    }
    context.strokeStyle = `rgba(${tint}, 0.2)`;
    context.lineWidth = thickness;
    context.stroke(body);

    if (ghost.head) {
      const centre = toPixel(ghost.head.centre);
      context.beginPath();
      context.ellipse(
        centre.x,
        centre.y,
        ghost.head.rx * scale,
        ghost.head.ry * scale,
        ghost.head.rotation,
        0,
        Math.PI * 2,
      );
      context.fillStyle = `rgba(${tint}, 0.1)`;
      context.fill();
      context.strokeStyle = `rgba(${tint}, 0.6)`;
      context.lineWidth = Math.max(1.5, scale * 0.0026);
      context.stroke();
    }
    if (ghost.plumb) {
      const [from, to] = ghost.plumb.map(toPixel);
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.setLineDash([scale * 0.004, scale * 0.016]);
      context.strokeStyle = `rgba(${tint}, 0.7)`;
      context.lineWidth = Math.max(2, scale * 0.004);
      context.stroke();
      context.setLineDash([]);
    }
    if (ghost.gaze) {
      const gaze = toPixel(ghost.gaze);
      context.beginPath();
      context.arc(gaze.x, gaze.y, scale * 0.011, 0, Math.PI * 2);
      context.fillStyle = `rgba(${tint}, 0.75)`;
      context.fill();
    }
    context.restore();
  }

  private drawSkeleton(
    context: CanvasRenderingContext2D,
    state: OverlayState,
    toPixel: (point: Point) => Point,
    stroke: number,
  ): void {
    const colour = mix(PEARL, GREEN, this.aligned);
    const line = (from: JointView, to: JointView) => {
      const alpha = Math.min(from.alpha, to.alpha);
      if (alpha < 0.02) return;
      const a = toPixel(from);
      const b = toPixel(to);
      // Stop short of each ring, so joints stay hollow.
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      const inset = stroke * 2.1;
      if (distance <= inset * 2) return;
      const ux = (b.x - a.x) / distance;
      const uy = (b.y - a.y) / distance;
      context.beginPath();
      context.moveTo(a.x + ux * inset, a.y + uy * inset);
      context.lineTo(b.x - ux * inset, b.y - uy * inset);
      context.strokeStyle = `rgba(${colour}, ${0.78 * alpha})`;
      context.lineWidth = stroke;
      context.stroke();
    };

    const joint = (index: number) => this.joints.get(index);
    const near = this.nearSide();
    const bones = state.sideView
      ? near === "left"
        ? ([[LM.LEFT_EAR, LM.LEFT_SHOULDER], [LM.LEFT_EAR, LM.NOSE], [LM.LEFT_SHOULDER, LM.LEFT_HIP]] as const)
        : ([[LM.RIGHT_EAR, LM.RIGHT_SHOULDER], [LM.RIGHT_EAR, LM.NOSE], [LM.RIGHT_SHOULDER, LM.RIGHT_HIP]] as const)
      : FRONT_BONES;
    const drawn = new Set<number>();
    for (const [from, to] of bones) {
      const a = joint(from);
      const b = joint(to);
      if (a && b) line(a, b);
      drawn.add(from).add(to);
    }
    if (!state.sideView) [LM.NOSE, LM.LEFT_EAR, LM.RIGHT_EAR].forEach((index) => drawn.add(index));

    for (const index of drawn) {
      const view = joint(index);
      if (!view || view.alpha < 0.02) continue;
      const centre = toPixel(view);
      const isFace = index === LM.NOSE || index === LM.LEFT_EAR || index === LM.RIGHT_EAR;
      const radius = stroke * (isFace && !state.sideView ? 1.25 : 1.9);
      context.beginPath();
      context.arc(centre.x, centre.y, radius + stroke * view.warn * 0.5, 0, Math.PI * 2);
      context.strokeStyle = `rgba(${colour}, ${0.95 * view.alpha * (1 - view.warn)})`;
      context.lineWidth = stroke * 0.72;
      context.stroke();
      if (view.warn > 0.02) {
        const alpha = view.warn * view.alpha;
        context.strokeStyle = `rgba(${AMBER_RGB}, ${alpha})`;
        context.lineWidth = stroke * 0.95;
        context.stroke();
        context.beginPath();
        context.arc(centre.x, centre.y, radius + stroke * 2.6, 0, Math.PI * 2);
        context.strokeStyle = `rgba(${AMBER_RGB}, ${alpha * 0.35})`;
        context.lineWidth = stroke * 1.5;
        context.stroke();
      }
    }
  }

  private nearSide(): Side {
    const left = this.joints.get(LM.LEFT_EAR);
    const right = this.joints.get(LM.RIGHT_EAR);
    return (left?.alpha ?? 0) >= (right?.alpha ?? 0) ? "left" : "right";
  }
}
