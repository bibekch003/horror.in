# Providers

Every integration is an interface with multiple implementations. Selecting one is an environment
variable, not a code change.

## LLM (story generation)

| id | Env | Works with |
| --- | --- | --- |
| `local` (default) | — | Built-in deterministic engine. No key, no network. |
| `openai-compatible` | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | OpenAI, Groq, Together, OpenRouter, LM Studio, vLLM |
| `gemini` | `LLM_API_KEY`, `LLM_MODEL` | Google Generative Language API |
| `ollama` | `LLM_BASE_URL`, `LLM_MODEL` | Local models via Ollama |

If the configured provider fails (timeout, HTTP error, unparseable JSON), the request falls back to the
local engine and the story records `engine_note` with the reason. The UI shows which engine wrote the
text — a fallback is never presented as the requested model.

## TTS (narration)

| id | Env | Quality label |
| --- | --- | --- |
| `local-preview` (default) | — | `preview` — offline formant synthesis |
| `openai-compatible` | `TTS_BASE_URL`, `TTS_API_KEY`, `TTS_MODEL` | `production` |
| `kokoro` | `TTS_BASE_URL` (Kokoro-FastAPI is OpenAI-compatible) | `production` |
| `piper` | `TTS_BASE_URL` (`/synthesize`) | `production` |
| `elevenlabs` | `TTS_API_KEY`, `TTS_VOICE` | `production` |

`audio_assets.quality` stores the label and the Voice tab displays it. The built-in voice is robotic
formant synthesis: it gives correct timing and intelligible-ish speech so the pipeline can be built and
previewed offline, and it is labelled `preview` everywhere.

Narration is chunked at sentence boundaries (320 chars) and concatenated with a short breath between
chunks. Every chunk of a scene uses identical voice settings, which is what keeps the narrator
consistent across a story.

## Image

| id | Env | Quality label |
| --- | --- | --- |
| `placeholder` (default) | — | `placeholder` — deterministic procedural art |
| `openai-compatible` | `IMAGE_BASE_URL`, `IMAGE_API_KEY`, `IMAGE_MODEL` | `production` |
| `stability` | `IMAGE_API_KEY` | `production` |

Placeholder frames are atmospheric storyboard art, not AI images, and `image_assets.quality` says
`placeholder`.

## Video

FFmpeg only, in the media worker. 1920×1080 (16:9) or 1080×1920 (9:16), H.264 + AAC MP4. A
`previewQuality` flag produces a 360p/10 fps draft for quick checks; the master render is always full
resolution. `RENDER_FPS` and `RENDER_PRESET` tune throughput for small hosts.

## Storage

| id | Env |
| --- | --- |
| `local` (default) | `STORAGE_LOCAL_DIR` |
| `s3` | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| `supabase` | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET` |

All drivers use the same key layout (`u/<owner>/<kind>/...`) and are served only through
`/api/assets/[...key]`, which re-checks ownership.

## Authentication

Session-based, built in (scrypt + PostgreSQL sessions). It is isolated behind
`src/lib/auth/session.ts`, so an OAuth/OIDC adapter can be added without touching feature code.

## Adding a provider

1. Implement the interface (`LlmProvider`, `TtsProvider`, `ImageProvider`, `Storage`).
2. Add it to the catalogue so the UI can show whether it is configured.
3. Add one env value to `.env.example` and this table.
4. Add a test that exercises request shaping against a stub server.

No call site changes: the story engine, worker handlers and storage consumers only see the interface.
