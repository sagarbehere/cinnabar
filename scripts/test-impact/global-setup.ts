// Playwright's global setup and teardown: the run's own temporary folder (ADR 163) and recording the coverage map (ADR 042).
import { startTestRun } from '../lib/temp-dir';
import { finishRecording, startRecording } from './record';

export default function globalSetup(): () => void {
  const finishRun = startTestRun();
  startRecording();
  return () => {
    try {
      finishRecording();
    } finally {
      finishRun();
    }
  };
}
