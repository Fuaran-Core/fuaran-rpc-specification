// The fixture contract document, as a model: members and collections deliberately NOT in canonical
// order, so the emitter has to apply the specification's ordering rules to reproduce the committed bytes.
// The names are a fixture's. The authority values (`reader`, `writer`, `anyone`) are what a host might
// define; the specification reads none of them.

const t = (name, extra = {}) => ({ $type: name, ...extra });
const str = t("str");
const int = t("int");
const required = t("required");
const optional = t("optional");
const item = t("record", { name: "Item" });
const filter = t("union", { name: "Filter", args: [] });
const status = t("enum", { name: "Status" });

const arg = (name, type, extra = {}) => ({ name, type, optionality: required, ...extra });
const field = (name, type, optionality = required) => ({ name, type, optionality });

const reads = { host: "readsHost", determinism: "deterministic" };

export const catalogue = {
  name: "Catalogue",
  doc: "Read and maintain a catalogue of items.",
  methods: [
    {
      id: "get",
      doc: "One item by its id.",
      arguments: [
        arg("id", str, { constraint: t("lengthBetween", { min: 1, max: 64 }), doc: "The item's id." }),
      ],
      result: item,
      effect: reads,
      readPolicy: t("cached", { seconds: 30 }),
      idempotent: true,
      authority: ["reader"],
      serves: [2, 1],
    },
    {
      id: "find",
      doc: "The items a filter admits, a page at a time.",
      arguments: [
        arg("filter", filter),
        arg("limit", int, {
          optionality: t("omitDefault", { default: t("int", { value: 20 }) }),
          constraint: t("intBetween", { min: 1, max: 100 }),
        }),
        arg("after", str, { optionality: optional }),
      ],
      result: t("list", { of: item }),
      effect: reads,
      authority: ["reader"],
      serves: [1, 2],
    },
    {
      id: "put",
      doc: "Add an item, or replace the item of the same id.",
      arguments: [arg("item", item), arg("note", str, { optionality: optional })],
      result: t("nothing"),
      effect: { host: "writesHost", determinism: "clock" },
      destination: true,
      readPolicy: t("invalidates", { methods: ["get", "find"] }),
      idempotent: true,
      authority: ["writer", "reader"],
      record: { arguments: true, result: false },
      auditKind: "catalogue.write",
      rateLimit: { calls: 10, seconds: 60 },
      serves: [2],
    },
    {
      id: "count",
      doc: "How many items the catalogue holds.",
      arguments: [],
      result: int,
      effect: reads,
      authority: ["reader"],
      serves: [1, 2],
    },
    {
      id: "probe",
      doc: "Describe one value of each scalar and collection type.",
      arguments: [
        arg("count", int),
        arg("ratio", t("float")),
        arg("flag", t("bool")),
        arg("status", status),
        arg("big", t("int64")),
        arg("amount", t("decimal")),
        arg("blob", t("bytes")),
        arg("at", t("timeOfDay")),
        arg("wait", t("duration")),
        arg("pair", t("tuple", { of: [str, int] })),
        arg("byDay", t("keyedMap", { keys: int, values: str })),
        arg("names", t("map", { values: str })),
        arg("tags", t("set", { of: str })),
      ],
      result: str,
      effect: { host: "pure", determinism: "deterministic" },
      authority: ["anyone"],
      serves: [1],
    },
    {
      id: "watch",
      arguments: [arg("filter", filter)],
      result: item,
      shape: "stream",
      effect: { host: "readsHost", determinism: "network" },
      authority: ["reader"],
      serves: [1],
    },
    {
      id: "export",
      arguments: [],
      result: t("bytes"),
      shape: "job",
      effect: reads,
      authority: ["reader"],
      serves: [1],
    },
  ],
};

/** The whole contract document: an interface-definition artefact that declares one contract. */
export const document = {
  version: 1,
  kinds: [],
  nodeFields: [],
  defaults: [],
  records: [
    {
      name: "Item",
      fields: [
        field("id", str),
        field("price", t("decimal")),
        field("status", status),
        field("tags", t("set", { of: str })),
        field("label", str, optional),
      ],
    },
  ],
  enums: [{ name: "Status", cases: ["Open", "Closed"] }],
  unions: [
    {
      name: "Filter",
      params: [],
      cases: [
        { tag: "ByStatus", fields: [field("status", status)] },
        { tag: "All", fields: [] },
      ],
    },
  ],
  harden: {
    gatedKind: "",
    placeholderKind: "",
    placeholderField: "",
    textLiteralCase: "",
    textLiteralField: "",
    valueLiteralCase: "",
    valueLiteralField: "",
    transparentUnions: [],
  },
  contracts: [catalogue],
};
