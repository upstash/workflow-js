import type { Client, FlowControl, HTTPMethods } from "@upstash/qstash";
import type {
  CallResponse,
  CallSettings,
  HeaderParams,
  InvokeStepResponse,
  InvokeWorkflowRequest,
  LazyInvokeStepParams,
  NotifyStepResponse,
  Step,
  StepFunction,
  StepSettings,
  StepType,
  WaitRequest,
  WaitStepResponse,
} from "../types";
import { makeNotifyRequest, toPathSegment } from "../client/utils";
import type { Duration } from "../types";
import { WorkflowError } from "../error";
import {
  decodeBase64,
  getEventId,
  getQStashUrl,
  getUserIdFromToken,
  getWorkflowRunId,
  serializeLabel,
  stringifyBody,
} from "../utils";
import { WorkflowContext } from "./context";
import { getHeaders, prepareFlowControl } from "../qstash/headers";
import {
  DEFAULT_RETRIES,
  WORKFLOW_FEATURE_HEADER,
  WORKFLOW_INIT_HEADER,
  WORKFLOW_LABEL_HEADER,
  WORKFLOW_URL_HEADER,
} from "../constants";
import { getTelemetryHeaders, HeadersResponse } from "../workflow-requests";

type StepParams = { context: WorkflowContext } & Pick<HeaderParams, "telemetry"> &
  Required<Pick<HeaderParams, "step" | "invokeCount">>;
type GetHeaderParams = StepParams & {
  /**
   * step-level settings to apply to the message being published. Set
   * when the next step has settings and this step's submission is what
   * will produce the delivery that executes it.
   */
  stepSettings?: StepSettings;
};
type GetBodyParams = StepParams & Omit<HeadersResponse, "contentType">;
type SubmitStepParams = StepParams &
  Pick<HeadersResponse, "headers"> & { body: string; isParallel: boolean };

/**
 * Base class outlining steps. Basically, each step kind (run/sleep/sleepUntil)
 * should have two methods: getPlanStep & getResultStep.
 *
 * getPlanStep works the same way for all so it's implemented here.
 * The different step types will implement their own getResultStep method.
 */
export abstract class BaseLazyStep<TResult = unknown> {
  public readonly stepName;
  public abstract readonly stepType: StepType; // will be set in the subclasses
  protected abstract readonly allowUndefinedOut: boolean;
  protected readonly context: WorkflowContext;

  /**
   * step-level settings (flow control, retries etc.) which override the
   * settings the workflow run was triggered with, for this step only.
   */
  public readonly stepSettings?: StepSettings;

  /**
   * whether this step's result can be submitted after the route function
   * has moved on, instead of right away.
   *
   * Enabled for steps whose `getResultStep` produces the final `out` —
   * which is not the same as "needs no server round trip":
   * `LazyCreateWebhookStep` builds its result in `getBody` and returns
   * `out: undefined` from `getResultStep`, so deferring it would hand
   * `undefined` to the route function.
   *
   * Deferring lets the route function continue and reveal the next step,
   * so that step's settings can ride on this step's submission instead
   * of needing a step config request of their own.
   */
  public readonly supportsDeferredSubmission: boolean = false;

  constructor(context: WorkflowContext, stepName: string, stepSettings?: StepSettings) {
    this.context = context;
    this.stepSettings = stepSettings;
    if (!stepName) {
      throw new WorkflowError(
        "A workflow step name cannot be undefined or an empty string. Please provide a name for your workflow step."
      );
    }
    if (typeof stepName !== "string") {
      throw new WorkflowError(
        `A workflow step name must be a string. Received "${stepName}" (${typeof stepName}).`
      );
    }
    this.stepName = stepName;
  }

  /**
   * plan step to submit when step will run parallel with other
   * steps (parallel call state `first`)
   *
   * @param concurrent number of steps running parallel
   * @param targetStep target step id corresponding to this step
   * @returns
   */
  public abstract getPlanStep(concurrent: number, targetStep: number): Step<undefined>;

  /**
   * result step to submit after the step executes. Used in single step executions
   * and when a plan step executes in parallel executions (parallel call state `partial`).
   *
   * @param concurrent
   * @param stepId
   */
  public abstract getResultStep(concurrent: number, stepId: number): Promise<Step<TResult>>;

  /**
   * parse the out field of a step result.
   *
   * will be called when returning the steps to the context from auto executor
   *
   * @param step step
   * @returns parsed out field
   */
  public parseOut(step: Step): TResult {
    const out = step.out;
    if (out === undefined) {
      if (this.allowUndefinedOut) {
        return this.handleUndefinedOut(step) as TResult;
      } else {
        throw new WorkflowError(
          `Error while parsing output of ${this.stepType} step. Expected a string, but got: undefined`
        );
      }
    }

    if (typeof out === "object") {
      // this is an error which should never happen.
      console.warn(
        `Error while parsing ${this.stepType} step output. Expected a string, but got object. Please reach out to Upstash Support.`
      );
      return out as TResult;
    }

    if (typeof out !== "string") {
      throw new WorkflowError(
        `Error while parsing output of ${this.stepType} step. Expected a string or undefined, but got: ${typeof out}`
      );
    }

    return this.safeParseOut(out, step);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected safeParseOut(out: string, step: Step): TResult {
    return BaseLazyStep.tryParsing(out);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected handleUndefinedOut(step: Step): TResult {
    return undefined as TResult;
  }

  protected static tryParsing(stepOut: unknown) {
    try {
      return JSON.parse(stepOut as string);
    } catch {
      return stepOut;
    }
  }

  getBody({ step }: GetBodyParams): string {
    step.out = JSON.stringify(step.out);
    return JSON.stringify(step);
  }

  getHeaders({
    context,
    telemetry,
    invokeCount,
    step,
    stepSettings,
  }: GetHeaderParams): HeadersResponse {
    return getHeaders({
      initHeaderValue: "false",
      workflowConfig: {
        workflowRunId: context.workflowRunId,
        workflowUrl: context.url,
        workflowRunCreatedAt: context.workflowRunCreatedAt,
        useJSONContent: false,
        telemetry,
      },
      invokeCount,
      stepInfo: {
        step,
        lazyStep: this,
      },
      stepSettings,
    });
  }

  async submitStep({ context, body, headers }: SubmitStepParams) {
    return (await context.qstashClient.batch([
      {
        body,
        headers,
        method: "POST",
        url: context.url,
      },
    ])) as { messageId: string }[];
  }
}

/**
 * Lazy step definition for `context.run` case
 */
export class LazyFunctionStep<TResult = unknown> extends BaseLazyStep<TResult> {
  private readonly stepFunction: StepFunction<TResult>;
  stepType: StepType = "Run";
  allowUndefinedOut = true;
  public readonly supportsDeferredSubmission = true;

  constructor(
    context: WorkflowContext,
    stepName: string,
    stepFunction: StepFunction<TResult>,
    stepSettings?: StepSettings
  ) {
    super(context, stepName, stepSettings);
    this.stepFunction = stepFunction;
  }

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      concurrent,
      targetStep,
    };
  }

  public async getResultStep(concurrent: number, stepId: number): Promise<Step<TResult>> {
    let result = this.stepFunction();
    if (result instanceof Promise) {
      result = await result;
    }

    return {
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      out: result,
      concurrent,
    };
  }
}

/**
 * Lazy step definition for `context.sleep` case
 */
export class LazySleepStep extends BaseLazyStep {
  private readonly sleep: number | Duration;
  stepType: StepType = "SleepFor";
  allowUndefinedOut = true;
  public readonly supportsDeferredSubmission = true;

  constructor(context: WorkflowContext, stepName: string, sleep: number | Duration) {
    super(context, stepName);
    this.sleep = sleep;
  }

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      sleepFor: this.sleep,
      concurrent,
      targetStep,
    };
  }

  public async getResultStep(concurrent: number, stepId: number): Promise<Step> {
    return await Promise.resolve({
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      sleepFor: this.sleep,
      concurrent,
    });
  }

  async submitStep({ context, body, headers, isParallel }: SubmitStepParams) {
    return (await context.qstashClient.batch([
      {
        body,
        headers,
        method: "POST",
        url: context.url,
        delay: isParallel ? undefined : this.sleep,
      },
    ])) as { messageId: string }[];
  }
}

/**
 * Lazy step definition for `context.sleepUntil` case
 */
export class LazySleepUntilStep extends BaseLazyStep {
  private readonly sleepUntil: number;
  stepType: StepType = "SleepUntil";
  allowUndefinedOut = true;
  public readonly supportsDeferredSubmission = true;

  constructor(context: WorkflowContext, stepName: string, sleepUntil: number) {
    super(context, stepName);
    this.sleepUntil = sleepUntil;
  }

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      sleepUntil: this.sleepUntil,
      concurrent,
      targetStep,
    };
  }

  public async getResultStep(concurrent: number, stepId: number): Promise<Step> {
    return await Promise.resolve({
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      sleepUntil: this.sleepUntil,
      concurrent,
    });
  }

  protected safeParseOut() {
    return undefined;
  }

  async submitStep({ context, body, headers, isParallel }: SubmitStepParams) {
    return (await context.qstashClient.batch([
      {
        body,
        headers,
        method: "POST",
        url: context.url,
        notBefore: isParallel ? undefined : this.sleepUntil,
      },
    ])) as { messageId: string }[];
  }
}

/**
 * Normalizes the headers passed to `context.call`.
 *
 * - headers with `undefined` or `null` values are dropped, so that they are
 *   not sent as the strings "undefined" or "null".
 * - `content-type` is matched case-insensitively and the last one wins. An
 *   empty or whitespace-only value (or `undefined`/`null`) clears it.
 *
 * @param headers headers passed to `context.call`
 * @returns the headers to forward, the content type to send (if any) and
 *   whether the content type was set explicitly
 */
export const normalizeCallHeaders = (headers: Record<string, string | null | undefined>) => {
  const normalized: Record<string, string> = {};
  let contentTypeKey: string | undefined;
  let hasContentType = false;

  for (const [key, value] of Object.entries(headers)) {
    const isContentType = key.toLowerCase() === "content-type";
    if (isContentType) {
      hasContentType = true;
      if (contentTypeKey !== undefined) {
        delete normalized[contentTypeKey];
        contentTypeKey = undefined;
      }
    }

    if (value === undefined || value === null) {
      continue;
    }

    if (isContentType) {
      if (typeof value === "string" && value.trim() === "") {
        continue;
      }
      contentTypeKey = key;
    }
    normalized[key] = value;
  }

  return {
    headers: normalized,
    contentType: contentTypeKey === undefined ? undefined : normalized[contentTypeKey],
    hasContentType,
  };
};

export class LazyCallStep<TResult = unknown> extends BaseLazyStep<CallResponse<TResult>> {
  private readonly url: string;
  private readonly method: HTTPMethods;
  public readonly body?: string;
  public readonly headers: Record<string, string>;
  public readonly retries: number;
  public readonly retryDelay?: string;
  public readonly timeout?: number | Duration;
  public readonly flowControl?: FlowControl;

  stepType: StepType = "Call";
  allowUndefinedOut = false;

  constructor(
    params: {
      context: WorkflowContext;
      stepName: string;
    } & CallSettings
  ) {
    super(params.context, params.stepName);
    this.url = params.url;
    this.method = params.method ?? "GET";
    this.body = params.body;
    this.headers = params.headers ?? {};
    this.retries = params.retries ?? 0;
    this.retryDelay = params.retryDelay;
    this.timeout = params.timeout;
    this.flowControl = params.flowControl;
  }

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      concurrent,
      targetStep,
    };
  }

  public async getResultStep(
    concurrent: number,
    stepId: number
  ): Promise<Step<CallResponse<TResult>>> {
    return await Promise.resolve({
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      concurrent,
      callUrl: this.url,
      callMethod: this.method,
      callBody: this.body,
      callHeaders: this.headers,
    });
  }

  protected safeParseOut(out: string): CallResponse<TResult> {
    const { header, status, body } = JSON.parse(out) as {
      header: Record<string, string[]>;
      status: number;
      body: unknown;
    };

    const responseHeaders = new Headers(header);
    if (LazyCallStep.isText(responseHeaders.get("content-type"))) {
      const bytes = new Uint8Array(out.length);
      for (let i = 0; i < out.length; i++) {
        bytes[i] = out.charCodeAt(i);
      }

      const processedResult = new TextDecoder().decode(bytes);
      const newBody = JSON.parse(processedResult).body;

      return {
        status,
        header,
        body: BaseLazyStep.tryParsing(newBody) as TResult,
      };
    } else {
      return { header, status, body: body as TResult };
    }
  }

  private static applicationContentTypes = [
    "application/json",
    "application/xml",
    "application/javascript",
    "application/x-www-form-urlencoded",
    "application/xhtml+xml",
    "application/ld+json",
    "application/rss+xml",
    "application/atom+xml",
  ];

  private static isText = (contentTypeHeader: string | null) => {
    if (!contentTypeHeader) {
      return false;
    }
    if (LazyCallStep.applicationContentTypes.some((type) => contentTypeHeader.includes(type))) {
      return true;
    }
    if (contentTypeHeader.startsWith("text/")) {
      return true;
    }
    return false;
  };

  public getBody({ step }: GetBodyParams): string {
    if (!step.callUrl) {
      throw new WorkflowError("Incompatible step received in LazyCallStep.getBody");
    }

    return JSON.stringify(step.callBody);
  }

  getHeaders({ context, telemetry, invokeCount, step }: GetHeaderParams): HeadersResponse {
    const { headers, contentType } = super.getHeaders({ context, telemetry, invokeCount, step });

    headers["Upstash-Retries"] = this.retries.toString();

    if (this.retryDelay) {
      headers["Upstash-Retry-Delay"] = this.retryDelay;
    }

    // WF_DetectTrigger is not included because these requests are going to external endpoints
    headers[WORKFLOW_FEATURE_HEADER] = "WF_NoDelete,InitialBody";

    if (this.flowControl) {
      const { flowControlKey, flowControlValue } = prepareFlowControl(this.flowControl);

      headers["Upstash-Flow-Control-Key"] = flowControlKey;
      headers["Upstash-Flow-Control-Value"] = flowControlValue;
    }

    if (this.timeout) {
      headers["Upstash-Timeout"] = this.timeout.toString();
    }

    const forwardedHeaders = Object.fromEntries(
      Object.entries(normalizeCallHeaders(this.headers).headers).map(([header, value]) => [
        `Upstash-Forward-${header}`,
        value,
      ])
    );

    return {
      headers: {
        ...headers,
        ...forwardedHeaders,

        "Upstash-Callback": context.url,
        "Upstash-Callback-Workflow-RunId": context.workflowRunId,
        "Upstash-Callback-Workflow-CallType": "fromCallback",
        "Upstash-Callback-Workflow-Init": "false",
        "Upstash-Callback-Workflow-Url": context.url,
        "Upstash-Callback-Feature-Set": "LazyFetch,InitialBody,WF_DetectTrigger,WF_TriggerOnConfig",

        "Upstash-Callback-Forward-Upstash-Workflow-Callback": "true",
        "Upstash-Callback-Forward-Upstash-Workflow-StepId": step.stepId.toString(),
        "Upstash-Callback-Forward-Upstash-Workflow-StepName": this.stepName,
        "Upstash-Callback-Forward-Upstash-Workflow-StepType": this.stepType,
        "Upstash-Callback-Forward-Upstash-Workflow-Concurrent": step.concurrent.toString(),
        "Upstash-Callback-Forward-Upstash-Workflow-ContentType": contentType,
        "Upstash-Workflow-CallType": "toCallback",
      },
      contentType,
    };
  }

  async submitStep({ context, headers }: SubmitStepParams) {
    return (await context.qstashClient.batch([
      {
        headers,
        body: this.body,
        method: this.method,
        url: this.url,
        retries: DEFAULT_RETRIES === this.retries ? undefined : this.retries,
        retryDelay: this.retryDelay,
        flowControl: this.flowControl,
      },
    ])) as { messageId: string }[];
  }
}

export abstract class LazyWaitEventStep<TResult> extends BaseLazyStep<TResult> {
  private readonly eventId: string;
  private readonly timeout: string;
  protected allowUndefinedOut = false;

  constructor(
    context: WorkflowContext,
    stepName: string,
    eventId: string,
    timeout: string // TODO: string format and accept number as smth
  ) {
    super(context, stepName);
    this.eventId = eventId;
    this.timeout = timeout;
  }

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      waitEventId: this.eventId,
      timeout: this.timeout,
      concurrent,
      targetStep,
    };
  }

  public async getResultStep(concurrent: number, stepId: number): Promise<Step<TResult>> {
    return await Promise.resolve({
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      waitEventId: this.eventId,
      timeout: this.timeout,
      concurrent,
    });
  }

  protected abstract safeParseOut(out: string, step: Step): TResult;

  public getHeaders({ context, telemetry, invokeCount, step }: GetHeaderParams): HeadersResponse {
    const headers = super.getHeaders({ context, telemetry, invokeCount, step });
    headers.headers["Upstash-Workflow-CallType"] = "step";
    return headers;
  }

  public getBody({ context, step, headers, telemetry }: GetBodyParams): string {
    if (!step.waitEventId) {
      throw new WorkflowError("Incompatible step received in LazyWaitForEventStep.getBody");
    }

    const timeoutHeaders = {
      // to include user headers:
      ...Object.fromEntries(Object.entries(headers).map(([header, value]) => [header, [value]])),
      // to include telemetry headers:
      ...(telemetry
        ? Object.fromEntries(
            Object.entries(getTelemetryHeaders(telemetry)).map(([header, value]) => [
              header,
              [value],
            ])
          )
        : {}),

      // note: using WORKFLOW_ID_HEADER doesn't work, because Runid -> RunId:
      "Upstash-Workflow-Runid": [context.workflowRunId],
      // same for WORKFLOW_CREATED_AT_HEADER, because Createdat -> CreatedAt:
      ...(context.workflowRunCreatedAt
        ? { "Upstash-Workflow-Createdat": [context.workflowRunCreatedAt.toString()] }
        : {}),
      [WORKFLOW_INIT_HEADER]: ["false"],
      [WORKFLOW_URL_HEADER]: [context.url],
      "Upstash-Workflow-CallType": ["step"],
    };

    const waitBody: WaitRequest = {
      url: context.url,
      timeout: step.timeout,
      timeoutBody: undefined,
      timeoutUrl: context.url,
      timeoutHeaders,
      step: {
        stepId: step.stepId,
        stepType: this.stepType,
        stepName: step.stepName,
        concurrent: step.concurrent,
        targetStep: step.targetStep,
      },
    };

    return JSON.stringify(waitBody);
  }

  async submitStep({ context, body, headers }: SubmitStepParams) {
    const result = (await context.qstashClient.http.request({
      path: ["v2", "wait", toPathSegment(this.eventId, "Event id")],
      body: body,
      headers,
      method: "POST",
      parseResponseAsJson: false,
    })) as { messageId: string };
    return [result];
  }
}

export class LazyNotifyStep extends LazyFunctionStep<NotifyStepResponse> {
  stepType: StepType = "Notify";

  constructor(
    context: WorkflowContext,
    stepName: string,
    eventId: string,
    eventData: unknown,
    requester: Client["http"],
    workflowRunId?: string
  ) {
    super(context, stepName, async () => {
      const notifyResponse = await makeNotifyRequest(requester, eventId, eventData, workflowRunId);

      return {
        eventId,
        eventData,
        notifyResponse,
      };
    });
  }

  protected safeParseOut(out: string): NotifyStepResponse {
    const result = JSON.parse(out) as NotifyStepResponse;
    return {
      ...result,
      eventData: BaseLazyStep.tryParsing(result.eventData),
    };
  }
}

export class LazyInvokeStep<TResult = unknown, TBody = unknown> extends BaseLazyStep<
  InvokeStepResponse<TResult>
> {
  stepType: StepType = "Invoke";
  params: LazyInvokeStepParams<TBody, TResult>;
  protected allowUndefinedOut = false;
  /**
   * workflow id of the invoked workflow
   */
  private workflowId: string;

  constructor(
    context: WorkflowContext,
    stepName: string,
    params: LazyInvokeStepParams<TBody, TResult>
  ) {
    super(context, stepName);
    this.params = params;

    const { workflowId } = params.workflow;
    if (!workflowId) {
      throw new WorkflowError("You can only invoke workflow which has a workflowId");
    }
    this.workflowId = workflowId;
  }

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      concurrent,
      targetStep,
    };
  }

  /**
   * won't be used as it's the server who will add the result step
   * in Invoke step.
   */
  public getResultStep(
    concurrent: number,
    stepId: number
  ): Promise<Step<InvokeStepResponse<TResult>>> {
    return Promise.resolve({
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      concurrent,
    });
  }

  protected safeParseOut(out: string): InvokeStepResponse<TResult> {
    const result = JSON.parse(out) as InvokeStepResponse<TResult>;
    return {
      ...result,
      body: BaseLazyStep.tryParsing(result.body),
    };
  }

  public getBody({ context, step, telemetry, invokeCount }: GetBodyParams): string {
    const { headers: invokerHeaders } = getHeaders({
      initHeaderValue: "false",
      workflowConfig: {
        workflowRunId: context.workflowRunId,
        workflowUrl: context.url,
        workflowRunCreatedAt: context.workflowRunCreatedAt,
        telemetry,
        useJSONContent: false,
      },
      invokeCount,
    });

    context.qstashClient.http.headers?.forEach((value, key) => {
      invokerHeaders[key] = value;
    });

    invokerHeaders["Upstash-Workflow-Runid"] = context.workflowRunId;
    // QStash reads these headers as they are, without canonicalizing the keys, so the
    // creation time is only found under its canonical key (Createdat, not CreatedAt).
    // Without it, the invoke result of a run is deduplicated against the invoke result
    // of a previous run with the same id, and the run never continues.
    if (context.workflowRunCreatedAt) {
      invokerHeaders["Upstash-Workflow-Createdat"] = context.workflowRunCreatedAt.toString();
    }

    const request: InvokeWorkflowRequest = {
      body: stringifyBody(this.params.body),
      headers: Object.fromEntries(
        Object.entries(invokerHeaders).map((pairs) => [pairs[0], [pairs[1]]])
      ),
      workflowRunId: context.workflowRunId,
      workflowRunCreatedAt: context.workflowRunCreatedAt,
      workflowUrl: context.url,
      step,
    };

    return JSON.stringify(request);
  }

  getHeaders({ context, telemetry, invokeCount }: GetHeaderParams): HeadersResponse {
    const {
      workflow,
      headers = {},
      workflowRunId,
      retries,
      retryDelay,
      flowControl,
      label,
    } = this.params;
    const newUrl = context.url.replace(/[^/]+$/, this.workflowId);

    const { headers: triggerHeaders, contentType } = getHeaders({
      initHeaderValue: "true",
      workflowConfig: {
        workflowRunId: getWorkflowRunId(workflowRunId),
        workflowUrl: newUrl,
        // the invoked run doesn't exist yet, so the creation time of the invoker run is sent.
        // it separates the invocations made by different runs of the invoker.
        workflowRunCreatedAt: context.workflowRunCreatedAt,
        retries,
        retryDelay,
        telemetry,
        failureUrl: newUrl,
        flowControl,
        useJSONContent: workflow.useJSONContent ?? false,
      },
      invokeCount: invokeCount + 1,
      userHeaders: new Headers(headers) as Headers,
    });
    triggerHeaders["Upstash-Workflow-Invoke"] = "true";

    if (label) {
      const labelHeader = serializeLabel(label);
      triggerHeaders[WORKFLOW_LABEL_HEADER] = labelHeader;
      triggerHeaders[`upstash-forward-${WORKFLOW_LABEL_HEADER}`] = labelHeader;
    }

    return { headers: triggerHeaders, contentType };
  }

  async submitStep({ context, body, headers }: SubmitStepParams) {
    const newUrl = context.url.replace(/[^/]+$/, this.workflowId);
    const result = (await context.qstashClient.publish({
      headers,
      method: "POST",
      body,
      url: newUrl,
    })) as { messageId: string };
    return [result];
  }
}

export type Webhook = {
  webhookUrl: string;
  eventId: string;
};

export class LazyCreateWebhookStep extends BaseLazyStep<Webhook> {
  stepType: StepType = "CreateWebhook";
  protected allowUndefinedOut = false;

  public getPlanStep(concurrent: number, targetStep: number): Step<undefined> {
    return {
      stepId: 0,
      stepName: this.stepName,
      stepType: this.stepType,
      concurrent,
      targetStep,
    };
  }

  public async getResultStep(concurrent: number, stepId: number): Promise<Step<Webhook>> {
    return {
      stepId,
      stepName: this.stepName,
      stepType: this.stepType,
      out: undefined,
      concurrent,
    };
  }

  getBody({ step, context }: GetBodyParams): string {
    const userId = getUserIdFromToken(context.qstashClient);
    const workflowRunId = context.workflowRunId;
    const eventId = getEventId();
    const qstashUrl = getQStashUrl(this.context.qstashClient);

    return JSON.stringify({
      ...step,
      out: JSON.stringify({
        webhookUrl: `${qstashUrl}/v2/workflows/hooks/${userId}/${toPathSegment(workflowRunId, "Workflow run id")}/${eventId}`,
        eventId,
      }),
    });
  }
}

export type WaitForWebhookResponse =
  | {
      timeout: false;
      request: Request;
    }
  | {
      timeout: true;
      request: undefined;
    };

type WaitForWebhookOut = {
  method: HTTPMethods;
  header: Record<string, string[]>;
  body: string | undefined;
  proto: string;
  host: string;
  url: string;
};

export class LazyWaitForWebhookStep extends LazyWaitEventStep<WaitForWebhookResponse> {
  stepType: StepType = "WaitForWebhook";
  protected allowUndefinedOut = true;

  constructor(context: WorkflowContext, stepName: string, webhook: Webhook, timeout: Duration) {
    super(context, stepName, webhook.eventId, timeout);
  }

  protected safeParseOut(out: string): WaitForWebhookResponse {
    const eventData = decodeBase64(out);
    const parsedEventData = BaseLazyStep.tryParsing(eventData) as WaitForWebhookOut;

    const body = parsedEventData.body;
    const parsedBody = typeof body === "string" ? decodeBase64(body) : undefined;

    const methodUpper = parsedEventData.method.toUpperCase();
    const canHaveBody = methodUpper !== "GET" && methodUpper !== "HEAD";

    const request = new Request(
      `${parsedEventData.proto}://${parsedEventData.host}${parsedEventData.url}`,
      {
        method: parsedEventData.method,
        headers: parsedEventData.header,
        body: canHaveBody ? parsedBody : undefined,
      }
    );

    return {
      request,
      timeout: false,
    };
  }

  protected handleUndefinedOut(): WaitForWebhookResponse {
    return {
      timeout: true,
      request: undefined,
    };
  }
}

export class LazyWaitForEventStep<TEventData> extends LazyWaitEventStep<
  WaitStepResponse<TEventData>
> {
  stepType: StepType = "Wait";
  protected allowUndefinedOut = true;

  private parseWaitForEventOut(
    out: string | undefined,
    waitTimeout: boolean | undefined
  ): WaitStepResponse<TEventData> {
    return {
      eventData: out ? BaseLazyStep.tryParsing(decodeBase64(out)) : undefined,
      timeout: waitTimeout ?? false,
    };
  }

  protected safeParseOut(out: string, step: Step): WaitStepResponse<TEventData> {
    return this.parseWaitForEventOut(out, step.waitTimeout);
  }

  protected handleUndefinedOut(step: Step): WaitStepResponse<TEventData> {
    return this.parseWaitForEventOut(undefined, step.waitTimeout);
  }
}
