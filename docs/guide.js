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

const routePicker = document.querySelector('.route-picker');
const routeOptions = [...routePicker.querySelectorAll('input[name="route"]')];
const savedRouteId = readPreference('route');
const savedRoute = routeOptions.find(option => option.value === savedRouteId);

if (savedRoute) {
  savedRoute.checked = true;
}

function showSelectedRoute() {
  for (const option of routeOptions) {
    document.getElementById(option.value).hidden = !option.checked;
  }
}

routePicker.addEventListener('change', event => {
  showSelectedRoute();
  savePreference('route', event.target.value);
});
showSelectedRoute();
routePicker.hidden = false;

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
