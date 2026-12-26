import { analyzeImageForensics, type ForensicsMetrics } from "../core/fftForensics";

export interface ForensicsWorkerRequest {
  id: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
}

export interface ForensicsWorkerResponse {
  id: number;
  metrics: ForensicsMetrics;
}

self.onmessage = (event: MessageEvent<ForensicsWorkerRequest>) => {
  const { id, width, height, buffer } = event.data;
  const clamped = new Uint8ClampedArray(buffer);
  const imageData = new ImageData(clamped, width, height);
  const metrics = analyzeImageForensics(imageData);
  const reply: ForensicsWorkerResponse = { id, metrics };
  self.postMessage(reply);
};
