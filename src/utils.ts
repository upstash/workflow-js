import { WorkflowError, WorkflowNonRetryableError } from "./error";
import type { FlowControl } from "@upstash/qstash";
import { WorkflowClient } from "./types";
import { toPathSegment } from "./client/utils";

const NANOID_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_";
const NANOID_LENGTH = 21;

const RESOURCE_NAME_PATTERN = /^[a-zA-Z0-9\-_.]+$/;

export function validateLabel(label: string | string[] | undefined): void {
  if (label === undefined) return;

  const labels = Array.isArray(label) ? label : [label];
  if (labels.length === 0) {
    throw new WorkflowNonRetryableError("Invalid label: label array must not be empty.");
  }

  for (const value of labels) {
    if (!RESOURCE_NAME_PATTERN.test(value)) {
      throw new WorkflowNonRetryableError(
        `Invalid label "${value}": must be alphanumeric, hyphen, underscore, or period.`
      );
    }
  }
}

/**
 * Serializes a label (string or array of strings) into the header value.
 * Arrays are joined with `,` so multiple labels can be sent in a single
 * `Upstash-Label` header.
 */
export function serializeLabel(label: string | string[]): string {
  return Array.isArray(label) ? label.join(",") : label;
}

export function validateFlowControl(flowControl: FlowControl | undefined): void {
  if (flowControl?.key !== undefined && !RESOURCE_NAME_PATTERN.test(flowControl.key)) {
    throw new WorkflowNonRetryableError(
      `Invalid flow control key "${flowControl.key}": must be alphanumeric, hyphen, underscore, or period.`
    );
  }
}

function getRandomInt() {
  return Math.floor(Math.random() * NANOID_CHARS.length);
}

/**
 * @param length length of the generated id
 */
export function nanoid(length: number = NANOID_LENGTH): string {
  return Array.from({ length })
    .map(() => NANOID_CHARS[getRandomInt()])
    .join("");
}

/**
 * @param id optional id to use as suffix
 */
export function getWorkflowRunId(id?: string): string {
  return toPathSegment(`wfr_${id ?? nanoid()}`, "Workflow run id");
}

/**
 * Converts the binary string `atob` returns (one character, 0-255, per byte)
 * to bytes without calling a function per character: every workflow request
 * decodes its whole step history here, so a per-character callback made each
 * request cost tens of nanoseconds per byte of history.
 */
export function binaryStringToBytes(binString: string): Uint8Array {
  if (typeof Buffer === "function") {
    // latin1 maps each character code 0-255 to the same byte value.
    return Buffer.from(binString, "latin1");
  }
  const bytes = new Uint8Array(binString.length);
  for (let index = 0; index < binString.length; index++) {
    bytes[index] = binString.charCodeAt(index);
  }
  return bytes;
}

/**
 * When the base64 string has unicode characters, atob doesn't decode
 * them correctly since it only outputs ASCII characters. Therefore,
 * instead of using atob, we properly decode them.
 *
 * If the decoding into unicode somehow fails, returns the result of atob
 *
 * https://developer.mozilla.org/en-US/docs/Glossary/Base64#the_unicode_problem
 *
 * @param base64 encoded string
 */
export function decodeBase64(base64: string) {
  const binString = atob(base64);
  try {
    return new TextDecoder().decode(binaryStringToBytes(binString));
  } catch (error) {
    // this error should never happen essentially. It's only a failsafe
    console.warn(
      `Upstash Qstash: Failed while decoding base64 "${base64}".` +
        ` Decoding with atob and returning it instead. ${error}`
    );
    return binString;
  }
}

/**
 * @param qstashClient QStash client to extract user ID from
 */
export function getUserIdFromToken(qstashClient: WorkflowClient): string {
  try {
    const token = (qstashClient as WorkflowClient & { token: string }).token;
    const decodedToken = decodeBase64(token);
    const tokenPayload = JSON.parse(decodedToken) as { UserID: string };
    const userId = tokenPayload.UserID;

    if (!userId) {
      throw new WorkflowError("QStash token payload does not contain userId");
    }
    return userId;
  } catch (error) {
    throw new WorkflowError(
      `Failed to decode QStash token while running create webhook step: ${(error as Error).message}`
    );
  }
}

/**
 * @param qstashClient QStash client to extract URL from
 */
export function getQStashUrl(qstashClient: WorkflowClient): string {
  try {
    const requester = qstashClient.http;
    const baseUrl = (requester as typeof requester & { baseUrl: string }).baseUrl;

    if (!baseUrl) {
      throw new WorkflowError("QStash client does not have a baseUrl");
    }
    return baseUrl;
  } catch (error) {
    throw new WorkflowError(`Failed to get QStash URL from client: ${(error as Error).message}`);
  }
}

export function getEventId(): string {
  return `evt_${nanoid(15)}`;
}

export function stringifyBody(body: unknown): string | undefined {
  if (body === undefined) {
    return undefined;
  }
  if (typeof body === "string") {
    return body;
  }
  return JSON.stringify(body);
}
