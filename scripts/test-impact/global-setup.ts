// ADR 042: Playwright's global setup and teardown for recording the coverage map.
import { finishRecording, startRecording } from './record';

export default function globalSetup(): () => void {
  startRecording();
  return finishRecording; // run as the global teardown
}
