const PAINT = [
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
  'fill-opacity',
  'font-size',
  'font-family'
]

/**
 * A standalone copy of a chart's SVG: CSS classes and variables resolved into attributes, so it
 * draws the same outside the page.
 */
function standalone(svg: SVGSVGElement, width: number, height: number): string {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const from = [svg, ...svg.querySelectorAll('*')]
  const to = [copy, ...copy.querySelectorAll('*')]
  from.forEach((source, index) => {
    const target = to[index]
    if (!(target instanceof SVGElement)) return
    const style = getComputedStyle(source)
    for (const name of PAINT) {
      const value = style.getPropertyValue(name)
      if (value) target.setAttribute(name, value)
    }
    target.removeAttribute('class')
  })
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(width))
  copy.setAttribute('height', String(height))
  return new XMLSerializer().serializeToString(copy)
}

/** Draws the chart on its page colour and puts it on the clipboard as a PNG. */
export async function copyChartImage(svg: SVGSVGElement, background: string): Promise<void> {
  const box = svg.getBoundingClientRect()
  const width = Math.max(1, Math.round(box.width))
  const height = Math.max(1, Math.round(box.height))
  const scale = 2
  const markup = standalone(svg, width, height)
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas to draw on')
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Could not make the image')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  } finally {
    URL.revokeObjectURL(url)
  }
}
