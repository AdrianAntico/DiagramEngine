import test from "node:test";
import assert from "node:assert/strict";
import {checkReferences, readClipboardReference} from "./references.mjs";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=", "base64",
);

function clipboardImage(blob = new Blob([png]), types = ["image/png"]) {
  return {
    read: async () => [{
      types,
      getType: async type => {
        assert.equal(type, "image/png", "Only the image payload may be retrieved");
        return blob;
      },
    }],
  };
}

test("Clipboard references preserve image bytes as native project reference records", async () => {
  const clipboard = clipboardImage();
  const pasted = await readClipboardReference(clipboard);
  assert.equal(pasted.name, "Pasted image.png");
  assert.equal(pasted.type, "image/png");
  assert.deepEqual(Buffer.from(pasted.content, "base64"), png);
  assert.doesNotThrow(() => checkReferences([pasted]));
  assert.notEqual((await readClipboardReference(clipboard)).id, pasted.id);
});

test("Clipboard references decline non-images and keep text paste available to the keyboard", async () => {
  assert.equal(await readClipboardReference({read: async () => []}), null);
  assert.equal(await readClipboardReference(clipboardImage(undefined, ["text/uri-list"])), null);
  const mixed = clipboardImage(undefined, ["text/plain", "image/png"]);
  assert.equal(await readClipboardReference(mixed, true), null);
  assert.equal((await readClipboardReference(mixed)).type, "image/png");
});

test("Clipboard references enforce PNG dimensions, encoded bytes, and project size limits", async () => {
  const oversized = Buffer.from(png);
  oversized.writeUInt32BE(5000, 16);
  oversized.writeUInt32BE(4000, 20);
  await assert.rejects(readClipboardReference(clipboardImage(new Blob([oversized]))), /16 million pixels/);
  const oversizedBlob = {size: 8 * 1024 * 1024 + 1, arrayBuffer: async () => assert.fail("Read oversized payload")};
  await assert.rejects(readClipboardReference(clipboardImage(oversizedBlob)), /8 MiB/);
  await assert.rejects(readClipboardReference(clipboardImage(new Blob(["not a PNG"]))), /Invalid raster image/);

  const pasted = await readClipboardReference(clipboardImage());
  const padded = Buffer.alloc(8 * 1024 * 1024);
  png.copy(padded);
  const existing = {...pasted, id: "00000000-0000-4000-8000-000000000000", content: padded.toString("base64")};
  assert.throws(() => checkReferences([existing, pasted]), /combined 8 MiB limit/);
  assert.throws(() => checkReferences(Array(21).fill(pasted)), /up to 20 reference files/);
});
