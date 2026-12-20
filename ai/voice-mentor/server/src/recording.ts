import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

/** Turns the framework's call.ogg (me on the left, the mentor on the right) into one file any player opens. Needs ffmpeg. */
export async function saveRecording(callAudio: string, folder: string, startedAt: Date) {
  await mkdir(folder, { recursive: true });
  const two = (n: number) => String(n).padStart(2, "0");
  const day = [startedAt.getFullYear(), two(startedAt.getMonth() + 1), two(startedAt.getDate())].join("-");
  const time = [startedAt.getHours(), startedAt.getMinutes(), startedAt.getSeconds()].map(two).join(".");
  const file = join(folder, `call ${day} ${time}.m4a`);
  const bothVoices = "pan=mono|c0=c0+c1,alimiter=limit=0.95";
  await promisify(execFile)("ffmpeg", ["-y", "-i", callAudio, "-af", bothVoices, "-c:a", "aac", "-b:a", "192k", file]);
  return file;
}
