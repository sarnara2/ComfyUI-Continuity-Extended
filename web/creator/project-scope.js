const owners = new WeakMap();

export function setProjectOwner(element, owner) {
  if (element && owner) owners.set(element, owner);
}

export function projectOwner(element = document.activeElement) {
  while (element) {
    if (owners.has(element)) {
      const owner = owners.get(element);
      return typeof owner === "function" ? owner() : owner;
    }
    element = element.parentElement;
  }
  return null;
}
