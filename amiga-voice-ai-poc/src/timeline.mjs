export class CallTimeline {
  constructor(createdAt = Date.now()) {
    this.createdAt = createdAt;
    this.seen = new Set();
    this.events = [];
    this.transcript = [];
    this.ringingAt = null;
    this.answeredAt = null;
    this.firstAssistantAudioAt = null;
    this.firstUserTranscriptAt = null;
    this.closedAt = null;
    this.failedAt = null;
    this.usage = null;
  }

  accept(event, receivedAt = Date.now()) {
    if (!event || typeof event.type !== "string") return false;
    if (event.event_id && this.seen.has(event.event_id)) return false;
    if (event.event_id) this.seen.add(event.event_id);
    this.events.push({ type: event.type, event_id: event.event_id || null, received_at: receivedAt });

    if (event.type === "transport.ringing") this.ringingAt ||= receivedAt;
    if (event.type === "transport.answered") this.answeredAt ||= receivedAt;
    if (event.type === "transport.failed") this.failedAt ||= receivedAt;
    if (event.type === "session.output_audio.delta") this.firstAssistantAudioAt ||= receivedAt;
    if (event.type.includes("input") && event.type.includes("transcript")) {
      this.firstUserTranscriptAt ||= receivedAt;
      const text = event.delta || event.transcript || event.text;
      if (text) this.transcript.push({ speaker: "גלעד", text, at: receivedAt });
    }
    if (event.type.includes("output") && event.type.includes("transcript")) {
      const text = event.delta || event.transcript || event.text;
      if (text) this.transcript.push({ speaker: "סוכן AI", text, at: receivedAt });
    }
    if (event.type === "session.closed") {
      this.closedAt ||= receivedAt;
      this.usage = event.usage || event.session?.usage || null;
    }
    return true;
  }

  snapshot() {
    const latency = (later, earlier) => later && earlier ? later - earlier : null;
    const connected = Boolean(this.answeredAt);
    const bidirectional = Boolean(this.firstAssistantAudioAt && this.firstUserTranscriptAt);
    const cleanlyClosed = Boolean(this.closedAt);
    return {
      created_at: this.createdAt,
      ringing_at: this.ringingAt,
      answered_at: this.answeredAt,
      first_assistant_audio_at: this.firstAssistantAudioAt,
      first_user_transcript_at: this.firstUserTranscriptAt,
      closed_at: this.closedAt,
      failed_at: this.failedAt,
      latency_ms: {
        create_to_ringing: latency(this.ringingAt, this.createdAt),
        create_to_answer: latency(this.answeredAt, this.createdAt),
        answer_to_first_assistant_audio: latency(this.firstAssistantAudioAt, this.answeredAt),
        answer_to_first_user_transcript: latency(this.firstUserTranscriptAt, this.answeredAt)
      },
      usage: this.usage,
      verified: {
        whatsapp_transport_attempted: this.events.some((item) => item.type.startsWith("transport.")),
        connected,
        bidirectional_audio: bidirectional,
        cleanly_closed: cleanlyClosed,
        successful_poc: connected && bidirectional && cleanlyClosed && !this.failedAt
      },
      transcript: this.transcript,
      events: this.events
    };
  }
}
