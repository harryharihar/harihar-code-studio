export type Sensitivity = "low" | "medium" | "high";

/**
 * VAD = voice activity detection: "is somebody talking right now?"
 * threshold is how sure it must be (0 to 1) before it cuts the AI off.
 *   low    -> only a loud, clear voice interrupts. "Ruko" is often missed.
 *   medium -> a normal voice interrupts, a fan does not.
 *   high   -> almost any sound interrupts, even a fan.
 */
const THRESHOLD: Record<Sensitivity, number> = { low: 0.95, medium: 0.6, high: 0.2 };

export const isSensitivity = (value: unknown): value is Sensitivity =>
  typeof value === "string" && Object.hasOwn(THRESHOLD, value);

export const turnDetection = (level: Sensitivity) => ({
  type: "server_vad" as const,
  threshold: THRESHOLD[level],
  prefix_padding_ms: 300, // keep a little audio from before the voice started
  silence_duration_ms: 500, // this much silence means "I have finished talking"
  create_response: true,
  interrupt_response: true,
});
