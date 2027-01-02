/** Show the matching touch button beside each action in a world or HUD prompt. */
export function touchPrompt(text: string): string {
  return text.replace(/\[E\]\s*/g, '「交互」').replace(/\[F\]\s*(?:拾取\s*)?/g, '「拾取」');
}
