const modern = require("glob-patched");

// Older tooling expects the package itself to be callable and to accept callbacks.
function legacyGlob(pattern, options, callback) {
  if (typeof options === "function") return legacyGlob(pattern, {}, options);
  const files = modern.glob(pattern, options).then((matches) => sortMatches(matches, options));
  if (typeof callback !== "function") return files;
  files.then((matches) => callback(null, matches), callback);
}

function sortMatches(matches, options) {
  if (!options?.nosort && !options?.withFileTypes) matches.sort((a, b) => a.localeCompare(b, "en"));
  return matches;
}

function legacyGlobSync(pattern, options) {
  return sortMatches(modern.globSync(pattern, options), options);
}

module.exports = Object.assign(legacyGlob, modern, { sync: legacyGlobSync });
