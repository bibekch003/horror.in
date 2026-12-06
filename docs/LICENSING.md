# Licensing rules

The platform stores licence metadata for every audio asset and reference source. It never infers that
something is usable.

## Music and sound effects

Each row in `music_assets` carries `licence_type`, `licence_url`, `attribution`, `commercial_use` and
`verified`.

- Importing an asset records the licence **as stated by the user** and sets `verified = false`.
- A track is only offered as a render music bed when `verified = true` **and** `commercial_use = true`.
  The render handler refuses anything else and fails the job with a clear message.
- Verification is an administrator action. There is no automatic verification, and no claim that
  "available online" means "usable commercially".
- The library ships **empty**. No third-party audio is bundled, because bundling audio with unclear
  provenance is exactly the failure this system is designed to avoid.

Adding a verified asset:

```sql
INSERT INTO music_assets (title, kind, category, mood, storage_key, duration_seconds,
                          licence_type, licence_url, attribution, commercial_use, verified, verified_at)
VALUES ('Low Hum', 'music', 'dark_ambient', ARRAY['dread'], 'library/low-hum.wav', 180,
        'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Recorded in-house', true, true, now());
```

## Reference material

`reference_sources` records where knowledge came from. Uploaded or discovered material starts at
`status = 'pending_review'` and is excluded from generation until an administrator approves it.
Duplicate content is detected by SHA-256 of the body and rejected.

Only craft knowledge (structure, pacing, technique) is used to steer prompts. Copyrighted story text is
never ingested automatically and never redistributed.

## Generated content

The platform does not grant commercial rights over model output; those rights depend on the provider's
terms. The UI says so rather than implying ownership. Users are responsible for the terms of whichever
provider they configure.
