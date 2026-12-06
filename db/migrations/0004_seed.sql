-- 0004_seed.sql — feature flags and original craft knowledge.
-- Deliberately contains NO third-party story text and NO unverified licences.

INSERT INTO feature_flags (key, enabled, description) VALUES
  ('billing', false, 'Payment processing — disabled until legal/financial setup is complete'),
  ('external_llm', true, 'Allow users to select an external LLM provider when configured'),
  ('shorts', true, 'AI Shorts generator'),
  ('thumbnails', true, 'Thumbnail and YouTube metadata studio'),
  ('reference_discovery', false, 'Periodic discovery of new reference material (requires review queue)'),
  ('maintenance_mode', false, 'Blocks non-admin writes')
ON CONFLICT (key) DO NOTHING;

INSERT INTO knowledge_entries (id, kind, title, content, tags, approved) VALUES
  ('11111111-1111-4111-8111-111111111111', 'structure_analysis',
   'Horror escalation ladder',
   'Horror works by narrowing the character''s options rather than adding monsters. Each beat should remove one escape: the phone loses signal, then the car will not start, then the road loops back. Escalate by removing agency, not by raising volume.',
   ARRAY['structure','escalation','suspense'], true),
  ('11111111-1111-4111-8111-111111111112', 'narrative_pattern',
   'Dread through the ordinary',
   'Place one wrong detail inside a fully normal room: a chair facing the wall, a kettle still warm, a photograph with one extra person. The reader supplies the fear; the writer only supplies the anomaly.',
   ARRAY['dread','atmosphere','restraint'], true),
  ('11111111-1111-4111-8111-111111111113', 'craft_note',
   'Sound-first scene openings',
   'Open scenes on a sound rather than a description. Sound is pre-verbal and arrives before the reader has built a defence. A sustained low hum under dialogue reads as pressure without naming a threat.',
   ARRAY['sound','opening','immersion'], true),
  ('11111111-1111-4111-8111-111111111114', 'genre_knowledge',
   'Folk horror mechanics',
   'Folk horror derives tension from social obligation: the community is polite, generous and entirely closed. The horror is that participation is the price of belonging, and refusal is punished by the group rather than by a monster.',
   ARRAY['folk_horror','community','obligation'], true),
  ('11111111-1111-4111-8111-111111111115', 'structure_analysis',
   'Short-form hook construction',
   'For vertical shorts the first two sentences must establish a concrete place, a named person and a promise of consequence. Avoid weather openings; open on an action already in progress.',
   ARRAY['shorts','hook','vertical'], true)
ON CONFLICT (id) DO NOTHING;
