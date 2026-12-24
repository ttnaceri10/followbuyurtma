import assert from "node:assert/strict";
import test from "node:test";

import { MAX_EVENT_IMAGE_BYTES, parseEventImageData } from "../worker/src/event_images.js";

test("event images accept supported data URLs up to 256 KB", () => {
  const image = `data:image/jpeg;base64,${Buffer.alloc(MAX_EVENT_IMAGE_BYTES).toString("base64")}`;

  assert.equal(parseEventImageData(image), image);
  assert.equal(parseEventImageData(undefined), undefined);
  assert.equal(parseEventImageData(null), null);
});

test("event images reject unsupported types, malformed base64, and oversized files", () => {
  assert.throws(
    () => parseEventImageData("data:image/svg+xml;base64,PHN2Zz4="),
    /JPEG, PNG yoki WebP/,
  );
  assert.throws(
    () => parseEventImageData("data:image/png;base64,%%%"),
    /JPEG, PNG yoki WebP/,
  );
  assert.throws(
    () => parseEventImageData(
      `data:image/webp;base64,${Buffer.alloc(MAX_EVENT_IMAGE_BYTES + 1).toString("base64")}`,
    ),
    /256 KB dan oshmasligi/,
  );
});
