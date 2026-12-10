export interface DependencyEdge {
  taskId: string;
  dependsOnTaskId: string;
}

/**
 * Edges point from a task to the task it is waiting on.
 * Adding A -> B is invalid when B already reaches A.
 */
export function wouldCreateDependencyCycle(
  taskId: string,
  dependsOnTaskId: string,
  edges: DependencyEdge[],
): boolean {
  if (taskId === dependsOnTaskId) return true;

  const graph = new Map<string, string[]>();
  for (const edge of edges) {
    const next = graph.get(edge.taskId) ?? [];
    next.push(edge.dependsOnTaskId);
    graph.set(edge.taskId, next);
  }

  const visited = new Set<string>();
  const pending = [dependsOnTaskId];
  while (pending.length) {
    const current = pending.pop()!;
    if (current === taskId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    pending.push(...(graph.get(current) ?? []));
  }
  return false;
}
