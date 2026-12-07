// The reference codecs of the profiles `batching`, `streaming` and `jobs` (sections 11 to 13 of
// spec/fuaran-rpc.md): the batch and its reply, the rule by which a server answers each call of a batch,
// the frames of a stream, the job document and the handle document. Node's standard library only.
//
// Like wire.mjs, these exist so that the corpus is checked against the text. Every value inside one of these
// documents is encoded and decoded by wire.mjs; what is here is only what the three profiles add around it.

import { Float, canonical } from "./canonical.mjs";
import {
  Num,
  Refusal,
  argumentsOf,
  argumentsValue,
  decode,
  encode,
  errorOf,
  errorValue,
  methodOf,
  read,
  want,
} from "./wire.mjs";

const refuse = (code, path, expected, message) => {
  throw new Refusal(code, path, expected, message);
};
const utf8 = (s) => Buffer.from(s, "utf8");
const typed = (method) => method.result.$type !== "nothing";

/** Section 3.9: a method's name. */
export const METHOD_NAME = /^[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*$/;
/** Section 11.4: an idempotency key. */
export const KEY = /^[A-Za-z0-9._~-]{1,256}$/;
/** Section 13.2: a job's handle. */
export const HANDLE = /^[A-Za-z0-9_-]{1,128}$/;
/** Section 11.2: the most calls one batch carries. */
export const MAX_CALLS = 32;

/** A member of an object the strict reader read: absent is `MissingField`, another kind `WrongKind`. */
function member(n, path, name, kind) {
  const v = n.get(name);
  if (v === undefined) refuse("MissingField", [...path, name], `a member '${name}'`, `missing member: ${name}`);
  if (kind) want(v, kind, [...path, name]);
  return v;
}

const formed = (v, pattern, path, what) => {
  if (!pattern.test(v)) refuse("OutOfRange", path, what, `'${v}'`);
  return v;
};

// ---------------------------------------------------------------------------------------------------
// Section 11.2: the batch. Its model is {calls: [{method, schema, arguments, key?}]}, the arguments in the
// value notation of section 8.5.

/** The canonical bytes of a batch. */
export function encodeBatch(doc, { calls }) {
  if (!Array.isArray(calls) || calls.length < 1 || calls.length > MAX_CALLS) throw new Error("not a batch's calls");
  const value = calls.map(({ method, schema, arguments: args, key }) => {
    const m = methodOf(doc, method);
    if (!m) throw new Error(`no method ${method}`);
    if (key !== undefined && !KEY.test(key)) throw new Error(`not a key: ${key}`);
    return { arguments: argumentsValue(doc, m, args), method, schema, ...(key === undefined ? {} : { key }) };
  });
  return utf8(canonical({ calls: value }));
}

/** A batch as read (section 11.2): each call's arguments still as the reader read them, or a `Refusal`. */
export function readBatch(bytes) {
  const n = read(bytes);
  want(n, "object", []);
  for (const k of n.keys()) if (k !== "calls") refuse("UndeclaredMember", [k], "only the member 'calls'", k);
  const calls = member(n, [], "calls", "array");
  if (calls.length === 0) refuse("OutOfRange", ["calls"], "one call or more", "an empty array");
  if (calls.length > MAX_CALLS) refuse("LimitExceeded", ["calls"], `at most ${MAX_CALLS} calls`, `${calls.length} calls`);
  return calls.map((c, i) => {
    const at = ["calls", i];
    want(c, "object", at);
    const method = formed(member(c, at, "method", "string"), METHOD_NAME, [...at, "method"], "a method's name");
    const schema = member(c, at, "schema", "int").value;
    if (schema < 1) refuse("OutOfRange", [...at, "schema"], "a positive integer", String(schema));
    const args = member(c, at, "arguments");
    const key = c.get("key");
    if (key !== undefined) {
      want(key, "string", [...at, "key"]);
      formed(key, KEY, [...at, "key"], "an idempotency key");
    }
    for (const k of c.keys())
      if (!["arguments", "key", "method", "schema"].includes(k))
        refuse("UndeclaredMember", [...at, k], "only method, schema, arguments and key", k);
    return { method, schema, arguments: args, ...(key === undefined ? {} : { key }) };
  });
}

/** A batch's model from its bytes, every call's arguments read at its method: what a round trip compares. */
export function decodeBatch(doc, bytes) {
  return {
    calls: readBatch(bytes).map((c) => {
      const m = methodOf(doc, c.method);
      if (!m) throw new Error(`no method ${c.method}`);
      return { ...c, arguments: argumentsOf(doc, m, c.arguments) };
    }),
  };
}

const failure = (tag, fields) => ({ case: tag, fields });

/**
 * Section 11.3: how a server of the fixture contract answers one call of a batch it has read, before the
 * call is admitted: `{arguments}`, the model it runs the call with, or `{error}`, the envelope it answers.
 */
export function answerCall(doc, call) {
  const m = methodOf(doc, call.method);
  if (!m || (m.shape ?? "call") !== "call") return { error: failure("refused", { message: "", reason: "unknownMethod" }) };
  if (!m.serves.includes(call.schema))
    return { error: failure("versionUnsupported", { requested: call.schema, served: [...m.serves].sort((a, b) => a - b) }) };
  try {
    return { arguments: argumentsOf(doc, m, call.arguments) };
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    return {
      error: failure("decode", { errors: [{ code: e.code, expected: "", message: "", path: e.path }], subject: "arguments" }),
    };
  }
}

// ---------------------------------------------------------------------------------------------------
// Section 11.5: the batch reply. Its model is {replies: [union]}: result {value}, done, or error {error}.

/** The canonical bytes of a batch reply to calls of `methods`, in order. */
export function encodeReplies(doc, methods, { replies }) {
  if (replies.length !== methods.length) throw new Error("one reply for each call");
  const value = replies.map(({ case: tag, fields: f = {} }, i) => {
    const m = methodOf(doc, methods[i]);
    switch (tag) {
      case "result":
        if (!typed(m)) throw new Error(`${methods[i]} answers nothing`);
        return { $type: tag, value: encode(doc, m.result, f.value) };
      case "done":
        if (typed(m)) throw new Error(`${methods[i]} answers a value`);
        return { $type: tag };
      case "error":
        return { $type: tag, error: errorValue(f.error) };
      default:
        throw new Error(`no reply '${tag}'`);
    }
  });
  return utf8(canonical({ replies: value }));
}

/** A batch reply's model from its bytes, read against the calls sent; the first `Refusal`, from the root. */
export function decodeReplies(doc, methods, bytes) {
  const n = read(bytes);
  want(n, "object", []);
  const replies = member(n, [], "replies", "array");
  if (replies.length !== methods.length)
    refuse("OutOfRange", ["replies"], `${methods.length} replies, one for each call`, `${replies.length} replies`);
  // The frame first, for every reply: a fault in it is every call's outcome (section 11.6).
  const tags = replies.map((r, i) => {
    const at = ["replies", i];
    want(r, "object", at);
    const tag = member(r, at, "$type", "string");
    if (!["result", "done", "error"].includes(tag)) refuse("UnknownTag", [...at, "$type"], "result, done or error", `'${tag}'`);
    if (tag === "result") member(r, at, "value");
    if (tag === "error") member(r, at, "error");
    return tag;
  });
  return {
    replies: replies.map((r, i) => {
      const at = ["replies", i];
      const m = methodOf(doc, methods[i]);
      switch (tags[i]) {
        case "result":
          return typed(m)
            ? { case: "result", fields: { value: decode(doc, m.result, r.get("value"), [...at, "value"]) } }
            : { case: "done", fields: {} };
        case "done":
          if (typed(m)) refuse("InvalidJson", [...at, "value"], "a result", "a reply of a call that answers nothing");
          return { case: "done", fields: {} };
        case "error":
          return { case: "error", fields: { error: errorOf(r.get("error"), [...at, "error"]) } };
      }
    }),
  };
}

// ---------------------------------------------------------------------------------------------------
// Section 12.3: frames. A stream's model is a list of unions: item {id, value}, end {id}, error {error, id}.

const RS = 0x1e;
const LF = 0x0a;

/** The bytes of a stream: each frame `1E`, its canonical text, `0A`. `itemValue` writes an item's value. */
export function encodeFrames(itemValue, frames) {
  const parts = frames.map(({ case: tag, fields: f }, i) => {
    if (f.id !== i) throw new Error(`frame ${i} has the id ${f.id}`);
    const value =
      tag === "item"
        ? { $type: tag, id: i, value: itemValue(f.value) }
        : tag === "end"
          ? { $type: tag, id: i }
          : { $type: tag, error: errorValue(f.error), id: i };
    return Buffer.concat([Buffer.from([RS]), utf8(canonical(value)), Buffer.from([LF])]);
  });
  return Buffer.concat(parts);
}

/** A stream's model from its bytes; `itemOf(node, path)` reads an item's value. The first `Refusal`. */
export function decodeFrames(itemOf, bytes) {
  const frames = [];
  if (bytes.length > 0 && bytes[0] !== RS) refuse("InvalidJson", [0], "a frame that begins 1E", "bytes before the first frame");
  const starts = [];
  for (let i = 0; i < bytes.length; i++) if (bytes[i] === RS) starts.push(i);
  let ended = false;
  for (let k = 0; k < starts.length; k++) {
    if (ended) refuse("OutOfRange", [k], "nothing after a terminal frame", "a frame after the stream ended");
    const text = bytes.subarray(starts[k] + 1, k + 1 < starts.length ? starts[k + 1] : bytes.length);
    if (text.length === 0 || text[text.length - 1] !== LF) refuse("InvalidJson", [k], "a frame that ends 0A", "a frame with no line feed");
    let n;
    try {
      n = read(text.subarray(0, text.length - 1));
    } catch (e) {
      if (e instanceof Refusal) refuse(e.code, [k, ...e.path], e.expected, e.detail);
      throw e;
    }
    want(n, "object", [k]);
    const tag = member(n, [k], "$type", "string");
    if (!["item", "end", "error"].includes(tag)) refuse("UnknownTag", [k, "$type"], "item, end or error", `'${tag}'`);
    const id = member(n, [k], "id", "int").value;
    if (id !== k) refuse("OutOfRange", [k, "id"], `the frame's position, ${k}`, String(id));
    if (tag === "item") frames.push({ case: tag, fields: { id, value: itemOf(member(n, [k], "value"), [k, "value"]) } });
    else if (tag === "end") frames.push({ case: tag, fields: { id } });
    else frames.push({ case: tag, fields: { error: errorOf(member(n, [k], "error"), [k, "error"]), id } });
    ended = tag !== "item";
  }
  if (!ended) refuse("MissingField", [starts.length], "a terminal frame", "the body ended with no terminal frame");
  return frames;
}

/** The frames of a call to a method of shape `stream`: items are its results. */
export const streamOf = (doc, method) => ({
  write: (frames) => encodeFrames((v) => encode(doc, method.result, v), frames),
  read: (bytes) => decodeFrames((n, path) => decode(doc, method.result, n, path), bytes),
});

/** The frames of the watch of a job of a method of shape `job`: items are its job documents. */
export const watchOf = (doc, method) => ({
  write: (frames) => encodeFrames((v) => jobValue(doc, method, v), frames),
  read: (bytes) => decodeFrames((n, path) => jobOf(doc, method, n, path), bytes),
});

// ---------------------------------------------------------------------------------------------------
// Sections 13.3 and 13.4: the job document and the handle document. A job document's model is a union:
// queued {handle}, running {handle, progress?}, succeeded {handle, result?}, failed {error, handle}.

export const STATES = ["queued", "running", "succeeded", "failed"];

/** A job document as a JSON value. */
export function jobValue(doc, method, { case: tag, fields: f }) {
  if (!HANDLE.test(f.handle)) throw new Error(`not a handle: ${f.handle}`);
  switch (tag) {
    case "queued":
      return { $type: tag, handle: f.handle };
    case "running":
      if (f.progress !== undefined && !(f.progress instanceof Float && f.progress.n >= 0 && f.progress.n <= 1))
        throw new Error("a progress is a Float from 0 to 1");
      return { $type: tag, handle: f.handle, ...(f.progress === undefined ? {} : { progress: f.progress }) };
    case "succeeded":
      return { $type: tag, handle: f.handle, ...(typed(method) ? { result: encode(doc, method.result, f.result) } : {}) };
    case "failed":
      return { $type: tag, error: errorValue(f.error), handle: f.handle };
    default:
      throw new Error(`no state '${tag}'`);
  }
}

/** A job document's model from what the reader read, at `base`; a `Refusal` at a path from the root. */
export function jobOf(doc, method, n, base = []) {
  want(n, "object", base);
  const tag = member(n, base, "$type", "string");
  if (!STATES.includes(tag)) refuse("UnknownTag", [...base, "$type"], STATES.join(", "), `'${tag}'`);
  const handle = formed(member(n, base, "handle", "string"), HANDLE, [...base, "handle"], "a handle");
  switch (tag) {
    case "queued":
      return { case: tag, fields: { handle } };
    case "running": {
      const p = n.get("progress");
      if (p === undefined) return { case: tag, fields: { handle } };
      if (!(p instanceof Num)) want(p, "number", [...base, "progress"]);
      if (!(p.value >= 0 && p.value <= 1)) refuse("OutOfRange", [...base, "progress"], "a number from 0 to 1", String(p.value));
      return { case: tag, fields: { handle, progress: new Float(p.value) } };
    }
    case "succeeded":
      return typed(method)
        ? { case: tag, fields: { handle, result: decode(doc, method.result, member(n, base, "result"), [...base, "result"]) } }
        : { case: tag, fields: { handle } };
    case "failed":
      return { case: tag, fields: { error: errorOf(member(n, base, "error"), [...base, "error"]), handle } };
  }
}

export const encodeJob = (doc, method, model) => utf8(canonical(jobValue(doc, method, model)));
export const decodeJob = (doc, method, bytes) => jobOf(doc, method, read(bytes));

/** Section 13.4: the canonical bytes of a handle document, and its model from bytes, read strictly. */
export function encodeHandle({ handle }) {
  if (!HANDLE.test(handle)) throw new Error(`not a handle: ${handle}`);
  return utf8(canonical({ handle }));
}

export function decodeHandle(bytes) {
  const n = read(bytes);
  want(n, "object", []);
  const handle = formed(member(n, [], "handle", "string"), HANDLE, ["handle"], "a handle");
  for (const k of n.keys()) if (k !== "handle") refuse("UndeclaredMember", [k], "only the member 'handle'", k);
  return { handle };
}
