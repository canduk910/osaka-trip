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

const dateNav = document.querySelector('.date-nav');
if (dateNav && 'ResizeObserver' in window) {
  new ResizeObserver(() => {
    const height = dateNav.offsetHeight;
    if (height) {
      document.documentElement.style.setProperty('--nav-h', `${height}px`);
    }
  }).observe(dateNav);
}

// 인쇄할 때 접혀 있는 질문과 답도 함께 나오도록 펼쳤다가 되돌린다.
const closedDetails = new Set();
window.addEventListener('beforeprint', () => {
  for (const item of document.querySelectorAll('details:not([open])')) {
    closedDetails.add(item);
    item.open = true;
  }
});
window.addEventListener('afterprint', () => {
  for (const item of closedDetails) {
    item.open = false;
  }
  closedDetails.clear();
});
