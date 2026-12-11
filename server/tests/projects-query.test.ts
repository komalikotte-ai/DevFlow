import { describe, expect, it } from 'vitest';
import {
  buildProjectListWhere,
  buildProjectOrderBy,
  projectListQuerySchema,
} from '../src/routes/projects.routes';

describe('project list query validation', () => {
  it('provides stable defaults when no query parameters are supplied', () => {
    expect(projectListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 12,
      sort: 'createdAt',
      order: 'desc',
      includeArchived: 'false',
    });
  });

  it('trims search text and coerces pagination values from URL strings', () => {
    expect(projectListQuerySchema.parse({
      q: '  dev flow  ',
      page: '2',
      pageSize: '25',
      sort: 'name',
      order: 'asc',
    })).toEqual({
      q: 'dev flow',
      page: 2,
      pageSize: 25,
      sort: 'name',
      order: 'asc',
      includeArchived: 'false',
    });
  });

  it('rejects invalid page numbers and page sizes above the maximum', () => {
    expect(projectListQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(projectListQuerySchema.safeParse({ page: '-1' }).success).toBe(false);
    expect(projectListQuerySchema.safeParse({ pageSize: '51' }).success).toBe(false);
    expect(projectListQuerySchema.safeParse({ pageSize: '1.5' }).success).toBe(false);
  });

  it('rejects unsupported sort fields and directions', () => {
    expect(projectListQuerySchema.safeParse({ sort: 'ownerId' }).success).toBe(false);
    expect(projectListQuerySchema.safeParse({ order: 'random' }).success).toBe(false);
    expect(projectListQuerySchema.safeParse({ includeArchived: 'yes' }).success).toBe(false);
    expect(projectListQuerySchema.parse({ includeArchived: 'true' }).includeArchived).toBe('true');
  });

  it('limits search text length', () => {
    expect(projectListQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
  });
});

describe('project list query builders', () => {
  it('always scopes results to projects the requesting user belongs to', () => {
    expect(buildProjectListWhere('user-1')).toEqual({
      members: { some: { userId: 'user-1' } },
    });
  });

  it('matches search text against project name or key without changing membership scope', () => {
    expect(buildProjectListWhere('user-1', 'flow')).toEqual({
      members: { some: { userId: 'user-1' } },
      OR: [
        { name: { contains: 'flow', mode: 'insensitive' } },
        { key: { contains: 'flow', mode: 'insensitive' } },
      ],
    });
  });

  it('uses a stable secondary id sort for every supported primary sort', () => {
    expect(buildProjectOrderBy('name', 'asc')).toEqual([{ name: 'asc' }, { id: 'asc' }]);
    expect(buildProjectOrderBy('key', 'desc')).toEqual([{ key: 'desc' }, { id: 'asc' }]);
    expect(buildProjectOrderBy('createdAt', 'desc')).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
  });
});
