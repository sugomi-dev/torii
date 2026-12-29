/**
 * The server speaks English, and what it says is stored with the reviews. So its texts are translated
 * here, by the text itself: `{{name}}` stands for any part that changes. Unknown texts stay as they are.
 */
export function serverText(dictionary: Record<string, string>) {
  const patterns = Object.entries(dictionary).filter(([from]) => from.includes("{{")).map(([from, to]) => {
    const source = from.split(/\{\{(\w+)\}\}/).map((part, i) => (i % 2 ? `(?<${part}>[^]+?)` : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
    return { match: new RegExp(`^${source}$`), to };
  });
  return (text: string): string => {
    if (Object.hasOwn(dictionary, text)) return dictionary[text]!;
    for (const { match, to } of patterns) {
      const found = match.exec(text);
      if (found) return to.replace(/\{\{(\w+)\}\}/g, (_, name: string) => found.groups![name]!);
    }
    return text;
  };
}
