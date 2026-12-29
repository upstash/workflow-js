import { describe, test, expect } from "bun:test";
import {
  getWorkflowRunId,
  getUserIdFromToken,
  getQStashUrl,
  decodeBase64,
  binaryStringToBytes,
} from "./utils";
import { Client } from "@upstash/qstash";
import { WorkflowError } from "./error";
import { MOCK_QSTASH_SERVER_URL } from "./test-utils";

describe("getWorkflowRunId", () => {
  test("should return random with no id", () => {
    const workflowRunId = getWorkflowRunId();
    expect(workflowRunId.length).toBe(25);
    expect(workflowRunId.slice(0, 4)).toBe("wfr_");
  });

  test("should return with given id", () => {
    const workflowRunId = getWorkflowRunId("my-id");
    expect(workflowRunId.length).toBe(9);
    expect(workflowRunId).toBe("wfr_my-id");
  });
});

describe("decodeBase64", () => {
  test("should decode simple base64 string", () => {
    const encoded = btoa("Hello World");
    const decoded = decodeBase64(encoded);
    expect(decoded).toBe("Hello World");
  });

  test("should decode base64 with unicode characters", () => {
    const originalText = "Hello 世界 🌍";
    const uint8Array = new TextEncoder().encode(originalText);
    const binString = Array.from(uint8Array, (byte) => String.fromCodePoint(byte)).join("");
    const encoded = btoa(binString);
    const decoded = decodeBase64(encoded);
    expect(decoded).toBe(originalText);
  });

  describe("matches the previous per-character implementation", () => {
    const previousDecodeBase64 = (base64: string) => {
      const binString = atob(base64);
      // @ts-expect-error m will always be defined
      const intArray = Uint8Array.from(binString, (m) => m.codePointAt(0));
      return new TextDecoder().decode(intArray);
    };
    const toBase64 = (bytes: Uint8Array) => {
      let binString = "";
      for (const byte of bytes) binString += String.fromCharCode(byte);
      return btoa(binString);
    };
    const utf8 = (text: string) => new TextEncoder().encode(text);

    let seed = 42;
    const randomBytes = (length: number) =>
      Uint8Array.from({ length }, () => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return seed % 256;
      });

    const samples: [string, Uint8Array][] = [
      ["empty input", new Uint8Array()],
      ["every byte value", Uint8Array.from({ length: 256 }, (_, index) => index)],
      ["leading byte order mark", utf8("\uFEFFtext after a BOM")],
      ["multi-byte characters", utf8("Hello 世界 🌍 𠮷 café")],
      ["invalid UTF-8", new Uint8Array([0x41, 0xff, 0xfe, 0xc0, 0x80, 0x42])],
      ["truncated 3-byte sequence", new Uint8Array([0x61, 0xe4, 0xb8])],
      ["truncated 4-byte sequence", new Uint8Array([0xf0, 0x9f, 0x8c])],
      ["large JSON step", utf8(JSON.stringify({ out: "step output 世界 🌍 ".repeat(50_000) }))],
      ...Array.from({ length: 30 }, (_, index): [string, Uint8Array] => [
        `random bytes #${index}`,
        randomBytes(1 + index * 997),
      ]),
    ];

    const withoutBuffer = <T>(run: () => T): T => {
      const original = globalThis.Buffer;
      // @ts-expect-error simulate a runtime without Buffer
      globalThis.Buffer = undefined;
      try {
        return run();
      } finally {
        globalThis.Buffer = original;
      }
    };

    for (const [name, bytes] of samples) {
      test(name, () => {
        const encoded = toBase64(bytes);
        const expected = previousDecodeBase64(encoded);
        expect(decodeBase64(encoded)).toBe(expected);
        expect(withoutBuffer(() => decodeBase64(encoded))).toBe(expected);
      });
    }

    test("binaryStringToBytes returns the same bytes with and without Buffer", () => {
      const binString = atob(toBase64(randomBytes(4096)));
      // @ts-expect-error m will always be defined
      const expected = Uint8Array.from(binString, (m) => m.codePointAt(0));
      expect(new Uint8Array(binaryStringToBytes(binString))).toEqual(expected);
      expect(withoutBuffer(() => binaryStringToBytes(binString))).toEqual(expected);
    });
  });

  test("should still throw on invalid base64", () => {
    expect(() => decodeBase64("not valid base64!")).toThrow();
  });

  test("should fallback to atob on decode error", () => {
    // Create a base64 string that would cause decode issues but atob can handle
    const encoded = btoa("Simple ASCII");
    const decoded = decodeBase64(encoded);
    expect(decoded).toBe("Simple ASCII");
  });
});

describe("getUserIdFromToken", () => {
  test("should extract userId from valid token", () => {
    const userId = "user_123456";
    const tokenPayload = JSON.stringify({ UserID: userId });
    const encodedToken = btoa(tokenPayload);

    const client = new Client({
      baseUrl: MOCK_QSTASH_SERVER_URL,
      token: encodedToken,
    });

    const extractedUserId = getUserIdFromToken(client);
    expect(extractedUserId).toBe(userId);
  });

  test("should throw error when token has no userId", () => {
    const tokenPayload = JSON.stringify({ SomeOtherField: "value" });
    const encodedToken = btoa(tokenPayload);

    const client = new Client({
      baseUrl: MOCK_QSTASH_SERVER_URL,
      token: encodedToken,
    });

    expect(() => getUserIdFromToken(client)).toThrow(
      new WorkflowError(
        "Failed to decode QStash token while running create webhook step: QStash token payload does not contain userId"
      )
    );
  });

  test("should throw error when token is invalid JSON", () => {
    const encodedToken = btoa("not-valid-json");

    const client = new Client({
      baseUrl: MOCK_QSTASH_SERVER_URL,
      token: encodedToken,
    });

    const throws = () => getUserIdFromToken(client);
    expect(throws).toThrow(WorkflowError);
    expect(throws).toThrow("Failed to decode QStash token while running create webhook step:");
  });
});

describe("getQStashUrl", () => {
  test("should extract baseUrl from QStash client", () => {
    const customUrl = "https://custom-qstash.upstash.io";
    const client = new Client({
      baseUrl: customUrl,
      token: "test-token",
    });

    const extractedUrl = getQStashUrl(client);
    expect(extractedUrl).toBe(customUrl);
  });
});
