import test from "node:test";
import assert from "node:assert/strict";
import { CallTimeline } from "../src/timeline.mjs";

test("success requires answer, both directions and graceful close", () => {
  const timeline = new CallTimeline(1000);
  timeline.accept({ type: "transport.ringing", event_id: "1" }, 1100);
  timeline.accept({ type: "transport.answered", event_id: "2" }, 1200);
  timeline.accept({ type: "session.output_audio.delta", event_id: "3", delta: "audio" }, 1250);
  timeline.accept({ type: "session.input_audio_transcript.delta", event_id: "4", delta: "כן" }, 1400);
  timeline.accept({ type: "session.closed", event_id: "5", usage: { seconds: 10 } }, 2000);
  const result = timeline.snapshot();
  assert.equal(result.verified.successful_poc, true);
  assert.equal(result.latency_ms.answer_to_first_assistant_audio, 50);
  assert.equal(result.usage.seconds, 10);
});

test("replayed events are deduplicated", () => {
  const timeline = new CallTimeline(1000);
  assert.equal(timeline.accept({ type: "transport.ringing", event_id: "same" }, 1100), true);
  assert.equal(timeline.accept({ type: "transport.ringing", event_id: "same" }, 1200), false);
  assert.equal(timeline.snapshot().events.length, 1);
});
