import { z } from "zod";
import { trackBaseSchema, trackMetadataSchema, parsePublicInput } from "./schemas";
import type {
  AnyTrackModule,
  TrackFetch,
  TrackBase,
  TrackCreateInput,
  TrackCreateInputSchema,
  TrackDetailsComponent,
  TrackInteraction,
  TrackInteractionCallback,
  TrackMetadata,
  TrackModule,
  TrackRenderer,
  TrackSettingsComponent,
  TrackTooltipComponent,
  TrackViewport,
} from "./types";

type TrackConfigSchema = z.ZodObject;
type FetchData<Fetch> = Fetch extends TrackFetch<infer _Config, infer Data> ? Data : never;
type DisplayKey<Renderers> = Extract<keyof Renderers, string>;
type ParsedCreateInput<ConfigSchema extends TrackConfigSchema, Display extends string> = {
  base: TrackBase & { display: Display };
  source: "host" | "user";
  config: z.output<ConfigSchema>;
  metadata?: TrackMetadata;
};

type ModuleDefaults<Display extends string> = {
  display?: Display;
  height?: number;
  color?: string;
};

type RendererMap<Config, Data, Renderers> = {
  [Display in keyof Renderers]: TrackRenderer<Config, Data>;
};

type ValidateRenderers<Config, Data, Renderers> =
  Renderers extends RendererMap<Config, Data, Renderers>
    ? unknown
    : { render: RendererMap<Config, Data, Renderers> };

type TrackModuleDefinition<
  Type extends string,
  ConfigSchema extends TrackConfigSchema,
  Fetch extends TrackFetch<z.output<ConfigSchema>, unknown>,
  Renderers extends object,
  Item,
  DetailsItem = Item,
  ViewportData = FetchData<Fetch>,
> = {
  type: Type;
  isRuler?: boolean;
  defaults?: ModuleDefaults<DisplayKey<Renderers>>;
  configSchema: ConfigSchema;
  fetch: Fetch;
  render: Renderers;
  createViewport?: () => TrackViewport<z.output<ConfigSchema>, ViewportData>;
  settingsComponent?: TrackSettingsComponent<z.output<ConfigSchema>, Item>;
  tooltipComponent?: TrackTooltipComponent<Item, z.output<ConfigSchema>>;
  detailsComponent?: TrackDetailsComponent<DetailsItem, z.output<ConfigSchema>>;
} & ValidateRenderers<z.output<ConfigSchema>, FetchData<Fetch>, Renderers>;

const interactionCallbackSchema = z.custom<TrackInteractionCallback<unknown, unknown>>(
  (value) => typeof value === "function",
  {
    error: "Input must be a function",
  },
);

const interactionSchema = z.strictObject({
  onClick: interactionCallbackSchema.optional(),
  onHover: interactionCallbackSchema.optional(),
  onLeave: interactionCallbackSchema.optional(),
});

export function defineTrackModule<Item = unknown, DetailsItem = Item>(): <
  const Type extends string,
  ConfigSchema extends TrackConfigSchema,
  Fetch extends TrackFetch<z.output<ConfigSchema>, unknown>,
  const Renderers extends object,
  ViewportData = FetchData<Fetch>,
>(
  definition: TrackModuleDefinition<
    Type,
    ConfigSchema,
    Fetch,
    Renderers,
    Item,
    DetailsItem,
    ViewportData
  >,
) => TrackModule<Type, ConfigSchema, FetchData<Fetch>, Item, DisplayKey<Renderers>, DetailsItem>;
export function defineTrackModule<
  const Type extends string,
  ConfigSchema extends TrackConfigSchema,
  Fetch extends TrackFetch<z.output<ConfigSchema>, unknown>,
  const Renderers extends object,
  ViewportData = FetchData<Fetch>,
>(
  definition: TrackModuleDefinition<
    Type,
    ConfigSchema,
    Fetch,
    Renderers,
    unknown,
    unknown,
    ViewportData
  >,
): TrackModule<Type, ConfigSchema, FetchData<Fetch>, unknown, DisplayKey<Renderers>>;
export function defineTrackModule(
  definition?: TrackModuleDefinition<
    string,
    TrackConfigSchema,
    TrackFetch<unknown, unknown>,
    Record<string, TrackRenderer<unknown, unknown>>,
    unknown
  >,
): unknown {
  if (definition === undefined) return createTrackModule;
  return createTrackModule(definition);
}

function createTrackModule<
  const Type extends string,
  ConfigSchema extends TrackConfigSchema,
  Fetch extends TrackFetch<z.output<ConfigSchema>, unknown>,
  const Renderers extends object,
  Item,
  DetailsItem,
  ViewportData,
>(
  definition: TrackModuleDefinition<
    Type,
    ConfigSchema,
    Fetch,
    Renderers,
    Item,
    DetailsItem,
    ViewportData
  >,
) {
  const configSchema = definition.configSchema.strict() as ConfigSchema;
  const displays = Object.keys(definition.render) as DisplayKey<Renderers>[];
  assertDisplayModes(definition.type, displays);

  const defaultDisplay = definition.defaults?.display ?? displays[0];
  if (!displays.includes(defaultDisplay)) {
    throw new Error(
      `Track module "${definition.type}" default display "${defaultDisplay}" is not supported`,
    );
  }

  const displaySchema = z.enum(
    displays as [DisplayKey<Renderers>, ...Array<DisplayKey<Renderers>>],
  );
  const fullBaseSchema = trackBaseSchema.extend({ display: displaySchema }).strict();
  const createInputSchema = z.strictObject({
    base: fullBaseSchema.extend({
      display: displaySchema.default(defaultDisplay),
      height: trackBaseSchema.shape.height.default(definition.defaults?.height ?? 80),
      color: trackBaseSchema.shape.color.default(definition.defaults?.color ?? "#000000"),
    }),
    source: z.enum(["host", "user"]).default("user"),
    config: configSchema,
    metadata: trackMetadataSchema.optional(),
  }) as TrackCreateInputSchema<ConfigSchema, DisplayKey<Renderers>>;

  const instanceSchema = z.strictObject({
    type: z.literal(definition.type),
    base: fullBaseSchema,
    config: configSchema,
    source: z.enum(["host", "user"]),
    metadata: trackMetadataSchema.optional(),
    interaction: interactionSchema.optional(),
  });
  validateModuleDefaults(definition.type, definition.defaults, defaultDisplay, fullBaseSchema);

  return {
    type: definition.type,
    isRuler: definition.isRuler ?? false,
    displays,
    configSchema,
    createInputSchema,
    create(
      input: TrackCreateInput<z.input<ConfigSchema>, DisplayKey<Renderers>>,
      interaction?: TrackInteraction<Item, z.output<ConfigSchema>>,
    ) {
      const parsed = parsePublicInput(
        createInputSchema,
        input,
        `${definition.type} input`,
      ) as ParsedCreateInput<ConfigSchema, DisplayKey<Renderers>>;
      const parsedInteraction =
        interaction !== undefined
          ? parsePublicInput(interactionSchema, interaction, `${definition.type} interaction`)
          : undefined;
      const instance = {
        type: definition.type,
        ...parsed,
        ...(parsedInteraction ? { interaction: parsedInteraction } : {}),
      };

      return instance;
    },
    validate(instance: unknown) {
      return parsePublicInput(instanceSchema, instance, `${definition.type} instance`);
    },
    fetch: definition.fetch,
    render: definition.render,
    ...(definition.createViewport && {
      // Spreading a module to supply custom data or renderers is supported.
      // The private viewport format is valid only for the original pair.
      createViewport(this: Pick<AnyTrackModule, "fetch" | "render">) {
        if (this.fetch === definition.fetch && this.render === definition.render)
          return definition.createViewport?.();
      },
    }),
    settingsComponent: definition.settingsComponent,
    tooltipComponent: definition.tooltipComponent,
    detailsComponent: definition.detailsComponent,
  };
}

function validateModuleDefaults(
  type: string,
  defaults: ModuleDefaults<string> | undefined,
  defaultDisplay: string,
  baseSchema: z.ZodObject,
) {
  parsePublicInput(
    baseSchema,
    {
      id: "__default_validation__",
      title: "Default validation",
      display: defaultDisplay,
      height: defaults?.height ?? 80,
      color: defaults?.color ?? "#000000",
    },
    `${type} defaults`,
  );
}

function assertDisplayModes(type: string, displays: string[]) {
  if (displays.length === 0) {
    throw new Error(`Track module "${type}" must define at least one renderer`);
  }

  for (const display of displays) {
    if (display.trim() === "") {
      throw new Error(`Track module "${type}" cannot define an empty display mode`);
    }
  }
}
