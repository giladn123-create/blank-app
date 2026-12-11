export function buildCallSummary(record) {
  const evidence = record.evidence || {};
  const usageSeconds = Number(evidence.usage?.seconds || 0);
  const activeSeconds = Number(evidence.usage?.active_seconds || usageSeconds || 0);
  const openaiCostUsd = activeSeconds ? Number((activeSeconds * 0.05 / 60).toFixed(6)) : null;
  const transcript = evidence.transcript || [];
  return {
    call_id: record.id,
    target: record.target,
    status: evidence.verified?.successful_poc ? "verified_success" : record.status,
    result: {
      connected: Boolean(evidence.verified?.connected),
      bidirectional_audio: Boolean(evidence.verified?.bidirectional_audio),
      cleanly_closed: Boolean(evidence.verified?.cleanly_closed)
    },
    latency_ms: evidence.latency_ms || null,
    transcript,
    concise_hebrew_summary: transcript.length
      ? transcript.map((turn) => turn.speaker + ": " + turn.text).join(" ")
      : "טרם נאסף תמלול מספיק להפקת סיכום.",
    costs_usd: {
      openai_live_actual_from_usage: openaiCostUsd,
      meta_whatsapp_actual_from_call_analytics: record.meta_cost_usd ?? null
    },
    note: "עלות Meta נשארת null עד קליטת נתון COST מ-Call Analytics; אין לאמוד אותה כאילו הייתה עלות בפועל."
  };
}
