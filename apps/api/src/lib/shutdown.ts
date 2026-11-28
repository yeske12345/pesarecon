export interface ShutdownTask {
  name: string;
  run: () => Promise<void>;
}

export interface ShutdownResult {
  completed: string[];
  errors: Array<{ name: string; error: unknown }>;
  timedOut: boolean;
}

/**
 * Runs shutdown tasks in order with an overall deadline. A slow task cannot
 * block process termination indefinitely.
 */
export async function runShutdown(
  tasks: readonly ShutdownTask[],
  timeoutMs: number
): Promise<ShutdownResult> {
  const completed: string[] = [];
  const errors: Array<{ name: string; error: unknown }> = [];

  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
    timer.unref();
  });

  const work = (async (): Promise<"done"> => {
    for (const task of tasks) {
      try {
        await task.run();
        completed.push(task.name);
      } catch (error) {
        errors.push({ name: task.name, error });
      }
    }
    return "done";
  })();

  const outcome = await Promise.race([work, deadline]);
  if (timer) clearTimeout(timer);

  return {
    completed,
    errors,
    timedOut: outcome === "timeout",
  };
}
