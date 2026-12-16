// Todo texto de usuario entra como texto, nunca como HTML.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function vaciar(node) {
  node.replaceChildren();
  return node;
}

export function mostrarAviso(node, tipo, texto) {
  if (!node) return;
  node.className = `aviso aviso--${tipo}`;
  node.textContent = texto;
  node.hidden = !texto;
}
