function elementText(element: any): string {
  if (element.type === 'text') return element.value
  if (element.type === 'tab') return '\t'
  if (element.type === 'break') return '\n'
  const text = (element.children || []).map(elementText).join('')
  return element.type === 'paragraph' ? `${text}\n\n` : text
}

// mammoth.extractRawText drops line breaks inside a paragraph and joins the
// words on either side, so read the parsed document ourselves.
export async function extractDocxText(input: any): Promise<string> {
  const mammoth = (await import('mammoth')).default
  let text = ''
  await mammoth.convertToHtml(input, {
    transformDocument: (doc: any) => {
      text = elementText(doc)
      return { ...doc, children: [] }
    },
  })
  return text
}
