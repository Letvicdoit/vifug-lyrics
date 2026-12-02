/**
 * mammoth's browser build reads `{ arrayBuffer }`; the API passes the Node
 * form `{ buffer }`. Same library, adapted at the edge.
 */
import mammoth from "mammoth/mammoth.browser";

type Input = { buffer?: Uint8Array; arrayBuffer?: ArrayBuffer; [k: string]: unknown };

function adapt(input: Input): Input {
  if (input.buffer) {
    const b = input.buffer;
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    return { arrayBuffer: ab };
  }
  return input;
}

export default {
  extractRawText: (input: Input) => mammoth.extractRawText(adapt(input)),
  convertToHtml: (input: Input, options?: unknown) => mammoth.convertToHtml(adapt(input), options),
};
