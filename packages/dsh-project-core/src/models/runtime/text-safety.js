const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const isHighSurrogate = (code) => code >= 55296 && code <= 56319;
const isLowSurrogate = (code) => code >= 56320 && code <= 57343;
function snapSliceStart(text, index) {
  return index > 0 && index < text.length && isHighSurrogate(text.charCodeAt(index - 1)) && isLowSurrogate(text.charCodeAt(index)) ? index + 1 : index;
}
function snapSliceEnd(text, index) {
  return index > 0 && index < text.length && isHighSurrogate(text.charCodeAt(index - 1)) && isLowSurrogate(text.charCodeAt(index)) ? index - 1 : index;
}
function ensureWellFormed(text) {
  return text.replace(LONE_SURROGATE, "\uFFFD");
}
export {
  ensureWellFormed,
  snapSliceEnd,
  snapSliceStart
};
