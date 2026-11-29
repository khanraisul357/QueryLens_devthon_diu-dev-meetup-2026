/** Runs the engine and appends an error step, so mistakes appear in the same timeline. */
export function buildScript(sql, run) {
  let result;
  try {
    result = run(sql);
  } catch {
    result = {
      steps: [],
      verifiable: null,
      error: {
        message: 'QueryLens hit an internal problem with this script.',
        hint: 'Try a simpler statement.',
      },
    };
  }
  const steps = [...result.steps];
  if (result.error) {
    steps.push({
      clause: 'ERROR',
      title: result.error.message,
      detail: 'Execution stops here.',
      views: [],
      db: steps.at(-1)?.db || [],
      error: result.error,
    });
  }
  return { sql, steps, verifiable: result.verifiable };
}
