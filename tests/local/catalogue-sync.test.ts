import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import { requestClient } from '../../apps/api/src/database';
import { catalogueRevision } from '../../packages/contracts/src/catalogue-sync';

it('publishes opaque committed revisions and protects the staff signal', async () => {
  const owner = await syntheticStaff('manager');
  const { db, env } = owner;
  const prefix = 'm38-revision-' + crypto.randomUUID();
  let id: string | undefined;
  try {
    const { first, session } = await elevate(env, owner.email, owner.password);
    const request = (path: string, headers: HeadersInit = {}) =>
      app.request('http://127.0.0.1:8787/v1/' + path, { headers }, env);
    const get = () => request('catalogue/revision');
    const staff = () =>
      request('admin/catalogue-revision', {
        Authorization: 'Bearer ' + session.access_token,
      });
    const initial = await get();
    const initialTag = initial.headers.get('etag')!;
    expect(initial.status).toBe(200);
    expect(initial.headers.get('cache-control')).toBe('no-store');
    const initialRevision = catalogueRevision.parse(await initial.json());
    const hidden = catalogueRevision.parse(await (await staff()).json());
    expect(
      (await request('catalogue/revision', { 'If-None-Match': initialTag }))
        .status,
    ).toBe(304);
    expect((await request('admin/catalogue-revision')).status).toBe(401);
    expect(
      (
        await request('admin/catalogue-revision', {
          Authorization: 'Bearer ' + first.access_token,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await requestClient(env, session.access_token).rpc(
          'catalogue_staff_revision',
        )
      ).error?.code,
    ).toBe('42501');
    expect(
      (await requestClient(env).from('catalogue_revisions').select('*')).error
        ?.code,
    ).toBe('42501');

    const saved = await db
      .from('products')
      .insert({ name: prefix, slug: prefix })
      .select('id')
      .single();
    expect(saved.error).toBeNull();
    id = saved.data!.id;
    expect(
      (await request('catalogue/revision', { 'If-None-Match': initialTag }))
        .status,
    ).toBe(304);
    expect(
      catalogueRevision.parse(await (await staff()).json()).products,
    ).not.toBe(hidden.products);
    expect(
      (await db.from('products').update({ status: 'published' }).eq('id', id))
        .error,
    ).toBeNull();
    const next = await request('catalogue/revision', {
      'If-None-Match': initialTag,
    });
    expect(next.status).toBe(200);
    const revision = catalogueRevision.parse(await next.json());
    expect(revision.products).not.toBe(initialRevision.products);
    expect(revision.images).toBe(initialRevision.images);
    expect(revision.availability).toBe(initialRevision.availability);
    const tag = next.headers.get('etag')!;
    const denied = await db
      .from('products')
      .update({ status: 'invalid' })
      .eq('id', id);
    expect(denied.error).toBeTruthy();
    expect(
      (await request('catalogue/revision', { 'If-None-Match': tag })).status,
    ).toBe(304);
    expect(
      (await db.from('products').update({ status: 'draft' }).eq('id', id))
        .error,
    ).toBeNull();
    expect(
      (await request('catalogue/revision', { 'If-None-Match': tag })).status,
    ).toBe(200);
    expect((await request('catalogue/products/' + prefix)).status).toBe(404);
  } finally {
    if (id)
      expect(
        (await db.from('products').delete().eq('id', id)).error,
      ).toBeNull();
    await owner.cleanup();
  }
});
