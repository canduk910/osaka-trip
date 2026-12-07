function readPreference(key) {
  try {
    return localStorage.getItem(`osaka-winter-2027:${key}`);
  } catch {
    return null;
  }
}

function savePreference(key, value) {
  try {
    localStorage.setItem(`osaka-winter-2027:${key}`, value);
  } catch {
    // Controls still work for the current page visit.
  }
}

for (const item of document.querySelectorAll('.checklist input[type="checkbox"]')) {
  const storageKey = `check:${item.id}`;
  const saved = readPreference(storageKey);

  if (saved !== null) {
    item.checked = saved === 'true';
  }

  item.addEventListener('change', () => {
    savePreference(storageKey, String(item.checked));
  });
}
