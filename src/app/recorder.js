// Recording herself (signing on camera, speaking for a time capsule) with MediaRecorder.
// The recording is kept on this device (idb blobs). Returns a small widget.

import { h, smallButton } from './ui.js';
import { putBlob, getBlob } from '../data/idb.js';
import { newId } from '../data/keys.js';

/**
 * `kind`: 'video' | 'audio'. `onSaved(blobId)`. `existing`: a blob id to show.
 * The widget: a preview, Record / Stop, and the playback once done.
 */
export function recorderWidget({ kind = 'video', existing = null, onSaved, maxSec = 30 }) {
  const box = h('div', { class: 'stack s' });
  const view = h('div', { class: kind === 'video' ? 'clip' : '', hidden: true });
  const status = h('span', { class: 'tiny muted' });
  let stream = null;
  let rec = null;
  let timer = null;

  async function showBlob(id) {
    const blob = await getBlob(id);
    if (!blob) return status.replaceChildren('That recording is on another device.');
    const url = URL.createObjectURL(blob);
    view.hidden = false;
    view.replaceChildren(kind === 'video' ? h('video', { src: url, controls: true, playsinline: true }) : h('audio', { src: url, controls: true, style: { width: '100%' } }));
  }

  const stop = () => {
    clearTimeout(timer);
    if (rec?.state === 'recording') rec.stop();
  };

  const start = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia(kind === 'video' ? { video: { facingMode: 'user' }, audio: false } : { audio: true });
    } catch (e) {
      status.textContent = `No ${kind === 'video' ? 'camera' : 'microphone'}: ${e.message}`;
      return;
    }
    if (kind === 'video') {
      const live = h('video', { autoplay: true, muted: true, playsinline: true, style: { transform: 'scaleX(-1)' } });
      live.srcObject = stream;
      view.hidden = false;
      view.replaceChildren(live);
    }
    const chunks = [];
    const startedAt = Date.now();
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const blob = new Blob(chunks, { type: rec.mimeType || (kind === 'video' ? 'video/webm' : 'audio/webm') });
      const id = newId();
      await putBlob(id, blob);
      await showBlob(id);
      btn.textContent = kind === 'video' ? 'Record again' : 'Record again';
      status.textContent = 'Saved on this device.';
      onSaved?.(id, durationSec);
    };
    rec.start();
    btn.textContent = 'Stop';
    status.textContent = 'Recording…';
    timer = setTimeout(stop, maxSec * 1000);
  };

  const btn = smallButton(existing ? 'Record again' : kind === 'video' ? 'Record yourself' : 'Record', {
    onclick: () => (rec?.state === 'recording' ? stop() : start()),
  });
  if (existing) showBlob(existing);
  box.append(view, h('div', { class: 'row' }, btn, status));
  box.destroy = () => {
    stop();
    stream?.getTracks().forEach((t) => t.stop());
  };
  return box;
}

export { getBlob };
