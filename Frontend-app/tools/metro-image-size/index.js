const { readFileSync } = require("node:fs");
const { imageSize } = require("image-size-patched");

// Metro 0.83 passes file paths as well as buffers. Image-size 2 accepts buffers.
module.exports = (input) => imageSize(typeof input === "string" ? readFileSync(input) : input);
