import { describe, expect, it } from "vitest";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { assertSafeKey, objectKey, ownerFromKey } from "@/lib/storage";
import { registerSchema, loginSchema, createProjectSchema, generateStorySchema, renderRequestSchema } from "@/lib/validation/schemas";
import { wordCount, slugify, hashSeed, formatBytes } from "@/lib/util/text";

describe("password handling", () => {
  it("hashes with scrypt and verifies", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("wrong password entirely", hash)).toBe(false);
  });

  it("produces a different hash for the same password (unique salt)", async () => {
    const a = await hashPassword("same password value");
    const b = await hashPassword("same password value");
    expect(a).not.toBe(b);
  });

  it("rejects malformed stored hashes without throwing", async () => {
    expect(await verifyPassword("x", null)).toBe(false);
    expect(await verifyPassword("x", "not-a-hash")).toBe(false);
    expect(await verifyPassword("x", "scrypt$1$2$3$4")).toBe(false);
  });

  it("enforces a minimum password policy", () => {
    expect(passwordProblem("short")).toMatch(/10 characters/);
    expect(passwordProblem("aaaaaaaaaaaa")).toMatch(/repeated/);
    expect(passwordProblem("password1234")).toMatch(/common/);
    expect(passwordProblem("a-reasonably-long-passphrase")).toBeNull();
  });
});

describe("storage key safety", () => {
  it("rejects traversal and absolute keys", () => {
    for (const bad of ["../etc/passwd", "/etc/passwd", "a/../../b", "a\\b", "u/x/../y", ""]) {
      expect(() => assertSafeKey(bad)).toThrow();
    }
  });

  it("accepts generated keys", () => {
    const key = objectKey("11111111-1111-4111-8111-111111111111", "audio", "scene-1.wav");
    expect(() => assertSafeKey(key)).not.toThrow();
    expect(key.startsWith("u/11111111-1111-4111-8111-111111111111/audio/")).toBe(true);
  });

  it("extracts the owning user from a key", () => {
    const key = "u/11111111-1111-4111-8111-111111111111/images/scene-0.png";
    expect(ownerFromKey(key)).toBe("11111111-1111-4111-8111-111111111111");
    expect(ownerFromKey("public/logo.png")).toBeNull();
  });

  it("strips hostile characters from uploaded filenames", () => {
    const key = objectKey("22222222-2222-4222-8222-222222222222", "uploads", "../../evil;rm -rf.png");
    expect(key).not.toContain("..");
    expect(key).not.toContain(";");
  });
});

describe("input validation", () => {
  it("normalises and validates registration input", () => {
    const parsed = registerSchema.parse({ email: "  USER@Example.COM ", password: "a-long-enough-password", displayName: "Bibek" });
    expect(parsed.email).toBe("user@example.com");
  });

  it("rejects short passwords and bad emails", () => {
    expect(() => registerSchema.parse({ email: "not-an-email", password: "a-long-enough-password", displayName: "X" })).toThrow();
    expect(() => registerSchema.parse({ email: "a@b.co", password: "short", displayName: "X" })).toThrow();
  });

  it("rejects unknown fields in project creation", () => {
    const parsed = createProjectSchema.parse({ title: "Test", genre: "mystery" });
    expect(parsed.format).toBe("long");
    expect(() => createProjectSchema.parse({ title: "x" })).toThrow();
  });

  it("validates story configuration bounds", () => {
    const ok = {
      genre: "mystery",
      durationMinutes: 10,
      setting: "a village with one road in",
    };
    expect(generateStorySchema.parse({ config: ok }).config.durationMinutes).toBe(10);
    expect(() => generateStorySchema.parse({ config: { ...ok, durationMinutes: 500 } })).toThrow();
  });

  it("clamps render options to allowed values", () => {
    expect(renderRequestSchema.parse({}).profile).toBe("long");
    expect(() => renderRequestSchema.parse({ profile: "square" })).toThrow();
    expect(() => renderRequestSchema.parse({ musicVolume: 5 })).toThrow();
  });

  it("requires authentication input to be present", () => {
    expect(() => loginSchema.parse({ email: "a@b.co" })).toThrow();
  });
});

describe("text utilities", () => {
  it("counts words and slugifies", () => {
    expect(wordCount("one two  three\nfour")).toBe(4);
    expect(slugify("The Second Hour!")).toBe("the-second-hour");
    expect(slugify("!!!")).toBe("untitled");
  });

  it("is stable for hashing and formatting", () => {
    expect(hashSeed("abc")).toBe(hashSeed("abc"));
    expect(hashSeed("abc")).not.toBe(hashSeed("abd"));
    expect(formatBytes(1536)).toBe("1.5 KB");
  });
});
