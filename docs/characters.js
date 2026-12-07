const search = document.querySelector('.shop-search');
const query = document.getElementById('shop-query');
const reset = document.getElementById('clear-shop-query');
const status = document.getElementById('shop-count');
const areas = [...document.querySelectorAll('[data-shop-area]')];
const floors = [...document.querySelectorAll('[data-shop-floor]')];
const shops = [...document.querySelectorAll('[data-shop]')];

function normalize(value) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

const searchableShops = shops.map(shop => {
  const area = shop.closest('[data-shop-area]').querySelector('h3').textContent;
  const floor = shop.closest('[data-shop-floor]').querySelector('h4').textContent.split(' · ')[0];
  return [shop, normalize(`${shop.textContent} ${shop.dataset.aliases ?? ''} ${floor} ${area}`)];
});

function filterShops() {
  const text = query.value.trim();
  const terms = text.split(/\s+/).map(normalize);
  let matches = 0;

  for (const [shop, description] of searchableShops) {
    shop.hidden = !terms.every(term => description.includes(term));
    if (!shop.hidden) {
      matches += 1;
    }
  }

  for (const group of [...floors, ...areas]) {
    group.hidden = !group.querySelector('[data-shop]:not([hidden])');
  }

  status.textContent = matches === 0
    ? '검색 결과가 없어요. 다른 이름이나 지역으로 찾아보세요.'
    : text ? `${shops.length}곳 중 ${matches}곳` : `전체 ${shops.length}곳`;
}

query.addEventListener('input', filterShops);

function clearShopQuery() {
  query.value = '';
  filterShops();
  query.focus();
}

reset.addEventListener('click', clearShopQuery);
query.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing && query.value) {
    event.preventDefault();
    clearShopQuery();
  }
});
for (const area of areas) {
  for (const shortcut of document.querySelectorAll(`a[href="#${area.id}"]`)) {
    shortcut.addEventListener('click', () => {
      if (query.value) {
        query.value = '';
        filterShops();
      }
    });
  }
}
window.addEventListener('pageshow', filterShops);
filterShops();
search.hidden = false;
