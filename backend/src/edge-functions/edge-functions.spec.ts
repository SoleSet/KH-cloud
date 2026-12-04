import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EdgeFunctionsService } from './edge-functions.service';

describe('EdgeFunctionsService Suite', () => {
  let service: EdgeFunctionsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      edgeFunction: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new EdgeFunctionsService(prisma, {} as any, {} as any);
  });

  it('creates an edge function with normalized slug and starter handler', async () => {
    prisma.edgeFunction.findUnique.mockResolvedValue(null);
    prisma.edgeFunction.create.mockImplementation(async ({ data }: any) => ({ id: 'fn-1', ...data }));

    const fn = await service.createFunction({ name: 'Hello World!', teamId: 'team-1' });
    expect(fn.slug).toBe('hello-world-');
    expect(fn.code).toContain('export default async function handler');
  });

  it('rejects duplicate slug in the same team', async () => {
    prisma.edgeFunction.findUnique.mockResolvedValue({ id: 'existing' });
    await expect(service.createFunction({ name: 'hello', teamId: 'team-1' })).rejects.toThrow(BadRequestException);
  });

  it('updates and renames an edge function, checking slug collisions', async () => {
    prisma.edgeFunction.findFirst
      .mockResolvedValueOnce({ id: 'fn-1', name: 'old', slug: 'old', teamId: 'team-1' })
      .mockResolvedValueOnce(null);
    prisma.edgeFunction.update.mockResolvedValue({ id: 'fn-1', name: 'new-fn', slug: 'new-fn' });

    const updated = await service.updateFunction('fn-1', 'team-1', { name: 'new-fn', code: 'export default () => ({})' });
    expect(updated.slug).toBe('new-fn');
  });

  it('throws NotFoundException when updating, deleting, or invoking missing function', async () => {
    prisma.edgeFunction.findFirst.mockResolvedValue(null);
    await expect(service.updateFunction('missing', 'team-1', { code: '' })).rejects.toThrow(NotFoundException);
    await expect(service.deleteFunction('missing', 'team-1')).rejects.toThrow(NotFoundException);
    await expect(service.invokeFunction('missing', 'team-1', {})).rejects.toThrow(NotFoundException);
  });

  it('deletes an edge function scoped to team', async () => {
    prisma.edgeFunction.findFirst.mockResolvedValue({ id: 'fn-1', teamId: 'team-1' });
    prisma.edgeFunction.delete.mockResolvedValue({ id: 'fn-1' });
    await expect(service.deleteFunction('fn-1', 'team-1')).resolves.toEqual({ success: true });
  });

  it('handles runtime errors inside isolated-vm invocation cleanly', async () => {
    prisma.edgeFunction.findFirst.mockResolvedValue({
      id: 'fn-err',
      teamId: 'team-1',
      envVars: '{}',
      code: `export default function handler() { throw new Error('boom'); }`,
    });

    const res = await service.invokeFunction('fn-err', 'team-1', {});
    expect(res.success).toBe(false);
    expect(res.error).toContain('boom');
  });
});
