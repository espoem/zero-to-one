/** One line for each step. The trace ID connects the lines of all services. */
export function log(step: string, trace: string, details: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ service: 'orders', step, trace, ...details }));
}
