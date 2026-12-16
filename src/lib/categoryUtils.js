function compareCategories(a, b) {
  const orderDifference = Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
  return orderDifference || String(a.name || '').localeCompare(String(b.name || ''));
}

export function sortCategoriesHierarchically(categories = []) {
  const sorted = [...categories].sort(compareCategories);
  const categoryById = new Map(sorted.map((category) => [category.id, category]));
  const childrenByParent = new Map();

  sorted.forEach((category) => {
    if (!category.parent_id) return;
    const siblings = childrenByParent.get(category.parent_id) || [];
    siblings.push(category);
    childrenByParent.set(category.parent_id, siblings);
  });

  childrenByParent.forEach((siblings) => siblings.sort(compareCategories));

  const roots = sorted.filter(
    (category) => !category.parent_id || !categoryById.has(category.parent_id)
  );
  const result = [];
  const visited = new Set();
  const visit = (category) => {
    if (!category?.id || visited.has(category.id)) return;
    visited.add(category.id);
    result.push(category);
    (childrenByParent.get(category.id) || []).forEach(visit);
  };

  roots.forEach(visit);
  sorted.forEach(visit);
  return result;
}

export function getCategoryLabel(category, categories = [], getName = (item) => item?.name || '') {
  if (!category) return '';

  const categoryById = new Map(categories.map((item) => [item.id, item]));
  const names = [];
  const visited = new Set();
  let current = category;

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const name = getName(current);
    if (name) names.unshift(name);
    current = current.parent_id ? categoryById.get(current.parent_id) : null;
  }

  return names.join(' / ');
}

export function getDescendantCategoryIds(categoryId, categories = []) {
  if (!categoryId || categoryId === 'all') return new Set();
  const ids = new Set([categoryId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    categories.forEach((category) => {
      if (category?.id && category.parent_id && ids.has(category.parent_id) && !ids.has(category.id)) {
        ids.add(category.id);
        expanded = true;
      }
    });
  }
  return ids;
}
