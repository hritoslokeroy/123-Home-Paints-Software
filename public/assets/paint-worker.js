// Start a classic worker so the locally bundled LiteRT glue can use importScripts.
let ready;
self.onmessage = event => {
  if (!ready) ready = import(event.data.engine);
  else ready.then(() => self.dispatchEvent(new MessageEvent('message', { data: event.data })), () => {
    self.postMessage({ type: 'error', id: event.data.id, stage: event.data.type, message: 'The photo editor could not start.' });
  });
};
