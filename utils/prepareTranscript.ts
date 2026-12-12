import { maxTranscriptSeconds, transcriptSampleRate } from '../services/speechPlan';
import { bufferToWav } from './audioUtils';

export async function prepareTranscript(file: File): Promise<Blob> {
  if (!file.size || file.size > 20_000_000) throw new Error('Kies een audiobestand van maximaal 20 MB.');
  // Check container duration without decoding a potentially very long compressed file first.
  const sourceURL = URL.createObjectURL(file);
  const el = document.createElement('audio');
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const failed = () => reject(new Error('Je browser kan dit bestand niet openen. Exporteer eerst de audio als WAV of MP3.'));
      const timeout = window.setTimeout(failed, 8_000);
      el.preload = 'metadata';
      el.onloadedmetadata = () => { clearTimeout(timeout); resolve(el.duration); };
      el.onerror = () => { clearTimeout(timeout); failed(); };
      el.src = sourceURL;
    });
    // MediaRecorder sometimes writes no duration for WebM. Bounded input size and the decoded-frame
    // check below still apply for those recordings.
    if (Number.isFinite(duration) && duration > maxTranscriptSeconds) {
      throw new Error('Verdeel je opname in bestanden van maximaal 4 minuten.');
    }
  } finally {
    el.onloadedmetadata = null; el.onerror = null;
    el.removeAttribute('src'); el.load();
    URL.revokeObjectURL(sourceURL);
  }

  const context = new OfflineAudioContext(1, 1, transcriptSampleRate);
  let clip: AudioBuffer;
  try { clip = await context.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error('Je browser kan dit bestand niet decoderen. Exporteer eerst de audio als WAV of MP3.'); }
  if (!clip.length || clip.duration > maxTranscriptSeconds) {
    throw new Error('Verdeel je opname in bestanden van maximaal 4 minuten.');
  }
  const renderer = new OfflineAudioContext(1, clip.length, transcriptSampleRate);
  const input = renderer.createBufferSource();
  input.buffer = clip; input.connect(renderer.destination); input.start();
  return bufferToWav(await renderer.startRendering());
}
