/** Small helpers for shots that draw with HTML and SVG. */
type Attributes = Record<string, string | number>

export function el(parent: Element, style: string, text = ''): HTMLDivElement {
  const node = document.createElement('div')
  node.style.cssText = style
  node.textContent = text
  parent.append(node)
  return node
}

export function svg<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attributes: Attributes = {}, text = '') {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  set(node, attributes)
  if (text) node.textContent = text
  parent.append(node)
  return node
}

export function set(node: Element, attributes: Attributes) {
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
}

/** A full-frame SVG whose units are CSS pixels. */
export function canvas(parent: Element, width: number, height: number) {
  return svg(parent, 'svg', { width, height, viewBox: `0 0 ${width} ${height}`, style: 'position:absolute;inset:0' })
}
