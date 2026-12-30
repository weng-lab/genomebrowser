import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import {
  createTrackStore,
  defineTrackModule,
  trackMetadataFields,
  type TrackCollection,
  generateTrackCollectionJsonSchema,
  validateTrackCollection,
} from "../../src/lib";

describe("TrackSelect collection schemas", () => {
  function Renderer() {
    return null;
  }

  const signalModule = defineTrackModule({
    type: "signal",
    configSchema: z.object({
      url: z.string().min(1),
      scale: z.enum(["auto", "fixed"]).default("auto"),
    }),
    fetch: async () => null,
    render: {
      full: Renderer,
      dense: Renderer,
    },
  });

  const registry = createTrackStore({ modules: [signalModule] }).getState().registry;

  const validCollection = {
    version: 1,
    assembly: "hg38",
    id: "catalog",
    label: "Collection",
    grouping: ["assay"],
    tracks: [
      {
        base: {
          id: "signal-1",
          title: "Signal 1",
          display: "dense",
        },
        type: "signal",
        config: { url: "YOUR_URL_HERE" },
        metadata: { assay: "signal" },
      },
    ],
  };

  it("accepts grouping by metadata that only some tracks have", () => {
    const second = { ...validCollection.tracks[0], base: { id: "signal-2", title: "Signal 2" } };
    const collection = {
      ...validCollection,
      grouping: ["assay", "biosample"],
      tracks: [
        { ...validCollection.tracks[0], metadata: { assay: "DNase" } },
        { ...second, metadata: { biosample: "heart" } },
      ],
    };

    expect(validateTrackCollection(collection, registry.modules).grouping).toEqual([
      "assay",
      "biosample",
    ]);
  });

  it("rejects grouping by fields that aren't any track's metadata", () => {
    const invalid = (grouping: string[]) => () =>
      validateTrackCollection({ ...validCollection, grouping }, registry.modules);

    expect(invalid(["biosample"])).toThrow(
      'grouping.0 names "biosample", which no track has in its metadata',
    );
    expect(invalid(["assay", "assay"])).toThrow('grouping.1 repeats "assay"');
    expect(invalid(["title"])).toThrow(
      'grouping.0 names the built-in field "title", not a metadata field',
    );
    // Inherited names are not metadata unless a track sets them itself.
    expect(invalid(["constructor"])).toThrow(/no track has in its metadata/);
    expect(
      validateTrackCollection(
        {
          ...validCollection,
          grouping: ["constructor"],
          tracks: [{ ...validCollection.tracks[0], metadata: { constructor: "owned" } }],
        },
        registry.modules,
      ).tracks[0].metadata,
    ).toEqual({ constructor: "owned" });
  });

  it("lists metadata fields in the order tracks first use them", () => {
    expect(
      trackMetadataFields([
        { metadata: { assay: "DNase", title: "shadowed" } },
        {},
        { metadata: { biosample: "heart", assay: "ATAC" } },
      ]),
    ).toEqual(["assay", "biosample"]);
  });

  it("keeps module input types correlated and transforms authored config only at creation", () => {
    const transformedModule = defineTrackModule({
      type: "transformed",
      configSchema: z.object({
        value: z
          .string()
          .transform((value) => value.length)
          .pipe(z.number().min(2)),
        offset: z.number().transform((value) => value + 1),
        enabled: z.boolean().default(true),
      }),
      fetch: async () => null,
      render: { full: Renderer },
    });
    const modules = [signalModule, transformedModule] as const;
    type Entry = TrackCollection<typeof modules>["tracks"][number];
    type TransformedEntry = Extract<Entry, { type: "transformed" }>;
    expectTypeOf<TransformedEntry["config"]>().toEqualTypeOf<{
      value: string;
      offset: number;
      enabled?: boolean | undefined;
    }>();
    expectTypeOf<TransformedEntry["base"]["display"]>().toEqualTypeOf<"full" | undefined>();
    expectTypeOf<Entry>().not.toHaveProperty("source");
    expectTypeOf<Entry>().not.toHaveProperty("interaction");
    const authored = {
      version: 1,
      assembly: "hg38",
      id: "typed",
      tracks: [
        {
          type: "transformed",
          base: { id: "one", title: "One" },
          config: { value: "hello", offset: 1 },
        },
      ],
    } satisfies TrackCollection<typeof modules>;
    const validated = validateTrackCollection(authored, modules);
    expectTypeOf(validated.tracks).toEqualTypeOf<Entry[]>();
    expectTypeOf(validated.grouping).toEqualTypeOf<string[] | undefined>();
    const entry = validated.tracks[0];
    if (entry.type !== "transformed") throw new Error("Unexpected module");
    const track = transformedModule.create({ base: entry.base, config: entry.config });
    expect(track.config).toEqual({ value: 5, offset: 2, enabled: true });
    expect(entry.config).toEqual({ value: "hello", offset: 1 });
    expect(() =>
      validateTrackCollection(
        { ...authored, tracks: [{ ...entry, config: { value: "x", offset: 1 } }] },
        modules,
      ),
    ).toThrow(/config.value/);
    expect(generateTrackCollectionJsonSchema(modules)).toMatchObject({
      properties: {
        tracks: {
          items: {
            oneOf: [
              expect.anything(),
              {
                properties: {
                  config: { properties: { value: { type: "string" }, offset: { type: "number" } } },
                },
              },
            ],
          },
        },
      },
    });

    // These invalid authored values must fail TypeScript even without runtime validation.
    const mismatched: Entry = {
      type: "transformed",
      base: { id: "one", title: "One" },
      // @ts-expect-error A signal config cannot be paired with the transformed module.
      config: { url: "YOUR_URL_HERE" },
    };
    // @ts-expect-error Config values must use the transform's input type.
    const resolved: TransformedEntry["config"] = { value: 5, offset: 1 };
    // @ts-expect-error Unknown modules cannot be authored with this module tuple.
    const unknownType: Entry["type"] = "missing";
    void [mismatched, resolved, unknownType];
  });

  it("round-trips a configured track with metadata through an authored collection", () => {
    const original = signalModule.create({
      base: { id: "one", title: "Custom", height: 125, color: "#abcdef" },
      config: { url: "example.bw", scale: "fixed" },
      metadata: { assay: "ChIP-seq", reviewed: true },
    });
    const { type, base, config, metadata } = original;
    const collection = { ...validCollection, tracks: [{ type, base, config, metadata }] };
    const [entry] = validateTrackCollection(JSON.parse(JSON.stringify(collection)), [
      signalModule,
    ] as const).tracks;
    expect(
      signalModule.create({ base: entry.base, config: entry.config, metadata: entry.metadata }),
    ).toEqual(original);
  });

  it("rejects missing assemblies, duplicate track IDs and entries without a base", () => {
    const invalid = (patch: object) => () =>
      validateTrackCollection({ ...validCollection, ...patch }, registry.modules);
    expect(invalid({ assembly: undefined })).toThrow(/assembly/);
    expect(invalid({ assembly: "" })).toThrow(/assembly/);
    const [entry] = validCollection.tracks;
    expect(invalid({ tracks: [entry, entry] })).toThrow(/duplicates/);
    expect(invalid({ tracks: [{ ...entry, base: undefined }] })).toThrow(/base/);
  });

  it("requires the collection format version", () => {
    const { version: _version, ...unversioned } = validCollection;
    const formatError = /version: Must be 1, the current collection format version/;

    expect(() => validateTrackCollection(unversioned, registry.modules)).toThrow(formatError);
    expect(() =>
      validateTrackCollection({ ...validCollection, version: 2 }, registry.modules),
    ).toThrow(formatError);
    expect(generateTrackCollectionJsonSchema(registry.modules)).toMatchObject({
      properties: { version: { const: 1 } },
      required: ["version", "assembly", "id", "tracks"],
    });
  });

  it("rejects unknown track types and invalid nested config", () => {
    expect(() =>
      validateTrackCollection(
        {
          ...validCollection,
          tracks: [{ ...validCollection.tracks[0], type: "missing" }],
        },
        registry.modules,
      ),
    ).toThrow(/Track collection is invalid/);

    expect(() =>
      validateTrackCollection(
        {
          ...validCollection,
          tracks: [{ ...validCollection.tracks[0], config: {} }],
        },
        registry.modules,
      ),
    ).toThrow(/Track collection is invalid/);
  });

  it("does not allow collection authors to set the runtime track source", () => {
    expect(() =>
      validateTrackCollection(
        {
          ...validCollection,
          tracks: [{ ...validCollection.tracks[0], source: "user" }],
        },
        registry.modules,
      ),
    ).toThrow(/Track collection is invalid/);

    const schema = generateTrackCollectionJsonSchema(registry.modules) as {
      properties?: {
        tracks?: { items?: { oneOf?: Array<{ properties?: Record<string, unknown> }> } };
      };
    };
    expect(schema.properties?.tracks?.items?.oneOf?.[0]?.properties).not.toHaveProperty("source");
  });

  it("describes required track fields and selectable displays in JSON Schema", () => {
    const schema = generateTrackCollectionJsonSchema(registry.modules);

    expect(schema).toMatchObject({
      properties: {
        tracks: {
          items: {
            oneOf: [
              {
                required: ["base", "config", "type"],
                properties: {
                  base: {
                    required: ["id", "title"],
                    properties: { display: { enum: ["full", "dense"] } },
                  },
                },
              },
            ],
          },
        },
      },
    });
  });

  it("honors Zod config defaults at the collection validation boundary", () => {
    const defaultedModule = defineTrackModule({
      type: "defaulted-signal",
      configSchema: z.object({
        url: z.string().min(1).default("YOUR_URL_HERE"),
        assembly: z.string().min(1),
        scale: z.enum(["auto", "fixed"]).default("auto"),
      }),
      fetch: async () => null,
      render: { full: Renderer },
    });
    const defaultedRegistry = createTrackStore({ modules: [defaultedModule] }).getState().registry;
    const collection = {
      ...validCollection,
      tracks: [
        {
          base: {
            id: "signal-1",
            title: "Signal 1",
          },
          type: "defaulted-signal",
          config: { assembly: "hg38" },
          metadata: { assay: "signal" },
        },
      ],
    };

    expect(validateTrackCollection(collection, defaultedRegistry.modules).tracks[0].config).toEqual(
      {
        assembly: "hg38",
      },
    );
    expect(() =>
      validateTrackCollection(
        {
          ...collection,
          tracks: [{ ...collection.tracks[0], config: {} }],
        },
        defaultedRegistry.modules,
      ),
    ).toThrow(/Track collection is invalid/);

    expect(generateTrackCollectionJsonSchema(defaultedRegistry.modules)).toMatchObject({
      properties: {
        tracks: { items: { oneOf: [{ properties: { config: { required: ["assembly"] } } }] } },
      },
    });
  });

  it("rejects duplicate module types before building or using a collection schema", () => {
    const modules = [signalModule, { ...signalModule }];
    const error = "Duplicate track module type: signal";

    expect(() => generateTrackCollectionJsonSchema(modules)).toThrow(error);
    expect(() => validateTrackCollection(validCollection, modules)).toThrow(error);
  });

  it("rejects empty registries", () => {
    expect(() => validateTrackCollection(validCollection, [])).toThrow(
      /At least one track module is required/,
    );
  });
});
