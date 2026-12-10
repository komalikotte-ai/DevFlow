import { describe, expect, it } from 'vitest';
import { wouldCreateDependencyCycle, type DependencyEdge } from '../src/services/taskDependencies';

describe('task dependency cycle detection', () => {
  it('rejects a task depending on itself', () => {
    expect(wouldCreateDependencyCycle('A', 'A', [])).toBe(true);
  });

  it('allows a dependency when no reverse path exists', () => {
    const edges: DependencyEdge[] = [{ taskId: 'B', dependsOnTaskId: 'C' }];
    expect(wouldCreateDependencyCycle('A', 'B', edges)).toBe(false);
  });

  it('detects a direct two-task cycle', () => {
    const edges: DependencyEdge[] = [{ taskId: 'B', dependsOnTaskId: 'A' }];
    expect(wouldCreateDependencyCycle('A', 'B', edges)).toBe(true);
  });

  it('detects a cycle through multiple dependencies', () => {
    const edges: DependencyEdge[] = [
      { taskId: 'B', dependsOnTaskId: 'C' },
      { taskId: 'C', dependsOnTaskId: 'D' },
      { taskId: 'D', dependsOnTaskId: 'A' },
    ];
    expect(wouldCreateDependencyCycle('A', 'B', edges)).toBe(true);
  });

  it('handles branching graphs without false positives', () => {
    const edges: DependencyEdge[] = [
      { taskId: 'B', dependsOnTaskId: 'C' },
      { taskId: 'B', dependsOnTaskId: 'D' },
      { taskId: 'D', dependsOnTaskId: 'E' },
    ];
    expect(wouldCreateDependencyCycle('A', 'B', edges)).toBe(false);
  });

  it('terminates safely when existing graph contains a repeated path', () => {
    const edges: DependencyEdge[] = [
      { taskId: 'B', dependsOnTaskId: 'C' },
      { taskId: 'C', dependsOnTaskId: 'B' },
    ];
    expect(wouldCreateDependencyCycle('A', 'B', edges)).toBe(false);
  });
});
