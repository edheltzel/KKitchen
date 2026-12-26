// Repeated names and their order matter: an edit ties ingredients and steps to their original IDs.
export function editorCopy(data: FormData): URLSearchParams {
  const copy = new URLSearchParams();
  for (const [name, value] of data) {
    if (typeof value === 'string') copy.append(name, value);
    else if (value.size) copy.set('photo', 'reselect');
  }
  return copy;
}

export function matchesEditor(original: URLSearchParams, copy: URLSearchParams): boolean {
  for (const key of ['id', 'version', 'linkOnly']) {
    if (original.get(key) !== copy.get(key)) return false;
  }
  const expected = new Set(original.keys());
  const groups = new Set<string>();
  for (const name of expected) {
    const group = name.match(/^(?:ingredient-\d+|step):/);
    if (group) groups.add(group[0]);
  }
  for (const name of copy.keys()) {
    if (!expected.delete(name) && !groups.has(name) && name !== 'photo') return false;
  }
  return expected.size === 0;
}
