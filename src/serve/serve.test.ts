/* eslint-disable @typescript-eslint/no-unused-vars */
import { describe, expect, jest, spyOn, test } from "bun:test";
import { serve as bunServe } from "bun";
import { serve } from ".";
import {
  driveWorkflow,
  getRequest,
  getRequestBody,
  MOCK_DESTINATION_HOST,
  MOCK_QSTASH_SERVER_URL,
  mockQStashServer,
  WORKFLOW_ENDPOINT,
} from "../test-utils";
import { nanoid } from "../utils";
import { Client } from "@upstash/qstash";
import { Client as WorkflowClient } from "../client";
import type { FinishCondition, RawStep, RouteFunction, Step, WorkflowServeOptions } from "../types";
import {
  WORKFLOW_FAILURE_HEADER,
  WORKFLOW_ERROR_STEP_NAME_HEADER,
  WORKFLOW_ID_HEADER,
  WORKFLOW_INIT_HEADER,
  WORKFLOW_INVOKE_COUNT_HEADER,
  WORKFLOW_LABEL_HEADER,
  WORKFLOW_PROTOCOL_VERSION,
  WORKFLOW_PROTOCOL_VERSION_HEADER,
  WORKFLOW_UNKOWN_SDK_TRIGGER_HEADER,
  WORKFLOW_UNKOWN_SDK_VERSION_HEADER,
  WORKFLOW_URL_HEADER,
} from "../constants";
import { AUTH_FAIL_MESSAGE, processOptions } from "./options";

import { z } from "zod";
import { WorkflowMiddleware } from "../middleware";

const someWork = (input: string) => {
  return `processed '${input}'`;
};

const workflowRunId = `wfr${nanoid()}`;
const token = nanoid();

const qstashClient = new Client({ baseUrl: MOCK_QSTASH_SERVER_URL, token, enableTelemetry: false });

describe("serve", () => {
  test("should send create workflow request in initial request", async () => {
    const infoLogs: string[] = [];
    const { handler: endpoint } = serve(
      async (context) => {
        const _input = context.requestPayload;
        await context.sleep("sleep 1", 1);
        return 2;
      },
      {
        qstashClient,
        receiver: undefined,
        schema: z.string(),
        middlewares: [
          new WorkflowMiddleware({
            name: "test-info-logger",
            callbacks: {
              onInfo: async ({ info }) => {
                infoLogs.push(info);
              },
            },
          }),
        ],
      }
    );

    const initialPayload = nanoid();
    const labelValue = `test-label-${nanoid()}`;
    const request = new Request(WORKFLOW_ENDPOINT, {
      method: "POST",
      body: initialPayload,
      headers: {
        [WORKFLOW_LABEL_HEADER]: labelValue,
      },
    });
    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(200);
        expect(infoLogs).toContain("Run id identified. isFirstInvocation: true, unknownSdk: false");
      },
      responseFields: { body: [{ messageId: "msgId" }], status: 200 },
      receivesRequest: {
        method: "POST",
        url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
        token,
        body: [
          {
            destination: WORKFLOW_ENDPOINT,
            headers: {
              "content-type": "application/json",
              "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
              "upstash-label": labelValue,
              "upstash-forward-upstash-label": labelValue,
              "upstash-forward-upstash-workflow-sdk-version": "1",
              "upstash-method": "POST",
              "upstash-telemetry-framework": "unknown",
              "upstash-telemetry-runtime": "unknown",
              "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
              "upstash-workflow-createdat": expect.stringMatching(/^\d+$/),
              "upstash-workflow-init": "true",
              "upstash-workflow-runid": expect.stringMatching(/^wfr_/),
              "upstash-workflow-sdk-version": "1",
              "upstash-workflow-url": WORKFLOW_ENDPOINT,
            },
            body: initialPayload,
          },
        ],
      },
    });
  });

  test("should send create workflow request with unknown SDK header", async () => {
    const infoLogs: string[] = [];
    const { handler: endpoint } = serve(
      async (context) => {
        const _input = context.requestPayload;
        await context.sleep("sleep 1", 1);
        return 2;
      },
      {
        qstashClient,
        receiver: undefined,
        schema: z.string(),
        middlewares: [
          new WorkflowMiddleware({
            name: "test-info-logger",
            callbacks: {
              onInfo: async ({ info }) => {
                infoLogs.push(info);
              },
            },
          }),
        ],
      }
    );

    const initialPayload = nanoid();
    const testWorkflowRunId = `wfr-test-${nanoid()}`;
    const labelValue = `test-label-${nanoid()}`;
    const request = getRequest(WORKFLOW_ENDPOINT, testWorkflowRunId, initialPayload, [], {
      [WORKFLOW_UNKOWN_SDK_VERSION_HEADER]: "true",
      [WORKFLOW_LABEL_HEADER]: labelValue,
    });

    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(200);
        expect(infoLogs).toContain("Run id identified. isFirstInvocation: true, unknownSdk: true");
      },
      responseFields: { body: [{ messageId: "msgId" }], status: 200 },
      receivesRequest: {
        method: "POST",
        url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
        token,
        body: [
          {
            destination: WORKFLOW_ENDPOINT,
            headers: {
              "content-type": "application/json",
              "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
              "upstash-label": labelValue,
              "upstash-forward-upstash-label": labelValue,
              "upstash-forward-upstash-workflow-sdk-version": "1",
              "upstash-method": "POST",
              "upstash-telemetry-framework": "unknown",
              "upstash-telemetry-runtime": "unknown",
              "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
              "upstash-workflow-createdat": expect.stringMatching(/^\d+$/),
              "upstash-workflow-init": "true",
              "upstash-workflow-runid": testWorkflowRunId,
              "upstash-workflow-sdk-version": "1",
              "upstash-workflow-url": WORKFLOW_ENDPOINT,
              [WORKFLOW_UNKOWN_SDK_TRIGGER_HEADER]: "true",
            },
            body: initialPayload,
          },
        ],
      },
    });
  });

  test("path endpoint", async () => {
    const { handler: endpoint } = serve<string>(
      async (context) => {
        const input = context.requestPayload;

        const result1 = await context.run("step1", async () => {
          return someWork(input);
        });

        await context.run("step2", async () => {
          const result = someWork(result1);
          return result;
        });
      },
      {
        qstashClient,
        receiver: undefined,
        disableTelemetry: true,
      }
    );

    const initialPayload = "initial-payload";
    const steps: Step[] = [
      {
        stepId: 1,
        stepName: "step1",
        stepType: "Run",
        out: JSON.stringify(`processed '${initialPayload}'`),
        concurrent: 1,
      },
      {
        stepId: 2,
        stepName: "step2",
        stepType: "Run",
        out: JSON.stringify(`processed 'processed '${initialPayload}''`),
        concurrent: 1,
      },
    ];

    const labelValue = `test-label-${nanoid()}`;
    await driveWorkflow({
      execute: async (initialPayload, steps, first) => {
        const request = first
          ? new Request(WORKFLOW_ENDPOINT, {
              body: JSON.stringify(initialPayload),
              method: "POST",
              headers: {
                [WORKFLOW_LABEL_HEADER]: labelValue,
              },
            })
          : getRequest(WORKFLOW_ENDPOINT, workflowRunId, initialPayload, steps, {
              [WORKFLOW_LABEL_HEADER]: labelValue,
            });

        request.headers.set(WORKFLOW_INVOKE_COUNT_HEADER, "2");

        const response = await endpoint(request);
        expect(response.status).toBe(200);
      },
      initialPayload,
      iterations: [
        {
          stepsToAdd: [],
          responseFields: {
            body: [{ messageId: "some-message-id" }],
            status: 200,
          },
          receivesRequest: {
            method: "POST",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
            token,
            body: [
              {
                destination: WORKFLOW_ENDPOINT,
                headers: {
                  "upstash-workflow-sdk-version": "1",
                  "content-type": "application/json",
                  "upstash-feature-set":
                    "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                  "upstash-forward-upstash-workflow-sdk-version": "1",
                  "upstash-forward-upstash-workflow-invoke-count": "2",
                  "upstash-method": "POST",
                  "upstash-workflow-createdat": expect.stringMatching(/^\d+$/),
                  "upstash-workflow-init": "true",
                  "upstash-workflow-url": WORKFLOW_ENDPOINT,
                  "upstash-workflow-runid": expect.stringMatching(/^wfr/),
                  "upstash-forward-upstash-label": labelValue,
                  "upstash-label": labelValue,
                },
                body: initialPayload,
              },
            ],
          },
        },
        {
          stepsToAdd: [],
          responseFields: {
            body: { messageId: "some-message-id" },
            status: 200,
          },
          receivesRequest: {
            method: "POST",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
            token,
            body: [
              {
                body: JSON.stringify(steps[0]),
                destination: WORKFLOW_ENDPOINT,
                headers: {
                  "upstash-workflow-sdk-version": "1",
                  "content-type": "application/json",
                  "upstash-feature-set":
                    "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                  "upstash-forward-upstash-workflow-sdk-version": "1",
                  "upstash-forward-upstash-workflow-invoke-count": "2",
                  "upstash-method": "POST",
                  "upstash-workflow-runid": workflowRunId,
                  "upstash-workflow-init": "false",
                  "upstash-workflow-url": WORKFLOW_ENDPOINT,
                },
              },
            ],
          },
        },
        {
          stepsToAdd: [steps[0]],
          responseFields: {
            body: { messageId: "some-message-id" },
            status: 200,
          },
          receivesRequest: {
            method: "POST",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
            token,
            body: [
              {
                destination: WORKFLOW_ENDPOINT,
                headers: {
                  "upstash-workflow-sdk-version": "1",
                  "content-type": "application/json",
                  "upstash-feature-set":
                    "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                  "upstash-forward-upstash-workflow-sdk-version": "1",
                  "upstash-forward-upstash-workflow-invoke-count": "2",
                  "upstash-method": "POST",
                  "upstash-workflow-runid": workflowRunId,
                  "upstash-workflow-init": "false",
                  "upstash-workflow-url": WORKFLOW_ENDPOINT,
                },
                body: JSON.stringify(steps[1]),
              },
            ],
          },
        },
        {
          stepsToAdd: [steps[1]],
          responseFields: { body: "msgId", status: 200 },
          receivesRequest: {
            method: "DELETE",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/workflows/runs/${workflowRunId}?cancel=false`,
            token,
            body: undefined,
          },
        },
      ],
    });
  });

  test("should return 500 on error during step execution", async () => {
    let onErrorCalled = false;
    const { handler: endpoint } = serve(
      async (context) => {
        await context.run("wrong step", async () => {
          throw new Error("some-error");
        });
      },
      {
        qstashClient,
        receiver: undefined,
        middlewares: [
          new WorkflowMiddleware({
            name: "test-error-handler",
            callbacks: {
              onError({ error }) {
                expect(error).toBeInstanceOf(Error);
                expect(error.message).toBe("some-error");
                onErrorCalled = true;
              },
            },
          }),
        ],
      }
    );

    const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
    let called = false;
    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(500);
        expect(response.statusText).toBe("");
        // failing step name is reported so Workflow Logs can show it on retry
        expect(response.headers.get(WORKFLOW_ERROR_STEP_NAME_HEADER)).toBe("wrong step");
        const result = await response.json();
        expect(result).toEqual({
          error: "Error",
          message: "some-error",
          stack: expect.any(String),
        });
        called = true;
      },
      responseFields: { body: { messageId: "some-message-id" }, status: 200 },
      receivesRequest: false,
    });
    expect(called).toBeTrue();
    expect(onErrorCalled).toBeTrue();
  });

  test("should strip control characters from the reported step name", async () => {
    const { handler: endpoint } = serve(
      async (context) => {
        await context.run("wrong\r\nstep", async () => {
          throw new Error("some-error");
        });
      },
      {
        qstashClient,
        receiver: undefined,
      }
    );

    const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
    let called = false;
    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(500);
        // CR/LF replaced so the header value stays valid
        expect(response.headers.get(WORKFLOW_ERROR_STEP_NAME_HEADER)).toBe("wrong step");
        called = true;
      },
      responseFields: { body: { messageId: "some-message-id" }, status: 200 },
      receivesRequest: false,
    });
    expect(called).toBeTrue();
  });

  test("should report the failing step name when a parallel step throws", async () => {
    const { handler: endpoint } = serve(
      async (context) => {
        await Promise.all([
          context.run("parallel step 1", () => "result 1"),
          context.run("parallel step 2", () => {
            throw new Error("parallel-error");
          }),
        ]);
      },
      {
        qstashClient,
        receiver: undefined,
      }
    );

    // partial parallel execution: QStash is calling back to run the second
    // parallel step (targetStep 2), which is the one that throws.
    // prettier-ignore
    const planSteps: Step[] = [
      { stepId: 0, stepName: "parallel step 1", stepType: "Run", concurrent: 2, targetStep: 1 },
      { stepId: 0, stepName: "parallel step 2", stepType: "Run", concurrent: 2, targetStep: 2 },
    ];
    const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", planSteps);
    let called = false;
    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(500);
        // the failing parallel step's name is reported, even though the error is
        // re-wrapped on the partial parallel execution path
        expect(response.headers.get(WORKFLOW_ERROR_STEP_NAME_HEADER)).toBe("parallel step 2");
        called = true;
      },
      responseFields: { body: { messageId: "some-message-id" }, status: 200 },
      receivesRequest: false,
    });
    expect(called).toBeTrue();
  });

  describe("duplicate checks", () => {
    const { handler: endpoint } = serve(
      async (context) => {
        const result1 = await context.run("step 1", () => {
          return "result 1";
        });
        const result2 = await context.run("step 2", () => {
          return "result 2";
        });
        await context.run("step 3", () => {
          return `combined results: ${[result1, result2]}`;
        });
      },
      {
        qstashClient,
        receiver: undefined,
      }
    );

    test("should return without doing anything when the last step is duplicate", async () => {
      // prettier-ignore
      const stepsWithDuplicate: Step[] = [
        { stepId: 1, stepName: "step 1", stepType: "Run", out: "result 1", concurrent: 1 },
        { stepId: 2, stepName: "step 2", stepType: "Run", out: "result 2", concurrent: 1 },
        { stepId: 2, stepName: "step 2", stepType: "Run", out: "result 2", concurrent: 1 }, // duplicate
      ]
      const request = getRequest(WORKFLOW_ENDPOINT, "wfr-foo", "my-payload", stepsWithDuplicate);
      let called = false;
      await mockQStashServer({
        execute: async () => {
          const response = await endpoint(request);
          const { workflowRunId, finishCondition } = (await response.json()) as {
            workflowRunId: string;
            finishCondition: FinishCondition;
          };
          expect(workflowRunId).toBe("wfr-foo");
          expect(finishCondition).toBe("duplicate-step");
          called = true;
        },
        responseFields: { body: { messageId: "some-message-id" }, status: 200 },
        receivesRequest: false,
      });
      expect(called).toBeTrue();
    });

    test("should remove duplicate middle step and continue executing", async () => {
      // prettier-ignore
      const stepsWithDuplicate: Step[] = [
        { stepId: 1, stepName: "step 1", stepType: "Run", out: "result 1", concurrent: 1 },
        { stepId: 1, stepName: "step 1", stepType: "Run", out: "result 1", concurrent: 1 }, // duplicate
        { stepId: 2, stepName: "step 2", stepType: "Run", out: "result 2", concurrent: 1 },
      ]
      const request = getRequest(WORKFLOW_ENDPOINT, "wfr-foo", "my-payload", stepsWithDuplicate);
      let called = false;
      await mockQStashServer({
        execute: async () => {
          const response = await endpoint(request);
          const { workflowRunId, finishCondition } = (await response.json()) as {
            workflowRunId: string;
            finishCondition: FinishCondition;
          };
          expect(workflowRunId).toBe("wfr-foo");
          expect(finishCondition).toBe("success");
          called = true;
        },
        responseFields: { body: { messageId: "some-message-id" }, status: 200 },
        receivesRequest: {
          method: "POST",
          url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
          token,
          body: [
            {
              destination: WORKFLOW_ENDPOINT,
              headers: {
                "upstash-workflow-sdk-version": "1",
                "content-type": "application/json",
                "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                "upstash-forward-upstash-workflow-sdk-version": "1",
                "upstash-method": "POST",
                "upstash-workflow-init": "false",
                "upstash-workflow-runid": "wfr-foo",
                "upstash-workflow-url": WORKFLOW_ENDPOINT,
                "upstash-telemetry-framework": "unknown",
                "upstash-telemetry-runtime": "unknown",
                "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
              },
              body: '{"stepId":3,"stepName":"step 3","stepType":"Run","out":"\\"combined results: result 1,result 2\\"","concurrent":1}',
            },
          ],
        },
      });
      expect(called).toBeTrue();
    });
  });

  describe("failure settings", () => {
    const routeFunction: RouteFunction<unknown> = async (context) => {
      await context.sleep("sleep-step", 1);
    };

    test("should not have failureUrl if failureUrl or failureFunction is not passed", async () => {
      const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
      const { handler: endpoint } = serve(routeFunction, {
        qstashClient,
        receiver: undefined,
      });
      let called = false;
      await mockQStashServer({
        execute: async () => {
          const result = await endpoint(request);
          expect(result.status).toBe(200);
          called = true;
        },
        responseFields: { body: { messageId: "some-message-id" }, status: 200 },
        receivesRequest: {
          method: "POST",
          url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
          token,
          body: [
            {
              destination: WORKFLOW_ENDPOINT,
              headers: {
                "upstash-workflow-sdk-version": "1",
                "content-type": "application/json",
                "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                "upstash-delay": "1s",
                "upstash-forward-upstash-workflow-sdk-version": "1",
                "upstash-method": "POST",
                "upstash-workflow-init": "false",
                "upstash-workflow-runid": "wfr-bar",
                "upstash-workflow-url": WORKFLOW_ENDPOINT,
                "upstash-telemetry-framework": "unknown",
                "upstash-telemetry-runtime": "unknown",
                "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
              },
              body: '{"stepId":1,"stepName":"sleep-step","stepType":"SleepFor","sleepFor":1,"concurrent":1}',
            },
          ],
        },
      });
      expect(called).toBeTrue();
    });

    test("should set failureUrl if failureUrl is passed", async () => {
      const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
      const myFailureEndpoint = "https://www.my-failure-endpoint.com/api";
      const { handler: endpoint } = serve(routeFunction, {
        qstashClient,
        receiver: undefined,
      });
      let called = false;
      await mockQStashServer({
        execute: async () => {
          const response = await endpoint(request);
          expect(response.status).toBe(200);
          called = true;
        },
        responseFields: { body: { messageId: "some-message-id" }, status: 200 },
        receivesRequest: {
          method: "POST",
          url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
          token,
          body: [
            {
              destination: WORKFLOW_ENDPOINT,
              headers: {
                "upstash-workflow-sdk-version": "1",
                "content-type": "application/json",
                "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                "upstash-delay": "1s",
                "upstash-forward-upstash-workflow-sdk-version": "1",
                "upstash-method": "POST",
                "upstash-workflow-init": "false",
                "upstash-workflow-runid": "wfr-bar",
                "upstash-workflow-url": WORKFLOW_ENDPOINT,
                "upstash-telemetry-framework": "unknown",
                "upstash-telemetry-runtime": "unknown",
                "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
              },
              body: '{"stepId":1,"stepName":"sleep-step","stepType":"SleepFor","sleepFor":1,"concurrent":1}',
            },
          ],
        },
      });
      expect(called).toBeTrue();
    });

    test("should set failureUrl as context url if failureFunction is passed", async () => {
      const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
      let called = false;
      const myFailureFunction: WorkflowServeOptions["failureFunction"] = async () => {
        return;
      };
      const { handler: endpoint } = serve(routeFunction, {
        qstashClient,
        receiver: undefined,
        failureFunction: myFailureFunction,
      });
      await mockQStashServer({
        execute: async () => {
          const response = await endpoint(request);
          expect(response.status).toBe(200);
          called = true;
        },
        responseFields: { body: { messageId: "some-message-id" }, status: 200 },
        receivesRequest: {
          method: "POST",
          url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
          token,
          body: [
            {
              destination: WORKFLOW_ENDPOINT,
              headers: {
                "upstash-workflow-sdk-version": "1",
                "content-type": "application/json",
                "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                "upstash-delay": "1s",
                "upstash-forward-upstash-workflow-sdk-version": "1",
                "upstash-method": "POST",
                "upstash-workflow-init": "false",
                "upstash-workflow-runid": "wfr-bar",
                "upstash-workflow-url": WORKFLOW_ENDPOINT,
                "upstash-telemetry-framework": "unknown",
                "upstash-telemetry-runtime": "unknown",
                "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
              },
              body: '{"stepId":1,"stepName":"sleep-step","stepType":"SleepFor","sleepFor":1,"concurrent":1}',
            },
          ],
        },
      });
      expect(called).toBeTrue();
    });

    test("should set failure headers in context call", async () => {
      const request = getRequest(WORKFLOW_ENDPOINT, "wfr-foo", "my-payload", []);
      request.headers.set(WORKFLOW_INVOKE_COUNT_HEADER, "2");
      let called = false;
      const myFailureFunction: WorkflowServeOptions["failureFunction"] = async () => {
        return;
      };

      const routeFunction: RouteFunction<unknown> = async (context) => {
        await context.call("call step", {
          url: "some-url",
          retries: 4,
          retryDelay: "2000",
          timeout: 10,
          headers: {
            test: "headers",
          },
          body: "body",
          method: "PATCH",
        });
      };

      const { handler: endpoint } = serve(routeFunction, {
        qstashClient,
        receiver: undefined,
      });
      await mockQStashServer({
        execute: async () => {
          const response = await endpoint(request);
          expect(response.status).toBe(200);
          called = true;
        },
        responseFields: { body: { messageId: "some-message-id" }, status: 200 },
        receivesRequest: {
          method: "POST",
          url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
          token,
          body: [
            {
              destination: "some-url",
              headers: {
                "content-type": "application/json",
                "upstash-callback": `${MOCK_DESTINATION_HOST}/api`,
                "upstash-callback-forward-upstash-workflow-callback": "true",
                "upstash-callback-feature-set":
                  "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
                // invoke counts:
                "upstash-callback-forward-upstash-workflow-invoke-count": "2",
                "upstash-forward-upstash-workflow-invoke-count": "2",
                "upstash-callback-forward-upstash-workflow-concurrent": "1",
                "upstash-callback-forward-upstash-workflow-contenttype": "application/json",
                "upstash-callback-forward-upstash-workflow-stepid": "1",
                "upstash-callback-forward-upstash-workflow-stepname": "call step",
                "upstash-callback-forward-upstash-workflow-steptype": "Call",
                "upstash-callback-workflow-calltype": "fromCallback",
                "upstash-callback-workflow-init": "false",
                "upstash-callback-workflow-runid": "wfr-foo",
                "upstash-callback-workflow-url": `${MOCK_DESTINATION_HOST}/api`,
                "upstash-feature-set": "WF_NoDelete,InitialBody",
                "upstash-forward-test": "headers",
                "upstash-method": "PATCH",
                "upstash-retries": "4",
                "upstash-retry-delay": "2000",
                "upstash-telemetry-framework": "unknown",
                "upstash-telemetry-runtime": "unknown",
                "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
                "upstash-timeout": "10",
                "upstash-workflow-calltype": "toCallback",
                "upstash-workflow-init": "false",
                "upstash-workflow-runid": "wfr-foo",
                "upstash-workflow-sdk-version": "1",
                "upstash-workflow-url": `${MOCK_DESTINATION_HOST}/api`,
              },
              body: "body",
            },
          ],
        },
      });
      expect(called).toBeTrue();
    });
  });

  describe("should replace baseUrl correctly", () => {
    const testBaseUrl = async (
      requestUrl: string,
      baseUrl: string,
      contextUrl: string,
      url?: string
    ) => {
      const request = new Request(requestUrl, {
        headers: {
          [WORKFLOW_INIT_HEADER]: "false",
          [WORKFLOW_ID_HEADER]: "wfr-id",
        },
      });
      let called = false;
      const { handler: endpoint } = serve(
        async (context) => {
          expect(context.url).toBe(contextUrl);
          called = true;
        },
        {
          url,
          baseUrl,
          qstashClient,
          receiver: undefined,
        }
      );
      await endpoint(request);
      expect(called).toBeTrue();
    };

    test("should replace localhost correctly", async () => {
      await testBaseUrl(
        "http://localhost:3000/api/path",
        "http://www.local-tunnel.com",
        "http://www.local-tunnel.com/api/path"
      );

      await testBaseUrl(
        "https://localhost:3000/api/path",
        "http://www.local-tunnel.com",
        "http://www.local-tunnel.com/api/path"
      );

      await testBaseUrl(
        "http://localhost:8080/api/path",
        "http://www.local-tunnel.com",
        "http://www.local-tunnel.com/api/path"
      );
    });

    test("should replace other url correctly", async () => {
      await testBaseUrl(
        "http://www.my-endpoint.com.it/api/path",
        "http://www.local-tunnel.com.gov.uk",
        "http://www.local-tunnel.com.gov.uk/api/path"
      );
    });
  });

  test("should receive env passed in options", async () => {
    const request = new Request(WORKFLOW_ENDPOINT, {
      headers: {},
    });
    let called = false;
    const { handler: endpoint } = serve(
      async (context) => {
        expect(context.env["env-var-1"]).toBe("value-1");
        expect(context.env["env-var-2"]).toBe("value-2");
        called = true;
        return;
      },
      {
        qstashClient,
        receiver: undefined,
        env: {
          "env-var-1": "value-1",
          "env-var-2": "value-2",
        },
      }
    );
    const response = await endpoint(request);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      message: AUTH_FAIL_MESSAGE,
      workflowRunId: "no-workflow-id",
    });
    expect(called).toBeTrue();
  });

  test("should not initialize verifier if keys are not set", () => {
    const { receiver } = processOptions({
      env: {
        QSTASH_URL: MOCK_QSTASH_SERVER_URL,
        QSTASH_TOKEN: "mock-token",
      },
    });
    expect(receiver).toBeUndefined();
  });

  test("should initialize verifier if keys are set", () => {
    const { receiver } = processOptions({
      env: {
        QSTASH_URL: MOCK_QSTASH_SERVER_URL,
        QSTASH_TOKEN: "mock-token",
        QSTASH_CURRENT_SIGNING_KEY: "key-1",
        QSTASH_NEXT_SIGNING_KEY: "key-2",
      },
    });
    expect(receiver).toBeDefined();
  });

  test("should call qstash to cancel workflow on context.cancel", async () => {
    const request = getRequest(WORKFLOW_ENDPOINT, "wfr-foo", "my-payload", []);
    let called = false;
    let runs = false;
    const { handler: endpoint } = serve(
      async (context) => {
        called = true;
        await context.cancel();
        await context.run("wont run", () => {
          runs = true;
        });
      },
      {
        qstashClient,
        receiver: undefined,
      }
    );

    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(200);
      },
      responseFields: { body: undefined, status: 200 },
      receivesRequest: {
        method: "DELETE",
        url: `${MOCK_QSTASH_SERVER_URL}/v2/workflows/runs/wfr-foo?cancel=true`,
        token,
      },
    });
    expect(called).toBeTrue();
    expect(runs).toBeFalse();
  });

  test("should send waitForEvent", async () => {
    const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
    const { handler: endpoint } = serve(
      async (context) => {
        await context.waitForEvent("waiting step", "wait-event-id", { timeout: "10d" });
      },
      {
        qstashClient,
        receiver: undefined,
      }
    );
    let called = false;
    await mockQStashServer({
      execute: async () => {
        const result = await endpoint(request);
        expect(result.status).toBe(200);
        called = true;
      },
      responseFields: { body: { messageId: "some-message-id" }, status: 200 },
      receivesRequest: {
        method: "POST",
        url: `${MOCK_QSTASH_SERVER_URL}/v2/wait/wait-event-id`,
        token,
        body: {
          step: {
            concurrent: 1,
            stepId: 1,
            stepName: "waiting step",
            stepType: "Wait",
          },
          timeout: "10d",
          timeoutHeaders: {
            "Upstash-Workflow-Sdk-Version": ["1"],
            "content-type": ["application/json"],
            "Upstash-Feature-Set": ["LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig"],
            "Upstash-Forward-Upstash-Workflow-Sdk-Version": ["1"],
            "Upstash-Workflow-CallType": ["step"],
            "Upstash-Workflow-Init": ["false"],
            "Upstash-Workflow-RunId": ["wfr-bar"],
            "Upstash-Workflow-Runid": ["wfr-bar"],
            "Upstash-Workflow-Url": [WORKFLOW_ENDPOINT],
            "Upstash-Telemetry-Framework": ["unknown"],
            "Upstash-Telemetry-Runtime": ["unknown"],
            "Upstash-Telemetry-Sdk": [expect.stringMatching(/^@upstash\/workflow@v1/)],
          },
          timeoutUrl: WORKFLOW_ENDPOINT,
          url: WORKFLOW_ENDPOINT,
        },
      },
    });
    expect(called).toBeTrue();
  });

  describe("finish conditions", () => {
    describe("workflow-already-ended", () => {
      test("third party return", async () => {
        const workflowRunId = `wfr-${nanoid()}`;
        const request = new Request(WORKFLOW_ENDPOINT, {
          headers: {
            [WORKFLOW_PROTOCOL_VERSION_HEADER]: WORKFLOW_PROTOCOL_VERSION,
            "upstash-workflow-callback": "true",
            "upstash-workflow-runid": workflowRunId,
            "upstash-message-id": "msg-id",
          },
          method: "POST",
        });

        let called = false;
        const { handler } = serve(
          async (context) => {
            await context.sleep("first step", 2);
          },
          {
            receiver: undefined,
            qstashClient,
          }
        );

        await mockQStashServer({
          execute: async () => {
            const response = await handler(request);
            expect(response.status).toBe(200);
            const body = (await response.json()) as { workflowRunId: string };
            expect(body.workflowRunId).toBe(workflowRunId);
            called = true;
          },
          receivesRequest: {
            url: `http://localhost:8080/v2/workflows/runs/${workflowRunId}`,
            method: "GET",
            token,
            body: "",
          },
          responseFields: {
            status: 404,
            body: "not found",
          },
        });

        expect(called).toBeTrue();
      });

      test("regular call", async () => {
        const workflowRunId = `wfr-${nanoid()}`;
        const request = new Request(WORKFLOW_ENDPOINT, {
          method: "POST",
          headers: {
            [WORKFLOW_PROTOCOL_VERSION_HEADER]: WORKFLOW_PROTOCOL_VERSION,
            [WORKFLOW_ID_HEADER]: workflowRunId,
            [WORKFLOW_URL_HEADER]: WORKFLOW_ENDPOINT,
          },
        });

        let called = false;
        const { handler } = serve(
          async (context) => {
            console.log(context);
          },
          {
            receiver: undefined,
            qstashClient,
          }
        );

        await mockQStashServer({
          execute: async () => {
            const response = await handler(request);
            expect(response.status).toBe(200);
            const body = (await response.json()) as { workflowRunId: string };
            expect(body.workflowRunId).toBe(workflowRunId);
            called = true;
          },
          receivesRequest: {
            url: `http://localhost:8080/v2/workflows/runs/${workflowRunId}`,
            method: "GET",
            token,
            body: "",
          },
          responseFields: {
            status: 404,
            body: "not found",
          },
        });

        expect(called).toBeTrue();
      });

      test("regular call live", async () => {
        const workflowRunId = `wfr-${nanoid()}`;
        const request = new Request(WORKFLOW_ENDPOINT, {
          method: "POST",
          headers: {
            [WORKFLOW_PROTOCOL_VERSION_HEADER]: WORKFLOW_PROTOCOL_VERSION,
            [WORKFLOW_ID_HEADER]: workflowRunId,
            [WORKFLOW_URL_HEADER]: WORKFLOW_ENDPOINT,
          },
        });

        let called = false;
        const { handler } = serve(
          async (context) => {
            console.log(context);
          },
          {
            receiver: undefined,
          }
        );

        const response = await handler(request);
        expect(response.status).toBe(200);
        const body = (await response.json()) as { workflowRunId: string };
        expect(body.workflowRunId).toBe(workflowRunId);
        called = true;
        expect(response.status).toBe(200);

        expect(called).toBeTrue();
      });
    });

    describe("failure callback", () => {
      test("should execute failureFunction if failure callback", async () => {
        const workflowRunId = `wfr-${nanoid()}`;
        const request = new Request(WORKFLOW_ENDPOINT, {
          headers: {
            [WORKFLOW_PROTOCOL_VERSION_HEADER]: WORKFLOW_PROTOCOL_VERSION,
            [WORKFLOW_FAILURE_HEADER]: "true",
            "upstash-workflow-runid": workflowRunId,
            "upstash-message-id": "msg-id",
          },
          method: "POST",
          body: getRequestBody("some body", []),
        });

        const failureFunctionResponse = `failure-function-response-${nanoid()}`;
        const { handler } = serve(
          async (context) => {
            await context.sleep("first step", 2);
          },
          {
            failureFunction() {
              return failureFunctionResponse;
            },
            receiver: undefined,
            qstashClient,
          }
        );

        await mockQStashServer({
          execute: async () => {
            const response = await handler(request);
            expect(response.status).toBe(200);
            const body = await response.text();
            expect(body).toBe(JSON.stringify({ result: failureFunctionResponse }));
          },
          receivesRequest: false,
          responseFields: {
            status: 404,
            body: "not found",
          },
        });
      });
    });
  });

  describe("incorrect url will throw", () => {
    const qstashClient = new Client({ token: process.env.QSTASH_TOKEN! });
    qstashClient.batch = jest
      .fn()
      .mockReturnValue([{ deduplicatedId: false, messageId: "some-message-id" }]);
    qstashClient.publish = jest
      .fn()
      .mockReturnValue({ deduplicatedId: false, messageId: "some-message-id" });
    const client = new WorkflowClient({ token: process.env.QSTASH_TOKEN! });

    test("allow http://", async () => {
      const url = MOCK_DESTINATION_HOST;
      const { handler } = serve(
        async (context) => {
          await context.sleep("sleeping", 1);
        },
        {
          url,
          baseUrl: undefined,
          qstashClient,
          receiver: undefined,
        }
      );

      const response = await handler(new Request(url, { method: "POST" }));
      expect(response.status).toBe(200);
      const { workflowRunId } = (await response.json()) as { workflowRunId: string };
      expect(workflowRunId).toBeString();

      await client.cancel(workflowRunId);
    });

    test("allow https://", async () => {
      const url = MOCK_DESTINATION_HOST;
      const { handler } = serve(
        async (context) => {
          await context.sleep("sleeping", 1);
        },
        {
          url,
          baseUrl: undefined,
          qstashClient,
          receiver: undefined,
        }
      );

      const response = await handler(new Request(url, { method: "POST" }));
      expect(response.status).toBe(200);
      const { workflowRunId } = (await response.json()) as { workflowRunId: string };
      expect(workflowRunId).toBeString();

      await client.cancel(workflowRunId);
    });

    test("should not allow when not http:// or https://", async () => {
      const url = "localhost.com";

      const infoSpy = spyOn(console, "info");

      const { handler } = serve(
        async (context) => {
          await context.sleep("sleeping", 1);
        },
        {
          url,
          baseUrl: undefined,
          qstashClient,
          receiver: undefined,
          verbose: true,
        }
      );

      const response = await handler(new Request(MOCK_DESTINATION_HOST, { method: "POST" }));
      expect(response.status).toBe(500);
      const content = await response.json();
      expect(content).toEqual({
        error: "WorkflowError",
        message: `Workflow URL should start with 'http://' or 'https://'. Recevied is '${url}'`,
        stack: expect.any(String),
      });

      expect(infoSpy).toHaveBeenCalled();
      const warnCalls = infoSpy.mock.calls;
      const localhostWarning = warnCalls.find((call: string[]) =>
        call[0]?.includes(`Workflow URL contains localhost`)
      );
      expect(localhostWarning).toBeDefined();
    });
  });

  test("should submit a step which ran before the route function threw", async () => {
    // A step whose result is available in-process is held so the route
    // function can continue. If the function then throws, the step has
    // already run: not submitting its result would leave QStash without
    // it, and the step would run a second time on the next delivery.
    const token = nanoid();
    const workflowRunId = `wfr-${nanoid()}`;
    let stepRunCount = 0;

    const { handler: endpoint } = serve(
      async (context) => {
        await context.run("step1", () => {
          stepRunCount += 1;
          return "step1-result";
        });
        throw new Error("thrown after the step ran");
      },
      {
        qstashClient: new Client({ baseUrl: MOCK_QSTASH_SERVER_URL, token }),
        receiver: undefined,
        disableTelemetry: true,
      }
    );

    const step1: Step = {
      stepId: 1,
      stepName: "step1",
      stepType: "Run",
      out: JSON.stringify("step1-result"),
      concurrent: 1,
    };

    const statuses: number[] = [];
    await driveWorkflow({
      execute: async (initialPayload, steps) => {
        const response = await endpoint(
          getRequest(WORKFLOW_ENDPOINT, workflowRunId, initialPayload, steps)
        );
        statuses.push(response.status);
      },
      initialPayload: "initial-payload",
      iterations: [
        {
          // the step runs, is held, and the route function throws. The
          // held result still reaches QStash
          stepsToAdd: [],
          responseFields: { body: [{ messageId: "msg-id" }], status: 200 },
          receivesRequest: {
            method: "POST",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
            token,
            body: [
              expect.objectContaining({
                body: JSON.stringify({ ...step1, out: JSON.stringify("step1-result") }),
              }),
            ],
          },
        },
        {
          // replaying it, the step is memoized and nothing holds the
          // throw back, so it surfaces with nothing left to submit
          stepsToAdd: [step1],
          responseFields: { body: [{ messageId: "msg-id" }], status: 200 },
          receivesRequest: false,
        },
      ],
    });

    // ending as a finished step, then as the error
    expect(statuses).toEqual([200, 500]);
    // the step ran in the delivery which held it, and not again when the
    // throw finally surfaced
    expect(stepRunCount).toBe(1);
  });

  test("should submit a held step before honouring a cancel after it", async () => {
    // context.cancel() after a step whose result is held is dropped the
    // same way an error is: the held result has to reach QStash first, so
    // the cancel happens on the next delivery, where the step is memoized.
    const token = nanoid();
    const workflowRunId = `wfr-${nanoid()}`;
    let stepRunCount = 0;

    const { handler: endpoint } = serve(
      async (context) => {
        await context.run("step1", () => {
          stepRunCount += 1;
          return "step1-result";
        });
        await context.cancel();
      },
      {
        qstashClient: new Client({ baseUrl: MOCK_QSTASH_SERVER_URL, token }),
        receiver: undefined,
        disableTelemetry: true,
      }
    );

    const step1: Step = {
      stepId: 1,
      stepName: "step1",
      stepType: "Run",
      out: JSON.stringify("step1-result"),
      concurrent: 1,
    };

    await driveWorkflow({
      execute: async (initialPayload, steps) => {
        const response = await endpoint(
          getRequest(WORKFLOW_ENDPOINT, workflowRunId, initialPayload, steps)
        );
        expect(response.status).toBe(200);
      },
      initialPayload: "initial-payload",
      iterations: [
        {
          // the step is held, so the cancel loses to submitting it
          stepsToAdd: [],
          responseFields: { body: [{ messageId: "msg-id" }], status: 200 },
          receivesRequest: {
            method: "POST",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
            token,
            body: [
              expect.objectContaining({
                body: JSON.stringify({ ...step1, out: JSON.stringify("step1-result") }),
              }),
            ],
          },
        },
        {
          // replaying it, nothing is held and the cancel goes through
          stepsToAdd: [step1],
          responseFields: { body: undefined, status: 200 },
          receivesRequest: {
            method: "DELETE",
            url: `${MOCK_QSTASH_SERVER_URL}/v2/workflows/runs/${workflowRunId}?cancel=true`,
            token,
          },
        },
      ],
    });

    expect(stepRunCount).toBe(1);
  });

  test("should fail the delivery when the held step cannot be submitted", async () => {
    // The step ran but QStash has no record of it. Failing the delivery is
    // what gets it retried, and the retry runs the step again rather than
    // losing it. Swallowing the failure instead would be worse than losing
    // the result: the route function returned, so the run would be
    // reported finished and deleted with the step never recorded. The mock
    // asserts the method and url of every request it is given, so that
    // delete showing up here would fail this test.
    const token = nanoid();
    const workflowRunId = `wfr-${nanoid()}`;
    let stepRunCount = 0;

    const { handler: endpoint } = serve(
      async (context) => {
        await context.run("step1", () => {
          stepRunCount += 1;
          return "step1-result";
        });
      },
      {
        qstashClient: new Client({ baseUrl: MOCK_QSTASH_SERVER_URL, token }),
        receiver: undefined,
        disableTelemetry: true,
      }
    );

    const submission = {
      method: "POST",
      url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
      token,
      body: [
        expect.objectContaining({
          body: JSON.stringify({
            stepId: 1,
            stepName: "step1",
            stepType: "Run",
            out: JSON.stringify("step1-result"),
            concurrent: 1,
          }),
        }),
      ],
    };

    await driveWorkflow({
      execute: async (initialPayload, steps) => {
        const response = await endpoint(
          getRequest(WORKFLOW_ENDPOINT, workflowRunId, initialPayload, steps)
        );
        expect(response.status).toBe(500);
      },
      initialPayload: "initial-payload",
      iterations: [
        // the step runs and its result cannot be published
        {
          stepsToAdd: [],
          responseFields: { body: "publish failed", status: 500 },
          receivesRequest: submission,
        },
        // QStash retries the delivery. No step was recorded, so the run is
        // where it was and the step runs again
        {
          stepsToAdd: [],
          responseFields: { body: "publish failed", status: 500 },
          receivesRequest: submission,
        },
      ],
    });

    expect(stepRunCount).toBe(2);
  });

  test("should forward client headers", async () => {
    const request = getRequest(WORKFLOW_ENDPOINT, "wfr-bar", "my-payload", []);
    let called = false;
    const myFailureFunction: WorkflowServeOptions["failureFunction"] = async () => {
      return;
    };

    const header = "test-header";
    const headerValue = `test-header-value-${nanoid()}`;
    const qstashClient = new Client({
      baseUrl: MOCK_QSTASH_SERVER_URL,
      token,
      headers: {
        [header]: headerValue,
      },
      enableTelemetry: false,
    });

    const { handler: endpoint } = serve(
      async (context) => {
        await context.sleep("sleep-step", 1);
      },
      {
        qstashClient,
        receiver: undefined,
        failureFunction: myFailureFunction,
      }
    );
    await mockQStashServer({
      execute: async () => {
        const response = await endpoint(request);
        expect(response.status).toBe(200);
        called = true;
      },
      responseFields: { body: { messageId: "some-message-id" }, status: 200 },
      receivesRequest: {
        method: "POST",
        url: `${MOCK_QSTASH_SERVER_URL}/v2/batch`,
        token,
        body: [
          {
            destination: WORKFLOW_ENDPOINT,
            headers: {
              "upstash-workflow-sdk-version": "1",
              "content-type": "application/json",
              "upstash-feature-set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",
              "upstash-delay": "1s",
              "upstash-forward-upstash-workflow-sdk-version": "1",
              "upstash-method": "POST",
              "upstash-workflow-init": "false",
              "upstash-workflow-runid": "wfr-bar",
              "upstash-workflow-url": WORKFLOW_ENDPOINT,
              "upstash-forward-test-header": headerValue,
              "upstash-telemetry-framework": "unknown",
              "upstash-telemetry-runtime": "unknown",
              "upstash-telemetry-sdk": expect.stringMatching(/^@upstash\/workflow@v1/),
            },
            body: '{"stepId":1,"stepName":"sleep-step","stepType":"SleepFor","sleepFor":1,"concurrent":1}',
          },
        ],
      },
    });
    expect(called).toBeTrue();
  });

  describe("third party call callbacks", () => {
    const startCallbackMockServer = ({
      expectedToken,
      workflowRunId,
      rawSteps,
      getStatus = 200,
    }: {
      expectedToken: string;
      workflowRunId: string;
      rawSteps?: RawStep[];
      getStatus?: number;
    }) => {
      const receivedRequests: { method: string; path: string; body: unknown }[] = [];

      const server = bunServe({
        port: 0,
        async fetch(request) {
          expect(request.headers.get("authorization")).toBe(`Bearer ${expectedToken}`);
          const url = new URL(request.url);
          const rawBody = await request.text();
          let parsedBody: unknown = rawBody;
          if (rawBody) {
            try {
              parsedBody = JSON.parse(rawBody);
            } catch {
              parsedBody = rawBody;
            }
          }
          receivedRequests.push({
            method: request.method,
            path: url.pathname,
            body: parsedBody,
          });

          if (request.method === "GET" && url.pathname === `/v2/workflows/runs/${workflowRunId}`) {
            if (getStatus === 404) {
              return new Response("not found", { status: 404 });
            }
            return new Response(JSON.stringify(rawSteps ?? []), { status: getStatus });
          }

          if (request.method === "POST" && url.pathname.startsWith("/v2/publish/")) {
            return new Response(JSON.stringify({ messageId: "published-msg-id" }), {
              status: 200,
            });
          }

          return new Response("unexpected request", { status: 500 });
        },
      });

      return {
        server,
        client: new Client({
          baseUrl: `http://localhost:${server.port}`,
          token: expectedToken,
          enableTelemetry: false,
        }),
        receivedRequests,
      };
    };

    const createCallbackSteps = ({
      initialPayload,
      callbackMessageId,
      callbackBody,
      callbackHeader,
      status = 200,
    }: {
      initialPayload: string;
      callbackMessageId: string;
      callbackBody: string;
      callbackHeader: Record<string, string[]>;
      status?: number;
    }): RawStep[] => [
      {
        messageId: "msg-init",
        body: btoa(initialPayload),
        callType: "step",
      },
      {
        messageId: "msg-to-callback",
        body: btoa("{}"),
        callType: "toCallback",
      },
      {
        messageId: callbackMessageId,
        body: btoa(
          JSON.stringify({
            status,
            header: callbackHeader,
            body: btoa(callbackBody),
            maxRetries: 0,
          })
        ),
        callType: "fromCallback",
      },
    ];

    const createCallbackRequest = ({
      runId,
      callbackMessageId,
      body,
      withProtocolVersion = false,
    }: {
      runId: string;
      callbackMessageId: string;
      body?: string;
      withProtocolVersion?: boolean;
    }) =>
      new Request(WORKFLOW_ENDPOINT, {
        method: "POST",
        body,
        headers: {
          ...(withProtocolVersion
            ? { [WORKFLOW_PROTOCOL_VERSION_HEADER]: WORKFLOW_PROTOCOL_VERSION }
            : {}),
          "Upstash-Workflow-Callback": "true",
          [WORKFLOW_ID_HEADER]: runId,
          "Upstash-Message-Id": callbackMessageId,
          "Upstash-Workflow-StepId": "1",
          "Upstash-Workflow-StepName": "get large body",
          "Upstash-Workflow-StepType": "Call",
          "Upstash-Workflow-Concurrent": "1",
          "Upstash-Workflow-ContentType": "application/json",
        },
      });

    test("should handle lazy-fetched context.call callback with empty body", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();
      const responseBody = JSON.stringify({ ok: true, data: "large-payload" });
      const responseHeader = { "content-type": ["application/json"] };

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
        rawSteps: createCallbackSteps({
          initialPayload: JSON.stringify({ input: "hello" }),
          callbackMessageId,
          callbackBody: responseBody,
          callbackHeader: responseHeader,
        }),
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(createCallbackRequest({ runId, callbackMessageId }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: expect.any(String),
          finishCondition: "fromCallback",
        });

        expect(receivedRequests).toEqual([
          {
            method: "GET",
            path: `/v2/workflows/runs/${runId}`,
            body: "",
          },
          {
            method: "POST",
            path: `/v2/publish/${WORKFLOW_ENDPOINT}`,
            body: {
              stepId: 1,
              stepName: "get large body",
              stepType: "Call",
              out: JSON.stringify({
                status: 200,
                body: responseBody,
                header: responseHeader,
              }),
              concurrent: 1,
            },
          },
        ]);
      } finally {
        server.stop(true);
      }
    });

    test("should handle lazy-fetched context.call callback when schema is configured", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();
      const responseBody = JSON.stringify({ ok: true });
      const responseHeader = { "content-type": ["application/json"] };

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
        rawSteps: createCallbackSteps({
          initialPayload: JSON.stringify({ name: "alice", count: 3 }),
          callbackMessageId,
          callbackBody: responseBody,
          callbackHeader: responseHeader,
        }),
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
            schema: z.object({
              name: z.string(),
              count: z.number(),
            }),
          }
        );

        const response = await endpoint(createCallbackRequest({ runId, callbackMessageId }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: expect.any(String),
          finishCondition: "fromCallback",
        });

        expect(receivedRequests).toHaveLength(2);
        expect(receivedRequests[1]).toEqual({
          method: "POST",
          path: `/v2/publish/${WORKFLOW_ENDPOINT}`,
          body: {
            stepId: 1,
            stepName: "get large body",
            stepType: "Call",
            out: JSON.stringify({
              status: 200,
              body: responseBody,
              header: responseHeader,
            }),
            concurrent: 1,
          },
        });
      } finally {
        server.stop(true);
      }
    });

    test("should return workflow-already-ended on lazy-fetched context.call callback when run ended", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
        getStatus: 404,
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(createCallbackRequest({ runId, callbackMessageId }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: expect.any(String),
          finishCondition: "workflow-already-ended",
        });
        expect(receivedRequests).toEqual([
          {
            method: "GET",
            path: `/v2/workflows/runs/${runId}`,
            body: "",
          },
        ]);
      } finally {
        server.stop(true);
      }
    });

    test("should run route auth check on lazy-fetched context.call callback before fetching steps", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            if (context.headers.get("x-auth-token") !== "secret") {
              return;
            }
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(createCallbackRequest({ runId, callbackMessageId }));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({
          message: AUTH_FAIL_MESSAGE,
          workflowRunId: "no-workflow-id",
        });
        expect(receivedRequests).toHaveLength(0);
      } finally {
        server.stop(true);
      }
    });

    test("should lazy-fetch context.call callback when protocol version header is present with plain string initial payload", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();
      const responseBody = JSON.stringify({ result: "fetched-from-callback" });
      const responseHeader = { "content-type": ["application/json"] };

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
        rawSteps: createCallbackSteps({
          initialPayload: "plain-text-initial-payload",
          callbackMessageId,
          callbackBody: responseBody,
          callbackHeader: responseHeader,
        }),
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(
          createCallbackRequest({ runId, callbackMessageId, withProtocolVersion: true })
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: runId,
          finishCondition: "fromCallback",
        });

        const publishRequest = receivedRequests.find((req) => req.method === "POST");
        expect(publishRequest).toEqual({
          method: "POST",
          path: `/v2/publish/${WORKFLOW_ENDPOINT}`,
          body: {
            stepId: 1,
            stepName: "get large body",
            stepType: "Call",
            out: JSON.stringify({
              status: 200,
              body: responseBody,
              header: responseHeader,
            }),
            concurrent: 1,
          },
        });
      } finally {
        server.stop(true);
      }
    });

    test("should lazy-fetch context.call callback instead of parsing initial JSON payload when protocol version header is present", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();
      const responseBody = JSON.stringify({ result: "fetched-from-callback" });
      const responseHeader = { "content-type": ["application/json"] };

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
        rawSteps: createCallbackSteps({
          initialPayload: JSON.stringify({ userId: "u-123" }),
          callbackMessageId,
          callbackBody: responseBody,
          callbackHeader: responseHeader,
        }),
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(
          createCallbackRequest({ runId, callbackMessageId, withProtocolVersion: true })
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: runId,
          finishCondition: "fromCallback",
        });

        const publishRequest = receivedRequests.find((req) => req.method === "POST");
        expect(publishRequest).toEqual({
          method: "POST",
          path: `/v2/publish/${WORKFLOW_ENDPOINT}`,
          body: {
            stepId: 1,
            stepName: "get large body",
            stepType: "Call",
            out: JSON.stringify({
              status: 200,
              body: responseBody,
              header: responseHeader,
            }),
            concurrent: 1,
          },
        });
      } finally {
        server.stop(true);
      }
    });

    test("should handle versioned inline context.call callback wrapped in step format (200)", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();
      const responseBody = JSON.stringify({ ok: true, source: "versioned-inline" });
      const responseHeader = { "content-type": ["application/json"] };
      const envelope = {
        status: 200,
        header: responseHeader,
        body: btoa(responseBody),
        maxRetries: 0,
      };

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(
          createCallbackRequest({
            runId,
            callbackMessageId,
            body: getRequestBody(envelope, []),
            withProtocolVersion: true,
          })
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: runId,
          finishCondition: "fromCallback",
        });

        expect(receivedRequests).toEqual([
          {
            method: "POST",
            path: `/v2/publish/${WORKFLOW_ENDPOINT}`,
            body: {
              stepId: 1,
              stepName: "get large body",
              stepType: "Call",
              out: JSON.stringify({
                status: 200,
                body: responseBody,
                header: responseHeader,
              }),
              concurrent: 1,
            },
          },
        ]);
      } finally {
        server.stop(true);
      }
    });

    test("should not publish step result on retryable versioned inline context.call callback (503)", async () => {
      const runId = `wfr-${nanoid()}`;
      const callbackMessageId = `msg-${nanoid()}`;
      const testToken = nanoid();
      const envelope = {
        status: 503,
        header: { "content-type": ["text/plain"] },
        body: btoa("service unavailable"),
        maxRetries: 3,
        retried: 1,
      };

      const { server, client, receivedRequests } = startCallbackMockServer({
        expectedToken: testToken,
        workflowRunId: runId,
      });

      try {
        const { handler: endpoint } = serve(
          async (context) => {
            await context.call("get large body", {
              url: "https://example.com/large",
            });
          },
          {
            qstashClient: client,
            receiver: undefined,
            disableTelemetry: true,
          }
        );

        const response = await endpoint(
          createCallbackRequest({
            runId,
            callbackMessageId,
            body: getRequestBody(envelope, []),
            withProtocolVersion: true,
          })
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          workflowRunId: runId,
          finishCondition: "fromCallback",
        });
        expect(receivedRequests).toHaveLength(0);
      } finally {
        server.stop(true);
      }
    });
  });
});
