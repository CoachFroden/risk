import * as blobSdk from '@vercel/blob';
import worker from '../worker/index.js';
import { createBlobRoomStore } from '../server/blob-room-store.js';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    // vercel.json rewrites both /api/create and /api/123456 to this handler.
    // Support the original URL as well as the rewrite query parameter.
    const room = url.searchParams.get('room') || url.pathname.split('/')[2];
    if (room !== 'create' && !/^\d{6}$/.test(room || '')) {
      return Response.json({ error: 'Ugyldig spillkode.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    url.pathname = '/api/' + room;
    url.search = '';
    const routed = new Request(url, request);
    const configured = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
    return worker.fetch(routed, configured ? {ROOMS: createBlobRoomStore(blobSdk)} : {});
  }
};
