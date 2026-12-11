function encode(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => {
    return "%" + character.charCodeAt(0).toString(16).toUpperCase();
  });
}

// Expo Router serializes route parameters with the default repeated-key array format.
function stringify(params, options = {}) {
  if (params == null) return "";
  const keys = Object.keys(params);
  if (options.sort !== false) keys.sort(typeof options.sort === "function" ? options.sort : undefined);

  const entries = [];
  for (const key of keys) {
    const escapedKey = encode(key);
    const values = Array.isArray(params[key]) ? params[key] : [params[key]];
    for (const value of values) {
      if (value === undefined) continue;
      entries.push(value === null ? escapedKey : escapedKey + "=" + encode(value));
    }
  }
  return entries.join("&");
}

module.exports = { stringify };
