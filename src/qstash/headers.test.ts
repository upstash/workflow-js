import { describe, expect, test } from "bun:test";
import { Client } from "@upstash/qstash";
import { ok } from "neverthrow";
import { getHeaders } from "./headers";
import { WorkflowContext } from "../context";
import {
  BaseLazyStep,
  LazyCallStep,
  LazyFunctionStep,
  LazyInvokeStep,
  LazySleepStep,
} from "../context/steps";
import { MOCK_QSTASH_SERVER_URL, mockQStashServer, WORKFLOW_ENDPOINT } from "../test-utils";
import type { CallSettings } from "../types";
import { handleThirdPartyCallResult } from "../workflow-requests";

const workflowRunId = "wfr-id";
const CALLBACK_CONTENT_TYPE = "Upstash-Callback-Forward-Upstash-Workflow-ContentType";

const workflowConfig = {
  workflowRunId,
  workflowUrl: WORKFLOW_ENDPOINT,
  workflowRunCreatedAt: 0,
};

const getContext = () =>
  new WorkflowContext({
    qstashClient: new Client({ baseUrl: "https://mock-qstash.com", token: "myToken" }),
    workflowRunId,
    workflowRunCreatedAt: 0,
    headers: new Headers() as Headers,
    steps: [],
    url: WORKFLOW_ENDPOINT,
    initialPayload: undefined,
  });

/**
 * builds the headers sent to QStash for a context.call step
 */
const getCallHeaders = async (settings: Omit<CallSettings, "url">) => {
  const context = getContext();
  const lazyStep = new LazyCallStep({
    context,
    stepName: "call-step",
    url: "https://some-endpoint.com",
    retries: 0,
    ...settings,
  });
  return lazyStep.getHeaders({
    context,
    step: await lazyStep.getResultStep(1, 1),
    invokeCount: 0,
  });
};

/**
 * builds the base headers of a step, with the headers of the workflow request
 */
const getStepHeaders = async (
  createStep: (context: WorkflowContext) => BaseLazyStep,
  userHeaders: Record<string, string>
) => {
  const lazyStep = createStep(getContext());
  return getHeaders({
    initHeaderValue: "false",
    workflowConfig,
    userHeaders: new Headers(userHeaders) as Headers,
    stepInfo: { step: await lazyStep.getResultStep(1, 1), lazyStep },
  });
};

const createCallStep =
  (settings: Omit<CallSettings, "url">) =>
  (context: WorkflowContext): BaseLazyStep =>
    new LazyCallStep({
      context,
      stepName: "call-step",
      url: "https://some-endpoint.com",
      retries: 0,
      ...settings,
    });

/**
 * returns the header keys matching the given name case-insensitively
 */
const findKeys = (headers: Record<string, string>, name: string) =>
  Object.keys(headers).filter((key) => key.toLowerCase() === name.toLowerCase());

describe("content-type of context.call", () => {
  test("should not send a content-type for a call without body", async () => {
    const { headers, contentType } = await getCallHeaders({ method: "GET" });

    expect(findKeys(headers, "content-type")).toEqual([]);
    expect(findKeys(headers, "Upstash-Forward-Content-Type")).toEqual([]);
    expect(contentType).toBe("application/json");
    expect(headers[CALLBACK_CONTENT_TYPE]).toBe("application/json");
  });

  test("should not inherit the content-type of the workflow request", async () => {
    const { headers, contentType } = await getStepHeaders(createCallStep({ method: "GET" }), {
      "Content-Type": "text/plain",
    });

    expect(findKeys(headers, "content-type")).toEqual([]);
    // the callback still carries a content type
    expect(contentType).toBe("text/plain");
  });

  test.each(["hello", ""])("should default to json when a body %j is sent", async (body) => {
    const { headers, contentType } = await getCallHeaders({ method: "POST", body });

    expect(headers["content-type"]).toBe("application/json");
    expect(contentType).toBe("application/json");
    expect(headers[CALLBACK_CONTENT_TYPE]).toBe("application/json");

    const stepHeaders = await getStepHeaders(createCallStep({ method: "POST", body }), {
      "Content-Type": "text/plain",
    });
    expect(stepHeaders.headers["content-type"]).toBe("application/json");
    expect(stepHeaders.contentType).toBe("application/json");
  });

  test.each(["Content-Type", "content-type"])(
    "should keep an explicit %s even without body",
    async (key) => {
      const settings = { method: "GET", headers: { [key]: "text/plain" } } as const;
      const { headers, contentType } = await getCallHeaders(settings);

      expect(headers["content-type"]).toBe("text/plain");
      expect(headers[`Upstash-Forward-${key}`]).toBe("text/plain");
      expect(contentType).toBe("text/plain");
      expect(headers[CALLBACK_CONTENT_TYPE]).toBe("text/plain");

      const stepHeaders = await getStepHeaders(createCallStep(settings), {
        "Content-Type": "application/xml",
      });
      expect(stepHeaders.headers["content-type"]).toBe("text/plain");
      expect(stepHeaders.contentType).toBe("text/plain");
    }
  );

  test.each(["", "   "])("should omit a content-type cleared with %j", async (value) => {
    const { headers, contentType } = await getCallHeaders({
      method: "POST",
      body: "hello",
      headers: { "Content-Type": value },
    });

    expect(findKeys(headers, "content-type")).toEqual([]);
    expect(findKeys(headers, "Upstash-Forward-Content-Type")).toEqual([]);
    expect(contentType).toBe("application/json");
    expect(headers[CALLBACK_CONTENT_TYPE]).toBe("application/json");
  });

  test("should omit nullish header values instead of stringifying them", async () => {
    const { headers } = await getCallHeaders({
      method: "POST",
      body: "hello",
      headers: {
        "Content-Type": undefined,
        "X-Optional": null,
        "X-Present": "value",
      } as unknown as Record<string, string>,
    });

    expect(findKeys(headers, "content-type")).toEqual([]);
    expect(findKeys(headers, "Upstash-Forward-Content-Type")).toEqual([]);
    expect(findKeys(headers, "Upstash-Forward-X-Optional")).toEqual([]);
    expect(headers["Upstash-Forward-X-Present"]).toBe("value");
    expect(Object.values(headers)).not.toContain("undefined");
    expect(Object.values(headers)).not.toContain("null");
    expect(headers[CALLBACK_CONTENT_TYPE]).toBe("application/json");
  });

  test("should not treat the strings 'undefined' and 'null' as cleared", async () => {
    const { headers } = await getCallHeaders({
      method: "GET",
      headers: { "Content-Type": "null", "X-Header": "undefined" },
    });

    expect(headers["content-type"]).toBe("null");
    expect(headers["Upstash-Forward-Content-Type"]).toBe("null");
    expect(headers["Upstash-Forward-X-Header"]).toBe("undefined");
  });

  test("should let the last content-type win when it is cleared", async () => {
    const { headers } = await getCallHeaders({
      method: "GET",
      headers: { "Content-Type": "text/plain", "content-type": "" },
    });

    expect(findKeys(headers, "content-type")).toEqual([]);
    expect(findKeys(headers, "Upstash-Forward-Content-Type")).toEqual([]);
  });

  test("should let the last content-type win when both are non-empty", async () => {
    const { headers, contentType } = await getCallHeaders({
      method: "GET",
      headers: { "Content-Type": "text/plain", "content-type": "application/xml" },
    });

    expect(headers["content-type"]).toBe("application/xml");
    expect(findKeys(headers, "Upstash-Forward-Content-Type")).toEqual([
      "Upstash-Forward-content-type",
    ]);
    expect(headers["Upstash-Forward-content-type"]).toBe("application/xml");
    expect(contentType).toBe("application/xml");
  });

  test("should omit content-type when explicitly set to null", async () => {
    const { headers, contentType } = await getCallHeaders({
      method: "POST",
      body: "hello",
      headers: { "Content-Type": null } as unknown as Record<string, string>,
    });

    expect(findKeys(headers, "content-type")).toEqual([]);
    expect(findKeys(headers, "Upstash-Forward-Content-Type")).toEqual([]);
    expect(contentType).toBe("application/json");
    expect(headers[CALLBACK_CONTENT_TYPE]).toBe("application/json");
  });

  test("should respect LazyCallStep rules even when useJSONContent is true", async () => {
    const bodilessStep = createCallStep({ method: "GET" })(getContext());
    const bodiless = getHeaders({
      initHeaderValue: "false",
      workflowConfig: { ...workflowConfig, useJSONContent: true },
      stepInfo: { step: await bodilessStep.getResultStep(1, 1), lazyStep: bodilessStep },
    });
    expect(findKeys(bodiless.headers, "content-type")).toEqual([]);

    const explicitStep = createCallStep({
      method: "POST",
      body: "hello",
      headers: { "Content-Type": "text/plain" },
    })(getContext());
    const explicit = getHeaders({
      initHeaderValue: "false",
      workflowConfig: { ...workflowConfig, useJSONContent: true },
      stepInfo: { step: await explicitStep.getResultStep(1, 1), lazyStep: explicitStep },
    });
    expect(explicit.headers["content-type"]).toBe("text/plain");
    expect(explicit.contentType).toBe("text/plain");

    const clearedStep = createCallStep({
      method: "POST",
      body: "hello",
      headers: { "Content-Type": "" },
    })(getContext());
    const cleared = getHeaders({
      initHeaderValue: "false",
      workflowConfig: { ...workflowConfig, useJSONContent: true },
      stepInfo: { step: await clearedStep.getResultStep(1, 1), lazyStep: clearedStep },
    });
    expect(findKeys(cleared.headers, "content-type")).toEqual([]);
  });

  test("should handle callback return when external call omitted content-type", async () => {
    const { headers } = await getCallHeaders({ method: "GET" });
    const token = "myToken";
    const client = new Client({ baseUrl: MOCK_QSTASH_SERVER_URL, token });
    const callbackRequest = new Request(WORKFLOW_ENDPOINT, {
      method: "POST",
      headers: {
        "Upstash-Workflow-Callback": headers["Upstash-Callback-Forward-Upstash-Workflow-Callback"],
        "Upstash-Workflow-RunId": headers["Upstash-Callback-Workflow-RunId"],
        "Upstash-Workflow-StepId": headers["Upstash-Callback-Forward-Upstash-Workflow-StepId"],
        "Upstash-Workflow-StepName": headers["Upstash-Callback-Forward-Upstash-Workflow-StepName"],
        "Upstash-Workflow-StepType": headers["Upstash-Callback-Forward-Upstash-Workflow-StepType"],
        "Upstash-Workflow-Concurrent":
          headers["Upstash-Callback-Forward-Upstash-Workflow-Concurrent"],
        "Upstash-Workflow-ContentType":
          headers["Upstash-Callback-Forward-Upstash-Workflow-ContentType"],
        "Upstash-Workflow-Invoke-Count": "0",
      },
      body: JSON.stringify({ status: 200, maxRetries: 0, header: {}, body: btoa("ok") }),
    });

    await mockQStashServer({
      execute: async () => {
        const result = await handleThirdPartyCallResult({
          request: callbackRequest,
          requestPayload: await callbackRequest.text(),
          client,
          workflowUrl: WORKFLOW_ENDPOINT,
        });
        expect(result).toEqual(ok("is-call-return"));
      },
      responseFields: { status: 200, body: { messageId: "msg-id" } },
      receivesRequest: {
        method: "POST",
        url: `${MOCK_QSTASH_SERVER_URL}/v2/publish/${WORKFLOW_ENDPOINT}`,
        token,
        body: {
          stepId: 1,
          stepName: "call-step",
          stepType: "Call",
          out: JSON.stringify({ status: 200, body: "ok", header: {} }),
          concurrent: 1,
        },
      },
    });
  });
});

describe("content-type of other steps", () => {
  test("should use the content-type of the workflow request", () => {
    const { headers, contentType } = getHeaders({
      initHeaderValue: "true",
      workflowConfig,
      userHeaders: new Headers({ "Content-Type": "text/plain" }) as Headers,
    });

    expect(headers["content-type"]).toBe("text/plain");
    expect(contentType).toBe("text/plain");
  });

  test("should default to json without a workflow request content-type", () => {
    const { headers, contentType } = getHeaders({
      initHeaderValue: "true",
      workflowConfig,
    });

    expect(headers["content-type"]).toBe("application/json");
    expect(contentType).toBe("application/json");
  });

  test("should use json with useJSONContent", () => {
    const { headers, contentType } = getHeaders({
      initHeaderValue: "true",
      workflowConfig: { ...workflowConfig, useJSONContent: true },
      userHeaders: new Headers({ "Content-Type": "text/plain" }) as Headers,
    });

    expect(headers["content-type"]).toBe("application/json");
    expect(contentType).toBe("application/json");
  });

  test.each([
    ["Run", (context: WorkflowContext) => new LazyFunctionStep(context, "run", () => 1)],
    ["SleepFor", (context: WorkflowContext) => new LazySleepStep(context, "sleep", 10)],
  ] as const)("should keep the content-type of a %s step", async (_, createStep) => {
    const { headers, contentType } = await getStepHeaders(createStep, {
      "Content-Type": "text/plain",
    });

    expect(headers["content-type"]).toBe("text/plain");
    expect(contentType).toBe("text/plain");
  });

  test("should keep default content-type for LazyInvokeStep without body", async () => {
    const context = getContext();
    const invokeStep = new LazyInvokeStep(context, "invoke-step", {
      workflow: {
        routeFunction: async () => {},
        options: {},
        workflowId: "target-workflow",
      },
      body: undefined,
    });

    const { headers, contentType } = invokeStep.getHeaders({
      context,
      step: await invokeStep.getResultStep(1, 1),
      invokeCount: 0,
    });

    expect(headers["content-type"]).toBe("application/json");
    expect(contentType).toBe("application/json");
  });
});
