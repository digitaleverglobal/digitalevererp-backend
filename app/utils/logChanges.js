// Compare a stored value with an incoming one. "" vs null and
// "10000.00" vs 10000 are treated as equal so only real changes show.
const toComparable = (value) => {
  if (value === undefined || value === null || value === "") return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value).trim();
  const asNumber = Number(text);
  return text !== "" && Number.isFinite(asNumber) ? asNumber : text;
};

// Returns { field: { from, to } } for each key present in `after` whose value
// really differs from `before`. Keys listed in `ignore` are skipped.
const diffValues = (before = {}, after = {}, ignore = []) => {
  const changes = {};

  Object.keys(after).forEach((field) => {
    if (ignore.includes(field)) return;
    if (after[field] === undefined) return;

    const from = toComparable(before[field]);
    const to = toComparable(after[field]);
    if (from === to) return;

    changes[field] = {
      from: before[field] ?? null,
      to: after[field] ?? null,
    };
  });

  return changes;
};

module.exports = { toComparable, diffValues };
