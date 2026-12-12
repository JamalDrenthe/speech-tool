export const transcriptSampleRate = 16_000;
export const maxTranscriptSeconds = 240;
export const startPlan = { euros: 100, transcriptMinutes: 120, generations: 60 } as const;

const monthFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: '2-digit', timeZone: 'Europe/Amsterdam',
});

export function invoiceUsageMonth(time = Date.now()): string {
  const parts = monthFormat.formatToParts(time);
  return parts.find(x => x.type === 'year')!.value + '-' + parts.find(x => x.type === 'month')!.value;
}
