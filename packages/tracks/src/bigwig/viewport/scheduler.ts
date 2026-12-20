import { createTiles } from "./tiles";
import type { Work, Reply, WindowRequest } from "./protocol";

type Job = { id: number; request: WindowRequest; controller: AbortController };
const ranks = { visible: 0, overview: 1, prefetch: 2 };

/** Reserve capacity for visible rows even if an idle read is slow. */
export function createScheduler(post: (reply: Reply) => void) {
  const read = createTiles();
  const jobs = new Map<number, Job>();
  const queue: Job[] = [];
  const running = { visible: 0, overview: 0, prefetch: 0 };
  function canStart({ request: { priority } }: Job) {
    // The first three files can each request an overview while the fourth
    // file still needs visible data. Never let those reads fill all slots.
    if (priority === "visible") return running.visible < 4;
    if (priority === "overview") return running.overview + running.prefetch < 2;
    return !running.visible && !running.overview && !running.prefetch;
  }

  function pump() {
    while (queue.length) {
      const i = queue.findIndex(canStart);
      if (i < 0) return;
      const [job] = queue.splice(i, 1);
      const {
        id,
        request,
        controller: { signal },
      } = job;
      running[request.priority]++;
      read(request, signal)
        .then(
          (data) => {
            if (!signal.aborted) post({ id, data });
          },
          (error: unknown) => {
            if (!signal.aborted)
              post({ id, error: error instanceof Error ? error.message : String(error) });
          },
        )
        .finally(() => {
          running[request.priority]--;
          jobs.delete(id);
          pump();
        });
    }
  }
  return {
    send(work: Work) {
      if ("cancel" in work) {
        const job = jobs.get(work.cancel);
        if (!job) return;
        job.controller.abort();
        jobs.delete(work.cancel);
        const i = queue.indexOf(job);
        if (i >= 0) queue.splice(i, 1);
      } else {
        const job = { ...work, controller: new AbortController() };
        jobs.set(job.id, job);
        queue.push(job);
        queue.sort((a, b) => ranks[a.request.priority] - ranks[b.request.priority]);
        pump();
      }
    },
    dispose() {
      queue.length = 0;
      for (const job of jobs.values()) job.controller.abort();
      jobs.clear();
    },
  };
}
