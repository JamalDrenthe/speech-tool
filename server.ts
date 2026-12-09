import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality } from '@google/genai';
import type { Request, Response } from 'express';
import type { VoicePersona, DialogueTurn, TranscribeOptions } from './types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env files if present (Node 22 built-in)
for (const envFile of ['.env', '.env.local']) {
  const fullPath = path.join(__dirname, envFile);
  if (fs.existsSync(fullPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(fullPath);
    } catch {
      // Ignore malformed or unreadable env files
    }
  }
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const getConfiguredApiKey = (): string => {
  return (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
};

const MISSING_KEY_ERROR_MESSAGE = "you don't have enough credits click here to buy credits";

let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

const getAiClients = (): { ai: GoogleGenAI; ttsAi: GoogleGenAI } => {
  const apiKey = getConfiguredApiKey();
  if (!cachedAi || !cachedTtsAi || apiKey !== cachedKey) {
    cachedKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi };
};

const GEMINI_SUPPORTED_VOICES: Record<string, string> = {
  Puck: 'Puck',
  Kore: 'Kore',
  Fenrir: 'Fenrir',
  Zephyr: 'Zephyr',
  Charon: 'Charon',
  Aoede: 'Kore',
  Orus: 'Fenrir',
  Leda: 'Kore',
  Callirrhoe: 'Zephyr',
  Atlas: 'Fenrir',
  Nova: 'Puck',
  Echo: 'Zephyr',
};

const resolveGeminiVoice = (baseVoice?: string): string => {
  if (!baseVoice) return 'Puck';
  return GEMINI_SUPPORTED_VOICES[baseVoice] || 'Puck';
};

const formatTempoInstruction = (tempo?: string): string => {
  if (!tempo || tempo === 'Normal') return '';
  const lower = tempo.toLowerCase();
  if (lower.includes('stotter') || lower.includes('stutter')) {
    return 'speak with an authentic audible stutter, frequently stammering, hesitating, and repeating initial consonants (e.g. "b-b-but", "w-w-what", "I-I-I")';
  }
  if (lower.includes('hesitant') || lower.includes('aarzelend')) {
    return 'speak hesitantly and unsteadily, with uncertain pauses';
  }
  if (lower.includes('rapid')) {
    return 'speak at a breathlessly fast, rapid-fire speed';
  }
  return `at a ${lower} pace`;
};

const formatGeminiError = (error: unknown, fallbackMessage: string): { status: number; message: string } => {
  const err = error as { status?: number; code?: number; message?: string };
  const status = typeof err?.status === 'number' ? err.status : 500;
  const msg = String(err?.message || '');

  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || status === 403 || status === 401) {
    return {
      status: status === 401 ? 401 : 403,
      message: 'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota exceeded. Please try again later or check Settings > Secrets.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: msg ? `${fallbackMessage} (${msg})` : fallbackMessage,
  };
};

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '50mb' }));

  app.post('/api/tts/single', async (req: Request, res: Response) => {
    const { text, persona, emotion = 'Neutral', tempo = 'Normal' } = req.body as {
      text?: string;
      persona?: VoicePersona;
      emotion?: string;
      tempo?: string;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text input is required.' });
      return;
    }

    if (!getConfiguredApiKey()) {
      res.status(500).json({ error: MISSING_KEY_ERROR_MESSAGE });
      return;
    }

    const { ttsAi } = getAiClients();

    const styleInstructions: string[] = [];
    if (persona?.stylePrompt) styleInstructions.push(persona.stylePrompt);
    if (emotion && emotion !== 'Neutral') styleInstructions.push(`speak ${emotion.toLowerCase()}`);
    if (tempo && tempo !== 'Normal') {
      const tempoInstr = formatTempoInstruction(tempo);
      if (tempoInstr) styleInstructions.push(tempoInstr);
    }

    const combinedStyle = styleInstructions.join(', ');

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              combinedStyle
                ? {
                    text,
                    speechMetadata: { style: combinedStyle },
                  }
                : { text },
            ],
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: resolveGeminiVoice(persona?.baseVoice) },
            },
          },
        },
      });

      const candidate = response.candidates?.[0];
      const audioPart = candidate?.content?.parts?.[0];
      const base64Audio = audioPart?.inlineData?.data;

      if (!base64Audio) {
        throw new Error('No audio data returned by model.');
      }

      res.json({ audioBase64: base64Audio });
    } catch (error) {
      console.error('Gemini single TTS error:', error);
      const formatted = formatGeminiError(error, 'Failed to generate speech. Please try again.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tts/dialogue', async (req: Request, res: Response) => {
    const { turns, persona1, persona2 } = req.body as {
      turns?: DialogueTurn[];
      persona1?: VoicePersona;
      persona2?: VoicePersona;
    };

    if (!Array.isArray(turns) || turns.length === 0) {
      res.status(400).json({ error: 'At least one dialogue turn is required.' });
      return;
    }

    if (!getConfiguredApiKey()) {
      res.status(500).json({ error: MISSING_KEY_ERROR_MESSAGE });
      return;
    }

    const { ttsAi } = getAiClients();

    try {
      const parts = turns.map((turn) => {
        const isSpeaker1 = turn.speaker === 1;
        const persona = isSpeaker1 ? persona1 : persona2;
        const speakerLabel = isSpeaker1 ? 'Speaker_1' : 'Speaker_2';

        const styleParts: string[] = [];
        if (persona?.stylePrompt) styleParts.push(persona.stylePrompt);
        if (turn.emotion && turn.emotion !== 'Neutral') styleParts.push(`speak ${turn.emotion.toLowerCase()}`);
        if (turn.tempo && turn.tempo !== 'Normal') {
          const tempoInstr = formatTempoInstruction(turn.tempo);
          if (tempoInstr) styleParts.push(tempoInstr);
        }

        const style = styleParts.join(', ');

        return {
          text: `${speakerLabel}: ${turn.text}`,
          speechMetadata: {
            speaker: speakerLabel,
            ...(style ? { style } : {}),
          },
        };
      });

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: 'Speaker_1',
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: resolveGeminiVoice(persona1?.baseVoice) },
                  },
                },
                {
                  speaker: 'Speaker_2',
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: resolveGeminiVoice(persona2?.baseVoice) },
                  },
                },
              ],
            },
          },
        },
      });

      const candidate = response.candidates?.[0];
      const audioPart = candidate?.content?.parts?.[0];
      const base64Audio = audioPart?.inlineData?.data;

      if (!base64Audio) {
        throw new Error('No audio data returned by model.');
      }

      res.json({ audioBase64: base64Audio });
    } catch (error) {
      console.error('Error generating dialogue:', error);
      const formatted = formatGeminiError(error, 'Failed to generate dialogue audio. Please try again.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    const { base64Data, mimeType, options } = req.body as {
      base64Data?: string;
      mimeType?: string;
      options?: TranscribeOptions;
    };

    if (!base64Data) {
      res.status(400).json({ error: 'Media payload is required for transcription.' });
      return;
    }

    if (!getConfiguredApiKey()) {
      res.status(500).json({ error: MISSING_KEY_ERROR_MESSAGE });
      return;
    }

    const { ai } = getAiClients();

    const mode = options?.mode || 'verbatim';
    const includeTimestamps = options?.timestamps !== false;
    const includeDiarization = options?.speakerDiarization !== false;
    const targetLanguage = options?.targetLanguage || 'auto';

    let instructionPrompt = '';

    if (mode === 'verbatim') {
      instructionPrompt = `You are an elite, audio forensic transcription specialist.
Provide a highly accurate, verbatim word-for-word transcript of the provided audio or video media.
Guidelines:
${includeTimestamps ? '- Include timestamps in format [MM:SS] at the beginning of each turn or significant pause.' : '- Do not include timestamps.'}
${includeDiarization ? "- Identify distinct speakers clearly (e.g. 'Speaker 1:', 'Speaker 2:', or use their actual names if explicitly mentioned)." : '- Format as continuous spoken flow.'}
- Capture and tag audible stage reactions in square brackets: [laughs], [sighs], [whispering], [clears throat], [pause 1s], [stutter].
- Preserve exact wording, false starts, and hesitations without smoothing them out.`;
    } else if (mode === 'clean') {
      instructionPrompt = `You are a professional editorial transcriptionist.
Provide a polished, crystal-clear, grammatical transcript of the provided audio or video.
Guidelines:
- Remove verbal filler words ('um', 'uh', 'you know', 'like', 'sort of'), stuttering, and false starts.
- Fix broken grammar while fully respecting the speaker's original intent and tone.
${includeDiarization ? "- Retain speaker labels (e.g. 'Speaker 1:', 'Speaker 2:')." : ''}
- Organize into well-structured, readable paragraphs.`;
    } else if (mode === 'summary') {
      instructionPrompt = `You are an executive intelligence analyst.
Analyze the provided audio or video recording thoroughly and return an executive intelligence report formatted in Markdown:
1. # Executive Summary (2-3 paragraphs explaining the core premise and outcomes).
2. ## Key Takeaways & Topics (Bulleted breakdown of essential insights).
3. ## Decisions & Action Items (Numbered list of actionable next steps, with assigned names/roles if identified).
4. ## Notable Quotes (Key statements made during the transmission).`;
    } else if (mode === 'srt') {
      instructionPrompt = `You are a professional subtitle and closed-captioning engineer.
Generate a valid, syntactically perfect SubRip Subtitle (.srt) file based on the spoken audio.
Format requirements:
1
00:00:01,000 --> 00:00:04,500
Subtitle text here...

2
00:00:05,000 --> 00:00:08,200
Next subtitle line...

Important:
- Keep subtitle lines concise (max 38 characters per line, max 2 lines per cue).
- Output ONLY the raw SRT format lines. Do not wrap in markdown code blocks (\`\`\`srt).`;
    }

    if (targetLanguage === 'nl') {
      instructionPrompt += '\n\nLanguage Directive: Translate the entire resulting transcript/report into natural, professional Dutch (Nederlands).';
    } else if (targetLanguage === 'en') {
      instructionPrompt += '\n\nLanguage Directive: Translate the entire resulting transcript/report into fluent, professional English.';
    } else {
      instructionPrompt += '\n\nLanguage Directive: Transcribe in the original spoken language of the audio (e.g. Dutch if Dutch, English if English).';
    }

    instructionPrompt += '\n\nReturn clean text with no additional introductory commentary.';

    const resolvedMimeType = mimeType || 'audio/webm';
    const model = resolvedMimeType.startsWith('video/')
      ? 'gemini-4-hydrogen'
      : 'gemini-3.5-transcribe';

    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                data: base64Data,
                mimeType: resolvedMimeType,
              },
            },
            {
              text: instructionPrompt,
            },
          ],
        },
      });

      res.json({ text: response.text || '' });
    } catch (error) {
      console.error('Error transcribing media:', error);
      const formatted = formatGeminiError(error, 'Failed to transcribe the media file. Please try again.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Speech Tool server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
