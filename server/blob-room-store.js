// Store each room in a private Vercel Blob with optimistic concurrency control.
// The SDK is injected so the behavior can be unit-tested without credentials.
export function createBlobRoomStore(sdk) {
  const { get, put, BlobPreconditionFailedError } = sdk;
  const pathname = code => {
    if (!/^\d{6}$/.test(code)) throw Error('Ugyldig spillkode.');
    return 'nordhavn-world42/rooms/' + code + '.json';
  };
  const options = { access: 'private', addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 };
  const conflict = e => e instanceof (BlobPreconditionFailedError || Error) && e.name === 'BlobPreconditionFailedError' ||
    /already exists|already been created|already in use|precondition failed/i.test(String(e?.message || ''));
  const unavailable = e => { console.error('Room storage failure:', e?.name || 'Error'); return Error('Spillserverens lagring er midlertidig utilgjengelig. Prøv igjen.'); };
  return {
    async create(code, state) {
      try {
        // Never overwrite an existing code. Blob rejects collisions atomically.
        await put(pathname(code), state, {...options, allowOverwrite: false});
        return true;
      } catch (e) {
        if (conflict(e)) return false;
        throw unavailable(e);
      }
    },
    async get(code) {
      try {
        const result = await get(pathname(code), {access: 'private', useCache: false});
        if (!result) return null;
        if (result.statusCode !== 200 || !result.stream || !result.blob?.etag) throw Error('Invalid blob response');
        return {version: result.blob.etag, state: await new Response(result.stream).text()};
      } catch (e) { throw unavailable(e); }
    },
    async update(code, state, version) {
      try {
        await put(pathname(code), state, {...options, allowOverwrite: true, ifMatch: version});
        return true;
      } catch (e) {
        if (conflict(e)) return false;
        throw unavailable(e);
      }
    }
  };
}
