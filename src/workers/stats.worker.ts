// Off-main-thread scene statistics: receives the GPU analysis buffer a few
// times a second and posts back histogram, contrast, motion and edge figures.
import { computeStats } from "../lib/stats";

self.onmessage = (e: MessageEvent<ArrayBuffer>) => {
  const stats = computeStats(new Uint8Array(e.data));
  (self as unknown as Worker).postMessage(stats);
};
