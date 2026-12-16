import { defineEval } from "eve/evals";
import { browser, tool } from "./stubs";

// Both requests describe the same bases, so the browser returns the same saved region.
export default [
  {
    description: "Passes display coordinates to set_region exactly as typed.",
    prompt: "Go to chr17:7,661,779-7,687,538.",
    region: "chr17:7,661,779-7,687,538",
  },
  {
    description: "Preserves an explicitly zero-based, half-open interval as numeric coordinates.",
    prompt: "Go to the zero-based, half-open interval [7661778, 7687538) on chr17.",
    region: { chromosome: "chr17", start: 7_661_778, end: 7_687_538 },
  },
].map(({ description, prompt, region }) =>
  defineEval({
    description,
    async test(t) {
      const session = await t.session({ stubs: browser });
      const turn = await session.send(prompt);
      t.succeeded();
      // Counting only calls that match the input would allow an extra jump to the wrong bases.
      turn.calledTool(tool("set_region"), { count: 1 });
      turn.calledTool(tool("set_region"), { input: { region } });
      // One action never takes the browser from the user.
      t.notCalledTool(tool("take_control"));
    },
  }),
);
